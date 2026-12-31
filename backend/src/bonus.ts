// Customer bonus coupons. The bonus is extra money the vendor hands the customer with the scrap money. Scrapwale pays nothing and earns nothing from it.
// Lifecycle: the customer types a code when booking (checked, kept on the order); the bonus is worked out when the scrap is weighed
// (refreshBonus, so the vendor knows before paying); it is used up, and logged, only when the order is completed (settleBonus).
import { bad, type Db } from './db.js';
import { logVendorTx } from './ledger.js';

export const normCode = (s: unknown) => String(s ?? '').trim().toUpperCase().replace(/\s+/g, '');
const rs = (p: number) => `₹${p / 100}`;

/** One line the apps and the CRM show for a coupon. */
export async function ruleText(db: Db, c: any): Promise<string> {
  const names = c.category_ids?.length ? (await db.query('select name from categories where id = any($1) order by name', [c.category_ids])).rows.map((r) => r.name as string) : [];
  const what = names.length ? `${names.join(', ')} scrap` : 'scrap';
  return `${rs(c.bonus_paise)} extra${c.min_value_paise > 0 ? ` when your ${what} is worth ${rs(c.min_value_paise)} or more` : names.length ? ` on ${what}` : ''}`;
}

/** The coupon a customer may use on a new booking, locked. Throws a plain message when not. */
export async function couponForBooking(db: Db, code: string, customerId: string) {
  const c = (await db.query('select * from customer_coupons where code = $1 for update', [normCode(code)])).rows[0];
  if (!c) throw bad('This code does not exist.');
  if (!c.active) throw bad('This coupon is switched off.');
  if (c.valid_to && new Date(String(c.valid_to instanceof Date ? c.valid_to.toISOString().slice(0, 10) : c.valid_to).slice(0, 10) + 'T23:59:59+05:30') < new Date()) throw bad('This coupon has expired.');
  if (new Date(String(c.valid_from instanceof Date ? c.valid_from.toISOString().slice(0, 10) : c.valid_from).slice(0, 10) + 'T00:00:00+05:30') > new Date()) throw bad('This coupon is not valid yet.');
  if ((await db.query('select 1 from customer_coupon_redemptions where coupon_id = $1 and customer_id = $2', [c.id, customerId])).rowCount) throw bad('You already used this coupon.');
  if ((await db.query(`select 1 from orders where coupon_id = $1 and customer_id = $2 and status <> 'Cancelled' and not bonus_settled`, [c.id, customerId])).rowCount) throw bad('This coupon is already on one of your pickups.');
  const held = (await db.query(`select count(*)::int as n from orders where coupon_id = $1 and status <> 'Cancelled' and not bonus_settled`, [c.id])).rows[0].n;
  const used = (await db.query('select count(*)::int as n from customer_coupon_redemptions where coupon_id = $1', [c.id])).rows[0].n;
  if (used + held >= c.max_uses) throw bad('This coupon has been used the most times it allows.');
  return c;
}

/** Works out the bonus on the order as it stands (weighed kg where known, else listed kg) and each vendor's share of it. Does nothing once settled. */
export async function refreshBonus(db: Db, orderId: string) {
  const o = (await db.query('select * from orders where id = $1 for update', [orderId])).rows[0];
  if (!o?.coupon_id || o.bonus_settled) return;
  const c = (await db.query('select * from customer_coupons where id = $1', [o.coupon_id])).rows[0];
  const items = (await db.query(
    `select oi.assignment_id, s.category_id, round(coalesce(oi.actual_kg, oi.est_kg) * oi.rate_paise)::int as paise
       from order_items oi left join subtypes s on s.id = oi.subtype_id where oi.order_id = $1`, [orderId])).rows;
  const eligible = items.filter((i) => !c.category_ids?.length || c.category_ids.includes(i.category_id));
  const value = eligible.reduce((s, i) => s + i.paise, 0);
  const bonus = value > 0 && value >= c.min_value_paise ? c.bonus_paise : 0;
  await db.query('update orders set bonus_paise = $2 where id = $1', [orderId, bonus]);
  // Split pickup: each vendor pays the share that matches their part of the order. The last vendor takes the rounding.
  const mine = new Map<number, number>();
  for (const i of items) if (i.assignment_id !== null) mine.set(i.assignment_id, (mine.get(i.assignment_id) ?? 0) + i.paise);
  const all = [...mine.values()].reduce((s, x) => s + x, 0);
  const ids = [...mine.keys()];
  let left = bonus;
  for (let k = 0; k < ids.length; k++) {
    const share = k === ids.length - 1 ? left : Math.round((bonus * mine.get(ids[k])!) / (all || 1));
    left -= share;
    await db.query('update vendor_trips set bonus_paise = $2 where assignment_id = $1', [ids[k], Math.max(share, 0)]);
  }
}

/** The order is complete. Uses the coupon up and logs the bonus on the customer and on each vendor who pays it. */
export async function settleBonus(db: Db, orderId: string, actor: string) {
  await refreshBonus(db, orderId);
  const o = (await db.query('select * from orders where id = $1 for update', [orderId])).rows[0];
  if (!o?.coupon_id || o.bonus_settled) return;
  await db.query('update orders set bonus_settled = true where id = $1', [orderId]);
  if (o.bonus_paise <= 0) {
    await db.query(`insert into customer_transactions (customer_id, kind, order_id, coupon_code, actor, note) values ($1,'coupon_not_earned',$2,$3,$4,$5)`,
      [o.customer_id, orderId, o.coupon_code, actor, 'The scrap was worth less than the coupon asks. The coupon was not used up.']);
    return;
  }
  await db.query('insert into customer_coupon_redemptions (coupon_id, customer_id, order_id, bonus_paise) values ($1,$2,$3,$4)', [o.coupon_id, o.customer_id, orderId, o.bonus_paise]);
  await db.query(`insert into customer_transactions (customer_id, kind, order_id, coupon_code, amount_paise, actor, note) values ($1,'bonus_earned',$2,$3,$4,$5,$6)`,
    [o.customer_id, orderId, o.coupon_code, o.bonus_paise, actor, `Paid by the vendor on top of the scrap money`]);
  const trips = (await db.query(
    `select a.vendor_id, t.bonus_paise from vendor_trips t join order_assignments a on a.id = t.assignment_id where a.order_id = $1 and a.status = 'Accepted' and t.bonus_paise > 0`, [orderId])).rows;
  for (const t of trips) await logVendorTx(db, { vendorId: t.vendor_id, kind: 'customer_bonus', actor, amountPaise: t.bonus_paise, orderId, note: `${o.coupon_code}, bonus for ${o.customer}, paid to the customer with the scrap money` });
  await db.query(`insert into order_events (order_id, type, actor, note) values ($1,$2,$3,$4)`, [orderId, 'Coupon bonus earned', actor, `${o.coupon_code}: ${rs(o.bonus_paise)} paid by the vendor`]);
}
