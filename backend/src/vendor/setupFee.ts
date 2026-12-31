// One-time vendor setup fee: settings key vendor_setup_fee (rupees, 0 or unset = no fee), Razorpay payment, and what the app needs to know.
import { randomBytes } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { config } from '../config.js';
import { audit, bad, HttpError, pool, tx, type Db } from '../db.js';
import { activeKeys, capturePayment, createOrder, fetchPayment, financialYear, gstIncluded, keysFor, razorpayMode, validPayment, type Mode } from '../razorpay.js';
import { logVendorTx } from '../ledger.js';
import { body, requireVendor, text } from './common.js';

/** The fee in rupees. Anything unset, negative or not a number counts as no fee. */
export async function setupFeeRupees(db: Db) {
  const n = Number((await db.query(`select value from settings where key = 'vendor_setup_fee'`)).rows[0]?.value);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}
export const feeSettled = (v: any) => !!v.setup_fee_paid_at || !!v.setup_fee_waived_at;
/** KYC is complete once the documents are with our team (waiting or approved). */
export const kycDone = (v: any) => v.kyc === 'Pending' || v.kyc === 'Approved';

/** What the vendor app needs to choose a screen. */
export async function vendorFlags(db: Db, v: any) {
  const amount = await setupFeeRupees(db), paid = feeSettled(v), due = amount > 0 && !paid;
  const kycComplete = kycDone(v);
  return {
    setupFee: { amount, paid, paidAt: v.setup_fee_paid_at ? new Date(v.setup_fee_paid_at).toISOString() : null, due },
    kycComplete, onboardingSkipped: !!v.onboarding_skipped,
    // Pending vendors get no new orders: the fee is due, or KYC is not in yet.
    pending: due || !kycComplete,
  };
}

/** For matching and accepting: has this vendor paid, or never had to pay? */
export async function requireFeeCleared(db: Db, v: any) {
  if ((await setupFeeRupees(db)) > 0 && !feeSettled(v)) throw new HttpError(402, 'Pay the one-time setup fee to receive new pickups.', 'setup_fee_due');
}

/** A captured payment: mark the vendor paid and record it with the plan payments. Safe to run twice (page and webhook). */
export async function settleSetupFee(db: Db, orderId: string, paymentId: string) {
  const o = (await db.query('select * from setup_fee_orders where id = $1 for update', [orderId])).rows[0];
  if (!o || o.status === 'Paid') return;
  const v = (await db.query('select * from vendors where id = $1 for update', [o.vendor_id])).rows[0];
  const invoice = o.mode === 'live'
    ? `SW/${financialYear(new Date())}/R${String((await db.query(`select nextval('invoice_no_seq') as n`)).rows[0].n).padStart(5, '0')}` : null;
  await db.query(`insert into payments (id, vendor_id, vendor, plan, amount_paise, gst_paise, status, invoice, at, method) values ($1,$2,$3,'Setup fee',$4,$5,'Captured',$6,now(),$7)`,
    [paymentId, v.id, v.shop, o.amount_paise, gstIncluded(o.amount_paise), invoice, o.mode === 'live' ? 'Razorpay' : 'Razorpay (test)']);
  await logVendorTx(db, { vendorId: v.id, kind: 'setup_fee_paid', actor: `vendor ${v.id}`, plan: 'Setup fee', amountPaise: o.amount_paise, gstPaise: gstIncluded(o.amount_paise), paymentId, invoice, method: o.mode === 'live' ? 'Razorpay' : 'Razorpay (test)' });
  await db.query('update vendors set setup_fee_paid_at = now(), setup_fee_paise = $2, setup_fee_payment_id = $3 where id = $1', [v.id, o.amount_paise, paymentId]);
  await db.query(`update setup_fee_orders set status = 'Paid', payment_id = $2, paid_at = now() where id = $1`, [orderId, paymentId]);
  await audit(db, `vendor ${v.id}`, 'Setup fee paid', `${o.amount_paise / 100}${o.mode === 'test' ? ' (test payment)' : ''}`);
}

/** Checks the payment with Razorpay itself (capturing it if needed) before the vendor is marked paid. */
export async function confirmSetupFee(order: any, paymentId: string) {
  const keys = keysFor(order.mode as Mode);
  if (!keys || order.mode !== razorpayMode()) throw bad('This payment is no longer valid. Start the payment again.');
  let p = await fetchPayment(keys, paymentId);
  if (p.order_id !== order.id || p.amount !== order.amount_paise) throw bad('This payment does not match the order.');
  if (p.status === 'authorized') p = await capturePayment(keys, paymentId, order.amount_paise);
  if (p.status !== 'captured') throw bad('The payment has not gone through.');
  await tx((db) => settleSetupFee(db, order.id, paymentId));
}

export function setupFeeRoutes(app: FastifyInstance) {
  const read = async (db: Db, v: any) => {
    const f = (await vendorFlags(db, v)).setupFee;
    return { amount: f.amount, paid: f.paid, paidAt: f.paidAt, due: f.due };
  };
  app.get('/v1/vendor/setup-fee', async (req) => {
    const v = await requireVendor(pool, req);
    return read(pool, v);
  });

  /** Opens a Razorpay order for the fee. The amount always comes from our settings, never from the app. */
  app.post('/v1/vendor/setup-fee/order', async (req) => {
    const v = await requireVendor(pool, req);
    const amount = await setupFeeRupees(pool);
    if (!amount) throw bad('There is no setup fee to pay.');
    if (feeSettled(v)) throw new HttpError(409, 'The setup fee is already paid.', 'already_paid');
    const keys = activeKeys();
    if (!keys) throw new HttpError(503, 'Online payment is not available yet. Please contact support.', 'payments_unavailable');
    const recent = (await pool.query(`select count(*)::int as n from setup_fee_orders where vendor_id = $1 and created_at > now() - interval '1 hour'`, [v.id])).rows[0].n;
    if (recent >= 10) throw new HttpError(429, 'Too many payment attempts. Please try again in an hour.', 'rate_limited');
    const order = await createOrder(keys, amount * 100, `fee-${v.id}-${Date.now()}`.slice(0, 40));
    const token = randomBytes(24).toString('base64url');
    await pool.query('insert into setup_fee_orders (id, token, vendor_id, amount_paise, mode) values ($1,$2,$3,$4,$5)', [order.id, token, v.id, amount * 100, keys.mode]);
    // `url` is a ready checkout page the app can open in the browser; the Razorpay values are for a native checkout.
    return { url: `${config.publicUrl}/v1/fee-pay/${token}`, orderId: order.id, keyId: keys.keyId, amount, amountPaise: amount * 100, currency: 'INR', mode: keys.mode, testMode: keys.mode === 'test', name: 'Scrapwale', description: 'One-time setup fee' };
  });

  /** The three values Razorpay Checkout returns. Both snake_case (as Razorpay sends them) and camelCase are accepted. */
  app.post('/v1/vendor/setup-fee/verify', async (req) => {
    const v = await requireVendor(pool, req);
    const b = body(req);
    const orderId = text(b.razorpay_order_id ?? b.orderId, 80), paymentId = text(b.razorpay_payment_id ?? b.paymentId, 80), sig = b.razorpay_signature ?? b.signature;
    const order = (await pool.query('select * from setup_fee_orders where id = $1 and vendor_id = $2', [orderId, v.id])).rows[0];
    if (!order) throw new HttpError(404, 'Payment not found. Start the payment again.', 'not_found');
    if (!validPayment(order.id, paymentId, sig, keysFor(order.mode)?.keySecret ?? '')) throw bad('The payment could not be verified.');
    await confirmSetupFee(order, paymentId);
    return read(pool, await requireVendor(pool, req));
  });

  /** "Skip for now" on the fee or KYC screen. The vendor stays Pending until both are done. */
  app.post('/v1/vendor/onboarding/skip', async (req) => tx(async (db) => {
    const v = await requireVendor(db, req, true);
    await db.query('update vendors set onboarding_skipped = true where id = $1', [v.id]);
    return vendorFlags(db, { ...v, onboarding_skipped: true });
  }));
}
