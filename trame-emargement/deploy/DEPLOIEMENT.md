# Déploiement de Trame · Émargement sur un serveur Debian / Ubuntu

Procédure pas à pas pour une machine virtuelle neuve (Debian 12 ou Ubuntu 22.04/24.04), avec HTTPS automatique. Les commandes se lancent en `root` (ou précédées de `sudo`).

Fichiers de ce dossier : `Caddyfile` (reverse proxy HTTPS), `trame-emargement.service` (service systemd), `sauvegarde.sh` (sauvegarde quotidienne).

**Pourquoi HTTPS est indispensable** : sans lui, le service worker n’est pas installé et l’application ne se recharge pas hors connexion.

## 0. Prérequis

- Une VM de 1 vCPU / 1 Go de RAM suffit pour un test ; disque de 10 Go.
- Un nom de domaine (ex. `emargement.exemple.fr`) et la possibilité d’y créer un enregistrement DNS.
- Ports 80 et 443 ouverts depuis Internet (nécessaires à l’obtention du certificat) ; le port 22 (SSH) de préférence limité à vos adresses.
- Le serveur doit être hébergé dans l’Union européenne (France si le contrat le prévoit).

## 1. DNS

Chez le gestionnaire du domaine, créer un enregistrement **A** : `emargement.exemple.fr` → adresse IPv4 publique de la VM (et **AAAA** si la VM a une adresse IPv6). Vérifier la propagation (depuis votre poste, ou depuis la VM après la section 2) :

```bash
dig +short emargement.exemple.fr
```

## 2. Paquets système

```bash
apt-get update && apt-get install -y curl ca-certificates gnupg git ufw openssl dnsutils rsync
```

**Node 22** (dépôt NodeSource) :

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
apt-get install -y nodejs
node -v        # v22.x
```

**Caddy** (dépôt officiel, voir la documentation de Caddy pour la version à jour) :

```bash
apt-get install -y debian-keyring debian-archive-keyring apt-transport-https
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
apt-get update && apt-get install -y caddy
```

(Sur Ubuntu, `apt-get install caddy` installe aussi une version plus ancienne de Caddy 2, suffisante pour ce `Caddyfile`.)

Pare-feu :

```bash
ufw allow OpenSSH && ufw allow 80/tcp && ufw allow 443/tcp && ufw --force enable
```

## 3. Utilisateur, dossiers, code

```bash
useradd --system --home-dir /var/lib/trame-emargement --shell /usr/sbin/nologin trame
install -d -o trame -g trame -m 700 /var/lib/trame-emargement
install -d -o root  -g root  -m 700 /var/backups/trame-emargement
# Le dépôt contient d’autres dossiers (démonstration, etc.) : ne copier que le dossier trame-emargement/.
# Depuis votre poste, à la racine du dépôt (exclut les données locales) :
#   rsync -a --exclude data --exclude node_modules trame-emargement/ root@<IP-de-la-VM>:/opt/trame-emargement/
install -d -o root -g root -m 755 /opt/trame-emargement
chown -R root:root /opt/trame-emargement
```

Le code appartient à `root` et reste en lecture seule pour le service ; seul `/var/lib/trame-emargement` est modifiable par l’utilisateur `trame`.

## 4. Fichier d’environnement (secret)

Le jeton d’administration ne se trouve ni dans le dépôt ni dans le fichier de service :

```bash
umask 077
printf 'ADMIN_TOKEN=%s\n' "$(openssl rand -hex 32)" > /etc/trame-emargement.env
chown root:root /etc/trame-emargement.env && chmod 600 /etc/trame-emargement.env
cat /etc/trame-emargement.env       # à copier dans un gestionnaire de mots de passe
```

Variable à renseigner pour un essai réel, sur une ligne supplémentaire du même fichier : `ORG_NAME=Nom affiché` (sans elle, les feuilles A4 et l’application affichent « École Exemple de Management (démo) »). Les autres (`HOST`, `PORT`, `DATA_DIR`, `TRUST_PROXY`) sont fixées dans le fichier de service ; `TRUST_PROXY=1` est correct ici parce que l’application n’écoute que sur `127.0.0.1`, derrière Caddy.

## 5. Services

```bash
cp /opt/trame-emargement/deploy/trame-emargement.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now trame-emargement
systemctl status trame-emargement --no-pager
curl -s http://127.0.0.1:3000/api/health      # {"ok":true,"seq":0,"readOnly":false}
```

Caddy : copier le `Caddyfile`, y remplacer `emargement.exemple.fr` par votre domaine, puis recharger.

```bash
cp /opt/trame-emargement/deploy/Caddyfile /etc/caddy/Caddyfile
nano /etc/caddy/Caddyfile
mkdir -p /var/log/caddy && chown caddy:caddy /var/log/caddy
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
systemctl reload caddy || systemctl restart caddy
```

## 6. Vérifier HTTPS

```bash
curl -s -D - -o /dev/null https://emargement.exemple.fr/api/health | head -15
curl -s  https://emargement.exemple.fr/api/health
```

Attendu (requête GET : `curl -sI` envoie un HEAD, que l’application refuse par un 404) : `HTTP/2 200`, un en-tête `Strict-Transport-Security`, et `{"ok":true,...}`. Si le certificat n’est pas obtenu : `journalctl -u caddy -n 50` (cause fréquente : DNS pas encore propagé, port 80 fermé).

## 7. Données de démonstration (facultatif)

```bash
set -a; . /etc/trame-emargement.env; set +a
node /opt/trame-emargement/tools/seed.js https://emargement.exemple.fr
```

Le script crée deux sessions fictives et affiche les liens formateur. Pour une vraie mission, ne pas l’exécuter : créer les sessions depuis `https://emargement.exemple.fr/admin/` (connexion avec `ADMIN_TOKEN`). À ouvrir **en ligne** une première fois sur chaque téléphone.

## 8. Sauvegarde quotidienne (chiffrée)

Chaque archive est **chiffrée (gpg, AES-256) avant d’être écrite** : aucune archive en clair n’existe sur le disque, ni dans `/var/backups`, ni chez le stockage distant. Le script refuse de s’exécuter sans phrase secrète valide.

**8.1 Créer la phrase secrète** (une seule fois, en root) :

```bash
apt-get install -y gnupg
openssl rand -base64 48 > /etc/trame-emargement.backup-pass
chmod 600 /etc/trame-emargement.backup-pass
cat /etc/trame-emargement.backup-pass     # à copier tout de suite dans le gestionnaire de mots de passe
```

**Conserver une copie de cette phrase HORS du serveur** (gestionnaire de mots de passe de l’entreprise, accès restreint). Si le serveur est perdu et que la phrase n’existe qu’à cet endroit, **toutes les sauvegardes sont définitivement inutilisables**. Ne jamais l’envoyer par courriel, ne pas la stocker dans le même espace que les sauvegardes distantes. Le chemin peut être changé avec la variable `BACKUP_PASSPHRASE_FILE`.

**8.2 Planifier et essayer** :

```bash
cat > /etc/cron.d/trame-emargement <<'EOF'
# Sauvegarde quotidienne à 02:30 (heure du serveur)
30 2 * * * root /opt/trame-emargement/deploy/sauvegarde.sh >> /var/log/trame-sauvegarde.log 2>&1
EOF
chmod +x /opt/trame-emargement/deploy/sauvegarde.sh /opt/trame-emargement/deploy/restauration.sh
/opt/trame-emargement/deploy/sauvegarde.sh        # premier essai à la main
ls -l /var/backups/trame-emargement/              # uniquement des .tar.gz.gpg et .tar.gz.gpg.sha256
```

Le script archive tout `/var/lib/trame-emargement` (donc `events.jsonl` **et** `anchors.jsonl`), chiffre, écrit une somme SHA-256 de l’archive chiffrée, et supprime les archives de plus de 30 jours. Il est refusé (code de sortie non nul, message en français) si le fichier de phrase est absent, vide, ou lisible par le groupe ou les autres.

**Copie hors du serveur** (recommandée : une sauvegarde sur le même disque ne protège pas d’une perte de la VM). Avec un stockage objet compatible S3 :

```bash
apt-get install -y rclone
rclone config                  # créer un « remote » ; les clés restent dans /root/.config/rclone/rclone.conf
chmod 600 /root/.config/rclone/rclone.conf
```

Puis, dans `/etc/cron.d/trame-emargement`, préfixer la commande : `RCLONE_REMOTE=nom-du-remote:nom-du-bucket/emargement`. Seuls les fichiers déjà chiffrés (`.tar.gz.gpg` et leur somme) sont envoyés. Bucket privé, accès restreint.

**8.3 Restauration et exercice (obligatoire avant le premier test réel)**. `restauration.sh` vérifie la somme SHA-256, déchiffre dans un répertoire **vide** et ne touche jamais aux données en place :

```bash
mkdir /var/lib/trame-emargement.restauration
/opt/trame-emargement/deploy/restauration.sh \
  /var/backups/trame-emargement/emargement-<date>.tar.gz.gpg /var/lib/trame-emargement.restauration
diff -r /var/lib/trame-emargement /var/lib/trame-emargement.restauration && echo identique
```

Pour restaurer pour de bon, le script affiche les étapes : arrêter le service, déplacer `DATA_DIR` de côté, y mettre le répertoire restauré (`chown -R trame:trame`, `chmod 700`), redémarrer, puis contrôler `/api/health` et `/api/verify` (section 10).

**Exercice à faire au moins une fois, y compris la restauration depuis la copie distante avec la phrase prise dans le gestionnaire de mots de passe** (et non depuis le fichier du serveur) : c’est la seule preuve que la sauvegarde est exploitable. Supprimer ensuite le répertoire d’essai (`find /var/lib/trame-emargement.restauration -mindepth 1 -delete`, il contient des données).

## Chiffrement au repos

La sauvegarde est chiffrée par le script. Les **données vives** (`DATA_DIR`) et le disque de la VM doivent l’être aussi (engagement : stockage chiffré au repos si l’hébergeur le garantit, à défaut chiffrement du volume de données).

1. **Vérifier chez l’hébergeur français retenu** si les volumes de bloc (disque de la VM, instantanés) sont chiffrés au repos, et obtenir la réponse par écrit (page de documentation ou contrat). Si c’est garanti, noter la référence dans le dossier de conformité : rien d’autre à faire pour `DATA_DIR`.
2. **Si ce n’est pas garanti** : placer `DATA_DIR` sur un conteneur ou un volume chiffré LUKS. Commandes **[non testé ici]**, à valider sur une VM d’essai avant la mission. Exemple avec un fichier conteneur de 2 Go :

```bash
apt-get install -y cryptsetup
systemctl stop trame-emargement
dd if=/dev/zero of=/var/lib/trame-emargement.luks bs=1M count=2048 status=progress
chmod 600 /var/lib/trame-emargement.luks
cryptsetup luksFormat /var/lib/trame-emargement.luks        # saisir une phrase de déverrouillage (aussi dans le gestionnaire de mots de passe)
cryptsetup open /var/lib/trame-emargement.luks trame-data
mkfs.ext4 /dev/mapper/trame-data
mv /var/lib/trame-emargement /var/lib/trame-emargement.clair
mkdir /var/lib/trame-emargement
mount /dev/mapper/trame-data /var/lib/trame-emargement
cp -a /var/lib/trame-emargement.clair/. /var/lib/trame-emargement/
chown trame:trame /var/lib/trame-emargement && chmod 700 /var/lib/trame-emargement
systemctl start trame-emargement
# contrôler /api/verify, puis effacer l’ancienne copie en clair :
find /var/lib/trame-emargement.clair -type f -exec shred -u {} + && rm -r /var/lib/trame-emargement.clair
```

   Avec un volume de bloc dédié fourni par l’hébergeur, remplacer le fichier par le périphérique (`cryptsetup luksFormat /dev/sdX`).
3. **Contrepartie** : après chaque redémarrage de la VM, le volume reste fermé et le service ne peut pas démarrer tant qu’un administrateur ne l’a pas déverrouillé à la main (`cryptsetup open …`, `mount …`, `systemctl start trame-emargement`). Ne pas écrire la phrase de déverrouillage sur le serveur (pas de fichier clé) : sinon le chiffrement n’apporte rien. Prévoir ce geste dans l’astreinte. Attention : si le volume est fermé, `/var/lib/trame-emargement` est un simple dossier vide ; vérifier avec `mountpoint -q /var/lib/trame-emargement` avant d’activer le cron, pour ne pas sauvegarder un répertoire vide.
4. Poste de travail : disque chiffré (FileVault, BitLocker ou LUKS) sur tout poste qui détient une copie, un export ou la phrase secrète.

## 9. Mise à jour

```bash
/opt/trame-emargement/deploy/sauvegarde.sh        # sauvegarde avant toute mise à jour
# Recopier le dossier trame-emargement/ depuis votre poste (même commande rsync qu’à la section 3), puis :
systemctl restart trame-emargement
curl -s http://127.0.0.1:3000/api/health
```

Les sessions d’administration sont en mémoire : une reconnexion est nécessaire après chaque redémarrage. Les appareils des formateurs gardent leur file et se resynchronisent.

## 10. Santé et intégrité

- **Santé** (sans authentification) : `curl -s https://emargement.exemple.fr/api/health` renvoie `{"ok":true,"seq":N,"readOnly":false}`. `ok:false` ou `readOnly:true` signifie que le journal est en lecture seule (anomalie détectée) : aucune signature n’est acceptée, les téléphones conservent leur file. Voir `journalctl -u trame-emargement -n 50`, restaurer la dernière sauvegarde, ou examiner le journal (voir le README, variable `RECOVER`).
- **Chaîne d’empreintes** (administrateur) :

```bash
set -a; . /etc/trame-emargement.env; set +a
curl -s -H "Authorization: Bearer $ADMIN_TOKEN" https://emargement.exemple.fr/api/verify
```

Réponse attendue : `{"ok":true,"count":N,"seq":N,"head":"…"}`. L’empreinte de tête (`head`) et `seq` figurent aussi sur les feuilles d’émargement imprimées et via `/api/admin/anchor` : en conserver une copie hors du serveur (e-mail, coffre) constitue un ancrage externe.
- **Journaux** : `journalctl -u trame-emargement`, `/var/log/caddy/emargement.log`.

## 11. Effacement de toutes les données en fin de cadrage (annexe 1 : 30 jours)

À faire au plus tard 30 jours après la remise du rapport (ou après l’arrêt de la mission), après avoir restitué ou fait exporter les données au choix du client (exports CSV et feuilles d’émargement depuis l’administration).

```bash
# 1. Arrêter le service
systemctl stop trame-emargement

# 2. Supprimer les données et toutes les sauvegardes chiffrées locales
find /var/lib/trame-emargement -mindepth 1 -delete
rm -f /var/backups/trame-emargement/emargement-*            # .tar.gz.gpg et .sha256

# 3. Supprimer les copies chiffrées hors serveur (si rclone a été configuré)
rclone delete nom-du-remote:nom-du-bucket/emargement --include 'emargement-*'
rclone ls nom-du-remote:nom-du-bucket/emargement             # doit être vide
# (si le bucket est versionné, purger aussi les anciennes versions depuis la console du fournisseur)

# 4. Supprimer le secret, le conteneur chiffré éventuel, puis EN DERNIER la phrase secrète
shred -u /etc/trame-emargement.env
rm -f /etc/cron.d/trame-emargement
# si un conteneur LUKS a été utilisé : umount /var/lib/trame-emargement ; cryptsetup close trame-data ; shred -u /var/lib/trame-emargement.luks
shred -u /etc/trame-emargement.backup-pass

# 5. Supprimer les journaux (adresses IP des appareils, chemins des sessions)
rm -f /var/log/caddy/emargement.log* /var/log/trame-sauvegarde.log
journalctl --rotate && journalctl --vacuum-time=1s
```

Ensuite : supprimer la VM, ses disques, ses instantanés et ses sauvegardes automatiques depuis la console de l’hébergeur (les sauvegardes de l’hébergeur doivent être purgées dans le même délai), supprimer les copies locales (poste, courriels) des archives, **supprimer l’entrée de la phrase secrète dans le gestionnaire de mots de passe** (sans elle, toute copie oubliée reste illisible), puis établir l’**attestation écrite de suppression** listant les espaces et sauvegardes traités. Sur les téléphones, le formateur utilise « Effacer les données de cet appareil ».

## Ce qui a été testé et ce qui ne l’a pas été

Testé hors production : démarrage de l’application avec `TRUST_PROXY=1` derrière Caddy en HTTP simple, présence des en-têtes de sécurité sans doublon, création de sessions avec `tools/seed.js` à travers le proxy, `/api/verify`, limitation des tentatives par adresse malgré un `X-Forwarded-For` falsifié, `sauvegarde.sh` et `restauration.sh` (archive chiffrée, somme, refus si la phrase est absente, vide ou en 644, échec de tar sans reste en clair, restauration identique à la source, refus d’un répertoire non vide, d’une somme ou d’une phrase incorrecte). **Non testé** : installation sur une vraie VM, obtention du certificat Let’s Encrypt, démarrage sous systemd avec l’utilisateur dédié, envoi rclone, exercice de restauration sur le serveur réel, LUKS (commandes marquées [non testé ici]), chiffrement des volumes chez l’hébergeur, dépôts NodeSource et Caddy.
