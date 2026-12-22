import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { signAccess } from '../src/appAuth.js';
import { config } from '../src/config.js';
import { pool, tx } from '../src/db.js';
import { orders } from '../src/handlers/orders.js';
import { vendors } from '../src/handlers/vendors.js';
import { createOrder } from '../src/matching.js';
import { invoicePdf, loadInvoice } from '../src/notifications/invoice.js';
import { param } from '../src/notifications/waText.js';
import { paramCount, WA_TEMPLATES, type WaTemplate } from '../src/notifications/waTemplates.js';
import { queueSubscriptionPending, sendQueuedWhatsApp } from '../src/notifications/whatsappQueue.js';
import { addVendor, reset } from './fixture.js';

let app: FastifyInstance;
beforeAll(async () => { app = await buildApp(); });
beforeEach(async () => { await reset(); await pool.query('delete from vendor_uploads'); config.whatsapp.token = 't'; });
afterAll(async () => { vi.unstubAllGlobals(); config.whatsapp.token = ''; await app.close(); await pool.end(); });

const VP = '919811111111', CP = '919833333333';
const call = (kind: 'vendor' | 'customer', url: string, phone: string, payload: object = {}) =>
  app.inject({ method: 'POST', url: `/v1/${kind}/${url}`, headers: { authorization: `Bearer ${signAccess({ userId: `U-${phone}`, phone, app: kind })}` }, payload });
const user = (phone: string, lang = 'en') => pool.query('insert into users (id, phone, language) values ($1,$2,$3)', [`U-${phone}`, phone, lang]);
const queued = async (template?: string) => (await pool.query('select * from wa_outbox where $1::text is null or template = $1 order by id', [template ?? null])).rows;
const admin = (handler: { fn: (...a: any[]) => any }, ...args: unknown[]) => tx(async (db) => handler.fn({ db, actor: 'ops@t.test', perms: [] }, ...args));

/** Vendor A and customer C1, both signed in to their app. */
async function world(lang = 'en') {
  await user(VP, lang); await user(CP, lang);
  await addVendor('A');
  await pool.query(`update vendors set phone = '+91 98111 11111', owner = 'Ravi' where id = 'A'`);
  await pool.query(`update customers set user_id = $1 where id = 'C1'`, [`U-${CP}`]);
}
const newOrder = () => tx((db) => createOrder(db, { customerId: 'C1', pincode: '110085', lat: 28.5, lng: 77.0, items: [{ subtypeId: 'iron', estKg: 5 }] }));
async function completeOrder() {
  const id = await newOrder();
  const a = (await pool.query(`select id from order_assignments where order_id = $1`, [id])).rows[0].id;
  await call('vendor', `offers/${a}/accept`, VP);
  await pool.query(`update vendor_trips set stage = 'verifying', total_paise = 6000 where assignment_id = $1`, [a]);
  await pool.query(`update order_items set actual_kg = 6 where order_id = $1`, [id]);
  await pool.query(`update orders set status = 'Verifying' where id = $1`, [id]);
  await pool.query(`update customers set pin = '1234' where id = 'C1'`);
  const r = await call('vendor', `pickups/${a}/paid`, VP, { pin: '1234', location: { lat: 28.5, lng: 77.0, accuracyM: 10, at: new Date().toISOString() } });
  expect(r.statusCode).toBe(200);
  return id;
}
/** Stands in for Meta. `reply` can answer a message send with an error. */
function meta(reply: (body: any) => Response | undefined = () => undefined) {
  const messages: any[] = [], uploads: FormData[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: any) => {
    if (url.endsWith('/media')) { uploads.push(init.body); return new Response('{"id":"media-1"}'); }
    const body = JSON.parse(init.body);
    messages.push(body);
    return reply(body) ?? new Response(JSON.stringify({ messages: [{ id: `wamid.${Math.random()}` }] }));
  }));
  return { messages, uploads };
}
const metaError = (status: number, code: number) => new Response(JSON.stringify({ error: { code, message: 'x' } }), { status });

describe('templates', () => {
  it.each(Object.entries(WA_TEMPLATES) as [string, WaTemplate][])('%s follows the rules Meta checks', (_name, t) => {
    for (const body of [t.en, t.hi].filter(Boolean)) {
      expect(paramCount(body)).toBe(t.sample.length);
      expect(t.sample.every((_, i) => body.includes(`{{${i + 1}}}`))).toBe(true);
      expect(body).not.toMatch(/^\s*\{\{|\}\}\s*$/); // a variable cannot be first or last
      expect(body.length).toBeLessThanOrEqual(1024);
    }
  });
  it('cleans values Meta would refuse', () => {
    expect(param('a\n b\t     c')).toBe('a b c');
    expect(param('  ')).toBe('-');
    expect([...param('x'.repeat(500))]).toHaveLength(200);
  });
});

describe('customer messages', () => {
  it('welcomes a new customer once', async () => {
    await user(CP);
    await call('customer', 'profile', CP, { segment: 'Household', name: 'Asha Verma' });
    await call('customer', 'profile', CP, { segment: 'Household', name: 'Asha V' });
    await call('customer', 'profile', CP, { segment: 'Industry' });
    expect((await queued()).map((r) => [r.template, r.phone, r.params])).toEqual([['customer_welcome', CP, ['Asha Verma']]]);
  });
  it('sends the order summary once, even when the app retries', async () => {
    await user(CP);
    await call('customer', 'profile', CP, { segment: 'Household', name: 'Asha Verma' });
    const addressId = (await call('customer', 'addresses', CP, { segment: 'Household', label: 'Home', line: 'B-12, Gali 3', pincode: '110085', lat: 28.5, lng: 77.0 })).json().id;
    const body = { segment: 'Household', addressId, requestId: 'r1', items: [{ subtypeId: 'iron', kg: 5 }, { subtypeId: 'news', kg: 3 }] };
    const o = (await call('customer', 'orders', CP, body)).json();
    await call('customer', 'orders', CP, body);
    const rows = await queued('customer_order_placed');
    expect(rows.map((r) => r.params)).toEqual([['Asha Verma', o.id, 'Iron 5 kg, Newspaper 3 kg', 'As soon as possible', 'B-12, Gali 3, Rohini 8, 110085', '₹80']]);
  });
  it('sends the completion summary with the invoice attached', async () => {
    await world();
    const id = await completeOrder();
    const [row] = await queued('customer_order_completed');
    expect(row.params).toEqual(['Asha', id, 'Shop A', 'Iron 6 kg', '₹60']);
    const m = meta();
    await sendQueuedWhatsApp();
    const msg = m.messages.find((x) => x.template.name === 'customer_order_completed');
    expect(msg.to).toBe(CP);
    expect(msg.template.components[0]).toEqual({ type: 'header', parameters: [{ type: 'document', document: { id: 'media-1', filename: `Scrapwale-INV-${id}.pdf` } }] });
    const file = m.uploads[0].get('file') as File;
    expect(Buffer.from(await file.arrayBuffer()).subarray(0, 5).toString()).toBe('%PDF-');
    expect((await queued('customer_order_completed'))[0].status).toBe('sent');
    expect((await pool.query(`select status from notification_log where template = 'customer_order_completed'`)).rows).toEqual([{ status: 'accepted' }]);
    await sendQueuedWhatsApp();
    expect(m.uploads).toHaveLength(1);
  });
  it('sends a corrected invoice when a dispute is settled', async () => {
    await world();
    const id = await completeOrder();
    await pool.query(`update orders set status = 'Disputed' where id = $1`, [id]);
    expect(await loadInvoice(pool, id)).toBeNull();
    await admin(orders['orders.resolveDispute'], id, 'Set corrected weights', 'reweighed', [{ actualKg: 7, ratePaise: 1000 }]);
    expect((await queued('customer_order_completed')).map((r) => r.params[4])).toEqual(['₹60', '₹70']);
    const inv = (await loadInvoice(pool, id))!;
    expect(inv).toMatchObject({ number: `INV-${id}`, customer: 'Asha', totalPaise: 7000, vendors: [{ shop: 'Shop A', lines: [{ name: 'Iron', qty: '7 kg', rate: '₹10/kg', amountPaise: 7000 }] }] });
    expect((await invoicePdf(inv)).length).toBeGreaterThan(1000);
  });
});

describe('vendor and admin messages', () => {
  it('welcomes a new shop once', async () => {
    await user(VP, 'hi');
    const details = { shop: 'New Shop', owner: 'Ravi', serve: 'household', vendorType: 'Individual', address: '12 Market Road', pincode: '110085', upiId: 'ravi@okbank', categories: ['metal'], servicePincodes: ['110085'] };
    expect((await call('vendor', 'submit', VP, details)).statusCode).toBe(200);
    expect((await call('vendor', 'submit', VP, details)).statusCode).toBe(200);
    expect((await queued()).map((r) => [r.template, r.lang, r.params])).toEqual([['vendor_welcome', 'hi', ['Ravi', 'New Shop']]]);
  });
  it('says KYC is verified on approval, not on rejection', async () => {
    await world();
    await pool.query(`update vendors set kyc = 'Pending' where id = 'A'`);
    await pool.query(`insert into vendor_kyc_docs (id, vendor_id, kind, file_name, mime, size_kb, uploaded_at, review_ok) values ('D1','A','selfie','a.jpg','image/jpeg',1,now(),true)`);
    await admin(vendors['vendors.decideKyc'], 'A', 'Rejected', 'blurred');
    expect(await queued()).toEqual([]);
    await admin(vendors['vendors.decideKyc'], 'A', 'Approved', '');
    expect((await queued()).map((r) => [r.template, r.params])).toEqual([['vendor_kyc_verified', ['Ravi', 'Shop A']]]);
  });
  it('sends one subscription message per lapse', async () => {
    await world();
    expect(await queueSubscriptionPending()).toBe(0); // plan still running
    await pool.query(`update vendors set plan_ends = now() - interval '1 hour', sub = 'Grace' where id = 'A'`);
    expect(await queueSubscriptionPending()).toBe(1);
    expect(await queueSubscriptionPending()).toBe(0);
    await pool.query(`update vendors set plan_ends = now() - interval '1 minute' where id = 'A'`); // renewed, then ran out again
    expect(await queueSubscriptionPending()).toBe(1);
    await pool.query(`update vendors set plan_ends = now() - interval '20 days' where id = 'A'`); // lapsed long before this shipped
    expect(await queueSubscriptionPending()).toBe(0);
    await pool.query(`update vendors set plan_ends = now() - interval '2 hours', sub = 'Free' where id = 'A'`);
    expect(await queueSubscriptionPending()).toBe(0);
  });
  it('tells the vendor and the admin number about an admin assignment, but not about an ordinary offer', async () => {
    await world();
    await pool.query(`insert into settings (key, value) values ('admin_whatsapp','919800000000') on conflict (key) do update set value = excluded.value`);
    const id = await newOrder();
    expect(await queued()).toEqual([]);
    await admin(orders['orders.dispatch'], id, 'A');
    expect((await queued()).map((r) => [r.template, r.phone, r.params])).toEqual([
      ['vendor_order_assigned', VP, ['Ravi', id, 'Rohini 8 110085', 'Iron 5 kg', 'As soon as possible']],
      ['admin_order_assigned', '919800000000', [id, 'Shop A', 'Rohini 8 110085', 'Iron 5 kg', 'Ops']],
    ]);
  });
  it('sends nothing to people who never signed in, or when the change is rolled back', async () => {
    await addVendor('A');
    const id = await newOrder();
    await admin(orders['orders.dispatch'], id, 'A');
    expect(await queued()).toEqual([]);
    await user(VP); await pool.query(`update vendors set phone = '+91 98111 11111' where id = 'A'`);
    const second = await newOrder();
    await expect(tx(async (db) => { await orders['orders.dispatch'].fn({ db, actor: 'ops@t.test', perms: [] }, second, 'A'); throw new Error('undo'); })).rejects.toThrow('undo');
    expect(await queued()).toEqual([]);
  });
});

describe('the sender', () => {
  const add = (o: { lang?: string; age?: string } = {}) => pool.query(
    `insert into wa_outbox (phone, template, lang, params, dedupe_key, created_at) values ($1,'vendor_kyc_verified',$2,'["Ravi","Shop"]',$3, now() - $4::interval)`, [VP, o.lang ?? 'en', `k${Math.random()}`, o.age ?? '0 s']);
  it('waits for the token, then sends', async () => {
    await add(); config.whatsapp.token = '';
    expect(await sendQueuedWhatsApp()).toBe(0);
    expect((await queued())[0].status).toBe('queued');
    config.whatsapp.token = 't'; meta();
    expect(await sendQueuedWhatsApp()).toBe(1);
  });
  it('retries a rate limit later and gives up on a real refusal', async () => {
    await add(); meta(() => metaError(400, 130429));
    await sendQueuedWhatsApp();
    let [r] = await queued();
    expect([r.status, r.error_code, r.next_attempt_at > new Date()]).toEqual(['queued', 130429, true]);
    await pool.query('update wa_outbox set next_attempt_at = now()');
    meta(() => metaError(400, 131026));
    await sendQueuedWhatsApp();
    [r] = await queued();
    expect([r.status, r.error_code]).toEqual(['failed', 131026]);
  });
  it('holds a message while its template waits for approval, then sends it', async () => {
    await add({ lang: 'hi' }); meta(() => metaError(404, 132001));
    for (let i = 0; i < 8; i++) { await sendQueuedWhatsApp(); await pool.query('update wa_outbox set next_attempt_at = now()'); }
    expect((await queued()).map((r) => [r.status, r.error_code])).toEqual([['queued', 132001]]);
    meta();
    expect(await sendQueuedWhatsApp()).toBe(1);
    expect((await queued())[0].status).toBe('sent');
  });
  it('waits an hour between tries for approval', async () => {
    await add(); const m = meta(() => metaError(400, 132015));
    await sendQueuedWhatsApp(); await sendQueuedWhatsApp();
    expect(m.messages).toHaveLength(1);
    expect((await queued())[0].next_attempt_at.getTime() - Date.now()).toBeGreaterThan(55 * 60_000);
  });
  it('does not resend after a timeout, since the message may have gone out', async () => {
    await add(); vi.stubGlobal('fetch', vi.fn(async () => { throw new DOMException('slow', 'TimeoutError'); }));
    await sendQueuedWhatsApp();
    expect((await queued())[0].status).toBe('failed');
  });
  it('falls back to English when the Hindi template is not approved', async () => {
    await add({ lang: 'hi' });
    const m = meta((b) => (b.template.language.code === 'hi' ? metaError(404, 132001) : undefined));
    expect(await sendQueuedWhatsApp()).toBe(1);
    expect(m.messages.map((x) => x.template.language.code)).toEqual(['hi', 'en_US']);
  });
  it('respects STOP and drops messages older than a day', async () => {
    await add(); await add({ age: '25 hours' });
    await pool.query('insert into whatsapp_optouts (phone) values ($1)', [VP]);
    const m = meta();
    await sendQueuedWhatsApp();
    expect((await queued()).map((r) => r.status)).toEqual(['skipped', 'dropped']);
    expect(m.messages).toEqual([]);
  });
});
