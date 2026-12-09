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
#  Safe to run again: existing passwords, the database and uploaded files are kept.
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
apt-get install -y nginx mysql-server redis-server python3 python3-venv python3-pip \
  certbot python3-certbot-nginx ufw curl rsync openssl ca-certificates
systemctl enable --now mysql redis-server nginx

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

# ---------------------------------------------------------------- secrets (created once, then reused)
ENV_FILE="$APP_DIR/backend/.env"
if [ -f "$ENV_FILE" ]; then
  say "Keeping existing settings in $ENV_FILE"
  DB_PASS=$(grep -oP '^DATABASE_URL=mysql\+pymysql://ackord:\K[^@]+' "$ENV_FILE")
  LK_KEY=$(grep -oP '^LIVEKIT_API_KEY=\K.*' "$ENV_FILE")
  LK_SECRET=$(grep -oP '^LIVEKIT_API_SECRET=\K.*' "$ENV_FILE")
else
  DB_PASS=$(openssl rand -hex 16)
  LK_KEY="ackord$(openssl rand -hex 3)"
  LK_SECRET=$(openssl rand -hex 32)
  SECRET=$(openssl rand -hex 32)
  say "Writing settings to $ENV_FILE"
  cat > "$ENV_FILE" <<EOF
# Ackord server settings — created by install.sh
SECRET_KEY=$SECRET
DATABASE_URL=mysql+pymysql://ackord:$DB_PASS@localhost:3306/ackord?charset=utf8mb4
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

# ---------------------------------------------------------------- database
say "Setting up the MySQL database"
mysql <<EOF
CREATE DATABASE IF NOT EXISTS ackord CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS 'ackord'@'localhost' IDENTIFIED BY '$DB_PASS';
ALTER USER 'ackord'@'localhost' IDENTIFIED BY '$DB_PASS';
GRANT ALL PRIVILEGES ON ackord.* TO 'ackord'@'localhost';
FLUSH PRIVILEGES;
EOF
# CREATE TABLE IF NOT EXISTS only — never drops or changes existing data
mysql < "$APP_DIR/backend/ackord_schema.sql"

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
After=network.target mysql.service redis-server.service
Wants=mysql.service redis-server.service

[Service]
User=ackord
Group=ackord
WorkingDirectory=$APP_DIR/backend
Environment=WEB_DIST=$APP_DIR/web/dist
Environment=PYTHONUNBUFFERED=1
ExecStart=$APP_DIR/venv/bin/gunicorn -w 1 --threads 200 -b 127.0.0.1:5000 --timeout 120 --access-logfile - run:app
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
sed "s/ackord\.acknowledgerfirst\.com/$DOMAIN/g" "$APP_DIR/deploy/nginx-ackord.conf" > /etc/nginx/sites-available/ackord
# servers without IPv6 can't listen on [::] — drop that line there
[ -f /proc/net/if_inet6 ] || sed -i '/listen \[::\]/d' /etc/nginx/sites-available/ackord
ln -sf /etc/nginx/sites-available/ackord /etc/nginx/sites-enabled/ackord
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl reload nginx

# ---------------------------------------------------------------- firewall
say "Opening firewall ports"
ufw allow OpenSSH >/dev/null
ufw allow 'Nginx Full' >/dev/null
ufw allow 7881/tcp >/dev/null
ufw allow 50000:60000/udp >/dev/null
ufw --force enable >/dev/null
ufw status | sed -n '1,20p'

# ---------------------------------------------------------------- HTTPS
say "Getting the HTTPS certificate for $DOMAIN"
if [ -d "/etc/letsencrypt/live/$DOMAIN" ]; then
  certbot --nginx -d "$DOMAIN" --non-interactive --agree-tos -m "$EMAIL" --redirect --reinstall >/dev/null || true
  echo "Certificate already present (renews automatically)."
elif certbot --nginx -d "$DOMAIN" --non-interactive --agree-tos -m "$EMAIL" --redirect; then
  echo "HTTPS is on. Certificates renew automatically."
else
  warn "Could not get a certificate. Check that the DNS A record for $DOMAIN points to this server,"
  warn "then run:  sudo certbot --nginx -d $DOMAIN --redirect"
fi

# ---------------------------------------------------------------- backups
say "Scheduling daily backups (02:00, kept 30 days)"
chmod +x "$APP_DIR/deploy/backup.sh" "$APP_DIR/deploy/update.sh"
echo "0 2 * * * root $APP_DIR/deploy/backup.sh >> /var/log/ackord-backup.log 2>&1" > /etc/cron.d/ackord-backup

# ---------------------------------------------------------------- check
sleep 2
if curl -fsS http://127.0.0.1:5000/api/health >/dev/null; then OK="running"; else OK="NOT responding — see: journalctl -u ackord -n 50"; fi
say "Done"
cat <<EOF

  Ackord is $OK.
  Open:          https://$DOMAIN   → click "Create your organisation" (you become the admin)
  Settings:      $ENV_FILE   (then: sudo systemctl restart ackord)
  Logs:          journalctl -u ackord -f      journalctl -u livekit -f
  Backups:       /var/backups/ackord   (daily at 02:00)
  Update later:  sudo bash $APP_DIR/deploy/update.sh /path/to/new/ackord

EOF
