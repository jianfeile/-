# Trame · Émargement

Émargement numérique **utilisable hors connexion**, conçu pour tenir une promesse précise : un formateur fait signer une vraie demi-journée de formation depuis son téléphone, y compris en mode avion pendant plusieurs heures, et **aucune signature n’est perdue** à la resynchronisation.

Données de démonstration fictives uniquement. Aucune dépendance npm, aucune ressource externe au runtime (ni police, ni script, ni CDN).

## Ce que ça fait

- **Serveur** (`server.js`, Node ≥ 20, `node:http`) : sert l’application et une API JSON. Les données sont un journal **append-only** `data/events.jsonl` ; l’état est reconstruit au démarrage. Chaque enregistrement reçoit une empreinte `sha256(empreinte précédente + JSON canonique)` : toute modification a posteriori rompt la chaîne (`GET /api/verify`).
- **Application formateur** (PWA, `/app/`) : choix de la demi-journée → liste des apprenants (à signer / signé / absent) → pavé de signature plein écran (Pointer Events, doigt ou stylet) → retour à la liste. Le formateur signe en dernier pour clôturer. Une barre d’état permanente indique « Hors connexion — N signatures en attente » ou « Tout est synchronisé · dernière synchro hh:mm ».
- **File hors connexion** : roster et file d’événements sont dans IndexedDB ; un événement n’est retiré de la file qu’après accusé de réception du serveur. Synchronisation à l’ouverture, au retour du réseau (`online`), au retour au premier plan, toutes les 30 s en ligne, et via le bouton « Synchroniser », avec attente exponentielle en cas d’échec. Envoi par lots, idempotent par identifiant d’événement (UUID v4 généré sur l’appareil).
- **Administration** (`/admin/`) : création d’une session (demi-journées + apprenants), lien formateur à jeton aléatoire de 128 bits limité à **une** session (seul son SHA-256 est stocké), complétude par demi-journée (signés / attendus, formateur signé ou non), **feuille d’émargement A4 imprimable** (signatures, heure locale, mention « signé hors connexion, synchronisé le … », empreinte de chaque ligne), export CSV, et `GET /api/export/events?since=seq` pour un futur connecteur vers un outil de gestion de formation.
- **Fuseaux** : chaque session a un fuseau IANA (`Europe/Paris` ou `Africa/Abidjan`, déduit du site) ; les heures sont affichées dans ce fuseau dans l’application et dans les exports.
- **Doublons et corrections** : si la même personne signe sur deux appareils, les deux événements sont conservés ; l’export applique la règle suivante : un événement `horloge_suspecte` ne prime jamais sur un événement sans ce drapeau ; parmi les autres, la **correction la plus récente** (ordre de réception, pas l’heure de l’appareil) l’emporte ; sans correction, le plus ancien **à horloge fiable** est retenu, et le doublon est signalé. Une absence saisie par erreur (ou un retardataire) se corrige depuis l’application : toucher la ligne « Absent·e » ouvre le pavé ; l’événement porte `correction: true`, **prime** sur les précédents (sauf horloge suspecte), et l’absence initiale reste au journal.
- **Horloge et créneau** : chaque signature est contrôlée à la réception et reçoit, le cas échéant, des drapeaux : `horloge_en_avance` (> 10 min dans le futur), `horloge_suspecte` (avant 2024 ou plus de 45 jours), `ecart_horloge` (retard > 10 min alors que l’appareil se disait en ligne), `hors_creneau` (heure locale de la session en dehors de la demi-journée, tolérance 30 min), `correction`. Un enregistrement portant ces drapeaux ne supplante jamais un enregistrement fiable. La feuille et le CSV affichent la **date et l’heure** ; la mention « signé hors connexion » ne vient que du drapeau déclaré par l’appareil.
- **Liens formateur** : jeton de 128 bits, un seul par session, **expire 7 jours après la dernière demi-journée** (réductible), **révocable** depuis l’administration (« Liens émis » → Révoquer) ; création et révocation sont des événements du journal chaîné.
- **Intégrité du journal** : le fichier n’est jamais tronqué en silence. À chaque écriture, la tête de chaîne (seq + empreinte) est ajoutée à `data/anchors.jsonl`. Au démarrage, une ligne illisible, une rupture de chaîne ou un journal plus court que l’ancrage (troncature, suppression de la dernière ligne) place le serveur en **lecture seule** avec alerte (console, `/api/health`, bandeau d’administration) ; les clients gardent leur file. Seule exception : la ligne finale incomplète d’un arrêt brutal, quand l’ancrage prouve qu’aucun enregistrement acquitté n’est perdu, est écartée **après copie** dans `events.jsonl.quarantine-<date>`. `RECOVER=quarantine` force cette isolation de la partie invalide (original conservé). Chaque feuille imprime seq et tête de chaîne : les conserver hors du serveur (e-mail, coffre) constitue un ancrage externe.
- **Administration protégée** : essais de connexion limités par adresse (verrouillage progressif, 429 + `Retry-After`) et globalement ; le cookie contient un identifiant de session aléatoire, jamais le mot de passe. Derrière un reverse proxy, définir `TRUST_PROXY=1` pour lire l’adresse client dans `X-Forwarded-For`. **Ne l’activer que derrière un vrai reverse proxy** : sans proxy, n’importe quel client pourrait falsifier cet en-tête et contourner la limitation par adresse. Le plafond global (200 échecs/min) ne bloque pas une requête présentant le bon jeton ou un cookie de session valide ; la table des adresses est purgée périodiquement et plafonnée à 10 000 entrées.

## Lancer en local

```bash
node server.js                      # génère et affiche un ADMIN_TOKEN si la variable est absente
ADMIN_TOKEN=mon-mot-de-passe node server.js
ADMIN_TOKEN=mon-mot-de-passe node tools/seed.js   # crée une session à Abidjan et une à Paris
```

Puis ouvrir `http://127.0.0.1:3000/admin/`, se connecter, générer un lien formateur et l’ouvrir sur le téléphone (**première visite en ligne**).

Variables : `PORT` (3000), `HOST` (127.0.0.1), `DATA_DIR` (`./data`), `ADMIN_TOKEN` (≥ 16 caractères conseillés), `ORG_NAME`, `TRUST_PROXY` (0), `RECOVER` (vide ; `quarantine`).

Test bout en bout (Playwright + Chromium requis) :

```bash
node tools/e2e.js
```

## Déployer derrière HTTPS (région UE)

Procédure complète sur une VM Debian/Ubuntu (Caddy, systemd, sauvegarde, effacement) : [deploy/DEPLOIEMENT.md](deploy/DEPLOIEMENT.md).

Les **service workers n’existent que dans un contexte sécurisé** (HTTPS, hors `localhost`) : sans HTTPS, pas de mise en cache de l’application, donc pas de rechargement hors connexion. Il faut aussi HTTPS pour que `navigator.storage.persist()` et l’installation sur l’écran d’accueil fonctionnent normalement. Placer le conteneur derrière un reverse proxy TLS (Caddy, Traefik, nginx, ou le routeur de la plateforme) hébergé dans une région UE.

```bash
docker build -t trame-emargement .
docker run -d --name emargement -p 127.0.0.1:3000:3000 \
  -e ADMIN_TOKEN='à-remplacer-par-un-secret-long' \
  -v emargement-data:/data trame-emargement
```

Exemple Caddy : `emargement.exemple.fr { reverse_proxy 127.0.0.1:3000 }` (certificat automatique).

**Sauvegardes** : tout l’état est dans `data/events.jsonl` (un seul fichier, append-only). Sauvegarder le volume `/data` (`events.jsonl` **et** `anchors.jsonl`) au moins quotidiennement (copie du fichier, instantané de volume) et conserver une copie hors de l’hébergeur ; `GET /api/verify` contrôle l’intégrité de la copie restaurée. Le fichier contient les signatures (données personnelles) : chiffrer le volume et les sauvegardes, limiter l’accès.

## Données conservées sur l’appareil

Tout est dans IndexedDB (base `trame-emargement`, stores `meta`, `queue`, `done`) ; ni `localStorage` ni `sessionStorage` ne sont utilisés, et le service worker ne met en cache que la coquille de l’application (jamais `/api`).

- **Signatures (images) et événements en file** : conservés jusqu’à leur synchronisation ; effacés de l’appareil dès que le serveur en accuse réception.
- **Liste des participants, session, jeton formateur, statuts de présence** : conservés sur l’appareil pour le fonctionnement hors connexion. Ils sont effacés :
  - par le formateur, à la fin du test, avec le bouton « Effacer les données de cet appareil » (liste des demi-journées, après confirmation) ; le bouton est inactif tant que des signatures sont en attente ou qu’une synchronisation est en cours ;
  - automatiquement quand le serveur répond 401 (lien inconnu, révoqué ou expiré) et que la file est vide.
- **Lien révoqué ou expiré avec des signatures en attente** : rien n’est effacé, la liste reste visible et l’export JSON local est proposé ; pas d’effacement automatique dans ce cas. La file n’est vidée que par synchronisation avec un lien valide, ou en passant à un nouveau lien après export ; l’effacement s’applique ensuite normalement.
- Un effacement vide tous les stores et supprime le jeton : recharger la page n’affiche plus rien tant que le lien formateur n’est pas rouvert. Les signatures déjà synchronisées restent sur le serveur.

## Sécurité

CSP sans script ni style inline (`script-src 'self'`), échappement de tout texte saisi (noms d’apprenants compris), taille de corps limitée, jetons comparés en temps constant, service statique sans traversée de répertoire, cookie d’administration `HttpOnly` + `SameSite=Strict` (+ `Secure` derrière HTTPS).

## Limites connues

- **Première visite en ligne obligatoire** (téléchargement de l’application et du roster). iOS Safari peut purger les données d’un site non installé après quelques jours d’inactivité : installer l’application sur l’écran d’accueil et synchroniser rapidement.
- **Pas de Background Sync sous iOS** : la synchronisation repose sur des déclencheurs au premier plan ; une signature faite hors connexion n’est envoyée que lorsque l’application est rouverte avec du réseau.
- L’empreinte prouve l’intégrité du journal côté serveur, pas l’identité du signataire : c’est une signature manuscrite numérisée, pas une signature électronique qualifiée. Les signatures sont remises sur l’appareil du formateur ; il n’y a pas d’authentification propre à l’apprenant.
- L’heure de signature est celle de l’appareil (signalée si incohérente) ; le serveur ne fait foi que pour l’heure de réception.
- L’ancrage local (`anchors.jsonl`) est sur le même disque que le journal : un adversaire capable de modifier les deux fichiers n’est détecté que par un ancrage externe (seq + tête imprimés sur les feuilles, `GET /api/admin/anchor`, à conserver ailleurs). La révocation est effective à la prochaine requête du formateur ; ses signatures en file restent exportables sur l’appareil mais ne sont pas acceptées.
- La correction ne remplace que l’état « absent » (usage prévu) ; pas d’annulation d’une signature, pas de modification d’une session après création, pas de multi-organismes ni de comptes administrateurs multiples. Les sessions d’administration sont en mémoire (reconnexion après redémarrage).
- Si le journal est en lecture seule, aucune signature n’est acceptée : les appareils gardent leur file (aucune perte) jusqu’à rétablissement.
- Le pavé de signature exige un pointeur (doigt, stylet, souris) ; il n’existe pas d’alternative clavier à la signature manuscrite (le focus, la navigation Tab et Échap fonctionnent). Un export JSON local de la file est proposé si le serveur refuse le lien.
- Plusieurs pages A4 : l’en-tête (session, date, demi-journée) est répété et « Page x / y » s’imprime via les boîtes de marge CSS (Chromium récent ; d’autres navigateurs peuvent omettre la numérotation).
- Test sur appareils réels (iOS Safari, Android Chrome) à faire avant la mission : les tests automatisés utilisent Chromium avec émulation tactile.

## Structure

```
server.js        serveur HTTP, API, statique
lib/             journal chaîné (store), feuille A4 et CSV (sheet), utilitaires
public/app/      PWA formateur (index.html, app.js, app.css, sw.js, manifest)
public/admin/    pages d’administration et feuille imprimable
tools/           seed.js, e2e.js, make-icons.js
```
