import { audit, notFound } from '../db.js';
import { h, need, rupees, type Handler } from '../rpc.js';
import { iso } from '../views.js';
import { normCode } from '../bonus.js';
import type { CustomerCoupon, CustomerCouponUse } from '../../../admin-crm/src/data/types.js';

const day = (d: unknown) => String(d instanceof Date ? d.toISOString() : d).slice(0, 10);
const from = (r: any, names: Map<string, string>): CustomerCoupon => ({
  id: r.id, code: r.code, bonusPaise: r.bonus_paise, minValuePaise: r.min_value_paise, categoryIds: r.category_ids ?? [], categories: (r.category_ids ?? []).map((i: string) => names.get(i) ?? i),
  maxUses: r.max_uses, used: r.used, inUse: r.in_use, validFrom: day(r.valid_from), validTo: r.valid_to ? day(r.valid_to) : undefined,
  active: r.active, note: r.note, createdBy: r.created_by, createdAt: iso(r.created_at)!,
});
const SQL = `select c.*, (select count(*) from customer_coupon_redemptions r where r.coupon_id = c.id)::int as used,
  (select count(*) from orders o where o.coupon_id = c.id and o.status <> 'Cancelled' and not o.bonus_settled)::int as in_use from customer_coupons c`;

export const customerCoupons: Record<string, Handler> = {
  'customerCoupons.list': h('coupons.manage', async (ctx) => {
    const names = new Map((await ctx.db.query('select id, name from categories')).rows.map((r) => [r.id, r.name]));
    return (await ctx.db.query(`${SQL} order by c.created_at desc`)).rows.map((r) => from(r, names));
  }),
  'customerCoupons.save': h('coupons.manage', async (ctx, c: Pick<CustomerCoupon, 'id' | 'code' | 'bonusPaise' | 'minValuePaise' | 'categoryIds' | 'maxUses' | 'validTo' | 'active' | 'note'>) => {
    const code = normCode(c.code);
    need(/^[A-Z0-9]{4,20}$/.test(code), 'The code must be 4 to 20 letters or numbers.');
    need(Number.isInteger(c.bonusPaise) && c.bonusPaise >= 100 && c.bonusPaise <= 1_000_000, 'The bonus must be between ₹1 and ₹10,000.');
    need(Number.isInteger(c.minValuePaise) && c.minValuePaise >= 0, 'The minimum scrap value cannot be negative.');
    need(Number.isInteger(c.maxUses) && c.maxUses >= 1 && c.maxUses <= 1_000_000, 'Max customers must be a whole number, 1 or more.');
    need(!c.validTo || /^\d{4}-\d{2}-\d{2}$/.test(c.validTo), 'The end date is not valid.');
    const cats = [...new Set(c.categoryIds ?? [])];
    if (cats.length) need((await ctx.db.query('select count(*)::int as n from categories where id = any($1)', [cats])).rows[0].n === cats.length, 'One of the categories does not exist.');
    need(!(await ctx.db.query('select 1 from customer_coupons where id <> $1 and code = $2', [c.id, code])).rowCount, 'A customer coupon with this code exists.');
    const old = (await ctx.db.query(`${SQL} where c.id = $1`, [c.id])).rows[0];
    if (old) {
      need(c.maxUses >= old.used + old.in_use, `${old.used} customers used it and ${old.in_use} pickups hold it. Max customers cannot go below ${old.used + old.in_use}.`);
      if (old.used + old.in_use > 0) need(c.bonusPaise === old.bonus_paise && c.minValuePaise === old.min_value_paise && JSON.stringify(cats) === JSON.stringify(old.category_ids ?? []),
        'The bonus, minimum and categories cannot change once a customer has used it or holds it. Make a new coupon instead.');
      await ctx.db.query('update customer_coupons set code=$2, bonus_paise=$3, min_value_paise=$4, category_ids=$5, max_uses=$6, valid_to=$7, active=$8, note=$9 where id=$1',
        [c.id, code, c.bonusPaise, c.minValuePaise, cats.length ? cats : null, c.maxUses, c.validTo ?? null, c.active, c.note ?? '']);
      await audit(ctx.db, ctx.actor, 'Customer coupon edited', `${code}: ${rupees(c.bonusPaise)} bonus, min ${rupees(c.minValuePaise)}, max ${c.maxUses}, ${c.active ? 'active' : 'inactive'}`);
    } else {
      await ctx.db.query('insert into customer_coupons (id, code, bonus_paise, min_value_paise, category_ids, max_uses, valid_to, active, note, created_by) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
        [c.id, code, c.bonusPaise, c.minValuePaise, cats.length ? cats : null, c.maxUses, c.validTo ?? null, c.active, c.note ?? '', ctx.actor]);
      await audit(ctx.db, ctx.actor, 'Customer coupon created', `${code}: ${rupees(c.bonusPaise)} bonus, min ${rupees(c.minValuePaise)}, max ${c.maxUses}`);
    }
  }),
  'customerCoupons.uses': h('coupons.manage', async (ctx, couponId?: string): Promise<CustomerCouponUse[]> => {
    if (couponId && !(await ctx.db.query('select 1 from customer_coupons where id = $1', [couponId])).rowCount) throw notFound(couponId);
    return (await ctx.db.query(
      `select r.*, c.code, cu.name from customer_coupon_redemptions r join customer_coupons c on c.id = r.coupon_id join customers cu on cu.id = r.customer_id
        where ($1::text is null or r.coupon_id = $1) order by r.at desc limit 500`, [couponId ?? null])).rows.map((r) => ({
      id: r.id, couponCode: r.code, customerId: r.customer_id, customer: r.name, orderId: r.order_id, bonusPaise: r.bonus_paise, at: iso(r.at)! }));
  }),
};
