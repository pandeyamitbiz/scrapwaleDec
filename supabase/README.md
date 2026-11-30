# supabase/

Database migrations for the temporary Vercel + Supabase deployment. See `docs/SUPABASE_VERCEL_PLAN.md`.
Nothing here is applied until Amit creates the Supabase project and approves each migration.

- `migrations/` SQL files, applied in name order (`supabase db push` once the CLI is linked).
- Never put the service-role key or database password in this folder.
