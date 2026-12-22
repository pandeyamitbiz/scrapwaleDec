// What the CRM and the vendor app say about KYC: why approve is off, what is missing, and the ways out for a vendor who never sent it.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { signAccess } from '../src/appAuth.js';
import { pool } from '../src/db.js';
import { docLabels as serverLabels, requiredDocs } from '../src/vendor/kycGaps.js';
import { docLabels, kycView, whatsappLink } from '../../admin-crm/src/data/kyc.js';
import { reset } from './fixture.js';

let app: FastifyInstance;
let admin: string, mkt: string;
const PHONE = '919811111111';
const H = { 'x-requested-with': 'scrapwale-admin', 'content-type': 'application/json' };
const auth = { authorization: `Bearer ${signAccess({ userId: 'U1', phone: PHONE, app: 'vendor' })}` };
const cookies = (r: any) => (r.cookies as { name: string; value: string }[]).map((c) => `${c.name}=${c.value}`).join('; ');
async function signIn(email: string) {
  const l = await app.inject({ method: 'POST', url: '/v1/admin/auth/login', headers: H, payload: { email, password: 'pw-pw-pw-pw' } });
  return cookies(await app.inject({ method: 'POST', url: '/v1/admin/auth/totp', headers: { ...H, cookie: cookies(l) }, payload: { email, code: '123456' } }));
}
const rpc = (cookie: string, name: string, ...args: unknown[]) => app.inject({ method: 'POST', url: `/v1/admin/rpc/${name}`, headers: { ...H, cookie }, payload: { args } });
const result = (r: any) => { const j = r.json(); return j && typeof j === 'object' && 'result' in j ? j.result : j; };
const get = async (url: string) => (await app.inject({ method: 'GET', url: `/v1/vendor/${url}`, headers: auth })).json();
const post = (url: string, payload: object = {}) => app.inject({ method: 'POST', url: `/v1/vendor/${url}`, headers: auth, payload });
let n = 0;
const upload = (kind: string) => app.inject({ method: 'POST', url: `/v1/vendor/files/${kind}`, headers: { ...auth, 'content-type': 'image/jpeg' }, payload: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, ++n]) });
const ALL = requiredDocs('Individual');

async function signUp(upiId = 'ravi@okbank') {
  await pool.query(`insert into users (id, phone) values ('U1',$1)`, [PHONE]);
  await post('submit', { shop: 'New Shop', owner: 'Ravi', serve: 'household', vendorType: 'Individual', address: '12 Market Road', pincode: '110085', categories: ['metal'], servicePincodes: ['110085'], upiId });
  return (await pool.query('select id from vendors')).rows[0].id as string;
}
const vendorOf = async (id: string) => result(await rpc(admin, 'vendors.get', id));

beforeAll(async () => { app = await buildApp(); });
beforeEach(async () => { await reset(); await pool.query('delete from vendor_uploads'); admin = await signIn('admin@t.test'); mkt = await signIn('mkt@t.test'); });
afterAll(async () => { await app.close(); await pool.end(); });

describe('a vendor who signed up but never sent KYC', () => {
  it('tells the admin and the vendor exactly what is missing', async () => {
    const id = await signUp('');
    await upload('selfie');
    const v = await vendorOf(id);
    expect(v.kyc).toBe('Incomplete');
    expect(v.kycGaps).toEqual({ missing: ['id_proof', 'id_proof_back', 'shop_photo'], redo: [], unsent: ['selfie'], needsUpi: true, ready: false });
    expect((await get('me')).kycGaps).toEqual(v.kycGaps);
    const k = kycView(v);
    expect(k).toMatchObject({ tone: 'err', title: 'KYC not sent by the vendor', canTake: false, canRemind: true });
    expect(k.lines.join(' ')).toContain('Missing files: Aadhaar front, Aadhaar back, Shop photo.');
    expect(k.lines.join(' ')).toContain('Uploaded but not sent for review: Selfie.');
    expect(k.approveBlock).toContain('has not sent KYC');
    const r = await rpc(admin, 'vendors.decideKyc', id, 'Approved', '');
    expect(r.statusCode).toBe(400);
    expect(r.body).toContain('Missing: Aadhaar front, Aadhaar back, Shop photo');
    expect((await rpc(admin, 'vendors.takeKyc', id)).statusCode).toBe(400);
  });

  it('lets the admin take files that arrived but were never sent, then approve', async () => {
    const id = await signUp();
    for (const k of ALL) await upload(k);
    let v = await vendorOf(id);
    expect(v).toMatchObject({ kyc: 'Incomplete', kycDocs: [], kycGaps: { ready: true } });
    expect(kycView(v).canTake).toBe(true);
    expect((await rpc(mkt, 'vendors.takeKyc', id)).statusCode).toBe(403);
    expect((await rpc(admin, 'vendors.takeKyc', id)).statusCode).toBe(200);
    v = await vendorOf(id);
    expect(v.kyc).toBe('Pending');
    expect(v.kycDocs.length).toBe(4);
    expect(kycView(v).approveBlock).toContain('Mark every file OK first');
    for (const d of v.kycDocs) await rpc(admin, 'vendors.reviewDoc', id, d.id, true);
    expect(kycView(await vendorOf(id)).approveBlock).toBe('');
    expect((await rpc(admin, 'vendors.decideKyc', id, 'Approved', '')).statusCode).toBe(200);
    expect((await rpc(admin, 'vendors.takeKyc', id)).statusCode).toBe(400);
  });

  it('reminds at most once a day and says when no phone gets it', async () => {
    const id = await signUp();
    expect(result(await rpc(admin, 'vendors.remindKyc', id))).toEqual({ phones: 0 });
    expect((await pool.query(`select type from notifications where user_id = 'U1'`)).rows).toEqual([{ type: 'kyc.reminder' }]);
    expect((await rpc(admin, 'vendors.remindKyc', id)).body).toContain('already went out today');
  });
});

describe('a rejected vendor', () => {
  it('sees which file to redo, and a new photo clears it', async () => {
    const id = await signUp();
    for (const k of ALL) await upload(k);
    await post('kyc');
    const doc = (await vendorOf(id)).kycDocs.find((d: any) => d.kind === 'id_proof');
    await rpc(admin, 'vendors.reviewDoc', id, doc.id, false, 'Blurred');
    await rpc(admin, 'vendors.decideKyc', id, 'Rejected', 'Aadhaar front: Blurred');
    const v = await vendorOf(id);
    expect(v.kycGaps).toMatchObject({ missing: [], redo: ['id_proof'], ready: false });
    expect(kycView(v).lines[0]).toContain('Aadhaar front: Blurred');
    expect(decodeURIComponent(whatsappLink(v))).toContain('- Aadhaar front');
    await upload('id_proof');
    expect((await get('me')).kycGaps).toMatchObject({ redo: [], unsent: ['id_proof'], ready: true });
    expect((await post('kyc')).json().state).toBe('Pending');
  });

  it('a deleted file counts as missing even when an older upload of it exists', async () => {
    const id = await signUp();
    await upload('selfie');
    for (const k of ALL) await upload(k);
    await post('kyc');
    const doc = (await vendorOf(id)).kycDocs.find((d: any) => d.kind === 'selfie');
    await rpc(admin, 'vendors.deleteDoc', id, doc.id, 'Not a face');
    expect((await get('me')).kycGaps.missing).toEqual(['selfie']);
  });
});

it('the CRM and the server name files the same way', () => {
  const kinds = ['selfie', 'id_proof', 'id_proof_back', 'shop_photo', 'pan', 'business_proof', 'gst_cert', 'scale_photo'];
  expect(serverLabels(kinds)).toBe(docLabels(kinds));
});
