# India Post pincode snapshot

`pincodes.tsv.gz` is the **All India Pincode Directory** published by India Post (Department of Posts, Ministry of Communications) on the Open Government Data platform, data.gov.in. Licence: Government Open Data License - India (GODL), which allows reuse and redistribution with attribution.

- Snapshot date: 21 February 2026, 164,912 post offices (715 rows with no state or district were left out).
- Taken from the `indiapins` 1.1.0 package on PyPI (MIT), which repackages the same data.gov.in file. Columns kept as published: pincode, office, type (HO/PO/BO), delivery, district, state, region, division, circle, lat, lng.
- District names are India Post's spellings (for example `CHARKI DADRI`, `GAUTAM BUDDHA NAGAR`). `src/geo/districts.ts` maps our names to them.
- India Post has not yet moved post offices to the districts Rajasthan created in 2023 (Deeg, Khairthal-Tijara, Kotputli-Behror). Those districts are built from their parents' pincodes by the rules in `src/geo/districts.ts` and marked `inferred` in the library.

Live refresh: with a data.gov.in API key saved in the CRM (Settings, key `data_gov_in_key`) or in `DATA_GOV_IN_API_KEY`, the library can load a district from the live API (resource `5c2f62fe-5afa-4119-a499-fec9d604d5bd`) instead of this file.

Attribution text: "Pincode data: India Post, All India Pincode Directory, data.gov.in, GODL-India."
