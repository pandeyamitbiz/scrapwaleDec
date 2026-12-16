#!/usr/bin/env bash
# Run from your own machine (Git Bash / WSL) in the repo root:  deploy/server/deploy.sh user@host
# Uploads backend/ + deploy/ (no node_modules, no .env), installs production deps, restarts the API.
# Run 30-migrate.sh on the server first when a release adds migrations.
set -euo pipefail
HOST="${1:?usage: deploy.sh user@host}"
tar --exclude=node_modules --exclude='.env*' --exclude=test -czf /tmp/scrapwale-release.tgz backend deploy
scp /tmp/scrapwale-release.tgz "$HOST":/tmp/
ssh "$HOST" 'sudo bash -s' <<'R'
set -euo pipefail
install -d /opt/scrapwale && cd /opt/scrapwale
tar -xzf /tmp/scrapwale-release.tgz && rm /tmp/scrapwale-release.tgz
chown -R root:scrapwale /opt/scrapwale && chmod -R g+rX,go-w /opt/scrapwale
cd backend && npm ci --omit=dev --ignore-scripts && chmod -R g+rX,go-w /opt/scrapwale/backend/node_modules
systemctl is-enabled scrapwale-api >/dev/null 2>&1 && systemctl restart scrapwale-api || true
R
