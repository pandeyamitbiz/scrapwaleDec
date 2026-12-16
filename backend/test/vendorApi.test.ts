import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { signAccess } from '../src/appAuth.js';
import { pool, tx } from '../src/db.js';
import { createOrder } from '../src/matching.js';
import { addVendor, reset } from './fixture.js';

let app: FastifyInstance;
beforeAll(async () => { app = await buildApp(); });
beforeEach(async () => { await reset(); await pool.query('delete from vendor_uploads'); });
afterAll(async () => { await app.close(); await pool.end(); });

const PHONE = '919811111111', OTHER = '919822222222';
const auth = (phone = PHONE, kind: 'vendor' | 'customer' = 'vendor') => ({ authorization: `Bearer ${signAccess({ userId: `U-${phone}`, phone, app: kind })}` });
const user = (phone: string) => pool.query('insert into users (id, phone) values ($1,$2) on conflict do nothing', [`U-${phone}`, phone]);
const get = (url: string, phone = PHONE) => app.inject({ method: 'GET', url: `/v1/vendor/${url}`, headers: auth(phone) });
const post = (url: string, payload: object = {}, phone = PHONE) => app.inject({ method: 'POST', url: `/v1/vendor/${url}`, headers: auth(phone), payload });
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const upload = (url: string, data = JPG, phone = PHONE) => app.inject({ method: 'POST', url: `/v1/vendor/files/${url}`, headers: { ...auth(phone), 'content-type': 'image/jpeg' }, payload: data });

/** A vendor at a given distance, signed in with `phone`. */
async function vendor(id: string, phone: string, o: Parameters<typeof addVendor>[1] = {}) {
  await addVendor(id, o);
  await pool.query('update vendors set phone = $2 where id = $1', [id, `+91 ${phone.slice(-10)}`]);
  await user(phone);
}
const order = () => tx((db) => createOrder(db, { customerId: 'C1', pincode: '110085', lat: 28.5, lng: 77.0, items: [{ subtypeId: 'iron', estKg: 5 }] }));
const offerId = async (phone = PHONE) => (await get('offers', phone)).json().offers[0]?.id as string;

describe('access', () => {
  it('needs a vendor token', async () => {
    expect((await app.inject({ method: 'GET', url: '/v1/vendor/me' })).statusCode).toBe(401);
    expect((await app.inject({ method: 'GET', url: '/v1/vendor/me', headers: auth(PHONE, 'customer') })).statusCode).toBe(403);
  });
  it('one vendor cannot read or answer another vendor\'s offer', async () => {
    await vendor('A', PHONE); await vendor('B', OTHER, { offsetLat: 0.05 });
    await order();
    const id = await offerId();
    expect((await post(`offers/${id}/accept`, {}, OTHER)).statusCode).toBe(404);
    expect((await get(`pickups/${id}`, OTHER)).statusCode).toBe(404);
    expect((await post(`pickups/${id}/start`, {}, OTHER)).statusCode).toBe(404);
  });
});

describe('sign-up', () => {
  const details = {
    shop: 'New Shop', owner: 'Ravi', serve: 'household', vendorType: 'Individual', address: '12 Market Road', pincode: '110085',
    upiId: 'ravi@okbank', categories: ['metal'], servicePincodes: ['110085', '110086'],
  };
  it('stays a draft until every required file is in, then waits for review', async () => {
    await user(PHONE);
    expect((await get('me')).json().state).toBe('Draft');
    await upload('selfie'); await upload('id_proof');
    expect((await post('submit', details)).json().code).toBe('missing_docs');
    expect((await pool.query('select count(*)::int as n from vendors')).rows[0].n).toBe(0);
    await upload('shop_photo');
    const r = await post('submit', details);
    expect(r.statusCode).toBe(200);
    expect(r.json().state).toBe('Pending');
    expect((await pool.query('select count(*)::int as n from vendor_kyc_docs where path is not null')).rows[0].n).toBe(3);
    expect((await post('submit', details)).statusCode).toBe(409);
    expect((await post('online', { online: true })).json().code).toBe('not_approved');
  });
  it('refuses a file that is not really an image or PDF', async () => {
    await user(PHONE);
    expect((await upload('selfie', Buffer.from('<script>alert(1)</script>'))).statusCode).toBe(400);
  });
  it('makes a rejected vendor replace the file the reviewer turned down', async () => {
    await user(PHONE);
    for (const k of ['selfie', 'id_proof', 'shop_photo']) await upload(k);
    await post('submit', details);
    await pool.query(`update vendors set kyc = 'Rejected', kyc_reason = 'Blurred ID'`);
    await pool.query(`update vendor_kyc_docs set review_ok = false where kind = 'id_proof'`);
    expect((await post('submit', details)).statusCode).toBe(400);
    await upload('id_proof');
    expect((await post('submit', details)).json().state).toBe('Pending');
    expect((await pool.query(`select review_ok from vendor_kyc_docs where kind = 'id_proof'`)).rows).toEqual([{ review_ok: null }]);
  });
});

describe('plan', () => {
  it('a lapsed vendor cannot go online but finishes the job they already hold', async () => {
    await vendor('A', PHONE);
    await order();
    const id = await offerId();
    expect((await post(`offers/${id}/accept`)).statusCode).toBe(200);
    await pool.query(`update vendors set plan_ends = now() - interval '30 days'`);
    expect((await get('me')).json().subscription.state).toBe('Expired');
    expect((await post('online', { online: true })).json().code).toBe('plan_expired');
    expect((await post(`pickups/${id}/start`)).statusCode).toBe(200);
  });
  it('never takes a payment it cannot take', async () => {
    await vendor('A', PHONE);
    expect((await post('subscription/checkout', { planId: 'x' })).statusCode).toBe(503);
  });
});

describe('a pickup', () => {
  it('goes from offer to paid, priced with our zone rate', async () => {
    await vendor('A', PHONE);
    const orderId = await order();
    const offer = (await get('offers')).json().offers[0];
    expect(offer.customer).toBeUndefined();
    expect(offer.estimatePaise).toBe(5000);
    await post(`offers/${offer.id}/accept`);
    const status = async () => (await pool.query('select status, total_paise from orders where id = $1', [orderId])).rows[0];
    expect((await status()).status).toBe('Assigned');
    await post(`pickups/${offer.id}/start`);
    expect((await status()).status).toBe('Enroute');
    await post(`pickups/${offer.id}/arrive`);
    const lines = [{ idx: 0, subtypeId: 'iron', kg: 6, ratePaise: 1 }];
    expect((await post(`pickups/${offer.id}/verify`, { lines })).statusCode).toBe(400); // no photos yet
    await upload(`pickup_photo?assignmentId=${offer.id}`); await upload(`pickup_photo?assignmentId=${offer.id}`);
    const v = await post(`pickups/${offer.id}/verify`, { lines });
    expect(v.json().totalPaise).toBe(6000); // the rate the app sent is ignored
    const paid = await post(`pickups/${offer.id}/paid`);
    expect(paid.json().stage).toBe('done');
    expect(await status()).toEqual({ status: 'Completed', total_paise: 6000 });
    expect((await get('me')).json().today).toEqual({ pickups: 1, paidPaise: 6000 });
  });
  it('a declined or released pickup goes to the next vendor', async () => {
    await vendor('A', PHONE); await vendor('B', OTHER, { offsetLat: 0.05 });
    await order();
    await post(`offers/${await offerId()}/decline`);
    const second = await offerId(OTHER);
    expect(second).toBeTruthy();
    await post(`offers/${second}/accept`, {}, OTHER);
    expect((await post(`pickups/${second}/release`, {}, OTHER)).statusCode).toBe(200);
    expect((await get('pickups', OTHER)).json().pickups).toEqual([]);
  });
});
