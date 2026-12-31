// Vendor plan payments: the web checkout page the Vendor App opens in the browser, and Razorpay's webhook.
import { randomBytes } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { config } from './config.js';
import { audit, bad, HttpError, pool, tx, type Db } from './db.js';
import { logVendorTx } from './ledger.js';
import { confirmSetupFee } from './vendor/setupFee.js';
import { activeKeys, addMonths, PERIOD_MONTHS, capturePayment, createOrder, fetchPayment, financialYear, gstIncluded, keysFor, razorpayMode, validPayment, validWebhook, webhookSecretFor, type Mode } from './razorpay.js';

export const RAZORPAY_WEBHOOK_PATH = '/v1/webhooks/razorpay';

/** Opens a Razorpay order for a plan and returns the page to pay on. The price always comes from our table. */
export async function startCheckout(vendor: any, planId: string) {
  const keys = activeKeys();
  if (!keys) throw new HttpError(503, 'Online payment is not available yet. Use a coupon code or contact support.', 'payments_unavailable');
  if (vendor.kyc !== 'Approved' || vendor.suspended_at) throw new HttpError(403, 'Your shop must be approved and active to buy a plan.', 'not_approved');
  if (vendor.sub === 'Free') throw bad('You are on the free tier, so there is nothing to pay.');
  const plan = (await pool.query(`select * from fee_plans where id = $1 and active and kind = 'Subscription' and price_paise > 0`, [planId])).rows[0];
  if (!plan) throw bad('That plan is no longer available.');
  // One plan at a time: while another plan still has time left, the vendor can only renew that one. A switch happens after it ends (or an admin changes it).
  if (['Active', 'Grace'].includes(vendor.sub) && vendor.plan_ends && new Date(vendor.plan_ends) > new Date() && vendor.plan_name !== plan.name)
    throw new HttpError(409, `You are on the ${vendor.plan_name} plan until ${new Date(vendor.plan_ends).toISOString().slice(0, 10)}. Renew it, or choose another plan after it ends.`, 'plan_running');
  const recent = (await pool.query(`select count(*)::int as n from gateway_orders where vendor_id = $1 and created_at > now() - interval '1 hour'`, [vendor.id])).rows[0].n;
  if (recent >= 10) throw new HttpError(429, 'Too many payment attempts. Please try again in an hour.', 'rate_limited');
  const order = await createOrder(keys, plan.price_paise, `${vendor.id}-${Date.now()}`.slice(0, 40));
  const token = randomBytes(24).toString('base64url');
  await pool.query('insert into gateway_orders (id, token, vendor_id, plan_id, amount_paise, mode) values ($1,$2,$3,$4,$5,$6)',
    [order.id, token, vendor.id, plan.id, plan.price_paise, keys.mode]);
  return { url: `${config.publicUrl}/v1/pay/${token}` };
}

/**
 * Records a captured payment and extends the plan. The page and the webhook can both report the same payment,
 * so the order row is locked and a paid one is left alone.
 */
export async function settle(db: Db, orderId: string, paymentId: string) {
  const o = (await db.query('select * from gateway_orders where id = $1 for update', [orderId])).rows[0];
  if (!o || o.status === 'Paid') return;
  const v = (await db.query('select * from vendors where id = $1 for update', [o.vendor_id])).rows[0];
  const plan = (await db.query('select * from fee_plans where id = $1', [o.plan_id])).rows[0];
  const from = v.plan_ends && new Date(v.plan_ends) > new Date() ? new Date(v.plan_ends) : new Date();
  const ends = addMonths(from, PERIOD_MONTHS[plan.period] ?? 1);
  // Test payments move no money, so they never take a number in the GST invoice series.
  const invoice = o.mode === 'live'
    ? `SW/${financialYear(new Date())}/R${String((await db.query(`select nextval('invoice_no_seq') as n`)).rows[0].n).padStart(5, '0')}`
    : null;
  await db.query(`insert into payments (id, vendor_id, vendor, plan, amount_paise, gst_paise, status, invoice, at, method) values ($1,$2,$3,$4,$5,$6,'Captured',$7,now(),$8)`,
    [paymentId, v.id, v.shop, plan.name, o.amount_paise, gstIncluded(o.amount_paise), invoice, o.mode === 'live' ? 'Razorpay' : 'Razorpay (test)']);
  // Renewing the same plan before it ends carries on from its start date. Anything else starts a plan today.
  await db.query(`update vendors set plan_started_at = case when sub = 'Active' and plan_name = $2 and plan_ends > now() then coalesce(plan_started_at, now()) else now() end,
    sub = 'Active', plan_name = $2, plan_ends = $3 where id = $1`, [v.id, plan.name, ends]);
  await logVendorTx(db, { vendorId: v.id, kind: 'plan_paid', actor: `vendor ${v.id}`, plan: plan.name, amountPaise: o.amount_paise, gstPaise: gstIncluded(o.amount_paise), paymentId, invoice,
    method: o.mode === 'live' ? 'Razorpay' : 'Razorpay (test)', startsAt: from, endsAt: ends });
  await db.query(`update gateway_orders set status = 'Paid', payment_id = $2, paid_at = now() where id = $1`, [orderId, paymentId]);
  await audit(db, `vendor ${v.id}`, 'Plan paid', `${plan.name}${o.mode === 'test' ? ' (test payment)' : ''}: now ends ${ends.toISOString().slice(0, 10)}`);
}

/** Checks the payment with Razorpay itself (capturing it if needed) before the plan is extended. */
async function confirm(order: any, paymentId: string) {
  const keys = keysFor(order.mode as Mode);
  // After a switch to live, an old test order must not buy a plan.
  if (!keys || order.mode !== razorpayMode()) throw bad('This payment link is no longer valid.');
  let p = await fetchPayment(keys, paymentId);
  if (p.order_id !== order.id || p.amount !== order.amount_paise) throw bad('This payment does not match the order.');
  if (p.status === 'authorized') p = await capturePayment(keys, paymentId, order.amount_paise);
  if (p.status !== 'captured') throw bad('The payment has not gone through.');
  await tx((db) => settle(db, order.id, paymentId));
}

/** A payment that did not go through changes nothing; it is only written to the vendor's transaction log. */
async function logFailed(p: any, mode: Mode) {
  const o = (await pool.query(
    `select g.vendor_id, g.amount_paise, f.name as plan from gateway_orders g join fee_plans f on f.id = g.plan_id where g.id = $1 and g.mode = $2
     union all select vendor_id, amount_paise, 'Setup fee' from setup_fee_orders where id = $1 and mode = $2`, [p.order_id, mode])).rows[0];
  if (!o) return;
  await logVendorTx(pool, { vendorId: o.vendor_id, kind: 'payment_failed', actor: `vendor ${o.vendor_id}`, plan: o.plan, amountPaise: o.amount_paise, paymentId: String(p.id),
    method: mode === 'live' ? 'Razorpay' : 'Razorpay (test)', note: String(p.error_description ?? '').slice(0, 200) });
}

const page = (body: string) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Scrapwale plan payment</title>
<style>body{font-family:system-ui,sans-serif;margin:0;padding:32px 20px;text-align:center;color:#0f3d46;background:#fff}button{font:inherit;padding:14px 28px;border:0;border-radius:10px;background:#0f7a5a;color:#fff}</style></head><body>${body}</body></html>`;
// Safe inside a <script>: "<" cannot close the tag.
const js = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c');

export async function payments(app: FastifyInstance) {
  app.get('/v1/pay/:token', { logLevel: 'warn' }, async (req, reply) => {
    const { token } = req.params as { token: string };
    const o = (await pool.query(
      `select g.*, p.name as plan, v.phone, v.owner from gateway_orders g join fee_plans p on p.id = g.plan_id join vendors v on v.id = g.vendor_id
        where g.token = $1 and g.created_at > now() - interval '1 hour'`, [token])).rows[0];
    reply.type('text/html').header('cache-control', 'no-store').header('referrer-policy', 'no-referrer');
    const keys = o && o.mode === razorpayMode() ? keysFor(o.mode) : null;
    if (!o || !keys) return page('<h2>This link has expired</h2><p>Go back to the Scrapwale Vendor app and tap Pay again.</p>');
    if (o.status === 'Paid') return page('<h2>Payment received</h2><p>You can go back to the app.</p>');
    const options = {
      key: keys.keyId, order_id: o.id, name: 'Scrapwale', description: `${o.plan} plan`,
      prefill: { name: o.owner, contact: o.phone },
    };
    return page(`<h2>${o.mode === 'test' ? 'TEST MODE, no money moves' : 'Scrapwale vendor plan'}</h2><p id="m">Opening secure payment…</p><button id="b">Pay now</button>
<script src="https://checkout.razorpay.com/v1/checkout.js"></script>
<script>
const o = ${js(options)}, m = document.getElementById('m'), b = document.getElementById('b');
o.handler = async (r) => {
  b.hidden = true; m.textContent = 'Confirming your payment…';
  try {
    const res = await fetch(location.pathname + '/verify', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(r) });
    if (!res.ok) throw new Error();
    m.textContent = 'Payment received. Go back to the Scrapwale app.';
  } catch { m.textContent = 'We could not confirm it yet. If money left your account, the plan updates on its own shortly.'; }
};
const open = () => { m.textContent = 'Complete the payment to continue.'; new Razorpay(o).open(); };
b.onclick = open; open();
</script>`);
  });

  // The one-time vendor setup fee uses the same Razorpay page, opened from the Vendor app.
  app.get('/v1/fee-pay/:token', { logLevel: 'warn' }, async (req, reply) => {
    const { token } = req.params as { token: string };
    const o = (await pool.query(
      `select f.*, v.phone, v.owner from setup_fee_orders f join vendors v on v.id = f.vendor_id where f.token = $1 and f.created_at > now() - interval '1 hour'`, [token])).rows[0];
    reply.type('text/html').header('cache-control', 'no-store').header('referrer-policy', 'no-referrer');
    const keys = o && o.mode === razorpayMode() ? keysFor(o.mode) : null;
    if (!o || !keys) return page('<h2>This link has expired</h2><p>Go back to the Scrapwale Vendor app and tap Pay again.</p>');
    if (o.status === 'Paid') return page('<h2>Payment received</h2><p>You can go back to the app.</p>');
    const options = { key: keys.keyId, order_id: o.id, name: 'Scrapwale', description: 'One-time setup fee', prefill: { name: o.owner, contact: o.phone } };
    return page(`<h2>${o.mode === 'test' ? 'TEST MODE, no money moves' : 'Scrapwale setup fee'}</h2><p id="m">Opening secure payment…</p><button id="b">Pay now</button>
<script src="https://checkout.razorpay.com/v1/checkout.js"></script>
<script>
const o = ${js(options)}, m = document.getElementById('m'), b = document.getElementById('b');
o.handler = async (r) => {
  b.hidden = true; m.textContent = 'Confirming your payment…';
  try {
    const res = await fetch(location.pathname + '/verify', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(r) });
    if (!res.ok) throw new Error();
    m.textContent = 'Payment received. Go back to the Scrapwale app.';
  } catch { m.textContent = 'We could not confirm it yet. If money left your account, the app updates on its own shortly.'; }
};
const open = () => { m.textContent = 'Complete the payment to continue.'; new Razorpay(o).open(); };
b.onclick = open; open();
</script>`);
  });
  app.post('/v1/fee-pay/:token/verify', { logLevel: 'warn' }, async (req) => {
    const { token } = req.params as { token: string };
    const b = (req.body ?? {}) as Record<string, unknown>;
    const order = (await pool.query('select * from setup_fee_orders where token = $1', [token])).rows[0];
    if (!order) throw new HttpError(404, 'Payment not found.', 'not_found');
    const paymentId = String(b.razorpay_payment_id ?? '');
    if (!validPayment(order.id, paymentId, b.razorpay_signature, keysFor(order.mode)?.keySecret ?? '')) throw bad('The payment could not be verified.');
    await confirmSetupFee(order, paymentId);
    return { ok: true };
  });

  app.post('/v1/pay/:token/verify', { logLevel: 'warn' }, async (req) => {
    const { token } = req.params as { token: string };
    const b = (req.body ?? {}) as Record<string, unknown>;
    const order = (await pool.query('select * from gateway_orders where token = $1', [token])).rows[0];
    if (!order) throw new HttpError(404, 'Payment not found.', 'not_found');
    const paymentId = String(b.razorpay_payment_id ?? '');
    if (!validPayment(order.id, paymentId, b.razorpay_signature, keysFor(order.mode)?.keySecret ?? '')) throw bad('The payment could not be verified.');
    await confirm(order, paymentId);
    return { ok: true };
  });

  await app.register(async (hook) => {
    // The signature covers the exact bytes sent, so this scope keeps the body unparsed.
    hook.removeAllContentTypeParsers();
    hook.addContentTypeParser('*', { parseAs: 'buffer' }, (_req, body, done) => done(null, body));
    hook.post(RAZORPAY_WEBHOOK_PATH, async (req) => {
      const raw = req.body as Buffer;
      const signature = req.headers['x-razorpay-signature'];
      // Test and live webhooks point at the same address and have their own secrets.
      const mode = (['test', 'live'] as const).find((m) => validWebhook(raw, signature, webhookSecretFor(m)));
      if (!Buffer.isBuffer(raw) || !mode) throw new HttpError(403, 'Bad signature.', 'forbidden');
      const event = JSON.parse(raw.toString('utf8'));
      const p = event?.payload?.payment?.entity;
      if (event?.event === 'payment.failed' && p?.order_id && p?.id) { await logFailed(p, mode); return { ok: true }; }
      if (!['payment.captured', 'order.paid'].includes(event?.event) || !p?.order_id) return { ok: true };
      const order = (await pool.query('select * from gateway_orders where id = $1', [p.order_id])).rows[0];
      const fee = order ? null : (await pool.query('select * from setup_fee_orders where id = $1', [p.order_id])).rows[0];
      if (fee && fee.status !== 'Paid' && fee.mode === mode && mode === razorpayMode()) await confirmSetupFee(fee, p.id);
      // Unknown or already handled orders are acknowledged so Razorpay stops resending them.
      if (order && order.status !== 'Paid' && order.mode === mode && mode === razorpayMode()) await confirm(order, p.id);
      return { ok: true };
    });
  });
}
