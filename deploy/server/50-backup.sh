#!/usr/bin/env bash
# Nightly pg_dump (custom format) to /var/backups/scrapwale, keep 14 daily + 8 weekly (Sundays). Runs 02:30.
# Copy the folder off the server (rclone/rsync to another provider) - a backup on the same disk is not enough.
. "$(dirname "$0")/common.sh"
install -d -m 700 -o postgres -g postgres /var/backups/scrapwale
cat > /usr/local/bin/scrapwale-backup <<'B'
#!/usr/bin/env bash
set -euo pipefail
D=/var/backups/scrapwale; T=$(date +%F)
pg_dump -Fc scrapwale > "$D/daily-$T.dump"
[ "$(date +%u)" = 7 ] && cp "$D/daily-$T.dump" "$D/weekly-$T.dump"
ls -1t "$D"/daily-*.dump 2>/dev/null | tail -n +15 | xargs -r rm || true
ls -1t "$D"/weekly-*.dump 2>/dev/null | tail -n +9 | xargs -r rm || true
B
chmod 755 /usr/local/bin/scrapwale-backup
echo '30 2 * * * postgres /usr/local/bin/scrapwale-backup >> /var/log/scrapwale-backup.log 2>&1' > /etc/cron.d/scrapwale-backup
echo "backup scheduled. Restore drill: createdb scrapwale_restore && pg_restore -d scrapwale_restore <file>"
