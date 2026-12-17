import { beforeEach, afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { pool, tx } from '../src/db.js';
import { addVendor, reset } from './fixture.js';
import { buildApp } from '../src/app.js';
import { createOrder } from '../src/matching.js';

let app: FastifyInstance;
beforeAll(async () => { app = await buildApp(); });
beforeEach(reset);
afterAll(async () => { await app.close(); await pool.end(); });

const H = { 'x-requested-with': 'scrapwale-admin', 'content-type': 'application/json' };
const cookies = (r: any) => (r.cookies as { name: string; value: string }[]).map((c) => `${c.name}=${c.value}`).join('; ');
async function signIn(email = 'admin@t.test') {
  const l = await app.inject({ method: 'POST', url: '/v1/admin/auth/login', headers: H, payload: { email, password: 'pw-pw-pw-pw' } });
  expect(l.statusCode).toBe(200);
  const t = await app.inject({ method: 'POST', url: '/v1/admin/auth/totp', headers: { ...H, cookie: cookies(l) }, payload: { email, code: '123456' } });
  expect(t.statusCode).toBe(200);
  return cookies(t);
}
const rpc = (cookie: string, name: string, ...args: unknown[]) => app.inject({ method: 'POST', url: `/v1/admin/rpc/${name}`, headers: { ...H, cookie }, payload: { args } });

describe('super admin is hidden from other staff', () => {
  async function setup() {
    await pool.query(`insert into roles (id, name) values ('admin-role','Admin')`);
    for (const perm of ['roles.edit', 'orders.view']) await pool.query('insert into role_permissions (role_id, permission) values ($1,$2)', ['admin-role', perm]);
    await pool.query(`update staff set role_id = 'admin-role' where email = 'ops@t.test'`);
    return { sup: await signIn(), adm: await signIn('ops@t.test') };
  }
  it('omits super admins from staff and role lists, but a super admin still sees them', async () => {
    const { sup, adm } = await setup();
    const a = (await rpc(adm, 'staff.list')).json().result.map((s: any) => s.email);
    expect(a).toContain('ops@t.test'); expect(a).not.toContain('admin@t.test');
    expect((await rpc(adm, 'roles.list')).json().result.map((r: any) => r.name)).not.toContain('Super Admin');
    expect((await rpc(sup, 'staff.list')).json().result.map((s: any) => s.email)).toContain('admin@t.test');
    expect((await rpc(sup, 'roles.list')).json().result.map((r: any) => r.name)).toContain('Super Admin');
  });
  it('rejects every change aimed at a super admin, and cannot make anyone a super admin', async () => {
    const { adm } = await setup();
    const t = 'admin@t.test';
    for (const [name, args] of [['staff.save', [{ email: t, name: 'X', role: 'Admin' }]], ['staff.save', [{ email: t, name: 'X', role: 'Super Admin' }]],
      ['staff.setActive', [t, false]], ['staff.resetPassword', [t]], ['staff.resetAuthenticator', [t]]] as [string, unknown[]][])
      expect((await rpc(adm, name, ...args)).statusCode, name).toBe(404);
    expect((await rpc(adm, 'staff.save', { email: 'new@t.test', name: 'N', role: 'Super Admin' })).statusCode).toBe(400);
    expect((await rpc(adm, 'staff.save', { email: 'mkt@t.test', name: 'Mkt', role: 'Super Admin' })).statusCode).toBe(400);
    expect((await rpc(adm, 'staff.save', { email: 'mkt@t.test', name: 'Mkt', role: 'Admin' })).statusCode).toBe(200);
    expect((await pool.query(`select a.name, r.locked from staff a join roles r on r.id = a.role_id where email = $1`, [t])).rows[0]).toMatchObject({ name: 'Admin', locked: true });
    expect((await pool.query(`select active from staff where email = $1`, [t])).rows[0].active).toBe(true);
  });
});

describe('auth', () => {
  it('changes your own password only with the current one, and signs out your other sessions', async () => {
    const a = await signIn(), b = await signIn();
    const change = (current: string, next: string) => app.inject({ method: 'POST', url: '/v1/admin/auth/password', headers: { ...H, cookie: a }, payload: { current, next } });
    expect((await change('nope', 'a-much-longer-pw')).statusCode).toBe(400);
    expect((await change('pw-pw-pw-pw', 'short')).statusCode).toBe(400);
    expect((await change('pw-pw-pw-pw', 'a-much-longer-pw')).statusCode).toBe(200);
    expect((await rpc(a, 'roles.list')).statusCode).toBe(200);
    expect((await rpc(b, 'roles.list')).statusCode).toBe(401);
  });
  it('a Super Admin can reset another password, but not their own', async () => {
    const admin = await signIn(), ops = await signIn('ops@t.test');
    expect((await rpc(admin, 'staff.resetPassword', 'admin@t.test')).statusCode).toBe(400);
    const temp = (await rpc(admin, 'staff.resetPassword', 'ops@t.test')).json().result.tempPassword as string;
    expect((await rpc(ops, 'orders.list', { page: 1, pageSize: 5 })).statusCode).toBe(401);
    const l = await app.inject({ method: 'POST', url: '/v1/admin/auth/login', headers: H, payload: { email: 'ops@t.test', password: temp } });
    expect(l.statusCode).toBe(200);
  });
  it('rejects a wrong password, and locks after 5 wrong attempts', async () => {
    for (let i = 0; i < 5; i++) expect((await app.inject({ method: 'POST', url: '/v1/admin/auth/login', headers: H, payload: { email: 'admin@t.test', password: 'nope' } })).statusCode).toBe(401);
    const r = await app.inject({ method: 'POST', url: '/v1/admin/auth/login', headers: H, payload: { email: 'admin@t.test', password: 'pw-pw-pw-pw' } });
    expect(r.statusCode).toBe(429);
  });
  it('needs the second step before any data, and refuses calls without a session or without the CSRF header', async () => {
    expect((await app.inject({ method: 'POST', url: '/v1/admin/rpc/orders.list', headers: H, payload: { args: [{ page: 1, pageSize: 5 }] } })).statusCode).toBe(401);
    const c = await signIn();
    expect((await app.inject({ method: 'POST', url: '/v1/admin/rpc/orders.list', headers: { 'content-type': 'application/json', cookie: c }, payload: { args: [] } })).statusCode).toBe(403);
    expect((await rpc(c, 'orders.list', { page: 1, pageSize: 5 })).statusCode).toBe(200);
  });
  it('enrols an authenticator on first sign-in and then needs a real code', async () => {
    const l = await app.inject({ method: 'POST', url: '/v1/admin/auth/login', headers: H, payload: { email: 'ops@t.test', password: 'pw-pw-pw-pw' } });
    const secret = l.json().enroll.secret as string;
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    const { totp } = await import('../src/security.js');
    const ok = await app.inject({ method: 'POST', url: '/v1/admin/auth/totp', headers: { ...H, cookie: cookies(l) }, payload: { email: 'ops@t.test', code: totp(secret) } });
    expect(ok.statusCode).toBe(200);
    expect((await pool.query(`select totp_secret from staff where email='ops@t.test'`)).rows[0].totp_secret).toBe(secret);
  });
  it('with ADMIN_REQUIRE_TOTP off, a password alone signs in and no code step exists', async () => {
    process.env.ADMIN_REQUIRE_TOTP = 'false';
    try {
      const l = await app.inject({ method: 'POST', url: '/v1/admin/auth/login', headers: H, payload: { email: 'admin@t.test', password: 'pw-pw-pw-pw' } });
      expect(l.statusCode).toBe(200);
      expect(l.json().needsTotp).toBe(false);
      expect((await rpc(cookies(l), 'roles.list')).statusCode).toBe(200);
      expect((await app.inject({ method: 'POST', url: '/v1/admin/auth/login', headers: H, payload: { email: 'admin@t.test', password: 'wrong' } })).statusCode).toBe(401);
      expect((await app.inject({ method: 'POST', url: '/v1/admin/auth/totp', headers: { ...H, cookie: cookies(l) }, payload: { email: 'admin@t.test', code: '123456' } })).statusCode).toBe(400);
    } finally { process.env.ADMIN_REQUIRE_TOTP = 'true'; }
  });
  it('checks permissions from the database on every call', async () => {
    const c = await signIn('ops@t.test');
    expect((await rpc(c, 'roles.list')).statusCode).toBe(403);
    expect((await rpc(c, 'orders.list', { page: 1, pageSize: 5 })).statusCode).toBe(200);
    await pool.query(`delete from role_permissions where role_id = 'operations' and permission = 'orders.view'`);
    expect((await rpc(c, 'orders.list', { page: 1, pageSize: 5 })).statusCode).toBe(403);
  });
  it('a disabled staff member loses their session', async () => {
    const c = await signIn('ops@t.test');
    await pool.query(`update staff set active = false where email = 'ops@t.test'`);
    expect((await rpc(c, 'orders.list', { page: 1, pageSize: 5 })).statusCode).toBe(403);
  });
});

describe('admin actions', () => {
  it('manual dispatch of a split order writes events and an audit row in one go', async () => {
    await addVendor('P', { cats: ['paper'], online: false, offsetLat: 0.01 }); await addVendor('M', { cats: ['metal'], online: false, offsetLat: 0.02 });
    const id = await tx((db) => createOrder(db, { customerId: 'C1', items: [{ subtypeId: 'news', estKg: 5 }, { subtypeId: 'iron', estKg: 5 }], pincode: '110085', lat: 28.5, lng: 77.0 }));
    const c = await signIn('ops@t.test');
    const el = (await rpc(c, 'orders.eligibleVendors', id)).json().result as any[];
    expect(el.map((v) => [v.id, v.coversIdx, v.coversAll])).toEqual([['P', [0], false], ['M', [1], false]]);
    expect((await rpc(c, 'orders.assign', id, 'P', [0])).statusCode).toBe(200);
    expect((await rpc(c, 'orders.assign', id, 'P', [1])).statusCode).toBe(400); // P does not buy metal
    expect((await rpc(c, 'orders.assign', id, 'M', [1])).statusCode).toBe(200);
    const o = (await rpc(c, 'orders.get', id)).json().result;
    expect(o.status).toBe('Assigned'); expect(o.assignments.map((a: any) => [a.vendorId, a.itemIdx, a.status, a.source])).toEqual([['P', [0], 'Accepted', 'Admin'], ['M', [1], 'Accepted', 'Admin']]);
    const log = (await pool.query(`select action from audit_log order by id`)).rows.map((r) => r.action);
    expect(log).toEqual(['Manual dispatch (partial)', 'Manual dispatch (partial)']);
  });
  it('rolls back the change when the audit row cannot be written', async () => {
    await addVendor('V1');
    const c = await signIn('admin@t.test');
    await pool.query(`alter table audit_log add constraint no_audit check (action <> 'Price changed')`);
    try { expect((await rpc(c, 'catalog.setPrice', 'news|z1|Household', 2000)).statusCode).toBe(500); }
    finally { await pool.query('alter table audit_log drop constraint no_audit'); }
    expect((await pool.query(`select paise from prices where subtype_id='news' and segment='Household'`)).rows[0].paise).toBe(1000);
  });
  it('edits prices, keeps history, and validates', async () => {
    const c = await signIn('admin@t.test');
    expect((await rpc(c, 'catalog.setPrice', 'news|z1|Household', 0)).statusCode).toBe(400);
    expect((await rpc(c, 'catalog.setPrice', 'news|nozone|Household', 500)).statusCode).toBe(400);
    expect((await rpc(c, 'catalog.setPrice', 'news|z1|Household', 1500)).statusCode).toBe(200);
    const h = (await rpc(c, 'catalog.priceHistory', 'news|z1|Household')).json().result;
    expect(h[0]).toMatchObject({ fromPaise: 1000, toPaise: 1500, by: 'admin@t.test' });
    expect((await rpc(c, 'catalog.bulkChange', ['news|z1|Household', 'iron|z1|Household'], 10, 'festival')).json().result).toEqual({ changed: 2 });
  });
  it('imports pincodes from CSV all-or-nothing', async () => {
    const c = await signIn('admin@t.test');
    const bad = 'pincode,city,area,lat,lng,zone\n110087,Delhi,Rohini 3,28.7,77.1,Rohini\n12345,Delhi,Bad,28.7,77.1,Rohini\n';
    const r1 = (await rpc(c, 'pincodes.importCsv', bad, false)).json().result;
    expect(r1.saved).toBe(false); expect(r1.errors[0]).toMatch(/Row 3/);
    expect((await pool.query(`select count(*)::int n from pincodes`)).rows[0].n).toBe(2);
    const good = 'pincode,city,area,lat,lng,zone\n110087,Delhi,Rohini 3,28.7,77.1,Rohini\n110085,Delhi,Rohini 8 renamed,28.5,77.0,Rohini\n';
    expect((await rpc(c, 'pincodes.importCsv', good, false)).json().result).toMatchObject({ added: 1, updated: 1, saved: true });
    expect((await pool.query(`select area from pincodes where pincode='110085'`)).rows[0].area).toBe('Rohini 8 renamed');
  });
  it('vendor service pincodes must exist', async () => {
    await addVendor('V1');
    const c = await signIn('admin@t.test');
    expect((await rpc(c, 'vendors.setServicePincodes', 'V1', ['110085', '999999'])).statusCode).toBe(400);
    expect((await rpc(c, 'vendors.setServicePincodes', 'V1', ['110085', '110086'])).statusCode).toBe(200);
    expect((await rpc(c, 'vendors.get', 'V1')).json().result.servicePincodes).toEqual(['110085', '110086']);
  });
});

describe('vendor coupons', () => {
  const coupon = { id: 'cp1', code: 'free30', freeDays: 30, maxUses: 2, active: true, note: 'launch' };
  it('marketing creates a coupon and gives a vendor free subscription time, extending from the later of now and the end date', async () => {
    await addVendor('V1', { sub: 'Active' });
    const c = await signIn('mkt@t.test');
    expect((await rpc(c, 'coupons.save', coupon)).statusCode).toBe(200);
    const before = new Date((await pool.query(`select plan_ends from vendors where id='V1'`)).rows[0].plan_ends).getTime();
    expect((await rpc(c, 'coupons.redeemFor', 'cp1', 'V1')).statusCode).toBe(200);
    const after = new Date((await pool.query(`select plan_ends from vendors where id='V1'`)).rows[0].plan_ends).getTime();
    expect(Math.round((after - before) / 86400000)).toBe(30);
    expect((await rpc(c, 'coupons.redeemFor', 'cp1', 'V1')).json().message).toMatch(/already used/);
    expect((await rpc(c, 'coupons.list')).json().result[0]).toMatchObject({ code: 'FREE30', used: 1 });
  });
  it('a lapsed vendor becomes Active again; limits and switches are enforced', async () => {
    await addVendor('V1', { sub: 'Expired' }); await addVendor('V2'); await addVendor('V3'); await addVendor('P', { kyc: 'Pending' });
    await pool.query(`update vendors set plan_ends = now() - interval '5 days' where id = 'V1'`);
    const c = await signIn('mkt@t.test');
    await rpc(c, 'coupons.save', coupon);
    expect((await rpc(c, 'coupons.redeemFor', 'cp1', 'V1')).statusCode).toBe(200);
    expect((await pool.query(`select sub from vendors where id='V1'`)).rows[0].sub).toBe('Active');
    expect(new Date((await pool.query(`select plan_ends from vendors where id='V1'`)).rows[0].plan_ends).getTime()).toBeGreaterThan(Date.now() + 29 * 86400000);
    expect((await rpc(c, 'coupons.redeemFor', 'cp1', 'P')).json().message).toMatch(/approved/);
    await rpc(c, 'coupons.redeemFor', 'cp1', 'V2');
    expect((await rpc(c, 'coupons.redeemFor', 'cp1', 'V3')).json().message).toMatch(/most times/);
    await rpc(c, 'coupons.save', { ...coupon, maxUses: 5, active: false });
    expect((await rpc(c, 'coupons.redeemFor', 'cp1', 'V3')).json().message).toMatch(/switched off/);
  });
  it('only people with coupons.manage can reach coupons', async () => {
    expect((await rpc(await signIn('ops@t.test'), 'coupons.list')).statusCode).toBe(403);
  });
});
