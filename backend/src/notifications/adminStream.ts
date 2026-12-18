// Live alerts for the CRM over Server-Sent Events. The database stays the truth: the bell and the nav badge are read from `alerts.list`,
// and an event only says "look again now" (plus a toast with sound). A dropped connection loses nothing; the browser reconnects and refetches.
import type { FastifyInstance } from 'fastify';
import { HttpError, pool } from '../db.js';
import { currentStaff } from '../auth.js';

export interface Client { write(chunk: string): unknown; end(): unknown }
const clients = new Set<Client>();
const MAX_LIFETIME_MS = 10 * 60_000; // staff sessions can end; reconnecting re-checks the cookie
const HEARTBEAT_MS = 25_000;

export const frame = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
export const addClient = (c: Client) => { clients.add(c); return () => clients.delete(c); };
export const clientCount = () => clients.size;

/** Sends to everyone connected. A client that errors is dropped. */
export function publish(event: string, data: unknown) {
  const f = frame(event, data);
  for (const c of [...clients]) {
    try { c.write(f); } catch { clients.delete(c); }
  }
}

export function adminStream(app: FastifyInstance) {
  app.get('/v1/admin/stream', async (req, reply) => {
    const staff = await currentStaff(req);
    if (!staff.permissions.includes('orders.view')) throw new HttpError(403, 'You do not have permission to do this. Ask a Super Admin.', 'forbidden');
    reply.hijack();
    const res = reply.raw;
    // Hijacked replies skip Fastify's normal send, so carry over the CORS headers the cors plugin already set.
    res.writeHead(200, { ...reply.getHeaders(), 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache, no-transform', connection: 'keep-alive', 'x-accel-buffering': 'no' } as any);
    res.write(`retry: 5000\n${frame('hello', { at: new Date().toISOString() })}`);
    const remove = addClient(res);
    const beat = setInterval(() => { try { res.write(': ping\n\n'); } catch { /* closed */ } }, HEARTBEAT_MS);
    const life = setTimeout(() => res.end(), MAX_LIFETIME_MS);
    req.raw.on('close', () => { clearInterval(beat); clearTimeout(life); remove(); });
  });
}

/**
 * Worker tick: tells the CRM about orders that now need a vendor picked by hand. Each order is claimed once (crm_alerted_at) before it is
 * published. Runs every few seconds, so the bell rings within about 5 s of matching giving up. Returns how many orders were announced.
 */
export async function alertCrmNoVendor(): Promise<number> {
  const rows = (await pool.query(
    `update orders set crm_alerted_at = now() where id in (
       select id from orders where needs_admin and crm_alerted_at is null and status in ('Searching','NoVendorFound','Scheduled')
          and created_at > now() - interval '1 day' order by created_at limit 20)
     returning id, area, pincode, city, created_at`)).rows;
  for (const o of rows) publish('alert', { type: 'order.needs_vendor', orderId: o.id, area: o.area, pincode: o.pincode, city: o.city, at: new Date().toISOString() });
  return rows.length;
}
