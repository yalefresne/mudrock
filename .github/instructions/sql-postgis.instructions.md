---
applyTo: "**/*.sql"
---

# SQL / PostGIS

- Stocker les géométries OSM en EPSG:4326 ; transformer en EPSG:3857 pour
  `ST_AsMVTGeom` et `ST_TileEnvelope`.
- Filtrer avec l'enveloppe transformée en 4326 pour utiliser l'index GiST,
  en tenant compte du buffer des tuiles.
- Indexer les géométries avec GiST et lancer `ANALYZE` après chaque import.
- Retourner des tuiles `ST_AsMVT` avec une couche et des attributs stables.
- Paramétrer les filtres, éviter le SQL dynamique et qualifier les tables.
- Ne pas déclarer `IMMUTABLE` une fonction qui lit des tables.
- Les deux tables de production sont échangées dans la même transaction.
