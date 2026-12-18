import type { FastifyInstance } from 'fastify';
import { requireApp } from '../appAuth.js';
import { pool } from '../db.js';
import { sweepSubscriptions } from './common.js';
import { placesRoutes } from '../customer/places.js';
import { profileRoutes } from './profile.js';
import { tripRoutes } from './trips.js';
import { notificationRoutes } from '../notifications/routes.js';
import { setupFeeRoutes } from './setupFee.js';

/** Everything under /v1/vendor. Registered as a plugin, so the sign-in check and the file parser stay inside it. */
export async function vendorApi(app: FastifyInstance) {
  app.addHook('preHandler', requireApp('vendor'));
  profileRoutes(app);
  tripRoutes(app);
  setupFeeRoutes(app);
  placesRoutes(app, 'vendor');
  notificationRoutes(app, 'vendor');
  const timer = setInterval(() => { sweepSubscriptions(pool).catch((e) => console.error('sweepSubscriptions', e)); }, 10 * 60_000);
  timer.unref();
  app.addHook('onClose', async () => clearInterval(timer));
}
