# Scrapwale VPS deployment runbook (Ubuntu 24.04/26.10)

Domain: `scrapwale.tech` (override with `DOMAIN=...`). Scripts live in `deploy/server/` and run as root on the server.

## Before you start
1. DNS A records (and AAAA if IPv6) for `@`, `www`, `admin`, `api` -> VPS IP. Caddy cannot get TLS until these resolve.
2. SSH key login works for a sudo user. Keep a second SSH session open while changing the firewall.
3. Build the front ends locally: `cd landing && npm run build`, `cd admin-crm && VITE_API_URL=https://api.<domain> npm run build`.

## Order
| Step | Command (on server unless noted) | What it does |
|---|---|---|
| 1 | local: `scp -r deploy user@host:/tmp/`, then `sudo bash /tmp/deploy/server/00-host.sh` | Updates, ufw (22/80/443), fail2ban, auto security updates, `scrapwale` service user |
| 2 | local: `deploy/server/deploy.sh user@host` | Uploads backend/ and deploy/ to /opt/scrapwale, installs production deps |
| 3 | `bash 10-postgres.sh` | PostgreSQL (distro version), localhost only, scram, 3 roles, generated passwords in `/etc/scrapwale/db.secrets` |
| 4 | `bash 20-app.sh` | Node 22, `/etc/scrapwale/api.env` (generated SESSION_SECRET, API DB password), systemd unit |
| 5 | `bash 30-migrate.sh` | Migrations as owner role; API role gets DML, audit_log INSERT/SELECT only |
| 6 | `bash 35-bootstrap-admin.sh` | First Super Admin; prompts for the password; TOTP set up at first sign-in |
| 7 | `systemctl enable --now scrapwale-api` | Start API on 127.0.0.1:8787 |
| 8 | copy `landing/dist/*` to `/var/www/landing`, `admin-crm/dist/*` to `/var/www/admin-crm`; `bash 40-caddy.sh` | Static sites and TLS reverse proxy |
| 9 | `bash 50-backup.sh` | Nightly dump, 14 daily + 8 weekly; set up off-site copy |

From step 3 on, run `cd /opt/scrapwale/deploy/server` and `sudo bash <script>` on the server.

## Secrets
Generated on the server, never in git or logs: `/etc/scrapwale/db.secrets` (root, 600) and `/etc/scrapwale/api.env` (root:scrapwale, 640). Dev admin (admin@scrapwale.test / admin123, code 123456) is never created: no seed runs, and `DEV_FIXED_TOTP` is ignored in production.

## Checks
- `curl -s https://api.<domain>/` and sign in at `https://admin.<domain>`
- `systemctl status scrapwale-api caddy postgresql`, `journalctl -u scrapwale-api -f`
- `ss -tlnp` shows Postgres only on 127.0.0.1 and the API only on 127.0.0.1:8787
- `ufw status` shows only 22, 80, 443

## SSH hardening (manual, after key login is confirmed)
`PasswordAuthentication no`, `PermitRootLogin no` in `/etc/ssh/sshd_config.d/99-hardening.conf`, then `systemctl reload ssh`.

## Updates and rollback
Release: `deploy.sh`, then `30-migrate.sh` if there are new migrations. Take `scrapwale-backup` before migrating. Migrations are forward-only; to roll back restore the dump.
