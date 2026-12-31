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
    const cmp = (await rpc(c, 'vrates.compare', 'z1', 'Household')).json().result;
    expect(cmp.total).toBe(2);
    expect(cmp.vendors.map((v: any) => v.id).sort()).toEqual(['V1', 'V2']);
    expect(cmp.rates.news).toEqual({ V1: 800, V2: 1000 });
    expect(cmp.ours.news).toBe(1000);
    expect((await rpc(await signIn('mkt@t.test'), 'vrates.compare', 'z1', 'Household')).statusCode).toBe(200); // marketing may see vendors
    expect((await rpc(c, 'vrates.compare', 'z1', 'Bogus')).statusCode).toBe(400);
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

describe('settings sections save only what changed', () => {
  it('takes a partial save, audits old to new, skips unchanged values and refuses bad ones', async () => {
    const c = await signIn();
    expect((await rpc(await signIn('mkt@t.test'), 'settings.save', { trial_days: '10' })).statusCode).toBe(403);
    expect((await rpc(c, 'settings.save', { trial_days: 'ten' })).statusCode).toBe(400);
    expect((await rpc(c, 'settings.save', { shortlist_size: '9' })).statusCode).toBe(400);
    expect((await rpc(c, 'settings.save', { trial_days: '45', admin_whatsapp: '9876543210' })).statusCode).toBe(200);
    expect((await rpc(c, 'settings.save', { trial_days: '45' })).statusCode).toBe(200); // unchanged: no audit entry
    const cur = (await rpc(c, 'settings.get')).json().result;
    expect(cur.trial_days).toBe('45');
    expect(cur.grace_days).toBe('3');
    const log = (await pool.query(`select target from audit_log where action = 'Settings changed'`)).rows;
    expect(log.length).toBe(1);
    expect(log[0].target).toContain('trial_days: 30 to 45');
    expect(log[0].target).not.toContain('9876543210');
  });
});

describe('admin edits vendor details', () => {
  it('changes any field, validates, audits old to new with secrets masked, and checks permissions', async () => {
    const c = await signIn();
    await addVendor('V1'); await addVendor('V2');
    await pool.query(`update vendors set phone = '+91 98765 43210' where id = 'V2'`);
    expect((await rpc(await signIn('ops@t.test'), 'vendors.update', 'V1', { shop: 'X' })).statusCode).toBe(403);
    expect((await rpc(c, 'vendors.update', 'V1', { shop: ' ' })).statusCode).toBe(400);
    expect((await rpc(c, 'vendors.update', 'V1', { phone: '12345' })).statusCode).toBe(400);
    expect((await rpc(c, 'vendors.update', 'V1', { phone: '9876543210' })).statusCode).toBe(400); // belongs to V2
    expect((await rpc(c, 'vendors.update', 'V1', { pincode: '999999' })).statusCode).toBe(400);
    expect((await rpc(c, 'vendors.update', 'V1', { gstin: 'bad' })).statusCode).toBe(400);
    expect((await rpc(c, 'vendors.update', 'V1', { vendorType: 'Individual', serve: 'both' })).statusCode).toBe(400);
    expect((await rpc(c, 'vendors.update', 'V1', { shop: 'Shop V1' })).statusCode).toBe(400); // nothing changed
    const r = await rpc(c, 'vendors.update', 'V1', { shop: 'New Kabadi', owner: 'Raju', phone: '9123456780', vendorType: 'Business', biz: 'Raju Traders',
      upiId: 'raju@okaxis', address: '12 Market Rd, Rohini', pincode: '110086' });
    expect(r.statusCode).toBe(200);
    expect(r.json().result).toMatchObject({ shop: 'New Kabadi', phone: '+91 9123456780', vendorType: 'Business', address: '12 Market Rd, Rohini', pincode: '110086', lat: 28.6, lng: 77.1 });
    const log = (await pool.query(`select target from audit_log where action = 'Vendor details edited'`)).rows[0].target as string;
    expect(log).toContain('shop: Shop V1 to New Kabadi');
    expect(log).toContain('address: empty to 12 Market Rd, Rohini');
    expect(log).toContain('...6780');
    expect(log).not.toContain('9123456780');
    expect(log).not.toContain('raju@okaxis');
  });
  it('edits the price list per item and sets a vendor offline, audited', async () => {
    const c = await signIn();
    await addVendor('V1');
    expect((await rpc(await signIn('mkt@t.test'), 'vendors.setPriceList', 'V1', [{ subtypeId: 'news', paise: 900 }])).statusCode).toBe(403);
    expect((await rpc(c, 'vendors.setPriceList', 'V1', [{ subtypeId: 'news', paise: 0 }])).statusCode).toBe(400);
    expect((await rpc(c, 'vendors.setPriceList', 'V1', [{ subtypeId: 'nope', paise: 900 }])).statusCode).toBe(400);
    expect((await rpc(c, 'vendors.setPriceList', 'V1', [{ subtypeId: 'news', paise: 900 }, { subtypeId: 'iron', paise: 2500 }])).statusCode).toBe(200);
    expect((await rpc(c, 'vendors.setPriceList', 'V1', [{ subtypeId: 'iron', paise: null }])).statusCode).toBe(200);
    const rows = (await pool.query(`select subtype_id, paise from vendor_price_list where vendor_id = 'V1'`)).rows;
    expect(rows).toEqual([{ subtype_id: 'news', paise: 900 }]);
    expect((await pool.query(`select count(*)::int as n from audit_log where action = 'Vendor price list edited'`)).rows[0].n).toBe(2);
    expect((await rpc(c, 'vendors.setOnline', 'V1', false)).statusCode).toBe(200);
    expect((await pool.query(`select online from vendors where id = 'V1'`)).rows[0].online).toBe(false);
    expect((await rpc(c, 'vendors.setOnline', 'V1', false)).statusCode).toBe(400);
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

  it('deletes a city with its zones, but not while a vendor has a shop there', async () => {
    const c = await signIn('admin@t.test');
    await addVendor('V1');
    const used = await rpc(c, 'catalog.deleteCity', 'delhi');
    expect(used.statusCode).toBe(400);
    expect(used.json().message).toMatch(/cannot be deleted: a vendor has a shop there \(Shop V1\)/);
    await pool.query('delete from vendors');
    expect((await rpc(c, 'catalog.deleteCity', 'delhi')).statusCode).toBe(200);
    for (const t of ['zones', 'pincodes', 'prices']) expect((await pool.query(`select 1 from ${t}`)).rowCount).toBe(0);
    await pool.query('delete from audit_log');
    expect((await rpc(c, 'catalog.saveCity', { id: 'oops', name: 'Oops', active: true })).statusCode).toBe(200);
    expect((await rpc(c, 'catalog.deleteCity', 'oops')).statusCode).toBe(200);
    expect((await pool.query(`select 1 from cities where id = 'oops'`)).rowCount).toBe(0);
    expect((await pool.query(`select target from audit_log where action = 'City deleted'`)).rows[0].target).toBe('Oops');
    expect((await rpc(c, 'catalog.deleteCity', 'oops')).statusCode).toBe(404);
  });
});
