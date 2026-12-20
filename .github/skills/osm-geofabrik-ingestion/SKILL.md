---
name: osm-geofabrik-ingestion
description: Adapter et vérifier l'ingestion mensuelle d'extraits Geofabrik OSM vers PostGIS.
---

# OSM Geofabrik Ingestion

1. Lire `docs/context.md`, le script d'import et la configuration Flex Lua.
2. Vérifier l'URL de l'extrait et son fichier MD5, puis le filtre local osmium.
3. Conserver références de géométries, cache vérifié et sérialisation des imports.
4. Tester avec un petit extrait, puis un deuxième import et un checksum invalide.
5. Documenter brièvement les variables, changements de schéma et sources de
   données conformément aux instructions de documentation ; ne pas utiliser Overpass.
