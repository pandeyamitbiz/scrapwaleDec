# Customer bonus coupons, subscription extension, transactions

## Who pays the bonus
The **vendor** pays it, to the customer, together with the scrap money. Scrapwale pays nothing and earns nothing from it (same rule as all scrap money). It shows in the vendor's app (`bonusPaise`, `bonusCode` on the pickup) once the scrap is weighed, and in the vendor's transaction log as "Customer bonus paid".

## Customer coupons (CRM: Coupons > Customer coupons, permission `coupons.manage`)
- Fields: code, bonus (₹), minimum scrap value, optional categories (the minimum then counts those categories only), max customers, end date, active.
- One use per customer. Checked when booking (`POST /v1/customer/coupons/check`, and `couponCode` on `POST /v1/customer/orders`). Held by an open pickup it counts against max uses; a cancelled pickup frees it.
- The bonus is worked out when the scrap is weighed (and again if an admin corrects weights in a dispute) by `refreshBonus`, split between vendors by value on a split pickup. It is **used up only when the pickup completes** (`settleBonus`): scrap below the minimum earns nothing and the coupon stays usable.
- Customer API order view: `coupon { code, rule, bonusPaise, earned }`, `receivesPaise` (= `totalPaise` + bonus, when done). `totalPaise` is still the scrap money after pickup charges, without the bonus.
- Numbers (bonus, minimum, categories) cannot change once a customer used or holds the coupon.
- Old mock coupons (EXTRA25, first-pickup bonus) stay removed.

## Extensions
- `plans.extendTrial` (Trial only, 1 to 90 days) and `plans.extendSubscription` (Active, Grace or lapsed, 1 to 365 days; a lapsed vendor restarts from today and becomes Active). Both need a reason and `plans.edit`. CRM: Subscriptions page and the vendor's Plan and validity card.

## Transactions
- Vendor log (`vendor_transactions`): trial started, trial extended, **subscription extended**, plan paid, coupon used, **customer bonus paid** (with the order id), and the rest.
- Customer log (`customer_transactions`, CRM Customers > Transactions): coupon added to a pickup, bonus earned, coupon not earned.
- Migration `031_customer_coupons_bonus.sql`. Tests: `backend/test/bonusExtend.test.ts`.

## Not done yet
- Customer and vendor Flutter apps: a coupon box when booking, and showing the bonus on the vendor's "pay the customer" screen. Until the vendor app shows `bonusPaise`, vendors will not know to pay it.

## Plans and navigation (added to PR 30)
- Several subscription plans can be on sale: periods Monthly, Quarterly, Half-yearly, Annual (`PERIOD_MONTHS` in `razorpay.ts`). A vendor holds one plan at a time: while another plan still has time left, checkout is refused with `plan_running` (renewing the same plan is fine). To switch early, an admin uses Change plan. Vendor app: still shows only a yearly flag; it needs to show the new periods.
- CRM menu groups: Operations, Money (subscriptions, subscription plans, coupons, payments and invoices), Catalog and prices, Areas, Inbox, System.
