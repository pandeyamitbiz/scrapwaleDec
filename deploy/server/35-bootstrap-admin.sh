#!/usr/bin/env bash
# Create the first Super Admin non-interactively. Password is generated, stored root-only, never echoed.
. "$(dirname "$0")/common.sh"
. $CONF_DIR/db.secrets
SESSION_SECRET="$(grep ^SESSION_SECRET= $CONF_DIR/api.env | cut -d= -f2-)"
BOOTSTRAP_EMAIL="${ADMIN_EMAIL:-pandeyamitbiz@gmail.com}"
PWF=$CONF_DIR/admin-initial.txt
if [ ! -f "$PWF" ]; then
  umask 077
  rand 24 > "$PWF"
  chmod 600 "$PWF"
fi
BOOTSTRAP_PASSWORD="$(cat "$PWF")"
cd "$APP_DIR/backend"
sudo -u "$APP_USER" env NODE_ENV=production SESSION_SECRET="$SESSION_SECRET" BOOTSTRAP_EMAIL="$BOOTSTRAP_EMAIL" BOOTSTRAP_PASSWORD="$BOOTSTRAP_PASSWORD" \
  DATABASE_URL="postgres://scrapwale_owner:${OWNER_PW}@127.0.0.1:5432/scrapwale" npm run bootstrap >/dev/null
echo "admin $BOOTSTRAP_EMAIL created; initial password in $PWF"
