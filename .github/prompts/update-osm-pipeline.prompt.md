---
description: Faire évoluer l'ingestion Geofabrik et les filtres MVT
agent: agent
---

Fais évoluer le pipeline OSM selon ma demande. Lis d'abord `docs/context.md`,
`osm/trails.lua`, `osm/update_trails.sh`, `sql/init/01_trails_mvt.sql`,
`martin/martin.yaml` et `README.md`.

Pour un tag, mets en cohérence filtrage, Lua, tables initiales et staging,
fonction MVT, index si justifiés et documentation. Pour une région, vérifie
les URLs PBF et MD5 et conserve le téléchargement conditionnel. Préserve le
swap transactionnel des deux tables, l'absence d'Overpass, les erreurs
explicites et les données déjà publiées. Vérifie les imports initiaux et
répétés, les échecs et les filtres Martin avec des données représentatives.
