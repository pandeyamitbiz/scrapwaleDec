#!/usr/bin/env bash
# Caddy from the official repo; Caddyfile from deploy/Caddyfile with the domain substituted. TLS is automatic
# (DNS A records for @, www, admin, api must already point at this server).
. "$(dirname "$0")/common.sh"
apt-get -y install debian-keyring debian-archive-keyring apt-transport-https
curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/gpg.key | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt > /etc/apt/sources.list.d/caddy-stable.list
apt-get update || echo "apt update had errors (e.g. provider repo); continuing"
apt-get -y install caddy
install -d -o caddy -g caddy /var/www/landing /var/www/admin-crm
sed "s/thescrapwale\.com/${DOMAIN}/g" "$APP_DIR/deploy/Caddyfile" > /etc/caddy/Caddyfile
caddy validate --config /etc/caddy/Caddyfile
systemctl reload caddy || systemctl restart caddy
echo "caddy up"
