#!/bin/bash
# Give one machine its own Google Drive login that reads and writes as the owner.
#
#   add-machine.sh <ssh-host> [client.json]   sign in on this Mac, place the login, test it
#   add-machine.sh --probe [ssh-host]         only the test (no host: this Mac)
#
# client.json is the "Desktop app" OAuth client downloaded from Google's console (default: the
# one ~/Downloads/client_secret_*.json from the last hour). The owner clicks Allow in the browser; everything else
# is here. No secret is printed or put on a command line. An existing remote is never replaced.
# On the machine the remote is `gdrive:`, rooted at My Drive, so a repo is `gdrive:projects/<repo>`.
set -euo pipefail
REMOTE=gdrive

# Create, list, read back, overwrite and delete in a scratch folder, then count a folder that other
# logins wrote. $1 is the remote (a name, or name,option=value).
PROBE='set -euo pipefail
export PATH="$HOME/.local/bin:$PATH"
r="$1"; d="projects/.drive-probe-$(hostname -s)-$$"
trap '\''rclone purge "$r:$d" >/dev/null 2>&1 || true'\'' EXIT
printf one | rclone rcat "$r:$d/a.txt"
[ "$(rclone lsf "$r:$d")" = a.txt ] || { echo "FAIL list"; exit 1; }
[ "$(rclone cat "$r:$d/a.txt")" = one ] || { echo "FAIL read"; exit 1; }
printf two | rclone rcat "$r:$d/a.txt"
[ "$(rclone cat "$r:$d/a.txt")" = two ] || { echo "FAIL overwrite"; exit 1; }
[ "$(rclone lsf "$r:$d" | wc -l | tr -d " ")" = 1 ] || { echo "FAIL overwrite made a second file"; exit 1; }
rclone deletefile "$r:$d/a.txt"
[ -z "$(rclone lsf "$r:$d")" ] || { echo "FAIL delete"; exit 1; }
echo "ok create, list, read, overwrite, delete"
[ -z "${2:-}" ] || echo "count $(rclone lsf --files-only "$r:$2" | wc -l | tr -d " ")"'

SHARED=${DRIVE_PROBE_FOLDER:-projects/football-scans/media-guides-ocr/pages}
probe_mac() { bash -c "$PROBE" probe "$REMOTE,root_folder_id=root" "$SHARED"; }
probe_host() { ssh -o BatchMode=yes "$1" "bash -s -- $REMOTE $SHARED" <<<"$PROBE"; }

if [ "${1:-}" = --probe ]; then
  if [ -n "${2:-}" ]; then probe_host "$2"; else probe_mac; fi
  exit
fi

HOST=${1:?ssh host}
CLIENT=${2:-$(find "$HOME/Downloads" -maxdepth 1 -name "client_secret_*.json" -mmin -60 | head -2)}
[ "$(printf "%s\n" "$CLIENT" | wc -l | tr -d " ")" = 1 ] || { echo "Several new client files; name the one to use." >&2; exit 2; }
[ -s "$CLIENT" ] || { echo "No client file from the last hour: download it from Google's console first." >&2; exit 2; }
case $(ssh -o BatchMode=yes "$HOST" 'export PATH="$HOME/.local/bin:$PATH"; command -v rclone >/dev/null || { echo norclone; exit; }; rclone listremotes | grep -qx "gdrive:" && echo taken || echo free') in
  free) ;;
  taken) echo "$HOST already has a gdrive: login; nothing changed." >&2; exit 2 ;;
  *) echo "$HOST has no rclone; nothing changed." >&2; exit 2 ;;
esac

umask 077
WORK=$(mktemp -d); trap 'rm -rf "$WORK"' EXIT
python3 - "$CLIENT" "$WORK/rclone.conf" "$REMOTE" <<'PY'
import json, sys
client = json.load(open(sys.argv[1])).get("installed")
if not client:
    sys.exit("That file is not a Desktop app client: create it with the type Desktop app.")
with open(sys.argv[2], "w") as f:
    f.write(f"[{sys.argv[3]}]\ntype = drive\nscope = drive\n"
            f"client_id = {client['client_id']}\nclient_secret = {client['client_secret']}\n")
PY
echo "A browser page opens: choose your account, then Allow."
rclone --config "$WORK/rclone.conf" --auto-confirm config reconnect "$REMOTE:"
rclone --config "$WORK/rclone.conf" lsd "$REMOTE:projects" >/dev/null

ssh -o BatchMode=yes "$HOST" 'umask 077; mkdir -p ~/.config/rclone; f=~/.config/rclone/rclone.conf
  touch "$f"; chmod 600 "$f"; cp -p "$f" "$f.before-gdrive"; { echo; cat; } >> "$f"' < "$WORK/rclone.conf"
echo "Login placed on $HOST. Testing it there and here:"
here=$(probe_mac); there=$(probe_host "$HOST")
printf 'this Mac: %s\n%s: %s\n' "$here" "$HOST" "$there"
[ "$here" = "$there" ] || { echo "The two do not match: see the lines above." >&2; exit 1; }
echo "Done: $HOST reads and writes the same Drive as this Mac."
echo "You can delete $CLIENT now."
