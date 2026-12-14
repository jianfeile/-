# Trame · Émargement

Émargement numérique **utilisable hors connexion**, conçu pour tenir une promesse précise : un formateur fait signer une vraie demi-journée de formation depuis son téléphone, y compris en mode avion pendant plusieurs heures, et **aucune signature n’est perdue** à la resynchronisation.

Données de démonstration fictives uniquement. Aucune dépendance npm, aucune ressource externe au runtime (ni police, ni script, ni CDN).

## Ce que ça fait

- **Serveur** (`server.js`, Node ≥ 20, `node:http`) : sert l’application et une API JSON. Les données sont un journal **append-only** `data/events.jsonl` ; l’état est reconstruit au démarrage. Chaque enregistrement reçoit une empreinte `sha256(empreinte précédente + JSON canonique)` : toute modification a posteriori rompt la chaîne (`GET /api/verify`).
- **Application formateur** (PWA, `/app/`) : choix de la demi-journée → liste des apprenants (à signer / signé / absent) → pavé de signature plein écran (Pointer Events, doigt ou stylet) → retour à la liste. Le formateur signe en dernier pour clôturer. Une barre d’état permanente indique « Hors connexion — N signatures en attente » ou « Tout est synchronisé · dernière synchro hh:mm ».
- **File hors connexion** : roster et file d’événements sont dans IndexedDB ; un événement n’est retiré de la file qu’après accusé de réception du serveur. Synchronisation à l’ouverture, au retour du réseau (`online`), au retour au premier plan, toutes les 30 s en ligne, et via le bouton « Synchroniser », avec attente exponentielle en cas d’échec. Envoi par lots, idempotent par identifiant d’événement (UUID v4 généré sur l’appareil).
- **Administration** (`/admin/`) : création d’une session (demi-journées + apprenants), lien formateur à jeton aléatoire de 128 bits limité à **une** session (seul son SHA-256 est stocké), complétude par demi-journée (signés / attendus, formateur signé ou non), **feuille d’émargement A4 imprimable** (signatures, heure locale, mention « signé hors connexion, synchronisé le … », empreinte de chaque ligne), export CSV, et `GET /api/export/events?since=seq` pour un futur connecteur vers un outil de gestion de formation.
- **Fuseaux** : chaque session a un fuseau IANA (`Europe/Paris` ou `Africa/Abidjan`, déduit du site) ; les heures sont affichées dans ce fuseau dans l’application et dans les exports.
- **Doublons** : si la même personne signe sur deux appareils, les deux événements sont conservés ; l’export retient le plus ancien et signale le doublon.
- **Horloge** : un événement dont l’heure appareil est en avance de plus de 10 minutes sur la réception (ou très ancienne) est accepté mais **signalé** (`horloge_en_avance`, `horloge_suspecte`).

## Lancer en local

```bash
node server.js                      # génère et affiche un ADMIN_TOKEN si la variable est absente
ADMIN_TOKEN=mon-mot-de-passe node server.js
ADMIN_TOKEN=mon-mot-de-passe node tools/seed.js   # crée une session à Abidjan et une à Paris
```

Puis ouvrir `http://127.0.0.1:3000/admin/`, se connecter, générer un lien formateur et l’ouvrir sur le téléphone (**première visite en ligne**).

Variables : `PORT` (3000), `HOST` (127.0.0.1), `DATA_DIR` (`./data`), `ADMIN_TOKEN`, `ORG_NAME`.

Test bout en bout (Playwright + Chromium requis) :

```bash
node tools/e2e.js
```

## Déployer derrière HTTPS (région UE)

Les **service workers n’existent que dans un contexte sécurisé** (HTTPS, hors `localhost`) : sans HTTPS, pas de mise en cache de l’application, donc pas de rechargement hors connexion. Il faut aussi HTTPS pour que `navigator.storage.persist()` et l’installation sur l’écran d’accueil fonctionnent normalement. Placer le conteneur derrière un reverse proxy TLS (Caddy, Traefik, nginx, ou le routeur de la plateforme) hébergé dans une région UE.

```bash
docker build -t trame-emargement .
docker run -d --name emargement -p 127.0.0.1:3000:3000 \
  -e ADMIN_TOKEN='à-remplacer-par-un-secret-long' \
  -v emargement-data:/data trame-emargement
```

Exemple Caddy : `emargement.exemple.fr { reverse_proxy 127.0.0.1:3000 }` (certificat automatique).

**Sauvegardes** : tout l’état est dans `data/events.jsonl` (un seul fichier, append-only). Sauvegarder le volume `/data` au moins quotidiennement (copie du fichier, instantané de volume) et conserver une copie hors de l’hébergeur ; `GET /api/verify` contrôle l’intégrité de la copie restaurée. Le fichier contient les signatures (données personnelles) : chiffrer le volume et les sauvegardes, limiter l’accès.

## Sécurité

CSP sans script ni style inline (`script-src 'self'`), échappement de tout texte saisi (noms d’apprenants compris), taille de corps limitée, jetons comparés en temps constant, service statique sans traversée de répertoire, cookie d’administration `HttpOnly` + `SameSite=Strict` (+ `Secure` derrière HTTPS).

## Limites connues

- **Première visite en ligne obligatoire** (téléchargement de l’application et du roster). iOS Safari peut purger les données d’un site non installé après quelques jours d’inactivité : installer l’application sur l’écran d’accueil et synchroniser rapidement.
- **Pas de Background Sync sous iOS** : la synchronisation repose sur des déclencheurs au premier plan ; une signature faite hors connexion n’est envoyée que lorsque l’application est rouverte avec du réseau.
- L’empreinte prouve l’intégrité du journal côté serveur, pas l’identité du signataire : c’est une signature manuscrite numérisée, pas une signature électronique qualifiée. Les signatures sont remises sur l’appareil du formateur ; il n’y a pas d’authentification propre à l’apprenant.
- L’heure de signature est celle de l’appareil (signalée si incohérente) ; le serveur ne fait foi que pour l’heure de réception.
- Pas de révocation de lien formateur dans l’interface, pas d’annulation d’une absence saisie par erreur (un doublon peut être créé, le plus ancien est retenu), pas de modification d’une session après création, pas de gestion multi-organismes ni de comptes administrateurs multiples.
- Journal unique en mémoire : adapté à quelques milliers de signatures, pas à une charge importante. Un seul processus serveur (pas de réplication).
- Le roster est conservé dans IndexedDB (et non dans le cache du service worker) ; un lien formateur reste valable jusqu’à suppression manuelle du jeton dans le journal (non prévu).
- Test sur appareils réels (iOS Safari, Android Chrome) à faire avant la mission : les tests automatisés utilisent Chromium avec émulation tactile.

## Structure

```
server.js        serveur HTTP, API, statique
lib/             journal chaîné (store), feuille A4 et CSV (sheet), utilitaires
public/app/      PWA formateur (index.html, app.js, app.css, sw.js, manifest)
public/admin/    pages d’administration et feuille imprimable
tools/           seed.js, e2e.js, make-icons.js
```
