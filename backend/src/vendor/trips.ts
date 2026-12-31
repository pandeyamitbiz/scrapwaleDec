import type { FastifyInstance, FastifyRequest } from 'fastify';
import { bad, HttpError, pool, tx, type Db } from '../db.js';
import { addEvent, matchOrder, respondOffer, setting } from '../matching.js';
import { chargeFor, chargeView, orderRule, restOfOrder } from '../charges.js';
import { refreshBonus, settleBonus } from '../bonus.js';
import { nearOrder } from './proof.js';
import { emitToCustomerOf } from '../notifications/emit.js';
import { body, requireCanReceive, requireVendor, sweepSubscriptions, text } from './common.js';
import { requireFeeCleared } from './setupFee.js';

const PHOTOS_NEEDED = 2;
/** Questions a vendor answers about a customer. Keys are stored with the rating, so only add to this list. */
export const CUSTOMER_RATING_PARAMS = ['behaviour', 'ready', 'accuracy', 'payment', 'access'] as const;
const PIN_TRIES = 5, PIN_LOCK_MIN = 15;
const lockedError = (until: Date | string) =>
  new HttpError(429, `Too many wrong PINs. Try again in ${Math.max(1, Math.ceil((new Date(until).getTime() - Date.now()) / 60_000))} minutes.`, 'pin_locked');
const notFound = () => new HttpError(404, 'Pickup not found.', 'not_found');

/** The caller's own assignment with its order, locked. Anyone else's id reads as not found. */
async function own(db: Db, req: FastifyRequest, lock = true) {
  const v = await requireVendor(db, req);
  const id = Number((req.params as any).id);
  if (!Number.isSafeInteger(id)) throw notFound();
  // Assignment first, then order: the order respondOffer locks them in, so the offer sweep cannot deadlock with us.
  const a = (await db.query(`select * from order_assignments where id = $1 and vendor_id = $2${lock ? ' for update' : ''}`, [id, v.id])).rows[0];
  if (!a) throw notFound();
  const o = (await db.query(`select * from orders where id = $1${lock ? ' for update' : ''}`, [a.order_id])).rows[0];
  const t = (await db.query('select * from vendor_trips where assignment_id = $1', [id])).rows[0];
  return { v, a, o, t };
}

function stageOf(a: any, o: any, t: any): string {
  if (a.status === 'Cancelled' || o.status === 'Cancelled') return 'cancelled';
  if (o.status === 'Completed') return 'done';
  if (o.status === 'Disputed' && t && ['verifying', 'done'].includes(t.stage)) return 'disputed';
  return t?.stage ?? 'accepted';
}

/** Pickup as the vendor sees it: only their own items. The customer's number is shown while the job is open. */
async function view(db: Db, a: any, o: any, t: any) {
  const items = (await db.query(
    `select oi.idx, oi.subtype_id, oi.category, oi.subtype, oi.est_kg, oi.actual_kg, oi.rate_paise, oi.unit, s.category_id
       from order_items oi left join subtypes s on s.id = oi.subtype_id where oi.order_id = $1 and oi.assignment_id = $2 order by oi.idx`, [o.id, a.id])).rows;
  const stage = stageOf(a, o, t);
  const live = !['done', 'cancelled'].includes(stage);
  const weighed = items.some((i) => i.actual_kg !== null);
  const sent = stage === 'done' || stage === 'disputed' || stage === 'verifying';
  const worth = (kg: 'est_kg' | 'actual_kg') => items.reduce((s, i) => s + Math.round((i[kg] ?? 0) * i.rate_paise), 0);
  // Totals are what the vendor hands to the customer: the scrap minus the pickup charge the vendor keeps.
  const value = worth(sent ? 'actual_kg' : 'est_kg'), rule = orderRule(o), rest = await restOfOrder(db, o.id, a.id);
  const charge = sent ? { pickup: (t?.pickup_charge_paise ?? 0) as number, other: (t?.other_charge_paise ?? 0) as number } : chargeFor(rule, value + rest, value);
  const pays = value - charge.pickup - charge.other;
  // What a line the vendor adds or changes at the door will be priced at: the order's zone, not the shop's.
  const rates = live ? (await db.query('select subtype_id, paise from prices where zone_id = $1 and segment = $2', [o.zone_id, o.segment])).rows : [];
  const given = (await db.query(`select stars, params, comment from ratings where id = $1`, [`R-${o.id}-V`])).rows[0];
  return {
    customerRating: given ? { stars: given.stars, params: given.params ?? {}, comment: given.comment } : null,
    ratesPaise: Object.fromEntries(rates.map((r) => [r.subtype_id, r.paise])),
    id: String(a.id), orderId: o.id, stage, customer: o.customer, phone: live ? o.phone : null,
    area: o.area, address: live ? o.address_line ?? null : null, pincode: o.pincode, lat: live ? o.lat : null, lng: live ? o.lng : null,
    slot: o.slot, createdAt: new Date(o.created_at).toISOString(),
    estimatePaise: sent ? worth('est_kg') : pays, totalPaise: sent ? pays : null,
    charges: chargeView(rule, value, charge),
    // Extra money from the customer's coupon. The vendor pays it with the scrap money; it is known once the scrap is weighed.
    bonusPaise: t?.bonus_paise ?? 0, bonusCode: o.coupon_code ?? null,
    // Lets the app work out the charge while the vendor is still typing weights.
    chargeRule: { minOrderPaise: rule.minPaise, pickupPaise: rule.pickupPaise, otherPaise: rule.otherPaise, restPaise: rest },
    items: items.map((i) => ({ idx: i.idx, subtypeId: i.subtype_id, categoryId: i.category_id, category: i.category, subtype: i.subtype, estKg: i.est_kg, actualKg: weighed ? i.actual_kg : null, ratePaise: i.rate_paise, unit: i.unit })),
    dispute: o.status === 'Disputed' || o.resolution ? { reason: o.dispute_reason ?? '', reply: t?.reply ?? null, decision: o.resolution?.note ?? null } : null,
  };
}

/**
 * Moves the order along with its vendors' progress. While items still have no vendor the order stays open
 * so matching and the admin can keep filling it.
 */
async function syncOrder(db: Db, orderId: string) {
  const o = (await db.query('select status from orders where id = $1', [orderId])).rows[0];
  if (!['Assigned', 'Enroute', 'Arrived', 'Verifying'].includes(o.status)) return;
  const rows = (await db.query(
    `select coalesce(t.stage, 'accepted') as stage, t.total_paise, t.pickup_charge_paise as pickup, t.other_charge_paise as other from order_assignments a left join vendor_trips t on t.assignment_id = a.id where a.order_id = $1 and a.status = 'Accepted'`, [orderId])).rows;
  const has = (s: string) => rows.some((r) => r.stage === s);
  const status = rows.length && rows.every((r) => r.stage === 'done') ? 'Completed'
    : has('verifying') ? 'Verifying' : has('arrived') ? 'Arrived' : has('ontheway') || has('done') ? 'Enroute' : 'Assigned';
  const sum = (k: string) => rows.reduce((s, r) => s + (r[k] ?? 0), 0);
  const total = status === 'Completed' ? sum('total_paise') : null;
  await db.query('update orders set status = $2, total_paise = coalesce($3, total_paise), pickup_charge_paise = $4, other_charge_paise = $5 where id = $1', [orderId, status, total, sum('pickup'), sum('other')]);
  const type = ({ Enroute: 'order.enroute', Arrived: 'order.arrived', Verifying: 'order.verifying', Completed: 'order.completed' } as const)[status as 'Enroute'];
  if (status === 'Completed' && o.status !== 'Completed') await settleBonus(db, orderId, 'System');
  if (type && status !== o.status) await emitToCustomerOf(db, orderId, type, status);
}

async function setStage(db: Db, assignmentId: number, stage: string, totalPaise: number | null = null) {
  await db.query(
    `insert into vendor_trips (assignment_id, stage, total_paise) values ($1,$2,$3)
     on conflict (assignment_id) do update set stage = excluded.stage, total_paise = coalesce(excluded.total_paise, vendor_trips.total_paise), updated_at = now()`,
    [assignmentId, stage, totalPaise]);
}

export function tripRoutes(app: FastifyInstance) {
  /** Open offers. Name and address stay hidden until the vendor accepts. */
  app.get('/v1/vendor/offers', async (req) => {
    const v = await requireVendor(pool, req);
    const rows = (await pool.query(
      `select a.id, a.order_id, a.distance_km, extract(epoch from a.expires_at - now()) as left, o.area, o.pincode, o.segment, o.slot,
                o.min_order_paise, o.rule_pickup_paise, o.rule_other_paise, o.other_charge_label
         from order_assignments a join orders o on o.id = a.order_id
        where a.vendor_id = $1 and a.status = 'Offered' and a.expires_at > now() order by a.expires_at`, [v.id])).rows;
    const totalSeconds = await setting(pool, 'offer_timeout_s', 300);
    const offers = [];
    for (const r of rows) {
      const items = (await pool.query('select category, subtype, est_kg, rate_paise, unit from order_items where order_id = $1 and assignment_id = $2 order by idx', [r.order_id, r.id])).rows;
      const value = items.reduce((s, i) => s + Math.round(i.est_kg * i.rate_paise), 0), rule = orderRule(r);
      const charge = chargeFor(rule, value + await restOfOrder(pool, r.order_id, r.id), value);
      offers.push({
        id: String(r.id), area: r.area, pincode: r.pincode, segment: r.segment, slot: r.slot, distanceKm: r.distance_km, secondsLeft: Math.floor(Number(r.left)), totalSeconds,
        estimatePaise: value - charge.pickup - charge.other, charges: chargeView(rule, value, charge),
        items: items.map((i) => ({ category: i.category, subtype: i.subtype, estKg: i.est_kg, unit: i.unit })),
      });
    }
    return { offers };
  });

  const answer = (accept: boolean) => async (req: FastifyRequest) => tx(async (db) => {
    await sweepSubscriptions(db);
    const { v, a, o } = await own(db, req, false); // respondOffer takes the locks
    if (accept) { requireCanReceive(v); await requireFeeCleared(db, v); }
    if (a.status !== 'Offered' || (a.expires_at && new Date(a.expires_at) < new Date())) throw new HttpError(409, 'This offer is no longer open.', 'offer_closed');
    await respondOffer(db as any, a.id, accept, `vendor ${v.id}`);
    if (accept) await setStage(db, a.id, 'accepted');
    return accept ? { pickup: await view(db, { ...a, status: 'Accepted' }, o, { stage: 'accepted' }) } : {};
  });
  app.post('/v1/vendor/offers/:id/accept', answer(true));
  app.post('/v1/vendor/offers/:id/decline', answer(false));

  app.get('/v1/vendor/pickups', async (req) => {
    const v = await requireVendor(pool, req);
    // A cancelled order shows only if this vendor had taken it (it then has a trip row).
    const rows = (await pool.query(
      `select a.id from order_assignments a left join vendor_trips t on t.assignment_id = a.id
        where a.vendor_id = $1 and (a.status = 'Accepted' or (a.status = 'Cancelled' and t.assignment_id is not null))
        order by coalesce(a.decided_at, a.offered_at) desc limit 100`, [v.id])).rows;
    const pickups = [];
    for (const r of rows) {
      const a = (await pool.query('select * from order_assignments where id = $1', [r.id])).rows[0];
      const o = (await pool.query('select * from orders where id = $1', [a.order_id])).rows[0];
      const t = (await pool.query('select * from vendor_trips where assignment_id = $1', [r.id])).rows[0];
      pickups.push(await view(pool, a, o, t));
    }
    return { pickups };
  });

  app.get('/v1/vendor/pickups/:id', async (req) => {
    const { a, o, t } = await own(pool, req, false);
    if (a.status !== 'Accepted' && !(a.status === 'Cancelled' && t)) throw notFound();
    return view(pool, a, o, t);
  });

  /** Runs a step on an accepted pickup and returns the pickup as it now is. */
  const step = (path: string, from: string[], run: (db: Db, req: FastifyRequest, ctx: { v: any; a: any; o: any; t: any }) => Promise<void>) =>
    app.post(`/v1/vendor/pickups/:id/${path}`, async (req) => tx(async (db) => {
      const ctx = await own(db, req);
      if (ctx.a.status !== 'Accepted') throw new HttpError(409, 'This pickup is no longer yours.', 'gone');
      if (!from.includes(stageOf(ctx.a, ctx.o, ctx.t))) throw new HttpError(409, 'This pickup has already moved on. Pull to refresh.', 'wrong_stage');
      await run(db, req, ctx);
      const o = (await db.query('select * from orders where id = $1', [ctx.o.id])).rows[0];
      const a = (await db.query('select * from order_assignments where id = $1', [ctx.a.id])).rows[0];
      const t = (await db.query('select * from vendor_trips where assignment_id = $1', [ctx.a.id])).rows[0];
      return view(db, a, o, t);
    }));

  step('start', ['accepted'], async (db, _req, { v, a, o }) => {
    await setStage(db, a.id, 'ontheway');
    await addEvent(db, o.id, `${v.shop} is on the way`, `vendor ${v.id}`);
    await syncOrder(db, o.id);
  });
  /** "Reached" only counts when the phone is at the customer's address. Where and when is kept for disputes. */
  step('arrive', ['ontheway'], async (db, req, { v, a, o }) => {
    const fix = await nearOrder(db, body(req).location, o);
    await setStage(db, a.id, 'arrived');
    await db.query('update vendor_trips set arrive_lat=$2, arrive_lng=$3, arrive_acc_m=$4, arrive_at=$5, arrive_dist_m=$6 where assignment_id=$1', [a.id, fix.lat, fix.lng, fix.accuracyM, fix.at, fix.distanceM]);
    await addEvent(db, o.id, `${v.shop} reached the pickup`, `vendor ${v.id}`, fix.distanceM === null ? 'No customer pin to check against' : `${fix.distanceM} m from the address`);
    await syncOrder(db, o.id);
  });

  /** Weights and types found at the door. Rates are always ours (the order's zone), never what the app sends. */
  step('verify', ['arrived'], async (db, req, { v, a, o }) => {
    const lines = body(req).lines;
    if (!Array.isArray(lines) || !lines.length || lines.length > 30) throw bad('Add the weight of at least one item.');
    const photos = (await db.query('select count(*)::int as n from vendor_uploads where assignment_id = $1', [a.id])).rows[0].n;
    if (photos < PHOTOS_NEEDED) throw bad(`Add at least ${PHOTOS_NEEDED} photos of the scrap.`);
    const mine = (await db.query('select * from order_items where order_id = $1 and assignment_id = $2', [o.id, a.id])).rows;
    let next = (await db.query('select coalesce(max(idx), -1) + 1 as n from order_items where order_id = $1', [o.id])).rows[0].n as number;
    const seen = new Set<number>();
    let total = 0;
    for (const l of lines) {
      const qty = Math.round(Number(l?.kg) * 100) / 100;
      if (!(qty > 0) || qty > 100000) throw bad('Every weight must be more than 0.');
      const s = (await db.query('select s.id, s.name, s.unit, c.name as cname from subtypes s join categories c on c.id = s.category_id where s.id = $1', [String(l.subtypeId)])).rows[0];
      if (!s) throw bad('That scrap type is not in our list.');
      const item = l.idx === undefined || l.idx === null ? undefined : mine.find((m) => m.idx === Number(l.idx));
      if (l.idx !== undefined && l.idx !== null && (!item || seen.has(item.idx))) throw bad('That item is not on this pickup.');
      let rate = item && item.subtype_id === s.id ? item.rate_paise : 0;
      if (!rate) rate = (await db.query('select paise from prices where subtype_id = $1 and zone_id = $2 and segment = $3', [s.id, o.zone_id, o.segment])).rows[0]?.paise ?? 0;
      if (!rate) throw bad(`There is no price for ${s.name} in this area. Please contact support.`);
      total += Math.round(qty * rate);
      if (item) {
        seen.add(item.idx);
        await db.query('update order_items set category=$3, subtype=$4, subtype_id=$5, actual_kg=$6, rate_paise=$7, unit=$8 where order_id=$1 and idx=$2', [o.id, item.idx, s.cname, s.name, s.id, qty, rate, s.unit]);
      } else {
        await db.query('insert into order_items (order_id, idx, category, subtype, subtype_id, est_kg, actual_kg, rate_paise, assignment_id, unit) values ($1,$2,$3,$4,$5,0,$6,$7,$8,$9)',
          [o.id, next++, s.cname, s.name, s.id, qty, rate, a.id, s.unit]);
      }
    }
    // Listed items the vendor left out were not there.
    for (const m of mine) if (!seen.has(m.idx)) await db.query('update order_items set actual_kg = 0 where order_id = $1 and idx = $2', [o.id, m.idx]);
    const c = chargeFor(orderRule(o), total + await restOfOrder(db, o.id, a.id), total), kept = c.pickup + c.other;
    await setStage(db, a.id, 'verifying', total - kept);
    await db.query('update vendor_trips set pickup_charge_paise = $2, other_charge_paise = $3 where assignment_id = $1', [a.id, c.pickup, c.other]);
    await addEvent(db, o.id, `${v.shop} weighed the scrap`, `vendor ${v.id}`, kept ? `₹${total / 100}, minus charges ₹${kept / 100}, customer gets ₹${(total - kept) / 100}` : `₹${total / 100}`);
    await refreshBonus(db, o.id);
    await syncOrder(db, o.id);
  });

  /**
   * The vendor paid the customer directly (cash or UPI), and the customer gave them their 4-digit PIN. Scrapwale takes no part in that money.
   * Served at pickups/:id/paid and orders/:id/complete (:id may be the pickup id or the order id). Wrong PINs are counted and locked.
   */
  const finish = async (req: FastifyRequest) => {
    const out = await tx(async (db) => {
      const idParam = String((req.params as any).id);
      if (!/^\d+$/.test(idParam)) {
        const v = await requireVendor(db, req);
        const row = (await db.query(`select id from order_assignments where order_id = $1 and vendor_id = $2 and status = 'Accepted'`, [idParam, v.id])).rows[0];
        if (!row) throw notFound();
        (req.params as any).id = String(row.id);
      }
      const ctx = await own(db, req);
      if (ctx.a.status !== 'Accepted') throw new HttpError(409, 'This pickup is no longer yours.', 'gone');
      if (stageOf(ctx.a, ctx.o, ctx.t) !== 'verifying') throw new HttpError(409, 'This pickup has already moved on. Pull to refresh.', 'wrong_stage');
      const pin = text(body(req).pin, 12);
      if (!/^\d{4}$/.test(pin)) throw bad('Enter the 4-digit PIN from the customer.');
      if (ctx.t.pin_locked_until && new Date(ctx.t.pin_locked_until) > new Date()) return { err: lockedError(ctx.t.pin_locked_until) };
      const real = (await db.query('select pin from customers where id = $1', [ctx.o.customer_id])).rows[0]?.pin as string | undefined;
      if (!real || pin !== real) {
        const fails = (ctx.t.pin_fails ?? 0) + 1;
        if (fails >= PIN_TRIES) {
          await db.query(`update vendor_trips set pin_fails = 0, pin_locked_until = now() + interval '${PIN_LOCK_MIN} minutes' where assignment_id = $1`, [ctx.a.id]);
          await addEvent(db, ctx.o.id, 'Wrong completion PIN entered too many times', `vendor ${ctx.v.id}`, `Locked for ${PIN_LOCK_MIN} minutes`);
          return { err: lockedError(new Date(Date.now() + PIN_LOCK_MIN * 60_000)) };
        }
        await db.query('update vendor_trips set pin_fails = $2 where assignment_id = $1', [ctx.a.id, fails]);
        return { err: new HttpError(422, `That PIN is not right. Ask the customer again. ${PIN_TRIES - fails} ${PIN_TRIES - fails === 1 ? 'try' : 'tries'} left.`, 'wrong_pin') };
      }
      await completeStep(db, req, ctx);
      await db.query('update vendor_trips set pin_fails = 0, pin_locked_until = null where assignment_id = $1', [ctx.a.id]);
      const o = (await db.query('select * from orders where id = $1', [ctx.o.id])).rows[0];
      const a = (await db.query('select * from order_assignments where id = $1', [ctx.a.id])).rows[0];
      const t = (await db.query('select * from vendor_trips where assignment_id = $1', [ctx.a.id])).rows[0];
      return { ok: await view(db, a, o, t) };
    });
    // Thrown after the commit, so the wrong-PIN count is kept.
    if ('err' in out) throw out.err;
    return out.ok;
  };
  app.post('/v1/vendor/pickups/:id/paid', finish);
  app.post('/v1/vendor/orders/:id/complete', finish);
  const completeStep = async (db: Db, req: FastifyRequest, { v, a, o }: { v: any; a: any; o: any }) => {
    const fix = await nearOrder(db, body(req).location, o);
    await setStage(db, a.id, 'done');
    await db.query('update vendor_trips set paid_lat=$2, paid_lng=$3, paid_acc_m=$4, paid_at=$5, paid_dist_m=$6 where assignment_id=$1', [a.id, fix.lat, fix.lng, fix.accuracyM, fix.at, fix.distanceM]);
    await db.query('update vendors set completed = completed + 1 where id = $1', [v.id]);
    await addEvent(db, o.id, `${v.shop} paid the customer`, `vendor ${v.id}`, fix.distanceM === null ? undefined : `${fix.distanceM} m from the address`);
    await syncOrder(db, o.id);
  };

  step('dispute-reply', ['disputed'], async (db, req, { v, a, o }) => {
    const reply = text(body(req).reply, 600);
    if (!reply) throw bad('Write your reply.');
    await db.query('update vendor_trips set reply = $2, updated_at = now() where assignment_id = $1', [a.id, reply]);
    await addEvent(db, o.id, 'Vendor replied to the dispute', `vendor ${v.id}`, reply);
  });

  /** What a vendor scores a customer on. Each 1 to 5; the stars shown in the CRM are their rounded average. */
  app.post('/v1/vendor/pickups/:id/rate-customer', async (req) => tx(async (db) => {
    const { v, a, o, t } = await own(db, req);
    if (a.status !== 'Accepted' || o.status !== 'Completed' || stageOf(a, o, t) !== 'done') throw new HttpError(409, 'You can rate the customer once the pickup is complete.', 'cannot_rate');
    const given = body(req).params;
    if (!given || typeof given !== 'object') throw bad('Rate the customer.');
    const params: Record<string, number> = {};
    for (const k of CUSTOMER_RATING_PARAMS) {
      const n = Number((given as any)[k]);
      if (!Number.isInteger(n) || n < 1 || n > 5) throw bad('Give every question 1 to 5 stars.');
      params[k] = n;
    }
    const stars = Math.min(5, Math.max(1, Math.round(Object.values(params).reduce((s, n) => s + n, 0) / CUSTOMER_RATING_PARAMS.length)));
    const done = await db.query(
      `insert into ratings (id, order_id, direction, from_name, about_name, vendor_id, stars, comment, at, params)
       values ($1,$2,'Vendor to customer',$3,$4,$5,$6,$7,now(),$8) on conflict (id) do nothing`,
      [`R-${o.id}-V`, o.id, v.shop, o.customer, v.id, stars, text(body(req).comment, 300), JSON.stringify(params)]);
    if (!done.rowCount) throw new HttpError(409, 'You already rated this customer.', 'already_rated');
    await addEvent(db, o.id, `${v.shop} rated the customer ${stars} star${stars === 1 ? '' : 's'}`, `vendor ${v.id}`);
    return { stars, params };
  }));

  /** The vendor gives the job back. It goes to the next vendor and is never offered to this one again. */
  app.post('/v1/vendor/pickups/:id/release', async (req) => tx(async (db) => {
    const { v, a, o, t } = await own(db, req);
    if (a.status !== 'Accepted' || !['accepted', 'ontheway', 'arrived'].includes(stageOf(a, o, t))) throw new HttpError(409, 'This pickup can no longer be given back.', 'wrong_stage');
    await db.query(`update order_assignments set status = 'Declined', decided_at = now() where id = $1`, [a.id]);
    await db.query('update order_items set assignment_id = null where assignment_id = $1', [a.id]);
    await db.query('delete from vendor_trips where assignment_id = $1', [a.id]);
    await addEvent(db, o.id, `${v.shop} gave this pickup back`, `vendor ${v.id}`, text(body(req).reason, 200) || undefined);
    await emitToCustomerOf(db, o.id, 'order.vendor_released', String(a.id));
    await db.query(`update orders set status = 'Searching' where id = $1 and status in ('Assigned','Enroute','Arrived','Verifying','Searching','NoVendorFound')`, [o.id]);
    await matchOrder(db, o.id);
    return {};
  }));
}
