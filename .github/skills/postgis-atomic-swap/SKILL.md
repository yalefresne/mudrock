---
name: postgis-atomic-swap
description: Modifier ou vérifier le swap atomique des tables PostGIS d'ingestion OSM.
---

# PostGIS Atomic Swap

1. Vérifier les schémas initiaux et les sorties Flex des deux tables staging.
2. Construire index GiST et attributaires, puis analyser les tables staging.
3. Échanger les deux tables dans une transaction courte ; les échecs doivent
   laisser les anciennes tables accessibles. Tester les lectures concurrentes.
4. Vérifier les dépendances, privilèges, index, plans et connexions Martin après
   le swap. Documenter les limites des verrous et les conditions de rollback.
