// Customer bonus coupons, and extending a paid subscription. Everything is logged as a transaction.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { signAccess } from '../src/appAuth.js';
import { pool } from '../src/db.js';
import { addVendor, reset } from './fixture.js';

let app: FastifyInstance, admin: string;
const H = { 'x-requested-with': 'scrapwale-admin', 'content-type': 'application/json' };
const cookies = (r: any) => (r.cookies as { name: string; value: string }[]).map((c) => `${c.name}=${c.value}`).join('; ');
const rpc = (name: string, ...args: unknown[]) => app.inject({ method: 'POST', url: `/v1/admin/rpc/${name}`, headers: { ...H, cookie: admin }, payload: { args } });
const ok = async (name: string, ...args: unknown[]) => { const r = await rpc(name, ...args); expect(r.statusCode, r.body).toBe(200); return r.json().result; };
const P = { page: 1, pageSize: 50 };
beforeAll(async () => { app = await buildApp(); });
beforeEach(async () => {
  await reset(); await pool.query('delete from vendor_uploads');
  admin = cookies(await app.inject({ method: 'POST', url: '/v1/admin/auth/login', headers: H, payload: { email: 'admin@t.test', password: 'pw-pw-pw-pw' } }));
});
afterAll(async () => { await app.close(); await pool.end(); });

const PHONE = '919833333333', VP = '919855555555';
const auth = (phone: string, kind: 'vendor' | 'customer') => ({ authorization: `Bearer ${signAccess({ userId: `U-${phone}`, phone, app: kind })}` });
const user = (phone: string) => pool.query('insert into users (id, phone) values ($1,$2) on conflict do nothing', [`U-${phone}`, phone]);
const get = (url: string) => app.inject({ method: 'GET', url: `/v1/customer/${url}`, headers: auth(PHONE, 'customer') });
const post = (url: string, payload: object = {}) => app.inject({ method: 'POST', url: `/v1/customer/${url}`, headers: auth(PHONE, 'customer'), payload });
const vget = (url: string) => app.inject({ method: 'GET', url: `/v1/vendor/${url}`, headers: auth(VP, 'vendor') });
const vpost = (url: string, payload: object = {}) => app.inject({ method: 'POST', url: `/v1/vendor/${url}`, headers: auth(VP, 'vendor'), payload });
const coupon = (o: Partial<Record<string, unknown>> = {}) => ({ id: 'cc1', code: 'EXTRA50', bonusPaise: 5000, minValuePaise: 5000, categoryIds: [], maxUses: 5, active: true, note: '', ...o });

async function customer() {
  await user(PHONE);
  await post('profile', { segment: 'Household', name: 'Asha Verma' });
  return (await post('addresses', { segment: 'Household', label: 'Home', line: 'B-12', pincode: '110085', lat: 28.5, lng: 77.0 })).json().id as string;
}
const book = (addressId: string, extra: object = {}) => post('orders', { segment: 'Household', addressId, items: [{ subtypeId: 'iron', kg: 5 }, { subtypeId: 'news', kg: 3 }], ...extra });
/** Vendor accepts, weighs (iron 4.5 kg + news 3 kg = ₹75 at ₹10 a kg), and the customer gives the PIN. */
async function pickup(orderId: string, finish = true, lines = [{ idx: 0, subtypeId: 'iron', kg: 4.5 }, { idx: 1, subtypeId: 'news', kg: 3 }]) {
  const offer = (await vget('offers')).json().offers[0];
  await vpost(`offers/${offer.id}/accept`);
  await vpost(`pickups/${offer.id}/start`);
  const loc = { location: { lat: 28.5, lng: 77.0, accuracyM: 10, at: new Date().toISOString() } };
  await vpost(`pickups/${offer.id}/arrive`, loc);
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
  for (let i = 0; i < 2; i++) await app.inject({ method: 'POST', url: `/v1/vendor/files/pickup_photo?assignmentId=${offer.id}&lat=28.5&lng=77&acc=10&at=${encodeURIComponent(new Date().toISOString())}`, headers: { ...auth(VP, 'vendor'), 'content-type': 'image/png' }, payload: png });
  expect((await vpost(`pickups/${offer.id}/verify`, { lines })).statusCode).toBe(200);
  const weighed = (await vget('pickups')).json();
  if (finish) {
    const pin = (await get('me')).json().pin;
    expect((await vpost(`pickups/${offer.id}/paid`, { ...loc, pin })).statusCode).toBe(200);
  }
  return { offerId: offer.id as string, weighed, orderId };
}
async function setup() {
  await addVendor('A'); await pool.query(`update vendors set phone = $1 where id = 'A'`, [`+91 ${VP.slice(-10)}`]); await user(VP);
  return customer();
}

describe('customer bonus coupons', () => {
  it('a bonus is checked at booking, shown to the vendor once weighed, and used up only when the pickup is done', async () => {
    const addr = await setup();
    await ok('customerCoupons.save', coupon());
    const chk = await post('coupons/check', { segment: 'Household', code: ' extra50 ' });
    expect(chk.json()).toMatchObject({ code: 'EXTRA50', bonusPaise: 5000 });
    expect((await post('coupons/check', { segment: 'Household', code: 'NOPE1234' })).statusCode).toBe(400);
    const o = (await book(addr, { couponCode: 'extra50' })).json();
    expect(o.coupon).toMatchObject({ code: 'EXTRA50', bonusPaise: null });
    // Not used up yet: a second booking with the same code is refused while the first is open.
    expect((await post('coupons/check', { segment: 'Household', code: 'EXTRA50' })).statusCode).toBe(400);
    const { offerId } = await pickup(o.id, false);
    const vendorView = (await vget('pickups')).json();
    expect(JSON.stringify(vendorView)).toContain('"bonusPaise":5000');
    expect((await get(`orders/${o.id}`)).json().coupon).toMatchObject({ bonusPaise: 5000, earned: null });
    expect((await pool.query('select count(*)::int as n from customer_coupon_redemptions')).rows[0].n).toBe(0);
    const pin = (await get('me')).json().pin;
    await vpost(`pickups/${offerId}/paid`, { location: { lat: 28.5, lng: 77.0, accuracyM: 10, at: new Date().toISOString() }, pin });
    const done = (await get(`orders/${o.id}`)).json();
    expect(done).toMatchObject({ status: 'completed', totalPaise: 7500, receivesPaise: 12500, coupon: { bonusPaise: 5000, earned: true } });
    // One use per customer.
    expect((await post('coupons/check', { segment: 'Household', code: 'EXTRA50' })).statusCode).toBe(400);
    // Logged on the vendor and on the customer.
    const vtx = (await ok('vendors.transactions', 'A', P)).rows.filter((r: any) => r.kind === 'customer_bonus');
    expect(vtx).toHaveLength(1);
    expect(vtx[0]).toMatchObject({ amountPaise: 5000, orderId: o.id });
    const cid = (await pool.query(`select id from customers where phone like '%9833333333%' and segment = 'Household'`)).rows[0]?.id ?? (await pool.query(`select id from customers where segment='Household' order by joined_at desc limit 1`)).rows[0].id;
    const ctx = (await ok('customers.transactions', cid, P)).rows.map((r: any) => r.kind).sort();
    expect(ctx).toEqual(['bonus_earned', 'coupon_applied']);
    const list = await ok('customerCoupons.list');
    expect(list[0]).toMatchObject({ used: 1, inUse: 0 });
    expect(await ok('customerCoupons.uses', 'cc1')).toHaveLength(1);
    // The numbers cannot be changed once used.
    expect((await rpc('customerCoupons.save', coupon({ bonusPaise: 9000 }))).statusCode).toBe(400);
  });

  it('a bonus the scrap does not earn is not used up', async () => {
    const addr = await setup();
    await ok('customerCoupons.save', coupon({ categoryIds: ['plastic'] })); // the pickup has no plastic
    const o = (await book(addr, { couponCode: 'EXTRA50' })).json();
    await pickup(o.id);
    expect((await get(`orders/${o.id}`)).json()).toMatchObject({ status: 'completed', receivesPaise: 7500, coupon: { bonusPaise: 0, earned: false } });
    expect((await pool.query('select count(*)::int as n from customer_coupon_redemptions')).rows[0].n).toBe(0);
    expect((await pool.query(`select kind from customer_transactions order by id`)).rows.map((r) => r.kind)).toEqual(['coupon_applied', 'coupon_not_earned']);
    expect((await ok('vendors.transactions', 'A', P)).rows.filter((r: any) => r.kind === 'customer_bonus')).toHaveLength(0);
    expect((await post('coupons/check', { segment: 'Household', code: 'EXTRA50' })).statusCode).toBe(200); // still usable
  });

  it('a minimum scrap value is respected, a cancelled pickup frees the coupon, and an off or full coupon is refused', async () => {
    const addr = await setup();
    await ok('customerCoupons.save', coupon({ minValuePaise: 20000 }));
    const o = (await book(addr, { couponCode: 'EXTRA50' })).json();
    await pickup(o.id);
    expect((await get(`orders/${o.id}`)).json().coupon).toMatchObject({ bonusPaise: 0, earned: false });
    await ok('customerCoupons.save', coupon({ id: 'cc2', code: 'SECOND10', maxUses: 1 }));
    const o2 = (await book(addr, { couponCode: 'SECOND10' })).json();
    await post(`orders/${o2.id}/cancel`, { reason: 'changed_mind' });
    expect((await post('coupons/check', { segment: 'Household', code: 'SECOND10' })).statusCode).toBe(200);
    await ok('customerCoupons.save', coupon({ id: 'cc2', code: 'SECOND10', maxUses: 1, active: false }));
    expect((await post('coupons/check', { segment: 'Household', code: 'SECOND10' })).statusCode).toBe(400);
    expect((await book(addr, { couponCode: 'SECOND10' })).statusCode).toBe(400);
  });

  it('checks the coupon form', async () => {
    expect((await rpc('customerCoupons.save', coupon({ code: 'x' }))).statusCode).toBe(400);
    expect((await rpc('customerCoupons.save', coupon({ bonusPaise: 0 }))).statusCode).toBe(400);
    expect((await rpc('customerCoupons.save', coupon({ categoryIds: ['nope'] }))).statusCode).toBe(400);
    await ok('customerCoupons.save', coupon());
    expect((await rpc('customerCoupons.save', coupon({ id: 'other' }))).statusCode).toBe(400); // same code
  });
});

describe('extending a subscription', () => {
  it('adds days to a running plan, restarts a lapsed one, refuses a trial, and logs each as a transaction', async () => {
    await addVendor('A', { sub: 'Active' });
    const before = (await pool.query(`select plan_ends from vendors where id = 'A'`)).rows[0].plan_ends as Date;
    await ok('plans.extendSubscription', 'A', 30, 'Goodwill after downtime');
    const after = (await pool.query(`select plan_ends, sub from vendors where id = 'A'`)).rows[0];
    expect(Math.round((+after.plan_ends - +before) / 86400000)).toBe(30);
    await pool.query(`update vendors set sub = 'Expired', plan_ends = now() - interval '20 days' where id = 'A'`);
    await ok('plans.extendSubscription', 'A', 10, 'Paid by cash');
    const v = (await pool.query(`select plan_ends, sub from vendors where id = 'A'`)).rows[0];
    expect(v.sub).toBe('Active');
    expect(Math.round((+v.plan_ends - Date.now()) / 86400000)).toBe(10);
    const tx = (await ok('vendors.transactions', 'A', P)).rows.filter((r: any) => r.kind === 'plan_extended');
    expect(tx).toHaveLength(2);
    expect(tx[0].note).toContain('Paid by cash');
    await addVendor('T', { sub: 'Trial' });
    expect((await rpc('plans.extendSubscription', 'T', 5, 'x')).statusCode).toBe(400);
    expect((await rpc('plans.extendSubscription', 'A', 0, 'x')).statusCode).toBe(400);
    expect((await rpc('plans.extendSubscription', 'A', 5, ' ')).statusCode).toBe(400);
    // The trial button still works, and it is logged too.
    await pool.query(`update vendors set trial_started_at = now() where id = 'T'`);
    await ok('plans.extendTrial', 'T', 7, 'Slow KYC');
    expect((await ok('vendors.transactions', 'T', P)).rows.map((r: any) => r.kind)).toContain('trial_extended');
  });
});

describe('several plans, one per vendor', () => {
  const plans = () => pool.query(`insert into fee_plans (id, name, kind, period, price_paise, requirement) values
    ('m','Monthly','Subscription','Monthly',49900,'x'),('q','Quarterly','Subscription','Quarterly',129900,'x'),('h','Half-yearly','Subscription','Half-yearly',239900,'x'),('a','Annual','Subscription','Annual',449900,'x')`);
  it('each period buys the right number of months', async () => {
    const { settle } = await import('../src/payments.js'); const { tx } = await import('../src/db.js');
    await plans();
    for (const [plan, months] of [['m', 1], ['q', 3], ['h', 6], ['a', 12]] as const) {
      const vid = `V-${plan}`;
      await addVendor(vid, { sub: 'Expired' }); await pool.query(`update vendors set plan_ends = now() - interval '1 day' where id = $1`, [vid]);
      await pool.query(`insert into gateway_orders (id, token, vendor_id, plan_id, amount_paise, mode) values ($1,$1,$3,$2,100,'live')`, [`o-${plan}`, plan, vid]);
      await tx((db) => settle(db, `o-${plan}`, `pay-${plan}`));
      const ends = (await pool.query(`select plan_ends from vendors where id = $1`, [vid])).rows[0].plan_ends as Date;
      expect(Math.round((+ends - Date.now()) / 86400000 / 30.4)).toBe(months);
    }
  });
  it('a vendor cannot start a second plan while one is running', async () => {
    const { startCheckout } = await import('../src/payments.js'); const { config } = await import('../src/config.js');
    const t = config.razorpay.test, was = { ...t }; t.keyId = 'rzp_test_x'; t.keySecret = 's';
    try {
      await plans(); await addVendor('V1', { sub: 'Active' });
      const v = async () => (await pool.query(`select * from vendors where id = 'V1'`)).rows[0];
      await expect(startCheckout(await v(), 'a')).rejects.toMatchObject({ code: 'plan_running' });
      await expect(startCheckout(await v(), 'q')).rejects.toMatchObject({ code: 'plan_running' });
    } finally { Object.assign(t, was); }
  });
  it('a plan needs a valid period', async () => {
    expect((await rpc('plans.save', { id: 'x', name: 'Weekly', kind: 'Subscription', period: 'Weekly', pricePaise: 100, requirement: 'Optional', active: true })).statusCode).toBe(400);
    await ok('plans.save', { id: 'x', name: 'Quarterly', kind: 'Subscription', period: 'Quarterly', pricePaise: 100, requirement: 'Optional', active: true });
  });
});
