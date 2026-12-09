#!/usr/bin/env bash
# Update Ackord to a new version. Settings (.env), the database and uploaded files are kept.
#   sudo bash /opt/ackord/deploy/update.sh /home/ubuntu/ackord-new
# Takes a backup first. Database changes are additive only (new tables), never destructive.
set -euo pipefail
NEW="${1:?Usage: sudo bash update.sh /path/to/new/ackord-folder}"
APP_DIR=/opt/ackord
[ "$(id -u)" -eq 0 ] || { echo "Run with sudo."; exit 1; }
[ -f "$NEW/backend/run.py" ] && [ -f "$NEW/web/dist/index.html" ] || { echo "$NEW doesn't look like an Ackord folder."; exit 1; }

echo "==> Backing up before the update"
"$APP_DIR/deploy/backup.sh"

echo "==> Copying new files"
rsync -a --delete --exclude '.env' --exclude 'uploads/' --exclude '__pycache__/' --exclude '*.db' "$NEW/backend/" "$APP_DIR/backend/"
rsync -a --delete "$NEW/web/dist/" "$APP_DIR/web/dist/"
rsync -a "$NEW/deploy/" "$APP_DIR/deploy/"
chmod +x "$APP_DIR/deploy/"*.sh

echo "==> Updating Python packages and database tables"
"$APP_DIR/venv/bin/pip" install -r "$APP_DIR/backend/requirements.txt" -q
sed -e '/^CREATE DATABASE/d' -e '/^USE /d' "$APP_DIR/backend/ackord_schema.sql" | mysql --defaults-extra-file=/etc/ackord/mysql.cnf "$(cat /etc/ackord/dbname)"
chown -R ackord:ackord "$APP_DIR"

echo "==> Restarting"
systemctl restart ackord
sleep 2
PORT=$(grep -oP '127\.0\.0\.1:\K[0-9]+' /etc/systemd/system/ackord.service)
curl -fsS "http://127.0.0.1:$PORT/api/health" >/dev/null && echo "Ackord is running." || echo "Ackord did not start — see: journalctl -u ackord -n 50"
