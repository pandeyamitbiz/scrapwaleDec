import Fastify from 'fastify';
import cors from '@fastify/cors';
import cookie from '@fastify/cookie';
import { config } from './config.js';
import { HttpError, pool, tx } from './db.js';
import { changePassword, currentStaff, login, logout, verifyTotpStep } from './auth.js';
import { orders } from './handlers/orders.js';
import { vendors, ratings, customers } from './handlers/vendors.js';
import { catalog } from './handlers/catalog.js';
import { money } from './handlers/money.js';
import { system } from './handlers/system.js';
import { prices } from './handlers/prices.js';
import { itemRequests } from './handlers/itemRequests.js';
import { geo } from './handlers/geo.js';
import { registerPublic } from './public.js';
import { registerAppAuth } from './appAuth.js';
import { vendorApi } from './vendor/index.js';
import { customerApi } from './customer/index.js';
import { RAZORPAY_WEBHOOK_PATH, payments } from './payments.js';
import { WEBHOOK_PATH, whatsappWebhook } from './whatsapp.js';
import { adminStream } from './notifications/adminStream.js';
import type { Handler } from './rpc.js';

export const registry: Record<string, Handler> = { ...orders, ...vendors, ...ratings, ...customers, ...catalog, ...money, ...system, ...prices, ...itemRequests, ...geo };

export async function buildApp() {
  const app = Fastify({ logger: config.production, bodyLimit: 2 * 1024 * 1024, trustProxy: '127.0.0.1' }); // Caddy is the only proxy, so req.ip is the real caller
  await app.register(cors, { origin: [...config.adminOrigins, ...config.publicOrigins], credentials: true, methods: ['GET', 'POST', 'OPTIONS'], allowedHeaders: ['content-type', 'x-requested-with'] });
  await app.register(cookie);

  // The app routes (/v1/auth, /v1/vendor) use Bearer tokens, not cookies, so they are exempt.
  // A browser form on another site cannot set this header, and CORS only lets our admin origin send it.
  app.addHook('preHandler', async (req) => {
    if (req.method === 'POST' && !['/v1/public/', '/v1/auth/', '/v1/vendor/', '/v1/customer/', '/v1/pay/', '/v1/fee-pay/'].some((p) => req.url.startsWith(p)) && req.routeOptions.url !== WEBHOOK_PATH && req.routeOptions.url !== RAZORPAY_WEBHOOK_PATH && req.headers['x-requested-with'] !== 'scrapwale-admin') throw new HttpError(403, 'Request not allowed.', 'csrf');
  });
  app.setErrorHandler((err: any, req, reply) => {
    if (err instanceof HttpError) return reply.status(err.status).send({ code: err.code, message: err.message });
    if (err?.code === '23505' && /already registered as a (vendor|customer)/.test(err.message)) return reply.status(409).send({ code: 'number_in_use', message: `${err.message}.` });
    if (err?.code === '23505') return reply.status(409).send({ code: 'duplicate', message: 'That already exists.' });
    if (err?.code === '23503') return reply.status(409).send({ code: 'in_use', message: 'This is still used by other records, so it cannot be changed this way.' });
    if (err?.statusCode && err.statusCode < 500) return reply.status(err.statusCode).send({ code: 'bad_request', message: 'Bad request.' });
    req.log.error(err);
    if (!config.production) console.error(err);
    return reply.status(500).send({ code: 'server', message: 'Something went wrong on our side. Try again, and tell a developer if it keeps happening.' });
  });

  registerPublic(app);
  registerAppAuth(app);
  await app.register(vendorApi);
  await app.register(customerApi);
  await app.register(payments);
  await app.register(whatsappWebhook);
  app.get('/health', async () => { await pool.query('select 1'); return { ok: true }; });
  app.post('/v1/admin/auth/login', async (req, reply) => { const b = req.body as any; return login(req, reply, b?.email, b?.password); });
  app.post('/v1/admin/auth/totp', async (req, reply) => { const b = req.body as any; return verifyTotpStep(req, reply, b?.email, b?.code); });
  adminStream(app);
  app.post('/v1/admin/auth/me', async (req) => currentStaff(req));
  app.post('/v1/admin/auth/password', async (req) => { const b = req.body as any; return changePassword(req, b?.current, b?.next); });
  app.post('/v1/admin/auth/logout', async (req, reply) => { await logout(req, reply); return {}; });

  app.post('/v1/admin/rpc/:name', async (req) => {
    const { name } = req.params as { name: string };
    const handler = Object.hasOwn(registry, name) ? registry[name] : undefined;
    if (!handler) throw new HttpError(404, 'Unknown request.', 'not_found');
    const staff = await currentStaff(req);
    if (handler.perms && !handler.perms.some((p) => staff.permissions.includes(p))) throw new HttpError(403, 'You do not have permission to do this. Ask a Super Admin.', 'forbidden');
    const args = Array.isArray((req.body as any)?.args) ? (req.body as any).args : [];
    // Every call is one transaction: the change and its audit row commit together or not at all.
    const out = await tx((db) => Promise.resolve(handler.fn({ db, actor: staff.email, perms: staff.permissions }, ...args)));
    return { result: out ?? null };
  });
  return app;
}
