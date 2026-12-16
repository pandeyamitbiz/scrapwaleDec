#!/usr/bin/env bash
# Run migrations as the OWNER role (the API role cannot change the schema), then lock down audit_log.
. "$(dirname "$0")/common.sh"
. $CONF_DIR/db.secrets
SESSION_SECRET="$(grep ^SESSION_SECRET= $CONF_DIR/api.env | cut -d= -f2-)"
cd "$APP_DIR/backend"
sudo -u "$APP_USER" env NODE_ENV=production SESSION_SECRET="$SESSION_SECRET" DATABASE_URL="postgres://scrapwale_owner:${OWNER_PW}@127.0.0.1:5432/scrapwale" npm run migrate
sudo -u postgres psql -d scrapwale -v ON_ERROR_STOP=1 <<'SQL'
grant select, insert, update, delete on all tables in schema public to scrapwale_api;
grant usage, select on all sequences in schema public to scrapwale_api;
grant select on all tables in schema public to scrapwale_readonly;
revoke update, delete, truncate on audit_log from scrapwale_api;
SQL
echo migrated
