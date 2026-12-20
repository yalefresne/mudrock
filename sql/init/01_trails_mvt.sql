CREATE EXTENSION IF NOT EXISTS postgis;

CREATE TABLE IF NOT EXISTS public.osm_trails (
    osm_id bigint,
    highway text,
    name text,
    surface text,
    sac_scale text,
    access text,
    geom geometry(LineString, 4326) NOT NULL
);

CREATE TABLE IF NOT EXISTS public.osm_hiking_routes (
    osm_id bigint,
    name text,
    network text,
    ref text,
    geom geometry(MultiLineString, 4326) NOT NULL
);

CREATE INDEX IF NOT EXISTS osm_trails_geom_idx ON public.osm_trails USING gist (geom);
CREATE INDEX IF NOT EXISTS osm_trails_highway_idx ON public.osm_trails (highway);
CREATE INDEX IF NOT EXISTS osm_trails_sac_scale_idx ON public.osm_trails (sac_scale);
CREATE INDEX IF NOT EXISTS osm_hiking_routes_geom_idx ON public.osm_hiking_routes USING gist (geom);
ANALYZE public.osm_trails;
ANALYZE public.osm_hiking_routes;

CREATE OR REPLACE FUNCTION public.trails_mvt(
    z integer, x integer, y integer, query_params jsonb
)
RETURNS bytea
LANGUAGE plpgsql STABLE PARALLEL SAFE
AS $$
DECLARE
    result bytea;
BEGIN
    IF z IS NULL OR x IS NULL OR y IS NULL OR z < 0 OR z > 22
       OR x < 0 OR y < 0 OR x >= (1::bigint << z) OR y >= (1::bigint << z) THEN
        RAISE EXCEPTION 'Invalid tile coordinates: z=%, x=%, y=%', z, x, y;
    END IF;

    SELECT ST_AsMVT(tile, 'trails', 4096, 'geom', 'osm_id')
    INTO result
    FROM (
        SELECT osm_id, highway, name, surface, sac_scale, access,
               ST_AsMVTGeom(
                   ST_Transform(geom, 3857), ST_TileEnvelope(z, x, y),
                   4096, 64, true
               ) AS geom
        FROM public.osm_trails
        WHERE geom && ST_Transform(ST_TileEnvelope(z, x, y, margin => 64.0 / 4096), 4326)
          AND (query_params->>'highway' IS NULL OR highway = ANY(string_to_array(query_params->>'highway', ',')))
          AND (query_params->>'sac_scale' IS NULL OR sac_scale = ANY(string_to_array(query_params->>'sac_scale', ',')))
    ) AS tile
    WHERE tile.geom IS NOT NULL;
    RETURN result;
END;
$$;

COMMENT ON FUNCTION public.trails_mvt(integer, integer, integer, jsonb) IS
'{"attribution":"© OpenStreetMap contributors","vector_layers":[{"id":"trails","fields":{"highway":"String","name":"String","surface":"String","sac_scale":"String","access":"String"}}]}';
