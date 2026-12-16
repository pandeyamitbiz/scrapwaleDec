import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { signAccess } from '../src/appAuth.js';
import { pool, tx } from '../src/db.js';
import { releaseScheduled } from '../src/customer/index.js';
import { addVendor, reset } from './fixture.js';

let app: FastifyInstance;
beforeAll(async () => { app = await buildApp(); });
beforeEach(async () => { await reset(); await pool.query('delete from vendor_uploads'); });
afterAll(async () => { await app.close(); await pool.end(); });

const PHONE = '919833333333', OTHER = '919844444444';
const auth = (phone = PHONE, kind: 'vendor' | 'customer' = 'customer') => ({ authorization: `Bearer ${signAccess({ userId: `U-${phone}`, phone, app: kind })}` });
const user = (phone: string) => pool.query('insert into users (id, phone) values ($1,$2) on conflict do nothing', [`U-${phone}`, phone]);
const get = (url: string, phone = PHONE) => app.inject({ method: 'GET', url: `/v1/customer/${url}`, headers: auth(phone) });
const post = (url: string, payload: object = {}, phone = PHONE) => app.inject({ method: 'POST', url: `/v1/customer/${url}`, headers: auth(phone), payload });
const vget = (url: string, phone: string) => app.inject({ method: 'GET', url: `/v1/vendor/${url}`, headers: auth(phone, 'vendor') });
const vpost = (url: string, phone: string, payload: object = {}) => app.inject({ method: 'POST', url: `/v1/vendor/${url}`, headers: auth(phone, 'vendor'), payload });
const inHours = (h: number) => new Date(Date.now() + h * 3600_000).toISOString();

/** A signed-in customer with a Household profile and one saved address in a served pincode. */
async function household(phone = PHONE) {
  await user(phone);
  expect((await post('profile', { segment: 'Household', name: 'Asha Verma' }, phone)).statusCode).toBe(200);
  const a = await post('addresses', { segment: 'Household', label: 'Home', line: 'B-12, Gali 3', pincode: '110085' }, phone);
  expect(a.statusCode).toBe(200);
  return a.json().id as string;
}
const place = (addressId: string, extra: object = {}, phone = PHONE) =>
  post('orders', { segment: 'Household', addressId, items: [{ subtypeId: 'iron', kg: 5 }, { subtypeId: 'news', kg: 3 }], ...extra }, phone);

describe('access', () => {
  it('needs a customer token', async () => {
    expect((await app.inject({ method: 'GET', url: '/v1/customer/me' })).statusCode).toBe(401);
    expect((await app.inject({ method: 'GET', url: '/v1/customer/me', headers: auth(PHONE, 'vendor') })).statusCode).toBe(403);
  });
});

describe('profile and addresses', () => {
  it('creates the household profile once, then renames it', async () => {
    await user(PHONE);
    expect((await get('me')).json().profiles).toEqual([]);
    expect((await post('profile', { segment: 'Household', name: 'A' })).statusCode).toBe(400);
    await post('profile', { segment: 'Household', name: 'Asha Verma' });
    await post('profile', { segment: 'Household', name: 'Asha V' });
    const me = (await get('me')).json();
    expect(me.name).toBe('Asha V');
    expect(me.profiles).toHaveLength(1);
    expect((await pool.query('select phone from customers where user_id is not null')).rows[0].phone).toBe('+91 98333 33333');
  });
  it('keeps the first address as default, validates pincode, and moves the default on delete', async () => {
    await user(PHONE); await post('profile', { segment: 'Household', name: 'Asha Verma' });
    const add = (pincode: string, label = 'Home') => post('addresses', { segment: 'Household', label, line: 'Flat 4, Main Road', pincode });
    expect((await add('999999')).statusCode).toBe(422);
    const a = (await add('110085')).json(), b = (await add('110086', 'Work')).json();
    expect(a.isDefault).toBe(true); expect(b.isDefault).toBe(false); expect(a.area).toBe('Rohini 8');
    expect((await post(`addresses/${a.id}/delete`)).statusCode).toBe(200);
    const list = (await get('addresses')).json().addresses;
    expect(list.map((x: any) => [x.id, x.isDefault])).toEqual([[b.id, true]]);
    expect((await post(`addresses/${a.id}/delete`)).statusCode).toBe(404);
  });
  it('one customer cannot see or delete another one\'s address', async () => {
    const id = await household(); await household(OTHER);
    expect((await get('addresses', OTHER)).json().addresses).toHaveLength(1);
    expect((await post(`addresses/${id}/delete`, {}, OTHER)).statusCode).toBe(404);
  });
});

describe('catalog', () => {
  it('prices by pincode and hides items with no price', async () => {
    await pool.query(`insert into subtypes (id, category_id, name) values ('ghost','paper','Unpriced')`);
    await pool.query(`update prices set paise = 2800 where subtype_id = 'iron'`);
    const r = (await get('catalog?segment=Household&pincode=110085')).json();
    expect(r.served).toBe(true);
    const items = r.categories.flatMap((c: any) => c.items);
    expect(items.find((i: any) => i.id === 'iron')).toMatchObject({ lowPaise: 2800, highPaise: 2800 });
    expect(items.find((i: any) => i.id === 'ghost')).toBeUndefined();
    expect((await get('catalog?segment=Household&pincode=560001')).json()).toMatchObject({ served: false, categories: [] });
  });
});

describe('orders', () => {
  it('places an order at zone prices and offers it to the nearest vendor', async () => {
    await addVendor('A');
    const addr = await household();
    const r = await place(addr);
    expect(r.statusCode).toBe(200);
    const o = r.json();
    expect(o).toMatchObject({ status: 'searching', slot: null, estimatePaise: 8000, address: { label: 'Home', line: 'B-12, Gali 3', pincode: '110085' } });
    expect(o.lines.map((l: any) => [l.subtypeId, l.ratePaise])).toEqual([['iron', 1000], ['news', 1000]]);
    expect((await pool.query(`select status from order_assignments where order_id = $1`, [o.id])).rows[0].status).toBe('Offered');
  });
  it('gives the same order back when the app retries a request', async () => {
    const addr = await household();
    const a = (await place(addr, { requestId: 'r1' })).json(), b = (await place(addr, { requestId: 'r1' })).json();
    expect(b.id).toBe(a.id);
    expect((await pool.query('select count(*)::int as n from orders')).rows[0].n).toBe(1);
  });
  it('rejects bad input and other people\'s addresses', async () => {
    const addr = await household(); const other = await household(OTHER);
    expect((await place(other)).statusCode).toBe(400);
    expect((await post('orders', { segment: 'Household', addressId: addr, items: [] })).statusCode).toBe(400);
    expect((await post('orders', { segment: 'Household', addressId: addr, items: [{ subtypeId: 'iron', kg: 0 }] })).statusCode).toBe(400);
    expect((await post('orders', { segment: 'Household', addressId: addr, items: [{ subtypeId: 'nope', kg: 2 }] })).statusCode).toBe(400);
    expect((await place(addr, { slotAt: inHours(0.1), slotLabel: 'x' })).statusCode).toBe(400);
  });
  it('keeps Industry closed until the business is approved', async () => {
    const addr = await household();
    await post('profile', { segment: 'Industry' });
    const ia = (await post('addresses', { segment: 'Industry', label: 'Warehouse', line: 'Plot 9, Industrial Area', pincode: '110085' })).json().id;
    const order = () => post('orders', { segment: 'Industry', addressId: ia, items: [{ subtypeId: 'iron', kg: 200 }] });
    expect((await order()).json().code).toBe('kyc_required');
    const kyc = { biz: 'Metal Works', type: 'Pvt Ltd', owner: 'Rahul', gst: '07ABCDE1234F1Z5', pan: 'ABCDE1234F', addressId: ia };
    expect((await post('kyc', kyc)).json().code).toBe('missing_docs');
    const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
    for (const k of ['gst', 'pan']) await app.inject({ method: 'POST', url: `/v1/customer/files/${k}`, headers: { ...auth(), 'content-type': 'image/jpeg' }, payload: JPG });
    expect((await post('kyc', { ...kyc, gst: 'bad' })).statusCode).toBe(400);
    const me = (await post('kyc', kyc)).json();
    expect(me.profiles.find((p: any) => p.segment === 'Industry').kyc).toBe('pending');
    expect((await post('kyc', kyc)).json().code).toBe('already_submitted');
    expect((await order()).json().code).toBe('kyc_required');
    const { registry } = await import('../src/app.js');
    const cid = (await pool.query(`select id from customers where segment = 'Industry' and user_id is not null`)).rows[0].id;
    const ctx = { db: pool as any, actor: 'ops@t.test', perms: [] as any };
    expect((await registry['customers.kycQueue'].fn(ctx) as any[]).map((r) => r.biz)).toEqual(['Metal Works']);
    await expect(registry['customers.reviewKyc'].fn(ctx, cid, false, '')).rejects.toThrow();
    await registry['customers.reviewKyc'].fn(ctx, cid, false, 'GST photo is blurry');
    expect((await get('me')).json().profiles.find((p: any) => p.segment === 'Industry')).toMatchObject({ kyc: 'rejected', kycReason: 'GST photo is blurry' });
    expect((await post('kyc', kyc)).statusCode).toBe(200); // fixed and sent again
    await registry['customers.reviewKyc'].fn(ctx, cid, true);
    expect((await order()).statusCode).toBe(200);
    void addr;
  });
  it('holds a scheduled order, lets the customer move it, and releases it 30 minutes before', async () => {
    await addVendor('A');
    const addr = await household();
    const o = (await place(addr, { slotAt: inHours(5), slotLabel: 'Tomorrow, 11 AM–1 PM' })).json();
    expect(o).toMatchObject({ status: 'searching', raw: 'Scheduled', slot: 'Tomorrow, 11 AM–1 PM', canReschedule: true, vendorPhone: null });
    expect((await pool.query('select count(*)::int as n from order_assignments')).rows[0].n).toBe(0);
    expect(await releaseScheduled()).toBe(0);
    const moved = (await post(`orders/${o.id}/reschedule`, { slotAt: inHours(1), slotLabel: 'Today, 5–7 PM' })).json();
    expect(moved.slot).toBe('Today, 5–7 PM');
    await pool.query(`update orders set slot_at = now() + interval '20 minutes'`);
    expect(await releaseScheduled()).toBe(1);
    expect((await pool.query('select status from order_assignments')).rows[0].status).toBe('Offered');
    expect((await get(`orders/${o.id}`)).json().raw).toBe('Searching');
    expect((await post(`orders/${o.id}/reschedule`, { slotAt: inHours(3), slotLabel: 'x' })).statusCode).toBe(409);
  });
  it('lets the customer cancel until the cutoff and withdraws offers', async () => {
    await addVendor('A');
    const addr = await household();
    const o = (await place(addr)).json();
    expect(o.canCancel).toBe(true);
    expect((await post(`orders/${o.id}/cancel`, {}, OTHER)).statusCode).toBe(404);
    const c = (await post(`orders/${o.id}/cancel`, { reason: 'Changed my mind' })).json();
    expect(c).toMatchObject({ status: 'cancelled', cancelReason: 'Changed my mind' });
    expect((await pool.query('select status from order_assignments')).rows[0].status).toBe('Cancelled');
  });
  it('follows the vendor through to paid, shows weighed lines, and takes one rating', async () => {
    const VP = '919855555555';
    await addVendor('A'); await pool.query(`update vendors set phone = $1 where id = 'A'`, [`+91 ${VP.slice(-10)}`]); await user(VP);
    const addr = await household();
    const o = (await place(addr)).json();
    const offer = (await vget('offers', VP)).json().offers[0];
    await vpost(`offers/${offer.id}/accept`, VP);
    expect((await get(`orders/${o.id}`)).json()).toMatchObject({ status: 'assigned', vendors: ['Shop A'], vendorPhone: '+91 9855555555', canCancel: true, canReschedule: false });
    await vpost(`pickups/${offer.id}/start`, VP);
    expect((await get(`orders/${o.id}`)).json().status).toBe('enroute');
    await vpost(`pickups/${offer.id}/arrive`, VP);
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
    for (let i = 0; i < 2; i++) await app.inject({ method: 'POST', url: `/v1/vendor/files/pickup_photo?assignmentId=${offer.id}`, headers: { ...auth(VP, 'vendor'), 'content-type': 'image/png' }, payload: png });
    const v = await vpost(`pickups/${offer.id}/verify`, VP, { lines: [{ idx: 0, subtypeId: 'iron', kg: 4.5 }, { idx: 1, subtypeId: 'news', kg: 3 }] });
    expect(v.statusCode).toBe(200);
    const mid = (await get(`orders/${o.id}`)).json();
    expect(mid).toMatchObject({ status: 'verifying', canCancel: false });
    expect(mid.lines.map((l: any) => l.actualKg)).toEqual([4.5, 3]);
    await vpost(`pickups/${offer.id}/paid`, VP);
    const done = (await get(`orders/${o.id}`)).json();
    expect(done).toMatchObject({ status: 'completed', totalPaise: 7500 });
    expect((await post(`orders/${o.id}/rate`, { stars: 6 })).statusCode).toBe(400);
    expect((await post(`orders/${o.id}/rate`, { stars: 5, comment: 'Quick' })).json().rating).toBe(5);
    expect((await post(`orders/${o.id}/rate`, { stars: 4 })).json().code).toBe('already_rated');
    expect((await pool.query(`select rating from vendors where id = 'A'`)).rows[0].rating).toBe(5);
    expect((await get('orders')).json().orders).toHaveLength(1);
  });
  it('cannot rate an unfinished pickup or read another customer\'s order', async () => {
    const addr = await household(); await household(OTHER);
    const o = (await place(addr)).json();
    expect((await post(`orders/${o.id}/rate`, { stars: 5 })).statusCode).toBe(409);
    expect((await get(`orders/${o.id}`, OTHER)).statusCode).toBe(404);
    expect((await get('orders', OTHER)).json().orders).toEqual([]);
  });
});

describe('account', () => {
  it('records a deletion request, signs out, and refuses while a pickup is open', async () => {
    const addr = await household();
    const o = (await place(addr)).json();
    expect((await post('account/delete')).json().code).toBe('active_orders');
    await post(`orders/${o.id}/cancel`);
    expect((await post('account/delete')).statusCode).toBe(200);
    expect((await pool.query('select app, who from deletions')).rows[0]).toEqual({ app: 'Customer', who: 'Asha Verma' });
  });
});
void tx;

describe('google maps key', () => {
  it('is stored encrypted, reported without its value, and used for address search', async () => {
    const { registry } = await import('../src/app.js');
    const ctx = { db: pool as any, actor: 'admin@t.test', perms: [] as any };
    await user(PHONE);
    expect((await get('places?q=rohini')).json().code).toBe('maps_off');
    await expect(registry['secrets.set'].fn(ctx, 'google_maps_key', 'short')).rejects.toThrow();
    const KEY = 'AIzaSyA-1234567890abcdefghijklmnopQRST';
    await registry['secrets.set'].fn(ctx, 'google_maps_key', KEY);
    const raw = (await pool.query('select ciphertext from app_secrets')).rows[0].ciphertext as string;
    expect(raw).not.toContain('AIza');
    expect(JSON.stringify(await registry['secrets.status'].fn(ctx))).not.toContain(KEY);
    expect((await registry['secrets.status'].fn(ctx) as any).google_maps_key).toMatchObject({ set: true, hint: 'QRST', by: 'admin@t.test' });
    expect((await pool.query(`select target from audit_log where action = 'Secret set'`)).rows[0].target).toBe('google_maps_key');
    const real = globalThis.fetch;
    let called = '';
    globalThis.fetch = (async (u: any) => { called = String(u); return new Response(JSON.stringify({ status: 'OK', results: [{ formatted_address: 'Rohini, Delhi 110085', geometry: { location: { lat: 28.7, lng: 77.1 } }, address_components: [{ types: ['postal_code'], long_name: '110085' }] }] })); }) as any;
    try {
      const r = (await get('places?q=rohini sector 8')).json();
      expect(r.results[0]).toEqual({ label: 'Rohini, Delhi 110085', lat: 28.7, lng: 77.1, pincode: '110085' });
      expect(called).toContain(KEY);
      await user('919866666666');
      const v = await app.inject({ method: 'GET', url: '/v1/vendor/places?q=rohini+sector+8', headers: auth('919866666666', 'vendor') });
      expect(v.json().results[0].pincode).toBe('110085');
    } finally { globalThis.fetch = real; }
    await registry['secrets.set'].fn(ctx, 'google_maps_key', '');
    expect((await get('places?q=rohini')).json().code).toBe('maps_off');
  });
});
