---
applyTo: "{docker-compose*.yml,**/Dockerfile,**/*.sh}"
---

# Infrastructure

- Scripts Bash avec `set -euo pipefail`, variables citées et erreurs explicites.
- Épingler les versions et, en production, les digests d'images et dépendances.
  L'exception locale Martin `latest` est documentée.
- Prévoir des healthchecks pour les dépendances, des volumes nommés pour les
  données persistantes et un utilisateur non-root si possible.
- Ne jamais intégrer de secrets aux images, dépôts ou journaux.
- Pour le Worker local, écouter sur `0.0.0.0` dans le conteneur et publier
  le port sur localhost ; conserver les dépendances hors des montages source.
- Préserver les données publiées en cas d'import interrompu et éviter les
  imports concurrents sur le même volume de travail.
