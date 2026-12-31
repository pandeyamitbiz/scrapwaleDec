# City, zone, pincode and 5 km radius

Status: built 2026-12-31, not deployed. Needs new customer and vendor app builds for the app parts.

- Who gets an order: `vendorsInRange` in `backend/src/matching.ts`. Same city + within `match_radius_km` (5, CRM Settings) of the customer pin, straight line. Service pincodes are only records and prices now.
- Admins see the whole city in the assign list, also beyond the radius; never another city.
- Booking: `customer/orders.ts` saves the order, then matches in a second transaction. `matchUnmatched` retries every 15 s.
- `GET /v1/customer/addresses/:id/nearby` gives `{served, radiusKm, vendors, nearestKm}`. The pickup screen calls it when an address is picked; it never blocks booking.
- One city per vendor: the city follows the shop pincode. Sign-up, vendor edit, CRM and CSV refuse pincodes of another city. A shop pin over 40 km from its pincode is refused.
- Delete: city (with zones, pincodes, prices), zone (move its pincodes or delete them), pincode. Refused while a pickup is open there; city and pincode also while a vendor's shop is there. Library pincodes are switched off, not deleted.
- Migration 029: radius to 5, one spelling per city, vendor city from shop pincode, foreign service pincodes moved to `vendor_service_pincodes_removed`, unique city and zone names. The unique indexes are skipped with a notice if duplicates exist; merge them in the CRM and create the index by hand.
- `vendors.loc_approx` = shop never pinned; the CRM shows "Not pinned". Distance is then from the pincode centre.
- Customer app shows the server's reason when a booking is refused; "check your internet" only when there is no answer.
- Tests: `backend/test/cityRadius.test.ts`, `matching.test.ts`, `apps/customer/test/place_error_test.dart`, `apps/vendor/test/one_city_test.dart`.
