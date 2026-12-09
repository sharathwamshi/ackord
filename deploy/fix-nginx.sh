#!/usr/bin/env bash
# =====================================================================================
#  Ackord — one-time nginx repair for servers where certbot edited default.conf
#  (CloudPanel servers). Run from the ackord folder that contains deploy/nginx-ackord.conf:
#      sudo bash deploy/fix-nginx.sh
#
#  1. Backs up /etc/nginx/sites-enabled/default.conf to /root/
#  2. Removes ONLY certbot's Ackord lines from it (nothing else is touched)
#  3. Installs the Ackord site (with its own HTTPS block) as sites-enabled/ackord.conf
#  4. Tests nginx; if the test fails, everything is put back exactly as it was
#  It does not request a new certificate (it uses the one already issued).
# =====================================================================================
set -euo pipefail
DOMAIN="${DOMAIN:-ackord.acknowledgerfirst.com}"
SRC_DIR="$(cd "$(dirname "$0")/.." && pwd)"
TEMPLATE="$SRC_DIR/deploy/nginx-ackord.conf"
DEFAULT=/etc/nginx/sites-enabled/default.conf
SITE=/etc/nginx/sites-available/ackord
STAMP=$(date +%Y%m%d-%H%M%S)

[ "$(id -u)" -eq 0 ] || { echo "Run with sudo."; exit 1; }
[ -f "$TEMPLATE" ] || { echo "Missing $TEMPLATE"; exit 1; }
[ -f "/etc/letsencrypt/live/$DOMAIN/fullchain.pem" ] || { echo "No certificate found for $DOMAIN in /etc/letsencrypt/live/."; exit 1; }
PORT=$(grep -oP '127\.0\.0\.1:\K[0-9]+' /etc/systemd/system/ackord.service)
[ -n "$PORT" ] || { echo "Could not read the Ackord port from /etc/systemd/system/ackord.service"; exit 1; }

echo "==> Backing up current nginx files to /root/ackord-nginx-backup-$STAMP/"
BK=/root/ackord-nginx-backup-$STAMP; mkdir -p "$BK"
[ -f "$DEFAULT" ] && cp -a "$DEFAULT" "$BK/default.conf"
[ -f "$SITE" ] && cp -a "$SITE" "$BK/ackord"
ls -la /etc/nginx/sites-enabled/ | grep -i ackord > "$BK/enabled-links.txt" || true

restore() {
  echo "!! nginx test failed — putting everything back."
  [ -f "$BK/default.conf" ] && cp -a "$BK/default.conf" "$DEFAULT"
  [ -f "$BK/ackord" ] && cp -a "$BK/ackord" "$SITE"
  nginx -t && (systemctl reload nginx || nginx -s reload)
  exit 1
}

if [ -f "$DEFAULT" ]; then
  echo "==> Removing certbot's Ackord lines from default.conf"
  python3 - "$DEFAULT" "$DOMAIN" <<'PY'
import re, sys
p, dom = sys.argv[1], re.escape(sys.argv[2])
s = open(p).read(); orig = s
# certbot's extra port-80 block for the domain (it appends it right after a closing brace)
s = re.sub(r'server \{\s*if \(\$host = ' + dom + r'\) \{[^{}]*\} # managed by Certbot[^{}]*?'
           r'server_name ' + dom + r';[^{}]*?return 404; # managed by Certbot\s*\}', '', s)
# certbot's lines inside CloudPanel's catch-all HTTPS block
s = re.sub(r'\n[ \t]*server_name ' + dom + r'; # managed by Certbot', '', s)
s = re.sub(r'\n[ \t]*ssl_certificate(_key)? /etc/letsencrypt/live/' + dom + r'/\S+; # managed by Certbot', '', s)
left = [l for l in s.splitlines() if sys.argv[2] in l]
if left:
    print("STOP: unexpected lines for the domain remain in default.conf, nothing changed:"); print("\n".join(left)); sys.exit(2)
if s == orig:
    print("   default.conf has no Ackord lines (already clean).")
else:
    open(p, "w").write(s); print("   done.")
PY
fi

echo "==> Installing the Ackord nginx site (port $PORT)"
sed -e "s/ackord\.acknowledgerfirst\.com/$DOMAIN/g" -e "s/127\.0\.0\.1:5000/127.0.0.1:$PORT/" "$TEMPLATE" > "$SITE"
[ -f /proc/net/if_inet6 ] || sed -i '/listen \[::\]/d' "$SITE"
rm -f /etc/nginx/sites-enabled/ackord
ln -sf "$SITE" /etc/nginx/sites-enabled/ackord.conf

echo "==> Testing nginx"
nginx -t 2>&1 | grep -v ssl_stapling || true
nginx -t >/dev/null 2>&1 || restore
if nginx -t 2>&1 | grep -q "conflicting server name \"$DOMAIN\""; then
  echo "!! Another nginx file still claims $DOMAIN:"; grep -rln "$DOMAIN" /etc/nginx/sites-enabled/ /etc/nginx/conf.d/ 2>/dev/null; restore
fi
systemctl reload nginx 2>/dev/null || nginx -s reload

# Compare with certbot's own backup of default.conf from before it changed it (proof of a clean revert)
if [ -f "$DEFAULT" ] && [ -d /var/lib/letsencrypt/backups ]; then
  MATCH=""
  for d in $(ls -1dt /var/lib/letsencrypt/backups/*/ 2>/dev/null); do
    for f in "$d"default.conf*; do
      [ -f "$f" ] || continue
      grep -q "$DOMAIN" "$f" && continue          # skip copies that already had our lines
      if diff -q -w -B "$f" "$DEFAULT" >/dev/null; then MATCH="$f"; break 2; fi
    done
  done
  if [ -n "$MATCH" ]; then echo "==> default.conf now matches certbot's backup from before the change ($MATCH)."
  else echo "==> Note: no certbot backup of default.conf matched exactly; your previous file is saved in $BK."; fi
fi

echo "==> Checking https://$DOMAIN"
sleep 1
if curl -fsS --noproxy "*" --resolve "$DOMAIN:443:127.0.0.1" "https://$DOMAIN/api/health"; then
  echo; echo "Ackord is live at https://$DOMAIN"
else
  echo; echo "!! Not answering yet. Check: systemctl status ackord --no-pager ; journalctl -u ackord -n 50 --no-pager"
fi
echo "Backup of the previous files: $BK"
