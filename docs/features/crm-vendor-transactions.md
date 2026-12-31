# CRM: vendor transactions, plan dates, admin KYC upload, rating filters, customer edit

- Migration `028_vendor_transactions.sql`: `vendors.trial_started_at`, `vendors.plan_started_at`, `vendor_transactions`, `vendor_kyc_docs.uploaded_by`, permission `customers.edit`. It back-fills the log from payments, coupons and the audit log; dates it cannot prove stay empty ("Not recorded").
- `backend/src/ledger.ts` `logVendorTx` writes one row per event, in the same transaction as the change. Any new code that moves a plan, trial or payment must call it. Rows are never edited.
- The trial starts only on the first KYC approval. Withdrawing and approving again does not restart it, and a trial cannot be extended before it starts.
- `plan_started_at`: renewing the same plan before it ends keeps the date; a lapsed vendor or a different plan starts again.
- Failed payments are logged from Razorpay's `payment.failed` webhook event, which has to be ticked in the Razorpay dashboard.
- `POST /v1/admin/vendors/:id/kyc/:kind` takes the raw file (perm `vendors.kyc`). When nothing is missing, Incomplete or Rejected becomes Pending. The CRM shrinks pictures under 280 KB first (`admin-crm/src/data/image.ts`).
- Search: `paged({ phones })` matches a typed mobile whatever its spaces or +91. Filters compare as text, which fixed the ratings Stars filter (`integer = text` error).
- Editing a customer's mobile moves the sign-in (`users.phone`), both profiles and open orders, and signs them out.
- Refunds still only mark the payment; they do not send money or change the plan.
- Tests: `backend/test/crmFixes.test.ts`.
