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

const PHONE = '919811111111';
const auth = { authorization: `Bearer ${signAccess({ userId: `U-${PHONE}`, phone: PHONE, app: 'vendor' })}` };
const get = (url: string) => app.inject({ method: 'GET', url: `/v1/vendor/${url}`, headers: auth });
const post = (url: string, payload: object = {}) => app.inject({ method: 'POST', url: `/v1/vendor/${url}`, headers: auth, payload });
async function vendor() {
  await addVendor('A');
  await pool.query(`update vendors set phone = $1, address = '1 Main Road' where id = 'A'`, [`+91 ${PHONE.slice(-10)}`]);
  await pool.query('insert into users (id, phone) values ($1,$2) on conflict do nothing', [`U-${PHONE}`, PHONE]);
}

describe('offer window', () => {
  it('defaults to 5 minutes, and the offers say how long the window is', async () => {
    await vendor();
    expect((await pool.query(`select value from settings where key = 'offer_timeout_s'`)).rows[0].value).toBe('300');
    await tx((db) => createOrder(db, { customerId: 'C1', pincode: '110085', lat: 28.5, lng: 77.0, items: [{ subtypeId: 'iron', estKg: 5 }] }));
    const o = (await get('offers')).json().offers[0];
    expect(o.totalSeconds).toBe(300);
    expect(o.secondsLeft).toBeGreaterThan(290);
  });
});

describe('Super Admin offer window setting', () => {
  const H = { 'x-requested-with': 'scrapwale-admin', 'content-type': 'application/json' };
  const cookies = (r: any) => (r.cookies as { name: string; value: string }[]).map((c) => `${c.name}=${c.value}`).join('; ');
  async function signIn(email: string) {
    const l = await app.inject({ method: 'POST', url: '/v1/admin/auth/login', headers: H, payload: { email, password: 'pw-pw-pw-pw' } });
    const t = await app.inject({ method: 'POST', url: '/v1/admin/auth/totp', headers: { ...H, cookie: cookies(l) }, payload: { email, code: '123456' } });
    return cookies(t);
  }
  const rpc = (cookie: string, name: string, ...args: unknown[]) => app.inject({ method: 'POST', url: `/v1/admin/rpc/${name}`, headers: { ...H, cookie }, payload: { args } });
  it('lets only a Super Admin change it, within limits, and the generic save cannot touch it', async () => {
    await pool.query(`insert into role_permissions (role_id, permission) values ('operations','settings.edit') on conflict do nothing`);
    const sa = await signIn('admin@t.test'), ops = await signIn('ops@t.test');
    expect((await rpc(sa, 'settings.getOfferTimeout')).json().result).toEqual({ seconds: 300, canEdit: true });
    expect((await rpc(ops, 'settings.getOfferTimeout')).json().result).toEqual({ seconds: 300, canEdit: false });
    expect((await rpc(ops, 'settings.setOfferTimeout', 120)).statusCode).toBe(403);
    expect((await rpc(sa, 'settings.setOfferTimeout', 10)).statusCode).toBe(400);
    expect((await rpc(sa, 'settings.setOfferTimeout', 2000)).statusCode).toBe(400);
    expect((await rpc(sa, 'settings.setOfferTimeout', 120)).json().result).toEqual({ seconds: 120 });
    const all = (await rpc(sa, 'settings.get')).json().result;
    expect(all.offer_timeout_s).toBe('120');
    await rpc(ops, 'settings.save', { ...all, offer_timeout_s: '5' });
    expect((await pool.query(`select value from settings where key = 'offer_timeout_s'`)).rows[0].value).toBe('120');
    expect((await pool.query(`select count(*)::int n from audit_log where action = 'Offer window changed'`)).rows[0].n).toBe(1);
  });
});

describe('Support phone setting', () => {
  const H = { 'x-requested-with': 'scrapwale-admin', 'content-type': 'application/json' };
  const cookies = (r: any) => (r.cookies as { name: string; value: string }[]).map((c) => `${c.name}=${c.value}`).join('; ');
  async function signIn(email: string) {
    const l = await app.inject({ method: 'POST', url: '/v1/admin/auth/login', headers: H, payload: { email, password: 'pw-pw-pw-pw' } });
    const t = await app.inject({ method: 'POST', url: '/v1/admin/auth/totp', headers: { ...H, cookie: cookies(l) }, payload: { email, code: '123456' } });
    return cookies(t);
  }
  const rpc = (cookie: string, name: string, ...args: unknown[]) => app.inject({ method: 'POST', url: `/v1/admin/rpc/${name}`, headers: { ...H, cookie }, payload: { args } });
  it('only a Super Admin sets it, it is audited, and the vendor endpoint serves it', async () => {
    await pool.query(`insert into role_permissions (role_id, permission) values ('operations','settings.edit') on conflict do nothing`);
    await vendor();
    const sa = await signIn('admin@t.test'), ops = await signIn('ops@t.test');
    expect((await get('support-phone')).json()).toEqual({ phone: '' });
    expect((await rpc(ops, 'settings.getSupportPhone')).json().result).toEqual({ phone: '', canEdit: false });
    expect((await rpc(ops, 'settings.setSupportPhone', '9876543210')).statusCode).toBe(403);
    expect((await rpc(sa, 'settings.setSupportPhone', '12345')).statusCode).toBe(400);
    expect((await rpc(sa, 'settings.setSupportPhone', '+91 98765 43210')).json().result).toEqual({ phone: '9876543210' });
    expect((await rpc(sa, 'settings.getSupportPhone')).json().result).toEqual({ phone: '9876543210', canEdit: true });
    expect((await get('support-phone')).json()).toEqual({ phone: '919876543210' });
    const all = (await rpc(sa, 'settings.get')).json().result;
    await rpc(ops, 'settings.save', { ...all, support_phone: '911111111111' });
    expect((await pool.query(`select value from settings where key = 'support_phone'`)).rows[0].value).toBe('919876543210');
    expect((await pool.query(`select count(*)::int n from audit_log where action = 'Support number changed'`)).rows[0].n).toBe(1);
    await rpc(sa, 'settings.setSupportPhone', '');
    expect((await get('support-phone')).json()).toEqual({ phone: '' });
  });
});

describe('vendor rates the customer', () => {
  it('only after completion, once, with every question answered', async () => {
    await vendor();
    const orderId = await tx((db) => createOrder(db, { customerId: 'C1', pincode: '110085', lat: 28.5, lng: 77.0, items: [{ subtypeId: 'iron', estKg: 5 }] }));
    const offer = (await get('offers')).json().offers[0];
    await post(`offers/${offer.id}/accept`);
    const params = { behaviour: 5, ready: 4, accuracy: 4, payment: 5, access: 3 };
    expect((await post(`pickups/${offer.id}/rate-customer`, { params })).json().code).toBe('cannot_rate');
    await pool.query(`update orders set status = 'Completed' where id = $1`, [orderId]);
    await pool.query(`update vendor_trips set stage = 'done' where assignment_id = $1`, [offer.id]);
    expect((await post(`pickups/${offer.id}/rate-customer`, { params: { ...params, access: undefined } })).statusCode).toBe(400);
    expect((await post(`pickups/${offer.id}/rate-customer`, { params: { ...params, access: 6 } })).statusCode).toBe(400);
    const ok = await post(`pickups/${offer.id}/rate-customer`, { params, comment: 'Very kind' });
    expect(ok.json().stars).toBe(4);
    expect((await post(`pickups/${offer.id}/rate-customer`, { params })).json().code).toBe('already_rated');
    const r = (await pool.query(`select direction, stars, params, comment from ratings where order_id = $1`, [orderId])).rows;
    expect(r).toEqual([{ direction: 'Vendor to customer', stars: 4, params, comment: 'Very kind' }]);
    expect((await get(`pickups/${offer.id}`)).json().customerRating).toMatchObject({ stars: 4, params });
  });
});

describe('shop address', () => {
  it('cannot be changed by the vendor, but the other details can', async () => {
    await vendor();
    const r = await post('profile', { shop: 'Renamed', owner: 'Owner', address: 'Somewhere else' });
    expect(r.statusCode).toBe(403);
    expect(r.json().code).toBe('address_locked');
    expect((await post('profile', { shop: 'Renamed', owner: 'Owner', address: '1 Main Road' })).statusCode).toBe(200);
    expect((await post('profile', { shop: 'Renamed 2' })).statusCode).toBe(200);
    expect((await pool.query(`select shop, address from vendors where id = 'A'`)).rows[0]).toEqual({ shop: 'Renamed 2', address: '1 Main Road' });
  });
});

describe('requests for scrap items not in the catalog', () => {
  const H = { 'x-requested-with': 'scrapwale-admin', 'content-type': 'application/json' };
  const cookies = (r: any) => (r.cookies as { name: string; value: string }[]).map((c) => `${c.name}=${c.value}`).join('; ');
  async function signIn(email: string) {
    const l = await app.inject({ method: 'POST', url: '/v1/admin/auth/login', headers: H, payload: { email, password: 'pw-pw-pw-pw' } });
    const t = await app.inject({ method: 'POST', url: '/v1/admin/auth/totp', headers: { ...H, cookie: cookies(l) }, payload: { email, code: '123456' } });
    return cookies(t);
  }
  const rpc = (cookie: string, name: string, ...args: unknown[]) => app.inject({ method: 'POST', url: `/v1/admin/rpc/${name}`, headers: { ...H, cookie }, payload: { args } });
  it('goes to the admin, who approves it into a category, maps it, or rejects it', async () => {
    await vendor();
    expect((await post('item-requests', { name: ' ' })).statusCode).toBe(400);
    const a = (await post('item-requests', { name: 'Old AC', categoryId: 'metal', unit: 'pc', note: 'Split AC units' })).json().id;
    expect((await post('item-requests', { name: 'old ac' })).json().code).toBe('duplicate');
    const b = (await post('item-requests', { name: 'Newspapers' })).json().id;
    const c = (await post('item-requests', { name: 'Bad idea' })).json().id;
    expect((await get('item-requests')).json().requests.map((r: any) => r.status)).toEqual(['Pending', 'Pending', 'Pending']);

    const sa = await signIn('admin@t.test'), mkt = await signIn('mkt@t.test');
    expect((await rpc(mkt, 'itemRequests.list')).statusCode).toBe(403);
    expect((await rpc(sa, 'itemRequests.pendingCount')).json().result).toEqual({ n: 3 });
    expect((await rpc(sa, 'itemRequests.approve', a, { categoryId: 'nope' })).statusCode).toBe(400);
    const ok = (await rpc(sa, 'itemRequests.approve', a, { categoryId: 'metal', name: 'Old AC unit', unit: 'pc' })).json().result;
    expect((await pool.query('select name, unit, category_id from subtypes where id = $1', [ok.subtypeId])).rows[0]).toEqual({ name: 'Old AC unit', unit: 'pc', category_id: 'metal' });
    expect((await rpc(sa, 'itemRequests.approve', a, { categoryId: 'metal' })).statusCode).toBe(400); // already answered
    expect((await rpc(sa, 'itemRequests.map', b, 'news', 'We already buy this')).statusCode).toBe(200);
    expect((await rpc(sa, 'itemRequests.reject', c, '')).statusCode).toBe(400);
    expect((await rpc(sa, 'itemRequests.reject', c, 'Not scrap')).statusCode).toBe(200);
    const mine = (await get('item-requests')).json().requests;
    expect(mine.map((r: any) => [r.name, r.status, r.item ?? null, r.adminNote ?? null]).sort()).toEqual(
      [['Bad idea', 'Rejected', null, 'Not scrap'], ['Newspapers', 'Mapped', 'Newspaper', 'We already buy this'], ['Old AC', 'Approved', 'Old AC unit', null]]);
    // The vendor now buys the categories the answers pointed at.
    expect((await pool.query(`select category_id from vendor_categories where vendor_id = 'A' order by 1`)).rows.map((r) => r.category_id)).toEqual(expect.arrayContaining(['metal', 'paper']));
  });
});
