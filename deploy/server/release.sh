#!/usr/bin/env bash
# Runs ON THE VPS as the `deploy` user; called by .github/workflows/deploy.yml (and usable by hand).
#   release.sh backend <sha>            code already rsynced to /opt/scrapwale/releases/<sha>/backend
#   release.sh static  <name> <sha>     files already rsynced to /var/www/releases/<name>/<sha>/  (name: admin-crm | landing)
#   release.sh rollback backend|<name>  point back at the previous release
# Layout (created by deploy/server/80-cicd-setup.sh):
#   /opt/scrapwale/backend -> releases/<sha>/backend     (symlink; the systemd unit and 30-migrate.sh keep using this path)
#   /var/www/<name>        -> /var/www/releases/<name>/<sha>   (Caddy roots)
set -euo pipefail
umask 027
APP=/opt/scrapwale; WWW=/var/www; KEEP=5
API_LINK=$APP/backend
sha_ok() { [[ "$1" =~ ^[0-9a-f]{7,40}$ ]] || { echo "bad sha: $1"; exit 2; }; }
name_ok() { [[ "$1" == admin-crm || "$1" == landing ]] || { echo "bad site: $1"; exit 2; }; }

exec 9>/tmp/scrapwale-release.lock; flock -w 300 9 || { echo "another release is running"; exit 1; }

swap_link() { # swap_link <target> <link>  - atomic
  ln -sfn "$1" "$2.new" && mv -T "$2.new" "$2"
}
prune() { # prune <dir> <keep-these...> : keep newest $KEEP plus the listed paths
  local dir=$1; shift
  ls -1dt "$dir"/*/ 2>/dev/null | sed 's:/$::' | tail -n +$((KEEP + 1)) | while read -r d; do
    for k in "$@"; do [ "$(readlink -f "$d")" = "$(readlink -f "$k")" ] && continue 2; done
    # An old release owned by root cannot be removed by the deploy user. That must not fail a release that is already healthy.
    rm -rf "$d" || echo "warning: could not remove old release $d (ignored)"
  done
}
health() {
  for _ in $(seq 1 20); do
    curl -fsS --max-time 3 http://127.0.0.1:8787/health >/dev/null 2>&1 && return 0
    sleep 2
  done
  return 1
}

backend_release() {
  local sha=$1; sha_ok "$sha"
  local rel=$APP/releases/$sha
  [ -d "$rel/backend" ] || { echo "missing $rel/backend"; exit 1; }
  local prev; prev=$(readlink -f "$API_LINK")
  echo "previous: $prev"
  (cd "$rel/backend" && npm ci --omit=dev --ignore-scripts --no-audit --no-fund)
  chgrp -R scrapwale "$rel"   # the service user (scrapwale) must read the release; deploy is a member of that group
  chmod -R g+rX,o-rwx "$rel"
  echo "--- migrations (forward-only; abort here leaves the old release running)"
  sudo /usr/local/sbin/scrapwale-migrate "$sha"
  echo "--- switch + restart"
  swap_link "releases/$sha/backend" "$API_LINK"
  sudo /bin/systemctl restart scrapwale-api
  if health; then
    echo "healthy: $sha"
    prune "$APP/releases" "$rel" "$(dirname "$prev")"
  else
    echo "!!! health check failed, rolling back to $prev"
    swap_link "${prev#$APP/}" "$API_LINK"
    sudo /bin/systemctl restart scrapwale-api
    health && echo "rolled back, previous release is healthy" || echo "!!! previous release is NOT healthy either: check journalctl -u scrapwale-api"
    exit 1
  fi
}

static_release() {
  local name=$1 sha=$2; name_ok "$name"; sha_ok "$sha"
  local rel=$WWW/releases/$name/$sha
  [ -f "$rel/index.html" ] || { echo "missing $rel/index.html"; exit 1; }
  chmod -R a+rX "$rel"
  local prev; prev=$(readlink -f "$WWW/$name")
  swap_link "releases/$name/$sha" "$WWW/$name"
  echo "$name -> $sha (previous: $prev)"
  prune "$WWW/releases/$name" "$rel" "$prev"
}

rollback() {
  local what=$1
  if [ "$what" = backend ]; then
    local cur prev; cur=$(readlink -f "$API_LINK")
    prev=$(ls -1dt "$APP"/releases/*/backend | while read -r d; do [ "$(readlink -f "$d")" != "$cur" ] && { echo "$d"; break; }; done)
    [ -n "$prev" ] || { echo "no previous release"; exit 1; }
    swap_link "${prev#$APP/}" "$API_LINK"; sudo /bin/systemctl restart scrapwale-api
    health && echo "rolled back to $prev" || { echo "unhealthy after rollback"; exit 1; }
  else
    name_ok "$what"
    local cur prev; cur=$(readlink -f "$WWW/$what")
    prev=$(ls -1dt "$WWW/releases/$what"/*/ | sed 's:/$::' | while read -r d; do [ "$(readlink -f "$d")" != "$cur" ] && { echo "$d"; break; }; done)
    [ -n "$prev" ] || { echo "no previous release"; exit 1; }
    swap_link "${prev#$WWW/}" "$WWW/$what"; echo "$what rolled back to $prev"
  fi
}

case "${1:-}" in
  backend)  backend_release "${2:?sha}" ;;
  static)   static_release "${2:?name}" "${3:?sha}" ;;
  rollback) rollback "${2:?backend|admin-crm|landing}" ;;
  *) echo "usage: release.sh backend <sha> | static <name> <sha> | rollback <backend|admin-crm|landing>"; exit 2 ;;
esac
