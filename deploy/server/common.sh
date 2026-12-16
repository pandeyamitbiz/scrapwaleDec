#!/usr/bin/env bash
# Sourced by the other scripts. Run everything as root on the VPS (sudo -i).
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run as root"; exit 1; }
export DOMAIN="${DOMAIN:-scrapwale.tech}"
export APP_USER=scrapwale APP_DIR=/opt/scrapwale CONF_DIR=/etc/scrapwale
export DEBIAN_FRONTEND=noninteractive
rand() { openssl rand -base64 48 | tr -dc 'A-Za-z0-9' | head -c "${1:-40}"; }
