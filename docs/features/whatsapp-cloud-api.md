# WhatsApp Cloud API (webhook + sender)
Status 2026-12-16: built in `backend/src/whatsapp.ts`, unit tests pass, deployed to VPS 2026-12-16 (rollback: /root/scrapwale-before-whatsapp.tgz). Secrets set; vendor_* templates submitted (Pending), authentication approved in en_US and hi; WABA already subscribed to the app; Meta callback moved from the old Supabase function to this API (verified); inbound message received 2026-12-16. Outbound send not yet tested live.
- Webhook: `https://api.scrapwale.tech/v1/webhooks/whatsapp`, verify token + X-Hub-Signature-256. Statuses and replies are only logged (journalctl), phone masked.
- Helpers `sendOtp`, `sendUtility`. First templates: authentication (the OTP one, already created by Amit), vendor_docs_received, vendor_approved, vendor_action_needed (en_US, hi).
- Secrets: on the VPS run `bash /opt/scrapwale/deploy/server/60-whatsapp-env.sh`. No migration needed.
- After secrets: POST `/<WABA_ID>/subscribed_apps` once; app must be Live in Meta.
- Next: OTP endpoints, users/notification_log tables, STOP opt-out storage (plan section 10).

## Account messages (built 2026-12-22, not deployed)
- Templates to create in Meta: [whatsapp-templates.md](whatsapp-templates.md). Text and variables: `backend/src/notifications/waTemplates.ts`.
- `whatsappQueue.ts`: each trigger writes a `wa_outbox` row (migration 028) in the same transaction as the change; a worker in `server.ts` sends every 5 s. Retries rate limits and Meta outages, not refusals or timeouts; drops rows older than a day; respects STOP.
- Only people who signed in to an app are messaged. Language follows `users.language`, falling back to English when the Hindi template is missing.
- Subscription pending: one message per lapse (trial or plan end date passed, unpaid), checked each minute, last 2 days only.
- Invoice: `invoice.ts` makes the PDF when sending and uploads it to Meta. Nothing is stored and there is no public link. It is a pickup record, not a GST tax invoice.
- Admin number: CRM Settings > Alerts (`admin_whatsapp`); empty turns admin messages off.
- A template that is not approved (or is paused) holds its messages: they are tried hourly and dropped after a day (`wa_outbox` error 132001/132015/132016). Each message type starts by itself once Meta approves its template; no deploy needed.
