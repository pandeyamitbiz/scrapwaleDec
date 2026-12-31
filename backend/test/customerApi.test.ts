import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { signAccess } from '../src/appAuth.js';
import { pool, tx } from '../src/db.js';
import { releaseScheduled } from '../src/customer/index.js';
import { escalateStale } from '../src/matching.js';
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
  const a = await post('addresses', { segment: 'Household', label: 'Home', line: 'B-12, Gali 3', pincode: '110085', lat: 28.5, lng: 77.0 }, phone);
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
    const add = (pincode: string, label = 'Home') => post('addresses', { segment: 'Household', label, line: 'Flat 4, Main Road', pincode, lat: 28.5, lng: 77.0 });
    expect((await post('addresses', { segment: 'Household', label: 'Home', line: 'Flat 4, Main Road', pincode: '999999', lat: 22.57, lng: 88.36 })).statusCode).toBe(422); // no city can be found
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
  it('accepts a pincode in an active city with no vendor and sends the order to an admin', async () => {
    const addr = await household(); // no vendors exist
    const o = (await place(addr)).json();
    expect(o.adminReview).toBe(true);
    expect((await pool.query('select needs_admin from orders where id = $1', [o.id])).rows[0].needs_admin).toBe(true);
  });
  it('still accepts the address when the zone is switched off, but the order waits for an admin', async () => {
    await pool.query(`update zones set active = false where id = (select zone_id from pincodes where pincode = '110085')`);
    await user(PHONE); await post('profile', { segment: 'Household', name: 'Asha Verma' });
    const a = await post('addresses', { segment: 'Household', label: 'Home', line: 'B-12, Gali 3', pincode: '110085', lat: 28.5, lng: 77.0 });
    expect(a.statusCode).toBe(200);
    const o = (await place(a.json().id)).json();
    expect(o.adminReview).toBe(true);
    expect((await pool.query('select needs_admin from orders where id = $1', [o.id])).rows[0].needs_admin).toBe(true);
  });
  it('accepts a pincode that is not in our table at all, in an active city, and sends the order to an admin', async () => {
    await user(PHONE); await post('profile', { segment: 'Household', name: 'Asha Verma' });
    // 110099 has no row. The city comes from the map pin (near Rohini).
    const a = await post('addresses', { segment: 'Household', label: 'Home', line: 'B-12, Gali 3', pincode: '110099', lat: 28.55, lng: 77.02 });
    expect(a.statusCode).toBe(200);
    expect(a.json()).toMatchObject({ pincode: '110099', city: 'Delhi' });
    expect((await get('addresses')).json().addresses[0]).toMatchObject({ pincode: '110099', city: 'Delhi', area: 'Pincode 110099' });
    const cat = (await get('catalog?segment=Household&pincode=110099&lat=28.55&lng=77.02')).json();
    expect(cat.served).toBe(true);
    expect(cat.categories.flatMap((c: any) => c.items).length).toBeGreaterThan(0);
    const o = (await place(a.json().id)).json();
    expect(o.adminReview).toBe(true);
    expect(o.estimatePaise).toBe(8000); // city-level price used as the estimate
    expect(o.address).toMatchObject({ pincode: '110099', area: 'Pincode 110099' });
    expect((await pool.query('select needs_admin, city, pincode, zone_id from orders where id = $1', [o.id])).rows[0]).toEqual({ needs_admin: true, city: 'Delhi', pincode: '110099', zone_id: null });
  });
  it('finds the city of an unknown pincode from its first three digits when the pin is far from any known pincode', async () => {
    await user(PHONE); await post('profile', { segment: 'Household', name: 'Asha Verma' });
    const a = await post('addresses', { segment: 'Household', label: 'Home', line: 'B-12, Gali 3', pincode: '110044', lat: 20, lng: 80 });
    expect(a.statusCode).toBe(200);
    expect(a.json().city).toBe('Delhi');
  });
  it('refuses a pincode whose city cannot be found', async () => {
    await user(PHONE); await post('profile', { segment: 'Household', name: 'Asha Verma' });
    expect((await post('addresses', { segment: 'Household', label: 'Home', line: 'B-12, Gali 3', pincode: '700001', lat: 22.57, lng: 88.36 })).statusCode).toBe(422);
  });
  it('tells the landing site any pincode in an active city is coming soon, and unknown cities are not served', async () => {
    const pin = async (q: string) => (await app.inject({ method: 'GET', url: `/v1/public/pincode/${q}` })).json();
    expect(await pin('110099')).toMatchObject({ status: 'coming_soon', city: 'Delhi' });
    expect(await pin('110085')).toMatchObject({ status: 'coming_soon', city: 'Delhi', area: 'Rohini 8' });
    expect(await pin('700001')).toMatchObject({ status: 'not_served' });
  });
  it('rejects an address in a city that is switched off', async () => {
    await pool.query(`update cities set active = false where name = (select city from pincodes where pincode = '110085')`);
    await user(PHONE); await post('profile', { segment: 'Household', name: 'Asha Verma' });
    expect((await post('addresses', { segment: 'Household', label: 'Home', line: 'B-12, Gali 3', pincode: '110085', lat: 28.5, lng: 77.0 })).statusCode).toBe(422);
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
    const ia = (await post('addresses', { segment: 'Industry', label: 'Warehouse', line: 'Plot 9, Industrial Area', pincode: '110085', lat: 28.5, lng: 77.0 })).json().id;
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
    const queue = await registry['customers.kycQueue'].fn(ctx) as any[];
    expect(queue.map((r) => r.biz)).toEqual(['Metal Works']);
    expect(queue[0]).toMatchObject({ status: 'Pending', docs: { gst: true, pan: true }, address: expect.stringContaining('110085') });
    expect((await registry['customers.openKycDoc'].fn(ctx, cid, 'gst') as any).url).toMatch(/^data:image\/jpeg;base64,/);
    await expect(registry['customers.openKycDoc'].fn(ctx, cid, 'passport')).rejects.toThrow();
    expect((await pool.query(`select count(*)::int as n from audit_log where action = 'Customer KYC file viewed'`)).rows[0].n).toBe(1);
    await expect(registry['customers.reviewKyc'].fn(ctx, cid, false, '')).rejects.toThrow();
    await registry['customers.reviewKyc'].fn(ctx, cid, false, 'GST photo is blurry');
    expect((await pool.query(`select type from notifications where type = 'bizkyc.rejected'`)).rowCount).toBe(1);
    expect((await registry['customers.kycQueue'].fn(ctx) as any[])).toHaveLength(0);
    expect((await registry['customers.kycQueue'].fn(ctx, 'Rejected') as any[]).map((r) => r.reason)).toEqual(['GST photo is blurry']);
    expect((await get('me')).json().profiles.find((p: any) => p.segment === 'Industry')).toMatchObject({ kyc: 'rejected', kycReason: 'GST photo is blurry' });
    expect((await post('kyc', kyc)).statusCode).toBe(200); // fixed and sent again
    await registry['customers.reviewKyc'].fn(ctx, cid, true);
    expect((await pool.query(`select type from notifications where type = 'bizkyc.approved'`)).rowCount).toBe(1);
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
  it('has no invoice before the pickup is complete', async () => {
    const addr = await household();
    const o = (await place(addr)).json();
    const r = await get(`orders/${o.id}/invoice`);
    expect(r.statusCode).toBe(409);
    expect(r.json().code).toBe('not_completed');
  });
  it('stores a preset cancel reason and an optional note', async () => {
    await addVendor('A');
    const addr = await household();
    const o = (await place(addr)).json();
    const c = (await post(`orders/${o.id}/cancel`, { reason: 'rate_low', note: 'Offered more elsewhere' })).json();
    expect(c).toMatchObject({ status: 'cancelled', cancelReason: 'Rate is too low', cancelNote: 'Offered more elsewhere' });
    const row = (await pool.query('select cancel_reason, cancel_note from orders where id = $1', [o.id])).rows[0];
    expect(row).toEqual({ cancel_reason: 'Rate is too low', cancel_note: 'Offered more elsewhere' });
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
    const loc = { location: { lat: 28.5, lng: 77.0, accuracyM: 10, at: new Date().toISOString() } };
    await vpost(`pickups/${offer.id}/arrive`, VP, loc);
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
    for (let i = 0; i < 2; i++) await app.inject({ method: 'POST', url: `/v1/vendor/files/pickup_photo?assignmentId=${offer.id}&lat=28.5&lng=77&acc=10&at=${encodeURIComponent(new Date().toISOString())}`, headers: { ...auth(VP, 'vendor'), 'content-type': 'image/png' }, payload: png });
    const v = await vpost(`pickups/${offer.id}/verify`, VP, { lines: [{ idx: 0, subtypeId: 'iron', kg: 4.5 }, { idx: 1, subtypeId: 'news', kg: 3 }] });
    expect(v.statusCode).toBe(200);
    const mid = (await get(`orders/${o.id}`)).json();
    expect(mid).toMatchObject({ status: 'verifying', canCancel: false });
    expect(mid.lines.map((l: any) => l.actualKg)).toEqual([4.5, 3]);
    const pin = (await get('me')).json().pin;
    expect(pin).toMatch(/^\d{4}$/);
    expect((await vpost(`pickups/${offer.id}/paid`, VP, loc)).statusCode).toBe(400); // no PIN, no completion
    await vpost(`pickups/${offer.id}/paid`, VP, { ...loc, pin });
    const done = (await get(`orders/${o.id}`)).json();
    expect(done).toMatchObject({ status: 'completed', totalPaise: 7500 });
    // The invoice: a real PDF for the owner, 404 for anyone else, and not before the pickup is complete.
    const inv = await get(`orders/${o.id}/invoice`);
    expect(inv.statusCode).toBe(200);
    expect(inv.headers['content-type']).toBe('application/pdf');
    expect(inv.rawPayload.subarray(0, 5).toString()).toBe('%PDF-');
    expect(inv.rawPayload.length).toBeGreaterThan(2000);
    expect(String(inv.headers['content-disposition'])).toContain(`${o.id}.pdf`);
    // The vendor's scrap photos reach the customer: ids on the order, and the picture itself from its own endpoint.
    expect(done.photos).toHaveLength(2);
    const pic = await get(`orders/${o.id}/photos/${done.photos[0]}`);
    expect(pic.statusCode).toBe(200);
    expect(pic.json().mime).toBe('image/png');
    expect(pic.json().url).toMatch(/^data:image\/png;base64,iVBORw0KGgo/);
    expect((await get(`orders/${o.id}/photos/nope`)).statusCode).toBe(404);
    await household(OTHER);
    expect((await get(`orders/${o.id}/invoice`, OTHER)).statusCode).toBe(404);
    expect((await get(`orders/${o.id}/photos/${done.photos[0]}`, OTHER)).statusCode).toBe(404); // not their pickup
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
    expect((await post('account/delete', { reason: 'privacy', note: 'Too many calls' })).statusCode).toBe(200);
    expect((await pool.query('select app, who, reason, note from deletions')).rows[0]).toEqual({ app: 'Customer', who: 'Asha Verma', reason: 'Privacy concern', note: 'Too many calls' });
  });

  it('shows vendor ratings of the customer without who rated or what they wrote', async () => {
    const addr = await household();
    const o = (await place(addr)).json();
    await addVendor('V-RATE');
    await pool.query(`insert into ratings (id, order_id, direction, from_name, about_name, vendor_id, stars, comment, at) values ('R-T1', $1, 'Vendor to customer', 'Sharma Kabadi', 'Asha Verma', 'V-RATE', 4, 'Tea was good', now())`, [o.id]);
    const res = (await get('ratings')).json();
    expect(res.ratings).toEqual([{ stars: 4, segment: 'Household' }]);
    expect(JSON.stringify(res)).not.toMatch(/Sharma|Tea/);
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
      expect(r.results[0]).toMatchObject({ label: 'Rohini, Delhi 110085', lat: 28.7, lng: 77.1, pincode: '110085', served: true, servedArea: 'Rohini 8' });
      expect(called).toContain(KEY);
      await user('919866666666');
      const v = await app.inject({ method: 'GET', url: '/v1/vendor/places?q=rohini+sector+8', headers: auth('919866666666', 'vendor') });
      expect(v.json().results[0].pincode).toBe('110085');
    } finally { globalThis.fetch = real; }
    await registry['secrets.set'].fn(ctx, 'google_maps_key', '');
    expect((await get('places?q=rohini')).json().code).toBe('maps_off');
  });
});

describe('units, address details and the wait for a vendor', () => {
  it('books an item in its own unit, with a decimal quantity, and shows the unit back', async () => {
    await pool.query(`update subtypes set unit = 'm' where id = 'pet'`);
    const addr = await household();
    expect((await get('catalog?segment=Household&pincode=110085')).json().categories.flatMap((c: any) => c.items).find((i: any) => i.id === 'pet').unit).toBe('m');
    const o = (await post('orders', { segment: 'Household', addressId: addr, items: [{ subtypeId: 'pet', kg: 2.5 }, { subtypeId: 'iron', kg: 4 }] })).json();
    expect(o.lines.map((l: any) => [l.name, l.kg, l.unit])).toEqual([['PET', 2.5, 'm'], ['Iron', 4, 'kg']]);
    await pool.query(`update subtypes set unit = 'pc' where id = 'pet'`); // a later change does not touch the order
    expect((await get(`orders/${o.id}`)).json().lines[0].unit).toBe('m');
  });
  it('stores the house, floor, landmark and the pin the customer dropped', async () => {
    await user(PHONE); await post('profile', { segment: 'Household', name: 'Asha Verma' });
    const a = (await post('addresses', { segment: 'Household', label: 'Home', line: 'B-12, Floor 2, Near temple, Gali 3', pincode: '110085', house: 'B-12', floor: '2', landmark: 'Near temple', lat: 28.51, lng: 77.01 })).json();
    expect(a).toMatchObject({ house: 'B-12', floor: '2', landmark: 'Near temple', lat: 28.51, lng: 77.01 });
    // The map pin is required: no pin, or a pin far from the pincode, is refused.
    const base = { segment: 'Household', label: 'Work', line: 'Plot 9, Ring Road', pincode: '110085' };
    const none = await post('addresses', base);
    expect(none.statusCode).toBe(400);
    expect(none.json().code).toBe('pin_required');
    expect((await post('addresses', { ...base, lat: 19.07, lng: 72.87 })).json().code).toBe('pin_required');
  });
  it('reads the address under a pin and says whether we pick up there', async () => {
    const { registry } = await import('../src/app.js');
    const ctx = { db: pool as any, actor: 'admin@t.test', perms: [] as any };
    await user(PHONE);
    expect((await get('places/reverse?lat=28.5&lng=77.0')).json().code).toBe('maps_off');
    await registry['secrets.set'].fn(ctx, 'google_maps_key', 'AIzaSyA-1234567890abcdefghijklmnopQRST');
    expect((await get('places/reverse?lat=0&lng=0')).statusCode).toBe(400);
    const real = globalThis.fetch;
    globalThis.fetch = (async () => new Response(JSON.stringify({ status: 'OK', results: [{
      formatted_address: 'B-12, Sector 8, Rohini, Delhi 110085', types: ['street_address'], geometry: { location: { lat: 28.5001, lng: 77.0001 } },
      address_components: [
        { types: ['street_number'], long_name: 'B-12' }, { types: ['route'], long_name: 'Gali 3' }, { types: ['sublocality_level_1'], long_name: 'Rohini' },
        { types: ['locality'], long_name: 'Delhi' }, { types: ['postal_code'], long_name: '110085' }],
    }] }))) as any;
    try {
      const r = (await get('places/reverse?lat=28.5&lng=77.0')).json().result;
      expect(r).toMatchObject({ house: 'B-12', street: 'Gali 3', locality: 'Rohini', city: 'Delhi', pincode: '110085', served: true, lat: 28.5, lng: 77 });
    } finally { globalThis.fetch = real; await registry['secrets.set'].fn(ctx, 'google_maps_key', ''); }
  });
  it('counts down 10 minutes while vendors are asked, then tells the customer the team will assign one', async () => {
    await addVendor('A');
    const addr = await household();
    const o = (await place(addr)).json();
    expect(o).toMatchObject({ status: 'searching', adminReview: false, waitTotalS: 600 });
    expect(o.waitLeftS).toBeGreaterThan(590);
    await pool.query(`update orders set wait_ends_at = now() - interval '1 second' where id = $1`, [o.id]);
    expect((await get(`orders/${o.id}`)).json()).toMatchObject({ adminReview: true, waitLeftS: 0 });
    expect(await tx((db) => escalateStale(db))).toBe(1);
    expect(await tx((db) => escalateStale(db))).toBe(0);
    const row = (await pool.query('select needs_admin, escalated_at from orders where id = $1', [o.id])).rows[0];
    expect(row.needs_admin).toBe(true); expect(row.escalated_at).not.toBeNull();
    expect((await get(`orders/${o.id}`)).json().adminReview).toBe(true);
  });
  it('shows the message at once when no vendor is within 10 km', async () => {
    await addVendor('FAR', { offsetLat: 0.2 }); // about 22 km away
    const o = (await place(await household())).json();
    expect(o).toMatchObject({ raw: 'NoVendorFound', adminReview: true });
    expect((await pool.query('select needs_admin from orders where id = $1', [o.id])).rows[0].needs_admin).toBe(true);
  });
});
