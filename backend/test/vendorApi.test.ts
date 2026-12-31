import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { signAccess } from '../src/appAuth.js';
import { pool, tx } from '../src/db.js';
import { chargeFor } from '../src/charges.js';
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
/** The phone at the customer's pin (28.5, 77.0), or `m` metres north of it. */
const here = (m = 0, o: object = {}) => ({ location: { lat: 28.5 + m / 111_320, lng: 77.0, accuracyM: 12, at: new Date().toISOString(), ...o } });
const shot = (id: string | number, m = 0) => { const l = here(m).location; return `pickup_photo?assignmentId=${id}&lat=${l.lat}&lng=${l.lng}&acc=${l.accuracyM}&at=${encodeURIComponent(l.at)}`; };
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
    await vendor('A', PHONE); await vendor('B', OTHER, { offsetLat: 0.04 });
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
    await upload('selfie'); await upload('id_proof'); await upload('id_proof_back');
    // Sign-up no longer needs KYC: the shop is saved as Incomplete and the documents are sent later.
    const first = await post('submit', details);
    expect(first.statusCode).toBe(200);
    expect(first.json()).toMatchObject({ state: 'Incomplete', kycComplete: false, pending: true });
    expect((await post('kyc', {})).json().code).toBe('missing_docs');
    await upload('shop_photo');
    const r = await post('kyc', {});
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ state: 'Pending', kycComplete: true });
    expect((await pool.query('select count(*)::int as n from vendor_kyc_docs where path is not null')).rows[0].n).toBe(4);
    expect((await post('kyc', {})).statusCode).toBe(409);
    expect((await post('online', { online: true })).json().code).toBe('not_approved');
  });
  it('refuses a file that is not really an image or PDF', async () => {
    await user(PHONE);
    expect((await upload('selfie', Buffer.from('<script>alert(1)</script>'))).statusCode).toBe(400);
  });
  it('refuses a picture over the size cap but takes one under 100 KB', async () => {
    await user(PHONE);
    const big = Buffer.concat([JPG, Buffer.alloc(400 * 1024)]);
    const r = await upload('selfie', big);
    expect(r.statusCode).toBe(413);
    expect(r.json().code).toBe('too_large');
    expect((await upload('selfie', Buffer.concat([JPG, Buffer.alloc(90 * 1024)]))).statusCode).toBe(200);
  });
  it('makes a rejected vendor replace the file the reviewer turned down', async () => {
    await user(PHONE);
    for (const k of ['selfie', 'id_proof', 'id_proof_back', 'shop_photo']) await upload(k);
    await post('submit', details);
    await pool.query(`update vendors set kyc = 'Rejected', kyc_reason = 'Blurred ID'`);
    await pool.query(`update vendor_kyc_docs set review_ok = false where kind = 'id_proof'`);
    expect((await post('submit', details)).statusCode).toBe(400);
    await upload('id_proof'); await upload('id_proof_back');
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
    expect((await post(`pickups/${offer.id}/arrive`)).json().code).toBe('location_needed');
    expect((await post(`pickups/${offer.id}/arrive`, here(2000))).json().code).toBe('too_far');
    expect((await post(`pickups/${offer.id}/arrive`, here(0, { mocked: true }))).json().code).toBe('mock_location');
    expect((await post(`pickups/${offer.id}/arrive`, here(0, { accuracyM: 900 }))).json().code).toBe('location_weak');
    expect((await post(`pickups/${offer.id}/arrive`, here(80))).json().stage).toBe('arrived');
    expect((await pool.query('select arrive_dist_m from vendor_trips where assignment_id = $1', [offer.id])).rows[0].arrive_dist_m).toBeGreaterThan(70);
    const lines = [{ idx: 0, subtypeId: 'iron', kg: 6, ratePaise: 1 }];
    expect((await post(`pickups/${offer.id}/verify`, { lines })).statusCode).toBe(400); // no photos yet
    expect((await upload(shot(offer.id, 2000))).statusCode).toBe(422); // taken away from the address
    expect((await upload(`pickup_photo?assignmentId=${offer.id}`)).statusCode).toBe(422); // no location
    await upload(shot(offer.id)); await upload(shot(offer.id, 20));
    expect((await pool.query('select count(*)::int as n from vendor_uploads where assignment_id = $1 and lat is not null and captured_at is not null', [offer.id])).rows[0].n).toBe(2);
    const v = await post(`pickups/${offer.id}/verify`, { lines });
    expect(v.json().totalPaise).toBe(6000); // the rate the app sent is ignored
    const pin = (await pool.query(`select pin from customers where id = 'C1'`)).rows[0].pin;
    expect((await post(`pickups/${offer.id}/paid`, { ...here(30), pin: pin === '0000' ? '1111' : '0000' })).json().code).toBe('wrong_pin');
    expect((await post(`pickups/${offer.id}/paid`, { ...here(5000), pin })).json().code).toBe('too_far'); // cannot complete from elsewhere
    const paid = await post(`pickups/${offer.id}/paid`, { ...here(30), pin });
    expect(paid.json().stage).toBe('done');
    expect(await status()).toEqual({ status: 'Completed', total_paise: 6000 });
    expect((await get('me')).json().today).toEqual({ pickups: 1, paidPaise: 6000 });
  });
  it('a declined or released pickup goes to the next vendor', async () => {
    await vendor('A', PHONE); await vendor('B', OTHER, { offsetLat: 0.04 });
    await order();
    await post(`offers/${await offerId()}/decline`);
    const second = await offerId(OTHER);
    expect(second).toBeTruthy();
    await post(`offers/${second}/accept`, {}, OTHER);
    expect((await post(`pickups/${second}/release`, {}, OTHER)).statusCode).toBe(200);
    expect((await get('pickups', OTHER)).json().pickups).toEqual([]);
  });
});

describe('pickup charge below the minimum order value', () => {
  const rule = (o: Record<string, string>) => Promise.all(Object.entries(o).map(([k, v]) => pool.query('insert into settings (key, value) values ($1,$2) on conflict (key) do update set value = excluded.value', [k, v])));
  const RULE = { min_order_value: '70', pickup_charge: '30', other_charge: '10', other_charge_label: 'Loading' };
  /** Takes the open offer to the weighing step and returns the pickup after it. */
  async function weigh(id: string, lines: object[], phone = PHONE) {
    await post(`offers/${id}/accept`, {}, phone); await post(`pickups/${id}/start`, {}, phone); await post(`pickups/${id}/arrive`, here(), phone);
    await upload(shot(id), JPG, phone); await upload(shot(id), JPG, phone);
    const r = await post(`pickups/${id}/verify`, { lines }, phone); expect(r.statusCode, r.body).toBe(200);
    return r.json();
  }
  const pay = async (id: string, phone = PHONE) => {
    const pin = (await pool.query(`select pin from customers where id = 'C1'`)).rows[0].pin;
    const r = await post(`pickups/${id}/paid`, { ...here(), pin }, phone); expect(r.statusCode, r.body).toBe(200);
    return r.json();
  };
  const row = async (id: string) => (await pool.query('select total_paise, pickup_charge_paise as pickup, other_charge_paise as other from orders where id = $1', [id])).rows[0];

  it('works out the charge: only below the minimum, capped, shared', () => {
    const r = { minPaise: 20000, pickupPaise: 3000, otherPaise: 1000, otherLabel: '' };
    expect(chargeFor(r, 19999)).toEqual({ pickup: 3000, other: 1000 });
    expect(chargeFor(r, 20000)).toEqual({ pickup: 0, other: 0 });
    expect(chargeFor(r, 3500)).toEqual({ pickup: 3000, other: 500 });
    expect(chargeFor(r, 10000, 5000)).toEqual({ pickup: 1500, other: 500 });
    expect(chargeFor({ ...r, minPaise: 0 }, 100)).toEqual({ pickup: 0, other: 0 });
  });
  it('takes it off what the vendor pays, and keeps the rule the order was booked with', async () => {
    await vendor('A', PHONE); await rule(RULE);
    const id = await order(); // 5 kg at Rs 10 = Rs 50
    await rule({ pickup_charge: '45' });
    const offer = (await get('offers')).json().offers[0];
    expect(offer).toMatchObject({ estimatePaise: 1000, charges: { valuePaise: 5000, pickupPaise: 3000, otherPaise: 1000, otherLabel: 'Loading' } });
    const p = await weigh(offer.id, [{ idx: 0, subtypeId: 'iron', kg: 6 }]);
    expect(p).toMatchObject({ totalPaise: 2000, charges: { valuePaise: 6000, pickupPaise: 3000, otherPaise: 1000 } });
    expect(await pay(offer.id)).toMatchObject({ stage: 'done', totalPaise: 2000 });
    expect(await row(id)).toEqual({ total_paise: 2000, pickup: 3000, other: 1000 });
    expect((await get('me')).json().today.paidPaise).toBe(2000);
  });
  it('drops the charge when the scrap weighs in above the minimum', async () => {
    await vendor('A', PHONE); await rule(RULE);
    const id = await order(), offer = await offerId();
    expect((await weigh(offer, [{ idx: 0, subtypeId: 'iron', kg: 7 }])).totalPaise).toBe(7000);
    await pay(offer);
    expect(await row(id)).toEqual({ total_paise: 7000, pickup: 0, other: 0 });
  });
  it('is charged once on a split pickup, shared by value', async () => {
    await vendor('A', PHONE, { cats: ['metal'] }); await vendor('B', OTHER, { cats: ['paper'] }); await rule(RULE);
    const id = await tx((db) => createOrder(db, { customerId: 'C1', pincode: '110085', lat: 28.5, lng: 77.0, items: [{ subtypeId: 'iron', estKg: 3 }, { subtypeId: 'news', estKg: 1 }] }));
    const a = await offerId(), b = await offerId(OTHER);
    expect(b).toBeTruthy();
    expect(await weigh(a, [{ idx: 0, subtypeId: 'iron', kg: 3 }])).toMatchObject({ totalPaise: 3000 - 2250 - 750 });
    expect(await weigh(b, [{ idx: 1, subtypeId: 'news', kg: 1 }], OTHER)).toMatchObject({ totalPaise: 0 });
    await pay(a); await pay(b, OTHER);
    expect(await row(id)).toEqual({ total_paise: 0, pickup: 3000, other: 1000 });
  });
});
