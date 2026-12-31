// Razorpay REST calls and the pure checks around them. Keys come only from the server env file; never log them.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { config } from './config.js';
import { HttpError, type Db } from './db.js';
import { getSecret } from './secrets.js';

export type Mode = 'test' | 'live';
export interface Keys { mode: Mode; keyId: string; keySecret: string; webhookSecret: string }

/**
 * What the admin chose in CRM Settings. The mode lives in the settings table and keys pasted in the CRM in app_secrets (encrypted);
 * both win over the server env file, which stays the fallback. Reloaded after every change and once a minute.
 */
const FIELDS = ['key_id', 'key_secret', 'webhook'] as const;
export type KeyField = (typeof FIELDS)[number];
export const razorpaySecretName = (mode: Mode, f: KeyField) => `razorpay_${mode}_${f}`;
const runtime = { mode: null as Mode | null, crm: {} as Record<string, string> };

export async function loadRazorpay(db: Db) {
  const m = (await db.query(`select value from settings where key = 'razorpay_mode'`)).rows[0]?.value;
  runtime.mode = m === 'live' || m === 'test' ? m : null;
  const crm: Record<string, string> = {};
  for (const mode of ['test', 'live'] as const) for (const f of FIELDS) {
    const v = await getSecret(db, razorpaySecretName(mode, f));
    if (v) crm[razorpaySecretName(mode, f)] = v;
  }
  runtime.crm = crm;
}
/** The mode payments use now: the admin's choice, else RAZORPAY_MODE from the env file, else test. */
export const razorpayMode = (): Mode => runtime.mode ?? config.razorpay.mode;
/** Where one value comes from, for the Settings page. */
export function keyValue(mode: Mode, f: KeyField): { value: string; source: 'crm' | 'env' | null } {
  const crm = runtime.crm[razorpaySecretName(mode, f)];
  if (crm) return { value: crm, source: 'crm' };
  const env = f === 'key_id' ? config.razorpay[mode].keyId : f === 'key_secret' ? config.razorpay[mode].keySecret : config.razorpay[mode].webhookSecret;
  return env ? { value: env, source: 'env' } : { value: '', source: null };
}
export const webhookSecretFor = (mode: Mode) => keyValue(mode, 'webhook').value;

/** The keys for a mode, or null when they are not set. A live key in the test slot (or the reverse) counts as not set. */
export function keysFor(mode: Mode): Keys | null {
  const keyId = keyValue(mode, 'key_id').value, keySecret = keyValue(mode, 'key_secret').value;
  if (!keyId.startsWith(`rzp_${mode}_`) || !keySecret) return null;
  return { mode, keyId, keySecret, webhookSecret: webhookSecretFor(mode) };
}
export const activeKeys = () => keysFor(razorpayMode());

const hmac = (secret: string, data: string | Buffer) => createHmac('sha256', secret).update(data).digest('hex');
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Signature Razorpay Checkout hands back to the page: order id and payment id, signed with the key secret. */
export const validPayment = (orderId: string, paymentId: string, signature: unknown, keySecret: string) =>
  !!keySecret && typeof signature === 'string' && same(signature, hmac(keySecret, `${orderId}|${paymentId}`));
/** Webhook signature: the exact bytes received, signed with the webhook secret. */
export const validWebhook = (raw: Buffer, signature: unknown, webhookSecret: string) =>
  !!webhookSecret && typeof signature === 'string' && same(signature, hmac(webhookSecret, raw));

/** Plan prices include 18% GST. */
export const gstIncluded = (paise: number) => Math.round((paise * 18) / 118);

/** Calendar months, staying on the last day when the target month is shorter. */
/** Months a plan period buys. Several plans can be on sale, but a vendor holds one at a time. */
export const PERIOD_MONTHS: Record<string, number> = { Monthly: 1, Quarterly: 3, 'Half-yearly': 6, Annual: 12 };
export function addMonths(from: Date, months: number) {
  const d = new Date(from);
  d.setUTCMonth(d.getUTCMonth() + months, 1);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(from.getUTCDate(), last));
  return d;
}

/** Indian financial year, April to March, as "26-27". */
export function financialYear(at: Date) {
  const ist = new Date(at.getTime() + 5.5 * 3600_000);
  const y = ist.getUTCFullYear() - (ist.getUTCMonth() < 3 ? 1 : 0);
  return `${String(y % 100).padStart(2, '0')}-${String((y + 1) % 100).padStart(2, '0')}`;
}

async function api<T>(keys: Keys, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`https://api.razorpay.com/v1/${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { authorization: `Basic ${Buffer.from(`${keys.keyId}:${keys.keySecret}`).toString('base64')}`, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15_000),
  }).catch(() => null);
  if (!res?.ok) throw new HttpError(502, 'Our payment partner could not be reached. Please try again.', 'gateway_error');
  return (await res.json()) as T;
}

export interface GatewayPayment { id: string; order_id: string; amount: number; status: string }
export const createOrder = (keys: Keys, amountPaise: number, receipt: string) =>
  api<{ id: string }>(keys, 'orders', { amount: amountPaise, currency: 'INR', receipt });
export const fetchPayment = (keys: Keys, id: string) => api<GatewayPayment>(keys, `payments/${encodeURIComponent(id)}`);
export const capturePayment = (keys: Keys, id: string, amountPaise: number) =>
  api<GatewayPayment>(keys, `payments/${encodeURIComponent(id)}/capture`, { amount: amountPaise, currency: 'INR' });
