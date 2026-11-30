# Temporary deployment: Vercel Free + Supabase Free (2026-12-01)

Temporary replacement for the VPS + Fastify + Postgres plan in `BACKEND_SPEC.md`. Free plans only. Limits below are from memory; check the pricing pages before relying on them.

## 1. What goes where
| Piece | Where |
|---|---|
| Admin CRM (React/Vite) | Vercel Hobby, static site |
| Database | Supabase Postgres (PostGIS, pg_cron). Migrations are SQL files in `supabase/migrations/` |
| Staff auth | Supabase email + password with built-in TOTP |
| Customer / vendor auth | Supabase phone OTP. Dev: fixed test numbers and codes (free). Real SMS/WhatsApp later (paid provider, DLT) |
| KYC and photos | Private Storage bucket. Open via edge function: audit row first, then 5-minute signed URL |
| Permissions | RLS plus `has_permission(key)` SQL function reading roles tables on every call, never the JWT |
| Business logic | SQL functions called with `rpc()` (create order, match, transition, zone resolve, admin writes with audit in the same transaction) |
| Edge functions | Only what SQL cannot do: KYC signed URL, FCM push, Razorpay webhook, OTP/WhatsApp sends, job worker |
| Realtime | Supabase Realtime on `order_events`; keep replay by `last_event_id` |
| Timers | pg_cron enqueues jobs; edge function runs them |

## 2. Repo interfaces
- **CRM:** add `admin-crm/src/data/supabaseRepo.ts` beside `mockRepo`. `VITE_DATA_SOURCE=mock|supabase`, default mock. Pages unchanged. New dependency: `@supabase/supabase-js`.
- **Customer app:** only `AuthRepository` is an interface today. Extract `OrderRepository`, `AddressRepository`, `KycRepository` with Mock and Supabase versions; swap through provider overrides. New dependency: `supabase_flutter`.
- **Vendor app:** same pattern.

## 3. Free-tier limits that matter
- Supabase: project pauses after about 7 days of inactivity; no backups; about 500 MB DB, 1 GB storage, 5 GB egress/month, 50k MAU, about 200 realtime connections, about 500k edge calls/month; 2 projects.
- Vercel Hobby: personal, non-commercial terms only. Fine for a temporary demo; move to Pro or the VPS before a real launch.

## 4. Amit does
1. Commit or stash the uncommitted UI work.
2. Create a Supabase account and two projects (dev, staging). Share the project URL and anon key. Keep the service-role key and DB password in Supabase/Vercel secrets only.
3. Create a Vercel account and connect the GitHub repo.
4. Later: Firebase project, Razorpay test account, SMS provider with DLT.

## 5. Order of steps
1. Clean git state.
2. Accounts and keys.
3. `supabase/` folder, migration 1: roles, permissions, `has_permission`, `audit_log`, `platform_settings`; staff auth; seed Super Admin.
4. CRM `supabaseRepo` for catalog, zones, prices, roles, settings, audit. Deploy to Vercel. First demo.
5. Vendors and KYC: bucket, signed-URL function, approve/reject RPCs.
6. Orders: pricing resolve, create, matching, transitions, Realtime, disputes.
7. Flutter interface extraction and Supabase versions; test with fixed OTP.
8. Push, Razorpay test mode, real OTP. Then decide: stay or move to the VPS plan.
