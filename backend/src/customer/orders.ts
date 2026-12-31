import type { FastifyInstance, FastifyRequest } from 'fastify';
import { chargeFor, chargeView, orderRule } from '../charges.js';
import { couponForBooking, ruleText } from '../bonus.js';
import { HttpError, bad, pool, tx, type Db } from '../db.js';
import { OPEN_STATES, addEvent, createOrder, matchOrder, radiusKm, unmatchedOrders, vendorsInRange } from '../matching.js';
import { emitToVendor } from '../notifications/emit.js';
import { dataUrl } from '../vendor/files.js';
import { resolvePlace } from './locale.js';
import { body, appStatus, canCancel, requireProfile, segmentOf, text } from './common.js';

const notFound = () => new HttpError(404, 'Pickup not found.', 'not_found');
const MAX_OPEN_ORDERS = 10;
/** The preset cancel reasons the customer app offers (code -> text the admin sees). */
export const CANCEL_REASONS: Record<string, string> = {
  changed_mind: 'Changed my mind',
  booked_by_mistake: 'Booked by mistake',
  wrong_time: 'Need a different date or time',
  found_other: 'Found another buyer',
  vendor_late: 'Vendor is taking too long',
  rate_low: 'Rate is too low',
  other: 'Other',
};

/** The scrap photos the vendors took on this order. Only this table kind: it also holds identity documents. */
const photoSql = `select u.id from vendor_uploads u join order_assignments a on a.id = u.assignment_id
  where a.order_id = $1 and u.kind = 'pickup_photo' order by u.uploaded_at, u.id`;

/** The order as the customer sees it. Money is in paise. */
export async function orderView(db: Db, o: any, cancelUntil: string) {
  const items = (await db.query('select * from order_items where order_id = $1 order by idx', [o.id])).rows;
  const done = o.status === 'Completed';
  const weighed = ['Verifying', 'Disputed', 'Completed'].includes(o.status);
  const stars = (await db.query(`select stars from ratings where order_id = $1 and direction = 'Customer to vendor'`, [o.id])).rows[0]?.stars ?? null;
  const unassigned = OPEN_STATES.includes(o.status) ? (await db.query('select count(*)::int as n from order_items where order_id = $1 and assignment_id is null', [o.id])).rows[0].n : 0;
  const accepted = (await db.query(
    `select v.shop, v.phone from order_assignments a join vendors v on v.id = a.vendor_id where a.order_id = $1 and a.status = 'Accepted' order by a.rank, a.id`, [o.id])).rows;
  const vendors = [...new Set(accepted.map((r) => r.shop as string))];
  // The vendor's number is shared only while the pickup is under way.
  const vendorPhone = ['Assigned', 'Enroute', 'Arrived', 'Verifying'].includes(o.status) ? accepted[0]?.phone ?? null : null;
  // The 10 minute wait for a vendor. Only a pickup for right now has one, and only while no admin has taken it over.
  const searching = ['Searching', 'NoVendorFound'].includes(o.status) && !o.slot_at;
  // A pickup outside every zone is on the admin list from the start; while a vendor holds an offer for all of it, the customer still sees the wait.
  const offered = !o.zone_id && o.handled_by !== 'Admin' && unassigned === 0;
  const adminReview = searching && ((!!o.needs_admin && !offered) || !!o.escalated_at);
  const left = searching && !adminReview && o.wait_ends_at ? Math.max(0, Math.ceil((new Date(o.wait_ends_at).getTime() - Date.now()) / 1000)) : null;
  const total = o.wait_ends_at ? Math.round((new Date(o.wait_ends_at).getTime() - new Date(o.created_at).getTime()) / 1000) : null;
  const photos = (await db.query(photoSql, [o.id])).rows.map((r) => r.id as string);
  // Weighed: what the vendors really kept. Before that: what the estimate would mean.
  const rule = orderRule(o), charge = weighed ? { pickup: o.pickup_charge_paise as number, other: o.other_charge_paise as number } : chargeFor(rule, o.estimate_paise);
  const value = weighed ? items.reduce((s, i) => s + Math.round((i.actual_kg ?? 0) * i.rate_paise), 0) : o.estimate_paise as number;
  const est = chargeFor(rule, o.estimate_paise);
  const couponRule = o.coupon_id ? await ruleText(db, (await db.query('select * from customer_coupons where id = $1', [o.coupon_id])).rows[0]) : null;
  return {
    id: o.id, segment: o.segment, status: appStatus(o.status), raw: o.status, photos,
    waitLeftS: left, waitTotalS: total, adminReview: adminReview || (searching && left === 0),
    slot: o.slot === 'ASAP' ? null : o.slot, slotAt: o.slot_at ? new Date(o.slot_at).toISOString() : null,
    createdAt: new Date(o.created_at).toISOString(),
    address: { id: o.address_id ?? '', label: o.address_label ?? '', line: o.address_line ?? '', area: o.area, pincode: o.pincode ?? '' },
    vendors, vendorPhone, canReschedule: o.status === 'Scheduled', unassigned, needsRates: o.handled_by === 'Admin' && OPEN_STATES.includes(o.status),
    lines: items.map((i) => ({ subtypeId: i.subtype_id, name: i.subtype, category: i.category, kg: i.est_kg, ratePaise: i.rate_paise, unit: i.unit ?? 'kg', actualKg: weighed ? i.actual_kg : null })),
    charges: chargeView(rule, value, charge),
    coupon: o.coupon_code ? { code: o.coupon_code, rule: couponRule, bonusPaise: weighed ? o.bonus_paise : null, earned: done ? o.bonus_paise > 0 : null } : null,
    estimatePaise: o.estimate_paise - est.pickup - est.other, totalPaise: done ? o.total_paise : null, receivesPaise: done ? o.total_paise + o.bonus_paise : null,
    canCancel: canCancel(o.status, cancelUntil),
    cancelReason: o.cancel_reason ?? null, cancelNote: o.cancel_note ?? null, rating: stars,
  };
}

async function cancelUntil(db: Db) {
  return (await db.query(`select value from settings where key = 'customer_cancel_until'`)).rows[0]?.value ?? 'Assigned';
}

/** The caller's own order, locked. Anyone else's id reads as not found. */
async function own(db: Db, req: FastifyRequest, lock = true) {
  const id = String((req.params as any).id ?? '');
  const o = (await db.query(
    `select o.* from orders o join customers c on c.id = o.customer_id where o.id = $1 and c.user_id = $2${lock ? ' for update of o' : ''}`, [id, req.appUser!.userId])).rows[0];
  if (!o) throw notFound();
  return o;
}

/** The active city an address belongs to today, or null when we do not take pickups there. */
async function bookingCity(db: Db, a: { pincode: string; city: string | null; lat: number; lng: number }): Promise<string | null> {
  const place = await resolvePlace(db, a.pincode, a);
  if (place) return place.city;
  return (await db.query('select name from cities where active and lower(name) = lower($1)', [a.city ?? ''])).rows[0]?.name ?? null;
}

/** The slot the customer picked: a time in the next week, and the label to show back. */
function readSlot(b: Record<string, any>) {
  if (b.slotAt === undefined || b.slotAt === null) return null;
  const at = new Date(String(b.slotAt));
  const label = text(b.slotLabel, 60);
  if (Number.isNaN(at.getTime()) || !label) throw bad('Pick a pickup time.');
  const mins = (at.getTime() - Date.now()) / 60_000;
  if (mins < 30) throw bad('Pick a time at least 30 minutes from now.');
  if (mins > 8 * 24 * 60) throw bad('Pick a time within the next 7 days.');
  return { at, label };
}

export function orderRoutes(app: FastifyInstance) {
  app.get('/v1/customer/orders', async (req) => {
    const until = await cancelUntil(pool);
    const rows = (await pool.query(
      `select o.* from orders o join customers c on c.id = o.customer_id where c.user_id = $1 order by o.created_at desc, o.id desc limit 100`, [req.appUser!.userId])).rows;
    return { orders: await Promise.all(rows.map((o) => orderView(pool, o, until))) };
  });

  /** One scrap photo of the caller's own pickup, as a data URL so the app can show it with its normal signed-in request. */
  app.get('/v1/customer/orders/:id/photos/:photoId', async (req) => {
    const o = await own(pool, req, false);
    const r = (await pool.query(
      `select u.path, u.mime from vendor_uploads u join order_assignments a on a.id = u.assignment_id
        where u.id = $1 and a.order_id = $2 and u.kind = 'pickup_photo'`, [String((req.params as any).photoId), o.id])).rows[0];
    if (!r) throw notFound();
    return { url: await dataUrl(r.path, r.mime), mime: r.mime as string };
  });

  app.get('/v1/customer/orders/:id', async (req) => orderView(pool, await own(pool, req, false), await cancelUntil(pool)));

  /**
   * Vendors in range of a saved address. The app calls this in the background when an address is picked, so the customer knows
   * before booking. Only a count and the nearest distance: never names. Booking looks again, because vendors go on and off line.
   */
  app.get('/v1/customer/addresses/:id/nearby', async (req) => {
    const a = (await pool.query(
      `select a.lat, a.lng, a.pincode, a.city, c.segment from customer_addresses a join customers c on c.id = a.customer_id where a.id = $1 and c.user_id = $2 and a.deleted_at is null`,
      [String((req.params as any).id), req.appUser!.userId])).rows[0];
    if (!a) throw new HttpError(404, 'Address not found.', 'not_found');
    const radius = await radiusKm(pool), city = await bookingCity(pool, a);
    const near = city ? await vendorsInRange(pool, a, { onlineOnly: true, maxKm: radius }) : [];
    return { served: !!city, radiusKm: radius, vendors: near.length, nearestKm: near.length ? Math.round(near[0].km * 10) / 10 : null };
  });

  app.post('/v1/customer/orders', async (req) => {
   // The pickup is saved on its own first. Finding a vendor comes after, so a problem there can never lose the booking.
   const { id, fresh } = await tx(async (db) => {
    const b = body(req);
    const segment = segmentOf(b.segment);
    const profile = await requireProfile(db, req, segment, true);
    if (segment === 'Industry' && profile.kyc !== 'Approved') throw new HttpError(403, 'Your business is not approved yet.', 'kyc_required');
    const ref = text(b.requestId, 64) || null;
    if (ref) {
      const dup = (await db.query('select * from orders where customer_id = $1 and client_ref = $2', [profile.id, ref])).rows[0];
      if (dup) return { id: dup.id as string, fresh: false }; // the app retried a request that had already gone through
    }
    const addr = (await db.query('select * from customer_addresses where id = $1 and customer_id = $2 and deleted_at is null', [text(b.addressId, 40), profile.id])).rows[0];
    if (!addr) throw bad('Pick a pickup address.');
    const raw = Array.isArray(b.items) ? b.items : [];
    if (!raw.length || raw.length > 30) throw bad('Add at least one scrap item.');
    const seen = new Set<string>();
    const items = raw.map((i: any) => {
      const subtypeId = text(i?.subtypeId, 60), kg = Math.round(Number(i?.kg) * 100) / 100;
      if (!subtypeId || seen.has(subtypeId)) throw bad('Each scrap type can be added once.');
      seen.add(subtypeId);
      if (!(kg > 0) || kg > 100000) throw bad('Every quantity must be more than 0.');
      return { subtypeId, estKg: kg };
    });
    const known = (await db.query('select count(*)::int as n from subtypes s join categories c on c.id = s.category_id where s.id = any($1) and s.active and c.active', [items.map((i) => i.subtypeId)])).rows[0].n;
    if (known !== items.length) throw bad('One of these scrap types is no longer available.');
    const open = (await db.query(`select count(*)::int as n from orders where customer_id = $1 and status not in ('Completed','Cancelled')`, [profile.id])).rows[0].n;
    if (open >= MAX_OPEN_ORDERS) throw new HttpError(409, 'You already have several pickups in progress. Please wait for them to finish.', 'too_many_open');
    const slot = readSlot(b);
    // The city as it is now, not as it was when the address was saved.
    const city = await bookingCity(db, addr);
    if (!city) throw new HttpError(422, 'We are not taking pickups at this address right now.', 'not_served');

    // A coupon is checked now, so the customer knows before booking. It is used up only when the pickup is completed.
    const couponCode = text(b.couponCode, 30);
    const coupon = couponCode ? await couponForBooking(db, couponCode, profile.id) : null;
    const id = await createOrder(db as any, {
      customerId: profile.id, items, pincode: addr.pincode, city, area: addr.area ?? undefined, lat: addr.lat, lng: addr.lng, slot: slot?.label, actor: 'Customer', matchNow: false,
    });
    await db.query(
      `update orders set slot_at = $2, address_id = $3, address_label = $4, address_line = $5, client_ref = $6 where id = $1`,
      [id, slot?.at ?? null, addr.id, addr.label, addr.line, ref]);
    if (coupon) {
      await db.query('update orders set coupon_id = $2, coupon_code = $3 where id = $1', [id, coupon.id, coupon.code]);
      await db.query(`insert into customer_transactions (customer_id, kind, order_id, coupon_code, actor, note) values ($1,'coupon_applied',$2,$3,'Customer',$4)`, [profile.id, id, coupon.code, await ruleText(db, coupon)]);
    }
    return { id, fresh: !slot };
   });
   if (fresh) await tx((db) => matchOrder(db, id)).catch((e) => req.log.error({ err: e, order: id }, 'matching failed, will be retried'));
   return orderView(pool, (await pool.query('select * from orders where id = $1', [id])).rows[0], await cancelUntil(pool));
  });

  /** Is this coupon good for me right now, and what is it worth? The app calls it when the customer types a code. Nothing is used up. */
  app.post('/v1/customer/coupons/check', async (req) => tx(async (db) => {
    const b = body(req);
    const profile = await requireProfile(db, req, segmentOf(b.segment));
    const c = await couponForBooking(db, text(b.code, 30), profile.id);
    return { code: c.code, bonusPaise: c.bonus_paise, minValuePaise: c.min_value_paise, rule: await ruleText(db, c) };
  }));

  app.post('/v1/customer/orders/:id/cancel', async (req) => tx(async (db) => {
    const o = await own(db, req);
    const until = await cancelUntil(db);
    if (o.status === 'Cancelled') return orderView(db, o, until);
    if (!canCancel(o.status, until)) throw new HttpError(409, 'This pickup can no longer be cancelled. Please contact support.', 'cannot_cancel');
    const held = (await db.query(`select id, vendor_id from order_assignments where order_id = $1 and status in ('Offered','Accepted')`, [o.id])).rows;
    await db.query(`update order_assignments set status = 'Cancelled', decided_at = now() where order_id = $1 and status in ('Offered','Accepted')`, [o.id]);
    for (const a of held) await emitToVendor(db, a.vendor_id, 'order.cancelled_vendor', `cancelled:${a.id}`, { vars: { order: o.id }, data: { orderId: o.id, assignmentId: String(a.id) } });
    const b = body(req);
    const rawReason = text(b.reason, 200);
    const reason = CANCEL_REASONS[rawReason] ?? (rawReason || null); // a preset code from the app, or older free text
    const note = text(b.note, 300) || null;
    await db.query(`update orders set status = 'Cancelled', needs_admin = false, cancel_reason = $2, cancel_note = $3 where id = $1`, [o.id, reason, note]);
    await addEvent(db, o.id, 'Cancelled by customer', 'Customer', [reason, note].filter(Boolean).join(': ') || undefined);
    return orderView(db, (await db.query('select * from orders where id = $1', [o.id])).rows[0], until);
  }));

  app.post('/v1/customer/orders/:id/reschedule', async (req) => tx(async (db) => {
    const o = await own(db, req);
    if (o.status !== 'Scheduled') throw new HttpError(409, 'Only a scheduled pickup can be moved.', 'cannot_reschedule');
    const slot = readSlot(body(req));
    if (!slot) throw bad('Pick a pickup time.');
    await db.query('update orders set slot = $2, slot_at = $3 where id = $1', [o.id, slot.label, slot.at]);
    await addEvent(db, o.id, 'Rescheduled by customer', 'Customer', slot.label);
    return orderView(db, (await db.query('select * from orders where id = $1', [o.id])).rows[0], await cancelUntil(db));
  }));

  app.post('/v1/customer/orders/:id/rate', async (req) => tx(async (db) => {
    const o = await own(db, req);
    const stars = Number(body(req).stars);
    if (!Number.isInteger(stars) || stars < 1 || stars > 5) throw bad('Pick 1 to 5 stars.');
    if (o.status !== 'Completed' || !o.vendor_id) throw new HttpError(409, 'You can rate a pickup once it is complete.', 'cannot_rate');
    const done = await db.query(
      `insert into ratings (id, order_id, direction, from_name, about_name, vendor_id, stars, comment, at)
       select $1,$2,'Customer to vendor',$3,v.shop,v.id,$4,$5,now() from vendors v where v.id = $6
       on conflict (id) do nothing`, [`R-${o.id}-C`, o.id, o.customer, stars, text(body(req).comment, 300), o.vendor_id]);
    if (!done.rowCount) throw new HttpError(409, 'You already rated this pickup.', 'already_rated');
    await db.query(
      `update vendors set rating = (select round(avg(stars)::numeric, 1) from ratings where vendor_id = $1 and direction = 'Customer to vendor' and status = 'Visible') where id = $1`, [o.vendor_id]);
    await addEvent(db, o.id, `Customer rated ${stars} star${stars === 1 ? '' : 's'}`, 'Customer');
    return orderView(db, o, await cancelUntil(db));
  }));

  /** What vendors rated this customer after pickups. Only stars and the profile: no vendor name, comment or date, so ratings stay anonymous. */
  app.get('/v1/customer/ratings', async (req) => {
    const rows = (await pool.query(
      `select r.stars, c.segment
         from ratings r join orders o on o.id = r.order_id join customers c on c.id = o.customer_id
        where c.user_id = $1 and r.direction = 'Vendor to customer' and r.status = 'Visible' order by r.at desc limit 200`, [req.appUser!.userId])).rows;
    return { ratings: rows.map((r) => ({ stars: r.stars as number, segment: r.segment as string })) };
  });
}

/** Worker tick: finishes matching for pickups that were saved but never matched. */
export async function matchUnmatched(): Promise<number> {
  const ids = await unmatchedOrders(pool);
  for (const id of ids) await tx((db) => matchOrder(db, id)).catch((e) => console.error('matchUnmatched', id, e));
  return ids.length;
}

/** Worker tick: a scheduled pickup goes to matching 30 minutes before its time. */
export async function releaseScheduled(): Promise<number> {
  const due = (await pool.query(
    `select id from orders where status = 'Scheduled' and handled_by = 'Auto' and slot_at is not null and slot_at <= now() + interval '30 minutes' order by slot_at limit 50`)).rows;
  for (const d of due) await tx((db) => matchOrder(db, d.id, 'System (schedule)')).catch((e) => console.error('releaseScheduled', d.id, e));
  return due.length;
}
