#!/usr/bin/env bash
# Node 22, app code, env file (generated secrets), systemd unit.
# Usage: ADMIN_EMAIL not needed here. Run after 10-postgres.sh and after uploading code to /opt/scrapwale (see deploy.sh).
. "$(dirname "$0")/common.sh"
if ! command -v node >/dev/null || ! command -v npm >/dev/null; then
  # NodeSource may not support new Ubuntu releases; fall back to the distro packages (26.10 ships Node 24).
  if ! { curl -fsSL https://deb.nodesource.com/setup_22.x | bash - && apt-get -y install nodejs; }; then :; fi
  command -v node >/dev/null || apt-get -y install nodejs
  command -v npm >/dev/null || apt-get -y install npm
fi
. $CONF_DIR/db.secrets
ENVF=$CONF_DIR/api.env
if [ ! -f "$ENVF" ]; then
  umask 077
  cat > "$ENVF" <<ENV
NODE_ENV=production
PORT=8787
HOST=127.0.0.1
SKIP_MIGRATE=1
DATABASE_URL=postgres://scrapwale_api:${API_PW}@127.0.0.1:5432/scrapwale
ADMIN_ORIGINS=https://admin.${DOMAIN}
PUBLIC_ORIGINS=https://${DOMAIN}
COOKIE_DOMAIN=.${DOMAIN}
SESSION_SECRET=$(rand 64)
ENV
fi
chown root:"$APP_USER" "$ENVF"; chmod 640 "$ENVF"
install -m 644 "$APP_DIR/deploy/scrapwale-api.service" /etc/systemd/system/scrapwale-api.service
systemctl daemon-reload
echo "app configured; env at $ENVF. Start with: systemctl enable --now scrapwale-api"
