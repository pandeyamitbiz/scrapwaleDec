import { pool, tx } from '../db.js';
import { migrate } from '../migrate.js';
import { loadDistrict, type LoadReport } from './library.js';
import { loadNcr } from '../handlers/geo.js';

/**
 * Load the pincode library from the command line.
 *   npm run geo:load -- ncr                 all 27 NCR districts
 *   npm run geo:load -- Haryana Gurugram    one district
 * Add --api to read from data.gov.in (needs DATA_GOV_IN_API_KEY or the key saved in the CRM).
 * Only library tables change; cities, zones, pincodes and prices are left alone.
 */
const args = process.argv.slice(2).filter((a) => a !== '--api');
const source = process.argv.includes('--api') ? 'datagov' : 'snapshot';
await migrate();
const out = await tx(async (db) => {
  const ctx = { db, actor: 'geo:load cli' };
  if (args[0] === 'ncr') return loadNcr(ctx, source);
  if (args.length !== 2) throw new Error('Usage: npm run geo:load -- ncr | <State> <District> [--api]');
  return [await loadDistrict(db, args[0], args[1], ctx.actor, source)];
});
for (const r of out as (LoadReport | { name: string; state: string; error: string })[]) {
  if ('error' in r) console.log(`FAIL  ${r.state} / ${r.name}: ${r.error}`);
  else console.log(`ok    ${r.state} / ${r.name}: ${r.pincodes} pincodes, ${r.offices} post offices${r.inferred ? `, ${r.inferred} inferred` : ''}${r.noCentre.length ? `, no centre: ${r.noCentre.join(' ')}` : ''}${r.leftToChild.length ? `, ${r.leftToChild.length} left to a new district` : ''}${r.notFound.length ? `, not found: ${r.notFound.join(' ')}` : ''}`);
}
await pool.end();
