# Pickup charge below a minimum order, and blocking a customer

## Pickup charge
- CRM: Settings > Pickup charge. Keys `min_order_value`, `pickup_charge`, `other_charge` (whole rupees), `other_charge_label`. A minimum of 0 is off, the default.
- Rule: an order worth less than the minimum pays the pickup charge plus the other charge, once. The vendor keeps it by paying the customer the scrap value minus the charges. Scrapwale takes no part. Never more than the scrap is worth, so the payout is never below 0.
- The rule is copied onto the order when it is booked (`orders.min_order_paise`, `rule_*`), so a later settings change does not touch it. Orders from before migration 029 have no rule.
- The estimate decides what is shown at booking; the weighed value decides what is charged. A review that corrects weights works it out again.
- Split pickup: the minimum is for the whole order and each vendor keeps a share by value. An item not weighed yet counts at its listed quantity.
- Money fields: `total_paise` (orders, vendor_trips) and the API's `totalPaise` / `estimatePaise` are what the customer receives, **after** charges. `orders.estimate_paise` stays before charges. `charges` in the API holds the scrap value and each charge.
- Code: `backend/src/charges.ts`; the apps repeat the sum in `lib/data/charges.dart` for live totals, so change all three together.
- **Release order:** vendor apps from before this change add up the total themselves, before charges. Set the minimum only once vendors have the new app.

## Block a customer
- CRM: Customers > Block / Unblock (`customers.setBlocked`, permission `customers.edit`, reason needed to block, audited).
- Covers the person: both profiles become `Suspended`, `users.status` becomes `Blocked`, sessions are revoked. No sign-in, no new pickups or profiles.
- Open pickups carry on. An admin cancels them from the order page. The dialog says how many are open.
