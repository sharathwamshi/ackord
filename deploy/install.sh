#!/usr/bin/env bash
# =====================================================================================
#  Ackord by AcknowledgerFirst — server installer for Ubuntu 22.04 / 24.04
#
#  Installs: nginx, MySQL 8, Redis, Python 3 + Gunicorn, LiveKit (meetings), Certbot (HTTPS)
#  Domain:   ackord.acknowledgerfirst.com (change with DOMAIN=...)
#
#  Usage (from the unzipped ackord folder):
#      sudo bash deploy/install.sh admin@acknowledgerfirst.com
#
#  Uses YOUR existing MySQL: create the database + user first (see README, section 1),
#  then the installer asks for the database name, user and password — or pass them:
#      sudo DB_NAME=ackord DB_USER=ackord DB_PASS='...' bash deploy/install.sh you@...
#  It never needs or changes the MySQL root account.
#
#  Safe to run again: existing passwords, the database and uploaded files are kept.
#  Safe on a shared server: other nginx sites, apps, ports and firewall rules are left alone.
# =====================================================================================
set -euo pipefail

DOMAIN="${DOMAIN:-ackord.acknowledgerfirst.com}"
EMAIL="${1:-${EMAIL:-}}"
APP_DIR=/opt/ackord
DATA_DIR=/var/lib/ackord
SRC_DIR="$(cd "$(dirname "$0")/.." && pwd)"

say()  { printf '\n\033[1;34m==> %s\033[0m\n' "$*"; }
warn() { printf '\033[1;33m!!  %s\033[0m\n' "$*"; }

[ "$(id -u)" -eq 0 ] || { echo "Run with sudo: sudo bash deploy/install.sh you@acknowledgerfirst.com"; exit 1; }
[ -f "$SRC_DIR/backend/run.py" ] || { echo "Run this from the unzipped ackord folder."; exit 1; }
[ -f "$SRC_DIR/web/dist/index.html" ] || { echo "web/dist is missing. Build the web app first (cd web && npm install && npm run build)."; exit 1; }
if [ -z "$EMAIL" ]; then
  read -rp "Email for HTTPS certificate notices (e.g. admin@acknowledgerfirst.com): " EMAIL
fi

# ---------------------------------------------------------------- packages
say "Installing system packages"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y nginx redis-server python3 python3-venv python3-pip \
  certbot python3-certbot-nginx ufw curl rsync openssl ca-certificates
systemctl enable --now redis-server nginx
# MySQL is already on this server; only add the command-line client if it's missing
command -v mysql >/dev/null || apt-get install -y mysql-client

# ---------------------------------------------------------------- app port (avoid clashing with other apps)
port_owner() { ss -ltnpH "sport = :$1" 2>/dev/null; }
EXISTING_PORT=$(grep -oP '127\.0\.0\.1:\K[0-9]+' /etc/systemd/system/ackord.service 2>/dev/null || true)
APP_PORT="${APP_PORT:-${EXISTING_PORT:-5000}}"
if [ -z "$EXISTING_PORT" ] || [ "$APP_PORT" != "$EXISTING_PORT" ]; then
  while [ -n "$(port_owner "$APP_PORT")" ]; do APP_PORT=$((APP_PORT + 1)); done
fi
say "Ackord will run on 127.0.0.1:$APP_PORT (behind nginx)"

# ---------------------------------------------------------------- app user + files
say "Copying Ackord to $APP_DIR"
id ackord >/dev/null 2>&1 || useradd --system --home "$APP_DIR" --shell /usr/sbin/nologin ackord
mkdir -p "$APP_DIR/backend" "$APP_DIR/web" "$APP_DIR/deploy" "$APP_DIR/downloads/desktop" "$DATA_DIR/uploads" /var/backups/ackord
rsync -a --delete --exclude '.env' --exclude 'uploads/' --exclude '__pycache__/' --exclude '*.db' \
  "$SRC_DIR/backend/" "$APP_DIR/backend/"
rsync -a --delete "$SRC_DIR/web/dist/" "$APP_DIR/web/dist/"
rsync -a "$SRC_DIR/deploy/" "$APP_DIR/deploy/"

say "Installing Python packages"
[ -d "$APP_DIR/venv" ] || python3 -m venv "$APP_DIR/venv"
"$APP_DIR/venv/bin/pip" install --upgrade pip -q
"$APP_DIR/venv/bin/pip" install -r "$APP_DIR/backend/requirements.txt" -q

# ---------------------------------------------------------------- database credentials (your existing MySQL)
say "Connecting to your MySQL database"
command -v mysql >/dev/null || { echo "MySQL client not found."; exit 1; }
ENV_FILE="$APP_DIR/backend/.env"
read_env_db() {  # prints name, user, password from an existing .env DATABASE_URL
  python3 - "$ENV_FILE" <<'PY'
import sys, re, urllib.parse
for line in open(sys.argv[1]):
    m = re.match(r'^DATABASE_URL=mysql\+pymysql://([^:]+):([^@]*)@[^/]+/([^?\s]+)', line.strip())
    if m:
        print(urllib.parse.unquote(m.group(3)), urllib.parse.unquote(m.group(1)), urllib.parse.unquote(m.group(2)), sep='\n')
PY
}
db_ok() {  # $1 name $2 user $3 pass
  local cnf; cnf=$(mktemp); chmod 600 "$cnf"
  printf '[client]\nuser="%s"\npassword="%s"\nhost=localhost\n' "$2" "${3//\"/\\\"}" > "$cnf"
  mysql --defaults-extra-file="$cnf" -e "SELECT 1" "$1" >/dev/null 2>&1; local rc=$?; rm -f "$cnf"; return $rc
}
if [ -z "${DB_USER:-}" ] && [ -f "$ENV_FILE" ]; then
  mapfile -t _db < <(read_env_db)
  if [ "${#_db[@]}" -eq 3 ] && db_ok "${_db[0]}" "${_db[1]}" "${_db[2]}"; then
    DB_NAME=${_db[0]}; DB_USER=${_db[1]}; DB_PASS=${_db[2]}
    echo "Using the database saved in $ENV_FILE ($DB_USER@$DB_NAME)."
  fi
fi
DB_NAME="${DB_NAME:-}"
until [ -n "${DB_USER:-}" ] && db_ok "${DB_NAME:-ackord}" "$DB_USER" "${DB_PASS:-}"; do
  [ -n "${DB_USER:-}" ] && echo "Could not sign in to MySQL as '$DB_USER' on database '${DB_NAME:-ackord}'. Please re-enter."
  read -rp  "MySQL database name [ackord]: " DB_NAME; DB_NAME=${DB_NAME:-ackord}
  read -rp  "MySQL user [ackord]: " DB_USER; DB_USER=${DB_USER:-ackord}
  read -rsp "MySQL password for $DB_USER: " DB_PASS; echo
done
DB_NAME=${DB_NAME:-ackord}
echo "MySQL connection works ($DB_USER@localhost / $DB_NAME)."
DB_URL=$(python3 -c 'import sys,urllib.parse as u; print("mysql+pymysql://%s:%s@localhost:3306/%s?charset=utf8mb4" % (u.quote(sys.argv[1],safe=""), u.quote(sys.argv[2],safe=""), sys.argv[3]))' "$DB_USER" "$DB_PASS" "$DB_NAME")

# login file for the app's DB user — used by update.sh and backup.sh
mkdir -p /etc/ackord
printf '[client]\nuser="%s"\npassword="%s"\nhost=localhost\n' "$DB_USER" "${DB_PASS//\"/\\\"}" > /etc/ackord/mysql.cnf
chmod 600 /etc/ackord/mysql.cnf
echo "$DB_NAME" > /etc/ackord/dbname

say "Creating the Ackord tables in $DB_NAME"
# CREATE TABLE IF NOT EXISTS only — never drops or changes existing data
sed -e '/^CREATE DATABASE/d' -e '/^USE /d' "$APP_DIR/backend/ackord_schema.sql" | mysql --defaults-extra-file=/etc/ackord/mysql.cnf "$DB_NAME"
echo "Tables: $(mysql --defaults-extra-file=/etc/ackord/mysql.cnf -N -e "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='$DB_NAME'")"

# ---------------------------------------------------------------- secrets (created once, then reused)
if [ -f "$ENV_FILE" ]; then
  say "Keeping existing settings in $ENV_FILE (database line updated)"
  python3 - "$ENV_FILE" "$DB_URL" <<'PY'
import sys
p, url = sys.argv[1], sys.argv[2]
lines = open(p).read().splitlines()
lines = [("DATABASE_URL=" + url) if l.startswith("DATABASE_URL=") else l for l in lines]
open(p, "w").write("\n".join(lines) + "\n")
PY
  LK_KEY=$(grep -oP '^LIVEKIT_API_KEY=\K.*' "$ENV_FILE")
  LK_SECRET=$(grep -oP '^LIVEKIT_API_SECRET=\K.*' "$ENV_FILE")
else
  LK_KEY="ackord$(openssl rand -hex 3)"
  LK_SECRET=$(openssl rand -hex 32)
  SECRET=$(openssl rand -hex 32)
  say "Writing settings to $ENV_FILE"
  cat > "$ENV_FILE" <<EOF
# Ackord server settings — created by install.sh
SECRET_KEY=$SECRET
DATABASE_URL=$DB_URL
REDIS_URL=redis://localhost:6379/0
PUBLIC_WEB_URL=https://$DOMAIN
CORS_ORIGINS=https://$DOMAIN
UPLOAD_DIR=$DATA_DIR/uploads
MAX_UPLOAD_MB=200

# Meetings and calls (LiveKit, proxied by nginx at /livekit)
LIVEKIT_URL=wss://$DOMAIN/livekit
LIVEKIT_API_KEY=$LK_KEY
LIVEKIT_API_SECRET=$LK_SECRET

# Optional: AI assistant
ANTHROPIC_API_KEY=
AI_MODEL=claude-sonnet-5-5

# Optional: email invites (e.g. Zoho / Google Workspace SMTP)
SMTP_HOST=
SMTP_PORT=587
SMTP_USER=
SMTP_PASSWORD=
SMTP_FROM=Ackord <no-reply@acknowledgerfirst.com>
EOF
fi
chmod 640 "$ENV_FILE"

# ---------------------------------------------------------------- LiveKit (meetings + calls)
say "Installing the meeting server (LiveKit)"
if ! command -v livekit-server >/dev/null 2>&1; then
  curl -sSL https://get.livekit.io | bash
fi
cat > /etc/livekit.yaml <<EOF
# Ackord meeting server — signalling on 7880 (behind nginx /livekit), media on 7881/tcp + 50000-60000/udp
port: 7880
log_level: info
rtc:
  tcp_port: 7881
  port_range_start: 50000
  port_range_end: 60000
  use_external_ip: true
keys:
  $LK_KEY: $LK_SECRET
room:
  empty_timeout: 300
  max_participants: 100
EOF
chmod 640 /etc/livekit.yaml

cat > /etc/systemd/system/livekit.service <<EOF
[Unit]
Description=LiveKit media server for Ackord
After=network-online.target
Wants=network-online.target

[Service]
ExecStart=$(command -v livekit-server) --config /etc/livekit.yaml
Restart=always
RestartSec=3
LimitNOFILE=65536

[Install]
WantedBy=multi-user.target
EOF

# ---------------------------------------------------------------- Ackord service (Gunicorn)
say "Creating the Ackord service"
cat > /etc/systemd/system/ackord.service <<EOF
[Unit]
Description=Ackord by AcknowledgerFirst (API + real-time + web app)
After=network.target mysql.service mariadb.service redis-server.service
Wants=redis-server.service

[Service]
User=ackord
Group=ackord
WorkingDirectory=$APP_DIR/backend
Environment=WEB_DIST=$APP_DIR/web/dist
Environment=PYTHONUNBUFFERED=1
ExecStart=$APP_DIR/venv/bin/gunicorn -w 1 --threads 200 -b 127.0.0.1:$APP_PORT --timeout 120 --access-logfile - run:app
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
EOF

chown -R ackord:ackord "$APP_DIR" "$DATA_DIR"
systemctl daemon-reload
systemctl enable --now livekit ackord
systemctl restart livekit ackord

# ---------------------------------------------------------------- nginx
say "Configuring nginx for $DOMAIN"
SITE=/etc/nginx/sites-available/ackord
CERT="/etc/letsencrypt/live/$DOMAIN/fullchain.pem"
write_full_site() {
  sed -e "s/ackord\.acknowledgerfirst\.com/$DOMAIN/g" -e "s/127\.0\.0\.1:5000/127.0.0.1:$APP_PORT/" "$APP_DIR/deploy/nginx-ackord.conf" > "$SITE"
  [ -f /proc/net/if_inet6 ] || sed -i '/listen \[::\]/d' "$SITE"
}
write_http_site() {   # temporary site used only until the certificate exists
  cat > "$SITE" <<SITEEOF
upstream ackord_app { server 127.0.0.1:$APP_PORT; keepalive 32; }
server {
    listen 80;
    server_name $DOMAIN;
    client_max_body_size 250m;
    location /socket.io/ {
        proxy_pass http://ackord_app; proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade; proxy_set_header Connection "upgrade";
        proxy_set_header Host \$host; proxy_read_timeout 86400s;
    }
    location / { proxy_pass http://ackord_app; proxy_set_header Host \$host; proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for; }
}
SITEEOF
}
if [ -f "$CERT" ]; then write_full_site; else write_http_site; fi
# enabled as *.conf: CloudPanel and similar panels only load sites-enabled/*.conf
rm -f /etc/nginx/sites-enabled/ackord
ln -sf "$SITE" /etc/nginx/sites-enabled/ackord.conf
nginx -t
systemctl reload nginx

# ---------------------------------------------------------------- firewall
say "Opening firewall ports"
ufw allow OpenSSH >/dev/null
ufw allow 'Nginx Full' >/dev/null
ufw allow 7881/tcp >/dev/null
ufw allow 50000:60000/udp >/dev/null
if ufw status | grep -q "Status: active"; then
  echo "Firewall rules added (80, 443, 7881/tcp, 50000-60000/udp)."
else
  echo "Rules added, but the Ubuntu firewall (ufw) is off, so it was left off to avoid blocking your other apps."
  echo "Make sure the same ports are open in your hosting panel's firewall."
fi

# ---------------------------------------------------------------- HTTPS
# "certonly": certbot only fetches/renews the certificate and NEVER edits nginx files
# (editing is what breaks shared/CloudPanel servers). Our site file has its own HTTPS block.
say "HTTPS certificate for $DOMAIN"
if [ -f "$CERT" ]; then
  echo "Using the existing certificate (renews automatically)."
elif certbot certonly --nginx -d "$DOMAIN" --non-interactive --agree-tos -m "$EMAIL" \
       --deploy-hook "systemctl reload nginx"; then
  write_full_site
  nginx -t && systemctl reload nginx
  echo "HTTPS is on. The certificate renews automatically."
else
  warn "Could not get a certificate. Check that the DNS A record for $DOMAIN points to this server, then run this installer again."
  warn "Ackord is reachable over plain http://$DOMAIN until then."
fi

# ---------------------------------------------------------------- backups
say "Scheduling daily backups (02:00, kept 30 days)"
chmod +x "$APP_DIR/deploy/backup.sh" "$APP_DIR/deploy/update.sh"
echo "0 2 * * * root $APP_DIR/deploy/backup.sh >> /var/log/ackord-backup.log 2>&1" > /etc/cron.d/ackord-backup

# ---------------------------------------------------------------- check
sleep 2
if curl -fsS http://127.0.0.1:$APP_PORT/api/health >/dev/null; then OK="running"; else OK="NOT responding — see: journalctl -u ackord -n 50 --no-pager"; fi
say "Done"
cat <<EOF

  Ackord is $OK.
  Open:          https://$DOMAIN   → click "Create your organisation" (you become the admin)
  Settings:      $ENV_FILE   (then: sudo systemctl restart ackord)
  Logs:          journalctl -u ackord -n 50 --no-pager   (and: -u livekit)
  Backups:       /var/backups/ackord   (daily at 02:00)
  Update later:  sudo bash $APP_DIR/deploy/update.sh /path/to/new/ackord

EOF
