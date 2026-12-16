# Admin API contract (draft v1, 2026-11-13)

> **Update 2026-12-15:** the CRM now talks to `backend/` through one call per action, `POST /v1/admin/rpc/<namespace.method>` (see `backend/README.md`), not the per-URL table below. The rules in this file still apply. Zones are now price groups of **pincodes** (no circles, radius or priority); the vendor service area is a list of pincodes; added `orders.assign/unassign/rematch`, `pincodes.*`, `coupons.*`, `vendors.priceList/setServicePincodes`.


Written from `admin-crm/src/data/repo.ts`, the interface the CRM already uses. The backend builds to this; a later `httpRepo` replaces `mockRepo` with no page changes. Paths are a proposal for review, not yet agreed. It extends `docs/BACKEND_SPEC.md` §3.2 (Admin row).

## Rules for every endpoint
- Base `https://api.thescrapwale.com/v1/admin`. Staff JWT only. Permission is read from the database on every call (`has_permission`), never from the token or body.
- Every write goes in `audit_log` in the same transaction. The `actor` argument in `Repo` is **not** sent: the server takes it from the JWT.
- Money is integer paise. Times are ISO 8601 UTC. IDs are strings.
- Errors: `{ code, message_key, message, details }`. The CRM shows `message` as is, so write it for staff ("Give a reason so the vendor knows what to fix.").
- Lists: `GET ...?q=&page=1&pageSize=15&sort=key:asc&f.<key>=<value>` returns `{ rows, total }`. Same shape as `Page<T>`.

## Auth
| Repo | Endpoint | Notes |
|---|---|---|
| `login` | `POST /auth/staff/login` `{email,password}` | argon2; returns `{needsTotp:true}` and a short-lived challenge cookie. Rate limited, lockout. |
| `verifyTotp` | `POST /auth/staff/totp` `{email,code}` | Returns `Staff` (name, role, permissions) and the JWT. |

## Endpoints
| Repo method | Endpoint | Permission | Audit action |
|---|---|---|---|
| `dashboard` | `GET /dashboard` | orders.view or vendors.view | none |
| `orders.list / get` | `GET /orders`, `GET /orders/{id}` | orders.view | none |
| `orders.eligibleVendors` | `GET /orders/{id}/eligible-vendors` | orders.dispatch | none |
| `orders.dispatch` | `POST /orders/{id}/dispatch` `{vendorId}` | orders.dispatch | Manual dispatch |
| `orders.setRates` | `POST /orders/{id}/rates` `{ratesPaise[],note}` | orders.dispatch | Rates set by admin. Only if `handled_by='Admin'` and status is Searching, NoVendorFound or Scheduled. Every rate > 0, note required. |
| `orders.cancel` | `POST /orders/{id}/cancel` `{reason}` | orders.dispatch | Order cancelled |
| `orders.resolveDispute` | `POST /orders/{id}/dispute/resolve` `{outcome,note}` | orders.disputes | Dispute resolved |
| `vendors.list / get` | `GET /vendors`, `GET /vendors/{id}` | vendors.view | none |
| `vendors.decideKyc` | `POST /vendors/{id}/kyc` `{decision,reason}` | vendors.kyc | KYC approved / rejected. Reason required on reject. Queues the vendor push. |
| `vendors.setSuspended` | `POST /vendors/{id}/suspension` `{suspended}` | vendors.kyc | Vendor suspended / reinstated |
| `vendors.openDoc` | `POST /vendors/{id}/kyc-files/{fileId}/open` | vendors.kyc | **KYC file viewed**, written before the link is returned. Returns `{url,mime,expiresAt}`; signed URL lives 5 minutes. Not `GET`, because a GET can be prefetched or cached and would skip or duplicate the audit entry. |
| `ratings.list` | `GET /ratings` (`f.report=Waiting for a decision`) | ratings.moderate | none |
| `ratings.moderate` | `POST /ratings/{id}/moderation` `{action,note}` | ratings.moderate | Rating comment hidden / removed / restored / report dismissed. Note required for hide and remove. Recomputes the vendor's average in the same transaction. |
| `customers.list` | `GET /customers` | customers.view | none |
| `catalog.categories` | `GET /catalog/categories` | catalog.edit | none |
| `catalog.saveCategory / saveSubtype / saveCity` | `PUT /catalog/categories/{id}`, `PUT /catalog/categories/{id}/subtypes/{sid}`, `PUT /cities/{id}` | catalog.edit | Catalog changed |
| `catalog.allCities` | `GET /cities` | catalog.edit | none |
| `catalog.prices` | `GET /prices` (key `subtypeId|zoneId|segment`) | pricing.edit | none |
| `catalog.setPrice` | `PUT /prices` `{key,paise}` | pricing.edit | Price changed (old to new) |
| `catalog.vendorQuotes` | `GET /prices/vendor-quotes` | pricing.edit | none. Admin only; vendors never see other vendors' quotes. |
| `zones.list / save` | `GET /zones`, `PUT /zones/{id}` `{...zone, copyPricesFrom?}` | pricing.edit | Zone saved. Server validates name, city, lat/lng, radius 0.5 to 50 km, priority integer ≥ 1, name unique per city. |
| `zones.resolve` | `GET /zones/resolve?lat=&lng=` | pricing.edit | none. Must use the same function the order flow uses (§ below). |
| `templates.list / save` | `GET /templates`, `PUT /templates/{id}` | templates.edit | Template changed |
| `roles.list / save / remove` | `GET /roles`, `PUT /roles/{id}`, `DELETE /roles/{id}` | roles.edit | Role changed. Super Admin is locked. |
| `plans.list / save` | `GET /fee-plans`, `PUT /fee-plans/{id}` | plans.edit | Fee plan changed |
| `payments.list / refund` | `GET /payments`, `POST /payments/{id}/refund` `{reason}` | payments.view / payments.refund | Refund. Goes through Razorpay, idempotent. |
| `leads.list / setStatus` | `GET /leads`, `PATCH /leads/{id}` | leads.view | none |
| `deletions.list / advance` | `GET /deletions`, `POST /deletions/{id}/advance` | deletions.manage | Deletion step |
| `audit.list` | `GET /audit` | audit.view | none |
| `health` | `GET /health/admin` | health.view | none |
| `settings.get / save` | `GET /settings`, `PUT /settings` | settings.edit | Settings changed. Validate keys and ranges. |

## Server rules the mock already follows (must hold in SQL, not only in the UI)
1. **Zone for a pin**: inside one zone, that zone. Inside several, nearest centre. Within 50 m, lower `priority`. Inside none, no zone and `handled_by='Admin'`.
2. **Price snapshot**: an order stores zone id, rule text and per-item rates at booking. Later price edits never change it. No fallback price: no zone price means the customer cannot book that item.
3. **Eligible vendor**: KYC Approved, subscription Active or Trial, segment matches, same city, pin inside the vendor's service radius. Nearest first. Scheduled orders pick the nearest eligible hub at slot time.
4. **Ratings**: only for Completed orders, one per direction. `Comment hidden` keeps the stars in the average; `Removed` drops both. Nothing is deleted.
5. **KYC files**: private storage, signed URLs only, never a public path. Opening a file is audited before the URL is issued.
6. **Price hold**: the quoted price holds for `price_hold_min` (default 30) minutes after the quote, then the customer app must re-quote. Enforce on `POST /orders`, not in the app.

## Not decided yet
- Whether the API returns rating comments to the apps when `Comment hidden` (recommended: no, return an empty string).
- Rate limits for `.../open` per staff member (suggest 60 an hour) so a stolen session cannot bulk-read KYC files.
- Pagination cap (suggest `pageSize` ≤ 100).
