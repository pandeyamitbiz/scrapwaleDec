import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { config } from './config.js';
import type { Db } from './db.js';

/** Names the admin Settings page may set. */
export const SECRET_NAMES = ['google_maps_key', 'fcm_service_account', 'data_gov_in_key'] as const;
export type SecretName = (typeof SECRET_NAMES)[number];

// SECRETS_KEY is the proper key. Without it the key is derived from SESSION_SECRET, which then must not change.
const key = () => createHash('sha256').update(`app-secrets:${process.env.SECRETS_KEY || config.sessionSecret}`).digest();

export function encrypt(name: string, value: string): string {
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key(), iv);
  c.setAAD(Buffer.from(name));
  const ct = Buffer.concat([c.update(value, 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64');
}
export function decrypt(name: string, blob: string): string {
  const b = Buffer.from(blob, 'base64');
  const d = createDecipheriv('aes-256-gcm', key(), b.subarray(0, 12));
  d.setAAD(Buffer.from(name)); d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
}

/** The plain value, or null when it was never set (or cannot be read with the current key). */
export async function getSecret(db: Db, name: string): Promise<string | null> {
  const r = (await db.query('select ciphertext from app_secrets where name = $1', [name])).rows[0];
  if (!r) return null;
  try { return decrypt(name, r.ciphertext); } catch { return null; }
}
export async function setSecret(db: Db, name: string, value: string | null, by: string) {
  if (!value) { await db.query('delete from app_secrets where name = $1', [name]); return; }
  await db.query(
    `insert into app_secrets (name, ciphertext, updated_by) values ($1,$2,$3)
     on conflict (name) do update set ciphertext = excluded.ciphertext, updated_at = now(), updated_by = excluded.updated_by`, [name, encrypt(name, value), by]);
}
