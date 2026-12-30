import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { signAccess } from '../src/appAuth.js';
import { pool, tx } from '../src/db.js';
import { createOrder } from '../src/matching.js';
import { emit } from '../src/notifications/emit.js';
import { setPushClient, type PushMessage } from '../src/notifications/fcm.js';
import { sendQueued } from '../src/notifications/sender.js';
import { addVendor, reset } from './fixture.js';

let app: FastifyInstance;
beforeAll(async () => { app = await buildApp(); });
beforeEach(async () => { await reset(); setPushClient(null); });
afterAll(async () => { setPushClient(null); await app.close(); await pool.end(); });

const VP = '919811111111', CP = '919833333333', OP = '919844444444';
const auth = (phone: string, app_: 'vendor' | 'customer') => ({ authorization: `Bearer ${signAccess({ userId: `U-${phone}`, phone, app: app_ })}` });
const call = (method: 'GET' | 'POST' | 'DELETE', app_: 'vendor' | 'customer', url: string, phone: string, payload?: object) =>
  app.inject({ method, url: `/v1/${app_}/${url}`, headers: auth(phone, app_), payload });
const TOKEN = (s: string) => `tok_${s}`.padEnd(40, 'x');

async function world() {
  for (const p of [VP, CP, OP]) await pool.query('insert into users (id, phone) values ($1,$2)', [`U-${p}`, p]);
  await addVendor('A');
  await pool.query(`update vendors set phone = '+91 98111 11111' where id = 'A'`);
  await pool.query(`update customers set user_id = $1 where id = 'C1'`, [`U-${CP}`]);
  expect((await call('POST', 'vendor', 'devices', VP, { fcmToken: TOKEN('vendor'), deviceId: 'dv' })).statusCode).toBe(200);
  expect((await call('POST', 'customer', 'devices', CP, { fcmToken: TOKEN('cust'), deviceId: 'dc' })).statusCode).toBe(200);
}
const order = () => tx((db) => createOrder(db, { customerId: 'C1', pincode: '110085', lat: 28.5, lng: 77.0, items: [{ subtypeId: 'iron', estKg: 5 }] }));
const inbox = async (app_: 'vendor' | 'customer', phone: string) => (await call('GET', app_, 'notifications', phone)).json();
function fake(result: (m: PushMessage) => any = () => ({ ok: true, id: 'm1' })) {
  const sent: PushMessage[] = [];
  setPushClient({ send: async (m) => { sent.push(m); return result(m); } }, 'test');
  return sent;
}

describe('devices', () => {
  it('registers, moves a token to the newest signed-in person, and revokes on sign-out', async () => {
    await world();
    await call('POST', 'customer', 'devices', OP, { fcmToken: TOKEN('cust'), deviceId: 'dc' });
    const rows = (await pool.query('select user_id from device_tokens where app = $1', ['customer'])).rows;
    expect(rows).toEqual([{ user_id: `U-${OP}` }]);
    await call('DELETE', 'customer', 'devices/dc', OP);
    expect((await pool.query('select revoked_at from device_tokens where device_id = $1', ['dc'])).rows[0].revoked_at).not.toBeNull();
  });
  it('rejects junk tokens and needs sign-in', async () => {
    await world();
    expect((await call('POST', 'vendor', 'devices', VP, { fcmToken: 'x', deviceId: 'd' })).statusCode).toBe(400);
    expect((await app.inject({ method: 'GET', url: '/v1/vendor/notifications' })).statusCode).toBe(401);
  });
});

describe('order flow', () => {
  it('offers the vendor, tells the customer on accept, and never repeats', async () => {
    await world();
    const o = await order();
    const v = await inbox('vendor', VP);
    expect(v.items).toHaveLength(1);
    expect(v.items[0]).toMatchObject({ type: 'offer.new', urgent: true });
    expect(v.unread).toBe(1);
    const offers = (await call('GET', 'vendor', 'offers', VP)).json().offers;
    expect((await call('POST', 'vendor', `offers/${offers[0].id}/accept`, VP)).statusCode).toBe(200);
    const c = await inbox('customer', CP);
    expect(c.items.map((i: any) => i.type)).toEqual(['order.accepted']);
    expect(c.items[0].body).toContain('Shop A');
    expect(c.items[0].data.orderId).toBe(o);
    await tx((db) => emit(db, { type: 'order.accepted', userId: `U-${CP}`, dedupe: `order.accepted:${o}:${offers[0].id}` }));
    expect((await inbox('customer', CP)).items).toHaveLength(1);
  });
  it('tells the vendor when the customer cancels', async () => {
    await world();
    const o = await order();
    const id = o;
    expect((await call('POST', 'customer', `orders/${id}/cancel`, CP, {})).statusCode).toBe(200);
    expect((await inbox('vendor', VP)).items.map((i: any) => i.type)).toContain('order.cancelled_vendor');
  });
  it('a rolled-back change leaves no notification', async () => {
    await world();
    await expect(tx(async (db) => { await emit(db, { type: 'test', userId: `U-${CP}`, app: 'customer', dedupe: 'x' }); throw new Error('boom'); })).rejects.toThrow();
    expect((await inbox('customer', CP)).items).toHaveLength(0);
  });
});

describe('inbox', () => {
  it('reads, counts and keeps people apart', async () => {
    await world();
    await order();
    const [n] = (await inbox('vendor', VP)).items;
    expect((await call('GET', 'vendor', 'notifications/unread-count', OP)).json().unread).toBe(0);
    await call('POST', 'vendor', 'notifications/read', OP, { ids: [n.id] });
    expect((await call('GET', 'vendor', 'notifications/unread-count', VP)).json().unread).toBe(1);
    expect((await call('POST', 'vendor', 'notifications/read', VP, { ids: [n.id] })).json().unread).toBe(0);
    expect((await call('GET', 'vendor', `notifications?after=${n.id}`, VP)).json().items).toHaveLength(0);
  });
  it('shows Hindi when asked', async () => {
    await world(); await order();
    expect((await call('GET', 'vendor', 'notifications?lang=hi', VP)).json().items[0].title).toBe('नया पिकअप अनुरोध');
  });
});

describe('sender', () => {
  it('does nothing until a key is uploaded, then sends offers data-only', async () => {
    await world(); await order();
    expect(await sendQueued()).toBe(0);
    const sent = fake();
    expect(await sendQueued()).toBe(1);
    expect(sent[0]).toMatchObject({ urgent: true, channelId: 'new_orders' });
    expect(sent[0].title).toBeUndefined();
    expect((await pool.query(`select status from push_outbox`)).rows).toEqual([{ status: 'sent' }]);
    expect(await sendQueued()).toBe(0);
  });
  it('revokes a dead token, retries a busy one, drops an expired notification', async () => {
    await world(); await order();
    fake(() => ({ ok: false, code: 'UNREGISTERED', retry: false, badToken: true }));
    await sendQueued();
    expect((await pool.query(`select revoked_at from device_tokens where app = 'vendor'`)).rows[0].revoked_at).not.toBeNull();
    expect((await pool.query(`select status from push_outbox`)).rows[0].status).toBe('failed');

    await pool.query('truncate push_outbox, notifications');
    await tx((db) => emit(db, { type: 'order.enroute', userId: `U-${CP}`, dedupe: 'e1', data: { orderId: 'O' } }));
    fake(() => ({ ok: false, code: 'UNAVAILABLE', retry: true, badToken: false }));
    await sendQueued();
    const r = (await pool.query(`select status, attempts, next_attempt_at > now() as later from push_outbox`)).rows[0];
    expect(r).toMatchObject({ status: 'queued', attempts: 1, later: true });

    await pool.query('truncate push_outbox, notifications');
    await pool.query(`update device_tokens set revoked_at = null`);
    await tx((db) => emit(db, { type: 'offer.new', userId: `U-${VP}`, dedupe: 'o1', expiresAt: new Date(Date.now() - 1000) }));
    const sent = fake();
    await sendQueued();
    expect(sent).toHaveLength(0);
    expect((await pool.query(`select status, error_code from push_outbox`)).rows[0]).toMatchObject({ status: 'dropped', error_code: 'expired' });
  });
});

const H = { 'x-requested-with': 'scrapwale-admin', 'content-type': 'application/json' };
const cookies = (r: any) => (r.cookies as { name: string; value: string }[]).map((c) => `${c.name}=${c.value}`).join('; ');
async function signIn(email = 'admin@t.test') {
  const l = await app.inject({ method: 'POST', url: '/v1/admin/auth/login', headers: H, payload: { email, password: 'pw-pw-pw-pw' } });
  const t = await app.inject({ method: 'POST', url: '/v1/admin/auth/totp', headers: { ...H, cookie: cookies(l) }, payload: { email, code: '123456' } });
  return cookies(t);
}
const rpc = (cookie: string, name: string, ...args: unknown[]) => app.inject({ method: 'POST', url: `/v1/admin/rpc/${name}`, headers: { ...H, cookie }, payload: { args } });

describe('CRM key upload', () => {
  it('refuses junk, stores a service account encrypted, and never returns it', async () => {
    const c = await signIn();
    expect((await rpc(c, 'secrets.set', 'fcm_service_account', 'hello')).statusCode).toBe(400);
    const sa = JSON.stringify({ type: 'service_account', project_id: 'scrapwale-test', client_email: 'a@b.iam.gserviceaccount.com', private_key: '-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----\n' });
    expect((await rpc(c, 'secrets.set', 'fcm_service_account', sa)).statusCode).toBe(200);
    const st = (await rpc(c, 'secrets.status')).json().result.fcm_service_account;
    expect(st).toMatchObject({ set: true, hint: 'scrapwale-test' });
    expect(JSON.stringify(st)).not.toContain('PRIVATE');
    expect((await pool.query(`select ciphertext from app_secrets where name = 'fcm_service_account'`)).rows[0].ciphertext).not.toContain('PRIVATE');
    expect((await rpc(c, 'notifications.status')).json().result).toMatchObject({ configured: true, project: 'scrapwale-test' });
  });
  it('test push needs a registered phone', async () => {
    await world();
    const c = await signIn();
    expect((await rpc(c, 'notifications.testPush', '9899999999')).statusCode).toBe(400);
    expect((await rpc(c, 'notifications.testPush', '9833333333')).json().result).toEqual({ sent: 1 });
    expect((await inbox('customer', CP)).items[0].type).toBe('test');
  });
});

describe('CRM live alerts', () => {
  it('announces an order that needs a vendor once, and lists it for the bell', async () => {
    const { alertCrmNoVendor, addClient } = await import('../src/notifications/adminStream.js');
    await world(); // vendor A is far from nothing: use an unserved pincode far from every vendor so matching gives up
    const id = await tx((db) => createOrder(db, { customerId: 'C1', pincode: '999999', lat: 12.9, lng: 77.6, items: [{ subtypeId: 'iron', estKg: 5 }] }));
    const got: string[] = [];
    const rm = addClient({ write: (s) => got.push(s), end: () => {} });
    expect(await alertCrmNoVendor()).toBe(1);
    expect(await alertCrmNoVendor()).toBe(0);
    rm();
    expect(got.join('')).toContain(`"orderId":"${id}"`);
    const c = await signIn();
    const list = (await rpc(c, 'alerts.list')).json().result;
    expect(list.count).toBe(1);
    expect(list.items[0].orderId).toBe(id);
  });
  it('the stream needs a signed-in staff member', async () => {
    expect((await app.inject({ method: 'GET', url: '/v1/admin/stream' })).statusCode).toBe(401);
  });
});
