#!/usr/bin/env bash
# Distro default PostgreSQL (Ubuntu 26.10 ships 18), localhost only, scram-sha-256.
# Roles: scrapwale_owner (migrations), scrapwale_api (DML; audit_log INSERT+SELECT only), scrapwale_readonly.
# Passwords are generated into /etc/scrapwale/db.secrets (root only). Never printed.
. "$(dirname "$0")/common.sh"
apt-get -y install postgresql postgresql-contrib
PGV=$(ls /etc/postgresql | sort -V | tail -1)
CONF=/etc/postgresql/$PGV/main
cat > $CONF/conf.d/90-scrapwale.conf <<CFG
listen_addresses = 'localhost'
password_encryption = scram-sha-256
max_connections = 60
log_min_duration_statement = 500
CFG
# pg_hba: local sockets for postgres (peer), TCP localhost with scram only
cat > $CONF/pg_hba.conf <<HBA
local all postgres peer
local all all scram-sha-256
host  all all 127.0.0.1/32 scram-sha-256
host  all all ::1/128 scram-sha-256
HBA
systemctl restart postgresql
SECRETS=$CONF_DIR/db.secrets
if [ ! -f "$SECRETS" ]; then
  umask 077
  { echo "OWNER_PW=$(rand 40)"; echo "API_PW=$(rand 40)"; echo "RO_PW=$(rand 40)"; } > "$SECRETS"
fi
. "$SECRETS"
sudo -u postgres psql -v ON_ERROR_STOP=1 <<SQL
do \$\$ begin
  if not exists (select from pg_roles where rolname='scrapwale_owner') then create role scrapwale_owner login; end if;
  if not exists (select from pg_roles where rolname='scrapwale_api') then create role scrapwale_api login; end if;
  if not exists (select from pg_roles where rolname='scrapwale_readonly') then create role scrapwale_readonly login; end if;
end \$\$;
alter role scrapwale_owner password '$OWNER_PW';
alter role scrapwale_api password '$API_PW';
alter role scrapwale_readonly password '$RO_PW';
SQL
sudo -u postgres psql -tc "select 1 from pg_database where datname='scrapwale'" | grep -q 1 || sudo -u postgres createdb -O scrapwale_owner scrapwale
sudo -u postgres psql -d scrapwale -v ON_ERROR_STOP=1 <<'SQL'
revoke all on database scrapwale from public;
grant connect on database scrapwale to scrapwale_api, scrapwale_readonly;
revoke create on schema public from public;
grant usage on schema public to scrapwale_api, scrapwale_readonly;
alter default privileges for role scrapwale_owner in schema public grant select, insert, update, delete on tables to scrapwale_api;
alter default privileges for role scrapwale_owner in schema public grant usage, select on sequences to scrapwale_api;
alter default privileges for role scrapwale_owner in schema public grant select on tables to scrapwale_readonly;
SQL
echo "postgres ready; passwords in $SECRETS"
