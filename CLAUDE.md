# Scrapwale (customer `com.ameetpandey.thescrapwale`, vendor `com.ameetpandey.thescrapwalevendor`)

Three-sided doorstep scrap marketplace (customer, vendor, admin). India, English/Hindi. Built in Claude Code (no Lovable).

## Layout
- `apps/customer` Flutter customer app · `apps/vendor` Flutter vendor app
- `admin-crm/` React + Vite + TS admin (currently on a mock repository layer)
- `prototype/` approved UI prototype: build every customer screen to match it
- `PLAN.md` = decisions and roadmap (grep the section you need)

## Commands
- Admin: `cd admin-crm && npm run dev` / `npm run build 2>&1 | tail -30`
- Flutter: `flutter analyze | tail -30` inside the app folder


## Feature notes
- Handover notes live in `docs/features/` (index: `docs/features/README.md`). Read only the note for the feature you're working on.

## Admin backend (admin-crm talks to it)
- `cd backend && npm run dev` / `npm test` (needs PostgreSQL; see `backend/README.md`). Seed demo data: `npm run seed`.
- Zones are **pincode** price groups; matching rules live in `backend/src/matching.ts`.
