# mudrock

Carte de chemins OpenStreetMap avec filtres dynamiques. Les extraits Geofabrik
sont importés dans PostGIS, puis servis en tuiles MVT par Martin au frontend
MapLibre via un Worker Cloudflare. Aucune requête Overpass. Architecture et
décisions : [docs/context.md](docs/context.md).

## Démarrage

Prérequis : Docker Compose, accès Internet et espace disque pour les extraits,
les tables et leurs index. L'import utilise un cache osm2pgsql de 1 Go.

```sh
cp .env.example .env
# Définir POSTGRES_PASSWORD dans .env.
docker compose up -d --build
docker compose run --rm osm-tools
```

Ouvrir <http://localhost:8787>. La base est vide avant le premier import ;
le frontend ne lance pas l'import. Configurer les ports et la région dans
`.env` : voir [.env.example](.env.example). Les identifiants PostgreSQL
doivent être compatibles avec une URL sans encodage. Ne pas utiliser le mot
de passe d'exemple hors d'un environnement local jetable.

Les sources web et le Worker sont montés pour le rechargement local. Après une
modification de l'import ou de Lua, reconstruire avec
`docker compose build osm-tools` avant de relancer l'import.

## Carte et filtres

- Fond : [OpenFreeMap](https://openfreemap.org/), style Liberty ; rendu :
  [MapLibre GL JS](https://maplibre.org/maplibre-gl-js/docs/).
- Données : [OpenStreetMap](https://www.openstreetmap.org/copyright), extraits
  [Geofabrik](https://download.geofabrik.de/) ; recherche :
  [Photon](https://photon.komoot.io/), qui reçoit le texte saisi.
- Filtres : tags OSM [`highway`](https://wiki.openstreetmap.org/wiki/Key:highway)
  (`track`, `path`, `footway`, `bridleway`) et
  [`sac_scale`](https://wiki.openstreetmap.org/wiki/Key:sac_scale) (difficulté,
  souvent absente des données). Les valeurs disponibles dans l'interface sont
  définies dans [index.html](apps/web/index.html).

La couche MVT `trails` expose `highway`, `name`, `surface`, `sac_scale`,
`access` et l'identifiant `osm_id`. Les relations
[`route=hiking` ou `route=foot`](https://wiki.openstreetmap.org/wiki/Key:route)
sont importées dans `osm_hiking_routes`, mais non exposées en MVT.

Les paramètres `highway` et `sac_scale` acceptent des valeurs exactes séparées
par des virgules : OR dans chaque filtre, AND entre les deux. Un filtre absent
ne restreint pas les résultats. Par défaut, l'interface sélectionne `track` et
`path`. Les paramètres inconnus sont ignorés.

## Configuration et exploitation

- **Import** : planifier `docker compose run --rm osm-tools` mensuellement
  avec un ordonnanceur externe. `GEOFABRIK_PBF_URLS` accepte plusieurs URL
  séparées par des virgules et remplace `GEOFABRIK_BASE_URL` et
  `GEOFABRIK_PBF_NAME`. Les extraits sont fusionnés et dédupliqués ; des dates
  différentes peuvent laisser subsister des objets d'un extrait plus ancien.
- **Fiabilité** : les PBF sont vérifiés par MD5 avant remplacement du cache
  (détection de corruption, pas authentification). Les deux tables staging sont
  indexées puis permutées dans une seule transaction. Un échec préserve les
  PBF vérifiés et les tables publiées. Le verrou d'import ne protège que les
  processus partageant le même volume `osm_data`.
- **Tuiles** : par défaut, le Worker relaie `/tiles/trails_mvt/{z}/{x}/{y}`
  sans cache ; actualiser une carte ouverte après import. En accès direct,
  définir `MARTIN_PUBLIC_URL` sur l'URL accessible au navigateur,
  `ENABLE_TILE_PROXY=false` et autoriser l'origine frontend par CORS. Une page
  HTTPS ne peut pas charger Martin en HTTP.
- **Services externes** : le fond et MapLibre nécessitent Internet. Le service
  Photon public convient aux recherches occasionnelles ; pour la production,
  configurer une instance adaptée dans [search.js](apps/web/src/search.js).
  Choisir un fournisseur de fond adapté au trafic et respecter son attribution.
- **Production** : exposer Martin au Worker par une origine HTTPS protégée ;
  `http://martin:3000` et `localhost` ne sont pas accessibles au Worker
  déployé. Figer les images et dépendances, limiter les privilèges et le
  trafic, gérer les secrets hors du dépôt, tester sauvegardes et restauration.
  Martin `latest` et son auto-publication des fonctions `public` sont des
  choix de développement ; utiliser une liste explicite en production.

Pour déployer le Worker, configurer ses variables publiques dans
[wrangler.toml](wrangler.toml) ou sur Cloudflare. Avec un jeton déjà exporté :

```sh
docker compose run --rm --no-deps -e CLOUDFLARE_API_TOKEN \
  -e MARTIN_INTERNAL_URL=https://martin.example.com web-worker \
  sh -c 'exec ./node_modules/.bin/wrangler deploy --keep-vars --var "MARTIN_INTERNAL_URL:$MARTIN_INTERNAL_URL"'
```

Remplacer l'origine d'exemple. Les variables `.env` de Compose ne sont pas
automatiquement celles du Worker déployé.

Les scripts SQL d'initialisation ne sont exécutés que sur un volume PostGIS
vierge. Pour mettre à jour une base existante, sauvegarder et vérifier la
compatibilité avant d'appliquer le SQL ; la commande remplace notamment la
fonction `public.trails_mvt` :

```sh
docker compose exec -T postgis sh -c 'psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < sql/init/01_trails_mvt.sql
docker compose restart martin
```

Ne pas supprimer le volume pour réparer une initialisation : il contient les
données. Les dépendances et privilèges liés aux tables doivent être gérés
explicitement lors du swap. Un import tué avec le code 137 peut nécessiter
une vérification des ressources Docker.

## Vérification

```sh
curl -fsS http://localhost:8787/api/config
curl -fsS 'http://localhost:8787/tiles/trails_mvt/0/0/0?highway=path,track&sac_scale=hiking' -o /tmp/trails.mvt
docker run --rm -v "$PWD:/app:ro" -w /app node:22.21.1-bookworm-slim npm test
docker build -t mudrock-osm-test -f docker/osm-tools/Dockerfile .
docker run --rm --entrypoint bash -v "$PWD/tests/osm_import.test.sh:/tmp/osm_import.test.sh:ro" mudrock-osm-test /tmp/osm_import.test.sh
docker compose exec -T postgis sh -c 'psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < tests/trails_mvt.sql
```

Adapter le port si `WEB_PORT` a changé. La tuile binaire peut être vide. Les
tests d'import utilisent des données synthétiques ; le test SQL utilise des
tables temporaires et annule sa transaction.
