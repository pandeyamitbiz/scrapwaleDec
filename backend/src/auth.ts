import type { FastifyReply, FastifyRequest } from 'fastify';
import { config } from './config.js';
import { audit, HttpError, pool, tx } from './db.js';
import { checkPassword, hashPassword, newToken, newTotpSecret, sha256, sign, unsign, verifyTotp } from './security.js';
import { ALL_PERMS } from './handlers/system.js';
import type { Permission, Staff } from '../../admin-crm/src/data/types.js';

const SESSION = 'sw_session', CHALLENGE = 'sw_challenge';
const cookieOpts = (maxAgeS: number) => ({ httpOnly: true, sameSite: 'lax' as const, secure: config.production, path: '/', domain: config.cookieDomain, maxAge: maxAgeS });
const WRONG = 'Email or password is wrong.';

export async function staffWithPerms(email: string): Promise<(Staff & { active: boolean }) | null> {
  const s = (await pool.query('select s.*, r.name as role, r.locked from staff s join roles r on r.id = s.role_id where email = $1', [email])).rows[0];
  if (!s) return null;
  const perms: Permission[] = s.locked ? [...ALL_PERMS] : (await pool.query('select permission from role_permissions where role_id = $1', [s.role_id])).rows.map((r) => r.permission);
  return { email: s.email, name: s.name, role: s.role, permissions: perms, active: s.active };
}

export async function login(req: FastifyRequest, reply: FastifyReply, email: string, password: string) {
  email = (email ?? '').trim().toLowerCase();
  const s = (await pool.query('select * from staff where email = $1', [email])).rows[0];
  if (s?.locked_until && new Date(s.locked_until) > new Date()) throw new HttpError(429, 'Too many wrong attempts. Try again in 15 minutes.', 'locked');
  const ok = s && (await checkPassword(password ?? '', s.password_hash));
  if (!ok) {
    if (s) await pool.query(`update staff set failed_logins = failed_logins + 1, locked_until = case when failed_logins + 1 >= 5 then now() + interval '15 minutes' end where email = $1`, [email]);
    throw new HttpError(401, WRONG, 'login');
  }
  if (!s.active) throw new HttpError(403, 'This account has been disabled. Ask a Super Admin.', 'disabled');
  await pool.query('update staff set failed_logins = 0, locked_until = null where email = $1', [email]);
  if (!config.requireTotp) return { needsTotp: false as const, staff: await startSession(reply, email) };
  const enroll = s.totp_secret ? undefined : newTotpSecret();
  const payload = JSON.stringify({ e: email, x: Date.now() + 5 * 60000, n: enroll ?? null });
  reply.setCookie(CHALLENGE, sign(Buffer.from(payload).toString('base64url'), config.sessionSecret), cookieOpts(300));
  return { needsTotp: true as const, enroll: enroll ? { secret: enroll, otpauth: `otpauth://totp/Scrapwale%20Admin:${encodeURIComponent(email)}?secret=${enroll}&issuer=Scrapwale%20Admin` } : undefined };
}

/** Creates the session row and cookie for an authenticated staff member. */
async function startSession(reply: FastifyReply, email: string): Promise<Staff> {
  const token = newToken();
  await pool.query('insert into sessions (token_hash, email, expires_at) values ($1,$2,now() + ($3 || \' hours\')::interval)', [sha256(token), email, String(config.sessionHours)]);
  reply.setCookie(SESSION, token, cookieOpts(config.sessionHours * 3600));
  reply.clearCookie(CHALLENGE, { path: '/', domain: config.cookieDomain });
  const st = await staffWithPerms(email);
  return { email: st!.email, name: st!.name, role: st!.role, permissions: st!.permissions };
}

export async function verifyTotpStep(req: FastifyRequest, reply: FastifyReply, email: string, code: string): Promise<Staff> {
  if (!config.requireTotp) throw new HttpError(400, 'Authenticator codes are turned off. Sign in with your password.', 'totp_off');
  email = (email ?? '').trim().toLowerCase();
  const raw = unsign(req.cookies[CHALLENGE], config.sessionSecret);
  const ch = raw ? JSON.parse(Buffer.from(raw, 'base64url').toString()) : null;
  if (!ch || ch.e !== email || ch.x < Date.now()) throw new HttpError(401, 'Sign in again with your password first.', 'challenge');
  const s = (await pool.query('select * from staff where email = $1', [email])).rows[0];
  if (!s || !s.active) throw new HttpError(403, 'This account has been disabled. Ask a Super Admin.', 'disabled');
  if (s.locked_until && new Date(s.locked_until) > new Date()) throw new HttpError(429, 'Too many wrong attempts. Try again in 15 minutes.', 'locked');
  const secret: string | null = s.totp_secret ?? ch.n;
  const good = !!secret && (verifyTotp(secret, String(code).trim()) || (config.devFixedTotp !== undefined && code === config.devFixedTotp));
  if (!good) {
    await pool.query(`update staff set failed_logins = failed_logins + 1, locked_until = case when failed_logins + 1 >= 5 then now() + interval '15 minutes' end where email = $1`, [email]);
    throw new HttpError(401, 'That code is not right. Try again.', 'totp');
  }
  if (!s.totp_secret) await pool.query('update staff set totp_secret = $2 where email = $1', [email, secret]);
  await pool.query('update staff set failed_logins = 0, locked_until = null where email = $1', [email]);
  return startSession(reply, email);
}

/** Who is calling. Permissions are read from the database on every call, never from the cookie. */
export async function currentStaff(req: FastifyRequest): Promise<Staff> {
  const token = req.cookies[SESSION];
  if (!token) throw new HttpError(401, 'Please sign in again.', 'auth');
  const row = (await pool.query('select email from sessions where token_hash = $1 and expires_at > now()', [sha256(token)])).rows[0];
  const st = row ? await staffWithPerms(row.email) : null;
  if (!st) throw new HttpError(401, 'Please sign in again.', 'auth');
  if (!st.active) throw new HttpError(403, 'This account has been disabled. Ask a Super Admin.', 'disabled');
  return { email: st.email, name: st.name, role: st.role, permissions: st.permissions };
}

/** Signed-in staff change their own password. Their other sessions are signed out; this one stays. */
export async function changePassword(req: FastifyRequest, current: string, next: string) {
  const { email } = await currentStaff(req);
  const s = (await pool.query('select * from staff where email = $1', [email])).rows[0];
  if (s.locked_until && new Date(s.locked_until) > new Date()) throw new HttpError(429, 'Too many wrong attempts. Try again in 15 minutes.', 'locked');
  if (!(await checkPassword(String(current ?? ''), s.password_hash))) {
    await pool.query(`update staff set failed_logins = failed_logins + 1, locked_until = case when failed_logins + 1 >= 5 then now() + interval '15 minutes' end where email = $1`, [email]);
    throw new HttpError(400, 'Your current password is wrong.', 'invalid');
  }
  if (typeof next !== 'string' || next.length < 12) throw new HttpError(400, 'Use at least 12 characters for the new password.', 'invalid');
  const hash = await hashPassword(next);
  await tx(async (db) => {
    await db.query('update staff set password_hash = $2, failed_logins = 0, locked_until = null where email = $1', [email, hash]);
    await db.query('delete from sessions where email = $1 and token_hash <> $2', [email, sha256(req.cookies[SESSION]!)]);
    await audit(db, email, 'Password changed', email);
  });
  return {};
}

export async function logout(req: FastifyRequest, reply: FastifyReply) {
  const token = req.cookies[SESSION];
  if (token) await pool.query('delete from sessions where token_hash = $1', [sha256(token)]);
  reply.clearCookie(SESSION, { path: '/', domain: config.cookieDomain });
}
