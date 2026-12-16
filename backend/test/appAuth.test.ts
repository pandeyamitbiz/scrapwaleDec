import { createHmac } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { config } from '../src/config.js';
import { pool } from '../src/db.js';
import { readAccess, signAccess } from '../src/appAuth.js';
import { notifyUtility } from '../src/notify.js';
import { WEBHOOK_PATH } from '../src/whatsapp.js';
import { addVendor, reset } from './fixture.js';

let app: FastifyInstance;
let sent: { to: string; code: string }[] = [];
const PHONE = '9876543210';

beforeAll(async () => { app = await buildApp(); });
beforeEach(async () => {
  await reset();
  Object.assign(config.whatsapp, { token: 't', appSecret: 's' });
  Object.assign(config.appAuth, { devFixedOtp: undefined, reviewPhone: '', reviewOtp: '', dailyCap: 500 });
  sent = [];
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init: any) => {
    const m = JSON.parse(init.body);
    sent.push({ to: m.to, code: m.template.components?.[0]?.parameters[0]?.text });
    return new Response(JSON.stringify({ messages: [{ id: `wamid.${sent.length}` }] }));
  }));
});
afterAll(async () => { vi.unstubAllGlobals(); await app.close(); await pool.end(); });

const post = (url: string, payload: object, headers: Record<string, string> = {}) => app.inject({ method: 'POST', url, payload, headers });
const ask = (over: object = {}) => post('/v1/auth/otp/request', { phone: PHONE, app: 'customer', language: 'en', consent: true, deviceId: 'd1', ...over });
const verify = (code: string, over: object = {}) => post('/v1/auth/otp/verify', { phone: PHONE, app: 'customer', code, ...over });
const wrong = () => (sent.at(-1)!.code === '000000' ? '111111' : '000000');
/** Ages every code so the resend and 10-minute limits no longer apply. */
const later = () => pool.query(`update otp_challenges set created_at = created_at - interval '11 minutes'`);
async function signIn(over: object = {}) {
  expect((await ask(over)).statusCode).toBe(200);
  const r = await verify(sent.at(-1)!.code, over);
  expect(r.statusCode).toBe(200);
  return r.json();
}
async function hook(value: object) {
  const payload = JSON.stringify({ entry: [{ changes: [{ value }] }] });
  const signature = 'sha256=' + createHmac('sha256', 's').update(payload).digest('hex');
  return app.inject({ method: 'POST', url: WEBHOOK_PATH, payload, headers: { 'content-type': 'application/json', 'x-hub-signature-256': signature } });
}

describe('otp login', () => {
  it('sends a code, stores only its hash, and signs in once', async () => {
    const r = await signIn({ marketingConsent: true });
    expect(sent[0].to).toBe('919876543210');
    expect(sent[0].code).toMatch(/^\d{6}$/);
    expect((await pool.query('select code_hash from otp_challenges')).rows[0].code_hash).not.toContain(sent[0].code);
    expect(r.role).toBe('customer');
    expect(r.onboardingState).toBeNull();
    expect(readAccess(r.accessToken)).toMatchObject({ userId: r.user.id, app: 'customer' });
    const u = (await pool.query('select * from users')).rows[0];
    expect(u.whatsapp_consent_at).toBeTruthy();
    expect(u.marketing_consent_at).toBeTruthy();
    expect((await verify(sent[0].code)).statusCode).toBe(410);
  });
  it('needs consent and a real mobile number', async () => {
    expect((await ask({ consent: false })).json().code).toBe('consent_required');
    expect((await ask({ phone: '12345' })).statusCode).toBe(400);
    expect(sent).toHaveLength(0);
  });
  it('counts wrong codes down and then locks', async () => {
    await ask();
    for (const left of [4, 3, 2, 1]) expect((await verify(wrong())).json().triesLeft).toBe(left);
    expect((await verify(wrong())).statusCode).toBe(429);
    expect((await verify(sent[0].code)).json().code).toBe('locked');
  });
  it('expires, and only the newest code works', async () => {
    await ask();
    await pool.query(`update otp_challenges set expires_at = now() - interval '1 second'`);
    expect((await verify(sent[0].code)).statusCode).toBe(410);
    await later(); await ask();
    await later(); await ask();
    if (sent[1].code !== sent[2].code) expect((await verify(sent[1].code)).statusCode).toBe(401);
    expect((await verify(sent[2].code)).statusCode).toBe(200);
  });
  it('limits requests per number and per caller', async () => {
    expect((await ask()).statusCode).toBe(200);
    expect((await ask()).statusCode).toBe(429); // too soon to resend
    for (let i = 0; i < 29; i++) expect((await ask({ phone: `98000001${String(i).padStart(2, '0')}`, deviceId: `x${i}` })).statusCode).toBe(200);
    expect((await ask({ phone: '9800000009', deviceId: 'x9' })).statusCode).toBe(429); // same IP
    const other = await post('/v1/auth/otp/request', { phone: '9800000009', app: 'customer', consent: true }, { 'x-forwarded-for': '203.0.113.9' });
    expect(other.statusCode).toBe(200);
  });
  it('stops at the daily cap', async () => {
    config.appAuth.dailyCap = 1;
    await ask();
    expect((await ask({ phone: '9800000001' })).statusCode).toBe(429);
  });
  it('reports a number that is not on WhatsApp', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"error":{"code":131026,"message":"x"}}', { status: 400 })));
    expect((await ask()).json().code).toBe('not_on_whatsapp');
  });
  it('never sends for the reviewer number or the dev code', async () => {
    Object.assign(config.appAuth, { reviewPhone: PHONE, reviewOtp: '424242' });
    await ask();
    expect((await verify('424242')).statusCode).toBe(200);
    Object.assign(config.appAuth, { reviewPhone: '', devFixedOtp: '123456' });
    await later(); await ask();
    expect((await verify('123456')).statusCode).toBe(200);
    expect(sent).toHaveLength(0);
  });
  it('tells a vendor where their onboarding stands', async () => {
    expect((await signIn({ app: 'vendor' })).onboardingState).toBe('Draft');
    await addVendor('V1', { kyc: 'Pending' });
    await pool.query(`update vendors set phone = '+91 98765 43210' where id = 'V1'`);
    await later();
    expect((await signIn({ app: 'vendor' })).onboardingState).toBe('Pending');
  });
});

describe('tokens', () => {
  const refresh = (refreshToken: string) => post('/v1/auth/refresh', { refreshToken });
  it('rotates, and signs out everywhere when an old token comes back', async () => {
    const first = await signIn();
    const second = (await refresh(first.refreshToken)).json();
    expect(second.refreshToken).not.toBe(first.refreshToken);
    expect((await refresh(first.refreshToken)).statusCode).toBe(401);
    expect((await refresh(second.refreshToken)).statusCode).toBe(401);
  });
  it('logs out', async () => {
    const s = await signIn();
    expect((await post('/v1/auth/logout', { refreshToken: s.refreshToken })).statusCode).toBe(200);
    expect((await refresh(s.refreshToken)).statusCode).toBe(401);
  });
  it('rejects forged and expired access tokens', async () => {
    const u = { userId: 'U-1', phone: '919876543210', app: 'customer' as const };
    expect(readAccess(signAccess(u))).toEqual(u);
    const t = signAccess(u);
    expect(readAccess(t.slice(0, -4) + (t.endsWith('AAAA') ? 'BBBB' : 'AAAA'))).toBeNull();
    expect(readAccess(signAccess(u, Date.now() - 3600_000))).toBeNull();
  });
  it('changes marketing consent only with a token', async () => {
    const s = await signIn();
    expect((await post('/v1/auth/consent', { marketing: true })).statusCode).toBe(401);
    expect((await post('/v1/auth/consent', { marketing: true }, { authorization: `Bearer ${s.accessToken}` })).statusCode).toBe(200);
    expect((await pool.query('select marketing_consent_at from users')).rows[0].marketing_consent_at).toBeTruthy();
  });
});

describe('webhook storage', () => {
  it('moves a message status forward only', async () => {
    await ask();
    const status = async () => (await pool.query('select status from notification_log')).rows[0].status;
    await hook({ statuses: [{ id: 'wamid.1', status: 'delivered' }] });
    await hook({ statuses: [{ id: 'wamid.1', status: 'sent' }] });
    await hook({ statuses: [{ id: 'wamid.1', status: 'failed', errors: [{ code: 1 }] }] });
    expect(await status()).toBe('delivered');
    await hook({ statuses: [{ id: 'wamid.1', status: 'read' }] });
    expect(await status()).toBe('read');
  });
  it('lets the app see a late "not on WhatsApp" failure', async () => {
    const { challengeId } = (await ask()).json();
    await hook({ statuses: [{ id: 'wamid.1', status: 'failed', errors: [{ code: 131026 }] }] });
    expect((await post('/v1/auth/otp/status', { challengeId })).json()).toEqual({ status: 'failed', notOnWhatsApp: true });
  });
  it('honours STOP until the person signs in again', async () => {
    await signIn({ marketingConsent: true });
    await hook({ messages: [{ id: 'm1', from: '919876543210', type: 'text', text: { body: ' Stop ' } }] });
    const u = (await pool.query('select * from users')).rows[0];
    expect([u.whatsapp_consent_at, u.marketing_consent_at]).toEqual([null, null]);
    expect(await notifyUtility(PHONE, 'vendor_approved', [])).toBe(false);
    await later(); await signIn();
    expect(await notifyUtility(PHONE, 'vendor_approved', [])).toBe(true);
  });
});
