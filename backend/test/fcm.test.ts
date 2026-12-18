import { createVerify, generateKeyPairSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { buildBody, classify, createFcmClient, parseServiceAccount, signJwt } from '../src/notifications/fcm.js';
import { EVENTS, fill } from '../src/notifications/emit.js';
import { backoff, channelOf, toMessage } from '../src/notifications/sender.js';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
const sa = { project_id: 'proj', client_email: 'x@proj.iam.gserviceaccount.com', private_key: pem };

describe('service account', () => {
  it('accepts a real-looking key and rejects anything else', () => {
    expect(parseServiceAccount(JSON.stringify({ type: 'service_account', ...sa })).project_id).toBe('proj');
    expect(() => parseServiceAccount('not json')).toThrow(/valid JSON/);
    expect(() => parseServiceAccount(JSON.stringify({ type: 'authorized_user' }))).toThrow(/service account/);
    expect(() => parseServiceAccount(JSON.stringify({ type: 'service_account', project_id: 'p', client_email: 'e', private_key: 'abc' }))).toThrow();
  });
  it('signs a JWT Google can verify', () => {
    const [h, c, s] = signJwt(sa, 1000).split('.');
    expect(JSON.parse(Buffer.from(c, 'base64url').toString())).toMatchObject({ iss: sa.client_email, iat: 1000, exp: 4600, scope: 'https://www.googleapis.com/auth/firebase.messaging' });
    expect(createVerify('RSA-SHA256').update(`${h}.${c}`).verify(publicKey, Buffer.from(s, 'base64url'))).toBe(true);
  });
});

describe('fcm client', () => {
  const msg = { token: 't'.repeat(30), title: 'Hi', body: 'There', data: { a: '1' }, channelId: 'order_updates', urgent: false, ttlSeconds: 90.7 };
  it('builds notification and data-only messages', () => {
    expect(buildBody(msg).message).toMatchObject({ notification: { title: 'Hi' }, android: { priority: 'NORMAL', ttl: '90s', notification: { channel_id: 'order_updates' } } });
    const offer = buildBody({ ...msg, title: undefined, body: undefined, urgent: true, collapseKey: 'offer-1' }).message;
    expect(offer.notification).toBeUndefined();
    expect(offer.android).toMatchObject({ priority: 'HIGH', collapse_key: 'offer-1' });
    expect(offer.android.notification).toBeUndefined();
  });
  it('gets a token once, sends, and classifies errors', async () => {
    const calls: string[] = [];
    const f = (async (url: string, init: any) => {
      calls.push(String(url));
      if (String(url).includes('oauth2')) return new Response(JSON.stringify({ access_token: 'tok', expires_in: 3600 }), { status: 200 });
      const t = JSON.parse(init.body).message.token as string;
      if (t.startsWith('dead')) return new Response(JSON.stringify({ error: { status: 'NOT_FOUND', details: [{ errorCode: 'UNREGISTERED' }] } }), { status: 404 });
      if (t.startsWith('busy')) return new Response(JSON.stringify({ error: { status: 'UNAVAILABLE' } }), { status: 503 });
      return new Response(JSON.stringify({ name: 'projects/proj/messages/1' }), { status: 200 });
    }) as unknown as typeof fetch;
    const c = createFcmClient(sa, f);
    expect(await c.send(msg)).toEqual({ ok: true, id: 'projects/proj/messages/1' });
    expect(await c.send({ ...msg, token: 'dead'.padEnd(30, 'x') })).toMatchObject({ ok: false, badToken: true, retry: false });
    expect(await c.send({ ...msg, token: 'busy'.padEnd(30, 'x') })).toMatchObject({ ok: false, badToken: false, retry: true });
    expect(calls.filter((u) => u.includes('oauth2')).length).toBe(1);
  });
  it('retries quota and server errors, not bad requests', () => {
    expect(classify(429, {}).retry).toBe(true);
    expect(classify(500, {}).retry).toBe(true);
    expect(classify(403, { error: { status: 'PERMISSION_DENIED' } })).toMatchObject({ retry: false, badToken: false });
  });
});

describe('texts and messages', () => {
  it('has English and Hindi for every event, and fills variables', () => {
    for (const [k, e] of Object.entries(EVENTS)) { for (const l of ['en', 'hi'] as const) { expect(e.title[l].length, k).toBeGreaterThan(0); expect(e.body[l].length, k).toBeGreaterThan(0); } }
    expect(fill(EVENTS['offer.new'].body.en, { area: 'Rohini', km: 2.5 })).toBe('Rohini · about 2.5 km away. Open to accept before it expires.');
  });
  it('backs off and picks channels', () => {
    expect([1, 2, 3, 4, 5].map(backoff)).toEqual([15, 60, 300, 1800, 1800]);
    expect([channelOf('offer.new'), channelOf('order.enroute'), channelOf('kyc.approved')]).toEqual(['new_orders', 'order_updates', 'account']);
  });
  it('sends offers data-only and everything else with a visible notification, in the user language', () => {
    const base = { id: 7, type: 'offer.new', title_en: 'T', body_en: 'B', title_hi: 'टी', body_hi: 'बी', data: { assignmentId: '9' }, urgent: true, expires_at: new Date(Date.now() + 45_000) };
    const o = toMessage(base, 'tok', 'hi');
    expect(o.title).toBeUndefined(); expect(o.data).toMatchObject({ type: 'offer.new', title: 'टी', notificationId: '7' }); expect(o.collapseKey).toBe('offer-9'); expect(o.ttlSeconds).toBeLessThanOrEqual(45);
    const n = toMessage({ ...base, type: 'order.enroute', urgent: false, expires_at: null }, 'tok', 'en');
    expect(n.title).toBe('T'); expect(n.channelId).toBe('order_updates'); expect(n.ttlSeconds).toBe(86400);
  });
});

import { addClient, clientCount, frame, publish } from '../src/notifications/adminStream.js';
describe('admin stream hub', () => {
  it('formats events, sends to everyone, and drops a broken connection', () => {
    expect(frame('alert', { a: 1 })).toBe('event: alert\ndata: {"a":1}\n\n');
    const got: string[] = [];
    const good = { write: (s: string) => got.push(s), end: () => {} };
    const bad = { write: () => { throw new Error('closed'); }, end: () => {} };
    const before = clientCount();
    const rm = addClient(good); addClient(bad);
    expect(clientCount()).toBe(before + 2);
    publish('alert', { orderId: 'O1' });
    expect(got).toEqual(['event: alert\ndata: {"orderId":"O1"}\n\n']);
    expect(clientCount()).toBe(before + 1);
    rm();
    expect(clientCount()).toBe(before);
  });
});
