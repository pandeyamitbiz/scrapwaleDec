# WhatsApp Cloud API (webhook + sender)
Status 2026-12-16: built in `backend/src/whatsapp.ts`, unit tests pass, NOT deployed.
- Webhook: `https://api.scrapwale.tech/v1/webhooks/whatsapp`, verify token + X-Hub-Signature-256. Statuses and replies are only logged (journalctl), phone masked.
- Helpers `sendOtp`, `sendUtility`; nothing calls them yet. Templates: authentication (the OTP one, already created by Amit), vendor_docs_received, vendor_approved, vendor_action_needed (en_US, hi).
- Secrets: on the VPS run `bash /opt/scrapwale/deploy/server/60-whatsapp-env.sh`. No migration needed.
- After secrets: POST `/<WABA_ID>/subscribed_apps` once; app must be Live in Meta.
- Next: OTP endpoints, users/notification_log tables, STOP opt-out storage (plan section 10).
