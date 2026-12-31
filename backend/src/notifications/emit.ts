// emit(): writes the inbox row and queues one push per device, inside the caller's transaction, so a rolled-back order change sends nothing.
import type { Db } from '../db.js';

type Lang = 'en' | 'hi';
type Vars = Record<string, string | number | undefined>;
interface Text { title: Record<Lang, string>; body: Record<Lang, string> }
interface Def extends Text {
  app: 'customer' | 'vendor';
  urgent?: boolean;
  /** Android channel. Created by the app on first launch; the ids must match what the apps create. */
  channel: 'new_orders' | 'order_updates' | 'account' | 'order_assigned' | 'order_cancelled';
  /** Inbox only: no push (the person is already in the app or it is noise). */
  inboxOnly?: boolean;
}

/**
 * Default wording, English and Hindi. Hindi needs a native read before release.
 * Lock-screen text carries no phone numbers, addresses or amounts; details are in the app.
 */
export const EVENTS = {
  'offer.new': { app: 'vendor', urgent: true, channel: 'new_orders',
    title: { en: 'New pickup request', hi: 'नया पिकअप अनुरोध' },
    body: { en: '{area} · about {km} km away. Open to accept before it expires.', hi: '{area} · लगभग {km} किमी दूर। समय खत्म होने से पहले स्वीकार करें।' } },
  'offer.expired': { app: 'vendor', channel: 'new_orders', inboxOnly: true,
    title: { en: 'Pickup request expired', hi: 'पिकअप अनुरोध समाप्त' },
    body: { en: 'You did not answer in time, so it went to another vendor.', hi: 'आपने समय पर जवाब नहीं दिया, इसलिए यह दूसरे वेंडर को भेजा गया।' } },
  'order.cancelled_vendor': { app: 'vendor', urgent: true, channel: 'order_cancelled',
    title: { en: 'Pickup cancelled', hi: 'पिकअप रद्द हुआ' },
    body: { en: 'The customer cancelled order {order}. You do not need to go.', hi: 'ग्राहक ने ऑर्डर {order} रद्द कर दिया। आपको जाने की ज़रूरत नहीं।' } },
  'kyc.approved': { app: 'vendor', channel: 'account',
    title: { en: 'Your shop is approved', hi: 'आपकी दुकान स्वीकृत हो गई' },
    body: { en: 'You can go online and receive pickups.', hi: 'अब आप ऑनलाइन होकर पिकअप पा सकते हैं।' } },
  'kyc.rejected': { app: 'vendor', channel: 'account',
    title: { en: 'Action needed on your documents', hi: 'आपके दस्तावेज़ों पर कार्रवाई ज़रूरी' },
    body: { en: 'Open the app to see what to fix and resubmit.', hi: 'क्या ठीक करना है यह देखने के लिए ऐप खोलें और फिर से जमा करें।' } },
  'kyc.reminder': { app: 'vendor', channel: 'account',
    title: { en: 'Finish your KYC', hi: 'अपना KYC पूरा करें' },
    body: { en: 'Your shop cannot get pickups yet. Open the app to see which documents are needed.', hi: 'आपकी दुकान को अभी पिकअप नहीं मिल सकते। कौन से दस्तावेज़ चाहिए, यह देखने के लिए ऐप खोलें।' } },
  'order.assigned': { app: 'vendor', urgent: true, channel: 'order_assigned',
    title: { en: 'Pickup assigned to you', hi: 'आपको पिकअप सौंपा गया' },
    body: { en: 'Scrapwale assigned you order {order} in {area}. Open the app for details.', hi: 'Scrapwale ने आपको {area} में ऑर्डर {order} सौंपा है। जानकारी के लिए ऐप खोलें।' } },
  'bizkyc.approved': { app: 'customer', channel: 'account',
    title: { en: 'Your business is approved', hi: 'आपका बिज़नेस स्वीकृत हो गया' },
    body: { en: 'You can now book industry scrap pickups.', hi: 'अब आप इंडस्ट्री स्क्रैप पिकअप बुक कर सकते हैं।' } },
  'bizkyc.rejected': { app: 'customer', channel: 'account',
    title: { en: 'Action needed on your business details', hi: 'आपके बिज़नेस की जानकारी में बदलाव ज़रूरी' },
    body: { en: 'Open the app to see what to fix and send it again.', hi: 'क्या ठीक करना है यह देखने के लिए ऐप खोलें और फिर से भेजें।' } },
  'order.accepted': { app: 'customer', channel: 'order_updates',
    title: { en: 'Vendor accepted your pickup', hi: 'वेंडर ने आपका पिकअप स्वीकार किया' },
    body: { en: '{shop} will collect your scrap.', hi: '{shop} आपका कबाड़ लेने आएगा।' } },
  'order.enroute': { app: 'customer', channel: 'order_updates',
    title: { en: 'Your vendor is on the way', hi: 'आपका वेंडर रास्ते में है' },
    body: { en: 'Please keep your scrap ready.', hi: 'कृपया अपना कबाड़ तैयार रखें।' } },
  'order.arrived': { app: 'customer', urgent: true, channel: 'order_updates',
    title: { en: 'Your vendor has arrived', hi: 'आपका वेंडर पहुँच गया है' },
    body: { en: 'Open the app for the pickup details.', hi: 'पिकअप की जानकारी के लिए ऐप खोलें।' } },
  'order.verifying': { app: 'customer', channel: 'order_updates',
    title: { en: 'Weighing done', hi: 'तौल पूरी हुई' },
    body: { en: 'Check the weight and amount in the app.', hi: 'ऐप में वज़न और रकम देखें।' } },
  'order.completed': { app: 'customer', channel: 'order_updates',
    title: { en: 'Pickup completed', hi: 'पिकअप पूरा हुआ' },
    body: { en: 'Thank you! Please rate your pickup.', hi: 'धन्यवाद! कृपया अपने पिकअप को रेट करें।' } },
  'order.vendor_released': { app: 'customer', channel: 'order_updates',
    title: { en: 'Finding you another vendor', hi: 'आपके लिए दूसरा वेंडर ढूँढ रहे हैं' },
    body: { en: 'Your vendor could not make it. We are looking for another one.', hi: 'आपका वेंडर नहीं आ सका। हम दूसरा वेंडर ढूँढ रहे हैं।' } },
  'order.no_vendor': { app: 'customer', channel: 'order_updates',
    title: { en: 'Still looking for a vendor', hi: 'अभी वेंडर ढूँढ रहे हैं' },
    body: { en: 'No vendor is free right now. Our team is on it and we will update you.', hi: 'अभी कोई वेंडर खाली नहीं है। हमारी टीम काम कर रही है, हम आपको बताएँगे।' } },
  'test': { app: 'customer', channel: 'account',
    title: { en: 'Scrapwale test notification', hi: 'Scrapwale टेस्ट सूचना' },
    body: { en: 'Notifications are working on this phone.', hi: 'इस फ़ोन पर सूचनाएँ चल रही हैं।' } },
} as const satisfies Record<string, Def>;
export type EventType = keyof typeof EVENTS;

export const fill = (t: string, v: Vars) => t.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ''));

export interface EmitInput {
  type: EventType;
  userId: string;
  /** One notification per key per user; repeating an emit with the same key does nothing. */
  dedupe: string;
  vars?: Vars;
  /** Order, assignment etc. for the app to open the right screen. Strings only (FCM data). */
  data?: Record<string, string>;
  /** The notification is stale after this; queued pushes past it are dropped. */
  expiresAt?: Date;
  /** Override the app (the 'test' type is sent to whichever app the user's token belongs to). */
  app?: 'customer' | 'vendor';
}

/** Returns the notification id, or null when it was already emitted. */
export async function emit(db: Db, e: EmitInput): Promise<number | null> {
  const d = EVENTS[e.type] as Def, v = e.vars ?? {}, app = e.app ?? d.app;
  const r = await db.query(
    `insert into notifications (user_id, app, type, title_en, body_en, title_hi, body_hi, data, urgent, dedupe_key, expires_at)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) on conflict (user_id, dedupe_key) do nothing returning id`,
    [e.userId, app, e.type, fill(d.title.en, v), fill(d.body.en, v), fill(d.title.hi, v), fill(d.body.hi, v),
      JSON.stringify(e.data ?? {}), !!d.urgent, e.dedupe, e.expiresAt ?? null]);
  const id: number | undefined = r.rows[0]?.id;
  if (!id) return null;
  if (!d.inboxOnly) {
    await db.query(
      `insert into push_outbox (notification_id, device_token_id)
       select $1, t.id from device_tokens t where t.user_id = $2 and t.app = $3 and t.revoked_at is null and t.push_enabled`, [id, e.userId, app]);
  }
  return id;
}

/** emit() that never breaks the business action that called it: a notification problem must not roll back an order. */
export async function emitSafe(db: Db, e: EmitInput) {
  const inTx = 'release' in db; // a PoolClient inside tx(); a bare Pool cannot hold a savepoint
  try {
    if (inTx) await db.query('savepoint emit_sp');
    const id = await emit(db, e);
    if (inTx) await db.query('release savepoint emit_sp');
    return id;
  } catch (err) {
    if (inTx) await db.query('rollback to savepoint emit_sp').catch(() => {});
    console.error('emit', e.type, err instanceof Error ? err.message : err);
    return null;
  }
}

/** The app user behind a customer profile row (an order's customer_id). */
export async function customerUser(db: Db, customerId: string): Promise<string | null> {
  return (await db.query('select user_id from customers where id = $1', [customerId])).rows[0]?.user_id ?? null;
}
/** The app user who signs in as a vendor: users.phone is 91XXXXXXXXXX, vendors.phone is shown as typed. */
export async function vendorUser(db: Db, vendorId: string): Promise<string | null> {
  return (await db.query(
    `select u.id from vendors v join users u on right(u.phone, 10) = right(regexp_replace(v.phone, '\\D', '', 'g'), 10) where v.id = $1 order by u.created_at limit 1`, [vendorId])).rows[0]?.id ?? null;
}

/** Emits to the customer of an order. No-ops when the order has no app user (an order the admin typed in). */
export async function emitToCustomerOf(db: Db, orderId: string, type: EventType, key: string, vars: Vars = {}) {
  const o = (await db.query('select customer_id from orders where id = $1', [orderId])).rows[0];
  const u = o && await customerUser(db, o.customer_id);
  if (u) await emitSafe(db, { type, userId: u, dedupe: `${type}:${orderId}:${key}`, vars, data: { orderId } });
}
export async function emitToVendor(db: Db, vendorId: string, type: EventType, dedupe: string, e: Partial<EmitInput> = {}) {
  const u = await vendorUser(db, vendorId);
  if (u) await emitSafe(db, { type, userId: u, dedupe, ...e });
}
