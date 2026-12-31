import { randomBytes } from 'node:crypto';
import type { FastifyRequest } from 'fastify';
import { HttpError, bad, type Db } from '../db.js';
import { CAN_RECEIVE, setting } from '../matching.js';

export const newId = (p: string) => `${p}-${randomBytes(6).toString('hex')}`;
export const last10 = (phone: string) => phone.replace(/\D/g, '').slice(-10);
export const body = (req: FastifyRequest) => (req.body ?? {}) as Record<string, any>;
export const text = (v: unknown, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** The vendor row for the signed-in number (the newest one), or null while they are still signing up. */
export async function findVendor(db: Db, req: FastifyRequest, lock = false) {
  return (await db.query(
    `select * from vendors where right(regexp_replace(phone, '\\D', '', 'g'), 10) = $1 order by joined_at desc, id limit 1${lock ? ' for update' : ''}`,
    [last10(req.appUser!.phone)])).rows[0] ?? null;
}
export async function requireVendor(db: Db, req: FastifyRequest, lock = false) {
  const v = await findVendor(db, req, lock);
  if (!v) throw new HttpError(409, 'Finish setting up your shop first.', 'no_profile');
  return v;
}

/** New work (going online, accepting an offer) needs approval and a live plan. Finishing accepted work never does. */
export function requireCanReceive(v: any) {
  if (v.suspended_at) throw new HttpError(403, 'Your account is paused by Scrapwale. Please contact support.', 'suspended');
  if (v.kyc !== 'Approved') throw new HttpError(403, 'Your shop is not approved yet.', 'not_approved');
  if (!CAN_RECEIVE.includes(v.sub)) throw new HttpError(402, 'Your plan has ended. Renew it to get new pickups.', 'plan_expired');
}

const sweepSql = `with due as (
    select id, sub as was, plan_ends + make_interval(days => $1) < now() as over from vendors
     where plan_ends is not null and ((sub in ('Trial','Active') and plan_ends < now()) or (sub = 'Grace' and plan_ends + make_interval(days => $1) < now()))
     for update),
  moved as (
    update vendors v set sub = case when d.over then 'Expired' else 'Grace' end, online = case when d.over then false else v.online end
      from due d where v.id = d.id returning v.id, d.was, v.sub, v.plan_name, v.plan_ends, v.plan_started_at, v.trial_started_at)
  insert into vendor_transactions (vendor_id, kind, plan, starts_at, ends_at, actor, note)
  select id, case when sub = 'Expired' then 'plan_expired' else 'plan_grace' end, case when was = 'Trial' or (plan_started_at is null and trial_started_at is not null) then 'Trial' else plan_name end,
         coalesce(plan_started_at, trial_started_at), plan_ends, 'System', case when sub = 'Expired' then 'No new pickups until they renew' else $1::int || ' grace days' end from moved`;
/** Moves vendors whose plan ran out to Grace, then Expired. Matching only reads vendors.sub. Each move is logged. */
export async function sweepSubscriptions(db: Db) {
  await db.query(sweepSql, [await setting(db, 'grace_days', 3)]);
}

export function positiveInt(v: unknown, what: string) {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0 || n > 2_000_000_000) throw bad(`Enter a valid ${what}.`);
  return n;
}
