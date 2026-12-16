import pg from 'pg';
import { config } from './config.js';

pg.types.setTypeParser(1700, (v) => Number(v)); // numeric -> number (kg, rating)
pg.types.setTypeParser(20, (v) => Number(v)); // bigint ids

export const pool = new pg.Pool({ connection: undefined, connectionString: config.databaseUrl, max: 10 } as pg.PoolConfig);
export type Db = pg.PoolClient | pg.Pool;

/** One transaction. Every admin write runs in one so the audit row and the change commit together. */
export async function tx<T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query('begin');
    const r = await fn(c);
    await c.query('commit');
    return r;
  } catch (e) {
    await c.query('rollback').catch(() => {});
    throw e;
  } finally { c.release(); }
}

export async function audit(db: Db, actor: string, action: string, target: string) {
  await db.query('insert into audit_log (actor, action, target) values ($1,$2,$3)', [actor, action, target]);
}

/** An error whose message is safe to show to staff. */
export class HttpError extends Error {
  constructor(public status: number, message: string, public code = 'error') { super(message); }
}
export const bad = (m: string) => new HttpError(400, m, 'invalid');
export const notFound = (what: string) => new HttpError(404, `Not found: ${what}`, 'not_found');
