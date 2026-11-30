# Scrapwale Customer App — Flutter Build Prompt Sequence

**App name (confirmed):** The Scrapwale
**Package name (confirmed):** `com.ameetpandey.thescrapwale`

Same tool target and style as the Vendor App sequence: written for a coding agent (Claude Code, Antigravity) working directly in the repo. Paste in order, one at a time. This targets the **Customer App only**, talks to the Scrapwale API (`https://api.thescrapwale.com/v1`) through the generated Dart client, not to the database directly.

> **Update 2026-11-12 (read first).** This file predates three decisions. (1) **No Supabase:** the backend is plain PostgreSQL + our own API; realtime is a WebSocket fed by LISTEN/NOTIFY with event replay; auth is our own (WhatsApp OTP or Google, JWT + refresh token). Read "Supabase", "supabase_flutter" and "Supabase Realtime" below as "API client", "generated API client" and "the app's WebSocket". (2) **Money:** the vendor pays the customer for scrap in cash or UPI; the customer pays no fees, so remove fee lines and the coupon field from Request Pickup (coupons deferred). (3) **Design:** build only from `docs/design-system.md`, and follow the S01 to S34 screen map (value before sign-up, sign-in at booking, permissions last, delete account at S34, "no vendor nearby" state). Tables, endpoints and flows are in `docs/BACKEND_SPEC.md` v2 and `docs/ARCHITECTURE.md` v2. Where a prompt below conflicts, those documents win.

Auth is built the same way from the start here as it ended up in the Vendor App — Google **and** WhatsApp OTP both available from Prompt 2, not bolted on later.

---

## Prompt 0 — Architecture, Conventions & Project Setup

Initialize a new Flutter app for Scrapwale (Customer).

**Project identity:**
- App name: `The Scrapwale`
- Android `applicationId`: `com.ameetpandey.thescrapwale` (Android only for v1; no iOS)

**Stack — identical to the Vendor App, for consistency across both codebases:**
- Flutter (latest stable), null-safe.
- Riverpod (with code generation) for all app/server state.
- `go_router`, typed routes.
- `scrapwale_api_client` (generated from `api/openapi.yaml`) plus `web_socket_channel` for auth, data, files and realtime.
- Firebase Messaging + local notifications.
- `geolocator` + `google_maps_flutter` for addresses, precise location, and live order tracking.
- `image_picker` (Industry KYC document uploads).
- `flutter_localizations` + `easy_localization` — Hindi and English, runtime-switchable.
- `cached_network_image`, `flutter_animate`, `shimmer`.

**Folder structure** — same shape as the Vendor App:
```
lib/
  app/
  core/
    widgets/
    theme/
    utils/
  features/
    onboarding/
    auth/
    profile_setup/        household/industry profile creation & switching
    kyc/                   industry-only KYC
    dashboard/
    request_pickup/        new order flow
    order_tracking/        live status for an active order
    orders/                 history, scheduled pickups
    addresses/
    coupons/
    ratings/
    notifications/
    profile/
```

**Conventions — write to `CONVENTIONS.md`, same standard as the Vendor App:**
- Feature-isolated code, shared visuals only in `core/widgets`.
- No direct network calls inside widgets — always repository + provider.
- Every data-loading screen has loading (shimmer), empty, and error states.
- Design tokens via theme extensions, never hardcoded values in feature widgets.
- Same premium-and-smooth bar as the Vendor App: deliberate transitions, haptic feedback on key moments (order placed, order completed, rating submitted), no layout jumps.

**Reuse note:** if the Vendor App's `core/theme` and a handful of `core/widgets` (buttons, chips, status colors, OTP input) are extractable into a small shared package, that's worth doing now rather than re-implementing identically twice — flag this as a setup decision rather than skip it silently.

Confirm the app boots to a blank themed shell before continuing.

---

## Prompt 1 — Design System & Splash Screen

Same brand as the Vendor App and the Admin CRM — Primary Green `#22B24C`, Deep Teal `#0F3D46`, Accent Blue `#4C6EF5`. Build (or import, if the shared-package route from Prompt 0 was taken) the same token set: typography scale, spacing scale, `PrimaryButton`/`SecondaryButton`/`StatusChip`/`AppCard`/`EmptyStateView`/`ErrorStateView`/`LoadingShimmer`/`AppLogo`.

**Splash screen:**
- Same animated brand moment as the Vendor App, silently checking auth state and routing to: Onboarding (first launch) → Login (session expired) → Profile Setup (logged in, no Household/Industry profile created yet) → Dashboard (logged in, profile exists).

---

## Prompt 2 — Onboarding & Authentication

**Onboarding (first launch only):**
- 3–4 panels on the customer value proposition (get your scrap picked up in minutes, fair transparent pricing, schedule for later) with skip, ending in a language choice (Hindi/English) applied immediately.

**Authentication — both methods from day one:**
- Auth screen: **Continue with Google** and **Continue with WhatsApp**, same visual weight, no method treated as secondary.
- WhatsApp path: phone entry → 6-box OTP screen (auto-advance, paste support, resend timer, attempt-limit messaging) reading against the `otp_verifications` table — build this to the same spec as the Vendor App's OTP screen so the experience is identical across both apps.
- After first-ever sign-in (either method), proceed to Profile Setup (Prompt 3) rather than straight to the Dashboard — a brand-new account has no Household/Industry profile yet.
- Returning customers skip straight to Dashboard via the splash screen's routing logic.

---

## Prompt 3 — Profile Setup & Dual Profile Handling

This is the customer-side equivalent of the Vendor App's category selection, but with more structure since Household and Industry are genuinely separate profiles that coexist and switch, not just a tag.

**First-time setup:**
- After auth, ask: "What are you selling scrap as?" — Household or Industry (can add the other later from Settings). Selecting Household needs only basic details (name, phone already known) and goes straight to Dashboard. Selecting Industry proceeds into KYC (Prompt 4) before reaching Dashboard.

**Profile switcher (persistent, once more than one profile exists):**
- A clear switcher (e.g. a top segmented control or a profile-picker sheet) between Household and Industry contexts. Switching changes which order history, saved addresses, and active order the rest of the app shows — these must never blend between the two. Make the currently-active profile visually obvious at all times (e.g. a persistent small badge/chip near the top bar), since placing an order happens inside whichever profile is active and that's a genuinely consequential choice, not a cosmetic one.
- Adding the second profile later (from Settings, Prompt 11) re-enters this same setup flow for just the missing profile type.

---

## Prompt 4 — Industry KYC

Only reached if Industry was selected (now or later). Keep it lighter than the Vendor App's KYC — fewer steps, no shop/radius concepts.

- Business name, GST number, PAN number, business address (map picker, same precise-location pattern as the rest of the app), GST certificate and PAN card uploads.
- Submit → Pending Review state (clear messaging, similar tone to the Vendor App's pending screen) → Approved unlocks Industry-category order placement; Rejected shows the reason and a resubmit path pre-filled with existing entries.
- Household-side ordering is never blocked by a pending/rejected Industry KYC — the two profiles' capabilities are independent, exactly as designed in the Admin CRM.

---

## Prompt 5 — Dashboard (Home)

- Top: greeting, current active profile chip (Household/Industry), a prominent **primary CTA** to Request Pickup — this is the single most important action on the screen, treat it accordingly (size, placement, visual weight).
- If there's an order currently in progress (any status short of Completed/Cancelled), show it prominently at the top with a live status chip and a tap-through into Order Tracking (Prompt 7) — a customer with an active pickup should never have to dig for it.
- Saved addresses quick-access, recent order history preview (2–3 most recent, scoped to the active profile), and an offers/coupons banner when a relevant active coupon exists for this profile's category.

---

## Prompt 6 — Request Pickup (New Order)

The core conversion flow — make it feel fast, not like a long form.

- **Scrap selection:** category → sub-type(s), each with an estimated quantity input. Multi-select across categories should feel natural, not like repeating a form per item.
- **Address:** saved address picker or a new-address flow (map picker with search, draggable pin, precise-location request) — same pattern as the Vendor App's shop-location picker for visual consistency.
- **Timing:** Now or Schedule (date + time-slot picker, respecting the platform's configured slot granularity).
- **Live price estimate:** as scrap items and address are selected, show a running estimate resolved from the city + customer-category price matrix (this is why address comes before this step matters — the estimate depends on which city the address falls in), plus any applicable customer fees, minus any active category-earning-boost coupon or a valid entered fee-discount code, ending in a clear estimated total. Make this update live as inputs change, not only after a final "calculate" tap.
- **Coupon code field:** optional, validates and shows the resulting adjustment before the customer confirms — same auto-apply awareness as the Vendor App's coupon fields (if a New User Bonus auto-applies, show that too, clearly labeled as an automatic bonus rather than something they had to enter).
- **Confirm:** creates the order, transitions straight into Order Tracking (Prompt 7).

For Industry-category orders, gate this flow behind Industry KYC approval (Prompt 4) — if not yet approved, show a clear explanation and a path back into KYC rather than a disabled button with no context.

---

## Prompt 7 — Live Order Tracking

- A dedicated screen for the current order's journey: Searching Vendor → Vendor Assigned → Vendor Enroute → Arrived → Verifying → Completed, mirrored visually as a stepper (same spirit as the Admin CRM's order-detail stepper, adapted for a mobile, customer-facing tone).
- **Searching Vendor:** a clear "finding a vendor near you" state — this can take a little while, so it needs its own reassuring waiting UI, not just a spinner.
- **Vendor Assigned onward:** show the vendor's shop name, a distance/ETA indicator, and — once Enroute — a live map with the vendor's approximate position if that data's available, similar in spirit to a ride-hailing tracking screen.
- **Verifying:** once the vendor submits weight/photos, show the computed line items and running total live as they resolve, not just a static "please wait."
- **Cancel:** available while the order hasn't progressed past Vendor Assigned (or per whatever cancellation window the platform settings define), with a confirmation step and any cancellation-fee warning surfaced clearly before the customer confirms.
- Realtime updates via the app's WebSocket (send `last_event_id` on connect; the server replays missed events); push notification handling for status changes that arrive while the app is backgrounded, deep-linking back into this exact screen.

---

## Prompt 8 — Order Completion, Price Breakdown & Rate Vendor

- Once Completed, show a clear final summary: photos submitted by the vendor, per-item weight and computed price, fees applied, any coupon adjustment, and the final total — laid out so the customer can actually verify it matches what they expected, not just a single number.
- Immediately (but not forcibly blocking navigation) prompt the customer to rate the vendor — 5 parameters, pulling the current parameter labels from the same config the Admin CRM manages, plus an optional comment. Make this feel like a natural, quick next step, similar tone to the Vendor App's post-completion rating prompt for consistency across both apps.

---

## Prompt 9 — Order History & Scheduled Pickups

- `/orders`, scoped to the currently active profile (Household orders and Industry orders never mixed in one list): tabs for Upcoming (includes scheduled future pickups), Completed, Cancelled.
- Each row: scrap category, status chip, date, amount (once known). Tapping a completed order reopens the same summary view from Prompt 8, read-only. Tapping an upcoming scheduled order allows reschedule/cancel within the platform's configured cutoff.

---

## Prompt 10 — Saved Addresses

- A dedicated addresses list (per profile, since Household and Industry addresses shouldn't mix) with add/edit/delete, a default-address toggle, and the same map-picker-with-precise-location pattern used in Request Pickup and Industry KYC — build this once as a reusable flow, don't re-implement the picker three separate times across the app.

---

## Prompt 11 — Coupons & Offers, Ratings, Profile/Settings

**Coupons & Offers:**
- A discovery screen listing currently active coupons relevant to the active profile's category (category-earning boosts, fee discounts, and — if a New User Bonus is currently active and not yet used — a clear callout of that too). Codes can also be entered directly in Request Pickup (Prompt 6); this screen is for browsing, not the only entry point.

**Ratings received:**
- If customers accumulate a rating from vendors (per the mutual ratings system), show the aggregate and 5-parameter breakdown here, same pattern as the Vendor App's Ratings tab.

**Profile/Settings:**
- Manage both profiles (edit Household details, edit Industry business details/KYC status, add the missing profile type if not yet created), language toggle (live switch), notification preferences, logout, support/help contact, app version.

---

## Prompt 12 — Notifications

- In-app list (order status changes, KYC decisions, coupon offers, subscription/wallet content doesn't apply here — this list is customer-relevant events only), read/unread state, deep-linking into the relevant screen.
- Confirm push handling across foreground/background/terminated states, same diligence as the Vendor App.

---

## Prompt 13 — Performance, Motion & Final Polish Pass

Same discipline as the Vendor App's closing prompt:
- Loading/empty/error state audit across every screen.
- Transition and micro-interaction consistency, especially between the two apps if a person could plausibly compare them side by side (a Household customer might also be a vendor on a different account) — matching feel matters for brand trust.
- Haptic feedback on the moments that matter (order confirmed, rating submitted), not overused elsewhere.
- Both languages rendering correctly, no overflow on longer Hindi strings.
- Image loading/caching for vendor-submitted verification photos and any KYC document previews, with shimmer placeholders.
- Cold-start time from splash to first interactive screen.

---

### Notes for you (not part of the prompts)
- Confirm the app name/package assumption at the top before this gets built — easy to change now, mildly annoying to rename after the project's scaffolded.
- The address-picker, OTP screen, and rating-parameter UI are all things this app and the Vendor App need nearly identically — worth deciding now (per the Prompt 0 reuse note) whether that's a shared Flutter package or just "build it twice, carefully kept in sync," since that choice gets more expensive to change the further into both builds you get.
- This sequence assumes customer payouts happen without a customer-side wallet (money settles at pickup per whatever payment mode gets decided, same open item flagged back in the original PRD) — if you decide customers should have a wallet too, that's a fairly direct extension of the Vendor Wallet pattern already built, just flag it and I'll spec it the same way.
