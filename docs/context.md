# Contexte et décisions

## Architecture

Le frontend JavaScript utilise MapLibre et la fonction MVT existante. En local :
`Browser -> web-worker (8787) -> martin (3000) -> postgis (5432)`.
Le Worker sert les assets et relaie uniquement les tuiles de `trails_mvt` ;
Node et Wrangler s'exécutent dans Docker. La cible de production est un
Cloudflare Worker avec Static Assets et une origine Martin accessible en HTTPS,
éventuellement via Cloudflare Tunnel. Le Worker ne peut pas accéder au nom
Docker `martin` ni à un serveur `localhost` de la machine de développement.
Une éventuelle API métier Python ou Go reste indépendante.

Chaque lancement manuel ou mensuel télécharge les MD5 Geofabrik, vérifie les
PBF en cache et ne télécharge que ceux absents ou différents, puis fusionne les
extraits, filtre localement avec osmium et importe en Flex dans deux tables
PostGIS staging. Index et statistiques sont
préparés avant une transaction qui échange simultanément les deux tables
publiées. Martin appelle `public.trails_mvt` à chaque requête. Pas d'Overpass.
Les chemins et les relations de randonnée sont stockés séparément ; seule la
couche des chemins est actuellement exposée par la fonction MVT.

## Décisions courtes

- **Flex + Lua** : contrôle explicite des tags, des types de géométrie et du
  schéma ; l'import complet reste simple à reconstruire.
- **Martin plutôt que PMTiles statique** : filtres dynamiques sur les données
  PostGIS à la requête et nouveau jeu visible après swap, sans régénérer une
  archive. Coût : base active et calcul à chaque requête. PMTiles serait utile
  pour une distribution immuable ou hors ligne, sans ces filtres dynamiques.
- **Proxy Worker sans cache** : les filtres `highway` et `sac_scale` sont
  transmis à `trails_mvt` par query string ; les valeurs d'un même filtre sont
  séparées par une virgule (OR), les deux filtres sont combinés par AND.
  Les tuiles portent `no-store` pour
  éviter de masquer un swap ; actualiser la carte ouverte après un import.
  La couche MVT s'appelle `trails` et expose `highway`, `name`, `surface`,
  `sac_scale`, `access` et l'identifiant MVT `osm_id`. Les relations
  `osm_hiking_routes` ne sont pas exposées par cette fonction.
- **Staging + transaction** : un import ou un checksum défaillant ne remplace
  pas les données publiées. Les verrous DDL peuvent brièvement attendre ou
  bloquer les requêtes ; ce n'est pas une garantie de latence nulle.
- **MD5 Geofabrik** : détection d'erreurs de transfert, pas authentification
  cryptographique de la source. HTTPS et confiance dans Geofabrik restent
  nécessaires.

Voir le README pour le fonctionnement, les restrictions opérationnelles et les
commandes. En production, utiliser des versions/digests figés, des identités
séparées, des sauvegardes testées et une orchestration adaptée.
