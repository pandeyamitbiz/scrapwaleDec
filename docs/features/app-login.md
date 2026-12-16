# App login (WhatsApp OTP)
Status 2026-12-16: written, NOT deployed, no live code sent. Backend database tests not run (no local Postgres).
- Backend: `backend/src/appAuth.ts` (routes `/v1/auth/*`, `requireApp()`), `notify.ts` (send log, STOP), migration `003_app_auth.sql`, tests `test/appAuth.test.ts`.
- Limits: code 5 min, 5 tries, resend 30 s, 3 per number per 10 min and 10 a day, 30 per IP (100 a day), 5 per device, `OTP_DAILY_CAP` 500. Access 15 min, refresh 60 days, rotating.
- Env (all optional): `APP_AUTH_SECRET` (else derived from SESSION_SECRET), `DEV_FIXED_OTP` (ignored in production), `APP_REVIEW_PHONE` + `APP_REVIEW_OTP` (store reviewer, off).
- Apps: `lib/data/auth_api.dart` (tokens in secure storage); `--dart-define=API_URL=...`, default https://api.scrapwale.tech. Tests override `authRepoProvider` with `MockAuthRepository`.
- Chosen: Google button removed from the customer app; consent tick boxes added (not in the prototype).
- Deploy: `deploy/server/deploy.sh`, then `30-migrate.sh`. Install new app builds only after that.
- Not done: marketing toggle in Account settings (endpoint `/v1/auth/consent` exists), account deletion endpoint.
