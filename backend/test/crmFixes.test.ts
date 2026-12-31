// Order search by mobile, admin KYC upload, the vendor transaction log and plan dates, rating filters, and editing customers.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildApp } from '../src/app.js';
import { signAccess } from '../src/appAuth.js';
import { pool, tx } from '../src/db.js';
import { settle } from '../src/payments.js';
import { phoneDigits } from '../src/rpc.js';
import { requiredDocs } from '../src/vendor/kycGaps.js';
import { sweepSubscriptions } from '../src/vendor/common.js';
import { settleSetupFee } from '../src/vendor/setupFee.js';
import { createOrder } from '../src/matching.js';
import { addVendor, reset } from './fixture.js';

let app: FastifyInstance, admin: string, ops: string, mkt: string;
const H = { 'x-requested-with': 'scrapwale-admin', 'content-type': 'application/json' };
const cookies = (r: any) => (r.cookies as { name: string; value: string }[]).map((c) => `${c.name}=${c.value}`).join('; ');
async function signIn(email: string) {
  const l = await app.inject({ method: 'POST', url: '/v1/admin/auth/login', headers: H, payload: { email, password: 'pw-pw-pw-pw' } });
  return cookies(await app.inject({ method: 'POST', url: '/v1/admin/auth/totp', headers: { ...H, cookie: cookies(l) }, payload: { email, code: '123456' } }));
}
const rpc = (cookie: string, name: string, ...args: unknown[]) => app.inject({ method: 'POST', url: `/v1/admin/rpc/${name}`, headers: { ...H, cookie }, payload: { args } });
const ok = async (name: string, ...args: unknown[]) => { const r = await rpc(admin, name, ...args); expect(r.statusCode, r.body).toBe(200); return r.json().result; };
const P = { page: 1, pageSize: 50 };
let n = 0;
const upload = (cookie: string, id: string, kind: string, body = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, ++n]), headers: Record<string, string> = {}) =>
  app.inject({ method: 'POST', url: `/v1/admin/vendors/${id}/kyc/${kind}`, headers: { ...H, 'content-type': 'image/jpeg', cookie, ...headers }, payload: body });
const days = (iso: string) => (+new Date(iso) - Date.now()) / 86400000;
const kinds = async (id: string) => (await ok('vendors.transactions', id, P)).rows.map((r: any) => r.kind);
const order = (id: string, cust: string, phone: string) => pool.query(
  `insert into orders (id, customer_id, customer, phone, segment, city, area, pincode, lat, lng, status, slot, estimate_paise) values ($1,$2,'Asha',$3,'Household','Delhi','Rohini','110085',28.5,77,'Completed','Today',1000)`, [id, cust, phone]);

beforeAll(async () => { app = await buildApp(); });
beforeEach(async () => { await reset(); admin = await signIn('admin@t.test'); ops = await signIn('ops@t.test'); mkt = await signIn('mkt@t.test'); });
afterAll(async () => { await app.close(); await pool.end(); });

describe('search by mobile number', () => {
  it('reads a typed number whatever the spaces and prefix', () => {
    for (const q of ['9876543210', '98765 43210', '+91 98765 43210', '919876543210', '09876543210']) expect(phoneDigits(q)).toBe('9876543210');
    expect(phoneDigits('9187')).toBe('9187');
    for (const q of ['SW-24103', 'Asha', '12']) expect(phoneDigits(q)).toBeNull();
  });
  it('finds orders by the number on the order and by the new number after a change', async () => {
    await order('SW-1', 'C1', '+91 90000 00001'); await order('SW-2', 'C2', '+91 90000 00002');
    const ids = async (q: string) => (await ok('orders.list', { ...P, q })).rows.map((o: any) => o.id);
    for (const q of ['9000000001', '+919000000001', '90000 00001', '0000001']) expect(await ids(q)).toEqual(['SW-1']);
    expect(await ids('SW-2')).toEqual(['SW-2']);
    await ok('customers.update', 'C1', { phone: '9111122222' });
    expect(await ids('9111122222')).toEqual(['SW-1']);
    expect(await ids('9000000001')).toEqual(['SW-1']);
    expect((await ok('customers.list', { ...P, q: '9111122222' })).total).toBe(1);
  });
});

describe('admin uploads KYC', () => {
  it('moves the vendor to Pending when the last file is in, and approval then starts the trial', async () => {
    await addVendor('V1', { kyc: 'Incomplete', sub: 'Trial' });
    await pool.query(`update vendors set plan_ends = null, phone = '+91 9811111111', vendor_type = 'Individual', upi_id = 'a@okbank' where id = 'V1'`);
    expect((await rpc(admin, 'plans.extendTrial', 'V1', 5, 'x')).statusCode).toBe(400);
    const need = requiredDocs('Individual');
    for (const k of need) {
      const r = await upload(admin, 'V1', k);
      expect(r.statusCode, r.body).toBe(200);
      expect(r.json().result.kyc).toBe(k === need.at(-1) ? 'Pending' : 'Incomplete');
    }
    let v = await ok('vendors.get', 'V1');
    expect(v.trialStartedAt).toBeUndefined(); expect(v.planEnds).toBeUndefined();
    expect(v.kycDocs.every((d: any) => d.uploadedBy === 'admin@t.test')).toBe(true);
    for (const d of v.kycDocs) await ok('vendors.reviewDoc', 'V1', d.id, true);
    await ok('vendors.decideKyc', 'V1', 'Approved', '');
    v = await ok('vendors.get', 'V1');
    expect(Math.abs(days(v.trialStartedAt))).toBeLessThan(0.01);
    expect(days(v.planEnds)).toBeCloseTo(30, 1);
    // Withdrawing and approving again does not give a second trial.
    await ok('vendors.decideKyc', 'V1', 'Rejected', 'expired papers'); await ok('vendors.decideKyc', 'V1', 'Approved', '');
    expect((await ok('vendors.get', 'V1')).trialStartedAt).toBe(v.trialStartedAt);
    expect(await kinds('V1')).toEqual(['trial_started']);
  });
  it('replaces a file, becomes the app user\'s newest upload, and is refused without permission, header or a real file', async () => {
    await addVendor('V1', { kyc: 'Pending' });
    await pool.query(`update vendors set phone = '+91 9811111111' where id = 'V1'`);
    await pool.query(`insert into users (id, phone) values ('U1','919811111111')`);
    await upload(admin, 'V1', 'selfie'); await upload(admin, 'V1', 'selfie');
    expect((await ok('vendors.get', 'V1')).kycDocs.length).toBe(1);
    expect((await ok('vendors.get', 'V1')).kycGaps.unsent).toEqual([]);
    expect((await upload(mkt, 'V1', 'selfie')).statusCode).toBe(403);
    expect((await upload(admin, 'V1', 'selfie', undefined, { 'x-requested-with': 'no' })).statusCode).toBe(403);
    expect((await upload('', 'V1', 'selfie')).statusCode).toBe(401);
    expect((await upload(admin, 'V1', 'passport')).statusCode).toBe(400);
    expect((await upload(admin, 'V1', 'selfie', Buffer.from('<script>'))).statusCode).toBe(400);
    expect((await upload(admin, 'NOPE', 'selfie')).statusCode).toBe(404);
  });
});

describe('vendor transactions and plan dates', () => {
  const plan = () => pool.query(`insert into fee_plans (id, name, kind, period, price_paise, requirement) values ('m','Monthly','Subscription','Monthly',49900,'x') on conflict do nothing`);
  const pay = async (o: string, p: string) => { await pool.query(`insert into gateway_orders (id, token, vendor_id, plan_id, amount_paise, mode) values ($1,$1,'V1','m',49900,'live')`, [o]); await tx((db) => settle(db, o, p)); };
  it('logs payments with invoice and period; an early renewal keeps the start date', async () => {
    await addVendor('V1', { sub: 'Trial' }); await plan();
    await pay('o1', 'pay_1');
    const a = await ok('vendors.get', 'V1');
    expect(a.sub).toBe('Active'); expect(Math.abs(days(a.planStartedAt))).toBeLessThan(0.01);
    await pay('o2', 'pay_2'); await tx((db) => settle(db, 'o2', 'pay_2'));
    const b = await ok('vendors.get', 'V1');
    expect(b.planStartedAt).toBe(a.planStartedAt);
    const log = (await ok('vendors.transactions', 'V1', P)).rows;
    expect(log.length).toBe(2);
    expect(log[0]).toMatchObject({ kind: 'plan_paid', plan: 'Monthly', amountPaise: 49900, paymentId: 'pay_2', startsAt: a.planEnds, endsAt: b.planEnds });
    expect(log[0].invoice).toMatch(/^SW\//);
    await ok('payments.refund', 'pay_2', 'asked for it');
    expect(await kinds('V1')).toEqual(['refund', 'plan_paid', 'plan_paid']);
    expect((await ok('vendors.transactions', 'V1', { ...P, filters: { kind: 'refund' } })).total).toBe(1);
  });
  it('logs setup fee, waiver, coupon, extension and plan change', async () => {
    await addVendor('V1', { sub: 'Trial' }); await addVendor('V2'); await plan();
    await pool.query(`insert into fee_plans (id, name, kind, period, price_paise, requirement) values ('a','Annual','Subscription','Annual',499900,'x')`);
    await pool.query(`insert into setup_fee_orders (id, token, vendor_id, amount_paise, mode) values ('f1','f1','V1',50000,'test')`);
    await tx((db) => settleSetupFee(db, 'f1', 'pay_f')); await ok('vendors.waiveSetupFee', 'V2');
    await ok('coupons.save', { id: 'c1', code: 'FREE10', freeDays: 10, maxUses: 5, active: true, note: '' }); await ok('coupons.redeemFor', 'c1', 'V1');
    await ok('plans.extendTrial', 'V1', 5, 'help'); await ok('plans.changeVendorPlan', 'V1', 'a', 'asked');
    expect(await kinds('V1')).toEqual(['plan_changed', 'trial_extended', 'coupon', 'setup_fee_paid']);
    expect(await kinds('V2')).toEqual(['setup_fee_waived']);
    expect((await rpc(ops, 'vendors.transactions', 'V1', P)).statusCode).toBe(403);
  });
  it('opening a vendor whose plan ran out shows the true state, and each step is logged once', async () => {
    await addVendor('V1', { sub: 'Trial' });
    await pool.query(`update vendors set trial_started_at = now() - interval '31 days', plan_ends = now() - interval '1 day'`);
    expect((await ok('vendors.get', 'V1')).sub).toBe('Grace');
    await pool.query(`update vendors set plan_ends = now() - interval '9 days'`);
    await sweepSubscriptions(pool); await sweepSubscriptions(pool);
    expect(await ok('vendors.get', 'V1')).toMatchObject({ sub: 'Expired', online: false });
    const log = (await ok('vendors.transactions', 'V1', P)).rows;
    expect(log.map((r: any) => [r.kind, r.plan])).toEqual([['plan_expired', 'Trial'], ['plan_grace', 'Trial']]);
  });
  it('logs a failed payment from the webhook once and changes nothing else', async () => {
    await addVendor('V1', { sub: 'Trial' }); await plan();
    await pool.query(`insert into gateway_orders (id, token, vendor_id, plan_id, amount_paise, mode) values ('o1','o1','V1','m',49900,'test')`);
    await ok('razorpay.setKeys', 'test', { webhookSecret: 'hook-secret-1234567890' });
    const raw = JSON.stringify({ event: 'payment.failed', payload: { payment: { entity: { id: 'pay_x', order_id: 'o1', error_description: 'Card declined' } } } });
    const send = (sig: string) => app.inject({ method: 'POST', url: '/v1/webhooks/razorpay', headers: { 'content-type': 'application/json', 'x-razorpay-signature': sig }, payload: raw });
    const good = createHmac('sha256', 'hook-secret-1234567890').update(raw).digest('hex');
    expect((await send('bad')).statusCode).toBe(403);
    expect((await send(good)).statusCode).toBe(200); expect((await send(good)).statusCode).toBe(200);
    const log = (await ok('vendors.transactions', 'V1', P)).rows;
    expect(log.length).toBe(1);
    expect(log[0]).toMatchObject({ kind: 'payment_failed', paymentId: 'pay_x', note: 'Card declined' });
    expect((await ok('vendors.get', 'V1')).sub).toBe('Trial');
  });
  it('fills the log for vendors who were here before it', async () => {
    await addVendor('V1', { sub: 'Active' }); await addVendor('V2', { sub: 'Trial', kyc: 'Pending' });
    await pool.query(`insert into audit_log (actor, action, target, at) values ('a','KYC approved','V1', now() - interval '50 days'),('fin@t','Refund','p2, twice', now())`);
    await pool.query(`insert into payments values ('p1','V1','Shop V1','Monthly',49900,7612,'Captured','SW/1',now() - interval '20 days','UPI'),('p2','V1','Shop V1','Monthly',49900,7612,'Refunded','SW/2',now() - interval '10 days','UPI'),('p3','V1','Shop V1','Monthly',49900,7612,'Failed',null,now(),'UPI')`);
    const sql = readFileSync(join(import.meta.dirname, '..', 'migrations', '028_vendor_transactions.sql'), 'utf8');
    await pool.query(sql.slice(sql.indexOf('-- ---- Existing vendors'), sql.indexOf('-- Set when staff')));
    expect((await kinds('V1')).sort()).toEqual(['payment_failed', 'plan_paid', 'plan_paid', 'refund', 'trial_started']);
    const v = await ok('vendors.get', 'V1');
    expect(days(v.trialStartedAt)).toBeCloseTo(-50, 1); expect(days(v.planStartedAt)).toBeCloseTo(-20, 1);
    expect((await ok('vendors.get', 'V2')).trialStartedAt).toBeUndefined();
  });
});

describe('ratings', () => {
  beforeEach(async () => {
    await addVendor('V1'); await addVendor('V2'); await order('SW-1', 'C1', '+91 90000 00001'); await order('SW-2', 'C2', '+91 90000 00002');
    await pool.query(`insert into ratings (id, order_id, direction, from_name, about_name, vendor_id, stars, at) values ('R1','SW-1','Customer to vendor','Asha','Shop V1','V1',5,now()),('R2','SW-2','Customer to vendor','Firm','Shop V1','V1',2,now()),('R3','SW-2','Vendor to customer','Shop V2','Firm','V2',4,now())`);
  });
  const ids = async (filters: Record<string, string>, extra = {}) => (await ok('ratings.list', { ...P, filters, ...extra })).rows.map((r: any) => r.id).sort();
  it('filters by stars (this used to fail), vendor and customer, together or alone', async () => {
    expect(await ids({ stars: '5' })).toEqual(['R1']);
    expect(await ids({ vendorId: 'V1' })).toEqual(['R1', 'R2']);
    expect(await ids({ customerId: 'C2' })).toEqual(['R2', 'R3']);
    expect(await ids({ vendorId: 'V1', customerId: 'C2', stars: '2', status: 'Visible', direction: 'Customer to vendor' })).toEqual(['R2']);
    expect(await ids({ vendorId: '', customerId: '' }, { sort: { key: 'stars', dir: 'asc' }, q: 'SW-' })).toEqual(['R1', 'R2', 'R3']);
    expect((await ok('ratings.counts', { vendorId: 'V1', customerId: '' })).all).toBe(2);
    expect((await ok('ratings.counts')).all).toBe(3);
  });
  it('finds people by name, ID or phone for the filter boxes', async () => {
    expect((await ok('ratings.people', 'vendor', '')).map((x: any) => [x.id, x.name, x.ratings])).toEqual([['V1', 'Shop V1', 2], ['V2', 'Shop V2', 1]]);
    expect((await ok('ratings.people', 'customer', '9000000002')).map((x: any) => x.id)).toEqual(['C2']);
    expect((await ok('ratings.people', 'customer', 'ash')).map((x: any) => x.id)).toEqual(['C1']);
    expect((await rpc(mkt, 'ratings.people', 'vendor', '')).statusCode).toBe(403);
  });
});

describe('editing a customer', () => {
  it('changes details, moves the sign-in number for both profiles, and signs the person out', async () => {
    await pool.query(`insert into users (id, phone) values ('U1','919000000001')`);
    await pool.query(`update customers set user_id = 'U1' where id = 'C1'`);
    await pool.query(`insert into customers (id, name, phone, segment, city, user_id) values ('C3','Asha Ltd','+91 90000 00001','Industry','Delhi','U1')`);
    await pool.query(`insert into refresh_tokens (id, user_id, app, token_hash, expires_at) values ('T1','U1','customer','h',now() + interval '9 days')`);
    await order('SW-1', 'C3', '+91 90000 00001'); await order('SW-2', 'C1', '+91 90000 00001'); await pool.query(`update orders set status = 'Searching' where id = 'SW-1'`);
    await ok('customers.update', 'C1', { name: 'Asha Rao', phone: '9111122222' });
    expect((await pool.query('select id, name, phone from customers where user_id = $1 order by id', ['U1'])).rows).toEqual([{ id: 'C1', name: 'Asha Rao', phone: '+91 91111 22222' }, { id: 'C3', name: 'Asha Ltd', phone: '+91 91111 22222' }]);
    expect((await pool.query(`select phone from users where id = 'U1'`)).rows[0].phone).toBe('919111122222');
    expect((await pool.query(`select revoked_at from refresh_tokens`)).rows[0].revoked_at).not.toBeNull();
    expect((await pool.query('select phone from orders order by id')).rows.map((r) => r.phone)).toEqual(['+91 91111 22222', '+91 90000 00001']);
    const log = (await pool.query(`select target from audit_log where action = 'Customer details edited'`)).rows[0].target;
    expect(log).toContain('name: Asha to Asha Rao'); expect(log).not.toContain('91111');
  });
  it('refuses taken numbers, bad values and roles without the permission', async () => {
    await addVendor('V1'); await pool.query(`update vendors set phone = '+91 9811111111'`);
    const code = async (patch: object, who = admin) => (await rpc(who, 'customers.update', 'C1', patch)).statusCode;
    for (const p of [{ phone: '9811111111' }, { phone: '9000000002' }, { phone: '12345' }, { name: ' ' }, { city: 'Nowhere' }, { status: 'Suspended' }, {}]) expect(await code(p), JSON.stringify(p)).toBe(400);
    expect(await code({ name: 'New' }, ops)).toBe(403);
  });
});

describe('blocking a customer', () => {
  it('stops both profiles and the sign-in, needs a reason, and can be undone', async () => {
    await pool.query(`insert into users (id, phone) values ('U1','919000000001')`);
    await pool.query(`update customers set user_id = 'U1' where id = 'C1'`);
    await pool.query(`insert into customers (id, name, phone, segment, city, user_id) values ('C3','Asha Ltd','+91 90000 00001','Industry','Delhi','U1')`);
    await pool.query(`insert into refresh_tokens (id, user_id, app, token_hash, expires_at) values ('T1','U1','customer','h',now() + interval '9 days')`);
    await order('SW-1', 'C3', '+91 90000 00001'); await pool.query(`update orders set status = 'Searching'`);
    const auth = { authorization: `Bearer ${signAccess({ userId: 'U1', phone: '919000000001', app: 'customer' })}` };
    const book = () => app.inject({ method: 'POST', url: '/v1/customer/orders', headers: auth, payload: { segment: 'Household', addressId: 'x', items: [{ subtypeId: 'iron', kg: 1 }] } });
    expect((await rpc(admin, 'customers.setBlocked', 'C1', true, ' ')).statusCode).toBe(400);
    expect((await rpc(ops, 'customers.setBlocked', 'C1', true, 'x')).statusCode).toBe(403);
    expect((await rpc(admin, 'customers.setBlocked', 'C1', false)).statusCode).toBe(400);
    expect(await ok('customers.setBlocked', 'C1', true, 'Abusive calls')).toEqual({ openOrders: 1 });
    const list = await ok('customers.list', { ...P, filters: { status: 'Suspended' } });
    expect(list.rows.map((c: any) => [c.id, c.blockedReason, c.blockedBy]).sort()).toEqual([['C1', 'Abusive calls', expect.any(String)], ['C3', 'Abusive calls', expect.any(String)]]);
    expect((await pool.query(`select status from users where id = 'U1'`)).rows[0].status).toBe('Blocked');
    expect((await pool.query('select revoked_at from refresh_tokens')).rows[0].revoked_at).not.toBeNull();
    expect((await book()).json().code).toBe('suspended'); // even while the old sign-in is still valid
    await ok('customers.setBlocked', 'C3', false);
    expect((await pool.query('select distinct status, blocked_reason from customers')).rows).toEqual([{ status: 'Active', blocked_reason: null }]);
    expect((await pool.query(`select status from users where id = 'U1'`)).rows[0].status).toBe('Active');
    expect((await book()).json().code).not.toBe('suspended');
  });
});

describe('pickup charge in the CRM', () => {
  it('saves the rule, shows it to the customer app, and re-applies it when a review corrects the weights', async () => {
    for (const bad of ['-1', '1.5', 'abc']) expect((await rpc(admin, 'settings.save', { min_order_value: bad })).statusCode).toBe(400);
    await ok('settings.save', { min_order_value: '100', pickup_charge: '30', other_charge: '', other_charge_label: ' Loading ' });
    await pool.query(`insert into users (id, phone) values ('U1','919000000001')`);
    const auth = { authorization: `Bearer ${signAccess({ userId: 'U1', phone: '919000000001', app: 'customer' })}` };
    expect((await app.inject({ method: 'GET', url: '/v1/customer/catalog?segment=Household', headers: auth })).json().charges).toEqual({ minOrderPaise: 10000, pickupPaise: 3000, otherPaise: 0, otherLabel: 'Loading' });
    await addVendor('V1');
    const id = await tx((db) => createOrder(db, { customerId: 'C1', pincode: '110085', lat: 28.5, lng: 77.0, items: [{ subtypeId: 'iron', estKg: 5 }] }));
    expect((await ok('orders.get', id)).charges).toMatchObject({ valuePaise: 5000, pickupPaise: 3000 });
    const a = (await pool.query(`update order_assignments set status = 'Accepted' where order_id = $1 returning id`, [id])).rows[0].id;
    await pool.query(`insert into vendor_trips (assignment_id, stage, total_paise) values ($1,'done',12000)`, [a]);
    await pool.query(`update orders set status = 'Disputed', total_paise = 12000 where id = $1`, [id]);
    await ok('orders.resolveDispute', id, 'Set corrected weights', 'reweighed', [{ actualKg: 8, ratePaise: 1000 }]);
    expect(await ok('orders.get', id)).toMatchObject({ status: 'Completed', totalPaise: 5000, charges: { valuePaise: 8000, pickupPaise: 3000 } });
    expect((await pool.query('select total_paise, pickup_charge_paise from vendor_trips')).rows[0]).toEqual({ total_paise: 5000, pickup_charge_paise: 3000 });
  });
});
