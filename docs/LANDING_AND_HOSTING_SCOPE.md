# Landing site, Play Store pages and VPS hosting: scope (v1.1, 2026-11-12)

Domains: **thescrapwale.com** (landing site), **admin.thescrapwale.com** (Admin CRM), **api.thescrapwale.com** (backend API and WebSocket, used by both apps, the CRM and the landing forms). Host: Ubuntu 24.04 LTS VPS. Database: **plain PostgreSQL only**. Realtime: **LISTEN / NOTIFY**. No Supabase, no Redis, no message broker.

v1.1 replaces v1 of this file (which assumed self-hosted Supabase). Where this file disagrees with `ARCHITECTURE.md` or `BACKEND_SPEC.md`, this file wins; §8 lists what to rewrite there.

---

## 0. Decisions made here

| # | Decision | Why |
|---|---|---|
| D1 | **PostgreSQL 16 (Ubuntu 24.04 default) + PostGIS + pg_cron**, installed with apt, listening on localhost only. | Your decision. Keeps the schema, row locks, SQL state-change functions and geo matching. |
| D2 | **We write our own API service** (TypeScript, Node 22, Fastify) in one repo, run by systemd. | Supabase used to provide auth, REST, storage and functions. Without it, this service does those jobs. TypeScript matches the CRM. |
| D3 | **Realtime = LISTEN / NOTIFY inside the API service**, fanned out to apps over WebSocket. | Your decision. Apps cannot connect to Postgres directly; the API holds the listeners. Details in §4.4. |
| D4 | **Background jobs = a `jobs` table** claimed with `FOR UPDATE SKIP LOCKED`, woken by NOTIFY. Timers by `pg_cron`. | A queue with no Redis. |
| D5 | **Caddy** is the only public service (80/443): static landing, static CRM, reverse proxy to the API. | Automatic HTTPS, small config. |
| D6 | **Landing site is Astro**, static, using `assets/design-tokens.css`. | Fast on weak networks, Hindi/English routes built in. |
| D7 | **Email is not hosted on the VPS.** Use Google Workspace or Zoho for `support@`, `privacy@`, `grievance@`. | VPS mail lands in spam; Play and Razorpay need a working address. |
| D8 | **Two servers:** production and a small staging VPS. | Migrations are never tried first on real data. |
| D9 | **Vendor fee payment is taken on the web, not inside the Vendor App** (§2.5). | Play payments policy. Needs your confirmation. |

---

## 1. Landing site: scope (thescrapwale.com)

**Job:** make a first-time visitor trust Scrapwale, get the Customer App from Play Store, and let vendors apply. It is not a web ordering app in v1.

### 1.1 Pages

| Path | Page | Job | Needed by |
|---|---|---|---|
| `/` | Home | Hindi hero card, how it works in 3 steps, live rate preview, trust points, store badge, vendor strip | Everyone |
| `/how-it-works` | How it works | Book, vendor arrives, weigh and verify, get paid cash or UPI. Household vs Industry | Trust |
| `/rates` | Scrap rates | Read-only list by city and segment, "updated at" time, link to app | SEO, trust |
| `/sell-scrap-in/delhi`, `gurugram`, `noida`, `ghaziabad`, `faridabad` | City pages | One template, five cities, local search | SEO |
| `/vendors` | For vendors | Benefits, fee plans, how approval works, Vendor App link | Vendor supply |
| `/vendors/apply` | Vendor interest form | Name, phone, city, scrap types. Creates a lead for ops | Vendor supply |
| `/about` | About | Who runs Scrapwale, legal entity, address | Trust, Razorpay |
| `/faq` | FAQ | Bilingual. Safety, pricing, weighing, payment, cancellations | Trust |
| `/contact` | Contact and support | Email, phone, WhatsApp link, support form, grievance officer | Play Console, Razorpay |
| `/privacy` | Privacy policy (covers both apps) | See §2.2 | **Play Console** |
| `/terms` | Terms of use (customers) | | Play, Razorpay |
| `/vendors/terms` | Vendor terms | Fees, conduct, suspension | Vendor App |
| `/refund-policy` | Refund and cancellation policy | Vendor fee refunds, order cancellation | Razorpay |
| `/delete-account` | Delete account: Customer App | See §2.3 | **Play Console** |
| `/vendors/delete-account` | Delete account: Vendor App | Same template | **Play Console** |
| `/.well-known/assetlinks.json` | App Links file | Both package names and SHA-256 keys | Apps |
| `/sitemap.xml`, `/robots.txt`, `/404` | Housekeeping | | SEO |

Every page exists in English and Hindi (`/hi/...`) with a language toggle and `hreflang`.

### 1.2 Behaviour
- Mobile first, tokens from the design system, Poppins, 48 px touch targets, WCAG AA. The hero is the locked green Hindi card; the tagline stays provisional.
- Speed target: Lighthouse 90+ on mobile, under 100 KB JavaScript per page, AVIF/WebP images.
- Cookie consent banner; analytics only after consent.
- Forms (contact, vendor interest, deletion request) use Cloudflare Turnstile and post to `POST /v1/public/forms` (§4.3).
- `/rates` calls `GET /v1/public/rates` (cached 5 minutes at Caddy) and falls back to a snapshot built at deploy time.

### 1.3 Not in v1
Customer login on web, web ordering, blog, payments on the landing site, live chat widget, coupons, iOS badge.

---

## 2. Everything Play Console needs

### 2.1 Pages and URLs

| Play Console field | What to give | Where |
|---|---|---|
| Privacy policy (per app) | Public HTML page, not a PDF, no login, names the app and developer | `thescrapwale.com/privacy` |
| Account deletion URL (per app) | Page that names the app, shows the steps, lets someone request deletion without the app | `/delete-account`, `/vendors/delete-account` |
| Developer website | Landing home | `thescrapwale.com` |
| Developer contact email | Mailbox you read | `support@thescrapwale.com` |
| Support / grievance contact | Named person, email, response time | `/contact` |
| Terms | Linked in listing and in-app | `/terms`, `/vendors/terms` |

### 2.2 Privacy policy must cover (so the Data safety form matches)
- Who we are: legal entity, address, contact, **grievance officer** (India IT Rules and DPDP Act).
- Data collected, per app:
  - Customer App: phone, name, addresses and map location, order history, ratings, device token, crash and analytics data, Industry KYC documents if used.
  - Vendor App: phone, name, shop details, KYC documents and photos, live location during a pickup, payout details if collected, fee payments, device token.
- Why each item is collected, who gets it (vendor sees customer contact only after accepting; Razorpay; Google Maps; Firebase; WhatsApp), how long it is kept, how to delete it.
- Not directed at under-18s. Security measures, breach process, change process, effective date.

### 2.3 Account deletion (required when an app creates accounts)
1. In the app: Account → Delete account (S34 in the Customer map; add the same to the Vendor App).
2. On the web: the page lists steps, what is deleted, what is kept and for how long (invoices, disputed orders), and has a request form.
3. The web form sends a WhatsApp OTP to the phone first; otherwise anyone could delete another person's account.
4. Request is stored, shown in CRM, done within a stated period (propose 30 days), user told when finished.

### 2.4 Items you complete inside Play Console

| Item | Note for Scrapwale |
|---|---|
| Developer account | Personal or organisation changes the rules (below). Identity verification either way. |
| Store listing (per app) | Name, short description (80 chars), full (4,000), 512 px icon, 1024×500 feature graphic, 2 to 8 phone screenshots, category (Customer: Lifestyle; Vendor: Business; confirm), English and Hindi. |
| App access | Reviewers cannot receive a WhatsApp OTP. Add a **review account with a fixed OTP** in the API (switchable, off in production for everyone else) and enter it here, for both apps. |
| Data safety form | Must match the privacy policy and the real SDKs (Firebase, Maps, Razorpay). |
| Content rating (IARC) | Answer honestly; expect low. |
| Target audience / Ads | 18+, not for children. No ads. |
| Permissions declarations | Customer: foreground location only, reason shown first (S09). Vendor: location while a pickup is active. Background tracking triggers a prominent disclosure and demo video, so keep it a foreground service tied to an active trip. Photos: system photo picker, no broad storage access. |
| Financial features | Declare no loans or banking. Vendor fee payments: see §2.5. |
| Release path | Internal testing first. **A new personal developer account needs a closed test with at least 12 testers for 14 days before production.** An organisation account avoids this. Check the rule on the day you register. |
| Technical | Target API level and 64-bit / 16 KB page-size rules as required on submission day. Play App Signing. Upload an AAB. |

### 2.5 Risk to settle before the Vendor App is submitted
Play requires Google Play Billing for digital services bought inside an app. A vendor fee plan unlocks leads inside the Vendor App, which may count.
- **A (recommended):** vendors pay on the web (`thescrapwale.com/vendors/pay`, Razorpay); the app only shows plan status. Check the current external-payment wording and any India programme on the day.
- **B:** Play Billing for the plan, and pay Google's fee.
- **C:** Razorpay inside the app, accepting review risk.

---

## 3. Domains, DNS and mail

| Record | Points to | Notes |
|---|---|---|
| `thescrapwale.com` A/AAAA | VPS IP | Landing. `www` redirects to apex. |
| `admin.thescrapwale.com` | VPS IP | CRM, `noindex`. |
| `api.thescrapwale.com` | VPS IP | API and WebSocket. |
| `staging.`, `admin-staging.`, `api-staging.` | Staging VPS | Same layout. |
| MX, SPF, DKIM, DMARC | Mail provider | So `support@` mail reaches inboxes. |
| CAA | Let's Encrypt | Limits who can issue certificates. |

If Cloudflare proxies the domain, leave the WhatsApp and Razorpay webhook paths un-challenged and allow WebSocket.

---

## 4. Database and API flow

### 4.1 Server layout

```mermaid
flowchart TB
  Internet((Internet)) -->|80, 443| CADDY[Caddy<br/>TLS, routing, rate limit, cache]
  subgraph VPS[Ubuntu 24.04 VPS]
    CADDY -->|thescrapwale.com| LAND[/var/www/landing/]
    CADDY -->|admin.thescrapwale.com| CRMF[/var/www/admin/]
    CADDY -->|api.thescrapwale.com<br/>REST + wss| API[API service x2<br/>Fastify, systemd]
    API -->|queries, RPC| PG[(PostgreSQL 16<br/>PostGIS, pg_cron<br/>127.0.0.1)]
    PG -. NOTIFY .-> API
    WORKER[Worker service<br/>jobs, matching, push] -->|SKIP LOCKED| PG
    PG -. NOTIFY jobs .-> WORKER
    API --- FILES[/var/lib/scrapwale/uploads<br/>private files/]
  end
  PG -->|WAL + nightly dump| OFFSITE[(Off-site encrypted backups)]
  WORKER --> FCM[Firebase FCM]
  WORKER --> WA[WhatsApp Cloud API]
  API --> RZP[Razorpay]
  WA -->|webhook| CADDY
  RZP -->|webhook| CADDY
```

Only Caddy listens publicly. PostgreSQL accepts connections on `127.0.0.1` only, with `scram-sha-256`. No Docker is required.

### 4.2 What the API service does (what Supabase did before)

| Job | How |
|---|---|
| **Auth** | WhatsApp OTP (own `otp_challenges` table: hashed code, expiry, attempts, rate limits), Google ID-token check, short-lived JWT (15 min) plus rotating refresh tokens stored hashed. Staff: email + password (argon2) + TOTP. Roles read from the database each request. |
| **REST API** | `/v1/...` JSON with an OpenAPI file. Dart client generated for the apps, TypeScript client for the CRM. Input validated with Zod. |
| **Authorization** | In the API, per route. **Defence in depth:** each request runs in a transaction that sets `app.user_id` and `app.role`, and RLS stays on for sensitive tables (vendor buy prices, KYC) so a coding mistake cannot leak them. |
| **State changes** | Same SQL functions as before (accept offer, transitions, totals) with row locks, called by the API. |
| **Files** | Upload through the API (size and type limits), stored on private disk, served by short-lived signed URL, KYC views written to `audit_log`. Off-site sync nightly. |
| **Webhooks** | WhatsApp and Razorpay, signature verified, deduplicated by event id. |
| **Migrations** | Plain SQL files applied by `dbmate`, in Git, reviewed. |

Database roles: `scrapwale_owner` (migrations only), `scrapwale_api` (limited, subject to RLS), `scrapwale_readonly` (reports).

### 4.3 Calls

| Caller | Calls | Auth |
|---|---|---|
| Customer App, Vendor App | `https://api…/v1/*`, `wss://api…/v1/ws` | Bearer JWT |
| Admin CRM | Same, staff login, TOTP recommended | Staff JWT |
| Landing site | `GET /v1/public/rates`, `POST /v1/public/forms` | None + Turnstile token |
| WhatsApp, Razorpay | `/v1/webhooks/whatsapp`, `/v1/webhooks/razorpay` | Signature |
| `pg_cron` | Offer expiry, scheduled orders, reminders, retention | Inside the database |

Form flow: browser → Turnstile → `POST /v1/public/forms` → verify token, rate limit by IP and phone → insert `web_leads` or `deletion_requests` → email to ops → shown in CRM. Deletion requests also send the WhatsApp OTP (§2.3).

### 4.4 Realtime with LISTEN / NOTIFY

**Facts that shape the design**
- Only a process with a database connection can LISTEN. Phones cannot, so **the API service listens and pushes to apps over WebSocket**.
- NOTIFY is delivered **on commit**, to whoever is listening **at that moment**. It is **not stored**. A listener that is disconnected misses it.
- Payload limit is 8,000 bytes. Send ids, not data.
- A listener needs one **dedicated session connection**. Transaction-mode poolers (PgBouncer) cannot carry LISTEN; keep listeners outside any pooler.
- A phone in a pocket has no open socket, so **FCM push still does the "app is closed" job**. LISTEN/NOTIFY replaces the Supabase Realtime part only.

**Flow**
```mermaid
sequenceDiagram
  participant V as Vendor App
  participant API as API service
  participant DB as PostgreSQL
  participant W as Worker
  participant C as Customer App
  V->>API: POST /v1/orders/{id}/transition (arrived)
  API->>DB: BEGIN; SQL function; INSERT order_events; pg_notify('order_events', {event_id, order_id}); COMMIT
  DB-->>API: NOTIFY (after commit)
  API->>DB: who may see order_id? (customer, vendor, staff)
  API-->>C: WebSocket event {event_id, order_id, type}
  DB-->>W: NOTIFY 'jobs' (push job inserted in same transaction)
  W->>W: claim job (SKIP LOCKED), send FCM data message
  Note over C: Reconnects with last_event_id, API replays missed rows from order_events
```

**Rules**
1. Every status change writes a row to `order_events` (bigserial id, order_id, type, small payload) **and** calls `pg_notify` in the same transaction. The table is the truth; NOTIFY is only the doorbell.
2. WebSocket clients connect with `last_event_id`. On reconnect the API replays everything newer from `order_events`. This fixes the "listener was offline" problem.
3. Channels: `order_events`, `offers` (new vendor offer), `jobs` (wake the worker), `catalog_changes` (rates cache refresh).
4. Several API instances each LISTEN and each fan out to their own sockets. No shared state needed.
5. A heartbeat every 25 s; a client that goes quiet is dropped.
6. **Live vendor location** is not one NOTIFY per GPS point. The Vendor App sends a point every 5 to 10 s over the socket; the API relays it to the customer's socket directly and writes the latest point to `vendor_locations` every 20 to 30 s.
7. At our load (well under 100 events a second) NOTIFY has no scaling issue. If it ever does, swap the doorbell for a broker behind the same `order_events` table without touching the apps.

### 4.5 Order flow
Same business flow as `ARCHITECTURE.md` §7.2. Differences: `create-order`, `match-order`, `respond-offer` and `submit-verification` are API endpoints calling SQL functions; offer expiry and re-matching are `jobs` rows run by the worker; the Realtime step is §4.4.

### 4.6 OTP flow
App → `POST /v1/auth/otp/request` → API stores a hashed code, enqueues a WhatsApp job → worker sends via Cloud API (SMS fallback) → `POST /v1/auth/otp/verify` → tokens. Delivery status returns on the WhatsApp webhook.

---

## 5. VPS plan (Ubuntu 24.04 LTS)

### 5.1 Size
Start with **2 vCPU, 4 GB RAM, 80 GB NVMe**; move to 4 vCPU / 8 GB if CPU or memory stays above about 60%. Region: Mumbai or nearest. Staging: 1 to 2 vCPU, 2 to 4 GB. The 90-day goal (1,000 pickups) is a small load.

### 5.2 Hardening checklist (scripted, run once)
- Non-root sudo user, SSH keys only, root and password login off.
- UFW: allow 22, 80, 443 only. PostgreSQL stays on `127.0.0.1`.
- `fail2ban`, `unattended-upgrades` (security only), time sync, swap file.
- Node and PostgreSQL from trusted repos, pinned versions, services run as unprivileged users under systemd with `ProtectSystem`, `NoNewPrivileges`.
- Secrets in root-only environment files outside Git. Rotate the placeholder webhook token before launch.
- Caddy security headers: HSTS, CSP, `X-Content-Type-Options`, frame denial.

### 5.3 Backups (your job now)
- **pgBackRest** (or WAL-G): continuous WAL archiving plus nightly full/incremental to **off-site, encrypted** object storage at a different provider.
- Uploads folder synced off-site nightly.
- Retention 14 daily and 8 weekly; point-in-time recovery for the last 7 days.
- **Restore drill on staging before launch, then each quarter.**

### 5.4 Monitoring
Uptime checks on `/`, `admin`, and `api…/v1/health`; disk, memory, connection count and replication/WAL archive lag alerts; systemd and Caddy logs; Crashlytics for apps; the CRM "system health" page (stuck orders, failed jobs, failed pushes, failed payments, dead-letter jobs).

### 5.5 Deploy
GitHub Actions: test → build landing, CRM and API → copy to the server → atomic symlink swap → `systemctl reload` (API runs two instances, restarted one at a time for no downtime). Migrations with `dbmate` after review, before the new API starts, written to be backward compatible. Android builds go to the Play internal track.

### 5.6 What this costs versus hosted Supabase
You write and maintain auth, storage, the realtime gateway and the API; you own backups, upgrades and recovery; one VPS is one point of failure. What you gain: full control, no vendor limits, fixed cost. Mitigations: tested backups, a scripted rebuild (target under 2 hours), a second node later.

---

## 6. Build order
1. DNS, mail and mailboxes.
2. Staging VPS: hardening script, PostgreSQL + PostGIS + pg_cron, Caddy.
3. Migrations from `BACKEND_SPEC.md` (replace `auth.users` references with our `users` table), `order_events`, `jobs`, `otp_challenges`, `web_leads`, `deletion_requests`.
4. API skeleton: health, auth (OTP, refresh), OpenAPI, generated clients.
5. Orders, offers, WebSocket + LISTEN/NOTIFY with replay; worker with FCM and WhatsApp.
6. Landing legal pages first (Play and Razorpay need them), then rates, vendor pages, city pages.
7. Swap the mock repositories in the Vendor App for HTTP repositories (the interfaces already exist, so screens do not change); same for the Customer App.
8. CRM at `admin.`.
9. Production VPS from the same scripts; backups and restore drill; Play internal track.

## 7. Open items for you
1. VPS provider and region; second server for staging.
2. Developer account type (personal or organisation); legal entity, address, GST, grievance officer.
3. Vendor fee payment route (§2.5 A, B or C).
4. Mail provider; phone number to publish.
5. Play category per app; final tagline; app icon and feature graphic.
6. Five city pages in v1 or v1.1.
7. Confirm the API stack: TypeScript + Fastify (recommended), or another language.

## 8. Existing documents this changes (not yet rewritten)
- `ARCHITECTURE.md`: §1 context diagram, §3 data access (Supabase client), §4 CRM client, §6.4 RLS model, §7 backend logic, §8 Edge Function fan-out, §9 Vault, §10 environments.
- `BACKEND_SPEC.md`: §3 (14 Edge Functions become API endpoints or jobs), auth tables, storage buckets, setup steps.
- `PLAN.md` and the Customer prompts file: Supabase steps.
- Vendor App (`apps/vendor`): no screen changes; add HTTP and WebSocket implementations behind the repository interfaces.
