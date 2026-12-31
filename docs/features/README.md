# Feature notes

One file per feature: `docs/features/<feature-slug>.md` (10–20 lines). Written at the end of each feature session by `/handover`.

| Feature | Status | Note |
|---|---|---|
| Vendor app on real APIs | Backend live; apps not rebuilt; DB tests not run | [vendor-api.md](vendor-api.md) |
| Customer app assets | Done, splash tested on a phone | [customer-app-assets.md](customer-app-assets.md) |
| Landing dark-theme contrast | Live | [landing-dark-contrast.md](landing-dark-contrast.md) |
- [WhatsApp Cloud API](whatsapp-cloud-api.md): webhook and template sender; deployed, templates submitted
- [Push notifications](push-notifications.md): backend core + CRM key upload built; apps, SSE, preferences not yet; DB tests not run
- [Vendor orders, rating, profile](vendor-orders-rating-profile.md): pinned order card, 5 min offer window, alert sounds, rate customer, item requests, edit mode; built, not deployed
- [Pincode library](pincode-library.md): India Post State > District > Pincode library, city = district, zones from library pincodes, apps use exact lookups; built, not deployed
- [CRM vendor transactions and fixes](crm-vendor-transactions.md): transaction log, true plan dates, admin KYC upload, rating filters, customer edit; built, not deployed
- [Pickup charge and customer block](pickup-charge-and-customer-block.md): minimum order value, what the vendor keeps, blocking a customer
- [City, zone, pincode and 5 km radius](city-radius-matching.md): who gets an order, one city per vendor, delete rules; built, not deployed
- [Customer app polish, invoice PDF, business KYC](customer-app-polish.md): keyboard fixes, order ID, invoice download, business profile and CRM review, permissions, pull to refresh; not deployed
