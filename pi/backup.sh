#!/bin/bash
# Keeps encrypted backups of your workbooks somewhere other than the Raspberry Pi.
#
# Run it on the Pi, from the project folder:
#   bash pi/backup.sh setup          choose where the backups go, and start them
#   bash pi/backup.sh now            make a backup now
#   bash pi/backup.sh list           show the backups you have
#   bash pi/backup.sh restore [ID]   put a backup back, the latest one unless you give an ID
#
# After setup, a timer checks every hour. It makes a backup if your workbooks have changed,
# and at least one a day. restic encrypts each backup on the Pi before it's sent, so whoever
# stores it can't read it. Older backups are thinned out as they age.

set -u
umask 077 # everything this writes is private

cd "$(dirname "$0")/.." || exit 1
PROJECT_DIR="$(pwd -P)"

CONFIG_DIR="$HOME/.config/ledgerhome"
SETTINGS="$CONFIG_DIR/backup.env" # where the backups go, and how to sign in there
KEY_FILE="$CONFIG_DIR/backup.key" # the recovery key, which encrypts every backup
LAST="$CONFIG_DIR/backup.last"    # a fingerprint of the workbooks in the last backup
GOOD="$CONFIG_DIR/backup.good"    # its date is when the backups were last known to be up to date

# Keeps the newest backup from each of the last 24 hours, 14 days, 8 weeks and 12 months that have one.
KEEP=(--keep-hourly 24 --keep-daily 14 --keep-weekly 8 --keep-monthly 12)

problem() {
  echo >&2
  echo "$1" >&2
  exit 1
}

WORK=$(mktemp -d) || problem "Couldn't make a temporary folder. The Pi's storage may be full."
trap 'rm -rf "$WORK"' EXIT

use_settings() {
  export RESTIC_REPOSITORY AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY
  export RESTIC_PASSWORD_FILE="$KEY_FILE"
  RESTIC=(restic)
  [ -z "${SFTP_COMMAND:-}" ] || RESTIC+=(-o "sftp.command=$SFTP_COMMAND")
  DATA_FILE="${LEDGERHOME_DATA_DIR:-$PROJECT_DIR/data}/workbooks.json"
}

load_settings() {
  { [ -f "$SETTINGS" ] && [ -s "$KEY_FILE" ] && command -v restic >/dev/null 2>&1; } ||
    problem "Backups aren't set up on this Pi. To set them up, run: bash pi/backup.sh setup"
  # shellcheck source=/dev/null
  . "$SETTINGS"
  use_settings
}

# Says which workbooks are in a file. Fails if LedgerHome couldn't open it.
describe() {
  python3 -I - "$1" 2>/dev/null <<'EOF'
import json, sys
with open(sys.argv[1], encoding="utf-8") as file:
    saved = json.load(file)
if type(saved["revision"]) is not int or type(saved["workspaces"]) is not list:
    sys.exit(1)
names = [" ".join(str(workbook["name"]).split()) for workbook in saved["workspaces"]]
count = f"{len(names)} workbook{'' if len(names) == 1 else 's'}"
sys.stdout.reconfigure(encoding="utf-8", errors="replace")
print(f"{count} ({', '.join(names)})" if names else count)
EOF
}

# ---------------------------------------------------------------- making a backup

# back_up now always makes one. back_up timer skips it if nothing has changed today.
back_up() {
  make_backup "$1"
  # Only gets here if that went well. LedgerHome shows a notice once this is too old, so it
  # also notices if this script stops being run. See server/backupCheck.ts.
  touch "$GOOD"
}

make_backup() {
  local copy="$WORK/workbooks.json" summary fingerprint id
  exec 9>"$CONFIG_DIR/backup.lock"
  flock -w 900 9 || problem "Another backup is still running."

  if [ ! -e "$DATA_FILE" ] && [ ! -e "$LAST" ]; then
    echo "There's nothing in $DATA_FILE yet. It's backed up within an hour of the first workbook being saved."
    return
  fi
  # The server replaces this file in one step, so a copy is never half old and half new.
  if ! cp "$DATA_FILE" "$copy" || ! summary=$(describe "$copy"); then
    problem "The workbooks in $DATA_FILE are missing or damaged, so they weren't backed up. The backups you already have are untouched. To put the latest one back, run: bash pi/backup.sh restore"
  fi
  fingerprint="$(sha256sum <"$copy") $RESTIC_REPOSITORY"
  if [ "$1" = timer ] && [ "$fingerprint" = "$(cat "$LAST" 2>/dev/null)" ] && [ -n "$(find "$LAST" -mmin -1380)" ]; then
    return
  fi

  # A power cut part way through a backup can leave a lock behind.
  "${RESTIC[@]}" unlock >/dev/null || problem "Couldn't open the backups. The message above says why."
  id=$("${RESTIC[@]}" backup --stdin --stdin-filename workbooks.json --tag ledgerhome --host ledgerhome <"$copy" |
    sed -n 's/^snapshot \([0-9a-f]*\) saved$/\1/p')
  [ -n "$id" ] || problem "Couldn't make a backup. The message above says why."
  # Fetch it again, to be sure it arrived and can be opened.
  "${RESTIC[@]}" dump "$id" /workbooks.json | cmp -s - "$copy" ||
    problem "A backup was sent, but it couldn't be read back. The next one is tried within an hour."
  printf '%s\n' "$fingerprint" >"$LAST"
  echo "Backed up ${summary%% (*}."

  # Only ever done after a good backup, so older ones aren't lost while new ones are failing.
  "${RESTIC[@]}" forget --tag ledgerhome --group-by '' "${KEEP[@]}" --prune >/dev/null ||
    echo "The new backup is safe, but older ones couldn't be thinned out. That's tried again next time." >&2
}

# ---------------------------------------------------------------- putting one back

restore() {
  local backup="$WORK/backup.json" found id made kept="" answer=""
  "${RESTIC[@]}" snapshots --tag ledgerhome --json >"$WORK/list.json" ||
    problem "Couldn't get the list of backups. The message above says why."
  found=$(python3 -I - "$WORK/list.json" "${1:-}" <<'EOF'
import datetime, json, re, sys
with open(sys.argv[1], encoding="utf-8") as file:
    backups = [b for b in json.load(file) or [] if b["id"].startswith(sys.argv[2])]
if backups:
    def made(backup):  # older versions of Python can't read fractions of a second
        return datetime.datetime.fromisoformat(re.sub(r"\.\d+", "", backup["time"]).replace("Z", "+00:00"))
    latest = max(backups, key=made)
    print(latest["id"], made(latest).astimezone().strftime("%-d %B %Y at %H:%M"))
EOF
  )
  [ -n "$found" ] || problem "There are no backups${1:+ with the ID $1. To see the ones you have, run: bash pi/backup.sh list}"
  id=${found%% *} made=${found#* }

  "${RESTIC[@]}" dump "$id" /workbooks.json >"$backup" || problem "Couldn't fetch that backup. The message above says why."
  found=$(describe "$backup") || problem "That backup can't be read. Try an older one from: bash pi/backup.sh list"
  echo "The backup from $made has $found."
  echo "This Pi has $(describe "$DATA_FILE" || echo "no workbooks that can be read")."
  read -r -p "Type yes to replace what's on this Pi with the backup: " answer
  [ "$answer" = yes ] || {
    echo "Nothing was changed."
    return
  }

  mkdir -p "$(dirname "$DATA_FILE")"
  if [ -e "$DATA_FILE" ]; then
    kept="${DATA_FILE%.json}-replaced-$(date +%Y%m%d-%H%M%S).json"
    cp "$DATA_FILE" "$kept" || problem "Couldn't keep a copy of what's on the Pi now, so nothing was changed."
  fi
  python3 -I - "$backup" "$DATA_FILE" <<'EOF' || problem "Couldn't write the workbooks. What was on the Pi hasn't been changed."
import json, os, sys
with open(sys.argv[1], encoding="utf-8") as file:
    restored = json.load(file)
# Browsers only take the restored workbooks if their revision is newer than the one they have.
# With nothing readable here to compare, the backup keeps its own. Browsers that are ahead of
# it then keep their version as well.
try:
    with open(sys.argv[2], encoding="utf-8") as file:
        restored["revision"] = max(restored["revision"], json.load(file)["revision"] + 1)
except (OSError, ValueError, LookupError, TypeError):
    pass
temporary = sys.argv[2] + ".restoring"
with open(temporary, "w", encoding="utf-8") as file:
    json.dump(restored, file, separators=(",", ":"))
    file.flush()
    os.fsync(file.fileno())
os.replace(temporary, sys.argv[2])
EOF
  echo "The backup is back. Browsers that are open show it within a minute."
  [ -z "$kept" ] || echo "What it replaced is kept in $kept"
}

# ---------------------------------------------------------------- setting up

# ask NAME "Question: " [-s]   puts the answer in the variable NAME. -s hides it as it's typed.
ask() {
  local reply=""
  until [ -n "$reply" ]; do
    read -r ${3:+"$3"} -p "$2" reply || problem "Setup stopped before it was finished."
    [ -z "${3:-}" ] || echo
  done
  printf -v "$1" '%s' "$reply"
}

use_cloud_storage() {
  local endpoint scheme host bucket
  ask endpoint "Endpoint, such as https://abc123.r2.cloudflarestorage.com: "
  case $endpoint in
    http://* | https://*) ;;
    *) endpoint="https://$endpoint" ;;
  esac
  scheme=${endpoint%%://*} host=${endpoint#*://}
  # Some services show the endpoint with the bucket's name on the end.
  bucket=${host#"${host%%/*}"} host=${host%%/*}
  bucket=${bucket#/} bucket=${bucket%%/*}
  [ -n "$bucket" ] || ask bucket "Bucket name: "
  ask AWS_ACCESS_KEY_ID "Access key ID: "
  ask AWS_SECRET_ACCESS_KEY "Secret access key (hidden as you paste it): " -s
  curl -sS -o /dev/null --max-time 20 "$scheme://$host/" ||
    problem "Couldn't reach $host. Check the endpoint and the Pi's internet connection, then run this again."
  RESTIC_REPOSITORY="s3:$scheme://$host/$bucket/ledgerhome"
  SFTP_COMMAND=""
}

use_computer() {
  local target public key="$HOME/.ssh/ledgerhome_backup"
  ask target "Your user name and the computer's address, such as kim@kims-mac: "
  [[ $target =~ ^[A-Za-z0-9_][A-Za-z0-9._-]*@[A-Za-z0-9][A-Za-z0-9.-]*$ ]] ||
    problem "That needs a user name, then @, then the computer's address. Run this again to have another go."
  mkdir -p "$HOME/.ssh"
  [ -f "$key" ] || ssh-keygen -q -t ed25519 -N "" -C ledgerhome-backup -f "$key" || problem "Couldn't make a key to sign in with."
  public=$(cat "$key.pub")
  echo "Signing in there once, so this Pi can send backups by itself. It may ask for your password on that computer."
  # This key can move files but can't run anything there.
  # shellcheck disable=SC2087
  ssh "$target" sh <<EOF || problem "Couldn't sign in as $target. If it's a Mac, turn on Remote Login in System Settings, under General and then Sharing. Then run this again."
umask 077
mkdir -p ~/.ssh && touch ~/.ssh/authorized_keys || exit 1
grep -qF '$public' ~/.ssh/authorized_keys && exit 0
[ -z "\$(tail -c 1 ~/.ssh/authorized_keys)" ] || echo >>~/.ssh/authorized_keys
echo 'restrict,command="internal-sftp" $public' >>~/.ssh/authorized_keys
EOF
  RESTIC_REPOSITORY="sftp:$target:ledgerhome-backup"
  SFTP_COMMAND="ssh -i $key -o IdentitiesOnly=yes -o BatchMode=yes -o ControlPath=none -o ConnectTimeout=20 -o ServerAliveInterval=15 $target -s sftp"
  AWS_ACCESS_KEY_ID="" AWS_SECRET_ACCESS_KEY=""
}

# Starts a new set of backups there, or opens the ones from before.
open_storage() {
  local output key
  # Saved before it's used, so a new set of backups can't end up with a key that nobody has.
  [ -s "$KEY_FILE" ] ||
    python3 -I -c 'import secrets; print("-".join("".join(secrets.choice("abcdefghjkmnpqrstuvwxyz23456789") for _ in range(5)) for _ in range(6)))' >"$KEY_FILE" ||
    problem "Couldn't make a recovery key."
  use_settings
  echo "Connecting."
  output=$(timeout --foreground 90 "${RESTIC[@]}" init 2>&1) && return
  case $output in
    *already*) ;; # there are backups there, or at least the start of some
    *)
      printf '%s\n' "$output" | grep -v '^$' | tail -n 3 >&2
      problem "Couldn't store backups there. The message above says why. Check your answers, then run this again."
      ;;
  esac
  # This Pi's key opens its own backups. Ones from another Pi need the key that was saved then.
  until output=$(timeout --foreground 90 "${RESTIC[@]}" cat config 2>&1); do
    case $output in
      *"wrong password"*) ;;
      *)
        printf '%s\n' "$output" | tail -n 3 >&2
        problem "Couldn't open the backups there. The message above says why."
        ;;
    esac
    [ "$RESTIC_PASSWORD_FILE" = "$KEY_FILE" ] || echo "That key doesn't open them."
    ask key "There are LedgerHome backups there already. Type their recovery key: "
    printf '%s\n' "$key" >"$WORK/key"
    RESTIC_PASSWORD_FILE="$WORK/key"
  done
  [ "$RESTIC_PASSWORD_FILE" = "$KEY_FILE" ] && return
  mv "$WORK/key" "$KEY_FILE" || problem "Couldn't save the recovery key."
  RESTIC_PASSWORD_FILE="$KEY_FILE"
  FOUND_BACKUPS=yes
}

setup() {
  local choice name key answer=""
  [ "$(uname -s)" = Linux ] || problem "This is for a Raspberry Pi running Raspberry Pi OS."
  [ "$(id -u)" -ne 0 ] || problem "Run this as your normal user, without sudo. It asks for your password when it needs it."
  if ! command -v restic >/dev/null 2>&1; then
    echo "Installing restic, which makes and encrypts the backups."
    { sudo apt-get update -q && sudo apt-get install -y -q restic; } ||
      problem "Couldn't install restic. Check the Pi's internet connection, then run this again."
  fi
  mkdir -p "$CONFIG_DIR"

  echo
  [ ! -f "$SETTINGS" ] || echo "Backups are already set up. Carry on to change where they go, or press Control and C to leave them as they are."
  echo "Where should the backups go? They're encrypted before they leave this Pi."
  echo "  1  Cloud storage that works with S3, such as Cloudflare R2 or Backblaze B2"
  echo "  2  Another computer, such as your Mac"
  ask choice "Type 1 or 2: "
  case $choice in
    1) use_cloud_storage ;;
    2) use_computer ;;
    *) problem "That wasn't 1 or 2. Run this again to have another go." ;;
  esac
  FOUND_BACKUPS=no
  open_storage

  {
    echo "# Made by pi/backup.sh. Keep this private, because it can change your backups."
    for name in RESTIC_REPOSITORY SFTP_COMMAND AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY LEDGERHOME_DATA_DIR; do
      [ -z "${!name:-}" ] || printf '%s=%q\n' "$name" "${!name}"
    done
  } >"$SETTINGS.new" && mv "$SETTINGS.new" "$SETTINGS" || problem "Couldn't save the settings."

  echo
  if [ "$FOUND_BACKUPS" = yes ]; then
    # Offered before this Pi adds a backup of its own. Whatever happens, setup carries on.
    (restore)
  else
    key=$(cat "$KEY_FILE")
    echo "This is your recovery key:"
    echo
    echo "    $key"
    echo
    echo "You need it to open your backups if this Pi is ever lost or broken, and nobody can open them without it."
    echo "Save it somewhere other than this Pi, such as your password manager."
    until [ "$answer" = "${key##*-}" ]; do
      ask answer "Once it's saved, type the last five characters of the key: "
    done
  fi

  echo
  schedule
  back_up now
  echo
  echo "Backups are set up. To see them, run: bash pi/backup.sh list"
}

# Turns on the timer. pi/install.sh runs this too, in case the project folder has moved.
schedule() {
  umask 022 # systemd's files aren't private
  sudo tee /etc/systemd/system/ledgerhome-backup.service >/dev/null <<EOF || problem "Couldn't add the backup service."
[Unit]
Description=LedgerHome backup
Wants=network-online.target
After=network-online.target

[Service]
Type=oneshot
User=$(id -un)
ExecStart=/bin/bash "$PROJECT_DIR/pi/backup.sh" timer
TimeoutStartSec=30min
EOF
  sudo tee /etc/systemd/system/ledgerhome-backup.timer >/dev/null <<EOF || problem "Couldn't add the backup timer."
[Unit]
Description=Back up LedgerHome every hour

[Timer]
OnCalendar=hourly
RandomizedDelaySec=5min
Persistent=true

[Install]
WantedBy=timers.target
EOF
  umask 077
  sudo systemctl daemon-reload && sudo systemctl enable -q --now ledgerhome-backup.timer ||
    problem "Couldn't start the backup timer."
}

# ----------------------------------------------------------------

case "${1:-}" in
  setup) setup ;;
  now | timer)
    load_settings
    back_up "$1"
    ;;
  list)
    load_settings
    "${RESTIC[@]}" snapshots --tag ledgerhome --compact || problem "Couldn't get the list of backups. The message above says why."
    ;;
  restore)
    load_settings
    restore "${2:-}"
    ;;
  schedule)
    load_settings
    schedule
    [ ! -f "$LAST" ] || echo "The last backup was made on $(date -r "$LAST" '+%-d %B %Y at %H:%M')."
    ;;
  *)
    sed -n '4,8s/^# \{0,1\}//p' "$PROJECT_DIR/pi/backup.sh"
    exit 2
    ;;
esac
