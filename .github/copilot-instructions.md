# Conventions du projet

- Lire `docs/context.md` et `README.md` avant de modifier le pipeline.
- Les données proviennent d'extraits Geofabrik : aucune requête Overpass.
- Ne jamais écrire de secret dans le code ou les journaux. Utiliser `.env`
  ignoré par Git et maintenir `.env.example` sans vrai secret.
- Shell : Bash, `set -euo pipefail`, variables citées, erreurs explicites.
- Lua : tables Flex explicites, tags absents tolérés, géométries adaptées.
- SQL : noms qualifiés, SRID cohérents, index et `ANALYZE` après import.
- Docker : images versionnées quand possible, healthchecks et volumes nommés.
  Martin `latest` est un choix de développement à figer avant la production.
- Construire les deux tables en staging, puis permuter ensemble en une seule
  transaction. Ne jamais modifier les tables publiées pendant l'import.
- Préserver le fichier source vérifié et les tables publiées en cas d'échec.
  Tester les filtres MVT, imports répétés et échecs avant livraison.
- Documentation : contexte bref, contenu concis destiné aux développeurs et
  sources cartographiques citées ; voir `.github/instructions/documentation.instructions.md`.
