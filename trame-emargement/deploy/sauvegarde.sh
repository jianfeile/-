#!/usr/bin/env bash
# Trame · Émargement — sauvegarde quotidienne chiffrée du répertoire de données.
#
# Archive tar.gz de DATA_DIR (events.jsonl ET anchors.jsonl), CHIFFRÉE (gpg, AES-256, mode
# symétrique) avant toute écriture dans BACKUP_DIR ou tout envoi : l’archive en clair n’existe
# jamais sur le disque (tar est relié à gpg par un tube). Conservée 30 jours.
#
# Phrase secrète : fichier réservé à root (défaut /etc/trame-emargement.backup-pass, droits 600),
# chemin modifiable avec BACKUP_PASSPHRASE_FILE. Sans ce fichier (ou sans copie de la phrase hors
# du serveur), les sauvegardes sont illisibles : voir DEPLOIEMENT.md.
#
# Copie hors serveur facultative avec rclone, si un « remote » est configuré :
#   RCLONE_REMOTE=nom-du-remote:nom-du-bucket/emargement
# Seul le fichier chiffré (.tar.gz.gpg) et sa somme sont envoyés. Aucun identifiant n’est écrit ici :
# ils vivent dans la configuration rclone de l’utilisateur qui lance le script (droits 600).
#
# Lancement : /opt/trame-emargement/deploy/sauvegarde.sh   (cron quotidien, voir DEPLOIEMENT.md)

set -euo pipefail
umask 077

DATA_DIR="${DATA_DIR:-/var/lib/trame-emargement}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/trame-emargement}"
RETENTION_DAYS="${RETENTION_DAYS:-30}"
RCLONE_REMOTE="${RCLONE_REMOTE:-}"
BACKUP_PASSPHRASE_FILE="${BACKUP_PASSPHRASE_FILE:-/etc/trame-emargement.backup-pass}"

# --- Contrôle de la phrase secrète : présente, non vide, illisible par le groupe et les autres
command -v gpg >/dev/null 2>&1 || { echo "gpg est introuvable : apt-get install -y gnupg" >&2; exit 1; }
[ -f "$BACKUP_PASSPHRASE_FILE" ] || { echo "Fichier de phrase secrète introuvable : $BACKUP_PASSPHRASE_FILE (voir DEPLOIEMENT.md, section 8). Sauvegarde refusée." >&2; exit 1; }
[ -s "$BACKUP_PASSPHRASE_FILE" ] || { echo "Fichier de phrase secrète vide : $BACKUP_PASSPHRASE_FILE. Sauvegarde refusée." >&2; exit 1; }
perm="$(stat -c %a "$BACKUP_PASSPHRASE_FILE")"
if [ $(( 8#$perm & 8#077 )) -ne 0 ]; then
  echo "Droits trop larges sur $BACKUP_PASSPHRASE_FILE ($perm) : lisible par le groupe ou les autres. Corriger avec : chmod 600 $BACKUP_PASSPHRASE_FILE. Sauvegarde refusée." >&2
  exit 1
fi

[ -d "$DATA_DIR" ] || { echo "Répertoire de données introuvable : $DATA_DIR" >&2; exit 1; }
mkdir -p "$BACKUP_DIR"

stamp="$(date -u +%Y%m%dT%H%M%SZ)"
archive="$BACKUP_DIR/emargement-$stamp.tar.gz.gpg"
tmp="$archive.partiel"

# Aucun fichier temporaire ne doit subsister, même en cas d’échec ou d’interruption.
cleanup() { rm -f "$tmp" "$archive.sha256.partiel"; }
trap cleanup EXIT
trap 'exit 130' INT TERM

# Le journal est append-only : une copie prise pendant une écriture peut se terminer par une
# ligne incomplète, que le serveur écarte proprement au démarrage (l’ancrage le prouve).
# tar sort avec le code 1 (« file changed as we read it ») quand le journal grossit pendant la copie :
# ce n’est pas une erreur ici ; tout autre code l’est. gpg doit réussir (code 0).
set +e
tar -C "$(dirname "$DATA_DIR")" -czf - "$(basename "$DATA_DIR")" \
  | gpg --batch --yes --pinentry-mode loopback --passphrase-file "$BACKUP_PASSPHRASE_FILE" \
        --symmetric --cipher-algo AES256 --output "$tmp"
rcs=("${PIPESTATUS[@]}")
set -e
rc_tar="${rcs[0]}"; rc_gpg="${rcs[1]}"
if [ "$rc_tar" -gt 1 ]; then echo "Échec de l’archivage (code tar $rc_tar)" >&2; exit "$rc_tar"; fi
if [ "$rc_gpg" -ne 0 ]; then echo "Échec du chiffrement (code gpg $rc_gpg)" >&2; exit "$rc_gpg"; fi

# L’archive chiffrée doit être déchiffrable et lisible (la sortie est jetée, rien n’est écrit sur le disque)
gpg --batch --quiet --pinentry-mode loopback --passphrase-file "$BACKUP_PASSPHRASE_FILE" --decrypt "$tmp" | tar -tzf - >/dev/null \
  || { echo "Archive chiffrée illisible après création : sauvegarde abandonnée" >&2; exit 1; }
mv "$tmp" "$archive"
( cd "$BACKUP_DIR" && sha256sum "$(basename "$archive")" > "$(basename "$archive").sha256" )
echo "Sauvegarde chiffrée créée : $archive"

# Rétention
find "$BACKUP_DIR" -maxdepth 1 -type f \( -name 'emargement-*.tar.gz.gpg' -o -name 'emargement-*.tar.gz.gpg.sha256' -o -name 'emargement-*.tar.gz' -o -name 'emargement-*.tar.gz.sha256' -o -name '*.partiel' \) \
  -mtime +"$RETENTION_DAYS" -delete

# Copie hors serveur (facultative)
if [ -n "$RCLONE_REMOTE" ]; then
  if command -v rclone >/dev/null 2>&1; then
    rclone copy "$archive" "$RCLONE_REMOTE/" --quiet
    rclone copy "$archive.sha256" "$RCLONE_REMOTE/" --quiet
    # Même rétention côté distant
    rclone delete "$RCLONE_REMOTE/" --min-age "${RETENTION_DAYS}d" --include 'emargement-*' --quiet
    echo "Copie envoyée vers $RCLONE_REMOTE"
  else
    echo "RCLONE_REMOTE est défini mais rclone n’est pas installé : copie hors serveur ignorée." >&2
    exit 2
  fi
fi
