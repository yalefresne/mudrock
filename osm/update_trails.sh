#!/usr/bin/env bash
set -euo pipefail

: "${PGHOST:?PGHOST is required}"
: "${PGDATABASE:?PGDATABASE is required}"
: "${PGUSER:?PGUSER is required}"

legacy_url=
if [[ -n "${GEOFABRIK_BASE_URL:-}" && -n "${GEOFABRIK_PBF_NAME:-}" ]]; then
    legacy_url="${GEOFABRIK_BASE_URL%/}/${GEOFABRIK_PBF_NAME}"
fi

if [[ -n "${GEOFABRIK_PBF_URLS:-}" ]]; then
    if [[ "$GEOFABRIK_PBF_URLS" == ,* || "$GEOFABRIK_PBF_URLS" == *, || "$GEOFABRIK_PBF_URLS" == *,,* || "$GEOFABRIK_PBF_URLS" == *$'\n'* ]]; then
        echo "GEOFABRIK_PBF_URLS must be a comma-separated list of PBF URLs" >&2
        exit 1
    fi
    IFS=',' read -r -a pbf_urls <<< "$GEOFABRIK_PBF_URLS"
else
    : "${GEOFABRIK_BASE_URL:?GEOFABRIK_BASE_URL is required}"
    : "${GEOFABRIK_PBF_NAME:?GEOFABRIK_PBF_NAME is required}"
    pbf_urls=("$legacy_url")
fi

declare -A seen_urls=()
for pbf_url in "${pbf_urls[@]}"; do
    if [[ ! "$pbf_url" =~ ^https?://[a-zA-Z0-9._:-]+(/[a-zA-Z0-9._~-]+)*/[a-zA-Z0-9][a-zA-Z0-9._-]*\.osm\.pbf$ ]]; then
        echo "Invalid Geofabrik PBF URL" >&2
        exit 1
    fi
    if [[ -v 'seen_urls[$pbf_url]' ]]; then
        echo "Duplicate Geofabrik PBF URL" >&2
        exit 1
    fi
    seen_urls["$pbf_url"]=1
done

cd /work
exec 9>/work/.update.lock
if ! flock -n 9; then
    echo "Another import is already running on this data volume" >&2
    exit 1
fi

tmp_dir=$(mktemp -d /work/update.XXXXXXXX)
trap 'rm -rf -- "$tmp_dir"' EXIT
cached_pbfs=()
for pbf_url in "${pbf_urls[@]}"; do
    pbf_name="${pbf_url##*/}"
    if [[ "$pbf_url" == "$legacy_url" ]]; then
        cached_pbf="/work/$pbf_name"
    else
        cache_key=$(printf '%s' "$pbf_url" | sha256sum)
        cache_key="${cache_key%% *}"
        mkdir -p "/work/$cache_key"
        cached_pbf="/work/$cache_key/$pbf_name"
    fi
    echo "Checking $pbf_name"
    curl -fsSL --retry 3 -o "$tmp_dir/checksum.md5" "${pbf_url}.md5"
    if ! read -r checksum checksum_name < "$tmp_dir/checksum.md5" \
        || [[ ! "$checksum" =~ ^[a-fA-F0-9]{32}$ || "${checksum_name#\*}" != "$pbf_name" ]]; then
        echo "Invalid Geofabrik checksum file for $pbf_name" >&2
        exit 1
    fi

    if [[ -f "$cached_pbf" ]] \
        && printf '%s  %s\n' "$checksum" "$cached_pbf" | md5sum --check --status; then
        echo "Using verified cached $pbf_name"
    else
        echo "Downloading $pbf_name"
        curl -fsSL --remote-time --retry 3 -o "$tmp_dir/download.osm.pbf" "$pbf_url"
        if ! printf '%s  %s\n' "$checksum" "$tmp_dir/download.osm.pbf" | md5sum --check --status; then
            echo "Geofabrik checksum mismatch for $pbf_name; published tables were not changed" >&2
            exit 1
        fi
        mv -f -- "$tmp_dir/download.osm.pbf" "$cached_pbf"
    fi
    cached_pbfs+=("$cached_pbf")
done

if ((${#cached_pbfs[@]} == 1)); then
    source_pbf="${cached_pbfs[0]}"
else
    osmium merge --with-history --output-format=pbf "${cached_pbfs[@]}" \
        | osmium time-filter --input-format=pbf - -o "$tmp_dir/merged.osm.pbf"
    source_pbf="$tmp_dir/merged.osm.pbf"
fi

echo "Filtering OSM data with osmium"
if osmium tags-filter --overwrite -o "$tmp_dir/filtered.osm.pbf" "$source_pbf" \
    w/highway=path,track,footway,bridleway r/route=hiking,foot; then
    :
else
    status=$?
    echo "OSM filtering failed (osmium exit status: $status); published tables were not changed." >&2
    if [[ "$status" -eq 137 ]]; then
        echo "osmium was terminated by SIGKILL. A memory limit or system memory pressure may be responsible, but another process can also send SIGKILL." >&2
        echo "Check Docker Desktop's memory allocation and monitor container memory with docker stats before retrying." >&2
    fi
    exit "$status"
fi

osm2pgsql --create --output=flex --style=/opt/osm/trails.lua \
    --host="$PGHOST" --port="${PGPORT:-5432}" --database="$PGDATABASE" \
    --user="$PGUSER" --cache=1024 "$tmp_dir/filtered.osm.pbf"

psql -X -v ON_ERROR_STOP=1 <<'SQL'
CREATE INDEX ON public.osm_trails_staging USING gist (geom);
CREATE INDEX ON public.osm_trails_staging (highway);
CREATE INDEX ON public.osm_trails_staging (sac_scale);
CREATE INDEX ON public.osm_hiking_routes_staging USING gist (geom);
ANALYZE public.osm_trails_staging;
ANALYZE public.osm_hiking_routes_staging;

BEGIN;
SET LOCAL lock_timeout = '30s';
ALTER TABLE public.osm_trails RENAME TO osm_trails_old;
ALTER TABLE public.osm_trails_staging RENAME TO osm_trails;
ALTER TABLE public.osm_hiking_routes RENAME TO osm_hiking_routes_old;
ALTER TABLE public.osm_hiking_routes_staging RENAME TO osm_hiking_routes;
DROP TABLE public.osm_trails_old;
DROP TABLE public.osm_hiking_routes_old;
COMMIT;
SQL

echo "OSM import and atomic swap completed."
