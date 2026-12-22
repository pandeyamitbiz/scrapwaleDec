// WhatsApp account messages: what queues them, and the worker that sends them. Template texts are in waTemplates.ts.
import { config } from '../config.js';
import { pool, type Db } from '../db.js';
import { notifyUtility } from '../notify.js';
import { WhatsAppError, type Lang } from '../whatsapp.js';
import { invoicePdf, loadInvoice } from './invoice.js';
import { itemList, istDate, param, rupee, slotText } from './waText.js';
import type { WaTemplateName } from './waTemplates.js';

const MAX_ATTEMPTS = 5;
interface Person { phone: string; lang: Lang }
interface Message { to: Person; template: WaTemplateName; params: unknown[]; dedupe: string; invoiceOrderId?: string }

async function enqueue(db: Db, m: Message) {
  await db.query(
    `insert into wa_outbox (phone, template, lang, params, invoice_order_id, dedupe_key) values ($1,$2,$3,$4,$5,$6) on conflict (dedupe_key) do nothing`,
    [m.to.phone, m.template, m.to.lang, JSON.stringify(m.params.map((p) => param(p))), m.invoiceOrderId ?? null, m.dedupe]);
}

/** Runs inside the caller's transaction, but a problem here never undoes the order or approval it is about. */
async function safely(db: Db, what: string, fn: () => Promise<void>) {
  const inTx = 'release' in db;
  try {
    if (inTx) await db.query('savepoint wa_sp');
    await fn();
    if (inTx) await db.query('release savepoint wa_sp');
  } catch (e) {
    if (inTx) await db.query('rollback to savepoint wa_sp').catch(() => {});
    console.error('whatsapp queue', what, e instanceof Error ? e.message : e);
  }
}

const person = (r: any): Person | null => (r ? { phone: r.phone, lang: r.language === 'hi' ? 'hi' : 'en' } : null);
/** Only people who signed in to an app are messaged: that is where they agreed to WhatsApp updates. */
const customerOf = async (db: Db, customerId: string) =>
  person((await db.query('select u.phone, u.language from customers c join users u on u.id = c.user_id where c.id = $1', [customerId])).rows[0]);
const vendorOf = async (db: Db, vendorId: string) =>
  person((await db.query(`select u.phone, u.language from vendors v join users u on right(u.phone, 10) = right(regexp_replace(v.phone, '\\D', '', 'g'), 10) where v.id = $1 limit 1`, [vendorId])).rows[0]);

const areaOf = (o: any) => [o.area, o.pincode].filter(Boolean).join(' ') || o.city;

export const waCustomerWelcome = (db: Db, customerId: string) => safely(db, 'customer_welcome', async () => {
  const to = await customerOf(db, customerId);
  const c = (await db.query('select name, segment from customers where id = $1', [customerId])).rows[0];
  // A business profile has no name of its own yet at this point.
  if (to) await enqueue(db, { to, template: 'customer_welcome', params: [c.segment === 'Household' ? c.name : to.lang === 'hi' ? 'जी' : 'there'], dedupe: `customer_welcome:${to.phone}` });
});

export const waOrderPlaced = (db: Db, orderId: string) => safely(db, 'customer_order_placed', async () => {
  const o = (await db.query('select * from orders where id = $1', [orderId])).rows[0];
  const to = await customerOf(db, o.customer_id);
  if (!to) return;
  const items = (await db.query('select subtype, est_kg as kg, unit from order_items where order_id = $1 order by idx', [orderId])).rows;
  const address = [o.address_line, o.area, o.pincode].filter(Boolean).join(', ');
  const est = o.estimate_paise > 0 ? rupee(o.estimate_paise) : to.lang === 'hi' ? 'हमारी टीम बताएगी' : 'Our team will confirm';
  await enqueue(db, { to, template: 'customer_order_placed', params: [o.customer, o.id, itemList(items, to.lang), slotText(o.slot, to.lang), address, est], dedupe: `customer_order_placed:${orderId}` });
});

/** `version` lets a settled dispute send the corrected invoice after an earlier one. */
export const waOrderCompleted = (db: Db, orderId: string, version = 'done') => safely(db, 'customer_order_completed', async () => {
  const o = (await db.query('select * from orders where id = $1', [orderId])).rows[0];
  const to = await customerOf(db, o.customer_id);
  if (!to) return;
  const items = (await db.query('select subtype, actual_kg as kg, unit from order_items where order_id = $1 and actual_kg > 0 order by idx', [orderId])).rows;
  await enqueue(db, { to, template: 'customer_order_completed', params: [o.customer, o.id, o.vendor, itemList(items, to.lang), rupee(o.total_paise ?? 0)], invoiceOrderId: o.id, dedupe: `customer_order_completed:${orderId}:${version}` });
});

export const waVendorWelcome = (db: Db, vendorId: string) => safely(db, 'vendor_welcome', async () => {
  const to = await vendorOf(db, vendorId);
  const v = (await db.query('select owner, shop from vendors where id = $1', [vendorId])).rows[0];
  if (to) await enqueue(db, { to, template: 'vendor_welcome', params: [v.owner, v.shop], dedupe: `vendor_welcome:${vendorId}` });
});

export const waVendorKycVerified = (db: Db, vendorId: string) => safely(db, 'vendor_kyc_verified', async () => {
  const to = await vendorOf(db, vendorId);
  const v = (await db.query('select owner, shop from vendors where id = $1', [vendorId])).rows[0];
  if (to) await enqueue(db, { to, template: 'vendor_kyc_verified', params: [v.owner, v.shop], dedupe: `vendor_kyc_verified:${vendorId}:${Date.now()}` });
});

/** An admin gave (part of) an order to a vendor: tells the vendor, and the Admin WhatsApp number from CRM Settings. */
export const waAdminAssigned = (db: Db, assignmentId: number, actor: string) => safely(db, 'order_assigned', async () => {
  const a = (await db.query(
    `select a.vendor_id, v.owner, v.shop, o.id, o.area, o.pincode, o.city, o.slot from order_assignments a join vendors v on v.id = a.vendor_id join orders o on o.id = a.order_id where a.id = $1`, [assignmentId])).rows[0];
  const items = (await db.query('select subtype, est_kg as kg, unit from order_items where assignment_id = $1 order by idx', [assignmentId])).rows;
  const to = await vendorOf(db, a.vendor_id);
  if (to) await enqueue(db, { to, template: 'vendor_order_assigned', params: [a.owner, a.id, areaOf(a), itemList(items, to.lang), slotText(a.slot, to.lang)], dedupe: `vendor_order_assigned:${assignmentId}` });
  const admin = ((await db.query(`select value from settings where key = 'admin_whatsapp'`)).rows[0]?.value ?? '').trim();
  if (!admin) return;
  const by = (await db.query('select name from staff where email = $1', [actor])).rows[0]?.name ?? actor;
  await enqueue(db, { to: { phone: admin, lang: 'en' }, template: 'admin_order_assigned', params: [a.id, a.shop, areaOf(a), itemList(items, 'en'), by], dedupe: `admin_order_assigned:${assignmentId}` });
});

/**
 * Worker tick: one message when a vendor's trial or plan runs out unpaid. The end date is in the key, so each lapse is told once and a renewal
 * starts afresh. Only the last 2 days count, so vendors who lapsed long ago are not messaged when this first ships.
 */
export async function queueSubscriptionPending(): Promise<number> {
  const due = (await pool.query(
    `select v.id, v.owner, v.shop, v.plan_ends from vendors v
      where v.kyc = 'Approved' and v.suspended_at is null and v.sub <> 'Free' and v.plan_ends between now() - interval '2 days' and now()
        and not exists (select 1 from wa_outbox w where w.dedupe_key = 'vendor_subscription_pending:' || v.id || ':' || floor(extract(epoch from v.plan_ends)))
      limit 50`)).rows;
  let n = 0;
  for (const v of due) {
    const to = await vendorOf(pool, v.id);
    if (!to) continue;
    await enqueue(pool, { to, template: 'vendor_subscription_pending', params: [v.owner, v.shop, istDate(v.plan_ends)], dedupe: `vendor_subscription_pending:${v.id}:${Math.floor(new Date(v.plan_ends).getTime() / 1000)}` });
    n++;
  }
  return n;
}

/** Meta says try later: rate limits and its own outages. A timeout is not retried, because the message may already have gone out. */
const RETRY_CODES = [4, 80007, 130429, 131016, 131048, 131056, 133004];
const canRetry = (e: unknown) => (e instanceof WhatsAppError ? e.status === 429 || e.status >= 500 || RETRY_CODES.includes(e.code ?? 0) : !(e instanceof Error && e.name === 'TimeoutError'));
const backoff = (attempts: number) => [30, 120, 600, 1800][attempts - 1] ?? 1800;
/** Not approved in this language (yet). */
const NO_SUCH_TEMPLATE = 132001;
/** Missing, still in review, paused or disabled in Meta. The message is held and tried hourly until it is a day old, so it starts by itself on approval. */
const NOT_APPROVED = [NO_SUCH_TEMPLATE, 132015, 132016];
const HOLD_MS = 3600_000;

/** One pass of the worker. Returns how many were sent. Does nothing until WHATSAPP_TOKEN is set. */
export async function sendQueuedWhatsApp(limit = 20): Promise<number> {
  if (!config.whatsapp.token) return 0;
  const rows = (await pool.query(
    `update wa_outbox set status = 'sending', attempts = attempts + 1, updated_at = now() where id in (
       select id from wa_outbox where (status = 'queued' and next_attempt_at <= now()) or (status = 'sending' and updated_at < now() - interval '5 minutes')
       order by id limit $1 for update skip locked) returning *`, [limit])).rows;
  let sent = 0;
  await Promise.all(rows.map(async (r) => {
    const done = (status: string, code: number | null = null, next: Date | null = null) => pool.query(
      'update wa_outbox set status = $2, error_code = $3, next_attempt_at = coalesce($4, next_attempt_at), updated_at = now() where id = $1', [r.id, status, code, next]);
    // A day-old "order placed" or "assigned" only confuses people.
    if (Date.now() - new Date(r.created_at).getTime() > 86_400_000) return done('dropped');
    try {
      let doc: { data: Buffer; filename: string } | undefined;
      if (r.invoice_order_id) {
        const inv = await loadInvoice(pool, r.invoice_order_id);
        if (!inv) return done('dropped'); // no longer completed, for example reopened as a dispute
        doc = { data: await invoicePdf(inv), filename: `Scrapwale-${inv.number}.pdf` };
      }
      const send = (lang: Lang) => notifyUtility(r.phone, r.template, r.params, lang, doc);
      const ok = await send(r.lang).catch((e) => {
        if (r.lang !== 'en' && e instanceof WhatsAppError && e.code === NO_SUCH_TEMPLATE) return send('en'); // the Hindi one is not approved yet
        throw e;
      });
      if (ok) sent++;
      await done(ok ? 'sent' : 'skipped');
    } catch (e) {
      const code = e instanceof WhatsAppError ? e.code ?? null : null;
      if (code !== null && NOT_APPROVED.includes(code)) {
        // Waiting is not a failed attempt, so it does not use up the retries.
        await pool.query('update wa_outbox set attempts = 0 where id = $1', [r.id]);
        return done('queued', code, new Date(Date.now() + HOLD_MS));
      }
      console.error('whatsapp send', r.template, r.id, code ?? (e instanceof Error ? e.message : e));
      if (canRetry(e) && r.attempts < MAX_ATTEMPTS) await done('queued', code, new Date(Date.now() + backoff(r.attempts) * 1000));
      else await done('failed', code);
    }
  }));
  return sent;
}

/** Params hold names and addresses, so finished rows are not kept. */
export async function cleanupWhatsApp() {
  await pool.query(`delete from wa_outbox where status not in ('queued','sending') and updated_at < now() - interval '14 days'`);
}
