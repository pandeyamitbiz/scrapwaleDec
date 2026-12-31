// City, zone and pincode rules, the match radius seen from the apps, and placing a pickup when things go wrong.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { signAccess } from '../src/appAuth.js';
import { pool, tx } from '../src/db.js';
import { matchUnmatched } from '../src/customer/index.js';
import { createOrder, expireOffers } from '../src/matching.js';
import { addVendor, reset } from './fixture.js';

let app: FastifyInstance, admin: string;
const H = { 'x-requested-with': 'scrapwale-admin', 'content-type': 'application/json' };
const cookie = (r: any) => r.cookies.map((c: any) => `${c.name}=${c.value}`).join('; ');
const auth = (phone: string, kind: 'vendor' | 'customer') => ({ authorization: `Bearer ${signAccess({ userId: `U-${phone}`, phone, app: kind })}` });
const post = (url: string, payload: object = {}, phone = '919833333333') => app.inject({ method: 'POST', url: `/v1/customer/${url}`, headers: auth(phone, 'customer'), payload });
const get = (url: string, phone = '919833333333') => app.inject({ method: 'GET', url: `/v1/customer/${url}`, headers: auth(phone, 'customer') });
const vpost = (url: string, payload: object) => app.inject({ method: 'POST', url: `/v1/vendor/${url}`, headers: auth('919811111111', 'vendor'), payload });
const rpc = async (name: string, ...args: unknown[]) => app.inject({ method: 'POST', url: `/v1/admin/rpc/${name}`, headers: { ...H, cookie: admin }, payload: { args } });
const one = async (sql: string, args: any[] = []) => (await pool.query(sql, args)).rows[0];

beforeAll(async () => { app = await buildApp(); });
beforeEach(async () => {
  await reset(); await pool.query('delete from vendor_uploads');
  await pool.query(`insert into cities (id, name) values ('gurugram','Gurugram')`);
  await pool.query(`insert into zones (id, city, name) values ('z2','Delhi','Dwarka'),('g1','Gurugram','Sector 14')`);
  await pool.query(`insert into pincodes (pincode, city, area, lat, lng, zone_id) values ('122001','Gurugram','Gurgaon',28.46,77.03,'g1')`);
  const l = await app.inject({ method: 'POST', url: '/v1/admin/auth/login', headers: H, payload: { email: 'admin@t.test', password: 'pw-pw-pw-pw' } });
  admin = cookie(await app.inject({ method: 'POST', url: '/v1/admin/auth/totp', headers: { ...H, cookie: cookie(l) }, payload: { email: 'admin@t.test', code: '123456' } }));
});
afterAll(async () => { await app.close(); await pool.end(); });

async function customer(phone = '919833333333') {
  await pool.query('insert into users (id, phone) values ($1,$2)', [`U-${phone}`, phone]);
  await post('profile', { segment: 'Household', name: 'Asha Verma' }, phone);
  return (await post('addresses', { segment: 'Household', label: 'Home', line: 'B-12, Gali 3', pincode: '110085', lat: 28.5, lng: 77.0 }, phone)).json().id as string;
}
const place = (addressId: string, extra: object = {}, phone?: string) => post('orders', { segment: 'Household', addressId, items: [{ subtypeId: 'iron', kg: 5 }], ...extra }, phone);

describe('vendors near an address', () => {
  it('counts online vendors inside the radius in any city, before booking, and names none', async () => {
    const a = await customer();
    await addVendor('N1', { offsetLat: 0.02 }); await addVendor('N2', { offsetLat: 0.04, pins: [] });
    await addVendor('FAR', { offsetLat: 0.05 }); await addVendor('OFF', { online: false }); await addVendor('GGN', { city: 'Gurugram', offsetLat: 0.03 });
    expect((await get(`addresses/${a}/nearby`)).json()).toEqual({ served: true, radiusKm: 5, vendors: 3, nearestKm: 2.2 });
    await customer('919844444444');
    expect((await get(`addresses/${a}/nearby`, '919844444444')).statusCode).toBe(404);
  });
});

describe('placing a pickup', () => {
  it('keeps the booking when matching fails, and matches it on the next tick', async () => {
    const a = await customer(); await addVendor('V1');
    await pool.query(`create function boom() returns trigger language plpgsql as $$ begin raise exception 'boom'; end $$`);
    await pool.query('create trigger boom before insert on order_assignments for each row execute function boom()');
    try {
      const r = await place(a);
      expect(r.statusCode).toBe(200);
      expect(r.json().status).toBe('searching');
    } finally { await pool.query('drop function boom() cascade'); }
    expect((await pool.query('select 1 from order_assignments')).rowCount).toBe(0);
    await pool.query(`update orders set created_at = created_at - interval '1 minute'`);
    expect(await matchUnmatched()).toBe(1);
    expect(await one('select vendor_id, status from order_assignments')).toEqual({ vendor_id: 'V1', status: 'Offered' });
    expect(await matchUnmatched()).toBe(0);
  });
  it('says why when it refuses, and books nothing in a switched-off city', async () => {
    const a = await customer();
    await pool.query(`update cities set active = false where id = 'delhi'`);
    const r = await place(a);
    expect([r.statusCode, r.json().code]).toEqual([422, 'not_served']);
    expect((await get(`addresses/${a}/nearby`)).json().served).toBe(false);
    await pool.query(`update cities set active = true where id = 'delhi'`);
    for (let i = 0; i < 10; i++) expect((await place(a)).statusCode).toBe(200);
    const full = await place(a);
    expect([full.statusCode, full.json().message]).toEqual([409, 'You already have several pickups in progress. Please wait for them to finish.']);
  });
  it('one request id books once, also when sent twice at the same moment', async () => {
    const a = await customer(); await addVendor('V1');
    const [x, y] = await Promise.all([place(a, { requestId: 'r1' }), place(a, { requestId: 'r1' })]);
    expect([x.statusCode, y.statusCode]).toEqual([200, 200]);
    expect(x.json().id).toBe(y.json().id);
    expect((await pool.query('select 1 from order_assignments')).rowCount).toBe(1);
  });
  it('holds up when many customers book while offers run out', async () => {
    await addVendor('V1'); await addVendor('V2', { offsetLat: 0.02 });
    const phones = Array.from({ length: 15 }, (_, i) => `9198555555${10 + i}`);
    const addrs: string[] = [];
    for (const p of phones) addrs.push(await customer(p));
    const sweep = async () => { for (let i = 0; i < 5; i++) { await pool.query(`update order_assignments set expires_at = now() - interval '1 second' where status = 'Offered'`); await tx((db) => expireOffers(db)); } };
    const [codes] = await Promise.all([Promise.all(phones.map(async (p, i) => (await place(addrs[i], {}, p)).statusCode)), sweep()]);
    expect(new Set(codes)).toEqual(new Set([200]));
  });
  it('tells the admin when the map pin and the pincode do not fit', async () => {
    const id = await tx((db) => createOrder(db, { customerId: 'C1', pincode: '110085', lat: 28.7, lng: 77.0, items: [{ subtypeId: 'news', estKg: 5 }] }));
    expect((await one(`select note from order_events where order_id = $1 and type = 'Created'`, [id])).note).toMatch(/22 km from the centre of pincode 110085/);
  });
});

describe('one vendor, one city', () => {
  const shop = (o: object = {}) => ({ shop: 'Ravi Scrap', owner: 'Ravi', serve: 'household', vendorType: 'Individual', address: '12 Market Road', pincode: '110085', categories: ['metal'], servicePincodes: ['110085'], upiId: 'ravi@okbank', ...o });
  it('sign-up refuses pincodes of another city and a pin far from the shop pincode', async () => {
    await pool.query(`insert into users (id, phone) values ('U-919811111111','919811111111')`);
    const two = await vpost('submit', shop({ servicePincodes: ['110085', '122001'] }));
    expect([two.statusCode, two.json().message]).toEqual([400, 'Your shop is in Delhi, so you can only pick pincodes in Delhi. Remove 122001 (Gurugram).']);
    expect((await vpost('submit', shop({ lat: 26.9, lng: 75.8 }))).json().message).toMatch(/far from pincode 110085/);
    expect((await vpost('submit', shop({ lat: 28.52, lng: 77.01 }))).statusCode).toBe(200);
    // Sent again by a reinstalled app, which has no pin (0, 0): the pin we have must stand.
    expect((await vpost('submit', shop({ lat: 0, lng: 0 }))).statusCode).toBe(200);
    expect(await one('select city, lat, lng, loc_approx from vendors')).toEqual({ city: 'Delhi', lat: 28.52, lng: 77.01, loc_approx: false });
    expect((await vpost('service-pincodes', { pincodes: ['122001'] })).statusCode).toBe(400);
  });
  it('the CRM refuses it too, and moving the shop to another city drops the old pincodes', async () => {
    await addVendor('V1', { segments: ['Household'] });
    expect((await rpc('vendors.setServicePincodes', 'V1', ['110085', '122001'])).statusCode).toBe(400);
    expect((await rpc('vendors.update', 'V1', { pincode: '122001' })).json().result).toMatchObject({ city: 'Gurugram', servicePincodes: [], locApprox: true });
    expect((await rpc('vendors.update', 'V1', { lat: 28.45, lng: 77.02 })).json().result.locApprox).toBe(false);
  });
  it('renaming a city keeps its vendors, addresses and orders with it', async () => {
    const a = await customer(); await addVendor('V1');
    expect((await rpc('catalog.saveCity', { id: 'delhi', name: 'New  Delhi ', active: true })).statusCode).toBe(200);
    expect((await one(`select city from vendors where id = 'V1'`)).city).toBe('New Delhi');
    await place(a);
    expect((await one('select vendor_id from order_assignments')).vendor_id).toBe('V1');
  });
});

describe('no duplicates', () => {
  it('refuses the same city or zone in another spelling, and a pincode that is already in a zone', async () => {
    expect((await rpc('catalog.saveCity', { id: 'x', name: ' delhi ', active: true })).statusCode).toBe(400);
    expect((await rpc('zones.save', { id: 'x', city: 'Delhi', name: 'ROHINI ', active: true })).statusCode).toBe(400);
    expect((await rpc('zones.save', { id: 'z2', city: 'Gurugram', name: 'Dwarka', active: true })).json().message).toMatch(/belongs to Delhi/);
    const p = { pincode: '110085', city: 'Gurugram', area: 'X', lat: 28.5, lng: 77, zoneId: 'g1', active: true };
    expect((await rpc('pincodes.save', p, true)).json().message).toMatch(/already in Delhi \/ Rohini/);
    const csv = (await rpc('pincodes.importCsv', 'pincode,city,area,lat,lng,zone\n110085,Gurugram,X,28.5,77,Sector 14\n122002,Gurugram,Y,28.5,77,Sector 14\n122002,Gurugram,Y,28.5,77,Sector 14', false)).json().result;
    expect(csv.errors).toEqual(['Row 2: pincode 110085 is already in Delhi', 'Row 4: pincode 122002 is in the file twice']);
    await expect(pool.query(`insert into cities (id, name) values ('dup','DELHI')`)).rejects.toThrow(/cities_name_once/);
  });
});

describe('deleting', () => {
  it('a pincode goes unless a shop is there, and leaves vendor lists', async () => {
    await addVendor('V1', { pins: ['110085', '110086'] });
    await pool.query(`update vendors set pincode = '110085'`);
    expect((await rpc('pincodes.delete', '110085')).json().message).toMatch(/a vendor has a shop there \(Shop V1\)/);
    expect((await rpc('pincodes.delete', '110086')).statusCode).toBe(200);
    expect((await pool.query('select pincode from vendor_service_pincodes')).rows).toEqual([{ pincode: '110085' }]);
  });
  it('a zone hands its pincodes to another zone, or takes them with it; an open pickup stops it', async () => {
    const id = await tx((db) => createOrder(db, { customerId: 'C1', pincode: '110085', lat: 28.5, lng: 77.0, items: [{ subtypeId: 'news', estKg: 5 }] }));
    expect((await rpc('zones.delete', 'z1', 'z2')).json().message).toMatch(new RegExp(`1 pickup is still open there \\(${id}\\)`));
    await pool.query(`update orders set status = 'Cancelled'`);
    expect((await rpc('zones.delete', 'z1', 'g1')).statusCode).toBe(400); // another city
    expect((await rpc('zones.delete', 'z1', 'z2')).statusCode).toBe(200);
    expect((await pool.query(`select 1 from pincodes where zone_id = 'z2'`)).rowCount).toBe(2);
    expect((await rpc('zones.delete', 'z2')).statusCode).toBe(200);
    expect((await pool.query(`select 1 from pincodes where city = 'Delhi'`)).rowCount).toBe(0);
  });
});
