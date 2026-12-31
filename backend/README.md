# Scrapwale backend (admin API)

Node 22, Fastify, plain PostgreSQL 16. No Supabase. Serves the admin CRM today; the customer and vendor APIs will be added to the same service and reuse `src/matching.ts` and `redeemCoupon`.

## Run it locally
```
createdb scrapwale
export DATABASE_URL=postgres://localhost:5432/scrapwale DEV_FIXED_TOTP=123456
npm install
npm run seed       # demo data; wipes the database; refuses to run when NODE_ENV=production
npm run dev        # API on http://localhost:8787 (applies new migrations on start)
```
Then in `admin-crm/`: `npm install && npm run dev` (http://localhost:5174). Sign in as `admin@scrapwale.test` / `admin123`. On first sign-in the page shows an authenticator key to add; in dev the code `123456` also works because of `DEV_FIXED_TOTP` (ignored in production).
Other demo users: `ops@`, `kyc@`, `finance@`, `marketing@scrapwale.test`, same password.

Tests: `createdb scrapwale_test && npm test` (set `TEST_DATABASE_URL` if the database is not `postgres://postgres@localhost:5433/scrapwale_test`). They truncate that database.

## First real Super Admin (production)
```
BOOTSTRAP_EMAIL=you@yourdomain.com BOOTSTRAP_PASSWORD='a long password' npm run bootstrap
```
Migrations also create the default roles and settings. No demo data is loaded.

## How the API is shaped
- `POST /v1/admin/auth/login`, `/auth/totp`, `/auth/me`, `/auth/logout`. Password (scrypt) then authenticator code. 5 wrong tries lock the account for 15 minutes. The session is an httpOnly cookie (`SameSite=Lax`); every POST must also carry `x-requested-with: scrapwale-admin`, and CORS allows only `ADMIN_ORIGINS`.
- `POST /v1/admin/rpc/<namespace.method>` with `{"args":[...]}`. One method per CRM action, named exactly like the `Repo` interface in `admin-crm/src/data/repo.ts` (for example `orders.assign`). This replaces the per-URL REST list in `docs/ADMIN_API.md`; the rules in that file (permissions read from the database on each call, every write audited in the same transaction, money in paise) all still hold.
- Every call runs in one database transaction. The audit row and the change commit together or not at all.
- Staff permissions come from the database on every call, never from the cookie.

## Matching (src/matching.ts)
1. The order's city must be active. The order is saved first and matched right after, in its own transaction; if matching fails the order stays and the 15 s tick tries again. Zones only set prices.
2. Candidates (`vendorsInRange`, the one place this is decided): shop within `match_radius_km` (default 5, straight line) of the customer's map pin, KYC approved, not suspended, plan Active / Trial / Grace / Free (a lapsed vendor gets no new offers but keeps orders already assigned), online, accepts the segment. Nearest shop first. City, zone and the vendor's service pincodes do not matter here, so a vendor just across a city border gets the order. An admin can also pick any vendor beyond the radius.
3. The nearest `shortlist_size` (default 3) are the shortlist. One vendor who buys ALL items gets the offer (shortlist first).
4. If nobody buys everything, split greedily across up to `max_split_vendors` (default 3): the vendor covering the most uncovered items, nearest on ties.
5. Items nobody covers stay with an admin (`needs_admin`).
6. An offer lasts `offer_timeout_s` (45). Decline or timeout re-plans and never offers the same vendor again. The expiry check runs every 15 s inside the API process.

Not built yet (needs other pieces): the customer app calling `createOrder`, Razorpay (refunds only mark the payment refunded), push and WhatsApp sending.

## Vendor app API (src/vendor/)
`/v1/vendor/*`, signed in with the app session from `appAuth.ts`. Migration `010_vendor_api.sql`. Uploaded documents and pickup photos are written to `UPLOAD_DIR` (default `./uploads`). Vendor plans are paid on a web page (`/v1/pay/:token`, `src/payments.ts`) with Razorpay. Set `RAZORPAY_{TEST,LIVE}_{KEY_ID,KEY_SECRET,WEBHOOK_SECRET}` and `RAZORPAY_MODE` (default `test`) with `deploy/server/70-razorpay-env.sh`; without keys checkout answers 503. Test-mode payments extend real plans and get no invoice number. CRM refunds only mark the row.

## Deploy
See `../deploy/`: `Caddyfile` (landing on the main domain, CRM on `admin.`, API on `api.`) and `scrapwale-api.service`. Build the CRM with `VITE_API_URL=https://api.<domain> npm run build` and copy `dist/` to `/var/www/admin-crm`. Create the database roles from `docs/BACKEND_SPEC.md` §2.1 and give the API role only SELECT and INSERT on `audit_log`.
