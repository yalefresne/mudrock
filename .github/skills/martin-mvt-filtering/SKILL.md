---
name: martin-mvt-filtering
description: Modifier ou vérifier les filtres dynamiques et les tuiles MVT exposées par Martin.
---

# Martin MVT Filtering

1. Examiner la signature de `public.trails_mvt`, les sources et la config Martin.
2. Préserver les filtres paramétrés, le préfiltre spatial GiST en 4326, la
   transformation 3857 et le buffer MVT.
3. Tester des tuiles avec et sans filtres, aucun résultat, coordonnées invalides
   et changement des données après swap ; vérifier le catalogue et le cache.
4. Mettre à jour la documentation concise des paramètres et attributs exposés ;
   citer les sources des tags OSM conformément aux instructions de documentation.
