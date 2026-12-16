// First Super Admin for a real environment:  BOOTSTRAP_EMAIL=you@x.com BOOTSTRAP_PASSWORD='...' npm run bootstrap
import { pool } from './db.js';
import { migrate } from './migrate.js';
import { hashPassword } from './security.js';

const email = process.env.BOOTSTRAP_EMAIL?.trim().toLowerCase(), pw = process.env.BOOTSTRAP_PASSWORD;
if (!email || !pw || pw.length < 12) { console.error('Set BOOTSTRAP_EMAIL and BOOTSTRAP_PASSWORD (12+ characters).'); process.exit(1); }
await migrate();
await pool.query(`insert into staff (email, name, role_id, password_hash) values ($1, 'Super Admin', 'super-admin', $2)
  on conflict (email) do update set password_hash = excluded.password_hash, totp_secret = null, active = true`, [email, await hashPassword(pw)]);
console.log(`Super Admin ${email} ready. You set up the authenticator app at first sign-in.`);
await pool.end();
