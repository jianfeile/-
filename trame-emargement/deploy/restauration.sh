#!/usr/bin/env bash
# Trame · Émargement — restauration d’une sauvegarde chiffrée (créée par sauvegarde.sh).
#
# Usage : restauration.sh <emargement-AAAAMMJJThhmmssZ.tar.gz.gpg> <répertoire-cible-vide>
#
# - vérifie d’abord la somme SHA-256 (fichier <archive>.sha256 voisin) ;
# - déchiffre avec la phrase secrète (BACKUP_PASSPHRASE_FILE, défaut /etc/trame-emargement.backup-pass) ;
# - extrait dans un répertoire cible qui doit exister, être VIDE, et ne jamais être DATA_DIR en service ;
# - n’écrase jamais les données en place : le remplacement de DATA_DIR reste une étape manuelle (affichée à la fin).
# Aucune archive en clair n’est écrite sur le disque (déchiffrement par tube vers tar).

set -euo pipefail
umask 077

BACKUP_PASSPHRASE_FILE="${BACKUP_PASSPHRASE_FILE:-/etc/trame-emargement.backup-pass}"
DATA_DIR="${DATA_DIR:-/var/lib/trame-emargement}"

[ "$#" -eq 2 ] || { echo "Usage : $0 <archive.tar.gz.gpg> <répertoire-cible-vide>" >&2; exit 1; }
archive="$1"; cible="$2"

command -v gpg >/dev/null 2>&1 || { echo "gpg est introuvable : apt-get install -y gnupg" >&2; exit 1; }
[ -f "$archive" ] || { echo "Archive introuvable : $archive" >&2; exit 1; }
case "$archive" in *.tar.gz.gpg) ;; *) echo "L’archive doit être un fichier .tar.gz.gpg : $archive" >&2; exit 1 ;; esac
[ -f "$BACKUP_PASSPHRASE_FILE" ] && [ -s "$BACKUP_PASSPHRASE_FILE" ] \
  || { echo "Fichier de phrase secrète absent ou vide : $BACKUP_PASSPHRASE_FILE" >&2; exit 1; }
perm="$(stat -c %a "$BACKUP_PASSPHRASE_FILE")"
if [ $(( 8#$perm & 8#077 )) -ne 0 ]; then
  echo "Droits trop larges sur $BACKUP_PASSPHRASE_FILE ($perm) : chmod 600 requis." >&2; exit 1
fi

# Le répertoire cible doit exister et être vide ; jamais le répertoire de données lui-même.
[ -d "$cible" ] || { echo "Répertoire cible introuvable : $cible (le créer : mkdir -p, il doit rester vide)" >&2; exit 1; }
if [ -n "$(ls -A "$cible")" ]; then echo "Répertoire cible non vide : $cible. Restauration refusée (aucune donnée écrasée)." >&2; exit 1; fi
if [ "$(realpath "$cible")" = "$(realpath -m "$DATA_DIR")" ]; then
  echo "La cible ne peut pas être le répertoire de données en service ($DATA_DIR)." >&2; exit 1
fi

# Somme SHA-256 d’abord
somme="$archive.sha256"
[ -f "$somme" ] || { echo "Somme SHA-256 introuvable : $somme. Restauration refusée." >&2; exit 1; }
attendu="$(awk '{print $1}' "$somme")"
reel="$(sha256sum "$archive" | awk '{print $1}')"
[ -n "$attendu" ] && [ "$attendu" = "$reel" ] || { echo "Somme SHA-256 différente : archive altérée ou incomplète. Restauration refusée." >&2; exit 1; }
echo "Somme SHA-256 correcte."

# Déchiffrement + extraction (tar retire le premier niveau : le contenu de DATA_DIR arrive directement dans la cible)
set +e
gpg --batch --quiet --pinentry-mode loopback --passphrase-file "$BACKUP_PASSPHRASE_FILE" --decrypt "$archive" \
  | tar -C "$cible" -xzf - --strip-components=1
rcs=("${PIPESTATUS[@]}")
set -e
if [ "${rcs[0]}" -ne 0 ] || [ "${rcs[1]}" -ne 0 ]; then
  echo "Échec du déchiffrement ou de l’extraction (gpg ${rcs[0]}, tar ${rcs[1]}) : phrase secrète incorrecte ?" >&2
  find "$cible" -mindepth 1 -delete   # ne laisser aucun contenu partiel
  exit 1
fi

echo "Restauration terminée dans : $cible"
ls -l "$cible"
cat <<FIN

Étapes suivantes (à faire à la main, rien n’a été modifié dans $DATA_DIR) :
  1. systemctl stop trame-emargement
  2. mv $DATA_DIR $DATA_DIR.avant-restauration
  3. mv $cible $DATA_DIR
     chown -R trame:trame $DATA_DIR && chmod 700 $DATA_DIR
  4. systemctl start trame-emargement
  5. Contrôler : curl -s http://127.0.0.1:3000/api/health  puis /api/verify (DEPLOIEMENT.md, section 10)
FIN
