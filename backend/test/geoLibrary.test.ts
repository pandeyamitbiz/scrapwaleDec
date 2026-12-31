import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { signAccess } from '../src/appAuth.js';
import { pool, tx } from '../src/db.js';
import { reset } from './fixture.js';
import { cleanOffice, groupPincodes, loadDistrict, lookupPincode, resolveDistrict } from '../src/geo/library.js';
import { dataGovOffices, type OfficeRow } from '../src/geo/source.js';
import { resolvePlace } from '../src/customer/locale.js';
import { loadNcr, seedGeoIfEmpty } from '../src/handlers/geo.js';

let app: FastifyInstance;
beforeAll(async () => { app = await buildApp(); });
beforeEach(async () => { await reset(); });
afterAll(async () => { await app.close(); await pool.end(); });

const H = { 'x-requested-with': 'scrapwale-admin', 'content-type': 'application/json' };
const cookies = (r: any) => (r.cookies as { name: string; value: string }[]).map((c) => `${c.name}=${c.value}`).join('; ');
async function signIn(email = 'admin@t.test') {
  const l = await app.inject({ method: 'POST', url: '/v1/admin/auth/login', headers: H, payload: { email, password: 'pw-pw-pw-pw' } });
  const t = await app.inject({ method: 'POST', url: '/v1/admin/auth/totp', headers: { ...H, cookie: cookies(l) }, payload: { email, code: '123456' } });
  return cookies(t);
}
const rpc = (cookie: string, name: string, ...args: unknown[]) => app.inject({ method: 'POST', url: `/v1/admin/rpc/${name}`, headers: { ...H, cookie }, payload: { args } });
const office = (o: Partial<OfficeRow>): OfficeRow => ({
  pincode: '122001', office: 'X BO', type: 'BO', delivery: true, district: 'GURUGRAM', state: 'HARYANA', region: 'Haryana Circle', division: 'Gurgaon Division', circle: 'Haryana Circle', lat: 28.46, lng: 77.03, ...o,
});
const count = async (t: string) => (await pool.query(`select count(*)::int as n from ${t}`)).rows[0].n as number;

describe('matching State > District to India Post', () => {
  it('maps our spellings and old names, builds new Rajasthan districts from their parents, and suggests near misses', () => {
    expect(resolveDistrict('Haryana', 'Charkhi Dadri').sourceNames).toEqual(['CHARKI DADRI']);
    expect(resolveDistrict('Haryana', 'Charkhi Dadri').name).toBe('Charkhi Dadri');
    expect(resolveDistrict('Haryana', 'Gurgaon').name).toBe('Gurugram');
    expect(resolveDistrict('Haryana', 'Mewat').name).toBe('Nuh');
    expect(resolveDistrict('uttar pradesh', 'Noida').name).toBe('Gautam Buddha Nagar');
    expect(resolveDistrict('UP', 'Gautam Buddha Nagar').sourceNames).toEqual(['GAUTAM BUDDHA NAGAR']);
    const k = resolveDistrict('Rajasthan', 'Kotputli-Behror');
    expect(k.carved?.from).toEqual(['ALWAR', 'JAIPUR']);
    expect(() => resolveDistrict('Haryana', 'Gurugrm')).toThrow(/Did you mean Gurugram/);
    expect(() => resolveDistrict('Haryna', 'Gurugram')).toThrow(/Did you mean Haryana/);
  });
});

describe('grouping post offices into pincodes', () => {
  it('names the pincode after its main office, fixes swapped points and drops stray ones', () => {
    expect(cleanOffice('Narainpur S.O (Alwar)')).toBe('Narainpur');
    expect(cleanOffice('Gurgaon H.O')).toBe('Gurgaon');
    const [p, q] = groupPincodes([
      office({ office: 'Sec 27 Noida SO', type: 'PO', lat: 23.5, lng: 78.5 }), // hundreds of km off
      office({ office: 'Gurgaon H.O', type: 'HO', lat: 28.46, lng: 77.03 }),
      office({ office: 'Basai BO', lat: 77.02, lng: 28.47 }), // swapped
      office({ pincode: '122002', office: 'DLF SO', type: 'PO', lat: 28.48, lng: 77.09 }),
      office({ pincode: '122002', office: 'X BO', lat: 28.47, lng: 77.08 }),
    ]);
    expect(p).toMatchObject({ pincode: '122001', area: 'Gurgaon', delivery: true, region: 'Haryana Circle' });
    expect(p.lat).toBeCloseTo(28.465, 3); expect(p.lng).toBeCloseTo(77.025, 3);
    expect(q.area).toBe('Dlf');
  });
});

describe('loading the library', () => {
  it('loads one district, reloads it without duplicates, and never touches cities, zones, pincodes or prices', async () => {
    const before = await Promise.all(['cities', 'zones', 'pincodes', 'prices'].map(count));
    const r = await tx((db) => loadDistrict(db, 'Haryana', 'Gurugram', 'test'));
    expect(r).toMatchObject({ name: 'Gurugram', state: 'Haryana', pincodes: 29, added: 29, removed: 0 });
    const again = await tx((db) => loadDistrict(db, 'Haryana', 'Gurgaon', 'test'));
    expect(again).toMatchObject({ pincodes: 29, added: 0, removed: 0 });
    expect(await count('geo_pincodes')).toBe(29);
    expect(await Promise.all(['cities', 'zones', 'pincodes', 'prices'].map(count))).toEqual(before);
    const [hit] = await lookupPincode(pool, '122001');
    expect(hit).toMatchObject({ area: 'Gurgaon', district: 'Gurugram', state: 'Haryana', region: 'Haryana Circle', city: null });
  });
  it('moves the pincodes of a new district out of its parent and marks them to check', async () => {
    await tx(async (db) => { await loadDistrict(db, 'Rajasthan', 'Alwar', 't'); await loadDistrict(db, 'Rajasthan', 'Khairthal-Tijara', 't'); });
    const bhiwadi = await lookupPincode(pool, '301019');
    expect(bhiwadi.map((x) => x.district)).toEqual(['Khairthal-Tijara']);
    expect(bhiwadi[0].origin).toBe('inferred');
    expect((await lookupPincode(pool, '301001'))[0].district).toBe('Alwar');
  });
  it('loads all 27 NCR districts with no failures', async () => {
    const r = await tx((db) => loadNcr({ db, actor: 't' }));
    expect(r).toHaveLength(27);
    expect(r.filter((x) => 'error' in x)).toEqual([]);
    expect(await count('geo_districts')).toBe(27);
    expect(await count('geo_states')).toBe(3);
    expect(await count('geo_pincodes')).toBe(461);
  });
  it('loads NCR on first start only when the library is empty', async () => {
    expect(await seedGeoIfEmpty()).toEqual({ districts: 27, pincodes: 461, failed: [] });
    expect(await seedGeoIfEmpty()).toBeNull();
  });
  it('reads the same columns from the data.gov.in API, a page at a time', async () => {
    const calls: string[] = [];
    const page = (n: number, from: number) => Array.from({ length: n }, (_, i) => ({ pincode: String(122001 + from + i), officename: 'A SO', officetype: 'PO', delivery: 'Delivery', district: 'GURUGRAM', statename: 'HARYANA', regionname: 'R', divisionname: 'D', circlename: 'C', latitude: '28.4', longitude: 'NA' }));
    const fake = (async (u: URL) => { calls.push(u.toString()); const off = Number(u.searchParams.get('offset')); return new Response(JSON.stringify({ records: page(off === 0 ? 1000 : 3, off), total: 1003 })); }) as unknown as typeof fetch;
    const rows = await dataGovOffices('KEY', 'HARYANA', 'GURUGRAM', fake);
    expect(rows).toHaveLength(1003);
    expect(rows[0]).toMatchObject({ office: 'A SO', type: 'PO', delivery: true, lat: 28.4, lng: null, region: 'R' });
    expect(calls).toHaveLength(2);
    expect(calls[0]).toContain('filters%5Bdistrict%5D=GURUGRAM');
  });
});

describe('cities are districts, zones are built from library pincodes', () => {
  it('adds a city from State > District, loads its pincodes, and builds a zone strictly from them', async () => {
    const c = await signIn();
    const add = await rpc(c, 'geo.addCity', { state: 'Haryana', district: 'Gurugram', active: true });
    expect(add.statusCode).toBe(200);
    expect(add.json().result.report.pincodes).toBe(29);
    expect((await rpc(c, 'geo.addCity', { state: 'Haryana', district: 'Gurgaon', active: true })).statusCode).toBe(400); // same district twice
    const cities = (await rpc(c, 'catalog.allCities')).json().result;
    expect(cities.find((x: any) => x.name === 'Gurugram')).toMatchObject({ active: true, district: 'Gurugram', state: 'Haryana', pincodes: 29 });

    expect((await rpc(c, 'zones.save', { id: 'ggn-1', city: 'Gurugram', name: 'Old Gurgaon', active: true })).statusCode).toBe(200);
    expect((await rpc(c, 'zones.addPincodes', 'ggn-1', ['122001', '201301'])).json().message).toMatch(/Not active pincodes of Gurugram.*201301/);
    const ok = (await rpc(c, 'zones.addPincodes', 'ggn-1', ['122001', '122413'])).json().result;
    expect(ok).toMatchObject({ added: 2, moved: 0, approxCentre: ['122413'] });
    const row = (await pool.query(`select * from pincodes where pincode = '122001'`)).rows[0];
    expect(row).toMatchObject({ city: 'Gurugram', area: 'Gurgaon', zone_id: 'ggn-1' });

    // A pincode outside the district is refused by hand too; the unlinked city Delhi keeps working as before.
    const bad = await rpc(c, 'pincodes.save', { pincode: '110001', city: 'Gurugram', area: 'X', lat: 28.6, lng: 77.2, zoneId: 'ggn-1', active: true });
    expect(bad.json().message).toMatch(/not in Gurugram district/);
    expect((await rpc(c, 'pincodes.save', { pincode: '110087', city: 'Delhi', area: 'Paschim Vihar', lat: 28.67, lng: 77.1, zoneId: 'z1', active: true })).statusCode).toBe(200);
    expect((await rpc(c, 'geo.pincodes', { q: 'gurgaon', page: 1, pageSize: 50 })).json().result.rows.some((r: any) => r.pincode === '122001' && r.zoneName === 'Old Gurgaon')).toBe(true);
  });
  it('switches a city off without losing anything, and needs catalog.edit to load', async () => {
    const c = await signIn();
    await rpc(c, 'geo.addCity', { state: 'Uttar Pradesh', district: 'Noida', name: 'Noida', active: false });
    const city = (await pool.query(`select * from cities where name = 'Noida'`)).rows[0];
    expect(city).toMatchObject({ active: false, district_id: 'uttar-pradesh-gautam-buddha-nagar' });
    expect((await rpc(c, 'catalog.saveCity', { id: city.id, name: 'Noida', active: true })).statusCode).toBe(200);
    expect((await pool.query(`select district_id from cities where id = $1`, [city.id])).rows[0].district_id).toBe('uttar-pradesh-gautam-buddha-nagar');
    const mkt = await signIn('mkt@t.test');
    expect((await rpc(mkt, 'geo.loadDistrict', 'Haryana', 'Gurugram')).statusCode).toBe(403);
  });
  it('links an existing city to a district so its old pincodes keep working', async () => {
    const c = await signIn();
    await tx((db) => loadDistrict(db, 'Haryana', 'Faridabad', 't'));
    expect((await rpc(c, 'geo.linkCity', 'delhi', 'haryana-faridabad')).statusCode).toBe(200);
    expect((await rpc(c, 'pincodes.save', { pincode: '110085', city: 'Delhi', area: 'Rohini 8', lat: 28.5, lng: 77.0, zoneId: 'z1', active: false })).statusCode).toBe(200);
    expect((await rpc(c, 'geo.linkCity', 'delhi', null)).statusCode).toBe(200);
  });
});

describe('apps use the library for exact pincode answers', () => {
  it('finds the city of a pincode with no zone, refuses one in a district we do not run, and tells the apps the district', async () => {
    const c = await signIn();
    await rpc(c, 'geo.addCity', { state: 'Haryana', district: 'Gurugram', active: true });
    await tx((db) => loadDistrict(db, 'Uttar Pradesh', 'Ghaziabad', 't')); // loaded, but not a city of ours
    expect(await resolvePlace(pool, '122018')).toMatchObject({ city: 'Gurugram', source: 'library', district: 'Gurugram', state: 'Haryana', known: false });
    expect(await resolvePlace(pool, '201001')).toBeNull();
    const pub = (await app.inject({ method: 'GET', url: '/v1/public/pincode/122018' })).json();
    expect(pub).toMatchObject({ status: 'coming_soon', city: 'Gurugram', district: 'Gurugram', state: 'Haryana' });
    expect(pub.area).not.toBe('Gurugram');
    await pool.query(`update cities set active = false where name = 'Gurugram'`);
    expect(await resolvePlace(pool, '122018')).toBeNull();
  });
  it('accepts any pincode of an active city that is not linked to its district yet', async () => {
    await signIn();
    await tx((db) => loadDistrict(db, 'Haryana', 'Gurugram', 't'));
    expect(await resolvePlace(pool, '122018')).toBeNull(); // no such city yet
    await pool.query(`insert into cities (id, name, active) values ('ggn', 'Gurugram', true)`);
    expect(await resolvePlace(pool, '122018')).toMatchObject({ city: 'Gurugram', source: 'library' });
    await pool.query(`update cities set active = false where id = 'ggn'`);
    expect(await resolvePlace(pool, '122018')).toBeNull();
  });
  it('saves a customer address in a library pincode and lists district and state for the vendor app', async () => {
    const c = await signIn();
    await rpc(c, 'geo.addCity', { state: 'Haryana', district: 'Gurugram', active: true });
    await rpc(c, 'zones.save', { id: 'ggn-1', city: 'Gurugram', name: 'Old Gurgaon', active: true });
    await rpc(c, 'zones.addPincodes', 'ggn-1', ['122001']);
    const phone = '919855555555';
    await pool.query('insert into users (id, phone) values ($1,$2)', [`U-${phone}`, phone]);
    const auth = (app2: 'customer' | 'vendor') => ({ authorization: `Bearer ${signAccess({ userId: `U-${phone}`, phone, app: app2 })}` });
    await app.inject({ method: 'POST', url: '/v1/customer/profile', headers: auth('customer'), payload: { segment: 'Household', name: 'Asha Verma' } });
    const far = await app.inject({ method: 'POST', url: '/v1/customer/addresses', headers: auth('customer'), payload: { segment: 'Household', label: 'Home', line: 'H 1, Road 2', pincode: '122018', lat: 27.0, lng: 77.0 } });
    expect(far.statusCode).toBe(400); // map pin 150 km from the pincode
    const a = await app.inject({ method: 'POST', url: '/v1/customer/addresses', headers: auth('customer'), payload: { segment: 'Household', label: 'Home', line: 'H 1, Road 2', pincode: '122018', lat: 28.46, lng: 77.03 } });
    expect(a.statusCode).toBe(200);
    expect(a.json()).toMatchObject({ city: 'Gurugram', area: 'D Block South City Ii Gurgaon' });
    const meta = (await app.inject({ method: 'GET', url: '/v1/vendor/meta', headers: auth('vendor') })).json();
    expect(meta.pincodes.find((p: any) => p.pincode === '122001')).toMatchObject({ city: 'Gurugram', district: 'Gurugram', state: 'Haryana', area: 'Gurgaon' });
  });
});

describe('admins fix the library by hand', () => {
  it('adds, edits, moves and switches off pincodes, keeps every change on reload, and audits it', async () => {
    const c = await signIn();
    await rpc(c, 'geo.addCity', { state: 'Haryana', district: 'Gurugram', active: true });
    await tx((db) => loadDistrict(db, 'Haryana', 'Nuh', 't'));
    // New pincode India Post does not list yet
    const add = await rpc(c, 'geo.savePincode', { pincode: '122119', districtId: 'haryana-gurugram', area: 'Sector 99 New Gurgaon', lat: 28.45, lng: 76.95, active: true });
    expect(add.statusCode).toBe(200);
    expect((await rpc(c, 'geo.savePincode', { pincode: '122119', districtId: 'haryana-gurugram', area: 'Again', lat: null, lng: null, active: true })).statusCode).toBe(400);
    // Edit the area of a published one, move one from Nuh to Gurugram
    await rpc(c, 'geo.savePincode', { pincode: '122001', districtId: 'haryana-gurugram', area: 'Gurugram City', lat: 28.46, lng: 77.03, active: true, note: 'renamed' }, 'haryana-gurugram');
    const mv = await rpc(c, 'geo.savePincode', { pincode: '122105', districtId: 'haryana-gurugram', area: 'Tauru', lat: 28.33, lng: 76.78, active: true }, 'haryana-nuh');
    expect(mv.statusCode).toBe(200);
    // Switch one off
    await rpc(c, 'geo.savePincode', { pincode: '122018', districtId: 'haryana-gurugram', area: 'D Block South City Ii Gurgaon', lat: 28.462, lng: 77.031639, active: false }, 'haryana-gurugram');

    const r = await tx(async (db) => [await loadDistrict(db, 'Haryana', 'Gurugram', 't'), await loadDistrict(db, 'Haryana', 'Nuh', 't')]);
    expect(r[0].keptManual).toBe(4);
    expect(r[1].keptManual).toBe(1);
    const rows = (await pool.query(`select pincode, district_id, area, active, manual, moved_from from geo_pincodes where pincode in ('122119','122001','122105','122018') order by 1`)).rows;
    expect(rows).toEqual([
      { pincode: '122001', district_id: 'haryana-gurugram', area: 'Gurugram City', active: true, manual: true, moved_from: null },
      { pincode: '122018', district_id: 'haryana-gurugram', area: 'D Block South City Ii Gurgaon', active: false, manual: true, moved_from: null },
      { pincode: '122105', district_id: 'haryana-gurugram', area: 'Tauru', active: true, manual: true, moved_from: 'haryana-nuh' },
      { pincode: '122119', district_id: 'haryana-gurugram', area: 'Sector 99 New Gurgaon', active: true, manual: true, moved_from: null },
    ]);
    expect((await pool.query(`select pincode_count from geo_districts where id = 'haryana-gurugram'`)).rows[0].pincode_count).toBe(31);

    // Inactive still takes orders, but is not accepted for a zone, and not returned by the lookup; the new and moved ones are.
    expect(await resolvePlace(pool, '122018')).toMatchObject({ city: 'Gurugram' }); // switched off in the library, city active: still accepted (admin assigns)
    expect(await lookupPincode(pool, '122018')).toEqual([]);
    expect((await rpc(c, 'zones.save', { id: 'ggn-1', city: 'Gurugram', name: 'Old Gurgaon', active: true })).statusCode).toBe(200);
    expect((await rpc(c, 'zones.addPincodes', 'ggn-1', ['122018'])).statusCode).toBe(400);
    expect(await resolvePlace(pool, '122105')).toMatchObject({ city: 'Gurugram', area: 'Tauru' });
    expect(await resolvePlace(pool, '122119')).toMatchObject({ city: 'Gurugram', area: 'Sector 99 New Gurgaon' });
    // A pincode switched off while still in a zone is still accepted: the order goes to an admin
    await rpc(c, 'zones.addPincodes', 'ggn-1', ['122001']);
    await rpc(c, 'geo.savePincode', { pincode: '122001', districtId: 'haryana-gurugram', area: 'Gurugram City', lat: 28.46, lng: 77.03, active: false, note: 'renamed' }, 'haryana-gurugram');
    expect(await resolvePlace(pool, '122001')).toMatchObject({ city: 'Gurugram' });

    const log = (await pool.query(`select action, target from audit_log where action like 'Library pincode%' order by id`)).rows.map((x) => x.action);
    expect(log).toEqual(['Library pincode added', 'Library pincode edited', 'Library pincode edited', 'Library pincode deactivated', 'Library pincode deactivated']);
    const list = (await rpc(c, 'geo.pincodes', { page: 1, pageSize: 50, filters: { manual: 'true' } })).json().result;
    expect(list.total).toBe(4);
    expect((await rpc(c, 'geo.pincodes', { page: 1, pageSize: 50, filters: { active: 'false' } })).json().result.total).toBe(2);
    const mkt = await signIn('mkt@t.test');
    expect((await rpc(mkt, 'geo.savePincode', { pincode: '122120', districtId: 'haryana-gurugram', area: 'X', lat: null, lng: null, active: true })).statusCode).toBe(403);
  });
});

