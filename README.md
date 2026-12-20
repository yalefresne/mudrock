# mudrock — Chemins OSM dans PostGIS et Martin

Stack locale Geofabrik → osmium → osm2pgsql Flex → PostGIS → Martin MVT.
Aucune requête Overpass. Le contexte et les choix sont dans
[docs/context.md](docs/context.md).

## Prérequis et démarrage

Docker et Docker Compose avec accès Internet, espace disque pour le PBF,
l'extrait filtré, les deux jeux de tables et leurs index. Une région volumineuse
nécessite également suffisamment de RAM (cache osm2pgsql de 1 Go).

```sh
cp .env.example .env
# Modifier POSTGRES_PASSWORD dans .env avant de démarrer.
docker compose up -d postgis martin
docker compose run --rm osm-tools
```

Pour démarrer aussi l'interface et ses dépendances, sans Node installé sur
l'hôte :

```sh
docker compose up -d --build
```

Ouvrir <http://localhost:8787>. La base neuve est vide : exécuter
`docker compose run --rm osm-tools` pour importer l'extrait Geofabrik. Le
frontend ne déclenche jamais cet import. `WEB_PORT` et `MARTIN_PORT` dans
`.env` permettent de changer les ports publiés sur localhost ; le Worker utilise
toujours `http://martin:3000` dans le réseau Docker par défaut. Les sources
frontend, le Worker et `wrangler.toml` sont montés pour le rechargement local.

Le mot de passe, le nom de base et l'utilisateur doivent être composés de
caractères compatibles URL sans encodage, par exemple lettres, chiffres et
tirets : ils sont utilisés dans l'URL PostgreSQL de Martin. Ne pas utiliser
le mot de passe d'exemple en dehors d'un environnement local jetable.
Martin écoute uniquement sur `127.0.0.1:${MARTIN_PORT}`. `osm-tools` est un
service one-shot du profil `tools` ; son image est construite au premier run.
Après modification de son script ou de Lua, reconstruire avec
`docker compose build osm-tools` avant de relancer.

Au premier démarrage d'un volume PostGIS vierge, le SQL d'initialisation crée
les tables vides, leurs index et la fonction, après le script PostGIS fourni
par l'image. Le contrôle de santé vérifie également la présence de PostGIS et
de la fonction MVT. Si `postgres_data` existe déjà ou si l'initialisation a
échoué (par exemple `type "geometry" does not exist`),
les scripts `/docker-entrypoint-initdb.d` ne sont **pas** rejoués : sauvegarder
la base et appliquer explicitement le SQL après avoir vérifié sa compatibilité.
Cette commande installe l'extension PostGIS si nécessaire et crée les objets
manquants ; elle remplace également la définition de `public.trails_mvt` :

```sh
docker compose exec -T postgis sh -c 'psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < sql/init/01_trails_mvt.sql
docker compose restart martin
```

Cette mise à jour est notamment nécessaire sur une base existante pour
activer les filtres à valeurs multiples ; le redémarrage des conteneurs ne
réapplique pas automatiquement le SQL d'initialisation.

Le rôle PostgreSQL utilisé doit avoir les droits nécessaires pour installer
l'extension et créer les objets. Ne pas supprimer le volume pour réparer
l'initialisation : cela effacerait les données qu'il contient.

Les scripts précédents `scripts/trails.lua` et
`scripts/update_trails_postgis.sh` sont conservés mais ne sont pas utilisés par
cette stack. Si un ancien projet Compose utilise déjà le même volume
`postgres_data`, il sera réutilisé : contrôler le nom de projet et sauvegarder
avant tout changement.

## Vérification

```sh
docker compose exec postgis sh -c 'psql -X -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT (SELECT count(*) FROM public.osm_trails) AS trails, (SELECT count(*) FROM public.osm_hiking_routes) AS routes;"'
docker compose exec postgis sh -c 'psql -X -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = '\''public'\'' AND tablename IN ('\''osm_trails'\'', '\''osm_hiking_routes'\'');"'
curl -fsS "http://localhost:${MARTIN_PORT:-3000}/catalog"
curl -fsS "http://localhost:${MARTIN_PORT:-3000}/trails_mvt/0/0/0?highway=path&sac_scale=hiking" -o /tmp/trails.mvt
curl -fsS "http://localhost:${MARTIN_PORT:-3000}/trails_mvt/0/0/0?highway=path,track&sac_scale=hiking,mountain_hiking" -o /tmp/trails-multiple.mvt
curl -fsS http://localhost:8787/api/config
curl -fsS "http://localhost:8787/tiles/trails_mvt/0/0/0?highway=path&sac_scale=hiking" -o /tmp/trails-proxy.mvt
```

`MARTIN_PORT` dans `.env` est lu par Compose, pas automatiquement exporté dans
le shell : remplacer les ports dans les commandes `curl` si nécessaire. La
réponse est une tuile binaire, éventuellement vide ; sa couche s'appelle
`trails`. Les paramètres optionnels `highway` et `sac_scale` acceptent une ou
plusieurs valeurs exactes séparées par des virgules : les valeurs d'un même
paramètre sont combinées par OR, et les deux paramètres par AND ; absents, ils
ne filtrent pas. Les paramètres
inconnus sont ignorés. Les relations sont conservées dans
`osm_hiking_routes`, mais ne font pas partie de cette couche. Les objets sans
géométrie exploitable sont ignorés avec un avertissement. La géométrie des
relations est assemblée à partir de leurs membres ways disponibles : les
relations imbriquées ne sont pas développées.

Les tests ciblés s'exécutent eux aussi dans Docker :

```sh
docker run --rm -v "$PWD:/app:ro" -w /app node:22.21.1-bookworm-slim npm test
docker build -t mudrock-osm-test -f docker/osm-tools/Dockerfile .
docker run --rm --entrypoint bash -v "$PWD/tests/osm_import.test.sh:/tmp/osm_import.test.sh:ro" mudrock-osm-test /tmp/osm_import.test.sh
docker compose exec -T postgis sh -c 'psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < tests/trails_mvt.sql
```

Le test d'import utilise de petits extraits synthétiques et simule le
téléchargement et la base ; il ne modifie pas les données publiées. Le test SQL
utilise uniquement des tables temporaires et annule sa transaction.

## Frontend et Worker Cloudflare

Le navigateur charge MapLibre depuis un CDN et un fond OpenStreetMap ; ils
nécessitent Internet. Si le fond échoue, un fond uni reste visible. Si MapLibre
ou Martin est inaccessible, un message apparaît. Une tuile vide est normale :
la carte indique alors qu'aucun chemin n'est visible avec les filtres. Les
filtres permettent plusieurs sélections par catégorie ; retirer une pastille
avec sa croix. `sac_scale` est souvent absent dans OSM. Les couleurs
distinguent les quatre types de chemins. Cliquer
sur un chemin affiche ses attributs ; `osm_id` est l'identifiant MVT. Les
relations de randonnée ne sont pas encore publiées comme couche MVT.

La recherche de communes, forêts et lieux-dits utilise le service public
[Photon](https://photon.komoot.io/) basé sur OpenStreetMap ; le texte saisi
est transmis à ce service. Les suggestions commencent à trois caractères et
les requêtes sont temporisées. Les résultats dépendent des lieux indexés et
de leur nom dans OSM ; ils peuvent se trouver hors des régions importées et
donc sans chemins disponibles. Le serveur public est destiné aux recherches
très occasionnelles, sans garantie de disponibilité. Pour un usage régulier ou
en production, remplacer `PHOTON_URL` dans `apps/web/src/search.js` par
l'URL d'une instance Photon adaptée.

Par défaut `MARTIN_PUBLIC_URL=/tiles` et `ENABLE_TILE_PROXY=true`. Le
navigateur utilise le proxy de même origine ; le Worker ne relaie que
`/tiles/trails_mvt/{z}/{x}/{y}` et les filtres autorisés. Il envoie
`Cache-Control: no-store` : pas de cache edge qui masquerait le swap, mais
actualiser une carte déjà ouverte après l'import. Configurer `DEFAULT_CENTER`
en longitude,latitude et `DEFAULT_ZOOM` dans `.env` pour le développement.
En mode direct, définir `MARTIN_PUBLIC_URL` sur l'URL de base HTTP(S) de
Martin accessible **au navigateur**, `ENABLE_TILE_PROXY=false`, et configurer
CORS côté Martin/reverse proxy pour l'origine exacte du frontend. La page
HTTPS ne peut pas charger Martin en HTTP (mixed content).

Pour déployer, créer/configurer un Worker Cloudflare et rendre Martin accessible
au Worker par une URL HTTPS. Par exemple, Cloudflare Tunnel peut exposer le
Martin local via un nom de domaine HTTPS : `http://martin:3000` et `localhost`
ne sont pas accessibles depuis le Worker déployé. Protéger l'origine et limiter
le trafic ; si une authentification est requise, prévoir une intégration
spécifique avec secrets côté Worker, non implémentée ici. Configurer les
variables publiques dans `wrangler.toml` ou la configuration de déploiement.
Avec un jeton Cloudflare déjà exporté dans l'environnement local :

```sh
docker compose run --rm --no-deps -e CLOUDFLARE_API_TOKEN \
  -e MARTIN_INTERNAL_URL=https://martin.example.com web-worker \
  sh -c 'exec ./node_modules/.bin/wrangler deploy --var "MARTIN_INTERNAL_URL:$MARTIN_INTERNAL_URL"'
```

Remplacer l'URL d'exemple par la vraie origine ; ne pas mettre le jeton dans le
dépôt, la commande ou les logs. Les variables `.env` de Compose ne sont pas
automatiquement les variables du Worker déployé. En production, choisir un
fournisseur de fond compatible avec le volume et respecter sa politique
d'utilisation, ainsi que l'attribution OpenStreetMap. Les CDN et le fond OSM
reçoivent les requêtes des navigateurs.

## Mises à jour et exploitation

Planifier une exécution mensuelle de `docker compose run --rm osm-tools` depuis
un ordonnanceur externe ; aucun cron n'est installé par défaut. Pour plusieurs
régions, renseigner dans `.env` les URL complètes des extraits PBF, séparées
par des virgules sans espaces :

```sh
GEOFABRIK_PBF_URLS=https://download.geofabrik.de/europe/france/ile-de-france-latest.osm.pbf,https://download.geofabrik.de/europe/france/bretagne-latest.osm.pbf
```

Cette liste remplace `GEOFABRIK_BASE_URL` et `GEOFABRIK_PBF_NAME` lorsqu'elle
est renseignée. Sinon, ces deux variables restent utilisables pour un extrait.
Chaque fichier `.md5` est téléchargé avant son PBF. Un PBF conservé dans le
volume `osm_data` n'est pas retéléchargé si son checksum correspond ; sinon,
il est téléchargé et vérifié avant de remplacer le cache. L'import est toujours
rejoué pour récupérer d'un import interrompu. Les extraits sont fusionnés avant
filtrage : les objets communs ne sont importés qu'une fois et leur version la
plus récente est retenue.
Les extraits peuvent avoir des dates différentes : sans historique complet,
un objet supprimé ou sorti d'un extrait récent peut subsister s'il est présent
dans un autre extrait plus ancien. Prévoir l'espace disque nécessaire à
l'ensemble des PBF, au fichier fusionné et au fichier filtré.

Si le filtrage `osmium` échoue avec le code 137, il a reçu SIGKILL : un manque
de mémoire ou une limite mémoire Docker est une cause possible, mais pas la
seule. Surveiller `docker stats` pendant l'import et vérifier les ressources
allouées dans Docker Desktop ; augmenter la mémoire si nécessaire. Les PBF
validés et les tables publiées restent disponibles avant de relancer.

Le verrou de fichier empêche les imports concurrents partageant **le même
volume local**. Ne pas lancer deux pipelines partageant la base mais pas ce
volume ; en environnement distribué, ajouter un verrou distribué. Les fichiers
temporaires sont supprimés à la sortie normale ou en cas d'erreur, sauf
interruption brutale (SIGKILL ou panne). Les tables staging résiduelles seront
recréées au prochain import. Un checksum invalide ou un échec d'import ne
change pas les tables publiées ; si le PBF et le MD5 ont changé entre les deux
téléchargements, relancer. MD5 sert uniquement à détecter une corruption
accidentelle, pas à authentifier les données.

Le swap est une transaction courte avec délai maximal de 30 secondes pour
l'acquisition des verrous : les lectures peuvent attendre, mais ne voient
jamais un état intermédiaire. Les dépendances SQL, vues, clés étrangères ou
privilèges liés aux anciennes tables peuvent empêcher le `DROP` ou ne pas
suivre les nouvelles tables ; les gérer explicitement avant ajout. Martin
désactive son cache pour rendre le nouveau jeu visible immédiatement.

En production : figer versions **et digests** (notamment Martin `latest`, et
les paquets Debian), définir des rôles séparés à privilèges minimaux, gérer les
secrets hors Compose, activer sauvegardes/restaurations testées, supervision,
alertes et stratégie de reprise. Dimensionner stockage, mémoire et verrous ;
prévoir TLS, reverse proxy, authentification, limitations de débit et CORS
restrictif. L'auto-publication Martin est limitée aux fonctions `public` mais
toute fonction compatible qui y est ajoutée peut devenir visible : préférer
une liste explicite de sources et un rôle de lecture dédié en production.
Respecter la licence et l'attribution © OpenStreetMap contributors.
