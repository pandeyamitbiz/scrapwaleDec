import type { Db } from './db.js';
import { setting } from './matching.js';

/** The pickup charge rule. Money in paise. A minimum of 0, or no charge amounts, means the feature is off. */
export interface ChargeRule { minPaise: number; pickupPaise: number; otherPaise: number; otherLabel: string }
export interface Charge { pickup: number; other: number }

/** The rule as set in the CRM now (kept there in whole rupees). */
export async function currentRule(db: Db): Promise<ChargeRule> {
  const label = (await db.query(`select value from settings where key = 'other_charge_label'`)).rows[0]?.value as string | undefined;
  const paise = async (k: string) => 100 * (await setting(db, k, 0));
  return { minPaise: await paise('min_order_value'), pickupPaise: await paise('pickup_charge'), otherPaise: await paise('other_charge'), otherLabel: (label ?? '').trim() };
}
/** The rule copied onto an order when it was placed. */
export const orderRule = (o: any): ChargeRule =>
  ({ minPaise: o.min_order_paise, pickupPaise: o.rule_pickup_paise, otherPaise: o.rule_other_paise, otherLabel: o.other_charge_label });

/**
 * What the vendor keeps out of an order worth `orderPaise`. Nothing at or above the minimum. Never more than the scrap is worth, so the customer never owes money.
 * On a split pickup each vendor keeps the part that matches their share (`minePaise`) of the order. The vendor app shows the same sum before sending.
 */
export function chargeFor(r: ChargeRule, orderPaise: number, minePaise = orderPaise): Charge {
  if (orderPaise <= 0 || minePaise <= 0 || orderPaise >= r.minPaise) return { pickup: 0, other: 0 };
  const pickup = Math.min(r.pickupPaise, orderPaise), other = Math.min(r.otherPaise, orderPaise - pickup);
  const share = (x: number) => Math.round((x * minePaise) / orderPaise);
  const p = Math.min(share(pickup), minePaise);
  return { pickup: p, other: Math.min(share(other), minePaise - p) };
}
/** For the apps: what is kept, and the rule behind it. Null when the order has no rule. */
export const chargeView = (r: ChargeRule, valuePaise: number, c: Charge) => (r.minPaise > 0 && r.pickupPaise + r.otherPaise > 0
  ? { minOrderPaise: r.minPaise, valuePaise, pickupPaise: c.pickup, otherPaise: c.other, otherLabel: r.otherLabel } : null);

/** Worth of the scrap on this order that is not on assignment `mine`: weighed when known, else as listed. */
export async function restOfOrder(db: Db, orderId: string, mine: number | string): Promise<number> {
  return (await db.query(
    `select coalesce(sum(round((coalesce(actual_kg, est_kg) * rate_paise)::numeric)), 0)::int as p from order_items where order_id = $1 and assignment_id is distinct from $2`, [orderId, mine])).rows[0].p;
}
