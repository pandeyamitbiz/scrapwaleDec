import { buildApp } from './app.js';
import { config } from './config.js';
import { pool, tx } from './db.js';
import { migrate } from './migrate.js';
import { escalateStale, expireOffers } from './matching.js';
import { alertAdminNoVendor } from './notify.js';
import { loadRazorpay } from './razorpay.js';
import { releaseScheduled } from './customer/index.js';

// In production migrations run as the owner role via deploy/server/30-migrate.sh; the API role cannot change the schema.
if (!process.env.SKIP_MIGRATE) await migrate();
await loadRazorpay(pool);
const app = await buildApp();
// Offer timeouts. One process runs this; with several API instances move it to the worker.
setInterval(() => { alertAdminNoVendor().catch((e) => console.error('alertAdminNoVendor', e)); }, 15000).unref();
setInterval(() => { tx((db) => escalateStale(db)).catch((e) => console.error('escalateStale', e)); }, 15000).unref();
setInterval(() => { tx((db) => expireOffers(db)).catch((e) => console.error('expireOffers', e)); }, 15000).unref();
setInterval(() => { loadRazorpay(pool).catch((e) => console.error('loadRazorpay', e)); }, 60000).unref();
setInterval(() => { releaseScheduled().catch((e) => console.error('releaseScheduled', e)); }, 60000).unref();
await app.listen({ port: config.port, host: process.env.HOST ?? '127.0.0.1' });
console.log(`Scrapwale admin API on ${config.port}`);
process.on('SIGTERM', async () => { await app.close(); await pool.end(); });
