# Scrapwale landing site (thescrapwale.com)

Static Astro site, English and Hindi (`/hi/`). Deployed on its own: the build output `dist/` is what Caddy serves for the main domain. Admin CRM is `admin.`, API is `api.` (see `../deploy/Caddyfile`).

## Run
```
cd landing
cp .env.example .env      # set PUBLIC_API_URL (local API: http://localhost:8787)
npm install
npm run dev               # http://localhost:4321
npm run build             # writes dist/
```
`npm run dev` and `build` first copy `../assets/design-tokens.css` into `src/styles/` (shared with the CRM; the copy is git-ignored).

## Pages
`/`, `/how-it-works`, `/vendors`, `/vendors/apply`, `/faq`, `/contact`, `/about`, `/privacy`, `/terms`, `/delete-account`, each also under `/hi/`. Plus `sitemap.xml`, `robots.txt`, `404`.
All text is in `src/i18n/copy.ts` (English and Hindi, same keys). Routes are in `src/i18n/routes.ts`; one file, `src/pages/[...slug].astro`, builds every page.

## API it calls (public, no login)
- `GET  {API}/v1/public/pincode/:pin` returns `{status: served | coming_soon | not_served, area, city}`.
- `POST {API}/v1/public/vendor-interest` with `{name, phone, city, scrapTypes, website}` creates a Vendor lead (shows under Leads in the Admin CRM). `website` is a honeypot, leave it empty.
Both live in `backend/src/public.ts`. In production set `PUBLIC_ORIGINS=https://thescrapwale.com` on the API so the browser may call it.

## Product rules the copy follows
Customers pay Scrapwale nothing and there are no customer coupons or bonuses. The vendor pays the customer directly (cash or UPI). Vendors pay a subscription only, no commission. Prices are estimates until weighed.

## Still to do
- Store links: set `PUBLIC_CUSTOMER_APP_URL` / `PUBLIC_VENDOR_APP_URL` after the apps are published (until then the page shows "coming soon").
- Legal text (privacy, terms, about, grievance officer) is placeholder and needs review before launch. The tagline is provisional.
- Not in this first cut: live rates page, city pages, Turnstile on the form, cookie banner and analytics, `/vendors/pay`, `assetlinks.json`, vendor terms and refund policy pages.
