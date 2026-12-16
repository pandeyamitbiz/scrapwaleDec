# Plan: WhatsApp login, vendor documents, manual approval

Status: planning only, no code. Written 2026-12-16. Builds on docs/BACKEND_SPEC.md (auth section, `otp_challenges`, jobs queue), the existing `vendors` / `vendor_kyc_docs` tables and the CRM Vendors page (`vendors.decideKyc`, `reviewDoc`, `openDoc`).

## 1. What exists today
- Spec already says: `POST /auth/otp/request` and `/verify`, hashed codes in `otp_challenges`, WhatsApp job (no SMS; WhatsApp is the only channel), rotating refresh tokens, review account with fixed OTP.
- Backend has only staff login (password + TOTP). No vendor or customer API, no file storage, no WhatsApp sender yet.
- Vendor table has `kyc` (Pending / Approved / Rejected), `kyc_reason`, `gstin`, and `vendor_kyc_docs` with per-file review (ok / needs new photo). Admin can approve, reject, withdraw, suspend. Matching already requires `kyc = Approved`.
- Vendor app already has `Serve` (Household / Industry / Both), shop photo, GST for non-household.

## 2. Vendor types (my inference, please confirm)
| Type | Who | Serves |
|---|---|---|
| **Individual** (kabadiwala / sole trader) | Person with a cart, e-rickshaw or small shop, no GST | Household only |
| **Business** (registered dealer, firm, recycler) | Has GSTIN or company/shop registration | Household and Industry (B2B) |

Industry customers need GST invoices, so only Business vendors may take Industry orders. This replaces the free `Serve` choice: Individual can only be Household; Business can be Household, Industry or Both.

## 3. Documents
Mandatory means approval is blocked until each file is uploaded and marked OK by admin.

| Document | Individual | Business | Why |
|---|---|---|---|
| Selfie / owner photo | Required | Required | Confirms the person at the door |
| Government photo ID (Aadhaar masked or Voter ID / Driving licence) | Required | Required (owner or proprietor) | Identity |
| PAN card | Optional | Required | Tax and payout identity, needed for invoices |
| Shop or vehicle photo (shop front, cart or vehicle with plate) | Required | Required (shop or godown front) | Proves a real operation |
| GST certificate (GSTIN typed and file) | Not asked | Required for Industry or Both; optional for Household only | Industry invoicing |
| Business proof (Udyam, shop and establishment licence, trade licence, or firm registration) | Not asked | Required (one of them) | Legal existence |
| Weighing scale photo | Optional | Optional | Trust signal, not a gate |
| Pollution control / e-waste authorisation | Not asked | Required only if the vendor picks e-waste or hazardous categories (assumed, unconfirmed) | Legal for e-waste handling (CPCB authorised dismantler/recycler) |
| Bank or UPI ID (typed, no file) | Required | Required | Customers pay vendor directly, but admin needs a payout contact for refunds and subscription disputes. Open question below. |

Rules: JPG, PNG or PDF, up to 5 MB, photos compressed on the phone. Aadhaar: ask for a masked copy or only the last 4 digits file; never store the full number as text. Retention: delete files 90 days after rejection or account closure; keep audit of every view (already built).

## 4. WhatsApp login flow (customer and vendor apps)
1. User enters mobile number (+91), picks language, ticks consent ("I agree to terms and to receive account messages on WhatsApp").
2. `POST /auth/otp/request {phone, purpose: login, app: customer|vendor, language}`. Server rate-limits, creates a 6-digit code (5 min expiry, max 5 attempts), stores only the hash, queues a `send_whatsapp` job.
3. Worker sends the Meta **Authentication template** (see section 6) through WhatsApp Cloud API. If Meta returns "not on WhatsApp" or a send failure, or there is no delivery status in 20 s, the app shows "Resend code" (limited by the rate limits) and, for numbers not on WhatsApp, a clear message to use a WhatsApp number. There is no SMS channel.
4. `POST /auth/otp/verify {phone, code}`. Success creates the `users` row if new, returns access JWT (15 min) plus rotating refresh token. The response says `role` (customer / vendor) and, for vendors, `onboarding_state`.
5. Same number can hold a customer and a vendor account only if the apps are separate (they are). The `users.phone` is unique; app access is decided by which profile row exists.
6. Apple/Google reviewer account: fixed OTP behind a setting, off by default (already in spec).
7. Google sign-in stays in the spec as optional; I recommend dropping it for v1 since WhatsApp covers the audience.

Optional later: Meta "one-tap / zero-tap autofill" on Android needs the app signature hash. The template button supports it, so we can request it from day one.

## 5. Vendor onboarding and manual approval
States on `vendors.onboarding_state` (new) plus existing `kyc`:
`Draft` (profile started) → `Submitted` (all required docs uploaded, vendor tapped Submit) → `Pending` review → `Approved` | `Rejected` (with reason, vendor can fix and resubmit) → optionally `Suspended`.

Flow:
1. Vendor logs in by WhatsApp, chooses type, fills shop, categories, service pincodes, price list (existing screens).
2. Uploads documents per section 3. Each upload goes to `POST /files` and is linked to the vendor KYC row.
3. Vendor taps Submit. Server checks the required list for their type, sets `Pending`, writes audit, sends WhatsApp "we received your documents" (utility template) and an ops email or CRM badge to admin.
4. Admin (permission `vendors.kyc`) opens the vendor in CRM, views each file (every view is audited), marks each OK or "needs new photo" with a note, then Approves or Rejects. Approve only enabled when all required docs are OK. Existing handlers already enforce this.
5. Vendor receives a WhatsApp utility message ("approved, you can go online" or "action needed: <reason>") and a push. A rejected vendor can re-upload only the flagged documents and resubmit.
6. Until `Approved` the vendor can log in, edit profile and see status, but cannot go online or receive offers. Approved vendors also need an active subscription or trial to receive orders (existing rule).
7. SLA: target 24 working hours; CRM already sorts longest-waiting first. Add a reminder job if a vendor waits over 48 h.
8. Re-verification: if a vendor changes shop name, GSTIN or ID, status drops back to `Pending` for that field only (open question whether to enforce in v1).

## 6. WhatsApp Cloud API requirements
- Setup: Meta Business account, verified business (needed for higher limits and display name), a dedicated phone number not already on WhatsApp, WhatsApp Business Account, permanent System User token (stored in root-only env file, never in git), phone number ID, webhook URL `https://api.scrapwale.tech/webhooks/whatsapp` with a strong verify token (rotate the weak `12345678` one) and app-secret signature check on every POST.
- Templates (each in English and Hindi, submitted for Meta approval, lead time about 1 to 3 days):
  | Template | Category | Use |
  |---|---|---|
  | `login_otp` | Authentication | Code plus copy-code button; fixed Meta body, 10 min or less expiry text |
  | `vendor_docs_received` | Utility | Confirmation after submit |
  | `vendor_approved` | Utility | Account approved |
  | `vendor_action_needed` | Utility | Rejected or file needs new photo, includes reason variable |
  | `vendor_subscription_reminder` | Utility | Later, with subscription work |
  Order and offer messages are a separate plan.
- Consent: store `whatsapp_consent_at`, text version and source (app screen) on `users`. WhatsApp opt-in is required for non-authentication messages. Provide opt-out ("STOP" reply handled in webhook flips consent off; authentication codes still allowed because the user requested them). Marketing: separate, unticked-by-default opt-in checkbox at signup and a toggle in Account settings (`marketing_consent_at`, source, version). Marketing templates (offers, vendor subscription coupons, re-engagement) are category Marketing, only sent to users with marketing consent, billed at Meta's higher marketing rate, with a "Stop promotions" quick-reply button on each. Account updates (approval, rejection, order status, subscription reminders) are Utility templates sent under the account/transaction consent. Meta may throttle marketing sends per user, so add a frequency cap (e.g. max 2 a week) in the worker and an admin campaign screen (template, audience filter, schedule, test send).
- Costs: authentication and utility messages are billed per message by Meta (India rates apply, check current price list); utility messages sent inside the 24 h customer-service window are free. Budget per verified login roughly one authentication message. Set a daily send cap and alert.
- Quality: low delivery or high block rate lowers messaging limits. Keep rate limits on OTP request (per phone 3 per 10 min, per IP, per device) to avoid pumping abuse.
- Webhook handling: delivery statuses (sent, delivered, read, failed with error code) update `notification_log`; failed code 131026 (not on WhatsApp) marks the number as not on WhatsApp so the app tells the user to use a WhatsApp number.
- Dev: use Meta test number and sandbox recipients first (spec already says so).

## 7. Database changes (migration 003)
- `users` (new table, per spec): id, phone unique, status, language, whatsapp_consent_at, consent_version, created_at.
- `otp_challenges`: id, phone, code_hash, purpose, channel, expires_at, attempts, ip, device_id, created_at, consumed_at.
- `refresh_tokens`: id, user_id, token_hash, device_id, expires_at, revoked_at, replaced_by.
- `vendors`: add `user_id`, `vendor_type` (Individual / Business), `onboarding_state`, `submitted_at`, `decided_by`, `decided_at`; keep `kyc` and `kyc_reason`.
- `vendor_kyc_docs`: add `file_id`, `required boolean`, `version` (so resubmits keep history); `kind` becomes a fixed enum: `selfie, id_proof, pan, shop_photo, gst_cert, business_proof, scale_photo, ewaste_auth`.
- `vendor_kyc_requirements` (config): vendor_type, kind, required, condition (`always`, `serves_industry`, `ecategory`), editable by admin so rules can change without a release.
- `files`: id, owner, purpose, path, size, content_type, checksum (per spec), stored privately on the VPS disk behind signed short-lived URLs.
- `notification_log` and `jobs` per spec. Add `vendor_bank` (upi_id, account name, verified flag) if bank is kept.

## 8. API endpoints
Public/auth: `POST /auth/otp/request`, `POST /auth/otp/verify`, `POST /auth/refresh`, `POST /auth/logout`, `POST /webhooks/whatsapp` (GET handshake and POST statuses).
Vendor: `GET /vendor/status` (state, per-doc review, reason), `PUT /vendor/profile` (type, shop, owner, GSTIN), `GET /vendor/kyc/requirements`, `POST /files`, `PUT /vendor/kyc/{kind}` (attach file id), `POST /vendor/kyc/submit`, plus existing onboarding calls (`categories`, `prices`, `service-area`).
Admin (existing RPC style, `POST /v1/admin/rpc/<ns.method>`): reuse `vendors.decideKyc`, `vendors.reviewDoc`, `vendors.openDoc`; add `vendors.kycRequirements.list/save`, `vendors.requestChanges` (sets Rejected-with-fields and queues WhatsApp), `vendors.resendNotice`.

## 9. Admin CRM screens
- Vendors list: filter by type, onboarding state; "Waiting X h" badge (exists) with red after 48 h.
- Vendor detail: type badge, checklist of required docs with preview, OK / needs new photo buttons, note, Approve and Reject buttons (Approve disabled until all required are OK), history timeline from audit log, "Resend WhatsApp" button.
- Settings, "Verification rules": table of document requirements per type (section 7 config).
- Templates page: add the five WhatsApp templates (Meta template name, language, status Approved/Pending, variables), edit text only after Meta approval.
- Dashboard: KYC pending count and oldest wait (count exists).
- Role: reuse `vendors.kyc` permission; limit file viewing to that role.

## 10. Delivery order
1. Meta setup and template submission (start now, approval takes days and blocks everything).
2. Backend: users, OTP, refresh tokens, rate limits, WhatsApp sender job, webhook, marketing consent and frequency cap.
3. Backend: `files` storage, vendor profile and KYC endpoints, requirements config, submit and notice jobs.
4. CRM changes (section 9).
5. Wire Flutter vendor app login and document screens; customer app login.
6. Tests: OTP expiry, attempts and rate limits, webhook signature, document gating by type, approval blocked when docs not OK, matching ignores non-approved.

## 11. Decisions (Amit, 2026-12-16)
- Vendor types are Individual and Business: **confirmed**.
- Amit has a Meta business account and a spare number for the API: **confirmed** (Meta setup step 1 becomes template submission and number registration).
- **No SMS.** WhatsApp Cloud API is the only channel, for authentication, marketing and account updates (confirmed by Amit directly).

## 12. Still open (assumptions in brackets)
1. Which ID is accepted? [Any one of masked Aadhaar, Voter ID or Driving licence]
2. Collect a UPI ID from vendors for refunds and support? [Yes, UPI ID only]
3. Should missing e-waste authorisation block e-waste categories? [Yes for Business only; Individuals cannot pick e-waste]
4. Customers: WhatsApp OTP only, no documents, except Industry customers who already need GST and PAN? [Yes]
5. Re-review only the changed field when a vendor edits GSTIN, ID or shop name? [Yes, vendor stays online]
6. Admin campaign screen for marketing sends: build in v1 or later? [Later; v1 only has the templates and consent flags]
