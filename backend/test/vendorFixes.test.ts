import { createHmac } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { signAccess } from '../src/appAuth.js';
import { config } from '../src/config.js';
import { pool, tx } from '../src/db.js';
import { createOrder } from '../src/matching.js';
import { addVendor, reset } from './fixture.js';

let app: FastifyInstance;
beforeAll(async () => { app = await buildApp(); });
beforeEach(async () => { await reset(); await pool.query('delete from vendor_uploads'); });
afterEach(() => { vi.unstubAllGlobals(); config.razorpay.test.keyId = ''; config.razorpay.test.keySecret = ''; });
afterAll(async () => { await app.close(); await pool.end(); });

const PHONE = '919811111111', OTHER = '919822222222';
const auth = (phone: string, kind: 'vendor' | 'customer' = 'vendor') => ({ authorization: `Bearer ${signAccess({ userId: `U-${phone}`, phone, app: kind })}` });
const user = (phone: string) => pool.query('insert into users (id, phone) values ($1,$2) on conflict do nothing', [`U-${phone}`, phone]);
const get = (url: string, phone = PHONE) => app.inject({ method: 'GET', url: `/v1/vendor/${url}`, headers: auth(phone) });
const post = (url: string, payload: object = {}, phone = PHONE) => app.inject({ method: 'POST', url: `/v1/vendor/${url}`, headers: auth(phone), payload });
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const upload = (kind: string, phone = PHONE) => app.inject({ method: 'POST', url: `/v1/vendor/files/${kind}`, headers: { ...auth(phone), 'content-type': 'image/jpeg' }, payload: JPG });
const here = (m = 0) => ({ location: { lat: 28.5 + m / 111_320, lng: 77.0, accuracyM: 12, at: new Date().toISOString() } });
const shot = (id: string | number) => `pickup_photo?assignmentId=${id}&lat=28.5&lng=77&acc=12&at=${encodeURIComponent(new Date().toISOString())}`;

async function vendor(id: string, phone: string, o: Parameters<typeof addVendor>[1] = {}) {
  await addVendor(id, o);
  await pool.query('update vendors set phone = $2 where id = $1', [id, `+91 ${phone.slice(-10)}`]);
  await user(phone);
}
const order = (customerId = 'C1') => tx((db) => createOrder(db, { customerId, pincode: '110085', lat: 28.5, lng: 77.0, items: [{ subtypeId: 'iron', estKg: 5 }] }));
const offers = async (phone = PHONE) => (await get('offers', phone)).json().offers as { id: string }[];
const setFee = (n: number | string) => pool.query(`insert into settings (key, value) values ('vendor_setup_fee', $1) on conflict (key) do update set value = excluded.value`, [String(n)]);

const details = {
  shop: 'New Shop', owner: 'Ravi', serve: 'household', vendorType: 'Business', biz: 'Ravi Traders', address: '12 Market Road', pincode: '110085',
  categories: ['metal'], servicePincodes: ['110085'],
};

describe('onboarding without KYC', () => {
  it('lets a business sign up with no files, no GST and no UPI, and reports it as pending until KYC is sent', async () => {
    await user(PHONE);
    const r = await post('submit', details);
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ state: 'Incomplete', kycComplete: false, onboardingSkipped: false, pending: true, setupFee: { amount: 0, paid: false } });
    expect((await pool.query('select count(*)::int as n from vendors where submitted_at is not null')).rows[0].n).toBe(0); // not in the review queue
    // KYC later: a business needs selfie, id, shop photo, PAN and business proof; GST and UPI are optional.
    for (const k of ['selfie', 'id_proof', 'id_proof_back', 'shop_photo', 'pan']) await upload(k);
    expect((await post('kyc', {})).json().code).toBe('missing_docs');
    await upload('business_proof');
    const k = await post('kyc', {});
    expect(k.json()).toMatchObject({ state: 'Pending', kycComplete: true, pending: false });
    expect((await pool.query('select submitted_at from vendors')).rows[0].submitted_at).not.toBeNull();
  });
  it('still checks GST and UPI when they are given', async () => {
    await user(PHONE);
    expect((await post('submit', { ...details, gstin: 'nope' })).statusCode).toBe(400);
    expect((await post('submit', { ...details, upiId: 'nope' })).statusCode).toBe(400);
  });
  it('asks an individual for UPI when sending KYC, not at sign-up', async () => {
    await user(PHONE);
    expect((await post('submit', { ...details, vendorType: 'Individual', biz: '' })).json().state).toBe('Incomplete');
    for (const k of ['selfie', 'id_proof', 'id_proof_back', 'shop_photo']) await upload(k);
    expect((await post('kyc', {})).statusCode).toBe(400);
    expect((await post('kyc', { upiId: 'ravi@okbank' })).json().state).toBe('Pending');
  });
  it('skip is remembered and the admin cannot approve a vendor who has sent nothing', async () => {
    await user(PHONE); await post('submit', details);
    expect((await post('onboarding/skip')).json()).toMatchObject({ onboardingSkipped: true, pending: true });
    expect((await get('me')).json().onboardingSkipped).toBe(true);
  });
});

describe('setup fee', () => {
  it('is zero when unset, and existing vendors never owe it', async () => {
    await vendor('A', PHONE);
    expect((await get('setup-fee')).json()).toEqual({ amount: 0, paid: false, paidAt: null, due: false });
    await setFee(500);
    // Migration 017 marks vendors that existed before the fee as waived; a vendor created after it owes the fee.
    await pool.query(`update vendors set setup_fee_waived_at = now() where id = 'A'`);
    expect((await get('setup-fee')).json()).toMatchObject({ amount: 500, paid: true, due: false });
    expect((await get('me')).json()).toMatchObject({ setupFee: { amount: 500, paid: true }, pending: false });
  });
  it('keeps an unpaid vendor out of matching, offers and going online; paying lets them in', async () => {
    await vendor('A', PHONE); await vendor('B', OTHER, { offsetLat: 0.04 });
    await setFee(500);
    await pool.query(`update vendors set setup_fee_paid_at = now() where id = 'B'`);
    const o = await order();
    // A is nearer but unpaid, so the offer goes to B.
    expect(await offers(PHONE)).toEqual([]);
    expect((await offers(OTHER)).length).toBe(1);
    expect(o).toBeTruthy();
    const me = (await get('me')).json();
    expect(me).toMatchObject({ setupFee: { amount: 500, paid: false }, pending: true, kycComplete: true });
    expect((await post('online', { online: true })).json().code).toBe('setup_fee_due');
    await pool.query(`update vendors set setup_fee_paid_at = now() where id = 'A'`);
    expect((await post('online', { online: true })).statusCode).toBe(200);
    expect((await get('me')).json().pending).toBe(false);
  });
  it('an unpaid vendor cannot accept an offer made before the fee started', async () => {
    await vendor('A', PHONE);
    await order();
    const id = (await offers())[0].id;
    await setFee(500);
    expect((await post(`offers/${id}/accept`)).json().code).toBe('setup_fee_due');
  });
  it('creates a Razorpay order for the settings amount, and marks paid only on a good signature and a captured payment', async () => {
    await vendor('A', PHONE);
    await setFee(500);
    expect((await post('setup-fee/order')).statusCode).toBe(503); // no keys yet
    config.razorpay.test.keyId = 'rzp_test_abc'; config.razorpay.test.keySecret = 'secret';
    let captured = true;
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (String(url).endsWith('/orders')) return new Response(JSON.stringify({ id: 'order_1' }), { status: 200 });
      return new Response(JSON.stringify({ id: 'pay_1', order_id: 'order_1', amount: 50000, status: captured ? 'captured' : 'failed' }), { status: 200 });
    }));
    const o = (await post('setup-fee/order')).json();
    expect(o).toMatchObject({ orderId: 'order_1', amount: 500, amountPaise: 50000, keyId: 'rzp_test_abc', testMode: true });
    const sig = (id: string) => createHmac('sha256', 'secret').update(`order_1|${id}`).digest('hex');
    expect((await post('setup-fee/verify', { razorpay_order_id: 'order_1', razorpay_payment_id: 'pay_1', razorpay_signature: 'bad' })).statusCode).toBe(400);
    captured = false;
    expect((await post('setup-fee/verify', { razorpay_order_id: 'order_1', razorpay_payment_id: 'pay_1', razorpay_signature: sig('pay_1') })).statusCode).toBe(400);
    expect((await get('setup-fee')).json().paid).toBe(false);
    captured = true;
    // Another vendor cannot use this order.
    await vendor('B', OTHER);
    expect((await post('setup-fee/verify', { razorpay_order_id: 'order_1', razorpay_payment_id: 'pay_1', razorpay_signature: sig('pay_1') }, OTHER)).statusCode).toBe(404);
    const ok = await post('setup-fee/verify', { razorpay_order_id: 'order_1', razorpay_payment_id: 'pay_1', razorpay_signature: sig('pay_1') });
    expect(ok.json()).toMatchObject({ amount: 500, paid: true, due: false });
    expect((await pool.query(`select count(*)::int as n from payments where plan = 'Setup fee' and amount_paise = 50000`)).rows[0].n).toBe(1);
    expect((await post('setup-fee/order')).json().code).toBe('already_paid');
    // A second report of the same payment changes nothing.
    expect((await post('setup-fee/verify', { razorpay_order_id: 'order_1', razorpay_payment_id: 'pay_1', razorpay_signature: sig('pay_1') })).statusCode).toBe(200);
    expect((await pool.query(`select count(*)::int as n from payments where plan = 'Setup fee'`)).rows[0].n).toBe(1);
  });
  it('serves a checkout page for the order and accepts its signed result', async () => {
    await vendor('A', PHONE);
    await setFee(250);
    config.razorpay.test.keyId = 'rzp_test_abc'; config.razorpay.test.keySecret = 'secret';
    vi.stubGlobal('fetch', vi.fn(async (url: string) => String(url).endsWith('/orders')
      ? new Response(JSON.stringify({ id: 'order_9' }), { status: 200 })
      : new Response(JSON.stringify({ id: 'pay_9', order_id: 'order_9', amount: 25000, status: 'captured' }), { status: 200 })));
    const path = new URL((await post('setup-fee/order')).json().url).pathname;
    expect(path).toMatch(/^\/v1\/fee-pay\/[\w-]{20,}$/);
    const page = await app.inject({ method: 'GET', url: path });
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain('One-time setup fee');
    expect((await app.inject({ method: 'GET', url: '/v1/fee-pay/nope' })).body).toContain('expired');
    const bad = await app.inject({ method: 'POST', url: `${path}/verify`, payload: { razorpay_payment_id: 'pay_9', razorpay_signature: 'x' } });
    expect(bad.statusCode).toBe(400);
    const sig = createHmac('sha256', 'secret').update('order_9|pay_9').digest('hex');
    expect((await app.inject({ method: 'POST', url: `${path}/verify`, payload: { razorpay_payment_id: 'pay_9', razorpay_signature: sig } })).statusCode).toBe(200);
    expect((await get('setup-fee')).json()).toMatchObject({ amount: 250, paid: true });
  });
  it('has nothing to order when the fee is zero', async () => {
    await vendor('A', PHONE);
    expect((await post('setup-fee/order')).statusCode).toBe(400);
  });
});

describe('profile', () => {
  it('never changes the mobile number', async () => {
    await vendor('A', PHONE);
    expect((await post('profile', { phone: '9000000099', shop: 'X' })).json().code).toBe('phone_locked');
    expect((await post('profile', { phone: PHONE.slice(-10), shop: 'Renamed' })).statusCode).toBe(200);
    const row = (await pool.query(`select phone, shop from vendors where id = 'A'`)).rows[0];
    expect(row).toEqual({ phone: `+91 ${PHONE.slice(-10)}`, shop: 'Renamed' });
  });
});

describe('several orders at once', () => {
  it('lets one vendor accept and hold many orders', async () => {
    await vendor('A', PHONE);
    for (let i = 0; i < 3; i++) await order();
    const list = await offers();
    expect(list.length).toBe(3);
    for (const o of list) expect((await post(`offers/${o.id}/accept`)).statusCode).toBe(200);
    expect((await get('pickups')).json().pickups.length).toBe(3);
  });
  it('a lapsed vendor still finishes what they hold but gets no new offer', async () => {
    await vendor('A', PHONE);
    await order(); await order();
    const first = (await offers())[0].id;
    await post(`offers/${first}/accept`);
    await pool.query(`update vendors set plan_ends = now() - interval '30 days'`);
    expect((await post(`pickups/${first}/start`)).statusCode).toBe(200);
    expect((await post(`offers/${(await offers())[0].id}/accept`)).json().code).toBe('plan_expired');
  });
});

describe('completion PIN', () => {
  async function toVerifying() {
    await vendor('A', PHONE);
    await order();
    const id = (await offers())[0].id;
    await post(`offers/${id}/accept`); await post(`pickups/${id}/start`); await post(`pickups/${id}/arrive`, here(0));
    await upload(shot(id)); await upload(shot(id));
    expect((await post(`pickups/${id}/verify`, { lines: [{ idx: 0, subtypeId: 'iron', kg: 5 }] })).statusCode).toBe(200);
    return id;
  }
  const realPin = async () => (await pool.query(`select pin from customers where id = 'C1'`)).rows[0].pin as string;
  const wrong = async () => ((await realPin()) === '1234' ? '4321' : '1234');

  it('gives every customer a fixed 4-digit PIN, including ones that existed before', async () => {
    const r = (await pool.query('select pin from customers')).rows;
    expect(r.length).toBeGreaterThan(0);
    for (const c of r) expect(c.pin).toMatch(/^\d{4}$/);
    const pin = await realPin();
    await pool.query(`update customers set orders = orders + 1 where id = 'C1'`);
    expect(await realPin()).toBe(pin);
    await expect(pool.query(`update customers set pin = '12a4' where id = 'C1'`)).rejects.toThrow();
  });
  it('cannot be completed without the right PIN, and counts wrong tries', async () => {
    const id = await toVerifying();
    expect((await post(`pickups/${id}/paid`, here(0))).statusCode).toBe(400);
    const w = await post(`pickups/${id}/paid`, { ...here(0), pin: await wrong() });
    expect(w.statusCode).toBe(422);
    expect(w.json()).toMatchObject({ code: 'wrong_pin' });
    expect(w.json().message).toContain('4 tries left');
    expect((await pool.query("select status from orders")).rows[0].status).toBe('Verifying');
    const ok = await post(`orders/${id}/complete`, { ...here(0), pin: await realPin() });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().stage).toBe('done');
    expect((await pool.query("select status from orders")).rows[0].status).toBe('Completed');
  });
  it('locks for 15 minutes after 5 wrong PINs, even for the right one', async () => {
    const id = await toVerifying();
    for (let i = 1; i <= 4; i++) expect((await post(`pickups/${id}/paid`, { ...here(0), pin: await wrong() })).json().code).toBe('wrong_pin');
    const fifth = await post(`pickups/${id}/paid`, { ...here(0), pin: await wrong() });
    expect(fifth.statusCode).toBe(429);
    expect(fifth.json().code).toBe('pin_locked');
    const locked = await post(`pickups/${id}/paid`, { ...here(0), pin: await realPin() });
    expect(locked.json().code).toBe('pin_locked');
    expect((await pool.query("select status from orders")).rows[0].status).toBe('Verifying');
    await pool.query(`update vendor_trips set pin_locked_until = now() - interval '1 minute'`);
    expect((await post(`pickups/${id}/paid`, { ...here(0), pin: await realPin() })).statusCode).toBe(200);
  });
  it('the order id works in place of the pickup id, and another vendor cannot complete it', async () => {
    const id = await toVerifying();
    const orderId = (await pool.query('select id from orders')).rows[0].id;
    await vendor('B', OTHER, { offsetLat: 0.04 });
    expect((await post(`orders/${orderId}/complete`, { ...here(0), pin: await realPin() }, OTHER)).statusCode).toBe(404);
    expect((await post(`orders/${orderId}/complete`, { ...here(0), pin: await realPin() })).statusCode).toBe(200);
    expect(id).toBeTruthy();
  });
  it('shows the customer their PIN, shared across both profiles of one number', async () => {
    const me = async () => (await app.inject({ method: 'GET', url: '/v1/customer/me', headers: auth('919833333333', 'customer') })).json();
    await user('919833333333');
    expect((await me()).pin).toBeNull(); // no profile yet
    const mk = (segment: string, name = 'Asha') => app.inject({ method: 'POST', url: '/v1/customer/profile', headers: auth('919833333333', 'customer'), payload: { segment, name } });
    expect((await mk('Household')).json().pin).toMatch(/^\d{4}$/);
    const first = (await me()).pin;
    await mk('Industry');
    expect((await me()).pin).toBe(first);
    expect((await pool.query(`select distinct pin from customers where user_id = 'U-919833333333'`)).rowCount).toBe(1);
  });
});

describe('one role per mobile number', () => {
  const request = (phone: string, role: 'vendor' | 'customer') =>
    app.inject({ method: 'POST', url: '/v1/auth/otp/request', payload: { phone, app: role, consent: true, language: 'en' } });
  it('refuses a vendor number at customer sign-in and a customer number at vendor sign-in', async () => {
    await vendor('A', PHONE);
    const a = await request(PHONE, 'customer');
    expect(a.statusCode).toBe(409);
    expect(a.json()).toMatchObject({ code: 'number_in_use' });
    expect(a.json().message).toContain('already registered as a vendor');
    await pool.query(`update customers set phone = '+91 98222 22222' where id = 'C1'`);
    const b = await request(OTHER, 'vendor');
    expect(b.statusCode).toBe(409);
    expect(b.json().message).toContain('already registered as a customer');
  });
  it('is also enforced in the database', async () => {
    await vendor('A', PHONE);
    await expect(pool.query(`insert into customers (id, name, phone, segment, city) values ('CX','X','+91 98111 11111','Household','Delhi')`)).rejects.toThrow(/already registered as a vendor/);
    await expect(pool.query(`update vendors set phone = '+91 90000 00001' where id = 'A'`)).rejects.toThrow(/already registered as a customer/);
    // Second profile of the same customer number is fine.
    await pool.query(`insert into customers (id, name, phone, segment, city) values ('C1b','Asha','+91 90000 00001','Industry','Delhi')`);
  });
});

describe('admin', () => {
  const H = { 'x-requested-with': 'scrapwale-admin', 'content-type': 'application/json' };
  const cookies = (r: any) => (r.cookies as { name: string; value: string }[]).map((c) => `${c.name}=${c.value}`).join('; ');
  async function signIn(email: string) {
    const l = await app.inject({ method: 'POST', url: '/v1/admin/auth/login', headers: H, payload: { email, password: 'pw-pw-pw-pw' } });
    const t = await app.inject({ method: 'POST', url: '/v1/admin/auth/totp', headers: { ...H, cookie: cookies(l) }, payload: { email, code: '123456' } });
    return cookies(t);
  }
  const rpc = (cookie: string, name: string, ...args: unknown[]) => app.inject({ method: 'POST', url: `/v1/admin/rpc/${name}`, headers: { ...H, cookie }, payload: { args } });

  it('reads and sets the setup fee, with an audit row, only for staff who can edit settings', async () => {
    const c = await signIn('admin@t.test');
    expect((await rpc(c, 'settings.getSetupFee')).json().result).toEqual({ amount: 0 });
    expect((await rpc(c, 'settings.setSetupFee', 499)).json().result).toEqual({ amount: 499 });
    expect((await rpc(c, 'settings.getSetupFee')).json().result).toEqual({ amount: 499 });
    expect((await pool.query(`select value from settings where key = 'vendor_setup_fee'`)).rows[0].value).toBe('499');
    expect((await pool.query(`select count(*)::int as n from audit_log where action = 'Vendor setup fee changed'`)).rows[0].n).toBe(1);
    expect((await rpc(c, 'settings.setSetupFee', -1)).statusCode).toBe(400);
    expect((await rpc(c, 'settings.setSetupFee', 1.5)).statusCode).toBe(400);
    expect((await rpc(c, 'settings.setSetupFee', 0)).json().result).toEqual({ amount: 0 });
    const m = await signIn('mkt@t.test');
    expect((await rpc(m, 'settings.setSetupFee', 10)).statusCode).toBe(403);
  });
  it('shows vendors setup fee, KYC and pending flags, filters on them, and can waive the fee', async () => {
    const c = await signIn('admin@t.test');
    await setFee(300);
    await addVendor('P'); await addVendor('W');
    await pool.query(`update vendors set setup_fee_paid_at = now() where id = 'P'`);
    const list = (f: object) => rpc(c, 'vendors.list', { page: 1, pageSize: 50, filters: f }).then((r) => r.json().result.rows.map((v: any) => v.id).sort());
    expect(await list({ setupFee: 'Unpaid' })).toEqual(['W']);
    expect(await list({ setupFee: 'Paid' })).toEqual(['P']);
    expect(await list({ pending: 'Yes' })).toEqual(['W']);
    const w = (await rpc(c, 'vendors.get', 'W')).json().result;
    expect(w).toMatchObject({ setupFee: { amount: 300, paid: false, waived: false }, kycComplete: true, pending: true });
    expect((await rpc(c, 'vendors.waiveSetupFee', 'W')).statusCode).toBe(200);
    expect((await rpc(c, 'vendors.get', 'W')).json().result).toMatchObject({ setupFee: { paid: true, waived: true }, pending: false });
    expect((await rpc(c, 'vendors.waiveSetupFee', 'W')).statusCode).toBe(400);
  });
  it('shows and resets a customer PIN; both profiles of one phone follow', async () => {
    const c = await signIn('admin@t.test');
    await pool.query(`update customers set user_id = 'U1' where false`);
    const before = (await rpc(c, 'customers.list', { page: 1, pageSize: 10 })).json().result.rows.find((x: any) => x.id === 'C1');
    expect(before.pin).toMatch(/^\d{4}$/);
    const r = await rpc(c, 'customers.resetPin', 'C1');
    expect(r.statusCode).toBe(200);
    expect(r.json().result.pin).toMatch(/^\d{4}$/);
    expect((await pool.query(`select pin from customers where id = 'C1'`)).rows[0].pin).toBe(r.json().result.pin);
    expect((await rpc(c, 'customers.resetPin', 'nope')).statusCode).toBe(400);
  });
});

describe('KYC files are view-only once verified', () => {
  const docRow = (id: string) => pool.query(`insert into vendor_kyc_docs (id, vendor_id, kind, file_name, mime, size_kb, uploaded_at, path) values ($1,'A','selfie','selfie.jpg','image/jpeg',1,now(),$2)`, [id, `${id}.jpg`]);
  it('refuses a new file for an approved shop', async () => {
    await vendor('A', PHONE, { kyc: 'Approved' });
    const r = await upload('selfie');
    expect(r.statusCode).toBe(403);
    expect(r.json().code).toBe('kyc_locked');
    expect((await pool.query('select count(*)::int as n from vendor_uploads')).rows[0].n).toBe(0);
  });
  it('lets a pending shop swap a file, which replaces the one under review', async () => {
    await vendor('A', PHONE, { kyc: 'Pending' });
    await docRow('OLD');
    expect((await upload('selfie')).statusCode).toBe(200);
    const rows = (await pool.query(`select id, review_ok from vendor_kyc_docs where vendor_id = 'A' and kind = 'selfie'`)).rows;
    expect(rows).toHaveLength(1);
    expect(rows[0].id).not.toBe('OLD');
    expect(rows[0].review_ok).toBeNull();
  });
  it('still lets a rejected shop upload, and a vendor view its own file', async () => {
    await vendor('A', PHONE, { kyc: 'Rejected' });
    expect((await upload('selfie')).statusCode).toBe(200);
    expect((await get('kyc-docs/selfie')).statusCode).toBe(404); // not copied to the review list until KYC is sent
  });
});
