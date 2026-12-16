#!/usr/bin/env bash
# Base host: updates, firewall (22/80/443 only), fail2ban, automatic security updates.
# Does NOT touch sshd_config. Harden SSH by hand once key login is confirmed (see RUNBOOK).
. "$(dirname "$0")/common.sh"
apt-get update && apt-get -y upgrade
apt-get -y install ufw fail2ban unattended-upgrades curl ca-certificates gnupg openssl rsync
ufw default deny incoming; ufw default allow outgoing
ufw allow 22/tcp; ufw allow 80/tcp; ufw allow 443/tcp
ufw --force enable
systemctl enable --now fail2ban
dpkg-reconfigure -f noninteractive unattended-upgrades
id "$APP_USER" >/dev/null 2>&1 || useradd --system --home "$APP_DIR" --shell /usr/sbin/nologin "$APP_USER"
install -d -m 755 -o root -g root "$APP_DIR"; install -d -m 750 -o root -g "$APP_USER" "$CONF_DIR"
echo "host ready"
