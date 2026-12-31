import { chargeFor, chargeView, orderRule } from './charges.js';
import type { Db } from './db.js';
import { setupFeeRupees } from './vendor/setupFee.js';
import type { Order, OrderAssignment, OrderItem, OrderEvent, Vendor, KycDoc, Rating, Pincode } from '../../admin-crm/src/data/types.js';

const iso = (d: Date | string | null | undefined) => (d ? new Date(d).toISOString() : undefined);

export async function loadVendors(db: Db, where = 'true', params: unknown[] = [], order = 'v.id'): Promise<Vendor[]> {
  const { rows } = await db.query(`select v.* from vendors v where ${where} order by ${order}`, params);
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const fee = await setupFeeRupees(db);
  const [docs, cats, pins] = await Promise.all([
    db.query('select * from vendor_kyc_docs where vendor_id = any($1) order by uploaded_at, id', [ids]),
    db.query('select vc.vendor_id, c.name from vendor_categories vc join categories c on c.id = vc.category_id where vc.vendor_id = any($1) order by c.sort', [ids]),
    db.query('select vendor_id, pincode from vendor_service_pincodes where vendor_id = any($1) order by pincode', [ids]),
  ]);
  return rows.map((r): Vendor => ({
    id: r.id, shop: r.shop, owner: r.owner, phone: r.phone, city: r.city, gstin: r.gstin ?? undefined,
    vendorType: r.vendor_type ?? undefined, biz: r.biz_name ?? undefined, upiId: r.upi_id ?? undefined, address: r.address ?? undefined, pincode: r.pincode ?? undefined,
    kyc: r.kyc, kycReason: r.kyc_reason ?? undefined,
    suspended: r.suspended_at ? { reason: r.suspended_reason, by: r.suspended_by, at: iso(r.suspended_at)! } : undefined,
    online: r.online, sub: r.sub, planName: r.plan_name, planEnds: iso(r.plan_ends), trialStartedAt: iso(r.trial_started_at), planStartedAt: iso(r.plan_started_at), rating: Number(r.rating), completed: r.completed,
    cancelRate: r.cancel_rate, categories: cats.rows.filter((c) => c.vendor_id === r.id).map((c) => c.name),
    segments: r.segments, locApprox: r.loc_approx, servicePincodes: pins.rows.filter((p) => p.vendor_id === r.id).map((p) => p.pincode),
    joinedAt: iso(r.joined_at)!, lat: r.lat, lng: r.lng,
    setupFee: { amount: fee, paid: !!(r.setup_fee_paid_at || r.setup_fee_waived_at), paidAt: iso(r.setup_fee_paid_at), waived: !r.setup_fee_paid_at && !!r.setup_fee_waived_at },
    kycComplete: r.kyc === 'Pending' || r.kyc === 'Approved', onboardingSkipped: !!r.onboarding_skipped,
    pending: (fee > 0 && !r.setup_fee_paid_at && !r.setup_fee_waived_at) || !(r.kyc === 'Pending' || r.kyc === 'Approved'),
    kycDocs: docs.rows.filter((d) => d.vendor_id === r.id).map((d): KycDoc => ({
      id: d.id, kind: d.kind, fileName: d.file_name, mime: d.mime, sizeKb: d.size_kb, uploadedAt: iso(d.uploaded_at)!, uploadedBy: d.uploaded_by ?? undefined,
      review: d.review_ok === null ? undefined : { ok: d.review_ok, note: d.review_note ?? undefined, by: d.review_by, at: iso(d.review_at)! },
    })),
  }));
}

/** What the vendor keeps from the order's value: the real amounts once weighed, else worked out from the estimate. */
function orderCharges(r: any) {
  const rule = orderRule(r), weighed = ['Verifying', 'Disputed', 'Completed'].includes(r.status);
  const c = weighed ? { pickup: r.pickup_charge_paise as number, other: r.other_charge_paise as number } : chargeFor(rule, r.estimate_paise);
  return chargeView(rule, weighed && r.total_paise !== null ? r.total_paise + c.pickup + c.other : r.estimate_paise, c);
}

export async function loadOrders(db: Db, ids: string[], withEvents: boolean): Promise<Order[]> {
  if (!ids.length) return [];
  const [os, items, asg, evs] = await Promise.all([
    db.query('select * from orders where id = any($1)', [ids]),
    db.query('select * from order_items where order_id = any($1) order by order_id, idx', [ids]),
    db.query('select a.*, v.shop from order_assignments a join vendors v on v.id = a.vendor_id where a.order_id = any($1) order by a.id', [ids]),
    withEvents ? db.query('select * from order_events where order_id = any($1) order by id', [ids]) : Promise.resolve({ rows: [] as any[] }),
  ]);
  const byId = new Map(os.rows.map((r) => [r.id, r]));
  return ids.filter((i) => byId.has(i)).map((id): Order => {
    const r = byId.get(id)!;
    const its: OrderItem[] = items.rows.filter((i) => i.order_id === id).map((i) => ({
      category: i.category, subtype: i.subtype, subtypeId: i.subtype_id ?? undefined, estKg: i.est_kg, actualKg: i.actual_kg ?? undefined, unit: i.unit ?? 'kg',
      ratePaise: i.rate_paise, assignmentId: i.assignment_id ?? undefined,
    }));
    const assignments: OrderAssignment[] = asg.rows.filter((a) => a.order_id === id).map((a) => ({
      id: a.id, vendorId: a.vendor_id, vendor: a.shop, status: a.status, source: a.source, rank: a.rank,
      distanceKm: a.distance_km ?? undefined, offeredAt: iso(a.offered_at)!, expiresAt: iso(a.expires_at), decidedAt: iso(a.decided_at),
      itemIdx: items.rows.filter((i) => i.order_id === id && i.assignment_id === a.id).map((i) => i.idx),
    }));
    const events: OrderEvent[] = evs.rows.filter((e) => e.order_id === id).map((e) => ({ id: e.id, type: e.type, actor: e.actor, at: iso(e.at)!, note: e.note ?? undefined }));
    return {
      id, customer: r.customer, customerId: r.customer_id, phone: r.phone, segment: r.segment, city: r.city, area: r.area, status: r.status,
      vendorId: r.vendor_id ?? undefined, vendor: r.vendor ?? undefined, createdAt: iso(r.created_at)!, slot: r.slot,
      estimatePaise: r.estimate_paise, totalPaise: r.total_paise ?? undefined, charges: orderCharges(r) ?? undefined, couponCode: r.coupon_code ?? undefined, bonusPaise: r.coupon_code ? r.bonus_paise : undefined, bonusSettled: r.coupon_code ? r.bonus_settled : undefined, items: its, events, assignments,
      disputeReason: r.dispute_reason ?? undefined, lat: r.lat, lng: r.lng, pincode: r.pincode ?? undefined, zoneId: r.zone_id ?? undefined,
      zoneName: r.zone_name ?? undefined, zoneWhy: r.zone_why, handledBy: r.handled_by, needsAdmin: r.needs_admin,
      priceQuotedAt: iso(r.price_quoted_at)!, hubNote: r.hub_note ?? undefined, resolution: r.resolution ?? undefined,
      cancelReason: r.cancel_reason ?? undefined, cancelNote: r.cancel_note ?? undefined,
    };
  });
}

export const pincodeFromRow = (r: any): Pincode => ({ pincode: r.pincode, city: r.city, area: r.area, lat: r.lat, lng: r.lng, zoneId: r.zone_id, active: r.active });
export const ratingFromRow = (r: any): Rating => ({
  id: r.id, orderId: r.order_id, direction: r.direction, fromName: r.from_name, aboutName: r.about_name, vendorId: r.vendor_id, stars: r.stars,
  comment: r.comment, at: iso(r.at)!, status: r.status, report: r.report_by ? { by: r.report_by, reason: r.report_reason } : undefined,
  params: r.params ?? undefined,
  moderation: r.mod_by ? { by: r.mod_by, at: iso(r.mod_at)!, note: r.mod_note ?? '' } : undefined,
});
export { iso };
