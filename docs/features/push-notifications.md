# Push and in-app notifications (backend core)

Plan: `plans/firebase-notifications.md` (branch `plan-notifications`). Status: backend + CRM key upload built on branch `notifications-backend`; **not deployed, DB tests not run** (no PostgreSQL on the dev PC). Apps not built yet.

## What exists
- Migration `018_notifications.sql`: `device_tokens`, `notifications` (inbox, en+hi text, dedupe per user), `push_outbox`.
- `backend/src/notifications/`: `emit.ts` (event texts en/hi, `emit`/`emitSafe`, order/vendor helpers), `fcm.ts` (FCM HTTP v1 with no SDK, service account from `app_secrets` name `fcm_service_account`, reloaded every 60 s), `sender.ts` (worker tick every 2 s, skip-locked claim, backoff 15 s/1 m/5 m/30 m, 5 tries, dead tokens revoked, nightly-ish cleanup), `routes.ts`.
- API (customer and vendor, same code): `POST /v1/{app}/devices`, `DELETE /v1/{app}/devices/:deviceId`, `GET /v1/{app}/notifications?after&before&limit&lang`, `GET .../unread-count`, `POST .../read {ids|all}`, `POST .../ack {ids}`.
- Hooks: offer sent, accepted (auto or admin), offer expired, enroute/arrived/verifying/completed, vendor released, no vendor, customer cancel (to vendors), admin assign (to vendor), KYC approved/rejected.
- CRM Settings: "Push notifications (Firebase)" card uploads the key, shows status, sends a test to a phone. RPC `notifications.status`, `notifications.testPush`.

## Rules and gotchas
- New offers are sent **data-only, high priority** (app draws the loud offer screen); other events carry a visible notification. Channel ids the apps must create: `new_orders`, `order_updates`, `account`.
- Lock-screen text has no phones, addresses or amounts.
- `emitSafe` uses a savepoint so a notification failure never rolls back an order change.
- Nothing is sent until a service account is uploaded; rows older than a day are dropped.
- Hindi text needs a native read before release.

## Not built yet (see plan)
subscription-expiry reminders, preferences and quiet hours, WhatsApp fallback for unanswered offers, both Flutter apps (Firebase init, channels, centre UI, Android 13 permission).

## Run
`cd backend && npm test` (needs PostgreSQL). `test/fcm.test.ts` runs without a database.

## Vendor app (built on branch `notifications-backend`)
- `lib/data/push_service.dart` (Firebase init, channels `new_orders`/`order_updates`/`account`, loud looping ringtone `res/raw/new_order.wav`, token register/refresh, foreground/background/tap handling), `lib/data/inbox.dart` + `features/inbox/inbox_screen.dart` (inbox at `/inbox`, bell badge on Home, mark read, pull to refresh).
- Permission prompt is asked when the vendor first goes Online (explains first). Signing out deletes the device token on the server.
- Offers arrive as data-only high priority; `HomeController.pollNow()` shows the offer card at once when the app is open.
- `google-services.json` is gitignored; each dev machine/CI needs it in `apps/vendor/android/app/`.
- `flutter_local_notifications` is pinned to ^20: v23 needs compileSdk 37, which Android Gradle plugin 9.1.0 here does not support. Revisit when AGP is upgraded.
- Not done: full-screen offer over the lock screen (Play only allows that permission for calls and alarms), on-device test, customer app.

## Customer app (built on branch `notifications-backend`)
- Same files as the vendor app, without the loud offer ringtone: `lib/data/push_service.dart`, `lib/data/inbox.dart`, `lib/features/inbox/inbox_screen.dart` (route `/inbox`), bell with unread badge on Home, orders refresh when a push arrives while the app is open and on resume.
- Notification permission is asked right after the first pickup is booked (`pickup_screen.dart`). Tapping a notification opens `/track/<orderId>`. Sign-out deletes the device token on the server.
- Channels: `order_updates` (high), `account`. Same `flutter_local_notifications ^20` pin and `google-services.json` rule as the vendor app. Release APK builds; not tested on a device.

## CRM live bell (built on branch `notifications-backend`)
- Migration `019_crm_alert.sql` adds `orders.crm_alerted_at` (one alert per order; existing waiting orders are marked so they do not all ring on deploy).
- `backend/src/notifications/adminStream.ts`: SSE at `GET /v1/admin/stream` (cookie auth, needs `orders.view`, ends after 10 minutes so the browser reconnects and re-checks the session, heartbeat 25 s) and `alertCrmNoVendor()` (tick every 5 s in `server.ts`). RPC `alerts.list` returns the orders waiting for a hand-picked vendor.
- CRM: `components/AlertBell.tsx` in the header: count badge, list linking to the order, toast with "Assign now", beep (unlocked by the first click on the page; Sound toggle saved in the browser), live/reconnecting dot, tab title shows the count, polls every 20 s when the stream is down. The Orders nav badge refreshes on each alert.
- **Deploy needs the new `deploy/Caddyfile`** (`flush_interval -1` on the API site) or the events arrive late. In-process hub: with more than one API process, move `alertCrmNoVendor` and the hub behind `LISTEN/NOTIFY`.
- Alerts are for unassigned orders only (Amit's decision); the existing WhatsApp alert to the admin number is unchanged.
