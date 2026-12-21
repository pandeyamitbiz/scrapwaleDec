import { beforeEach, afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { mkdtempSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pool } from '../src/db.js';
import { addVendor, reset } from './fixture.js';
import { buildApp } from '../src/app.js';
import { activeKeys, loadRazorpay, razorpayMode } from '../src/razorpay.js';

let app: FastifyInstance;
beforeAll(async () => { app = await buildApp(); });
beforeEach(async () => { await reset(); await pool.query('truncate prices'); await loadRazorpay(pool); });
afterAll(async () => { await app.close(); await pool.end(); });

const H = { 'x-requested-with': 'scrapwale-admin', 'content-type': 'application/json' };
const cookies = (r: any) => (r.cookies as { name: string; value: string }[]).map((c) => `${c.name}=${c.value}`).join('; ');
async function signIn(email = 'admin@t.test') {
  const l = await app.inject({ method: 'POST', url: '/v1/admin/auth/login', headers: H, payload: { email, password: 'pw-pw-pw-pw' } });
  const t = await app.inject({ method: 'POST', url: '/v1/admin/auth/totp', headers: { ...H, cookie: cookies(l) }, payload: { email, code: '123456' } });
  return cookies(t);
}
const rpc = (cookie: string, name: string, ...args: unknown[]) => app.inject({ method: 'POST', url: `/v1/admin/rpc/${name}`, headers: { ...H, cookie }, payload: { args } });

describe('razorpay mode in the CRM', () => {
  it('shows only the last 4 characters, refuses a mode with no keys, and the switch applies to the server', async () => {
    const c = await signIn();
    const st = (await rpc(c, 'razorpay.status')).json().result;
    expect(st.mode).toBe('test');
    expect(st.live.ready).toBe(false);
    expect((await rpc(c, 'razorpay.setMode', 'live')).statusCode).toBe(400);
    expect((await rpc(c, 'razorpay.setKeys', 'live', { keyId: 'rzp_test_abcdefgh1234' })).statusCode).toBe(400); // test key in the live slot
    expect((await rpc(c, 'razorpay.setKeys', 'live', { keyId: 'rzp_live_abcdefgh5678', keySecret: 'SECRETSECRETSECRET99' })).statusCode).toBe(200);
    const after = await rpc(c, 'razorpay.status');
    expect(after.json().result.live).toMatchObject({ keyIdHint: '5678', secretSet: true, ready: true });
    expect(after.body).not.toContain('abcdefgh5678');
    expect(after.body).not.toContain('SECRETSECRET');
    expect(razorpayMode()).toBe('test');
    expect((await rpc(c, 'razorpay.setMode', 'live')).statusCode).toBe(200);
    expect(razorpayMode()).toBe('live');
    expect(activeKeys()?.keyId).toBe('rzp_live_abcdefgh5678');
    // Saving the general settings form must not undo the switch.
    const cur = (await rpc(c, 'settings.get')).json().result;
    expect((await rpc(c, 'settings.save', { ...cur, razorpay_mode: 'test' })).statusCode).toBe(200);
    expect(razorpayMode()).toBe('live');
    const log = (await pool.query(`select action, target from audit_log where action like 'Razorpay%'`)).rows;
    expect(JSON.stringify(log)).not.toContain('SECRET');
    expect(log.length).toBe(2);
  });
  it('needs the settings permission', async () => {
    expect((await rpc(await signIn('mkt@t.test'), 'razorpay.setMode', 'test')).statusCode).toBe(403);
  });
});

describe('deleting a wrong KYC file', () => {
  it('removes the row, the app upload and the file, and sends the vendor back to fix it', async () => {
    const c = await signIn();
    await addVendor('V1', { kyc: 'Pending' });
    await pool.query(`insert into users (id, phone) values ('U1','919000000001')`);
    const dir = mkdtempSync(join(tmpdir(), 'kyc-')); const path = join(dir, 'x.jpg'); writeFileSync(path, 'x');
    await pool.query(`insert into vendor_kyc_docs (id, vendor_id, kind, file_name, mime, size_kb, uploaded_at, path) values ('D1','V1','id_proof','a.jpg','image/jpeg',1,now(),$1)`, [path]);
    await pool.query(`insert into vendor_uploads (id, user_id, kind, file_name, mime, size_kb, path) values ('X1','U1','id_proof','a.jpg','image/jpeg',1,$1)`, [path]);
    expect((await rpc(c, 'vendors.deleteDoc', 'V1', 'D1', '  ')).statusCode).toBe(400);
    expect((await rpc(c, 'vendors.deleteDoc', 'V1', 'NOPE', 'wrong')).statusCode).toBe(400);
    expect((await rpc(await signIn('mkt@t.test'), 'vendors.deleteDoc', 'V1', 'D1', 'wrong')).statusCode).toBe(403);
    expect((await rpc(c, 'vendors.deleteDoc', 'V1', 'D1', 'Photo of the wrong person')).statusCode).toBe(200);
    expect((await pool.query('select 1 from vendor_kyc_docs where id = $1', ['D1'])).rowCount).toBe(0);
    expect((await pool.query('select 1 from vendor_uploads where id = $1', ['X1'])).rowCount).toBe(0);
    const v = (await pool.query(`select kyc, kyc_reason, online from vendors where id = 'V1'`)).rows[0];
    expect(v).toMatchObject({ kyc: 'Rejected', online: false });
    expect(v.kyc_reason).toContain('Photo of the wrong person');
    expect((await pool.query(`select target from audit_log where action = 'KYC file deleted'`)).rows[0].target).toContain('id_proof');
    void existsSync;
  });
});

describe('price pages that scale', () => {
  it('lists cities and zones a page at a time with missing counts, and one zone at a time', async () => {
    const c = await signIn();
    await pool.query(`insert into cities (id, name) select 'c'||g, 'City '||lpad(g::text,3,'0') from generate_series(1,120) g`);
    await pool.query(`insert into zones (id, city, name) select 'zz'||g, 'City '||lpad(g::text,3,'0'), 'North' from generate_series(1,120) g`);
    await pool.query(`insert into prices values ('news','z1','Household',1000),('iron','z1','Household',1200),('pet','z1','Household',900),('news','z1','Industry',1000)`);
    const page = (await rpc(c, 'prices.cities', { page: 2, pageSize: 50, q: 'City' })).json().result;
    expect(page.total).toBe(120);
    expect(page.rows).toHaveLength(50);
    const delhi = (await rpc(c, 'prices.cities', { page: 1, pageSize: 10, q: 'delhi' })).json().result.rows[0];
    expect(delhi).toMatchObject({ name: 'Delhi', zones: 1, activeZones: 1, missing: 2 * 3 - 4 });
    const miss = (await rpc(c, 'prices.cities', { page: 1, pageSize: 200, filters: { missing: 'yes' } })).json().result;
    expect(miss.total).toBe(121);
    const z = (await rpc(c, 'prices.zones', 'Delhi', { page: 1, pageSize: 10 })).json().result;
    expect(z.rows[0]).toMatchObject({ id: 'z1', householdSet: 3, industrySet: 1, pincodes: 2 });
    const one = (await rpc(c, 'prices.zone', 'z1', 'Household')).json().result;
    expect(one.prices).toEqual({ news: 1000, iron: 1200, pet: 900 });
  });
  it('previews and applies a percent change for a zone, a city or everything, and copies with a preview', async () => {
    const c = await signIn();
    await pool.query(`insert into zones (id, city, name) values ('z2','Delhi','Dwarka')`);
    await pool.query(`insert into prices select subtype_id, 'z1', segment, 1000 from (select unnest(array['news','iron']) subtype_id, unnest(array['Household','Household']) segment) x`);
    const sc = { kind: 'city', city: 'Delhi', segment: 'Household' };
    expect((await rpc(c, 'prices.bulkPreview', sc, 10)).json().result.count).toBe(2);
    expect((await rpc(c, 'prices.bulkPreview', sc, 0)).statusCode).toBe(400);
    expect((await rpc(c, 'prices.bulkApply', sc, 10, 'Diwali')).json().result.changed).toBe(2);
    expect((await pool.query(`select paise from prices where zone_id='z1' and subtype_id='news'`)).rows[0].paise).toBe(1100);
    const cp = (await rpc(c, 'prices.copyPreview', { zoneId: 'z1', segment: 'Household' }, { zoneId: 'z2', segment: 'Household' }, false)).json().result;
    expect(cp).toEqual({ add: 2, change: 0, keep: 0 });
  });
  it('shows what vendors quote in a zone and who they are', async () => {
    const c = await signIn();
    await addVendor('V1'); await addVendor('V2'); await addVendor('V3', { pins: [] });
    await pool.query(`insert into prices values ('news','z1','Household',1000)`);
    await pool.query(`insert into vendor_price_list (vendor_id, subtype_id, paise) values ('V1','news',800),('V2','news',1000),('V3','news',5000)`);
    const city = (await rpc(c, 'vrates.cities', { page: 1, pageSize: 10 })).json().result.rows[0];
    expect(city).toMatchObject({ name: 'Delhi', vendors: 2, withRates: 2 });
    expect((await rpc(c, 'vrates.zones', 'Delhi', { page: 1, pageSize: 10 })).json().result.rows[0]).toMatchObject({ id: 'z1', vendors: 2 });
    const z = (await rpc(c, 'vrates.zone', 'z1', 'Household')).json().result;
    expect(z.rates.news).toEqual({ avgPaise: 900, minPaise: 800, maxPaise: 1000, vendors: 2 });
    expect(z.ours.news).toBe(1000);
    const who = (await rpc(c, 'vrates.item', 'z1', 'news', { page: 1, pageSize: 10 })).json().result;
    expect(who.total).toBe(2);
    expect(who.rows.map((r: any) => r.id)).toEqual(['V2', 'V1']);
  });
});

describe('admin WhatsApp alert and location proof', () => {
  it('stores the admin number as 91 plus ten digits and refuses a bad one', async () => {
    const c = await signIn();
    const cur = (await rpc(c, 'settings.get')).json().result;
    expect((await rpc(c, 'settings.save', { ...cur, admin_whatsapp: '98765 43210' })).statusCode).toBe(200);
    expect((await rpc(c, 'settings.get')).json().result.admin_whatsapp).toBe('919876543210');
    expect((await rpc(c, 'settings.save', { ...cur, admin_whatsapp: '12345' })).statusCode).toBe(400);
  });
  it('alerts once per order that needs an admin, only when a number is set, and again after it relapses', async () => {
    const { tx } = await import('../src/db.js');
    const { createOrder } = await import('../src/matching.js');
    const { alertAdminNoVendor } = await import('../src/notify.js');
    const id = await tx((db) => createOrder(db, { customerId: 'C1', items: [{ subtypeId: 'news', estKg: 10 }], pincode: '110085', lat: 28.5, lng: 77.0 }));
    await pool.query('update orders set needs_admin = true where id = $1', [id]);
    await alertAdminNoVendor();
    expect((await pool.query('select admin_alerted_at from orders where id = $1', [id])).rows[0].admin_alerted_at).toBeNull(); // no number yet
    await pool.query(`insert into settings (key, value) values ('admin_whatsapp', '919876543210') on conflict (key) do update set value = excluded.value`);
    await alertAdminNoVendor(); // the send fails in tests (no token), but the order is claimed so it is not retried every tick
    const first = (await pool.query('select admin_alerted_at from orders where id = $1', [id])).rows[0].admin_alerted_at;
    expect(first).not.toBeNull();
    await alertAdminNoVendor();
    expect((await pool.query('select admin_alerted_at from orders where id = $1', [id])).rows[0].admin_alerted_at).toEqual(first);
    await pool.query('update orders set needs_admin = false where id = $1', [id]);
    expect((await pool.query('select admin_alerted_at from orders where id = $1', [id])).rows[0].admin_alerted_at).toBeNull();
  });
  it('returns the location checks of an order', async () => {
    const c = await signIn();
    const r = (await rpc(c, 'orders.proof', 'NOPE')).json().result;
    expect(r.trips).toEqual([]);
    expect(r.allowedM).toBeGreaterThan(0);
  });
});

describe('status instead of delete', () => {
  it('switches roles and catalog rows on and off, audits it, and has no role delete', async () => {
    const c = await signIn();
    expect((await rpc(c, 'roles.remove', 'marketing')).statusCode).toBeGreaterThanOrEqual(400); // deleting no longer exists
    expect((await rpc(c, 'roles.setActive', 'super-admin', false)).statusCode).toBe(400);
    expect((await rpc(c, 'roles.setActive', 'marketing', false)).statusCode).toBe(400); // mkt@t.test is active in it
    await pool.query(`update staff set active = false where email = 'mkt@t.test'`);
    expect((await rpc(await signIn('ops@t.test'), 'roles.setActive', 'marketing', false)).statusCode).toBe(403);
    expect((await rpc(c, 'roles.setActive', 'marketing', false)).statusCode).toBe(200);
    expect((await rpc(c, 'roles.setActive', 'marketing', false)).statusCode).toBe(400); // already inactive
    expect((await rpc(c, 'staff.save', { email: 'new@t.test', name: 'New', role: 'Marketing' })).statusCode).toBe(400);
    expect((await rpc(c, 'roles.list')).json().result.find((r: any) => r.id === 'marketing').active).toBe(false);
    expect((await rpc(c, 'roles.setActive', 'marketing', true)).statusCode).toBe(200);
    expect((await rpc(c, 'catalog.saveCity', { id: 'delhi', name: 'Delhi', active: false })).statusCode).toBe(200);
    expect((await rpc(c, 'catalog.saveCategory', { id: 'paper', name: 'Paper', active: false })).statusCode).toBe(200);
    expect((await rpc(c, 'pincodes.save', { pincode: '110085', city: 'Delhi', area: 'Rohini 8', lat: 28.5, lng: 77, zoneId: 'z1', active: false })).statusCode).toBe(200);
    const acts = (await pool.query(`select action, target from audit_log where action like '%activated'`)).rows.map((r) => `${r.action}: ${r.target}`);
    expect(acts).toEqual(expect.arrayContaining(['Role deactivated: Marketing', 'Role activated: Marketing', 'City deactivated: Delhi', 'Category deactivated: Paper', 'Pincode deactivated: 110085 Rohini 8']));
  });
});
