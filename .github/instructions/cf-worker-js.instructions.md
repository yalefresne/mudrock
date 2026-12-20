---
applyTo: "{src/worker.js,wrangler.*,apps/web/**/*.js}"
---

# Frontend et Cloudflare Workers

- Utiliser des modules ESM et les API Web compatibles Workers, sans API Node
  dans le Worker ni secrets exposés au navigateur.
- Garder le proxy limité aux tuiles attendues et valider les entrées. Ne pas
  mettre en cache les tuiles dynamiques sans stratégie d'invalidation au swap.
- Préférer les requêtes de même origine ; si CORS est nécessaire, autoriser
  explicitement les seules origines de confiance.
- Signaler les erreurs réseau et conserver les attributions OpenStreetMap.
