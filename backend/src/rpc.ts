import type { PoolClient } from 'pg';
import type { Permission, ListParams } from '../../admin-crm/src/data/types.js';
import { bad } from './db.js';

export interface Ctx { db: PoolClient; actor: string; perms: Permission[] }
export type Handler = { perms: Permission[] | null; fn: (ctx: Ctx, ...args: any[]) => Promise<unknown> | unknown };
/** `perms` = caller needs at least one of them. null = any signed-in staff member. */
export const h = (perms: Permission | Permission[] | null, fn: Handler['fn']): Handler => ({ perms: perms === null ? null : Array.isArray(perms) ? perms : [perms], fn });

export interface PagedSpec<T> {
  select: string; from: string; where?: string[]; params?: unknown[]; search?: string[];
  filters?: Record<string, string>; /** Phone columns. A typed number finds them whatever the spaces, +91 or leading 0. */ phones?: string[];
  sorts?: Record<string, string>; defaultSort: string;
  map: (rows: any[], ctx: Ctx) => Promise<T[]> | T[];
}
/** The digits of a typed phone number without +91 or a leading 0, or null when the text is not a phone number. */
export function phoneDigits(q: string): string | null {
  if (!/^[\d\s+()-]+$/.test(q)) return null;
  const d = q.replace(/\D/g, '');
  if (d.length < 3) return null;
  if (d.length > 10 && d.startsWith('91')) return d.slice(2);
  if (/^\s*\+91/.test(q)) return d.slice(2) || null;
  return d.length > 10 && d.startsWith('0') ? d.slice(1) : d;
}
/** Search, filter, sort and page in SQL. Column names come from the spec, never from the caller. */
export async function paged<T>(ctx: Ctx, s: PagedSpec<T>, p: ListParams): Promise<{ rows: T[]; total: number }> {
  const params = [...(s.params ?? [])];
  const where = [...(s.where ?? [])];
  if (p.q?.trim() && s.search?.length) {
    params.push(`%${p.q.trim().replace(/[\\%_]/g, (m) => `\\${m}`)}%`);
    const any = s.search.map((c) => `${c}::text ilike $${params.length}`);
    const digits = phoneDigits(p.q);
    if (digits && s.phones?.length) { params.push(`%${digits}%`); any.push(...s.phones.map((c) => `regexp_replace(${c}, '\\D', '', 'g') like $${params.length}`)); }
    where.push(`(${any.join(' or ')})`);
  }
  for (const [k, expr] of Object.entries(s.filters ?? {})) {
    const v = p.filters?.[k];
    if (v !== undefined && v !== '') { params.push(v); where.push(`(${expr})::text = $${params.length}::text`); }
  }
  const w = where.length ? `where ${where.join(' and ')}` : '';
  const total = Number((await ctx.db.query(`select count(*) from ${s.from} ${w}`, params)).rows[0].count);
  const sortExpr = p.sort && s.sorts?.[p.sort.key] ? `${s.sorts[p.sort.key]} ${p.sort.dir === 'asc' ? 'asc' : 'desc'} nulls last, ${s.defaultSort}` : s.defaultSort;
  const pageSize = Math.min(Math.max(Math.floor(p.pageSize) || 15, 1), 100000), page = Math.max(Math.floor(p.page) || 1, 1);
  const rows = (await ctx.db.query(`select ${s.select} from ${s.from} ${w} order by ${sortExpr} limit ${pageSize} offset ${(page - 1) * pageSize}`, params)).rows;
  return { rows: await s.map(rows, ctx), total };
}
export const need = (cond: unknown, msg: string) => { if (!cond) throw bad(msg); };
export const rupees = (paise: number) => `₹${paise / 100}`;
