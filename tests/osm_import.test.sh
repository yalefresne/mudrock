#!/usr/bin/env bash
set -euo pipefail

test_dir=$(mktemp -d)
trap 'rm -rf -- "$test_dir"' EXIT
mkdir -p "$test_dir/bin" "$test_dir/fixtures/a" "$test_dir/fixtures/b"
export TEST_DIR="$test_dir"

cat > "$test_dir/bin/curl" <<'MOCK'
#!/usr/bin/env bash
set -euo pipefail
output=
while (($#)); do
    case "$1" in
        -o) output="$2"; shift 2 ;;
        --retry) shift 2 ;;
        -fsSL|--remote-time) shift ;;
        *) url="$1"; shift ;;
    esac
done
if [[ "$url" == *.osm.pbf ]]; then
    printf '%s\n' "$url" >> "$TEST_DIR/downloads"
fi
cp "$TEST_DIR/fixtures/${url#http://fixture/}" "$output"
MOCK

cat > "$test_dir/bin/osm2pgsql" <<'MOCK'
#!/usr/bin/env bash
set -euo pipefail
cp "${@: -1}" "$TEST_DIR/imported.osm.pbf"
MOCK

cat > "$test_dir/bin/osmium" <<'MOCK'
#!/usr/bin/env bash
set -euo pipefail
if [[ "$1" == tags-filter ]]; then
    case "${FILTER_FAILURE:-}" in
        killed) kill -KILL "$$" ;;
        error) echo "Simulated osmium error" >&2; exit 42 ;;
    esac
fi
exec /usr/bin/osmium "$@"
MOCK

cat > "$test_dir/bin/psql" <<'MOCK'
#!/usr/bin/env bash
set -euo pipefail
cat > "$TEST_DIR/swap.sql"
printf 'swap\n' >> "$TEST_DIR/swaps"
MOCK
chmod +x "$test_dir/bin/"*
export PATH="$test_dir/bin:$PATH"

cat > "$test_dir/a.osm" <<'OSM'
<osm version="0.6">
  <node id="1" version="1" timestamp="2024-01-01T00:00:00Z" lat="48" lon="2"/>
  <node id="2" version="1" timestamp="2024-01-01T00:00:00Z" lat="48.1" lon="2.1"/>
  <way id="10" version="1" timestamp="2024-01-01T00:00:00Z">
    <nd ref="1"/><nd ref="2"/><tag k="highway" v="path"/>
  </way>
  <relation id="40" version="1" timestamp="2024-01-01T00:00:00Z">
    <member type="way" ref="10" role=""/><tag k="route" v="hiking"/>
  </relation>
</osm>
OSM
cat > "$test_dir/b.osm" <<'OSM'
<osm version="0.6">
  <node id="1" version="1" timestamp="2024-01-01T00:00:00Z" lat="48" lon="2"/>
  <node id="2" version="1" timestamp="2024-01-01T00:00:00Z" lat="48.1" lon="2.1"/>
  <node id="3" version="1" timestamp="2024-01-01T00:00:00Z" lat="49" lon="3"/>
  <node id="4" version="1" timestamp="2024-01-01T00:00:00Z" lat="49.1" lon="3.1"/>
  <way id="10" version="2" timestamp="2024-02-01T00:00:00Z">
    <nd ref="1"/><nd ref="2"/><tag k="highway" v="track"/>
  </way>
  <way id="20" version="1" timestamp="2024-01-01T00:00:00Z">
    <nd ref="3"/><nd ref="4"/><tag k="highway" v="path"/>
  </way>
  <relation id="40" version="1" timestamp="2024-01-01T00:00:00Z">
    <member type="way" ref="10" role=""/><tag k="route" v="hiking"/>
  </relation>
</osm>
OSM
for region in a b; do
    osmium cat "$test_dir/$region.osm" -o "$test_dir/fixtures/$region/region-latest.osm.pbf"
    (cd "$test_dir/fixtures/$region" && md5sum region-latest.osm.pbf > region-latest.osm.pbf.md5)
done

export PGHOST=unused PGDATABASE=unused PGUSER=unused
export GEOFABRIK_BASE_URL=http://fixture/a GEOFABRIK_PBF_NAME=region-latest.osm.pbf
export GEOFABRIK_PBF_URLS=http://fixture/a/region-latest.osm.pbf,http://fixture/b/region-latest.osm.pbf

bash /opt/osm/update_trails.sh
osmium cat "$test_dir/imported.osm.pbf" -f opl -o "$test_dir/imported.opl"
[[ $(grep -c '^w10 ' "$test_dir/imported.opl") == 1 ]]
grep -q '^w10 v2 .*highway=track' "$test_dir/imported.opl"
grep -q '^w20 ' "$test_dir/imported.opl"
[[ $(grep -c '^r40 ' "$test_dir/imported.opl") == 1 ]]
[[ $(grep -c '^n' "$test_dir/imported.opl") == 4 ]]
grep -q '^COMMIT;' "$test_dir/swap.sql"
[[ $(wc -l < "$test_dir/downloads") == 2 ]]

bash /opt/osm/update_trails.sh
[[ $(wc -l < "$test_dir/downloads") == 2 ]]
[[ $(wc -l < "$test_dir/swaps") == 2 ]]

if FILTER_FAILURE=killed bash /opt/osm/update_trails.sh > "$test_dir/filter-killed.log" 2>&1; then
    echo "Expected killed osmium failure" >&2
    exit 1
else
    status=$?
fi
[[ "$status" == 137 ]]
grep -q 'OSM filtering failed (osmium exit status: 137)' "$test_dir/filter-killed.log"
grep -q 'memory limit or system memory pressure may be responsible' "$test_dir/filter-killed.log"
[[ $(wc -l < "$test_dir/swaps") == 2 ]]
[[ $(wc -l < "$test_dir/downloads") == 2 ]]

if FILTER_FAILURE=error bash /opt/osm/update_trails.sh > "$test_dir/filter-error.log" 2>&1; then
    echo "Expected osmium failure" >&2
    exit 1
else
    status=$?
fi
[[ "$status" == 42 ]]
grep -q 'Simulated osmium error' "$test_dir/filter-error.log"
grep -q 'OSM filtering failed (osmium exit status: 42)' "$test_dir/filter-error.log"
if grep -q 'memory limit or system memory pressure' "$test_dir/filter-error.log"; then
    echo "Unexpected memory diagnosis for non-SIGKILL failure" >&2
    exit 1
fi
[[ $(wc -l < "$test_dir/swaps") == 2 ]]

cache_key=$(printf '%s' 'http://fixture/b/region-latest.osm.pbf' | sha256sum)
cache_key="${cache_key%% *}"
cp "$test_dir/fixtures/a/region-latest.osm.pbf" "$test_dir/fixtures/b/region-latest.osm.pbf"
(cd "$test_dir/fixtures/b" && md5sum region-latest.osm.pbf > region-latest.osm.pbf.md5)
bash /opt/osm/update_trails.sh
[[ $(wc -l < "$test_dir/downloads") == 3 ]]
[[ $(tail -n 1 "$test_dir/downloads") == http://fixture/b/region-latest.osm.pbf ]]
cmp "$test_dir/fixtures/b/region-latest.osm.pbf" "/work/$cache_key/region-latest.osm.pbf"

printf 'corrupt' > "/work/$cache_key/region-latest.osm.pbf"
bash /opt/osm/update_trails.sh
[[ $(wc -l < "$test_dir/downloads") == 4 ]]
cmp "$test_dir/fixtures/b/region-latest.osm.pbf" "/work/$cache_key/region-latest.osm.pbf"

before=$(sha256sum "/work/$cache_key/region-latest.osm.pbf")
printf '%032d  region-latest.osm.pbf\n' 0 > "$test_dir/fixtures/b/region-latest.osm.pbf.md5"
if bash /opt/osm/update_trails.sh; then
    echo "Expected checksum failure" >&2
    exit 1
fi
[[ $(wc -l < "$test_dir/downloads") == 5 ]]
[[ $(wc -l < "$test_dir/swaps") == 4 ]]
[[ "$before" == "$(sha256sum "/work/$cache_key/region-latest.osm.pbf")" ]]

printf 'invalid\n' > "$test_dir/fixtures/b/region-latest.osm.pbf.md5"
if bash /opt/osm/update_trails.sh; then
    echo "Expected malformed checksum failure" >&2
    exit 1
fi
[[ $(wc -l < "$test_dir/downloads") == 5 ]]
[[ $(wc -l < "$test_dir/swaps") == 4 ]]

export GEOFABRIK_PBF_URLS=http://fixture/a/region-latest.osm.pbf,http://fixture/a/region-latest.osm.pbf
if bash /opt/osm/update_trails.sh; then
    echo "Expected duplicate URL failure" >&2
    exit 1
fi
[[ $(wc -l < "$test_dir/swaps") == 4 ]]

unset GEOFABRIK_PBF_URLS
bash /opt/osm/update_trails.sh
[[ $(wc -l < "$test_dir/downloads") == 5 ]]
[[ $(wc -l < "$test_dir/swaps") == 5 ]]
echo "OSM multi-region import tests passed."
