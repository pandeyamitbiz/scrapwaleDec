# Vendor app: pinned order, rating, edit mode, item requests

Status: built and tested (backend 150 tests, Flutter 49, CRM builds); not deployed, apps not rebuilt. Migration `020`.

- Pinned order: Home keeps the open pickup in a card above the tab bar until completed (`_PinnedOrder` in `home_screen.dart`). The customer holds the PIN, so the card tells the vendor to ask for it; tap opens `/trip` where it is entered.
- Offer window: `offer_timeout_s`, default 300 s. Only a Super Admin changes it (CRM Settings > Offer window, RPC `settings.setOfferTimeout`, 30 to 1800 s). Offers return `totalSeconds` so the app timer and bar follow it.
- Alert sounds: `lib/data/alert_sounds.dart` is the one list (new order, assigned, cancelled, account). Files live in `assets/sounds/`; swap them and run `tools/sync_alert_sounds.sh`. Placeholders are synthesized tones. A channel's sound is fixed per phone once created: use a new channel id to change it for phones that have the app (README in `assets/sounds/`).
- Vendor rates customer: `POST /v1/vendor/pickups/:id/rate-customer`, five questions (`CUSTOMER_RATING_PARAMS`), stars = rounded average, stored in `ratings.params`. Shown in CRM Ratings.
- Rates page: price is read-only with a pencil; the bottom Save still saves all edited rows.
- Item requests: `/v1/vendor/item-requests`; CRM page "Vendor item requests" (approve into a category, map to an existing item, reject). Only the admin creates categories and items.
- Shop details: read-only until the pencil; the address is locked (server returns `address_locked`) and "Ask support" opens a support request with the text started.
