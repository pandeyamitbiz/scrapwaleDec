import { audit, bad, notFound } from '../db.js';
import { h, paged, need, rupees, type Handler } from '../rpc.js';
import { loadVendors, iso } from '../views.js';
import type { Db } from '../db.js';
import { logVendorTx } from '../ledger.js';
import type { Coupon, FeePlan, Payment, PlanUsage } from '../../../admin-crm/src/data/types.js';

const planFrom = (r: any): FeePlan => ({ id: r.id, name: r.name, kind: r.kind, period: r.period, pricePaise: r.price_paise, requirement: r.requirement, active: r.active });
const couponFrom = (r: any): Coupon => ({
  id: r.id, code: r.code, kind: 'vendor_subscription', freeDays: r.free_days, maxUses: r.max_uses, used: r.used ?? 0,
  validFrom: String(r.valid_from instanceof Date ? r.valid_from.toISOString() : r.valid_from).slice(0, 10), validTo: r.valid_to ? String(r.valid_to instanceof Date ? r.valid_to.toISOString() : r.valid_to).slice(0, 10) : undefined,
  active: r.active, note: r.note, createdBy: r.created_by, createdAt: iso(r.created_at)!,
});
const paymentFrom = (r: any): Payment => ({ id: r.id, vendor: r.vendor, plan: r.plan, amountPaise: r.amount_paise, gstPaise: r.gst_paise, status: r.status, invoice: r.invoice ?? undefined, at: iso(r.at)!, method: r.method });

/**
 * Gives a vendor free subscription time. Shared with the vendor API later (the vendor types the code in the app).
 * Extends from the later of "now" and the current end date. A lapsed vendor becomes Active again; a Trial stays Trial.
 */
export async function redeemCoupon(db: Db, code: string, vendorId: string, actor: string) {
  const c = (await db.query('select c.*, (select count(*) from coupon_redemptions where coupon_id = c.id)::int as used from coupons c where code = $1 for update', [String(code).trim()])).rows[0];
  if (!c) throw bad('This code does not exist.');
  if (!c.active) throw bad('This coupon is switched off.');
  if (c.valid_to && new Date(c.valid_to + 'T23:59:59+05:30') < new Date()) throw bad('This coupon has expired.');
  if (new Date(c.valid_from + 'T00:00:00+05:30') > new Date()) throw bad('This coupon is not valid yet.');
  if (c.used >= c.max_uses) throw bad('This coupon has been used the most times it allows.');
  const v = (await db.query('select * from vendors where id = $1 for update', [vendorId])).rows[0];
  if (!v) throw notFound(vendorId);
  if (v.kyc !== 'Approved') throw bad('Only an approved vendor can get free subscription time.');
  if (v.sub === 'Free') throw bad('This vendor is on the free tier and has no plan to extend.');
  if ((await db.query('select 1 from coupon_redemptions where coupon_id = $1 and vendor_id = $2', [c.id, vendorId])).rowCount) throw bad('This vendor already used this coupon.');
  const from = v.plan_ends && new Date(v.plan_ends) > new Date() ? new Date(v.plan_ends) : new Date();
  const after = new Date(from.getTime() + c.free_days * 86400000);
  const sub = v.sub === 'Trial' ? 'Trial' : 'Active';
  // A plan that was still running keeps its start date; a lapsed one starts again now.
  await db.query(`update vendors set plan_ends = $2, sub = $3, plan_started_at = case when $3 = 'Trial' then plan_started_at when sub = 'Active' and plan_ends > now() then coalesce(plan_started_at, now()) else now() end where id = $1`, [vendorId, after, sub]);
  await logVendorTx(db, { vendorId, kind: 'coupon', actor, plan: sub === 'Trial' ? 'Trial' : v.plan_name, startsAt: from, endsAt: after, note: `${c.code}, ${c.free_days} free days` });
  await db.query('insert into coupon_redemptions (coupon_id, vendor_id, by, ends_before, ends_after) values ($1,$2,$3,$4,$5)', [c.id, vendorId, actor, v.plan_ends, after]);
  await audit(db, actor, 'Coupon redeemed', `${c.code} for ${vendorId}: +${c.free_days} days, now ends ${after.toISOString().slice(0, 10)}`);
  return { endsAt: after.toISOString(), freeDays: c.free_days };
}

export const money: Record<string, Handler> = {
  'plans.list': h('plans.edit', async (ctx) => (await ctx.db.query('select * from fee_plans order by price_paise, name')).rows.map(planFrom)),
  'plans.save': h('plans.edit', async (ctx, p: FeePlan) => {
    need(Number.isInteger(p.pricePaise) && p.pricePaise >= 0, 'Price cannot be negative.');
    need(p.name?.trim(), 'Give the plan a name.');
    need(p.kind === 'One-time' ? p.period === 'Once' : ['Monthly', 'Quarterly', 'Half-yearly', 'Annual'].includes(p.period), 'Pick a period for this plan.');
    need(!(await ctx.db.query('select 1 from fee_plans where id <> $1 and lower(name) = lower($2)', [p.id, p.name.trim()])).rowCount, 'A plan with this name exists.');
    const old = (await ctx.db.query('select * from fee_plans where id = $1', [p.id])).rows[0];
    if (old) {
      const diff = ([['name', old.name, p.name], ['type', old.kind, p.kind], ['period', old.period, p.period], ['price', rupees(old.price_paise), rupees(p.pricePaise)],
        ['must pay', old.requirement, p.requirement], ['status', old.active ? 'active' : 'inactive', p.active ? 'active' : 'inactive']] as const).filter(([, a, b]) => a !== b).map(([k, a, b]) => `${k} ${a} to ${b}`);
      if (p.name !== old.name) await ctx.db.query('update vendors set plan_name = $2 where plan_name = $1', [old.name, p.name]);
      await ctx.db.query('update fee_plans set name=$2, kind=$3, period=$4, price_paise=$5, requirement=$6, active=$7 where id=$1', [p.id, p.name.trim(), p.kind, p.period, p.pricePaise, p.requirement, p.active]);
      await audit(ctx.db, ctx.actor, 'Fee plan saved', `${old.name}: ${diff.length ? diff.join(', ') : 'no change'}`);
    } else {
      await ctx.db.query('insert into fee_plans (id, name, kind, period, price_paise, requirement, active) values ($1,$2,$3,$4,$5,$6,$7)', [p.id, p.name.trim(), p.kind, p.period, p.pricePaise, p.requirement, p.active]);
      await audit(ctx.db, ctx.actor, 'Fee plan created', `${p.name}: ${rupees(p.pricePaise)} ${p.period}`);
    }
  }),
  'plans.usage': h('plans.edit', async (ctx) => {
    const out: Record<string, PlanUsage> = {};
    for (const r of (await ctx.db.query('select plan_name, sub, count(*)::int n from vendors group by 1,2')).rows) {
      const u = (out[r.plan_name] ??= { total: 0, byState: {} }); u.total += r.n; (u.byState as any)[r.sub] = r.n;
    }
    return out;
  }),
  'plans.subscribers': h('plans.edit', (ctx, p) => paged(ctx, {
    select: 'v.id', from: 'vendors v', search: ['v.id', 'v.shop', 'v.owner', 'v.phone'], phones: ['v.phone'], filters: { sub: 'v.sub', planName: 'v.plan_name' },
    sorts: { shop: 'v.shop', planEnds: 'v.plan_ends', sub: 'v.sub' }, defaultSort: 'v.plan_ends asc nulls last, v.id',
    map: async (rows) => { const vs = await loadVendors(ctx.db, 'v.id = any($1)', [rows.map((r) => r.id)]); return rows.map((r) => vs.find((v) => v.id === r.id)!); },
  }, p)),
  'plans.changeVendorPlan': h('plans.edit', async (ctx, vendorId: string, planId: string, reason: string) => {
    const v = (await ctx.db.query('select * from vendors where id = $1', [vendorId])).rows[0]; if (!v) throw notFound(vendorId);
    const plan = (await ctx.db.query('select * from fee_plans where id = $1', [planId])).rows[0]; if (!plan) throw notFound(planId);
    need(v.sub !== 'Free', 'This vendor is on the free tier and has no plan to change.');
    need(plan.kind === 'Subscription', 'Only a subscription plan can be given to a vendor.');
    need(plan.active, `${plan.name} is inactive. Activate it first, or pick another plan.`);
    need(plan.name !== v.plan_name, `This vendor is already on ${plan.name}.`);
    need(reason?.trim(), 'Give a reason. It is kept in the audit log.');
    await ctx.db.query('update vendors set plan_name = $2 where id = $1', [vendorId, plan.name]);
    await logVendorTx(ctx.db, { vendorId, kind: 'plan_changed', actor: ctx.actor, plan: plan.name, endsAt: v.plan_ends, note: `${v.plan_name} to ${plan.name}: ${reason.trim()}` });
    await audit(ctx.db, ctx.actor, 'Vendor plan changed', `${vendorId}: ${v.plan_name} to ${plan.name} (${v.sub}), ${reason.trim()}`);
  }),
  'plans.extendTrial': h('plans.edit', async (ctx, vendorId: string, days: number, reason: string) => {
    const v = (await ctx.db.query('select * from vendors where id = $1', [vendorId])).rows[0]; if (!v) throw notFound(vendorId);
    need(v.sub === 'Trial', `Only a vendor in Trial can get more trial days. This one is ${v.sub}.`);
    need(v.kyc === 'Approved' || v.trial_started_at, 'The trial starts when KYC is approved, so there is nothing to extend yet.');
    need(Number.isInteger(days) && days >= 1 && days <= 90, 'Extend by a whole number of days, 1 to 90.');
    need(reason?.trim(), 'Give a reason. It is kept in the audit log.');
    const from = v.plan_ends ? new Date(v.plan_ends) : new Date();
    const to = new Date(from.getTime() + days * 86400000);
    await ctx.db.query('update vendors set plan_ends = $2 where id = $1', [vendorId, to]);
    await logVendorTx(ctx.db, { vendorId, kind: 'trial_extended', actor: ctx.actor, plan: 'Trial', startsAt: from, endsAt: to, note: `+${days} days: ${reason.trim()}` });
    await audit(ctx.db, ctx.actor, 'Trial extended', `${vendorId}: +${days} days, now ends ${to.toISOString().slice(0, 10)}, ${reason.trim()}`);
  }),
  /** Adds days to a paid plan. A lapsed vendor starts again from today. Trial has its own button (extendTrial). */
  'plans.extendSubscription': h('plans.edit', async (ctx, vendorId: string, days: number, reason: string) => {
    const v = (await ctx.db.query('select * from vendors where id = $1 for update', [vendorId])).rows[0]; if (!v) throw notFound(vendorId);
    need(v.sub !== 'Trial', 'This vendor is in Trial. Use Extend trial.');
    need(v.sub !== 'Free', 'This vendor is on the free tier and has no plan to extend.');
    need(v.kyc === 'Approved', 'Only an approved vendor can get more subscription time.');
    need(Number.isInteger(days) && days >= 1 && days <= 365, 'Extend by a whole number of days, 1 to 365.');
    need(reason?.trim(), 'Give a reason. It is kept in the audit log.');
    const running = v.plan_ends && new Date(v.plan_ends) > new Date();
    const from = running ? new Date(v.plan_ends) : new Date();
    const to = new Date(from.getTime() + days * 86400000);
    // A plan still running keeps its start date; a lapsed one starts again now.
    await ctx.db.query(`update vendors set plan_ends = $2, sub = 'Active', plan_started_at = case when $3 then coalesce(plan_started_at, now()) else now() end where id = $1`, [vendorId, to, !!running && v.sub === 'Active']);
    await logVendorTx(ctx.db, { vendorId, kind: 'plan_extended', actor: ctx.actor, plan: v.plan_name, startsAt: from, endsAt: to, note: `+${days} days: ${reason.trim()}` });
    await audit(ctx.db, ctx.actor, 'Subscription extended', `${vendorId}: +${days} days, now ends ${to.toISOString().slice(0, 10)}, ${reason.trim()}`);
  }),

  'payments.list': h('payments.view', (ctx, p) => {
    const where: string[] = [], params: unknown[] = [];
    if (p.filters?.from) { params.push(p.filters.from); where.push(`at >= ($${params.length} || 'T00:00:00+05:30')::timestamptz`); }
    if (p.filters?.to) { params.push(p.filters.to); where.push(`at <= ($${params.length} || 'T23:59:59.999+05:30')::timestamptz`); }
    return paged(ctx, { select: '*', from: 'payments', where, params, search: ['id', 'vendor', 'invoice'], filters: { status: 'status', plan: 'plan' },
      sorts: { at: 'at', amountPaise: 'amount_paise', vendor: 'vendor' }, defaultSort: 'at desc, id', map: (rows) => rows.map(paymentFrom) }, p);
  }),
  'payments.planNames': h('payments.view', async (ctx) => (await ctx.db.query('select name from fee_plans union select plan from payments order by 1')).rows.map((r) => r.name)),
  'payments.invoice': h('payments.view', async (ctx, id: string) => {
    const r = (await ctx.db.query('select * from payments where id = $1', [id])).rows[0]; if (!r) throw notFound(id);
    need(r.invoice, 'This payment has no invoice because it did not go through.');
    const v = r.vendor_id ? (await ctx.db.query('select id, shop, owner, city, gstin from vendors where id = $1', [r.vendor_id])).rows[0] : undefined;
    return { payment: paymentFrom(r), vendor: v ? { id: v.id, shop: v.shop, owner: v.owner, city: v.city, gstin: v.gstin ?? undefined } : null };
  }),
  /** Marks the payment refunded. Sending the money back through the payment gateway is not connected yet (no gateway keys). */
  'payments.refund': h('payments.refund', async (ctx, id: string, reason: string) => {
    const r = (await ctx.db.query('select * from payments where id = $1 for update', [id])).rows[0]; if (!r) throw notFound(id);
    need(r.status === 'Captured', 'Only captured payments can be refunded.');
    need(reason?.trim(), 'A refund needs a reason.');
    await ctx.db.query(`update payments set status = 'Refunded' where id = $1`, [id]);
    if (r.vendor_id) await logVendorTx(ctx.db, { vendorId: r.vendor_id, kind: 'refund', actor: ctx.actor, plan: r.plan, amountPaise: r.amount_paise, gstPaise: r.gst_paise, paymentId: id, invoice: r.invoice, method: r.method, note: reason.trim() });
    await audit(ctx.db, ctx.actor, 'Refund', `${id}, ${reason}`);
  }),

  'coupons.list': h('coupons.manage', async (ctx) =>
    (await ctx.db.query('select c.*, (select count(*) from coupon_redemptions r where r.coupon_id = c.id)::int as used from coupons c order by c.created_at desc')).rows.map(couponFrom)),
  'coupons.save': h('coupons.manage', async (ctx, c: Pick<Coupon, 'id' | 'code' | 'freeDays' | 'maxUses' | 'validTo' | 'active' | 'note'>) => {
    const code = (c.code ?? '').trim().toUpperCase();
    need(/^[A-Z0-9_-]{4,20}$/.test(code), 'A code is 4 to 20 letters, numbers, dashes or underscores.');
    need(Number.isInteger(c.freeDays) && c.freeDays >= 1 && c.freeDays <= 365, 'Free days must be a whole number, 1 to 365.');
    need(Number.isInteger(c.maxUses) && c.maxUses >= 1, 'Max uses must be 1 or more.');
    need(!c.validTo || /^\d{4}-\d{2}-\d{2}$/.test(c.validTo), 'Pick a valid end date.');
    need(!(await ctx.db.query('select 1 from coupons where id <> $1 and code = $2', [c.id, code])).rowCount, 'A coupon with this code exists.');
    const old = (await ctx.db.query('select c.*, (select count(*) from coupon_redemptions r where r.coupon_id = c.id)::int as used from coupons c where id = $1', [c.id])).rows[0];
    if (old) {
      need(c.maxUses >= old.used, `${old.used} vendors already used this coupon. Max uses cannot go below that.`);
      if (old.used > 0) need(c.freeDays === old.free_days, 'Free days cannot change once a vendor has used the coupon. Make a new coupon instead.');
      await ctx.db.query('update coupons set code=$2, free_days=$3, max_uses=$4, valid_to=$5, active=$6, note=$7 where id=$1', [c.id, code, c.freeDays, c.maxUses, c.validTo ?? null, c.active, c.note ?? '']);
      await audit(ctx.db, ctx.actor, 'Coupon edited', `${code}: ${c.freeDays} days, max ${c.maxUses}, ${c.active ? 'active' : 'inactive'}`);
      if (old.active !== c.active) await audit(ctx.db, ctx.actor, `Coupon ${c.active ? 'activated' : 'deactivated'}`, code);
    } else {
      await ctx.db.query('insert into coupons (id, code, free_days, max_uses, valid_to, active, note, created_by) values ($1,$2,$3,$4,$5,$6,$7,$8)', [c.id, code, c.freeDays, c.maxUses, c.validTo ?? null, c.active, c.note ?? '', ctx.actor]);
      await audit(ctx.db, ctx.actor, 'Coupon created', `${code}: ${c.freeDays} free days, max ${c.maxUses}`);
    }
  }),
  /** Marketing gives a vendor the coupon's free days (for example after a phone call). */
  'coupons.redeemFor': h('coupons.manage', async (ctx, couponId: string, vendorId: string) => {
    const c = (await ctx.db.query('select code from coupons where id = $1', [couponId])).rows[0]; if (!c) throw notFound(couponId);
    return redeemCoupon(ctx.db, c.code, vendorId, ctx.actor);
  }),
  'coupons.redemptions': h('coupons.manage', async (ctx, couponId?: string) =>
    (await ctx.db.query(
      `select r.*, c.code, v.shop from coupon_redemptions r join coupons c on c.id = r.coupon_id join vendors v on v.id = r.vendor_id
        where ($1::text is null or r.coupon_id = $1) order by r.at desc limit 500`, [couponId ?? null])).rows.map((r) => ({
      id: r.id, couponCode: r.code, vendorId: r.vendor_id, vendor: r.shop, at: iso(r.at)!, by: r.by, endsBefore: iso(r.ends_before), endsAfter: iso(r.ends_after)! }))),
};
