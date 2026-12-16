# Vendor app on real APIs

Status: backend and CRM deployed 2026-12-16; apps not rebuilt. Database tests never run (no Postgres).

- API: `backend/src/vendor/` under `/v1/vendor/*`, migration `010_vendor_api.sql`. Auth is `requireApp('vendor')`; a vendor row is created at onboarding submit.
- App: `apps/vendor/lib/data/api_repositories.dart` implements every repository; mocks stay for tests (`test/mocks.dart`).
- Weighing uses our zone rate, never the vendor's list or a rate sent by the phone. Lapsed plans cannot go online or accept, but can finish.
- Uploads go to `UPLOAD_DIR` (default `./uploads`); it must be writable on the VPS.
- Live: migrations 003, 010, 011 applied; rollback copy in /root/rollback on the server.
- Plan payments: Razorpay web checkout (`src/payments.ts`, `src/razorpay.ts`, migration 011), mode from `RAZORPAY_MODE` (default test). Keys go on the server with `deploy/server/70-razorpay-env.sh`. Test payments extend real plans.
- Not built: push (app polls while online), GPS/map sign-up (pincode picked from our list), CRM view of pickup photos, support replies.
- `+91 90000 00000` support number in `core/launch/launcher.dart` is a placeholder.
