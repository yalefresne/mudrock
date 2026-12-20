local trails = osm2pgsql.define_table({
    name = "osm_trails_staging",
    ids = { type = "way", id_column = "osm_id" },
    indexes = {},
    columns = {
        { column = "highway", type = "text" },
        { column = "name", type = "text" },
        { column = "surface", type = "text" },
        { column = "sac_scale", type = "text" },
        { column = "access", type = "text" },
        { column = "geom", type = "linestring", projection = 4326, not_null = true },
    },
})

local routes = osm2pgsql.define_table({
    name = "osm_hiking_routes_staging",
    ids = { type = "relation", id_column = "osm_id" },
    indexes = {},
    columns = {
        { column = "name", type = "text" },
        { column = "network", type = "text" },
        { column = "ref", type = "text" },
        { column = "geom", type = "multilinestring", projection = 4326, not_null = true },
    },
})

local allowed_highways = {
    path = true,
    track = true,
    footway = true,
    bridleway = true,
}

function osm2pgsql.process_way(object)
    if not allowed_highways[object.tags.highway] then
        return
    end
    local geom = object:as_linestring()
    if geom:is_null() then
        io.stderr:write("Skipping way ", object.id, ": missing or invalid geometry\n")
        return
    end
    trails:insert({
        highway = object.tags.highway,
        name = object.tags.name,
        surface = object.tags.surface,
        sac_scale = object.tags.sac_scale,
        access = object.tags.access,
        geom = geom,
    })
end

function osm2pgsql.process_relation(object)
    if object.tags.route ~= "hiking" and object.tags.route ~= "foot" then
        return
    end
    local geom = object:as_multilinestring()
    if geom:is_null() then
        io.stderr:write("Skipping relation ", object.id, ": missing or invalid geometry\n")
        return
    end
    routes:insert({
        name = object.tags.name,
        network = object.tags.network,
        ref = object.tags.ref,
        geom = geom,
    })
end
