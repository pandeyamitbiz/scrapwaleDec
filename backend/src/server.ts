import { buildApp } from './app.js';
import { config } from './config.js';
import { pool, tx } from './db.js';
import { migrate } from './migrate.js';
import { expireOffers } from './matching.js';

// In production migrations run as the owner role via deploy/server/30-migrate.sh; the API role cannot change the schema.
if (!process.env.SKIP_MIGRATE) await migrate();
const app = await buildApp();
// Offer timeouts. One process runs this; with several API instances move it to the worker.
setInterval(() => { tx((db) => expireOffers(db)).catch((e) => console.error('expireOffers', e)); }, 15000).unref();
await app.listen({ port: config.port, host: process.env.HOST ?? '127.0.0.1' });
console.log(`Scrapwale admin API on ${config.port}`);
process.on('SIGTERM', async () => { await app.close(); await pool.end(); });
