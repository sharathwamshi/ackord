#!/usr/bin/env bash
# Daily backup of the Ackord database, uploaded files and settings. Keeps 30 days.
# Scheduled by install.sh in /etc/cron.d/ackord-backup. Run by hand: sudo /opt/ackord/deploy/backup.sh
set -euo pipefail
DEST=/var/backups/ackord
STAMP=$(date +%Y-%m-%d_%H%M)
mkdir -p "$DEST"
mysqldump --defaults-extra-file=/etc/ackord/mysql.cnf --single-transaction --no-tablespaces --default-character-set=utf8mb4 "$(cat /etc/ackord/dbname)" | gzip > "$DEST/ackord-db-$STAMP.sql.gz"
tar czf "$DEST/ackord-files-$STAMP.tar.gz" -C /var/lib/ackord uploads
cp /opt/ackord/backend/.env "$DEST/ackord-env-$STAMP.txt" && chmod 600 "$DEST/ackord-env-$STAMP.txt"
find "$DEST" -name 'ackord-*' -mtime +30 -delete
echo "$(date '+%F %T') backup done: $DEST ($STAMP)"
# Restore database:  gunzip -c ackord-db-<stamp>.sql.gz | sudo mysql --defaults-extra-file=/etc/ackord/mysql.cnf "$(cat /etc/ackord/dbname)"
# Restore files:     sudo tar xzf ackord-files-<stamp>.tar.gz -C /var/lib/ackord
