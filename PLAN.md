# Scrapwale: Build Plan

Prepared 2026-11-09 from `alll_README.md` (index), `Scrapwale_Customer_App_Flutter_Prompts.md` and the older `README.md`.
Scope: everything is built here with Claude Code. The Lovable path is dropped. The landing website is deferred.

> **Update 2026-11-12 (read first).** The backend is now **plain PostgreSQL on an Ubuntu 24.04 VPS + our own API service and worker (TypeScript, Fastify), with LISTEN/NOTIFY realtime**. There is no Supabase. Wherever this plan says Supabase, Edge Function, Send SMS Hook, Vault or "Supabase project", read: PostgreSQL migrations (`dbmate`), API endpoint, worker job, own OTP table, root-only secret files, staging VPS. Also: **the vendor pays the customer for scrap; Scrapwale takes only vendor fees**; the landing site is now in scope. Authoritative docs: `docs/ARCHITECTURE.md` v2, `docs/BACKEND_SPEC.md` v2, `docs/LANDING_AND_HOSTING_SCOPE.md`, `docs/design-system.md`. Sections 1 to 7 below are kept as history and patched where they named Supabase.

---

## 1. Review of the docs

### 1.1 What exists in this folder
Only three files. The index lists 11 documents, and 9 of them (PRD, CRM prompts, enhancement docs, DB migration prompts, Vendor App prompts) are **not in this folder**. Copy them into `docs/` before Phase 1. I can't check the schema, the CRM or the Vendor App against the Customer App prompts until they are here.

### 1.2 Conflicts between the docs
| Topic | `README.md` (old customer spec) | Index + Customer prompts (current) | Resolution |
|---|---|---|---|
| Product | Single-sided pickup app | Three-sided marketplace (Customer, Vendor, Admin CRM) | Index wins. Archive `README.md` to `docs/archive/`. |
| Auth | Phone OTP only, phone permanent | Google or WhatsApp OTP | Index wins. Define account linking (see 2.3). |
| Customer type | Household / Business | Household / Industry, with KYC and dual profiles | Index wins. |
| Availability | Operational pincode list, "Notify Me" | Vendor service radius, matching engine | Index wins. Keep a "no vendor nearby" state. |
| Scrap size | Small (bike) / Large (mini truck) | Absent | Drop it, or decide it is a vendor-matching attribute. |
| Brand | Green `#2D7A3E`, Poppins | Green `#22B24C`, Teal `#0F3D46`, Blue `#4C6EF5` | Index wins. |
| Backend | Generic API, JWT, Firebase Auth | Supabase (index); **now plain PostgreSQL + own API (2026-11-12)** | Own API with JWT. No Firebase Auth; keep FCM only. |
| Tagline | "As seen on Shark Tank India" | Absent | Keep it only if you can prove it. It is a public claim. |

### 1.3 Gaps and risks, ranked
1. **WhatsApp OTP has to be built.** The API stores a hashed code in `otp_challenges`, a worker job sends it through the WhatsApp Cloud API, and the API verifies it and issues its own JWT and refresh token. No Supabase session minting is involved now. It is still the riskiest piece. The Customer prompts assume it already works.
2. **Meta rules for WhatsApp OTP.** Authentication templates need pre-approval and business verification, and each message costs money. Plan an SMS fallback (for example MSG91) and test in sandbox first.
3. **Money settlement is undecided.** Customer fees are "added to what the customer pays", but the docs never say who collects the money. Probably the vendor collects at pickup and the platform takes commission from the vendor wallet. Decide this before building the fee and wallet logic.
4. **Four backend pieces are used everywhere but have no prompt:** matching engine, OTP and WhatsApp webhook, price resolution, and FCM fan-out. They are now API endpoints, SQL functions and worker jobs (`docs/BACKEND_SPEC.md` §3 and §5).
5. **The Customer prompts claim "no new tables needed". That is wrong.** These are also needed:
   - industry KYC documents for customers
   - device tokens for FCM
   - vendor live location for tracking
   - customer notification preferences
   - settings for slot granularity and the cancellation window
   - an audit log
6. **Order state machine is not written down here.** Customer and Vendor apps must show the same states. The stepper is: Searching, Assigned, Enroute, Arrived, Verifying, Completed, plus Cancelled and No-vendor-found.
7. **Matching rules are undefined.** Missing: sequential or broadcast offers, offer timeout, re-offer, tie-breaking by distance or rating, and the fallback to admin manual dispatch.
8. **No dispute flow** for weight or price disagreements. Also no No-show handling and no cancellation-fee rules.
9. **Privacy and compliance.** KYC data (GST, PAN) and address privacy need private file storage behind signed URLs and strict RLS. India's DPDP Act needs consent records. Google Play and the App Store require in-app account deletion and a privacy policy URL. Customer prompt 11 has no delete-account.
10. **Wallet concurrency.** The -₹100 floor must hold when two orders complete at once. Use a ledger table with a transactional function and a DB constraint, not an app-side check.
11. **Payment gateway is not chosen.** Wallet load, subscriptions and registration fees cannot go live without it.
12. **No testing, CI or environments in any doc** (the old README had dev, staging and prod; the new docs dropped them).
13. **Account linking.** One person using Google and WhatsApp must not end up as two accounts. Also a vendor and a customer may be the same person on different accounts, so keep the roles separate by design.
14. The weak webhook token `12345678` must be rotated before production.

---

## 2. Decisions to lock before building

| # | Decision | My recommendation |
|---|---|---|
| D1 | App names and packages (locked) | Customer: `The Scrapwale` / `com.ameetpandey.thescrapwale`. Vendor: `Vendor TS` / `com.ameetpandey.thescrapwalevendor` |
| D2 | Money settlement | Cash or UPI direct between customer and vendor at pickup. Vendor wallet pays platform commission. No customer wallet in v1. |
| D3 | Payment gateway | Razorpay. In v1, start with admin-adjusted wallet top-ups with a reason, then add the gateway. |
| D4 | Shared Flutter code | Yes. One monorepo with a shared package for theme, widgets, OTP screen, address picker and rating UI. |
| D5 | Matching model | Sequential offers to the nearest eligible vendor with a timeout, then widen the radius, then fall back to admin manual dispatch. |
| D6 | Address privacy | Show the area only until the vendor accepts, then the full address. |
| D7 | OTP fallback | WhatsApp first, SMS fallback. |
| D8 | Launch scope | One pilot city, with admin manual dispatch always available. |
| D9 | Environments | Local PostgreSQL for dev, a small staging VPS, a production VPS built from the same scripts. |
| D10 | Dispute handling v1 | Vendor weight is final, a customer can flag it, and admin resolves it manually. Build a full workflow later. |

---

## 3. Repository layout

```
thescrapewale/
  docs/                  all specs, PRD, ADRs, archive/
  api/                   API service + worker (TypeScript); db/migrations, seed, tests
  ops/                   server scripts, Caddyfile, systemd units, backups
  landing/               Astro static site
  admin-crm/             React app (Vite + TanStack)
  apps/
    vendor/              Flutter
    customer/            Flutter
  packages/
    scrapwale_core/      shared Flutter package
  CONVENTIONS.md  PLAN.md
```

---

## 4. Phases

Effort: S is days, M is 1-2 weeks, L is 3+ weeks of focused work.

### Phase 0: Foundations (S)
- Copy the missing docs into `docs/`. Archive the old `README.md`.
- Make decisions D1-D10 and record them in `docs/DECISIONS.md`.
- Write the order state machine and matching rules (one page each).
- Set up git, the folder layout, local PostgreSQL, and the staging VPS.
- **Exit:** every decision recorded, state machine agreed, repo created.

### Phase 1: Database (M)
- Run migration prompts 1-9, then prompt 10 (roles, OTP, WhatsApp and Maps settings, auth triggers). Add the missing tables from 1.3 item 5.
- Review each migration by hand before applying.
- Write RLS tests for: vendor prices visible to admin only, CRM roles unreachable from vendor or customer auth, and the wallet floor.
- Seed data: categories, sub-types, default prices, one pilot city, one test vendor, one test customer.
- **Exit:** RLS tests pass; the migration lint reports no security warnings.

### Phase 2: Backend logic, API service and worker (L)
Build and test these before any UI depends on them:
1. Auth endpoints: OTP request and verify (hashed code, expiry, attempt limit, SMS fallback), JWT and rotating refresh tokens, Google sign-in, staff login with TOTP.
2. `whatsapp-webhook`: verify token, delivery status.
3. `resolve-price` and `resolve-fees`: city lookup order is exact city, then Default, then flagged "unpriced". Never ₹0.
4. `match-order`: wallet ≥ 0 check, radius, category capability, offers, timeouts, re-offer, manual dispatch fallback.
5. Wallet ledger function with a transaction and the -₹100 floor.
6. Order transition functions, one per allowed transition, each validating the caller's role.
7. Worker jobs for push, WhatsApp and SMS, `pg_cron` schedules for offer expiry and scheduled pickups, and the WebSocket + LISTEN/NOTIFY gateway with event replay.
- **Exit:** function tests pass; a script can run an order from created to completed.

### Phase 3: Admin CRM (L), Claude Code prompts only
Use the Claude Code prompt sequence (0-11), with the enhancement docs replacing the prompts they supersede.
- Order: scaffold and `CONVENTIONS.md`, auth and data-driven RBAC, scrap catalog and the city × segment price matrix, then vendor onboarding and KYC review, orders list with manual dispatch, fee and commission rules, coupons and wallet, ratings, settings (WhatsApp, Maps), and reports.
- Run the UI density pass last.
- **Exit:** an admin can configure everything the apps need and dispatch an order by hand.

### Phase 4: Vendor App (L)
- Prompts 0-14, with the WhatsApp OTP addition in prompt 2.
- Build the shared package (D4) first, then the vendor features.
- **Exit:** a vendor can register, pass KYC, go online, accept an offer, complete an order and see the wallet.

### Phase 5: Customer App (L)
- Prompts 0-13 in order, with the fixes below.
- Add delete-account to prompt 11.
- Add a "no vendor nearby" state and a "notify me when available" option to prompt 6.
- Add the extra tables from 1.3 item 5 as migrations before prompt 4 and prompt 7.
- **Exit:** a customer can sign in, create a profile, place an order, track it and rate the vendor.

### Phase 6: Integration and payments (M)
- End-to-end run across all three surfaces on staging: schedule, cancel, no vendor found, reject then re-offer, weight dispute, wallet below zero.
- Add the payment gateway for wallet load, subscription and registration fees.
- Check push notifications in foreground, background and terminated states on real devices.
- **Exit:** a written test checklist passed on Android and iOS devices.

### Phase 7: Hardening and launch (M)
- Security review: RLS audit, file access and signed URLs, server hardening, backups and restore drill, secret handling, rotate the webhook token.
- Performance: cold start, list pagination, image caching.
- Compliance: privacy policy, terms, consent capture, account deletion in both apps, data retention rules.
- Store setup: icons, screenshots, Play Console and App Store Connect, Crashlytics, analytics.
- Soft launch in the pilot city with admin watching every order.
- **Exit:** pilot live with monitoring.

### Phase 8: Landing website (S-M, after launch)
- Spec first, then build. Not started.

---

## 5. Milestones (build a thin slice early)
Don't finish every CRM module before touching the apps. Build in this order to find integration problems early:

| Milestone | Contains | Proves |
|---|---|---|
| M1 | Phases 1-2 core: orders, matching, wallet, OTP | The backend works without any UI |
| M2 | CRM minimum: auth, catalog, prices, vendors, order dispatch | An admin can configure and dispatch |
| M3 | Vendor and Customer apps, core path only | One real order end to end |
| M4 | Fees, coupons, ratings, KYC polish, notifications | The full feature set |
| M5 | Payments, hardening, store release | Ready for the pilot |

---

## 6. Working rules
- One prompt at a time. Confirm it builds and applies cleanly before the next.
- Keep `CONVENTIONS.md` current and re-open it at the start of each session.
- Review every migration before applying it. Never apply it blind.
- Keep an ADR (short decision note) for each locked decision.
- Add tests with each API module, SQL function and RLS rule, not at the end.
- Use `dev` for experiments; only reviewed migrations go to staging and prod.

## 7. Open items still waiting on you
- WhatsApp credentials: WABA ID, Phone Number ID, permanent access token.
- Payment gateway choice (D3).
- Multi-shop vendors, city-specific commission, customer wallet: all deferred; confirm.
- Where the other nine docs are.

---

## 8. Update 2026-11-09: decisions made and new specs

**New files:** `docs/brand-guidelines.md`, `assets/design-tokens.json`, `assets/design-tokens.css`, `docs/BACKEND_SPEC.md`.

**Decisions now locked**
- D2 (money): **corrected 2026-11-12: the vendor pays the customer for scrap (cash or UPI).** Scrapwale charges vendors **only a monthly or annual subscription**. No customer fees, no commission, no wallet. Details and what it removes from earlier docs are in `docs/BACKEND_SPEC.md` section 1.
- D3 (gateway): still open, now only for subscription payments. Recommend Razorpay.
- Matching eligibility changes from "wallet ≥ 0" to "subscription active".
- ~~WhatsApp OTP uses the Supabase Send SMS Hook~~ Replaced 2026-11-12: the API handles OTP and sessions itself.
- Backend endpoints, jobs, tables, server setup, Firebase and store compliance are specified in `docs/BACKEND_SPEC.md` v2.

**Phase changes caused by the money model**
- Phase 1: drop wallet, fee, commission and wallet-coupon tables. Add subscription tables. Add the missing tables.
- Phase 2: drop wallet ledger. Add `subscription-checkout`, `payment-webhook`, `delete-account`.
- Phase 3 (CRM): replace Customer Fees, Vendor Commission and Wallet screens with Subscription Plans, Vendor Subscriptions, Payments and Invoices. Keep price matrix, vendors, orders, ratings, roles.
- Phase 5 (Customer App): remove the fee lines and the coupon field from Request Pickup. Add delete-account.

### 8.1 Per-surface plan

Each surface follows the same four steps: tokens, shell, core flow, polish.

| Surface | Design plan | Build plan | Key setup |
|---|---|---|---|
| **Customer App** (Flutter) | Comfortable density, 16 px body, 48 px controls, Poppins. One big "Request Pickup" CTA. Active-profile chip always visible. Order stepper using the shared status colours. Hindi and English checked on every screen | Prompts 0-13 with the fixes in section 4 Phase 5. Shared package first | Firebase (FCM, Crashlytics), generated API client, Google Maps keys, Google sign-in |
| **Vendor App** (Flutter) | Comfortable, data-forward: distance and earnings-per-pickup large, offer countdown prominent, online toggle always reachable. Subscription status banner. Same tokens as Customer App | Prompts 0-14, WhatsApp OTP via the hook, add Subscription screen replacing Wallet | Same as customer, plus background location while on an order, offer high-priority channel |
| **Landing site** | Spacious, mobile first, Poppins, bilingual toggle. Page list in `docs/LANDING_AND_HOSTING_SCOPE.md` §1 | Astro static site at thescrapwale.com, tokens reused, served by Caddy | Domain, analytics, store links, SEO, privacy and deletion URLs required by the stores |
| **Admin CRM** (React) | Compact density, Inter, 13 px body, 36-40 px rows, 32 px buttons, dedicated pages for create and edit. Tokens from `design-tokens.css` with `density-compact` | Claude Code prompt sequence (not Lovable), TanStack stack, shared CRUD scaffold, data-driven RBAC | Staff email+password auth only; role seed; audit log screen |
| **PostgreSQL + API (VPS)** | n/a | Phases 1-2 plus section 6 of the backend spec | VPS, extensions, roles, file storage, secrets, backups, tests |
| **Firebase** | Notification copy and icons follow the brand guide, templates managed in the CRM | FCM v1 sender job, token table, channels, deep links | Projects, APNs key, google-services files, Crashlytics, analytics events |

### 8.2 Order of work from here
1. Put the missing docs in `docs/` and confirm the open questions in `docs/BACKEND_SPEC.md` section 7.
2. Create the repo layout and the shared Flutter package seeded with the design tokens.
3. Local and staging PostgreSQL: migrations in `api/db/migrations`, RLS tests, seed data.
4. API and worker in the order: health, OTP auth, `pricing/resolve`, create order, match, respond offer, transition, WebSocket + NOTIFY with replay, push jobs, then subscriptions and deletion.
5. Firebase dev project and push test from a function to a device.
6. CRM minimum slice, then the two apps' core paths (milestones M2-M3).
7. Landing site spec and build in parallel once the brand guide is accepted.
