FROM debian:bookworm-slim

RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        ca-certificates curl osmium-tool osm2pgsql postgresql-client util-linux \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --create-home --uid 10001 osm \
    && mkdir -p /work \
    && chown osm:osm /work

COPY osm/trails.lua /opt/osm/trails.lua
COPY osm/update_trails.sh /opt/osm/update_trails.sh
USER osm
WORKDIR /work
ENTRYPOINT ["bash", "/opt/osm/update_trails.sh"]
