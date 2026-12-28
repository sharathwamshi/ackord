#!/usr/bin/env bash
# =====================================================================================
#  Ackord by AcknowledgerFirst — one-step update from a git checkout
#
#  On the server, inside your Ackord git folder:
#      git pull
#      sudo bash deploy/deploy.sh
#  or let the script pull for you:
#      sudo bash deploy/deploy.sh --pull
#
#  What it does, in order (stops at the first problem):
#    1. Finds the running install from the ackord systemd service (folder, port, venv, user)
#    2. Checks the new code (Python syntax, migrations that would delete data)
#    3. Rebuilds the web app if web/src is newer than web/dist and Node.js is installed
#    4. Backs up the database, uploads and .env (deploy/backup.sh) and the current code
#    5. Applies database changes: ackord_schema.sql (CREATE TABLE IF NOT EXISTS) and every
#       backend/migrations/*.sql not applied before (tracked in table ackord_migrations)
#    6. Installs Python packages, copies the new code, keeps .env and uploaded files
#    7. Updates the nginx site only if the template changed (tested first, restored on error)
#    8. Restarts Ackord and checks /api/health — if it doesn't come up, the previous code
#       is put back and restarted automatically
#
#  Options:  --pull          run "git pull --ff-only" first
#            --skip-build    never rebuild web/dist (use the committed build)
#            --skip-nginx    never touch the nginx site
#            --yes           don't ask before continuing
#  Safety:   migrations containing DROP / TRUNCATE / DELETE FROM are refused unless you run
#            with ALLOW_DESTRUCTIVE=1. Nothing in this script drops or alters existing data.
# =====================================================================================
set -euo pipefail

SRC_DIR="$(cd "$(dirname "$0")/.." && pwd)"
SERVICE=ackord
UNIT=/etc/systemd/system/$SERVICE.service
BACKUP_ROOT=/var/backups/ackord
LOG=/var/log/ackord-deploy.log
STAMP=$(date +%Y-%m-%d_%H%M%S)
DO_PULL=0; SKIP_BUILD=0; SKIP_NGINX=0; ASSUME_YES=0
for a in "$@"; do
  case "$a" in
    --pull) DO_PULL=1 ;;
    --skip-build) SKIP_BUILD=1 ;;
    --skip-nginx) SKIP_NGINX=1 ;;
    --yes|-y) ASSUME_YES=1 ;;
    -h|--help) sed -n '2,30p' "$0"; exit 0 ;;
    *) echo "Unknown option: $a (see --help)"; exit 1 ;;
  esac
done

say()  { printf '\n\033[1;34m==> %s\033[0m\n' "$*"; }
ok()   { printf '\033[1;32m    %s\033[0m\n' "$*"; }
warn() { printf '\033[1;33m!!  %s\033[0m\n' "$*"; }
die()  { printf '\033[1;31mXX  %s\033[0m\n' "$*"; exit 1; }

[ "$(id -u)" -eq 0 ] || die "Run with sudo: sudo bash deploy/deploy.sh"
mkdir -p "$(dirname "$LOG")"
exec > >(tee -a "$LOG") 2>&1
echo; echo "===== Ackord deploy $STAMP from $SRC_DIR ====="

# one deploy at a time
exec 9>/var/lock/ackord-deploy.lock
flock -n 9 || die "Another deploy is already running."

# ---------------------------------------------------------------- 1. find the install
say "Finding the installed Ackord"
[ -f "$UNIT" ] || die "$UNIT not found. Install Ackord first: sudo bash deploy/install.sh you@acknowledgerfirst.com"
unit_val() { grep -oP "^$1=\K.*" "$UNIT" | head -1; }
WORKDIR=$(unit_val WorkingDirectory)
APP_DIR=$(dirname "${WORKDIR:-/opt/ackord/backend}")
EXEC=$(unit_val ExecStart)
GUNICORN=${EXEC%% *}
VENV=$(dirname "$(dirname "$GUNICORN")")
APP_USER=$(unit_val User); APP_USER=${APP_USER:-ackord}
APP_GROUP=$(unit_val Group); APP_GROUP=${APP_GROUP:-$APP_USER}
PORT=$(grep -oP '127\.0\.0\.1:\K[0-9]+' "$UNIT" | head -1)
WEB_DIST=$(grep -oP '^Environment=WEB_DIST=\K.*' "$UNIT" | head -1); WEB_DIST=${WEB_DIST:-$APP_DIR/web/dist}
ENV_FILE=$APP_DIR/backend/.env
[ -x "$VENV/bin/pip" ] || die "Python environment not found at $VENV (read from $UNIT)."
[ -f "$ENV_FILE" ] || die "Settings file $ENV_FILE not found."
[ -n "$PORT" ] || die "Could not read the app port from $UNIT."
[ "$(realpath "$SRC_DIR")" != "$(realpath "$APP_DIR")" ] || die "Run this from your git checkout, not from $APP_DIR."
[ -f "$SRC_DIR/backend/run.py" ] && [ -f "$SRC_DIR/backend/ackord_schema.sql" ] || die "$SRC_DIR doesn't look like an Ackord folder."
ok "App folder:  $APP_DIR      (service user $APP_USER, port $PORT)"
ok "Python env:  $VENV"
ok "Web build:   $WEB_DIST"

# database login: the file install.sh writes, or built from .env
DB_CNF=/etc/ackord/mysql.cnf
DB_NAME=$(cat /etc/ackord/dbname 2>/dev/null || true)
TMP_CNF=""
BUILD_DIR=""
cleanup() { [ -n "$TMP_CNF" ] && rm -f "$TMP_CNF"; [ -n "$BUILD_DIR" ] && rm -rf "$BUILD_DIR"; return 0; }
trap cleanup EXIT
if [ ! -f "$DB_CNF" ] || [ -z "$DB_NAME" ]; then
  mapfile -t _db < <(python3 - "$ENV_FILE" <<'PY'
import sys, re, urllib.parse
for line in open(sys.argv[1]):
    m = re.match(r'^DATABASE_URL=mysql\+pymysql://([^:]+):([^@]*)@([^:/]+)(?::(\d+))?/([^?\s]+)', line.strip())
    if m:
        u, p, h, port, name = m.groups()
        print(urllib.parse.unquote(name)); print(urllib.parse.unquote(u)); print(urllib.parse.unquote(p)); print(h); print(port or "3306")
PY
)
  [ "${#_db[@]}" -eq 5 ] || die "Could not read DATABASE_URL from $ENV_FILE."
  DB_NAME=${_db[0]}
  TMP_CNF=$(mktemp); chmod 600 "$TMP_CNF"
  printf '[client]\nuser="%s"\npassword="%s"\nhost=%s\nport=%s\n' "${_db[1]}" "${_db[2]//\"/\\\"}" "${_db[3]}" "${_db[4]}" > "$TMP_CNF"
  DB_CNF=$TMP_CNF
fi
sql() { mysql --defaults-extra-file="$DB_CNF" --default-character-set=utf8mb4 "$DB_NAME" "$@"; }
sql -e "SELECT 1" >/dev/null 2>&1 || die "Cannot sign in to MySQL database '$DB_NAME' with the saved Ackord login."
ok "Database:    $DB_NAME (login works)"

# ---------------------------------------------------------------- optional git pull + version info
IS_GIT=0
if git -C "$SRC_DIR" rev-parse --git-dir >/dev/null 2>&1 || \
   sudo -u "$(stat -c %U "$SRC_DIR")" git -C "$SRC_DIR" rev-parse --git-dir >/dev/null 2>&1; then IS_GIT=1; fi
OWNER=$(stat -c %U "$SRC_DIR")
gitc() { sudo -u "$OWNER" git -C "$SRC_DIR" "$@"; }   # run git as the folder's owner (avoids "dubious ownership")
if [ "$DO_PULL" -eq 1 ]; then
  [ "$IS_GIT" -eq 1 ] || die "--pull: $SRC_DIR is not a git checkout."
  say "Pulling the latest code"
  gitc pull --ff-only
fi
NEW_VERSION="(not a git checkout)"
[ "$IS_GIT" -eq 1 ] && NEW_VERSION="$(gitc log -1 --format='%h %s (%ad)' --date=short)"
OLD_VERSION=$(cat "$APP_DIR/DEPLOYED_VERSION" 2>/dev/null || echo "unknown")
echo "    Running now: $OLD_VERSION"
echo "    Deploying:   $NEW_VERSION"
if [ "$IS_GIT" -eq 1 ] && [ -n "$(gitc status --porcelain --untracked-files=no -- backend web/src deploy)" ]; then
  warn "This checkout has local edits that aren't committed — they will be deployed too:"
  gitc status --short --untracked-files=no -- backend web/src deploy | sed 's/^/      /'
fi

# ---------------------------------------------------------------- 2. check the new code
say "Checking the new code"
python3 -m compileall -q "$SRC_DIR/backend/app" "$SRC_DIR/backend/run.py" >/dev/null || die "Python syntax error in the new backend — nothing was changed."
find "$SRC_DIR/backend" -name '__pycache__' -type d -prune -exec rm -rf {} + 2>/dev/null || true
ok "Backend code compiles"

mkdir -p "$SRC_DIR/backend/migrations"
DESTRUCTIVE=$(grep -lisE '^\s*(DROP\s+(TABLE|DATABASE|COLUMN)|TRUNCATE|DELETE\s+FROM|ALTER\s+TABLE\s+\S+\s+DROP)' \
               "$SRC_DIR"/backend/migrations/*.sql "$SRC_DIR/backend/ackord_schema.sql" 2>/dev/null || true)
if [ -n "$DESTRUCTIVE" ] && [ "${ALLOW_DESTRUCTIVE:-0}" != "1" ]; then
  echo "$DESTRUCTIVE" | sed 's/^/      /'
  die "These SQL files can delete data. Review them; if intended, run again with: sudo ALLOW_DESTRUCTIVE=1 bash deploy/deploy.sh"
fi
ok "No migrations that delete data"

# ---------------------------------------------------------------- 3. web build
say "Web app build"
DIST_SRC="$SRC_DIR/web/dist"; BUILD_DIR=""
web_stale() {
  [ -f "$SRC_DIR/web/dist/index.html" ] || return 0
  if [ "$IS_GIT" -eq 1 ]; then
    local src dist
    src=$(gitc log -1 --format=%ct -- web/src web/index.html web/package.json web/vite.config.js web/public 2>/dev/null || echo 0)
    dist=$(gitc log -1 --format=%ct -- web/dist 2>/dev/null || echo 0)
    [ -n "$(gitc status --porcelain -- web/src)" ] && return 0
    [ "${src:-0}" -gt "${dist:-0}" ]
  else
    [ -n "$(find "$SRC_DIR/web/src" -newer "$SRC_DIR/web/dist/index.html" -type f | head -1)" ]
  fi
}
if [ "$SKIP_BUILD" -eq 0 ] && web_stale; then
  if command -v npm >/dev/null 2>&1; then
    echo "    web/src is newer than web/dist — rebuilding (Node $(node --version))"
    # build into a temp folder so the checkout's tracked web/dist stays untouched (keeps "git pull" clean)
    BUILD_DIR=$(mktemp -d /tmp/ackord-web-XXXXXX); chown "$OWNER" "$BUILD_DIR"
    ( cd "$SRC_DIR/web" && sudo -u "$OWNER" env CYPRESS_INSTALL_BINARY=0 npm ci --no-audit --no-fund --loglevel=error \
      && sudo -u "$OWNER" npx vite build --outDir "$BUILD_DIR" --emptyOutDir --logLevel warn ) || die "Web build failed — nothing was changed."
    DIST_SRC=$BUILD_DIR
    ok "Web app rebuilt"
  else
    [ -f "$SRC_DIR/web/dist/index.html" ] || die "web/dist is missing and Node.js isn't installed. Install Node.js 20+ or commit web/dist."
    warn "web/src is newer than web/dist, but Node.js isn't installed here — deploying the committed build."
    warn "To include the latest UI changes: install Node.js 20+ (apt install nodejs npm) or run 'npm run build' in web/ and commit web/dist."
  fi
else
  ok "Committed web/dist is up to date"
fi
[ -f "$DIST_SRC/index.html" ] || die "web/dist/index.html missing."

if [ "$ASSUME_YES" -eq 0 ] && [ -t 0 ]; then
  read -rp "Continue with backup, database update and restart? [Y/n] " ans
  case "${ans:-Y}" in [Yy]*) ;; *) die "Cancelled — nothing was changed." ;; esac
fi

# ---------------------------------------------------------------- 4. backups
say "Backing up"
mkdir -p "$BACKUP_ROOT"
if [ -x "$APP_DIR/deploy/backup.sh" ] && [ -f /etc/ackord/mysql.cnf ]; then
  "$APP_DIR/deploy/backup.sh"
else
  mysqldump --defaults-extra-file="$DB_CNF" --single-transaction --no-tablespaces --default-character-set=utf8mb4 "$DB_NAME" \
    | gzip > "$BACKUP_ROOT/ackord-db-$STAMP.sql.gz"
  cp "$ENV_FILE" "$BACKUP_ROOT/ackord-env-$STAMP.txt" && chmod 600 "$BACKUP_ROOT/ackord-env-$STAMP.txt"
  ok "Database backed up to $BACKUP_ROOT/ackord-db-$STAMP.sql.gz"
fi
CODE_BK="$BACKUP_ROOT/code-$STAMP"
mkdir -p "$CODE_BK"
rsync -a --exclude '__pycache__/' "$APP_DIR/backend/" "$CODE_BK/backend/"
rsync -a "$WEB_DIST/" "$CODE_BK/dist/"
[ -d "$APP_DIR/deploy" ] && rsync -a "$APP_DIR/deploy/" "$CODE_BK/deploy/"
"$VENV/bin/pip" freeze > "$CODE_BK/pip-freeze.txt" 2>/dev/null || true
ls -1dt "$BACKUP_ROOT"/code-* 2>/dev/null | tail -n +11 | xargs -r rm -rf   # keep the last 10 code snapshots
ok "Current code saved to $CODE_BK"

# ---------------------------------------------------------------- 5. database changes
say "Updating the database"
strip_db_lines() { sed -E -e '/^[[:space:]]*CREATE[[:space:]]+DATABASE/Id' -e '/^[[:space:]]*USE[[:space:]]/Id' "$1"; }
BEFORE=$(sql -N -e "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()")
strip_db_lines "$SRC_DIR/backend/ackord_schema.sql" | sql || die "ackord_schema.sql failed. Code is unchanged; database backup is in $BACKUP_ROOT."
sql -e "CREATE TABLE IF NOT EXISTS ackord_migrations (
          filename VARCHAR(255) NOT NULL PRIMARY KEY,
          checksum CHAR(64) NOT NULL,
          applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
APPLIED_COUNT=0
shopt -s nullglob
for f in $(printf '%s\n' "$SRC_DIR"/backend/migrations/*.sql | sort); do
  name=$(basename "$f")
  sum=$(sha256sum "$f" | cut -d' ' -f1)
  prev=$(sql -N -e "SELECT checksum FROM ackord_migrations WHERE filename='${name//\'/\'\'}'")
  if [ -n "$prev" ]; then
    [ "$prev" = "$sum" ] || warn "$name was edited after it was applied — not running it again. Put new changes in a new migration file."
    continue
  fi
  echo "    applying $name"
  strip_db_lines "$f" | sql || die "Migration $name failed. Code is unchanged; database backup is in $BACKUP_ROOT. Fix the migration and run deploy again."
  sql -e "INSERT INTO ackord_migrations (filename, checksum) VALUES ('${name//\'/\'\'}', '$sum')"
  APPLIED_COUNT=$((APPLIED_COUNT + 1))
done
shopt -u nullglob
AFTER=$(sql -N -e "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()")
ok "Tables: $BEFORE → $AFTER; migrations applied this time: $APPLIED_COUNT"

# ---------------------------------------------------------------- 6. packages + code
say "Installing Python packages"
"$VENV/bin/pip" install -r "$SRC_DIR/backend/requirements.txt" -q --disable-pip-version-check || die "pip install failed. Code is unchanged."
ok "Python packages up to date"

rollback() {
  warn "Putting the previous version back from $CODE_BK"
  rsync -a --delete --exclude '.env' --exclude 'uploads/' --exclude '*.db' "$CODE_BK/backend/" "$APP_DIR/backend/"
  rsync -a --delete "$CODE_BK/dist/" "$WEB_DIST/"
  [ -d "$CODE_BK/deploy" ] && rsync -a "$CODE_BK/deploy/" "$APP_DIR/deploy/"
  chown -R "$APP_USER:$APP_GROUP" "$APP_DIR"
  systemctl restart "$SERVICE" 9>&- </dev/null
  sleep 3
  if curl -fsS "http://127.0.0.1:$PORT/api/health" >/dev/null 2>&1; then
    warn "Previous version is running again. Database changes were additive and are kept."
  else
    warn "Previous version did not start either — see: journalctl -u $SERVICE -n 80 --no-pager"
  fi
}

say "Copying the new code"
rsync -a --delete --exclude '.env' --exclude 'uploads/' --exclude '__pycache__/' --exclude '*.db' \
  "$SRC_DIR/backend/" "$APP_DIR/backend/"
rsync -a --delete "$DIST_SRC/" "$WEB_DIST/"
mkdir -p "$APP_DIR/deploy"
rsync -a "$SRC_DIR/deploy/" "$APP_DIR/deploy/"
chmod +x "$APP_DIR/deploy/"*.sh
echo "$NEW_VERSION — deployed $STAMP" > "$APP_DIR/DEPLOYED_VERSION"
chown -R "$APP_USER:$APP_GROUP" "$APP_DIR"
[ -d /var/lib/ackord ] && chown -R "$APP_USER:$APP_GROUP" /var/lib/ackord
ok "Code copied (.env and uploaded files kept)"

# ---------------------------------------------------------------- 7. nginx (only if the template changed)
if [ "$SKIP_NGINX" -eq 0 ] && command -v nginx >/dev/null 2>&1; then
  say "Checking the nginx site"
  SITE=/etc/nginx/sites-available/ackord
  DOMAIN=$(grep -oP '^\s*server_name\s+\K[^; ]+' "$SITE" 2>/dev/null | head -1 || true)
  CERT="/etc/letsencrypt/live/${DOMAIN}/fullchain.pem"
  if [ -f "$SITE" ] && [ -n "$DOMAIN" ] && [ -f "$CERT" ] && [ -f "$SRC_DIR/deploy/nginx-ackord.conf" ]; then
    NEW_SITE=$(mktemp)
    sed -e "s/ackord\.acknowledgerfirst\.com/$DOMAIN/g" -e "s/127\.0\.0\.1:5000/127.0.0.1:$PORT/" "$SRC_DIR/deploy/nginx-ackord.conf" > "$NEW_SITE"
    [ -f /proc/net/if_inet6 ] || sed -i '/listen \[::\]/d' "$NEW_SITE"
    if cmp -s "$NEW_SITE" "$SITE"; then
      ok "nginx site unchanged"
    else
      cp -a "$SITE" "$CODE_BK/nginx-ackord.site"
      cp "$NEW_SITE" "$SITE"
      if nginx -t >/dev/null 2>&1; then
        systemctl reload nginx 9>&- </dev/null
        ok "nginx site updated (old copy: $CODE_BK/nginx-ackord.site)"
      else
        cp -a "$CODE_BK/nginx-ackord.site" "$SITE"
        warn "New nginx site failed 'nginx -t' — kept the old one. Check deploy/nginx-ackord.conf."
      fi
    fi
    rm -f "$NEW_SITE"
  else
    ok "Skipped (site or certificate not in the standard place — left as is)"
  fi
fi

# ---------------------------------------------------------------- 8. restart + health check
say "Restarting Ackord"
systemctl daemon-reload
systemctl restart "$SERVICE" 9>&- </dev/null   # don't pass the deploy lock to the service
HEALTHY=0
for _ in $(seq 1 20); do
  sleep 1
  if curl -fsS "http://127.0.0.1:$PORT/api/health" >/dev/null 2>&1; then HEALTHY=1; break; fi
done
if [ "$HEALTHY" -ne 1 ]; then
  warn "The new version did not answer /api/health within 20 seconds. Last log lines:"
  journalctl -u "$SERVICE" -n 30 --no-pager 2>/dev/null || true
  rollback
  die "Deploy failed and was rolled back. Full log: $LOG"
fi
systemctl is-active --quiet livekit 2>/dev/null || warn "The meeting server (livekit) isn't running: sudo systemctl status livekit"

say "Done"
cat <<EOF

  Ackord is running the new version.
  Version:   $NEW_VERSION
  Previous:  $OLD_VERSION
  Backups:   $BACKUP_ROOT  (database + files, and code snapshot code-$STAMP)
  Log:       $LOG
  Live logs: sudo journalctl -u $SERVICE -f

  To go back to the previous code by hand:
    sudo rsync -a --delete --exclude .env $CODE_BK/backend/ $APP_DIR/backend/
    sudo rsync -a --delete $CODE_BK/dist/ $WEB_DIST/ && sudo systemctl restart $SERVICE

EOF
