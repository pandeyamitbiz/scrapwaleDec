import { createHmac } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { config } from '../src/config.js';
import { pool } from '../src/db.js';
import { migrate } from '../src/migrate.js';
import { sendOtp, sendUtility, waPhone, WEBHOOK_PATH } from '../src/whatsapp.js';

let app: FastifyInstance;
beforeAll(async () => {
  await migrate(); // the webhook stores statuses
  Object.assign(config.whatsapp, { token: 't', appSecret: 's', verifyToken: 'v' });
  app = await buildApp();
});
afterAll(async () => { vi.unstubAllGlobals(); await app.close(); await pool.end(); });

const verify = (token: string) => app.inject({ url: `${WEBHOOK_PATH}?hub.mode=subscribe&hub.verify_token=${token}&hub.challenge=42` });
const payload = '{"entry":[{"changes":[{"value":{"statuses":[{"id":"w","status":"failed","errors":[{"code":131026}]}]}}]}]}';
const post = (signature?: string) => app.inject({ method: 'POST', url: WEBHOOK_PATH, payload, headers: { 'content-type': 'application/json', ...(signature ? { 'x-hub-signature-256': signature } : {}) } });

describe('whatsapp webhook', () => {
  it('echoes the challenge only for the right verify token', async () => {
    const ok = await verify('v');
    expect([ok.statusCode, ok.body]).toEqual([200, '42']);
    expect((await verify('nope')).statusCode).toBe(403);
  });
  it('accepts a signed POST without the admin header, and rejects unsigned or wrong ones', async () => {
    expect((await post('sha256=' + createHmac('sha256', 's').update(payload).digest('hex'))).statusCode).toBe(200);
    expect((await post('sha256=' + createHmac('sha256', 'x').update(payload).digest('hex'))).statusCode).toBe(401);
    expect((await post()).statusCode).toBe(401);
  });
  it('leaves the admin CSRF check and JSON parsing in place', async () => {
    const call = (headers: Record<string, string>) => app.inject({ method: 'POST', url: '/v1/admin/rpc/nope', payload: '{"args":[]}', headers: { 'content-type': 'application/json', ...headers } });
    expect((await call({})).statusCode).toBe(403);
    expect((await call({ 'x-requested-with': 'scrapwale-admin' })).statusCode).toBe(404);
  });
  it('rejects everything when the secrets are not set', async () => {
    Object.assign(config.whatsapp, { appSecret: '', verifyToken: '' });
    expect((await verify('')).statusCode).toBe(403);
    expect((await post('sha256=' + createHmac('sha256', '').update(payload).digest('hex'))).statusCode).toBe(401);
  });
});

describe('whatsapp send', () => {
  it('builds the OTP and utility requests', async () => {
    const fetch = vi.fn(async (_url: string, _init: any) => new Response('{"messages":[{"id":"wamid.1"}]}'));
    vi.stubGlobal('fetch', fetch);
    expect(await sendOtp('+91 98765 43210', '123456', 'hi')).toBe('wamid.1');
    const otp = JSON.parse(fetch.mock.calls[0][1].body);
    expect([otp.to, otp.template.name, otp.template.language.code, otp.template.components.length]).toEqual(['919876543210', 'authentication', 'hi', 2]);
    await sendUtility('9876543210', 'vendor_action_needed', ['Ravi', 'ID photo is blurred']);
    expect(JSON.parse(fetch.mock.calls[1][1].body).template.components[0].parameters).toHaveLength(2);
  });
  it('reports Meta errors and refuses bad numbers', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"error":{"code":131026,"message":"undeliverable"}}', { status: 400 })));
    await expect(sendOtp('9876543210', '1')).rejects.toMatchObject({ code: 131026 });
    expect(() => waPhone('12345')).toThrow();
  });
});
