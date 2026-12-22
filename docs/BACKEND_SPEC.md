# Scrapwale Backend Spec: PostgreSQL, API service, Firebase (v2, 2026-11-12)

Replaces v1 (Supabase). Stack: **plain PostgreSQL 16 + PostGIS + pg_cron on an Ubuntu 24.04 VPS**, our own **API service** and **worker** (TypeScript, Node 22, Fastify), **LISTEN / NOTIFY** for realtime, Firebase for push, crash reporting and analytics only. No Supabase, no Redis, no message broker. Hosting, domains and server hardening are in `LANDING_AND_HOSTING_SCOPE.md`; the system picture is in `ARCHITECTURE.md`.

Build in Claude Code. Prose only; the agent designs exact SQL and you review each migration.

---

## 1. Money model (locked, corrected 2026-11-12)

**The vendor pays the customer for the scrap, in cash or UPI, at pickup. Scrapwale takes no part in that payment.** Customers pay Scrapwale nothing. Scrapwale earns **only vendor fees**, defined in admin as a **subscription** (monthly or annual) or a **one-time registration fee**, each Free, Compulsory or Optional. Launch default: subscription only. v1 of this file said the customer pays the vendor; that was wrong.

| Item | Rule |
|---|---|
| Customer fees, commission, vendor wallet, wallet coupons | Removed |
| Customer estimate | Scrap rate × weight only |
| Customer coupons | Deferred. Tables exist, no UI |
| Vendor fee plans | Table-driven, admin-edited, no code change to switch |
| Free trial / grace | Admin settings, copied onto the subscription row at creation. Defaults: 30 days trial, 3 days grace, reminders at 7, 3, 1 days and on the day |
| Expired beyond grace | Vendor goes offline automatically, keeps history, can renew |
| Renewal | Manual payment each period at launch; auto-renew later |
| Invoices | Numbered per payment; GST fields and vendor GSTIN stored; confirm with an accountant |
| Refunds | Admin only, with a reason |
| Payment gateway | Razorpay. Where the vendor pays (web or in-app) depends on the Play Billing decision in `LANDING_AND_HOSTING_SCOPE.md` §2.5 |
| iOS | None in v1 (Android only), so no Apple billing work |

**Matching eligibility:** KYC approved, fee plan satisfied (active, trial, grace, or plan marked Free), online, order inside the vendor's radius, vendor accepts the category and the customer segment, not holding an unanswered offer past the limit.

**Business risk:** revenue is vendor fees only, so plan pricing and pickup volume matter most. Customers and vendors could deal off-platform after a first pickup; ratings and the repeat-customer experience are the defence.

---

## 2. Database

PostgreSQL only. Schema is in SQL migrations in Git (`dbmate`), reviewed before apply. Extensions: `postgis`, `pg_cron`, `pgcrypto`, `citext`, `pg_trgm`.

### 2.1 Roles
| Role | Use |
|---|---|
| `scrapwale_owner` | Runs migrations only |
| `scrapwale_api` | API and worker. Limited grants, subject to RLS |
| `scrapwale_readonly` | Reports and support queries |

The API sets `app.user_id` and `app.role` with `set_config(..., true)` inside each request transaction. RLS reads them (`current_setting`). RLS stays on for sensitive tables as a second layer: vendor buy prices, KYC, order photos, audit log, device tokens.

### 2.2 Tables

**Replacing Supabase Auth (new)**
| Table | Purpose |
|---|---|
| `users` | id, phone (unique, nullable for staff), email (staff), google_sub, password_hash (staff, argon2), totp_secret (staff, encrypted), status, language, created_at. One row per person |
| `refresh_tokens` | user, device, hash of token, expires, revoked, replaced_by (rotation) |
| `otp_challenges` | phone, hashed code, purpose (login / delete-account), expires, attempts, channel (whatsapp / sms), created ip. Hashes only |
| `staff_mfa_recovery` | Hashed recovery codes |

**Identity and access:** `profiles` (1:1 with user), `roles`, `user_roles`, `role_permissions`, `consents`, `device_tokens` (user, platform, FCM token, app, last seen), `notification_preferences`.

**Customer:** `customer_profiles` (Household / Industry), `customer_kyc` (business name, GST, PAN, address, file ids, status, reviewer, reason), `addresses` (PostGIS point).

**Vendor:** `vendors`, `vendor_kyc`, `vendor_categories`, `vendor_prices` (admin-only read), `vendor_service_areas`, `vendor_segments`, `vendor_locations` (latest point per online vendor, purged).

**Catalog and pricing:** `cities`, `scrap_categories`, `scrap_subtypes`, `scrap_prices` (category/sub-type × city nullable × segment). View `public_rates` for the landing site.

**Orders:** `orders`, `order_items`, `order_media`, `order_offers` (order, vendor, sent, expires, status, response time), `order_events` (append-only, **also the realtime replay log**, see §4), `order_verifications`, `order_disputes`.

**Billing:** `vendor_fee_plans`, `vendor_subscriptions`, `payments`, `invoices`, `coupons` (vendor fee coupons only for now).

**Ratings:** `rating_parameters`, `order_ratings`.

**Platform:** `platform_settings`, `notification_templates` (bilingual), `notification_log`, `audit_log`, `files` (id, owner, purpose, path, size, content type, checksum, created), `jobs` (§5), `web_leads` (contact and vendor-interest forms), `deletion_requests` (replaces `account_deletion_requests`; covers app and web requests, with OTP-verified flag), `order_disputes`.

### 2.3 Rules the schema must enforce
- Household and Industry profiles never share addresses or orders.
- `orders.status` changes only through the transition SQL function; the API role has no direct UPDATE on that column.
- Order creation is idempotent: unique (customer, client request id).
- One accepted offer per order (unique partial index).
- Ratings only for Completed orders, one per direction.
- Price lookup: exact city → Default → flagged unpriced; never 0.
- Subscription state derives from `vendor_subscriptions` dates; trial and grace days are copied onto the row.
- Every state change writes `order_events` and `pg_notify` in the same transaction (§4).
- Anonymise or soft-delete; never leave orphan personal data after account deletion.
- Money columns are integer paise.

### 2.4 Row Level Security
| Data | Who can read | Who can write |
|---|---|---|
| Own profile, addresses, device tokens | Owner | Owner |
| Orders | Customer (own), assigned vendor, staff with permission | SQL functions only |
| Offers | Targeted vendor, staff | SQL functions only |
| Vendor buy prices | **Admin roles only** | Vendor writes own |
| Customer rates | Any signed-in user; public view for landing | Staff with permission |
| KYC rows and files | Owner and KYC reviewers | Owner submits, reviewers decide |
| Ratings | Parties to the order; aggregates public | SQL functions |
| Settings, roles, audit log | Staff with permission | Staff via admin endpoints |
| Customer contact details to a vendor | Only after the vendor accepts | Policy |

`has_permission(key)` is a SQL function used inside policies so roles stay data-driven. Every table gets RLS tests.

### 2.5 Performance
GiST indexes on vendor shop point and addresses; radius search with `ST_DWithin`. Indexes on `orders(status, created_at)`, `orders(customer_profile_id)`, `orders(vendor_id)`, `order_offers(vendor_id, status)`, `order_events(order_id, id)`, `jobs(run_at) WHERE status='queued'`. Partition or archive `order_events`, `notification_log`, `audit_log` when large. Tune `shared_buffers`, `work_mem`, connection limit for the VPS size; the API uses an in-process pool; listeners use dedicated connections.

---

## 3. API service

Base URL `https://api.scrapwale.tech/v1`. JSON over HTTPS, one OpenAPI file in Git, Dart client generated for the apps and TypeScript client for the CRM, inputs validated with Zod. Errors are typed (`code`, `message_key`, `details`) so apps show localised text.

### 3.1 Auth
- **Customer and vendor:** `POST /auth/otp/request` (phone, purpose) → hashed code stored in `otp_challenges`, WhatsApp job queued (template, English or Hindi), SMS fallback on WhatsApp failure or "not on WhatsApp". `POST /auth/otp/verify` → access JWT (15 min) + refresh token (rotating, hashed in DB). `POST /auth/google` verifies a Google ID token. `POST /auth/refresh`, `POST /auth/logout`.
- **Staff (CRM):** `POST /auth/staff/login` (email + password, argon2) then TOTP. A database check refuses CRM access for anyone without a staff role.
- Rate limits per phone, per IP and per device on OTP; lockout after repeated failures. Roles are read from the database every request, never from the body.
- **Review account:** a switchable fixed-OTP account for Play reviewers, off for everyone else and removable by setting.
- Check before building: WhatsApp authentication template approved by Meta; sandbox first.

### 3.2 Endpoints by module (v1)
| Module | Endpoints (summary) |
|---|---|
| Public | `GET /public/rates`, `GET /public/plans`, `POST /public/forms` (contact, vendor interest, deletion request; Turnstile checked) |
| Catalog | `GET /catalog/categories`, `GET /catalog/rates` (city + segment), `POST /pricing/resolve` (lines → prices + estimate, no fees) |
| Profile | `GET/PATCH /me`, `/me/customer-profiles`, `/me/addresses`, `/me/consents`, `/me/devices` (FCM token), `/me/notification-preferences`, `DELETE /me` (start deletion) |
| Customer KYC | `POST /customer/kyc` (files by id), `GET /customer/kyc` |
| Customer orders | `POST /orders` (idempotency key), `GET /orders`, `GET /orders/{id}`, `POST /orders/{id}/cancel`, `POST /orders/{id}/confirm-totals`, `POST /orders/{id}/dispute`, `POST /orders/{id}/rating` |
| Vendor onboarding | `POST /vendor/shop`, `/vendor/kyc`, `/vendor/categories`, `/vendor/prices`, `/vendor/service-area`, `/vendor/segments`, `GET /vendor/status` |
| Vendor operations | `POST /vendor/online`, `GET /vendor/offers/active`, `POST /offers/{id}/respond`, `POST /orders/{id}/transition` (enroute, arrived, release), `POST /orders/{id}/verification` (weights, photos, prices), `GET /vendor/orders` |
| Fees | `GET /vendor/subscription`, `POST /vendor/subscription/checkout` (Razorpay order), `GET /vendor/invoices` |
| Files | `POST /files` (multipart, size/type limits, compressed client-side under 400 KB), `GET /files/{id}/url` (short-lived signed URL; KYC reads written to `audit_log`) |
| Webhooks | `POST /webhooks/whatsapp` (verify-token handshake, delivery statuses; **rotate the weak `12345678` token before production**), `POST /webhooks/razorpay` (signature verified, deduplicated by event id) |
| Realtime | `GET /ws` (WebSocket, §4) |
| Admin (CRM, permission-checked, all audited) | Orders and manual dispatch, disputes, vendors and KYC review, customers, catalog, price matrix, fee plans, payments, refunds, ratings moderation, notification templates, cities, roles, settings, website leads, deletion requests, audit log, system health |
| Health | `GET /health` (DB reachable, listener alive, queue depth) |

### 3.3 Business logic (formerly Edge Functions)
| # | Logic | Where it runs |
|---|---|---|
| 1 | Price resolution (City → Default → unpriced; no fees) | SQL function, called by `POST /pricing/resolve` and inside create-order |
| 2 | Create order: idempotency, address, items, segment, Industry KYC, non-empty price; insert order, write event, queue matching | SQL function in one transaction + API |
| 3 | Match order: eligible vendors (§1), rank by distance then rating, create one `order_offers` row, queue push, set expiry. On reject or timeout, next vendor; after N misses widen radius; after last step set NoVendorFound and alert admin | SQL function; invoked by job |
| 4 | Respond to offer: accept is atomic (`SELECT … FOR UPDATE` on the order), first valid accept wins, others cancelled | SQL function |
| 5 | Transition order: one checked entry for every allowed change; validates actor and current state; writes event + NOTIFY | SQL function |
| 6 | Submit verification: weights, photos, per-item vendor price; computes line totals; moves to Verifying | SQL function + API |
| 7 | Push fan-out: look up `device_tokens`, send FCM HTTP v1, remove dead tokens, log | Worker job |
| 8 | OTP / notification sends: WhatsApp template, SMS fallback, log to `notification_log` | Worker job |
| 9 | Timers: expire offers, start scheduled orders 30 min before slot, subscription reminders, mark expired subscriptions, purge old vendor locations, process deletion requests | `pg_cron` enqueues jobs |
| 10 | Subscription checkout and Razorpay webhook: create gateway order, verify signature, mark payment, activate or extend plan, issue invoice, notify | API |
| 11 | Account deletion: re-authenticate, create request, remove or anonymise (§7), revoke all refresh tokens | Job |
| 12 | Admin actions with role check and audit | API |

Rules for everything above: validate input; role from the database; secrets from root-only environment files; write `audit_log` for admin or state-changing work; typed errors; unit-test the happy path and the abuse case.

### 3.4 Order state machine (shared by both apps and the CRM)
```
Searching -> Assigned -> Enroute -> Arrived -> Verifying -> Completed
     |           |           |          |           |
     +-----------+-----------+----------+-----------+--> Cancelled
Searching --(no vendor after last radius step)--> NoVendorFound (admin dispatches manually, or customer retries)
Scheduled -(30 min before slot)-> Searching
Verifying --(customer flags weight/price)--> Disputed -> Completed (admin resolves)
```
Completed means the vendor has paid the customer. Customer may cancel until Assigned, or per `platform_settings`. A vendor may release an accepted order; it returns to Searching and the vendor's cancel count rises.

### 3.5 Matching defaults (`platform_settings`)
Offer timeout 45 s; radius steps 3 → 5 → 8 km; max 5 offers per step; nearest first; a vendor who rejects an order is not offered it again.

---


## 3.6 Vendor fixes (migration 017)

- **KYC after sign-up.** `POST /v1/vendor/submit` saves the shop without documents (`kyc = 'Incomplete'`); `POST /v1/vendor/kyc {gstin?, upiId?}` sends the files and moves it to `Pending`. GST and UPI are optional (UPI is asked from Individuals at KYC time). Rejected vendors still resubmit through `submit`.
- **What is missing for KYC.** `GET /v1/vendor/me` and `vendors.get` return `kycGaps {missing, redo, unsent, needsUpi, ready}` (`backend/src/vendor/kycGaps.ts`). The CRM turns it into a status panel (`admin-crm/src/data/kyc.ts`); the vendor app lists the files. `vendors.takeKyc` puts files that were uploaded but never sent on the review list; `vendors.remindKyc` sends one app notification a day.
- **Setup fee.** Settings key `vendor_setup_fee` (rupees, 0/unset = none). Admin RPCs `settings.getSetupFee`, `settings.setSetupFee(amount)`, `vendors.waiveSetupFee(id)`. Vendor: `GET /v1/vendor/setup-fee`, `POST .../setup-fee/order`, `POST .../setup-fee/verify`, `POST /v1/vendor/onboarding/skip`. `/v1/vendor/me` adds `setupFee {amount, paid, paidAt, due}`, `kycComplete`, `onboardingSkipped`, `pending` (fee due, or KYC not sent). Unpaid vendors get no offers, cannot accept, cannot go online. Vendors that existed at migration time are marked waived.
- **Phone is the login.** `POST /v1/vendor/profile` rejects a different `phone` (`phone_locked`). A number is either a customer or a vendor: OTP request/verify return 409 `number_in_use`, and triggers on `vendors`/`customers` back it up. `npm run phones:check` lists existing clashes (also saved in `phone_conflicts`); nothing is deleted.
- **Many orders at once.** There is no one-active-order limit; a lapsed vendor can still finish held orders.
- **Completion PIN.** `customers.pin` (4 digits, fixed, shared by both profiles of one number, shown in `GET /v1/customer/me`). `POST /v1/vendor/pickups/:id/paid` and `POST /v1/vendor/orders/:id/complete` (id = pickup id or order id) need `{pin, location}`; wrong PIN is 422 `wrong_pin`, five wrong tries lock the pickup for 15 minutes (429 `pin_locked`). Admin: `customers.resetPin(customerId)`.

## 4. Realtime: LISTEN / NOTIFY

**Facts:** only a process with a database connection can LISTEN, so the **API service listens and pushes to apps over WebSocket**; NOTIFY is delivered on commit and **never stored**, so a listener that is offline misses it; payload limit is 8,000 bytes, so send ids; listeners need a dedicated session connection (not through a transaction-mode pooler); a closed app has no socket, so **FCM still delivers "app is closed" alerts**.

**Pattern (the doorbell and the log):**
1. A state change runs one transaction: update the order, `INSERT` into `order_events` (bigserial id, order_id, type, small payload), `pg_notify('order_events', '{"event_id":…,"order_id":…}')`, and, where a push is needed, insert a `jobs` row (which also notifies `jobs`).
2. Each API instance LISTENs. On a notification it loads who may see the order (customer, offered or assigned vendor, staff) and pushes the event to their open sockets.
3. A client connects to `/ws` with its token and `last_event_id`. The API replays newer rows from `order_events` the user may see, then streams live. A missed NOTIFY therefore cannot leave a screen stale.
4. Heartbeat every 25 s; silent clients are dropped; reconnect with exponential backoff and refetch.

| Channel | Meaning |
|---|---|
| `order_events` | Order changed |
| `offers` | A new offer for a vendor |
| `jobs` | Wake the worker |
| `catalog_changes` | Clear rate caches |

**Live location:** the vendor app sends a point every 5 to 10 s over the socket during Enroute; the API relays it to that order's customer socket and saves the latest point to `vendor_locations` every 20 to 30 s. One NOTIFY per GPS point is not used.

**Scale note:** at launch load (far below 100 events a second) this is ample. If it ever is not, put a broker behind the same `order_events` table without touching the apps.

---

## 5. Background jobs (no Redis)

`jobs` table: id, type, payload, run_at, status (queued / running / done / failed / dead), attempts, max_attempts, last_error, locked_by, locked_at. The worker claims with `SELECT … FOR UPDATE SKIP LOCKED`, wakes on `jobs` NOTIFY and also polls every few seconds as a safety net. Failures retry with backoff; after `max_attempts` a job becomes `dead` and appears on the CRM system-health page. Jobs are idempotent. Types: `send_push`, `send_whatsapp`, `send_sms`, `match_next_vendor`, `expire_offer`, `start_scheduled_order`, `subscription_reminder`, `expire_subscriptions`, `purge_locations`, `process_deletion`, `send_ops_email`, `generate_invoice`. `pg_cron` only inserts jobs on a schedule.

---

## 6. Server setup (replaces the Supabase setup)

1. **Servers:** production and staging VPS, Ubuntu 24.04 LTS, hardened as in `LANDING_AND_HOSTING_SCOPE.md` §5.
2. **PostgreSQL:** apt install 16 with PostGIS and pg_cron; `listen_addresses = 'localhost'`; `scram-sha-256`; the three roles of §2.1; `max_connections` sized to pools; WAL archiving on.
3. **Services (systemd):** `scrapwale-api` (two instances, rolling restart), `scrapwale-worker` (one instance), Caddy. Unprivileged users, `NoNewPrivileges`, `ProtectSystem`.
4. **Files:** private directory `/var/lib/scrapwale/uploads`, served only through signed URLs; nightly off-site sync; content-type and size limits; malware scanning later.
5. **Secrets:** WhatsApp token, FCM service account, Razorpay keys, JWT signing keys, Maps keys (restricted by package and SHA-1 for Android, by referrer for web) in root-only environment files outside Git. Rotate the webhook verify token before production.
6. **Migrations:** `dbmate` applies SQL files after review, before the new API starts, written to be backward compatible. Never edit production by hand.
7. **Seed:** categories, prices, test users, roles and permissions.
8. **Backups:** pgBackRest to off-site encrypted storage, 14 daily and 8 weekly, point-in-time recovery for 7 days; restore drill on staging before launch and each quarter.
9. **Tests:** RLS tests (vendor prices admin-only, CRM-role isolation, KYC owner-only, offers visible only to the targeted vendor), SQL function tests, API tests, WebSocket replay test (drop the listener, change an order, reconnect with `last_event_id`).
10. **Security review of the API:** rate limits on OTP, forms and order creation; CORS limited to the CRM and landing origins; webhook signature checks; JWT key rotation plan.

---

## 7. Firebase (push, crash reports, analytics only)

Firebase is **not** used for auth or data. Project pair `scrapwale-dev` and `scrapwale-prod`.

| Item | Detail |
|---|---|
| Apps registered | Customer and Vendor (Android) |
| FCM | The worker sends via FCM HTTP v1 with a service account from the server's secret file |
| Android | Channels `orders` (high), `offers` (high, sound, vendor only), `account` (default), `promo` (low, unused). Android 13+ notification permission asked at a meaningful moment (S17 in the Customer App) |
| Payload | Data message with `type`, `order_id`, `deep_link`; the app builds the visible text so Hindi and English both work |
| Offers | High priority with countdown; tap opens the offer card. If the vendor has not acknowledged by half the timeout and enabled WhatsApp, send a WhatsApp message |
| Deep links | `scrapwale://order/{id}` etc.; exact screen from foreground, background and terminated states. App Links file at `scrapwale.tech/.well-known/assetlinks.json` |
| Tokens | Saved on login and refresh to `device_tokens`; deleted on logout and on FCM "unregistered" |
| Crashlytics | On in both apps; symbols uploaded in release builds; no personal data in logs |
| Analytics | Funnel events only, no personal data: sign-up, profile created, pickup requested, pickup completed, vendor subscribed |
| Remote Config | Force-update version, maintenance banner |
| App Check | Later |

Notification text comes from bilingual CRM templates per event type; copy follows `docs/brand-guidelines.md`.

---

## 8. Store and compliance

- **Account deletion:** in both apps (Account → Delete account) and public web pages `scrapwale.tech/delete-account` and `/vendors/delete-account` (Play requirement). Web requests are OTP-verified by WhatsApp. Deletion removes or anonymises profile, addresses, device tokens, KYC files; orders needed for accounting or disputes are kept in anonymised form for a stated period; the user is told exactly what is kept. Target 30 days.
- **Privacy policy and Terms** on the landing site, linked in both apps and store listings; acceptance stored in `consents` with version.
- **Data safety form:** declare location, phone number, photos, documents, device ID, crash and analytics data; must match the privacy policy and SDKs.
- **Permissions:** location only while needed, camera/photos via pickers, notifications at a good moment; reason strings in English and Hindi. Vendor location only during an active trip, as a foreground service.
- **DPDP Act:** collect only what is needed, record consent, allow access, correction and deletion, report breaches; grievance officer on the site.
- **KYC data:** private files, role-limited access, access logged, deletion after rejection or closure per a retention rule.
- **Vendor fees:** GST invoice rules and refund policy on the site; confirm with an accountant.
- **Review tools:** report/hide abusive rating comments in the CRM.
- **Play Billing:** see `LANDING_AND_HOSTING_SCOPE.md` §2.5 before the Vendor App is submitted.

---

## 9. Open questions
1. Vendor fee payment route: web (recommended), Play Billing, or Razorpay in-app.
2. Trial and grace defaults okay (30 and 3 days)?
3. One-time registration fee at launch, or subscription only?
4. API language: TypeScript + Fastify (recommended) or another.
5. Local file storage with off-site sync (assumed), or S3-compatible storage from the start.
