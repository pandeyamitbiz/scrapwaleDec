# Customer app polish, invoice PDF, business KYC review (2026-12-31)

- **Typing visibility**: the add-address screen had the map and the form fighting for the space above the keyboard. Now the map/search or the form gets the whole space while the keyboard is up; `FlowScaffold` hides its pinned button while typing; a tap outside a field closes the keyboard.
- **Order ID** (`SW-n`) shown on the list card, detail, tracking and summary (tap to copy).
- **Delete account** tile removed from Account (route and server endpoint are still there).
- **Business profile**: Account shows "Sell industry scrap" for household-only customers; it creates the Industry profile and opens the KYC steps. Admin reviews in CRM > Business KYC (documents viewed through audited links; approve or send back with a reason; customer gets a notification). Industry orders stay locked until approved.
- **Invoice PDF**: `GET /v1/customer/orders/:id/invoice` (completed orders only, made on demand with pdfkit and the Hind font, same look as the WhatsApp invoice). App: "Download invoice" on the completed order and summary screens opens the share sheet. Shows items, weights, rates, bonus coupon (once migration 031 / PR 30 is in), pickup and other charges, adjustment, total paid.
- **Errors**: `core/errors.dart` turns failures into no-internet / our-side / the server's own reason.
- **Pull to refresh** on Home, Rates, Orders, Account, order detail, tracking, summary, addresses, ratings.
- **Permissions**: one screen (location, notifications, camera) shown once after first Home, and under Account > Permissions. Uses `permission_handler`.
- No migration in this change. Needs a new customer app build and a backend + CRM deploy.
- **Add address autofill**: the pin fills house, street and area, pincode, city and coordinates; text the customer typed is kept unless the pin moves over 200 m (street, pincode). Name and number come from the profile and are read-only. The page opens at the last known position and corrects itself when GPS answers, does not look the same spot up twice, and fills nothing when there is no position (it used to read New Delhi). Autofill needs the Google Maps key set in the CRM.
