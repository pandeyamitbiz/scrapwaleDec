# Scrapwale System Architecture (v2, 2026-11-12)

Replaces v1 (Supabase). Covers the PostgreSQL database, API service and worker, realtime, the React CRM and landing site, both Flutter apps, and Firebase. Read with `BACKEND_SPEC.md` (tables, endpoints, jobs, setup), `LANDING_AND_HOSTING_SCOPE.md` (domains, pages, VPS), `design-system.md` and `brand-guidelines.md`.

## 0. Decisions closed

| Question | Decision |
|---|---|
| Database | **Plain PostgreSQL 16 + PostGIS + pg_cron** on an Ubuntu 24.04 LTS VPS. No Supabase |
| Realtime | **LISTEN / NOTIFY** inside our API service, fanned out over WebSocket, with a replay log (`order_events`). No Redis or broker |
| Backend | Own **API service** and **worker** in TypeScript (Node 22, Fastify), run by systemd |
| Money | **The vendor pays the customer for scrap (cash or UPI). Scrapwale earns only vendor fees** (subscription or one-time, admin-defined). No customer fees, no commission |
| Registration fee | Admin-configurable: subscription (monthly / annual) or one-time, each Free, Compulsory or Optional. Launch default: subscription only |
| Trial and grace | Admin settings (`platform_settings`) |
| Customer coupons | Deferred. Tables exist, no UI |
| Payment gateway | Razorpay. Payment route (web vs in-app) pending the Play Billing decision |
| Vendor serves Household and Industry | Yes, per-vendor toggles |
| iOS | Android only for both apps in v1. Flutter keeps iOS possible later |
| Domains | `thescrapwale.com` (landing), `admin.thescrapwale.com` (CRM), `api.thescrapwale.com` (API + WebSocket) |
| Mail | Hosted by a mail provider, not the VPS |

---

## 1. System context

```mermaid
flowchart LR
  subgraph Clients
    CA[Customer App<br/>Flutter]
    VA[Vendor App<br/>Flutter]
    CRM[Admin CRM<br/>React]
    LP[Landing site<br/>Astro static]
  end
  subgraph VPS[Ubuntu 24.04 VPS]
    CADDY[Caddy<br/>TLS, routing]
    API[API service<br/>Fastify x2<br/>REST + WebSocket]
    WRK[Worker<br/>jobs]
    PG[(PostgreSQL 16<br/>PostGIS, pg_cron<br/>RLS, SQL functions)]
    FILES[(Private uploads)]
  end
  subgraph External
    WA[WhatsApp Cloud API]
    SMS[SMS fallback]
    FCM[Firebase FCM]
    CRASH[Crashlytics + Analytics]
    MAPS[Google Maps / Places / Directions]
    RZP[Razorpay]
    BK[(Off-site backups)]
  end
  CA & VA & CRM --> CADDY
  LP --> CADDY
  CADDY --> API
  API <--> PG
  PG -. NOTIFY .-> API
  PG -. NOTIFY jobs .-> WRK
  WRK <--> PG
  API --- FILES
  WRK --> WA & SMS & FCM
  API --> RZP
  RZP -- webhook --> CADDY
  WA -- webhook --> CADDY
  FCM --> CA & VA
  CA & VA --> CRASH
  CA & VA & CRM --> MAPS
  PG --> BK
```

**Principles**
1. **Postgres is the source of truth and the last security boundary.** The API authorises each request; RLS protects sensitive tables again underneath.
2. **Transactions live in the database; external calls live in the worker.** An order state change is a SQL function (atomic, row-locked) that also writes `order_events` and notifies. Sending a push or calling WhatsApp is a job.
3. **NOTIFY is the doorbell, `order_events` is the log.** Realtime never depends on a message being delivered once.
4. **Roles are data** (`roles`, `user_roles`, `role_permissions`), not code.
5. **One design language** from tokens across all four surfaces.
6. **Thin clients.** Pricing, matching, eligibility and fees are computed on the server.
7. **Built for weak networks:** retries, caching, compressed uploads, idempotent writes, replay on reconnect.

---

## 2. Repository layout

```
thescrapewale/
  docs/                      specs, ADRs, this file
  assets/                    design tokens, logo, icons
  api/                       API service + worker (TypeScript)
    src/modules/             auth, profile, catalog, orders, vendor, billing, files, admin, realtime, webhooks
    src/jobs/                one handler per job type
    db/migrations/           versioned SQL (dbmate), reviewed before apply
    db/seed/                 categories, prices, roles, test users
    db/tests/                RLS and SQL function tests
    openapi.yaml             source for generated clients
  ops/                       server scripts: hardening, Caddyfile, systemd units, pgBackRest, deploy
  admin-crm/                 React app
  landing/                   Astro static site
  packages/
    scrapwale_core/          shared Flutter package
    scrapwale_api_client/    generated Dart client
  apps/
    customer/                Flutter
    vendor/                  Flutter
  .github/workflows/         CI
```

`scrapwale_core` holds: theme from tokens, shared widgets (buttons, chips, cards, states, OTP input, rating UI, address/map picker), API client setup, WebSocket client with replay, auth repository, localisation, status enums and labels, error types, Firebase messaging helper. Both apps depend on it.

---

## 3. Mobile apps (Flutter)

### 3.1 Layers (feature-first, clean-lite)
```
presentation   widgets, screens, Riverpod notifiers/providers
domain         entities, use cases (only where logic exists), repository interfaces
data           repository implementations (HTTP, WebSocket, FCM, Maps), DTOs
core           (from scrapwale_core) theme, widgets, errors, utils
```
- **State:** Riverpod. Async state uses `AsyncValue`; every screen shows loading (shimmer), empty and error.
- **Routing:** `go_router`, typed routes, guards from auth state.
- **Data access:** widgets never call the network. Widget → provider → repository → data source. Repositories are interfaces; the Vendor App already runs on mock implementations, so moving to the real API swaps implementations only.
- **Realtime:** one WebSocket per signed-in app session. It sends `last_event_id` on connect, receives replay then live events, reconnects with exponential backoff, and refetches the open screen's data on reconnect. FCM covers the closed-app case.
- **Offline:** read-through cache for categories, rates, addresses, last orders (Drift, Isar or Hive; ADR). Money-relevant writes go to the server with an idempotency key and show a clear "no connection" state; no silent queueing.
- **Uploads:** compress to under 400 KB, upload to the API (`POST /files`), show progress, retry.
- **Localisation:** `easy_localization`, English and Hindi; test long Hindi text.
- **Config:** `--dart-define` per flavor (`dev`, `staging`, `prod`) with the API base URL. Keys never in git.
- **Security:** tokens in secure storage; refresh-token rotation handled in one place; deep links validated.

### 3.2 Customer App features
`onboarding · auth · profile_setup (Household/Industry) · kyc (Industry) · home · request_pickup · order_tracking · orders · addresses · ratings · notifications · account (incl. delete)` — the S01 to S34 map. Server-driven: categories, rates, slot rules, cancellation window, rating labels.

### 3.3 Vendor App features
`onboarding · auth · shop_kyc · categories_and_prices · service_radius · plan (status, pay) · online_toggle · offers · trip (navigate, arrive, verify, pay customer, complete) · orders · ratings · notifications · account (incl. delete)`.

Location is sent only during an active trip, as a foreground-service notification. Points go over the WebSocket every 5 to 10 s; the server relays them to that order's customer and saves the last known point every 20 to 30 s.

### 3.4 Release
Android only: app bundle, Play App Signing, internal → closed → production tracks. Flavors `dev`, `staging`, `prod`. Force-update version and maintenance banner from Remote Config.

---

## 4. Admin CRM (React) at admin.thescrapwale.com

- **Stack:** Vite + React + TypeScript, TanStack Router/Query/Table/Form, Tailwind with tokens (`density-compact`), shadcn-style components, generated TypeScript API client.
- **Auth:** staff email + password + TOTP (recommended). The API refuses CRM access for anyone without a staff role.
- **RBAC:** permissions loaded from `role_permissions`; route and component guards read the same set; API and RLS enforce it again.
- **Generic CRUD scaffold:** list (server-side filters, sort, pagination), detail, create and edit on dedicated pages, delete via confirm dialog.
- **Modules:** Dashboard · Orders (list, detail with timeline, manual dispatch, disputes) · Vendors (onboarding, KYC, subscription status, suspension) · Customers (profiles, Industry KYC) · Scrap catalog · Price matrix (Default + city overrides × Household/Industry) · Vendor fee plans · Payments and invoices · Ratings and moderation · Notification templates (bilingual) · Cities and service areas · Roles and permissions · Settings · **Website leads** · **Deletion requests** · Audit log · **System health** (stuck orders, dead jobs, failed pushes, failed payments, listener status).
- **Performance:** server-side pagination everywhere, indexed filters, virtualised tables, debounced search.
- **Sensitive data:** vendor buy prices and KYC files readable by admin roles only; signed URLs with short expiry; every KYC view written to `audit_log`.
- **Deploy:** static build copied to the VPS; served by Caddy; `noindex`.

---

## 5. Landing site

Astro static site at `thescrapwale.com`, English and Hindi. Pages, behaviour, Play Store and Razorpay requirements are in `LANDING_AND_HOSTING_SCOPE.md` §1 and §2. Forms post to `POST /v1/public/forms`; rates come from `GET /v1/public/rates`.

---

## 6. Database design

### 6.1 Domains
| Domain | Main tables |
|---|---|
| Identity and access | `users`, `profiles`, `refresh_tokens`, `otp_challenges`, `roles`, `user_roles`, `role_permissions`, `consents`, `device_tokens`, `deletion_requests` |
| Customer | `customer_profiles` (Household / Industry), `customer_kyc`, `addresses` (PostGIS) |
| Vendor | `vendors`, `vendor_kyc`, `vendor_categories`, `vendor_prices` (admin-only read), `vendor_service_areas`, `vendor_segments` |
| Catalog and pricing | `scrap_categories`, `scrap_subtypes`, `scrap_prices`, `cities` |
| Orders | `orders`, `order_items`, `order_media`, `order_offers`, `order_events`, `order_disputes`, `order_verifications` |
| Billing | `vendor_fee_plans`, `vendor_subscriptions`, `payments`, `invoices`, `coupons` |
| Ratings | `rating_parameters`, `order_ratings` |
| Platform | `platform_settings`, `notification_templates`, `notification_preferences`, `notification_log`, `audit_log`, `files`, `jobs`, `web_leads` |
| Live | `vendor_locations` (last known only) |

### 6.2 Core relationships
```mermaid
erDiagram
  USERS ||--|| PROFILES : has
  PROFILES ||--o{ CUSTOMER_PROFILES : has
  PROFILES ||--o| VENDORS : owns
  CUSTOMER_PROFILES ||--o{ ADDRESSES : saves
  CUSTOMER_PROFILES ||--o{ ORDERS : places
  ADDRESSES ||--o{ ORDERS : pickup_at
  VENDORS ||--o{ ORDERS : fulfils
  ORDERS ||--|{ ORDER_ITEMS : contains
  ORDERS ||--o{ ORDER_OFFERS : offered_via
  ORDERS ||--o{ ORDER_EVENTS : logs
  ORDERS ||--o{ ORDER_MEDIA : has
  ORDERS ||--o{ ORDER_RATINGS : rated_by
  VENDORS ||--o{ VENDOR_SUBSCRIPTIONS : holds
  VENDOR_FEE_PLANS ||--o{ VENDOR_SUBSCRIPTIONS : defines
  VENDOR_SUBSCRIPTIONS ||--o{ PAYMENTS : paid_by
  SCRAP_CATEGORIES ||--o{ SCRAP_SUBTYPES : has
  SCRAP_SUBTYPES ||--o{ SCRAP_PRICES : priced
  VENDORS ||--o{ VENDOR_PRICES : sets
```

### 6.3 Rules and RLS
The schema rules, the RLS table and the performance indexes are in `BACKEND_SPEC.md` §2.3 to §2.5. The short version: status changes only through the transition SQL function; creation is idempotent; one accepted offer per order; prices never 0; money in integer paise; trial and grace copied onto the subscription row; the API sets `app.user_id` and `app.role` per transaction and RLS reads them.

---

## 7. Backend logic

### 7.1 Where code runs
| Kind | Where | Why |
|---|---|---|
| State changes, accept-offer, matching, pricing math, totals | SQL functions | Atomic, row locks, one place |
| Request handling, auth, validation, file handling, Razorpay checkout | API service | Secrets, network |
| External calls (WhatsApp, SMS, FCM), retries, timers | Worker via `jobs` | Retry and isolation |
| Schedules | `pg_cron` inserts jobs | Offer expiry, scheduled orders, reminders, retention |
| Reads | API with indexed queries and views | Simple and cacheable |

### 7.2 Order lifecycle
```mermaid
sequenceDiagram
  participant C as Customer App
  participant API as API service
  participant DB as PostgreSQL
  participant W as Worker
  participant V as Vendor App
  C->>API: POST /orders (idempotency key)
  API->>DB: SQL create_order (validate, price, insert Searching, event, job)
  DB-->>W: NOTIFY jobs
  W->>DB: claim match job; SQL match_order -> offer row (expires in 45 s)
  W->>V: FCM push offer (data message)
  DB-->>API: NOTIFY offers
  API-->>V: WebSocket offer (if app open)
  V->>API: POST /offers/{id}/respond (accept)
  API->>DB: SQL accept (FOR UPDATE, first wins) -> Assigned; event; NOTIFY
  DB-->>API: NOTIFY order_events
  API-->>C: WebSocket status Assigned
  V->>API: transition Enroute, Arrived (+ location over socket)
  V->>API: POST verification (weights, photos, prices)
  API-->>C: WebSocket Verifying with totals
  C->>API: confirm totals
  V->>API: transition Completed (vendor has paid the customer)
  W->>V: push rating prompts to both
```
Timeout path: `expire_offer` job → `match_order` offers the next vendor → after the last radius step the order becomes NoVendorFound, the customer gets a push and the CRM shows an alert.

### 7.3 Realtime
The pattern, channels, replay rules and live-location handling are in `BACKEND_SPEC.md` §4. In one line: every change commits a row in `order_events` and a `pg_notify`; API instances LISTEN and push to authorised sockets; a reconnecting client replays from its `last_event_id`.

### 7.4 Vendor eligibility (matching)
KYC approved · fee plan satisfied (active, trial, grace, or plan Free) · online · inside radius · category and segment match · not holding an unanswered offer past the limit.

### 7.5 Idempotency and concurrency
Client request ids on create-order and payments; webhook events deduplicated by gateway event id; accept-offer uses `SELECT … FOR UPDATE` on the order; jobs are idempotent and claimed with `SKIP LOCKED`.

---

## 8. Firebase

Firebase handles **FCM push, Crashlytics, Analytics, Remote Config** only. Not auth, not the database. Details in `BACKEND_SPEC.md` §7.

```mermaid
flowchart LR
  EVT[Order or fee event<br/>SQL transaction] --> JOB[(jobs: send_push)]
  JOB --> WRK[Worker]
  WRK --> TOK[(device_tokens)]
  WRK --> FCMV1[FCM HTTP v1]
  FCMV1 --> APPS[Customer / Vendor app]
  APPS -- data payload --> ROUTER[deep link router]
  WRK --> LOG[(notification_log)]
```
Data-only messages (`type`, `order_id`, `deep_link`); the app renders localised text. Dead tokens removed on FCM "unregistered". Vendor offers have a WhatsApp fallback at half the timeout when the vendor enabled it. Dev and prod Firebase projects.

---

## 9. Security architecture
- Secrets in root-only environment files outside Git; never in clients.
- Only Caddy is public (80/443). PostgreSQL on localhost with `scram-sha-256`. UFW, fail2ban, SSH keys only, unattended security updates.
- Auth: hashed OTP codes with attempts and expiry; JWT 15 minutes; rotating refresh tokens stored hashed; staff TOTP; roles read from the database.
- Google Maps keys restricted by package + SHA-1 (Android) and by referrer (web).
- Webhook signatures verified (WhatsApp, Razorpay); rotate the weak verify token `12345678` before production.
- Rate limits: OTP per phone, IP and device; forms; order creation per user. Turnstile on public forms.
- Files: private directory, signed short-lived URLs, type and size limits, KYC access audited.
- PII minimisation: contact details hidden from vendors until acceptance; address precision reduced in offers.
- Audit log for admin and state-changing actions.
- DPDP: consent records, access, correction, deletion, breach process.
- Backups: pgBackRest off-site, encrypted, point-in-time recovery; restore drill before launch and quarterly.

---

## 10. Environments, CI/CD, observability
| Stage | Server | Firebase | Purpose |
|---|---|---|---|
| dev | Laptop: local PostgreSQL + API | `scrapwale-dev` | Daily work, WhatsApp sandbox, Razorpay test mode |
| staging | Small VPS, same scripts as prod | `scrapwale-dev` or prod-like | Pre-release tests, real devices, restore drills, migrations tried first |
| prod | Production VPS | `scrapwale-prod` | Live |

- **CI (GitHub Actions):** Flutter analyze + tests; web lint, typecheck, tests; API typecheck + tests; migrations and RLS tests on a throwaway PostgreSQL; OpenAPI diff check and client regeneration.
- **CD:** build landing, CRM and API → copy to server → atomic symlink swap → rolling restart of the two API instances; `dbmate` migrations after review and before the new API starts; Android builds to the Play internal track.
- **Observability:** uptime checks (`/`, admin, `/v1/health`), disk/memory/connection/WAL-archive alerts, systemd and Caddy logs, Crashlytics, and the CRM system-health page.
- **Runbooks:** "orders stuck in Searching", "push not arriving", "payment captured but plan not active", "listener not receiving NOTIFY", "restore from backup".

---

## 11. Architecture decision records to write (one page each)
1. LISTEN / NOTIFY with an event log instead of a broker
2. Own API service instead of Supabase (TypeScript + Fastify)
3. State changes as PostgreSQL functions
4. RLS as a second layer with per-request session settings
5. Auth: WhatsApp OTP, refresh-token rotation, staff TOTP
6. Jobs table with SKIP LOCKED instead of Redis
7. Riverpod + go_router
8. Local cache choice (Drift, Isar or Hive)
9. Shared Flutter package and generated API client
10. Vendor fee plans model (subscription / one-time) and payment route
11. Matching algorithm and radius steps
12. Location transport (socket relay + low-frequency save)
13. Account deletion and retention
14. Android-first release
15. Single VPS, backups and rebuild plan

---

## 12. Build order mapped to this architecture
1. Domain, DNS, mailboxes; staging VPS with hardening script, PostgreSQL, Caddy.
2. Repo, `scrapwale_core` with tokens, CI skeleton, OpenAPI skeleton and generated clients.
3. Database migrations by domain: identity → catalog/pricing → customer/vendor → orders (`order_events`, `jobs`) → billing → ratings → platform; RLS tests alongside each.
4. API: health, auth (OTP, refresh, staff), then catalog, orders, offers, files; worker with WhatsApp, SMS and FCM jobs; WebSocket + LISTEN/NOTIFY with replay test.
5. Landing legal pages first (Play and Razorpay need them), then the rest of the site.
6. Swap mock repositories in the Vendor App for HTTP and WebSocket implementations; then the Customer App.
7. CRM minimum slice → full modules → billing and webhooks → hardening.
8. Production VPS, backups and restore drill → Play internal track → closed test → production → landing launch.
