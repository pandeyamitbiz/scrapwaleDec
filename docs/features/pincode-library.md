# Pincode library (India Post)

Status: PR 13 deployed 2026-12-21 (NCR loads itself on first start when the library is empty). Hand edits (migration 025) in a follow-up PR.

- Source: India Post All India Pincode Directory (data.gov.in, GODL-India), snapshot 2026-02-21 shipped in `backend/data/india-post/pincodes.tsv.gz` (see SOURCE.md). Optional live refresh from the data.gov.in API with key `data_gov_in_key` (CRM Settings > Integrations) or `DATA_GOV_IN_API_KEY`.
- Tables (migration 024): `geo_states`, `geo_regions` (India Post region, or the circle when a division reports to it), `geo_districts`, `geo_pincodes` (pincode x district; centre, area = main post office, origin indiapost/inferred), `geo_post_offices`. `cities.district_id` links a city to its district.
- Code: `backend/src/geo/` (source.ts reads the file or API, districts.ts name matching + carved Rajasthan districts + NCR list, library.ts load/lookup), `handlers/geo.ts` (`geo.*`, `zones.addPincodes`). CLI: `npm run geo:load -- ncr` or `-- Haryana Gurugram [--api]`.
- Flow: CRM Cities > New city picks State > District, loads its pincodes, creates the linked city (Active/Inactive). Zones get pincodes only from the library (Pincodes and zones > Add pincodes). `pincodes.save` refuses a pincode outside a linked city's district; rows saved before stay valid.
- Apps: `resolvePlace` (customer/locale.ts) answers from the library before any guess; `/v1/public/pincode/:pin` and places also return district and state; `/v1/vendor/meta` pincodes carry district and state, and the vendor app groups pincode chips by them; the customer app shows area, district, state under a typed pincode.
- Loads never touch cities, zones, pincodes or prices; they replace only that district's library rows.
- Gaps: Deeg, Khairthal-Tijara, Kotputli-Behror are not in India Post data; their pincodes are taken from Alwar/Bharatpur/Jaipur by tehsil town (`CARVED`), marked inferred, and should be checked. 6 NCR pincodes have no map point (122413, 132114, 122107, 123110, 124515, 212652); adding them to a zone uses the district middle.
- Tests: `backend/test/geoLibrary.test.ts`, `apps/vendor/test/pin_groups_test.dart`.
- Hand edits: `geo.savePincode` adds, edits, moves (to another loaded district) or switches off a library pincode. Such rows are `manual` and a reload of the district (or of the district it was moved from, `moved_from`) never overwrites them. Inactive library pincodes are not served (resolvePlace returns null even if a zone holds them), not returned by lookups and not accepted for zones. Nothing is deleted.
