# CI/CD: push to `master` deploys to the VPS

Workflow: `.github/workflows/deploy.yml`. On every push to `master`:
1. **test** job: Postgres 16 service, backend typecheck + tests, admin-crm build, landing build.
2. **deploy** job (only if test passed, environment `production`, one at a time): deploys only the parts whose folder changed
   (`backend/`, `admin-crm/`, `landing/`). "Run workflow" by hand deploys all three.
   Until the secrets below exist the job **skips with a notice** (no red failure).

Server layout after setup (old content is kept as release `initial`):
- API: `/opt/scrapwale/backend` -> `/opt/scrapwale/releases/<sha>/backend` (systemd unit unchanged). Last 5 releases kept.
- Sites: `/var/www/admin-crm` and `/var/www/landing` -> `/var/www/releases/<site>/<sha>` (Caddy roots unchanged). Last 5 kept.
- Backend release steps: upload, `npm ci --omit=dev`, DB backup + migrations (forward-only; if they fail nothing switches), swap symlink, restart, health check `127.0.0.1:8787/health`; on failure it switches back automatically and restarts.
- `deploy/` (Caddyfile, systemd unit, setup scripts) is **not** auto-applied; change those by hand as before.

## One-time steps (Amit)

1. **Make the deploy key** (on your PC, in any folder, do not commit it):
   ```
   ssh-keygen -t ed25519 -N "" -C scrapwale-ci -f deploy_key
   ```
2. **Set up the server.** Copy `deploy/server/80-cicd-setup.sh` and `deploy/server/common.sh` to the VPS (same folder), then as root:
   ```
   bash 80-cicd-setup.sh "$(cat deploy_key.pub)"
   ```
   (paste the contents of `deploy_key.pub` in the quotes if copying between machines). It creates user `deploy`
   (key-only, no password), moves the three live paths into the release layout (API restarts for a few seconds), installs `/usr/local/sbin/scrapwale-migrate`
   and a sudoers file that only allows: restart/status `scrapwale-api`, reload `caddy`, and that migrate script.
   Verify: `ssh -i deploy_key deploy@<VPS-IP> "sudo systemctl status scrapwale-api | head -3"`.
3. **Get the pinned host key**: `ssh-keyscan -t ed25519 <VPS-IP>`; copy the whole output line.
4. **GitHub > repo > Settings > Secrets and variables > Actions > New repository secret** (or Environment secrets of `production`):

   | Name | Value |
   |---|---|
   | `VPS_HOST` | VPS IP or hostname |
   | `VPS_USER` | `deploy` |
   | `VPS_SSH_KEY` | full contents of the private file `deploy_key` |
   | `VPS_KNOWN_HOSTS` | the line from step 3 |

5. Delete `deploy_key` from your PC once pasted (keep it in a password manager). GitHub > Actions > "CI/CD" > Run workflow to do the first deploy.
   Optional: Settings > Environments > production > add yourself as required reviewer for manual approval.

## Rollback

- Fast, on the VPS as `deploy`: `./release.sh rollback backend` (or `admin-crm` / `landing`). Switches to the previous release.
- Or revert the commit on `master`; the pipeline deploys the reverted code.
- Migrations are forward-only: a code rollback keeps the new schema, so write migrations additive. To undo schema, restore the dump taken just before the migration (`scrapwale-backup`, see RUNBOOK).

## Notes
- Secrets never live in the repo: DB passwords are read from `/etc/scrapwale/` by the root-owned migrate script only.
- The old `deploy/server/deploy.sh` is superseded; do not run it after this (it would untar over the symlink).
- Key rotation: re-run step 1-2 (replaces the authorized key) and update `VPS_SSH_KEY`.
