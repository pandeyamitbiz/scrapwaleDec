import { chargeFor, orderRule } from '../charges.js';
import { refreshBonus, settleBonus } from '../bonus.js';
import { audit, bad, notFound } from '../db.js';
import { h, paged, need, type Handler } from '../rpc.js';
import { radiusM } from '../vendor/proof.js';
import { dataUrl } from '../vendor/files.js';
import { loadOrders, loadVendors, iso } from '../views.js';
import { OPEN_STATES, addEvent, adminAssign, adminUnassign, candidatesFor, matchOrder, radiusKm, refreshOrder } from '../matching.js';
import type { CorrectedLine, DisputeOutcome, EligibleVendor } from '../../../admin-crm/src/data/types.js';

const getOrder = async (db: any, id: string, events = true) => {
  const [o] = await loadOrders(db, [id], events);
  if (!o) throw notFound(id);
  return o;
};

export const orders: Record<string, Handler> = {
  'orders.list': h('orders.view', (ctx, p) => paged(ctx, {
    select: 'o.id', from: 'orders o',
    search: ['o.id', 'o.customer', 'o.vendor', 'o.phone', 'o.area', 'o.pincode'],
    // The number on the order, and the customer's number today if it was changed since.
    phones: ['o.phone', '(select c.phone from customers c where c.id = o.customer_id)'],
    filters: { status: 'o.status', segment: 'o.segment', city: 'o.city', handledBy: 'o.handled_by', pincode: 'o.pincode' },
    sorts: { createdAt: 'o.created_at', estimatePaise: 'o.estimate_paise', status: 'o.status', id: 'o.id', customer: 'o.customer', area: 'o.area' },
    defaultSort: 'o.created_at desc, o.id desc',
    map: (rows) => loadOrders(ctx.db, rows.map((r) => r.id), false),
  }, p)),
  'orders.get': h('orders.view', (ctx, id) => getOrder(ctx.db, id)),
  /** Photos vendors took of the scrap while weighing it. */
  'orders.photos': h('orders.view', async (ctx, id: string) => (await ctx.db.query(
    `select u.id, u.uploaded_at, u.lat, u.lng, u.accuracy_m, u.captured_at, u.distance_m, v.shop from vendor_uploads u join order_assignments a on a.id = u.assignment_id join vendors v on v.id = a.vendor_id
      where a.order_id = $1 and u.kind = 'pickup_photo' order by u.uploaded_at`, [id])).rows.map((r) => ({
    id: r.id, vendor: r.shop, uploadedAt: new Date(r.uploaded_at).toISOString(),
    // Where and when the photo was taken, and how far that was from the customer's address.
    lat: r.lat, lng: r.lng, accuracyM: r.accuracy_m, capturedAt: r.captured_at ? new Date(r.captured_at).toISOString() : null, distanceM: r.distance_m,
  }))),
  /** Where the vendor was when they marked "reached" and "paid", against the customer's pin. `allowedM` is the pickup radius in force. */
  'orders.proof': h('orders.view', async (ctx, id: string) => {
    const t = (await ctx.db.query(
      `select v.shop, t.* from vendor_trips t join order_assignments a on a.id = t.assignment_id join vendors v on v.id = a.vendor_id
        where a.order_id = $1 and a.status = 'Accepted' order by a.decided_at`, [id])).rows;
    const fix = (r: any, p: 'arrive' | 'paid') => r[`${p}_at`] ? {
      lat: r[`${p}_lat`], lng: r[`${p}_lng`], accuracyM: r[`${p}_acc_m`], at: new Date(r[`${p}_at`]).toISOString(), distanceM: r[`${p}_dist_m`],
    } : null;
    return { allowedM: await radiusM(ctx.db), trips: t.map((r) => ({ vendor: r.shop, reached: fix(r, 'arrive'), paid: fix(r, 'paid') })) };
  }),
  'orders.openPhoto': h('orders.view', async (ctx, orderId: string, photoId: string) => {
    // Only this order's pickup photos: the same table holds identity documents, which need vendors.kyc.
    const r = (await ctx.db.query(
      `select u.path, u.mime from vendor_uploads u join order_assignments a on a.id = u.assignment_id
        where u.id = $1 and a.order_id = $2 and u.kind = 'pickup_photo'`, [photoId, orderId])).rows[0];
    if (!r) throw notFound(photoId);
    return { url: await dataUrl(r.path, r.mime), mime: r.mime };
  }),

  /** Vendors who may take part or all of the order, nearest first, whatever their city. Admins see offline vendors and those outside the radius too. */
  'orders.eligibleVendors': h('orders.dispatch', async (ctx, id: string): Promise<EligibleVendor[]> => {
    const o = await getOrder(ctx.db, id, false);
    const pending = o.items.map((_, i) => i).filter((i) => !o.assignments.some((a) => ['Accepted'].includes(a.status) && a.itemIdx.includes(i)));
    const cands = await candidatesFor(ctx.db, id, pending, { onlineOnly: false });
    const radius = await radiusKm(ctx.db);
    const vs = await loadVendors(ctx.db, 'v.id = any($1)', [cands.map((c) => c.vendorId)]);
    return cands.map((c) => ({ ...vs.find((v) => v.id === c.vendorId)!, distanceKm: c.km, coversIdx: c.covers, coversAll: pending.every((i) => c.covers.includes(i)), inRadius: c.km <= radius }));
  }),
  /** Gives every item that still has no vendor to one vendor. */
  'orders.dispatch': h('orders.dispatch', async (ctx, id: string, vendorId: string) => {
    await adminAssign(ctx.db, id, vendorId, [], ctx.actor);
    await audit(ctx.db, ctx.actor, 'Manual dispatch', `${id} to ${vendorId}`);

  }),
  /** Gives some items to one vendor: use it again with another vendor for the rest (split pickup). */
  'orders.assign': h('orders.dispatch', async (ctx, id: string, vendorId: string, itemIdx: number[]) => {
    need(Array.isArray(itemIdx) && itemIdx.length, 'Pick at least one item.');
    await adminAssign(ctx.db, id, vendorId, itemIdx, ctx.actor);
    await audit(ctx.db, ctx.actor, 'Manual dispatch (partial)', `${id} items ${itemIdx.map((i) => i + 1).join(',')} to ${vendorId}`);
  }),
  'orders.unassign': h('orders.dispatch', async (ctx, assignmentId: number, reason: string) => {
    const a = await adminUnassign(ctx.db, assignmentId, reason, ctx.actor);
    await audit(ctx.db, ctx.actor, 'Vendor removed from order', `${a.order_id}: ${a.shop}, ${reason.trim()}`);
  }),
  /** Runs automatic matching again (nearest eligible vendors first, split if no one covers everything). */
  'orders.rematch': h('orders.dispatch', async (ctx, id: string) => {
    const r = await matchOrder(ctx.db, id, ctx.actor);
    await audit(ctx.db, ctx.actor, 'Matching re-run', `${id}: ${r.offered} offer(s), ${r.unassigned.length} item(s) left`);
    return r;
  }),
  'orders.setRates': h('orders.dispatch', async (ctx, id: string, rates: number[], note: string) => {
    const o = await getOrder(ctx.db, id, false);
    need(o.handledBy === 'Admin', 'This order already has zone prices.');
    need(OPEN_STATES.includes(o.status), 'Rates are locked once a vendor has the order.');
    need(o.assignments.every((a) => !['Accepted'].includes(a.status)), 'Rates are locked once a vendor has the order.');
    need(rates.length === o.items.length && rates.every((r) => Number.isInteger(r) && r > 0), 'Every item needs a rate more than 0.');
    need(note?.trim(), 'Write how the rate was agreed, for example "agreed by phone".');
    let est = 0;
    for (let i = 0; i < rates.length; i++) {
      await ctx.db.query('update order_items set rate_paise = $3 where order_id = $1 and idx = $2', [id, i, rates[i]]);
      est += Math.round(o.items[i].estKg * rates[i]);
    }
    await ctx.db.query('update orders set estimate_paise = $2 where id = $1', [id, est]);
    await addEvent(ctx.db, id, 'Rates set by admin (outside zones)', ctx.actor, note);
    await audit(ctx.db, ctx.actor, 'Order rates set by hand', `${id}: ${note}`);
  }),
  'orders.cancel': h('orders.dispatch', async (ctx, id: string, reason: string) => {
    const o = await getOrder(ctx.db, id, false);
    need(!['Completed', 'Cancelled'].includes(o.status), 'This order is already closed.');
    need(reason?.trim(), 'Give a reason.');
    await ctx.db.query(`update order_assignments set status = 'Cancelled', decided_at = now() where order_id = $1 and status in ('Offered','Accepted')`, [id]);
    await ctx.db.query(`update orders set status = 'Cancelled', needs_admin = false where id = $1`, [id]);
    await addEvent(ctx.db, id, 'Cancelled by admin', ctx.actor, reason);
    await audit(ctx.db, ctx.actor, 'Order cancelled', `${id}: ${reason}`);
  }),
  'orders.resolveDispute': h('orders.disputes', async (ctx, id: string, outcome: DisputeOutcome, note: string, lines?: CorrectedLine[]) => {
    const o = await getOrder(ctx.db, id, false);
    need(o.status === 'Disputed', 'This order is not under review.');
    need(note?.trim(), 'Write a short note first.');
    need(['Accept vendor weights', 'Accept customer claim', 'Set corrected weights'].includes(outcome), 'Pick an outcome.');
    const before = o.totalPaise;
    let total = o.totalPaise ?? 0;
    if (outcome === 'Set corrected weights') {
      need(lines && lines.length === o.items.length, 'Give the corrected weight and rate for every item.');
      need(lines!.every((l) => l.actualKg > 0 && Number.isFinite(l.actualKg) && Number.isInteger(l.ratePaise) && l.ratePaise > 0), 'Every item needs a weight and a rate more than 0.');
      total = 0;
      for (let i = 0; i < lines!.length; i++) {
        await ctx.db.query('update order_items set actual_kg = $3, rate_paise = $4 where order_id = $1 and idx = $2', [id, i, lines![i].actualKg, lines![i].ratePaise]);
        total += Math.round(lines![i].actualKg * lines![i].ratePaise);
      }
      // The corrected value may cross the minimum, so the pickup charge is worked out again.
      const row = (await ctx.db.query('select * from orders where id = $1', [id])).rows[0];
      const kept = chargeFor(orderRule(row), total);
      // Each vendor's own pickup shows the corrected amounts too.
      for (const a of o.assignments.filter((x) => x.status === 'Accepted')) {
        const mine = lines!.reduce((s, l, i) => s + (o.items[i].assignmentId === a.id ? Math.round(l.actualKg * l.ratePaise) : 0), 0);
        const c = chargeFor(orderRule(row), total, mine);
        await ctx.db.query('update vendor_trips set total_paise = $2, pickup_charge_paise = $3, other_charge_paise = $4 where assignment_id = $1', [a.id, mine - c.pickup - c.other, c.pickup, c.other]);
      }
      total -= kept.pickup + kept.other;
      await ctx.db.query('update orders set pickup_charge_paise = $2, other_charge_paise = $3 where id = $1', [id, kept.pickup, kept.other]);
    }
    const resolution = { outcome, note, by: ctx.actor, at: new Date().toISOString(), totalBeforePaise: before, totalPaise: total };
    await ctx.db.query(`update orders set status = 'Completed', total_paise = $2, resolution = $3 where id = $1`, [id, total, JSON.stringify(resolution)]);
    await refreshBonus(ctx.db, id);
    await settleBonus(ctx.db, id, ctx.actor);
    await addEvent(ctx.db, id, `Dispute resolved: ${outcome}`, ctx.actor, note);
    await audit(ctx.db, ctx.actor, 'Dispute resolved', `${id}: ${outcome}${outcome === 'Set corrected weights' ? `, total now ${total}` : ''}`);
  }),
};
export { iso, refreshOrder };
