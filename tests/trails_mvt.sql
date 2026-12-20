BEGIN;

CREATE TEMP TABLE mvt_test_trails (
    osm_id bigint, highway text, name text, surface text, sac_scale text, access text,
    geom geometry(LineString, 4326) NOT NULL
);
INSERT INTO mvt_test_trails VALUES
    (1, 'track', NULL, NULL, 'hiking', NULL, ST_GeomFromText('LINESTRING(1 1, 2 2)', 4326)),
    (2, 'path', NULL, NULL, 'mountain_hiking', NULL, ST_GeomFromText('LINESTRING(3 3, 4 4)', 4326)),
    (3, 'track', NULL, NULL, 'demanding_mountain_hiking', NULL, ST_GeomFromText('LINESTRING(5 5, 6 6)', 4326)),
    (4, 'footway', NULL, NULL, 'hiking', NULL, ST_GeomFromText('LINESTRING(7 7, 8 8)', 4326)),
    (5, 'bridleway', NULL, NULL, NULL, NULL, ST_GeomFromText('LINESTRING(9 9, 10 10)', 4326));

DO $$
DECLARE
    definition text;
BEGIN
    SELECT pg_get_functiondef('public.trails_mvt(integer,integer,integer,jsonb)'::regprocedure)
    INTO definition;
    definition := replace(definition, 'public.trails_mvt(', 'pg_temp.trails_mvt_test(');
    definition := replace(definition, 'public.osm_trails', 'pg_temp.mvt_test_trails');
    EXECUTE definition;
END;
$$;

CREATE FUNCTION pg_temp.assert_filter(filters jsonb, expected_ids bigint[])
RETURNS void LANGUAGE plpgsql AS $$
DECLARE
    actual bytea;
    expected bytea;
BEGIN
    actual := pg_temp.trails_mvt_test(0, 0, 0, filters);
    SELECT ST_AsMVT(tile, 'trails', 4096, 'geom', 'osm_id')
    INTO expected
    FROM (
        SELECT osm_id, highway, name, surface, sac_scale, access,
               ST_AsMVTGeom(ST_Transform(geom, 3857), ST_TileEnvelope(0, 0, 0),
                            4096, 64, true) AS geom
        FROM pg_temp.mvt_test_trails
        WHERE osm_id = ANY(expected_ids)
        ORDER BY osm_id
    ) AS tile
    WHERE tile.geom IS NOT NULL;
    IF actual IS DISTINCT FROM expected THEN
        RAISE EXCEPTION 'Unexpected tile for filters % and expected IDs %', filters, expected_ids;
    END IF;
END;
$$;

SELECT pg_temp.assert_filter('{}', ARRAY[1, 2, 3, 4, 5]::bigint[]);
SELECT pg_temp.assert_filter('{"highway":"track"}', ARRAY[1, 3]::bigint[]);
SELECT pg_temp.assert_filter('{"highway":"track,path"}', ARRAY[1, 2, 3]::bigint[]);
SELECT pg_temp.assert_filter('{"sac_scale":"hiking,mountain_hiking"}', ARRAY[1, 2, 4]::bigint[]);
SELECT pg_temp.assert_filter('{"highway":"track,path","sac_scale":"hiking,mountain_hiking"}', ARRAY[1, 2]::bigint[]);
SELECT pg_temp.assert_filter('{"highway":"bridleway","sac_scale":"hiking"}', ARRAY[]::bigint[]);

DO $$
BEGIN
    BEGIN
        PERFORM pg_temp.trails_mvt_test(2, 4, 0, '{}');
        RAISE EXCEPTION 'Invalid coordinates were accepted';
    EXCEPTION WHEN raise_exception THEN
        IF SQLERRM NOT LIKE 'Invalid tile coordinates:%' THEN RAISE; END IF;
    END;
END;
$$;

ALTER TABLE mvt_test_trails RENAME TO mvt_test_trails_old;
CREATE TEMP TABLE mvt_test_trails (LIKE mvt_test_trails_old);
INSERT INTO mvt_test_trails SELECT * FROM mvt_test_trails_old WHERE osm_id = 2;
SELECT pg_temp.assert_filter('{"highway":"track,path"}', ARRAY[2]::bigint[]);

ROLLBACK;
