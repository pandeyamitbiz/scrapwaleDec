import type { FastifyInstance } from 'fastify';
import { requireApp } from '../appAuth.js';
import { catalogRoutes } from './catalog.js';
import { placesRoutes } from './places.js';
import { orderRoutes } from './orders.js';
import { profileRoutes } from './profile.js';
import { notificationRoutes } from '../notifications/routes.js';

export { releaseScheduled } from './orders.js';

/** Everything under /v1/customer. Registered as a plugin, so the sign-in check and the file parser stay inside it. */
export async function customerApi(app: FastifyInstance) {
  app.addHook('preHandler', requireApp('customer'));
  profileRoutes(app);
  catalogRoutes(app);
  orderRoutes(app);
  placesRoutes(app, 'customer');
  notificationRoutes(app, 'customer');
}
