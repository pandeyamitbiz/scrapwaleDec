import { currentRule } from './charges.js';
import type { Db } from './db.js';
import { HttpError, bad } from './db.js';
import { km } from './geo.js';
import { cityRate } from './customer/locale.js';
import type { PoolClient } from 'pg';
import { emitToCustomerOf, emitToVendor } from './notifications/emit.js';

/** Plan states where an order may still be matched or dispatched. */
export const OPEN_STATES = ['Searching', 'NoVendorFound', 'Scheduled'];
/** A vendor in these plan states can receive new orders. Expired cannot (they may finish what they already hold). */
export const CAN_RECEIVE = ['Active', 'Trial', 'Grace', 'Free'];

export const setting = async (db: Db, key: string, fallback: number) => {
  const r = await db.query('select value from settings where key = $1', [key]);
  const n = Number(r.rows[0]?.value);
  return Number.isFinite(n) && r.rows[0] ? n : fallback;
};

export async function addEvent(db: Db, orderId: string, type: string, actor: string, note?: string) {
  await db.query('insert into order_events (order_id, type, actor, note) values ($1,$2,$3,$4)', [orderId, type, actor, note ?? null]);
}

export interface Candidate { vendorId: string; shop: string; km: number; online: boolean; covers: number[]; }

/** How far a vendor's shop may be from the customer to be offered a pickup (CRM Settings > Match radius). */
export const DEFAULT_RADIUS_KM = 5;
export const radiusKm = (db: Db) => setting(db, 'match_radius_km', DEFAULT_RADIUS_KM);

/**
 * The one place that decides who is in range: KYC approved, not suspended, plan can receive, setup fee settled, buys from the
 * segment, and shop no further than `maxKm` (straight line, customer pin to shop pin). Nearest first.
 * City, zone and pincode are not part of it: they decide the price, the radius decides the vendor, also across a city border.
 */
export async function vendorsInRange(db: Db, at: { lat: number; lng: number; segment?: string }, opts: { onlineOnly?: boolean; maxKm?: number; excludeVendors?: string[] } = {}) {
  // A cheap box around the pin first (a little larger than the circle), then the exact distance.
  const dLat = opts.maxKm === undefined ? 180 : opts.maxKm / 110, dLng = opts.maxKm === undefined ? 360 : opts.maxKm / (110 * Math.cos(at.lat * Math.PI / 180));
  const { rows } = await db.query(
    `select v.id, v.shop, v.lat, v.lng, v.online, array(select category_id from vendor_categories where vendor_id = v.id) as cats
       from vendors v
      where v.kyc = 'Approved' and v.suspended_at is null and v.sub = any($1)
        and ($2::text is null or $2 = any(v.segments)) and (not $3::boolean or v.online) and not (v.id = any($4))
        and v.lat between $5 and $6 and v.lng between $7 and $8
        and (not $9::boolean or v.setup_fee_paid_at is not null or v.setup_fee_waived_at is not null)`,
    [CAN_RECEIVE, at.segment ?? null, !!opts.onlineOnly, opts.excludeVendors ?? [], at.lat - dLat, at.lat + dLat, at.lng - dLng, at.lng + dLng,
      (await setting(db, 'vendor_setup_fee', 0)) > 0]);
  return rows.map((v) => ({ id: v.id as string, shop: v.shop as string, online: v.online as boolean, cats: v.cats as string[], km: km(at, v) }))
    .filter((v) => opts.maxKm === undefined || v.km <= opts.maxKm).sort((a, b) => a.km - b.km || a.id.localeCompare(b.id));
}

/** Vendors in range of this order who buy at least one of the wanted items. Automatic matching passes `maxKm`; an admin sees everyone, nearest first. */
export async function candidatesFor(db: Db, orderId: string, wantIdx: number[], opts: { onlineOnly: boolean; excludeVendors?: string[]; maxKm?: number }): Promise<Candidate[]> {
  const o = (await db.query('select * from orders where id = $1', [orderId])).rows[0];
  if (!o) return [];
  const items = (await db.query(
    `select oi.idx, s.category_id from order_items oi left join subtypes s on s.id = oi.subtype_id where oi.order_id = $1`, [orderId])).rows;
  return (await vendorsInRange(db, o, opts)).map((v): Candidate => ({
    vendorId: v.id, shop: v.shop, online: v.online, km: Math.round(v.km * 100) / 100,
    covers: wantIdx.filter((i) => { const it = items.find((x) => x.idx === i); return it?.category_id && v.cats.includes(it.category_id); }),
  })).filter((c) => c.covers.length > 0);
}

/** Keeps order.status, vendor, needs_admin and the item/assignment links in step with the assignments. */
export async function refreshOrder(db: Db, orderId: string) {
  const o = (await db.query('select status, handled_by, zone_id from orders where id = $1', [orderId])).rows[0];
  if (!o) return;
  const items = (await db.query(
    `select oi.idx, a.status as astatus from order_items oi left join order_assignments a on a.id = oi.assignment_id where oi.order_id = $1`, [orderId])).rows;
  const accepted = items.filter((i) => i.astatus === 'Accepted').length;
  const offered = items.filter((i) => i.astatus === 'Offered').length;
  const open = OPEN_STATES.includes(o.status);
  const uncovered = items.length - accepted - offered;
  let status = o.status;
  if (open && accepted === items.length && items.length) status = 'Assigned';
  else if (open && accepted > 0 && status === 'NoVendorFound') status = 'Searching'; // some items have a vendor now
  // A pickup outside every active zone is on the admin list from the start, also while a vendor holds an offer.
  const needsAdmin = status !== 'Assigned' && open && (o.handled_by === 'Admin' || !o.zone_id || (o.status !== 'Scheduled' && uncovered > 0));
  const names = (await db.query(
    `select a.vendor_id, v.shop from order_assignments a join vendors v on v.id = a.vendor_id where a.order_id = $1 and a.status = 'Accepted' order by a.rank, a.id`, [orderId])).rows;
  const first = names[0];
  await db.query('update orders set status = $2, needs_admin = $3, vendor_id = $4, vendor = $5 where id = $1',
    [orderId, status, needsAdmin, first?.vendor_id ?? null, names.length ? [...new Set(names.map((n) => n.shop))].join(' + ') : null]);
}

/**
 * Automatic matching. Safe to call again: pending offers are withdrawn and re-planned. Items already accepted stay.
 * 1. Candidates = eligible and online vendors, nearest first. The shortlist is the nearest N (setting `shortlist_size`).
 * 2. One vendor who covers ALL pending items gets the offer (shortlist first, then the rest).
 * 3. Otherwise split greedily: vendor covering most uncovered items (nearest on ties), up to `max_split_vendors`.
 * 4. Anything left over is flagged for an admin.
 */
export async function matchOrder(db: Db, orderId: string, actor = 'System (matching)') {
  const o = (await db.query('select * from orders where id = $1 for update', [orderId])).rows[0];
  if (!o) throw new HttpError(404, `Not found: ${orderId}`);
  if (!OPEN_STATES.includes(o.status)) throw bad('This order already has a vendor or is closed.');
  // Withdraw old offers; accepted ones stay.
  await db.query(`update order_assignments set status = 'Cancelled', decided_at = now() where order_id = $1 and status = 'Offered'`, [orderId]);
  await db.query(`update order_items set assignment_id = null where order_id = $1 and assignment_id in (select id from order_assignments where order_id = $1 and status <> 'Accepted')`, [orderId]);
  const pending: number[] = (await db.query(
    `select idx from order_items where order_id = $1 and assignment_id is null order by idx`, [orderId])).rows.map((r) => r.idx);
  if (!pending.length) { await refreshOrder(db, orderId); return { offered: 0, unassigned: [] as number[] }; }

  // An order in an active city is always accepted, with or without a zone. Only when no vendor in range can take it does it wait for an admin.
  if (o.handled_by === 'Admin') {
    await db.query('update orders set needs_admin = true where id = $1', [orderId]);
    await addEvent(db, orderId, 'Some items have no zone price. Waiting for an admin to set rates', actor);
    return { offered: 0, unassigned: pending };
  }
  const declined = (await db.query(`select distinct vendor_id from order_assignments where order_id = $1 and status in ('Declined','Expired')`, [orderId])).rows.map((r) => r.vendor_id);
  // Automatic matching only reaches vendors within the radius. An admin can pick anyone, at any distance.
  const radius = await radiusKm(db);
  const cands = await candidatesFor(db, orderId, pending, { onlineOnly: true, excludeVendors: declined, maxKm: radius });
  const shortN = await setting(db, 'shortlist_size', 3);
  const maxSplit = await setting(db, 'max_split_vendors', 3);
  const timeout = await setting(db, 'offer_timeout_s', 300);

  const plan: { c: Candidate; idx: number[] }[] = [];
  const full = cands.filter((c) => pending.every((i) => c.covers.includes(i)));
  if (full.length) {
    const short = new Set(cands.slice(0, shortN).map((c) => c.vendorId));
    const pick = full.find((c) => short.has(c.vendorId)) ?? full[0];
    plan.push({ c: pick, idx: pending });
  } else {
    let left = [...pending];
    const used = new Set<string>();
    while (left.length && plan.length < maxSplit) {
      let best: { c: Candidate; idx: number[] } | undefined;
      for (const c of cands) {
        if (used.has(c.vendorId)) continue;
        const idx = left.filter((i) => c.covers.includes(i));
        if (idx.length && (!best || idx.length > best.idx.length)) best = { c, idx }; // cands is nearest-first, so ties keep the nearer vendor
      }
      if (!best) break;
      used.add(best.c.vendorId); plan.push(best); left = left.filter((i) => !best!.idx.includes(i));
    }
  }
  let rank = 0;
  for (const p of plan) {
    rank++;
    const a = (await db.query(
      `insert into order_assignments (order_id, vendor_id, status, source, rank, distance_km, expires_at)
       values ($1,$2,'Offered','Auto',$3,$4, now() + ($5 || ' seconds')::interval) returning id`, [orderId, p.c.vendorId, rank, p.c.km, String(timeout)])).rows[0];
    await db.query('update order_items set assignment_id = $2 where order_id = $1 and idx = any($3)', [orderId, a.id, p.idx]);
    await emitToVendor(db, p.c.vendorId, 'offer.new', `offer:${a.id}`, {
      vars: { area: o.area || o.city, km: p.c.km }, data: { orderId, assignmentId: String(a.id) }, expiresAt: new Date(Date.now() + timeout * 1000) });
    await addEvent(db, orderId, `Offer sent to ${p.c.shop}`, actor,
      plan.length > 1 ? `Split pickup: items ${p.idx.map((i) => i + 1).join(', ')}, ${p.c.km} km away` : `${p.c.km} km away`);
  }
  const covered = new Set(plan.flatMap((p) => p.idx));
  const unassigned = pending.filter((i) => !covered.has(i));
  if (!plan.length) {
    await db.query(`update orders set status = 'NoVendorFound' where id = $1`, [orderId]);
    await addEvent(db, orderId, `No vendor found within ${radius} km. Waiting for an admin to assign one`, actor);
    await emitToCustomerOf(db, orderId, 'order.no_vendor', 'none');
  } else {
    await db.query(`update orders set status = 'Searching' where id = $1`, [orderId]);
    if (unassigned.length) await addEvent(db, orderId, 'Some items have no vendor. Waiting for an admin', actor, `Items ${unassigned.map((i) => i + 1).join(', ')}`);
  }
  await refreshOrder(db, orderId);
  return { offered: plan.length, unassigned };
}

/** A vendor answers an offer (called by the vendor API; the CRM does not call this). First accept wins; decline or timeout re-plans. */
export async function respondOffer(db: Db, assignmentId: number, accept: boolean, actor: string, timedOut = false) {
  const a = (await db.query('select a.*, v.shop from order_assignments a join vendors v on v.id = a.vendor_id where a.id = $1 for update of a', [assignmentId])).rows[0];
  if (!a) throw new HttpError(404, 'Offer not found.');
  if (a.status !== 'Offered') throw bad('This offer is no longer open.');
  const o = (await db.query('select status from orders where id = $1 for update', [a.order_id])).rows[0];
  if (!OPEN_STATES.includes(o.status)) throw bad('This order is no longer open.');
  if (accept) {
    await db.query(`update order_assignments set status = 'Accepted', decided_at = now() where id = $1`, [assignmentId]);
    await addEvent(db, a.order_id, `${a.shop} accepted`, actor);
    await emitToCustomerOf(db, a.order_id, 'order.accepted', String(assignmentId), { shop: a.shop });
    await refreshOrder(db, a.order_id);
  } else {
    await db.query(`update order_assignments set status = $2, decided_at = now() where id = $1`, [assignmentId, timedOut ? 'Expired' : 'Declined']);
    await db.query('update order_items set assignment_id = null where assignment_id = $1', [assignmentId]);
    await addEvent(db, a.order_id, timedOut ? `${a.shop} did not answer in time` : `${a.shop} declined`, actor);
    if (timedOut) await emitToVendor(db, a.vendor_id, 'offer.expired', `offer-expired:${assignmentId}`, { data: { orderId: a.order_id, assignmentId: String(assignmentId) } });
    await matchOrder(db, a.order_id);
  }
}

/** Worker tick: expire offers whose time ran out. Returns how many were expired. */
export async function expireOffers(db: Db): Promise<number> {
  const due = (await db.query(`select id from order_assignments where status = 'Offered' and expires_at < now() order by id`)).rows;
  // One savepoint each: an offer that cannot be expired must not undo the others in this run.
  for (const d of due) {
    await db.query('savepoint expire_one');
    try { await respondOffer(db, d.id, false, 'System (matching)', true); await db.query('release savepoint expire_one'); }
    catch (e) {
      await db.query('rollback to savepoint expire_one');
      // The order was closed while the offer was out: just end the offer, so it is not tried again on every tick.
      await db.query(`update order_assignments a set status = 'Expired', decided_at = now() from orders o where a.id = $1 and a.status = 'Offered' and o.id = a.order_id and not (o.status = any($2))`, [d.id, OPEN_STATES]);
      console.error('expireOffers', d.id, e instanceof Error ? e.message : e);
    }
  }
  return due.length;
}

/** Admin gives these items to this vendor right away (accepted). Replaces any offer on those items. */
export async function adminAssign(db: Db, orderId: string, vendorId: string, itemIdx: number[], actor: string) {
  const o = (await db.query('select status from orders where id = $1 for update', [orderId])).rows[0];
  if (!o) throw new HttpError(404, `Not found: ${orderId}`);
  if (!OPEN_STATES.includes(o.status)) throw bad('This order already has all its vendors, or is closed.');
  const rows = (await db.query('select idx, assignment_id, a.status from order_items oi left join order_assignments a on a.id = oi.assignment_id where oi.order_id = $1 order by idx', [orderId])).rows;
  const idxs = itemIdx.length ? itemIdx : rows.filter((r) => r.status !== 'Accepted').map((r) => r.idx);
  if (!idxs.length) throw bad('Nothing left to assign on this order.');
  if (idxs.some((i) => !rows.find((r) => r.idx === i))) throw bad('Pick items that are on this order.');
  if (idxs.some((i) => rows.find((r) => r.idx === i)?.status === 'Accepted')) throw bad('One of these items already has a vendor.');
  const cand = (await candidatesFor(db, orderId, idxs, { onlineOnly: false })).find((c) => c.vendorId === vendorId);
  if (!cand) throw bad('This vendor can no longer take this order (approval, plan, segment or categories). Pick another vendor.');
  if (idxs.some((i) => !cand.covers.includes(i))) throw bad(`${cand.shop} does not buy every item you picked. Pick only the items they cover.`);
  // Withdraw offers that touch these items.
  const touched = [...new Set(rows.filter((r) => idxs.includes(r.idx) && r.assignment_id && r.status === 'Offered').map((r) => r.assignment_id))];
  if (touched.length) {
    await db.query(`update order_assignments set status = 'Cancelled', decided_at = now() where id = any($1)`, [touched]);
    await db.query('update order_items set assignment_id = null where assignment_id = any($1)', [touched]);
  }
  const rank = (await db.query('select coalesce(max(rank),0)+1 as r from order_assignments where order_id = $1', [orderId])).rows[0].r;
  const a = (await db.query(
    `insert into order_assignments (order_id, vendor_id, status, source, rank, distance_km, decided_at) values ($1,$2,'Accepted','Admin',$3,$4, now()) returning id`,
    [orderId, vendorId, rank, cand.km])).rows[0];
  await db.query('update order_items set assignment_id = $2 where order_id = $1 and idx = any($3)', [orderId, a.id, idxs]);
  await addEvent(db, orderId, `Manual dispatch to ${cand.shop}`, actor, `Items ${idxs.map((i) => i + 1).join(', ')}`);
  const area = (await db.query('select area, city from orders where id = $1', [orderId])).rows[0];
  await emitToVendor(db, vendorId, 'order.assigned', `assigned:${a.id}`, { vars: { order: orderId, area: area?.area || area?.city }, data: { orderId, assignmentId: String(a.id) } });
  await emitToCustomerOf(db, orderId, 'order.accepted', String(a.id), { shop: cand.shop });
  await refreshOrder(db, orderId);
  return cand.shop;
}

/** Admin takes an assignment back (vendor cannot make it). Its items return to the pool. */
export async function adminUnassign(db: Db, assignmentId: number, reason: string, actor: string) {
  const a = (await db.query('select a.*, v.shop, o.status as ostatus from order_assignments a join vendors v on v.id = a.vendor_id join orders o on o.id = a.order_id where a.id = $1 for update of a', [assignmentId])).rows[0];
  if (!a) throw new HttpError(404, 'Assignment not found.');
  if (!['Offered', 'Accepted'].includes(a.status)) throw bad('This assignment is already closed.');
  if (!['Searching', 'NoVendorFound', 'Scheduled', 'Assigned'].includes(a.ostatus)) throw bad('Pickup has started, so the vendor can no longer be removed here.');
  if (!reason.trim()) throw bad('Give a reason. It is kept in the order history.');
  await db.query(`update order_assignments set status = 'Cancelled', decided_at = now() where id = $1`, [assignmentId]);
  await db.query('update order_items set assignment_id = null where assignment_id = $1', [assignmentId]);
  if (a.ostatus === 'Assigned') await db.query(`update orders set status = 'Searching' where id = $1`, [a.order_id]);
  await addEvent(db, a.order_id, `${a.shop} removed from this order`, actor, reason.trim());
  await refreshOrder(db, a.order_id);
  return a;
}

/** A map pin this far from the middle of its pincode is worth a second look. */
const PIN_FAR_KM = 15;
export interface NewOrderItem { subtypeId: string; estKg: number }
/**
 * Creates an order the way the customer API will: pincode -> zone -> price snapshot -> events -> matching.
 * No zone price for an item means that item cannot be priced and an admin must set the rate.
 */
export async function createOrder(db: PoolClient, input: {
  customerId: string; items: NewOrderItem[]; pincode?: string; city?: string; lat: number; lng: number; area?: string; slot?: string; actor?: string; matchNow?: boolean;
}) {
  const cust = (await db.query('select * from customers where id = $1', [input.customerId])).rows[0];
  if (!cust) throw bad('Unknown customer.');
  if (!input.items.length) throw bad('Add at least one item.');
  const id = `SW-${(await db.query("select nextval('order_seq') as n")).rows[0].n}`;
  const pin = input.pincode ? (await db.query(
    'select p.*, z.name as zname, z.city as zcity, z.active as zactive from pincodes p join zones z on z.id = p.zone_id where p.pincode = $1', [input.pincode])).rows[0] : undefined;
  const served = pin && pin.active && pin.zactive;
  const why = !input.pincode ? 'No pincode on the order.' : !pin ? `Pincode ${input.pincode} is not in any zone.` : !served ? `Pincode ${input.pincode} is switched off.`
    : `Pincode ${pin.pincode} (${pin.area}) is in zone ${pin.zname}.`;
  const lines: { s: any; kg: number; rate: number; est: number }[] = [];
  for (const it of input.items) {
    const s = (await db.query('select s.*, c.name as cname from subtypes s join categories c on c.id = s.category_id where s.id = $1', [it.subtypeId])).rows[0];
    if (!s) throw bad(`Unknown item ${it.subtypeId}.`);
    const rate = served ? (await db.query('select paise from prices where subtype_id = $1 and zone_id = $2 and segment = $3', [it.subtypeId, pin.zone_id, cust.segment])).rows[0]?.paise ?? 0 : 0;
    // No zone for this pincode: show the lowest price in the city as an estimate. The order still goes to an admin, who sets the real rate.
    lines.push({ s, kg: it.estKg, rate, est: rate || await cityRate(db, input.city ?? pin?.city ?? cust.city ?? null, it.subtypeId, cust.segment) });
  }
  // Outside every zone the city estimate is the rate, so the order can still go to vendors automatically.
  const priced = lines.every((l) => (served ? l.rate : l.est) > 0);
  const est = lines.reduce((a, l) => a + Math.round(l.kg * l.est), 0);
  const rule = await currentRule(db);
  await db.query(
    `insert into orders (id, customer_id, customer, phone, segment, city, area, status, slot, estimate_paise, lat, lng, pincode, zone_id, zone_name, zone_why, handled_by, needs_admin,
       min_order_paise, rule_pickup_paise, rule_other_paise, other_charge_label)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22)`,
    [id, cust.id, cust.name, cust.phone, cust.segment, pin?.city ?? input.city ?? cust.city, input.area ?? pin?.area ?? 'Outside all zones',
      input.slot && input.slot !== 'ASAP' ? 'Scheduled' : 'Searching', input.slot ?? 'ASAP', est, input.lat, input.lng, served ? pin.pincode : (input.pincode ?? null),
      served ? pin.zone_id : null, served ? pin.zname : null, why, priced ? 'Auto' : 'Admin', !priced || !served,
      rule.minPaise, rule.pickupPaise, rule.otherPaise, rule.otherLabel]);
  let idx = 0;
  for (const l of lines) await db.query(
    'insert into order_items (order_id, idx, category, subtype, subtype_id, est_kg, rate_paise, unit) values ($1,$2,$3,$4,$5,$6,$7,$8)', [id, idx++, l.s.cname, l.s.name, l.s.id, l.kg, served ? l.rate : l.est, l.s.unit ?? 'kg']);
  await db.query("update orders set wait_ends_at = now() + ($2 || ' seconds')::interval where id = $1", [id, String(await setting(db, 'customer_wait_s', 600))]);
  // The pin decides the vendors and the pincode decides the price. When they do not fit together, tell the admin.
  const off = pin ? km(input, pin) : 0;
  await addEvent(db, id, 'Created', 'Customer', off > PIN_FAR_KM ? `Check the address: the map pin is ${Math.round(off)} km from the centre of pincode ${pin.pincode}` : undefined);
  await db.query('update customers set orders = orders + 1 where id = $1', [cust.id]);
  if (input.matchNow !== false && !input.slot) await matchOrder(db, id);
  else if (input.slot) await db.query('update orders set hub_note = $2 where id = $1', [id, 'Will be matched 30 minutes before the slot.']);
  return id;
}

/**
 * Worker tick: a pickup is saved first and matched right after. If that second step was cut off (restart, database hiccup),
 * the order has no offer and no verdict yet, so it is matched here.
 */
export async function unmatchedOrders(db: Db): Promise<string[]> {
  return (await db.query(
    `select id from orders o where status = 'Searching' and handled_by = 'Auto' and slot_at is null and created_at < now() - interval '10 seconds'
        and not exists (select 1 from order_assignments a where a.order_id = o.id) order by created_at limit 50`)).rows.map((r) => r.id);
}

/**
 * Worker tick: an ASAP pickup that no vendor has accepted within the wait window (setting `customer_wait_s`, 10 minutes)
 * is handed to the admins. Offers already out stay open, so a late accept still works.
 */
export async function escalateStale(db: Db): Promise<number> {
  const due = (await db.query(
    `select id from orders where status in ('Searching','NoVendorFound') and slot_at is null and escalated_at is null
        and wait_ends_at is not null and wait_ends_at < now() order by wait_ends_at limit 50`)).rows;
  for (const d of due) {
    await db.query('update orders set escalated_at = now(), needs_admin = true where id = $1', [d.id]);
    await addEvent(db, d.id, 'No vendor accepted in time. Waiting for an admin to assign one', 'System (matching)');
  }
  return due.length;
}
