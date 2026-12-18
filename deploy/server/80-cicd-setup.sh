#!/usr/bin/env bash
# ONE-TIME, run by Amit as root on the VPS:   sudo bash 80-cicd-setup.sh "<contents of deploy_key.pub>"
# Safe to re-run. Does:
#  1. creates user `deploy` (no password, key-only login)
#  2. converts /opt/scrapwale/backend, /var/www/admin-crm, /var/www/landing into symlinks onto releases/ dirs
#     (current content becomes release "initial", so rollback to it works). Brief API restart (a few seconds).
#  3. installs /usr/local/sbin/scrapwale-migrate (root-owned; reads DB secrets; deploy can only call it via sudo)
#  4. installs a narrow sudoers file and release.sh
. "$(dirname "$0")/common.sh"
PUBKEY="${1:?usage: 80-cicd-setup.sh \"ssh-ed25519 AAAA... deploy-key\"}"
case "$PUBKEY" in ssh-ed25519\ *|ssh-rsa\ *) ;; *) echo "That does not look like a public key"; exit 1;; esac

# 1. user
id deploy >/dev/null 2>&1 || adduser --disabled-password --gecos "CI deploy" deploy
usermod -aG "$APP_USER" deploy 2>/dev/null || true
install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
echo "$PUBKEY" > /home/deploy/.ssh/authorized_keys   # replaces: one key only
chown deploy:deploy /home/deploy/.ssh/authorized_keys; chmod 600 /home/deploy/.ssh/authorized_keys

# 2. release layout
chown deploy:"$APP_USER" "$APP_DIR"   # deploy swaps the backend symlink here
install -d -m 750 -o deploy -g "$APP_USER" "$APP_DIR/releases"
install -d -o deploy -g deploy -m 755 /var/www/releases /var/www/releases/admin-crm /var/www/releases/landing
chown deploy:deploy /var/www                     # deploy must be able to swap the symlinks in /var/www (only the two sites live there)
if [ -d "$APP_DIR/backend" ] && [ ! -L "$APP_DIR/backend" ]; then
  systemctl stop scrapwale-api 2>/dev/null || true
  install -d -m 750 -o deploy -g "$APP_USER" "$APP_DIR/releases/initial"
  mv "$APP_DIR/backend" "$APP_DIR/releases/initial/backend"
  [ -d "$APP_DIR/deploy" ] && cp -a "$APP_DIR/deploy" "$APP_DIR/releases/initial/deploy" || true
  ln -sfn releases/initial/backend "$APP_DIR/backend"
  chown -R deploy:"$APP_USER" "$APP_DIR/releases/initial"; chmod -R g+rX,o-rwx "$APP_DIR/releases/initial"
  systemctl start scrapwale-api 2>/dev/null || true
fi
for s in admin-crm landing; do
  if [ -d "/var/www/$s" ] && [ ! -L "/var/www/$s" ]; then
    mv "/var/www/$s" "/var/www/releases/$s/initial"
    chown -R deploy:deploy "/var/www/releases/$s/initial"
    ln -sfn "releases/$s/initial" "/var/www/$s"
  fi
  chown -h deploy:deploy "/var/www/$s" 2>/dev/null || true
done

# 3. migration wrapper (the only place the DB owner password is read)
cat > /usr/local/sbin/scrapwale-migrate <<'W'
#!/usr/bin/env bash
# usage: scrapwale-migrate <git sha>   - run by deploy via sudo. Backs up, migrates as owner role, re-applies grants.
set -euo pipefail
SHA="${1:?sha}"; [[ "$SHA" =~ ^[0-9a-f]{7,40}$ ]] || { echo "bad sha"; exit 2; }
DIR="/opt/scrapwale/releases/$SHA/backend"; [ -d "$DIR" ] || { echo "no $DIR"; exit 1; }
. /etc/scrapwale/db.secrets
SESSION_SECRET="$(grep ^SESSION_SECRET= /etc/scrapwale/api.env | cut -d= -f2-)"
if ls "$DIR/migrations"/*.sql >/dev/null 2>&1 && command -v scrapwale-backup >/dev/null; then sudo -u postgres scrapwale-backup || echo "backup failed (continuing)"; fi
cd "$DIR"
sudo -u scrapwale env HOME=/tmp npm_config_cache=/tmp/scrapwale-npm NODE_ENV=production SESSION_SECRET="$SESSION_SECRET" \
  DATABASE_URL="postgres://scrapwale_owner:${OWNER_PW}@127.0.0.1:5432/scrapwale" npm run migrate
sudo -u postgres psql -d scrapwale -v ON_ERROR_STOP=1 <<'SQL'
grant select, insert, update, delete on all tables in schema public to scrapwale_api;
grant usage, select on all sequences in schema public to scrapwale_api;
grant select on all tables in schema public to scrapwale_readonly;
revoke update, delete, truncate on audit_log from scrapwale_api;
SQL
W
chown root:root /usr/local/sbin/scrapwale-migrate; chmod 750 /usr/local/sbin/scrapwale-migrate

# 4. sudoers + release script
cat > /etc/sudoers.d/scrapwale-deploy <<'S'
deploy ALL=(root) NOPASSWD: /bin/systemctl restart scrapwale-api, /bin/systemctl status scrapwale-api, /bin/systemctl reload caddy, /usr/local/sbin/scrapwale-migrate *
S
chmod 440 /etc/sudoers.d/scrapwale-deploy; visudo -cf /etc/sudoers.d/scrapwale-deploy
echo "(release.sh is uploaded to /home/deploy/release.sh by each workflow run)"
echo
echo "Done. Test from your PC:  ssh -i deploy_key deploy@<vps-ip> 'sudo systemctl status scrapwale-api | head -3'"
echo "Caddy follows the new symlinks automatically; run 'systemctl reload caddy' only if the sites do not load."
