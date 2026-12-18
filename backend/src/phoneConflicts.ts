// Lists mobile numbers that are both a customer and a vendor. Read only; run before migration 017: npm run phones:check
import { pool } from './db.js';

const last10 = `right(regexp_replace(phone, '\\D', '', 'g'), 10)`;
const { rows } = await pool.query(
  `select c.p as phone, c.ids as customers, v.ids as vendors
     from (select ${last10} as p, array_agg(id) as ids from customers group by 1) c
     join (select ${last10} as p, array_agg(id) as ids from vendors group by 1) v using (p) order by 1`);
console.log(rows.length ? `${rows.length} number(s) are both customer and vendor:` : 'No conflicting numbers.');
for (const r of rows) console.log(`  ${r.phone}  customers: ${r.customers.join(', ')}  vendors: ${r.vendors.join(', ')}`);
await pool.end();
