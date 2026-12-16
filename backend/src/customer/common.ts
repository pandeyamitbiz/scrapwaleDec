import { randomBytes } from 'node:crypto';
import type { FastifyRequest } from 'fastify';
import { HttpError, bad, type Db } from '../db.js';
import { last10 } from '../vendor/common.js';

export { body, text } from '../vendor/common.js';
export const newId = (p: string) => `${p}-${randomBytes(6).toString('hex')}`;
export type Segment = 'Household' | 'Industry';
export const segmentOf = (v: unknown): Segment => {
  if (v !== 'Household' && v !== 'Industry') throw bad('Pick Household or Industry.');
  return v;
};

/** The phone as the admin CRM shows it. */
export const phoneLabel = (phone: string) => `+91 ${last10(phone).slice(0, 5)} ${last10(phone).slice(5)}`;

export async function profilesOf(db: Db, userId: string) {
  return (await db.query('select * from customers where user_id = $1 order by joined_at, id', [userId])).rows;
}
/** The caller's profile for this segment, or 409 until they have created it. */
export async function requireProfile(db: Db, req: FastifyRequest, segment: Segment, lock = false) {
  const p = (await db.query(`select * from customers where user_id = $1 and segment = $2${lock ? ' for update' : ''}`, [req.appUser!.userId, segment])).rows[0];
  if (!p) throw new HttpError(409, 'Finish setting up your profile first.', 'no_profile');
  if (p.status !== 'Active') throw new HttpError(403, 'Your account is paused by Scrapwale. Please contact support.', 'suspended');
  return p;
}

/** What the app calls the order states. Scheduled and unmatched orders are all "searching" to the customer. */
export function appStatus(raw: string) {
  switch (raw) {
    case 'Assigned': return 'assigned';
    case 'Enroute': return 'enroute';
    case 'Arrived': return 'arrived';
    case 'Verifying': case 'Disputed': return 'verifying';
    case 'Completed': return 'completed';
    case 'Cancelled': return 'cancelled';
    default: return 'searching';
  }
}

const ORDER = ['Scheduled', 'Searching', 'NoVendorFound', 'Assigned', 'Enroute', 'Arrived', 'Verifying'];
/** Setting `customer_cancel_until`: the last state in which the customer may still cancel. */
export const canCancel = (status: string, until: string) => ORDER.indexOf(status) >= 0 && ORDER.indexOf(status) <= Math.max(ORDER.indexOf(until), 0);
