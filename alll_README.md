# Scrapwale — Project Documentation Index

Scrapwale is a three-sided scrap-pickup marketplace. Customers request pickups, fixed-location scrap vendors accept them inside their service radius, and an Admin CRM controls pricing, fees, onboarding and manual dispatch.

This README summarises every document produced so far, the decisions locked in, what supersedes what, and the order to build in.

> **Update 2026-11-12 (read first).** Current authoritative docs: `docs/ARCHITECTURE.md` v2, `docs/BACKEND_SPEC.md` v2, `docs/LANDING_AND_HOSTING_SCOPE.md`, `docs/design-system.md`, `docs/brand-guidelines.md`, `PLAN.md`. Changes since the text below was written: **no Supabase** (plain PostgreSQL on an Ubuntu 24.04 VPS, own API service, LISTEN/NOTIFY realtime); **the vendor pays the customer for scrap, and Scrapwale earns only vendor fees** (so Customer Fee Rules, Vendor Commission Rules, the wallet and wallet coupons below are removed); Android only in v1; domains thescrapwale.com, admin.thescrapwale.com, api.thescrapwale.com; the landing site is in scope. Read "Supabase", "Edge Function" and "Vault" below as API service, worker job and server secret file.

---

## 1. System at a glance

| Surface | Tech | Who uses it | Auth |
|---|---|---|---|
| Admin CRM | React (Lovable, or Claude Code/Antigravity) | Super Admin, Ops, Finance, Support | **Email + password only** |
| Vendor App (`Vendor TS`, `com.ameetpandey.thescrapwalevendor`) | Flutter | Scrap shop owners | Google **or** WhatsApp OTP |
| Customer App (`The Scrapwale`, `com.ameetpandey.thescrapwale`: confirmed) | Flutter | Household and Industry sellers | Google **or** WhatsApp OTP |
| Landing website | Astro static, thescrapwale.com (specced in `docs/LANDING_AND_HOSTING_SCOPE.md`) | Public | n/a |
| Backend | PostgreSQL 16 + PostGIS on an Ubuntu 24.04 VPS, own API service + worker (TypeScript), LISTEN/NOTIFY over WebSocket (was Supabase) | All | Own OTP / Google / staff login |
| Other services | Google Maps/Places/Geocoding/Directions, Firebase Cloud Messaging, WhatsApp Cloud API | n/a | n/a |

Brand: Primary Green `#22B24C`, Deep Teal `#0F3D46`, Accent Blue `#4C6EF5`. Wordmark is "Scrap" in green plus "wale" in blue with a TM mark.

---

## 2. Document index

| # | File | Purpose |
|---|---|---|
| 1 | `Scrapwale_PRD.docx` / `Scrapwale_PRD.md` | Base PRD v1.0: flows, features, schema overview, state machine, phased rollout |
| 2 | `Scrapwale_Lovable_CRM_Prompts.md` | 12 conversational prompts to build the Admin CRM in Lovable |
| 3 | `Scrapwale_Admin_CRM_ClaudeCode_Prompts.md` | 12 architecture-first prompts (0–11) for Claude Code/Antigravity: TanStack stack, shared CRUD scaffold, RBAC, all modules, performance pass |
| 4 | `Scrapwale_CRM_Enhancement_Prompts.md` | City-wise × Household/Industry price matrix, split Customer Fees vs Vendor Commission, dedicated-pages rule |
| 5 | `Scrapwale_Coupons_Wallet_Enhancement.md` | Single coupon engine (vendor + customer), vendor wallet with -₹100 floor |
| 6 | `Scrapwale_Ratings_Enhancement.md` | Mutual 5-parameter ratings, Completed orders only |
| 7 | `Scrapwale_CRM_UIUX_Refinement_Prompt.md` | Final compact-density pass (type, spacing, tables, forms, buttons) |
| 8 | `Scrapwale_Database_Migration_Prompts.md` | 9 prose prompts for schema, RLS, indexes (no SQL) |
| 9 | `Scrapwale_Auth_Roles_WhatsApp_Maps_Enhancement.md` | `user_roles`/permissions tables, OTP table, WhatsApp setup, Maps settings, auth model updates (migration prompt 10) |
| 10 | `Scrapwale_Vendor_App_Flutter_Prompts.md` | 15 prompts (0–14) for the Vendor App |
| 11 | `Scrapwale_Customer_App_Flutter_Prompts.md` | 14 prompts (0–13) for the Customer App |

---

## 3. Decisions locked in

**Pricing and fees**
- Scrap has Categories → Sub-types.
- Prices form a matrix: **Default + per-city overrides × Household/Industry bands**. Lookup order is exact city, then Default, then flagged "unpriced" (never silently ₹0).
- Vendors set their own buy prices, visible to **Admin only** (strict RLS, not just hidden in the UI).
- **Customer Fee Rules** (added to what the customer pays) and **Vendor Commission Rules** (deducted from vendor payout) are separate entities and separate screens. Both support flat, percentage, weight-slab and distance-slab types, with category scope, active toggle and effective dates.
- Vendor registration fee and subscription (monthly/quarterly/half-yearly/annual) are each Free / Compulsory / Optional, set by Admin.

**Wallet**
- Floor is **-₹100**, a platform setting applied to all vendors equally (Household and Industry).
- Any balance below ₹0 **blocks new order matching** until topped up to ≥ ₹0.
- The floor is enforced at the database level, not only in app code.
- Admin can adjust balances manually with a required reason.

**Coupons**
- One coupon entity, scoped by audience, applies-to type and category scope (Household/Industry/Both).
- Vendor coupons: Subscription, Registration Fee, Wallet Load (a bonus on top of the amount loaded).
- Customer coupons: Category Earning Boost, Fee Discount, New User Bonus.
- New User Bonus is auto-applied, set by Admin with amount/offer, active toggle and date range.
- **Referral is descoped for now** and can be added later as another `applies_to` type.

**Ratings**
- Only after an order is **Completed**, one rating per direction per order, 5 admin-editable parameters each way.
- Overall score is derived from the five. Hidden ratings still count toward the average, but their comments are suppressed.

**Auth and access**
- CRM staff: email + password only; Vendor/Customer methods can never grant CRM access.
- Vendors and Customers: Google and WhatsApp Cloud API OTP (6-digit, hashed, expiring, attempt-limited).
- Roles are **data, not code**: `roles`, `user_roles`, `role_permissions`.
- WhatsApp credentials and Maps API keys are secrets (Vault-backed, admin-only RLS). Maps uses separate Web/Android/iOS keys.

**CRM UX rules**
- Every create/edit is a **dedicated page**, not a popup. Dialogs are for delete confirmation and single-click toggles only.
- Compact density: 13px body, 36–40px table rows, 32px buttons, 16px max section gaps.

---

## 4. What supersedes what

- **PRD v1.0** assumed Google-only sign-in and a fixed four-role model. Both are superseded by doc #9.
- **Pricing and Fee Rules prompts** in docs #2/#3 are replaced by doc #4. Lovable Prompt 5 and 6 map to Claude Code Prompt 6 and 7.
- **The earlier hardcoded RBAC prompt** (Lovable 12 / Claude Code 3) is superseded by the data-driven roles in doc #9.
- **Vendor App Prompt 2** (auth) needs the WhatsApp OTP addition described in doc #9, section C. The Customer App already includes it.

---

## 5. Recommended build order

1. **Database**: run migration prompts 1–9, then prompt 10 from doc #9 (roles, OTP, WhatsApp/Maps settings, auth triggers). Review every generated migration before applying.
2. **Admin CRM**: Claude Code sequence (or Lovable), applying docs #4, #5, #6 and #9 in place of the prompts they supersede. Run the UI density pass (doc #7) last.
3. **Edge Functions**: matching engine (including wallet ≥ 0 check), WhatsApp webhook + OTP verification, pricing/fee resolution, FCM fan-out. These are referenced throughout but have **no dedicated prompt yet**.
4. **Vendor App**, then **Customer App**.
5. **Landing website**: not yet specced.

---

## 6. Open items

| Item | Why it matters |
|---|---|
| ~~Confirm Customer App name/package~~ Done: `The Scrapwale` / `com.ameetpandey.thescrapwale` | Locked 2026-11-12 |
| Payment gateway (Razorpay/PayU/Cashfree) not chosen | Blocks real Wallet Load, Subscription and Registration payments in both CRM and Vendor App |
| WhatsApp credentials pending: WABA ID, Phone Number ID, permanent access token | Needed to configure the WhatsApp Setup screen for real |
| Webhook URL doesn't exist until the Edge Function is deployed | The CRM screen displays it live once deployed |
| Webhook verify token `12345678` is weak | Fine for sandbox testing; rotate before production |
| ~~Customer ↔ vendor money settlement~~ Settled 2026-11-12: vendor pays customer in cash or UPI; Scrapwale takes no part | Locked |
| Address privacy timing (before or after vendor accepts) | Affects offer card content |
| Dispute workflow for weight/price disagreements | No spec yet |
| One vendor account with multiple shops | Currently one account per shop |
| Commission/fees varying by city | Currently city variance applies to scrap prices only |
| Shared Flutter package for OTP, address picker, rating UI, theme | Cheaper to decide before both apps are deep in build |
| Customer-side wallet | Not in scope; would extend the vendor wallet pattern |
| Landing website spec | Not started |

---

## 7. How to use the prompt files

- Paste prompts **one at a time**, in order, and confirm each builds and applies cleanly before the next.
- For Claude Code/Antigravity, keep the `CONVENTIONS.md` that Prompt 0 creates and re-open it at the start of each new session.
- No prompt contains SQL or table definitions. The agent designs the schema from the requirements, and you review the migrations before applying.
