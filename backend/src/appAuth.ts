// Sign-in for the customer and vendor apps: a WhatsApp code, then a short access token and a rotating refresh token.
import { createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { config } from './config.js';
import { HttpError, pool, tx } from './db.js';
import type { Db } from './db.js';
import { notifyOtp } from './notify.js';
import { newToken, sha256 } from './security.js';
import { waPhone, WhatsAppError, type Lang } from './whatsapp.js';

export type AppName = 'customer' | 'vendor';
export type AppUser = { userId: string; phone: string; app: AppName };
declare module 'fastify' { interface FastifyRequest { appUser?: AppUser } }

export const CONSENT_VERSION = '2026-12-16';
const OTP_MINUTES = 5, MAX_ATTEMPTS = 5, ACCESS_SECONDS = 900, REFRESH_DAYS = 60, RESEND_SECONDS = 30;
const AGAIN = 'Please sign in again.';
const EXPIRED = 'That code has expired. Ask for a new one.';
const LOCKED = 'Too many wrong codes. Ask for a new one in a few minutes.';

const secret = () => config.appAuth.secret || createHmac('sha256', config.sessionSecret).update('app-auth').digest('hex');
const hmac = (v: string) => createHmac('sha256', secret()).update(v).digest('base64url');
const equal = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };
const newId = (p: string) => `${p}-${randomBytes(9).toString('hex')}`;
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
const appName = (v: unknown): AppName => {
  if (v !== 'customer' && v !== 'vendor') throw new HttpError(400, 'Bad request.', 'bad_request');
  return v;
};

export function signAccess(u: AppUser, nowMs = Date.now()) {
  const head = Buffer.from('{"alg":"HS256","typ":"JWT"}').toString('base64url');
  const body = Buffer.from(JSON.stringify({ sub: u.userId, phone: u.phone, app: u.app, exp: Math.floor(nowMs / 1000) + ACCESS_SECONDS })).toString('base64url');
  return `${head}.${body}.${hmac(`${head}.${body}`)}`;
}
export function readAccess(token: string, nowMs = Date.now()): AppUser | null {
  const [head, body, sig, more] = token.split('.');
  if (!head || !body || !sig || more !== undefined || !equal(sig, hmac(`${head}.${body}`))) return null;
  const p = JSON.parse(Buffer.from(body, 'base64url').toString());
  return p.exp * 1000 > nowMs ? { userId: p.sub, phone: p.phone, app: p.app } : null;
}

/** preHandler for app routes: sets req.appUser from the Bearer token. 401 'auth' or 403 'forbidden'. */
export function requireApp(app?: AppName) {
  return async (req: FastifyRequest) => {
    const h = req.headers.authorization ?? '';
    const u = h.startsWith('Bearer ') ? readAccess(h.slice(7)) : null;
    if (!u) throw new HttpError(401, AGAIN, 'auth');
    if (app && u.app !== app) throw new HttpError(403, 'Request not allowed.', 'forbidden');
    req.appUser = u;
  };
}

/** A mobile number is either a customer or a vendor, never both. */
export async function assertRoleFree(db: Db, app: AppName, phone: string) {
  const other = app === 'vendor' ? 'customers' : 'vendors';
  const hit = (await db.query(`select 1 from ${other} where right(regexp_replace(phone, '\\D', '', 'g'), 10) = $1 limit 1`, [phone.slice(-10)])).rowCount;
  if (hit) {
    throw new HttpError(409, app === 'vendor' ? 'This number is already registered as a customer. Use a different number for the vendor app.'
      : 'This number is already registered as a vendor. Use a different number for the customer app.', 'number_in_use');
  }
}

async function requestCode(req: FastifyRequest) {
  const b = (req.body ?? {}) as Record<string, unknown>;
  const phone = waPhone(str(b.phone, 20)), app = appName(b.app);
  const lang: Lang = b.language === 'hi' ? 'hi' : 'en';
  const device = str(b.deviceId, 64) || null;
  if (b.consent !== true) throw new HttpError(400, 'Please accept the terms and WhatsApp messages to continue.', 'consent_required');
  await assertRoleFree(pool, app, phone);

  const { reviewPhone, reviewOtp, devFixedOtp, dailyCap } = config.appAuth;
  const review = !!reviewPhone && !!reviewOtp && phone.slice(-10) === reviewPhone.slice(-10);
  const code = review ? reviewOtp : devFixedOtp ?? String(randomInt(0, 1_000_000)).padStart(6, '0');
  const id = newId('otp');

  await tx(async (db) => {
    // Serialises requests for one number, so parallel calls cannot slip past the limits.
    await db.query('select pg_advisory_xact_lock(hashtext($1))', [phone]);
    const n = (await db.query(
      `select
         count(*) filter (where phone = $1 and created_at > now() - make_interval(secs => ${RESEND_SECONDS}))::int as just,
         count(*) filter (where phone = $1 and created_at > now() - interval '10 minutes')::int as phone10,
         count(*) filter (where phone = $1)::int as phone_day,
         count(*) filter (where ip = $2 and created_at > now() - interval '10 minutes')::int as ip10,
         count(*) filter (where ip = $2)::int as ip_day,
         count(*) filter (where device_id = $3 and created_at > now() - interval '10 minutes')::int as device10,
         count(*)::int as total
       from otp_challenges where created_at > now() - interval '1 day'`, [phone, req.ip, device])).rows[0];
    if (n.total >= dailyCap) {
      req.log.error({ whatsapp: 'otp_daily_cap', cap: dailyCap });
      throw new HttpError(429, 'Sign-in codes are paused for now. Please try again later.', 'rate_limited');
    }
    if (n.just >= 1 || n.phone10 >= 3 || n.phone_day >= 10 || n.ip10 >= 30 || n.ip_day >= 100 || n.device10 >= 5) {
      throw new HttpError(429, 'Too many tries. Please wait a few minutes and try again.', 'rate_limited');
    }
    // Only the newest code works.
    await db.query('update otp_challenges set consumed_at = now() where phone = $1 and app = $2 and consumed_at is null', [phone, app]);
    await db.query(
      `insert into otp_challenges (id, phone, app, code_hash, language, marketing, ip, device_id, expires_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8, now() + make_interval(mins => ${OTP_MINUTES}))`,
      [id, phone, app, hmac(`${id}:${code}`), lang, b.marketingConsent === true, req.ip, device]);
  });

  if (!review && !devFixedOtp) {
    try { await notifyOtp(phone, code, lang, id); } catch (e) {
      const meta = e instanceof WhatsAppError ? e.code : undefined;
      if (meta === 131026) throw new HttpError(422, 'This number is not on WhatsApp. Use a number that has WhatsApp.', 'not_on_whatsapp');
      req.log.error({ whatsapp: 'otp_send_failed', code: meta });
      throw new HttpError(502, 'We could not send the code. Please try again.', 'send_failed');
    }
  }
  return { challengeId: id, expiresIn: OTP_MINUTES * 60, resendIn: RESEND_SECONDS };
}

/** Delivery of one code, for the "not on WhatsApp" message. The challenge id is random and known only to the requester. */
async function codeStatus(req: FastifyRequest) {
  const id = str((req.body as any)?.challengeId, 64);
  const row = (await pool.query('select status, error_code from notification_log where ref = $1 order by id desc limit 1', [id])).rows[0];
  return { status: (row?.status ?? 'unknown') as string, notOnWhatsApp: row?.error_code === 131026 };
}

async function onboardingState(db: Db, phone: string) {
  const v = (await db.query(
    `select kyc, suspended_at from vendors where right(regexp_replace(phone, '\\D', '', 'g'), 10) = $1 order by joined_at desc limit 1`, [phone.slice(-10)])).rows[0];
  if (!v) return 'Draft';
  return v.suspended_at ? 'Suspended' : (v.kyc as string);
}

async function issue(db: Db, u: AppUser, device: string | null) {
  const refreshToken = newToken(), id = newId('rt');
  await db.query(
    `insert into refresh_tokens (id, user_id, app, token_hash, device_id, expires_at) values ($1,$2,$3,$4,$5, now() + make_interval(days => ${REFRESH_DAYS}))`,
    [id, u.userId, u.app, sha256(refreshToken), device]);
  return { id, tokens: { accessToken: signAccess(u), refreshToken, expiresIn: ACCESS_SECONDS } };
}

/** Returns the session, or {triesLeft} for a wrong code. */
async function verifyCode(req: FastifyRequest) {
  const b = (req.body ?? {}) as Record<string, unknown>;
  const phone = waPhone(str(b.phone, 20)), app = appName(b.app), code = str(b.code, 12);
  const latest = `(select id from otp_challenges where phone = $1 and app = $2 and consumed_at is null order by created_at desc limit 1)`;
  // The attempt is counted and committed before the code is compared, so parallel guesses cannot get extra tries.
  const c = (await pool.query(`update otp_challenges set attempts = attempts + 1 where id = ${latest} and attempts < ${MAX_ATTEMPTS} returning *`, [phone, app])).rows[0];
  if (!c) {
    const live = (await pool.query(`select 1 from otp_challenges where id = ${latest} and expires_at > now()`, [phone, app])).rowCount;
    if (live) throw new HttpError(429, LOCKED, 'locked');
    throw new HttpError(410, EXPIRED, 'expired');
  }
  if (new Date(c.expires_at) <= new Date()) throw new HttpError(410, EXPIRED, 'expired');
  if (!equal(c.code_hash, hmac(`${c.id}:${code}`))) {
    if (c.attempts >= MAX_ATTEMPTS) throw new HttpError(429, LOCKED, 'locked');
    return { triesLeft: MAX_ATTEMPTS - c.attempts };
  }

  return tx(async (db) => {
    const used = await db.query('update otp_challenges set consumed_at = now() where id = $1 and consumed_at is null', [c.id]);
    if (!used.rowCount) throw new HttpError(410, EXPIRED, 'expired');
    const source = `${app}_app_login`;
    const u = (await db.query(
      `insert into users (id, phone, language, whatsapp_consent_at, consent_version, consent_source) values ($1,$2,$3,now(),$4,$5)
       on conflict (phone) do update set language = excluded.language, whatsapp_consent_at = now(), consent_version = excluded.consent_version, consent_source = excluded.consent_source
       returning id, status, language`, [newId('U'), phone, c.language, CONSENT_VERSION, source])).rows[0];
    if (u.status !== 'Active') throw new HttpError(403, 'This account is blocked. Please contact support.', 'blocked');
    await assertRoleFree(db, app, phone);
    // Unticked means "not asked again", never "withdraw": that is done from Account settings.
    if (c.marketing) await db.query('update users set marketing_consent_at = now(), marketing_version = $2, marketing_source = $3 where id = $1', [u.id, CONSENT_VERSION, source]);
    await db.query('delete from whatsapp_optouts where phone = $1', [phone]);
    const { tokens } = await issue(db, { userId: u.id, phone, app }, str(b.deviceId, 64) || null);
    return {
      ...tokens, user: { id: u.id as string, phone, language: u.language as Lang }, role: app,
      onboardingState: app === 'vendor' ? await onboardingState(db, phone) : null,
    };
  });
}

async function refresh(req: FastifyRequest) {
  const hash = sha256(str((req.body as any)?.refreshToken, 200));
  // Errors are thrown after the transaction, so a revocation made inside it is kept.
  const out = await tx(async (db) => {
    const t = (await db.query(
      `select t.*, u.phone, u.status, t.expires_at > now() as live from refresh_tokens t join users u on u.id = t.user_id where t.token_hash = $1 for update of t`, [hash])).rows[0];
    if (!t) return null;
    if (t.revoked_at) {
      // A token that was already swapped is being used again: someone copied it, so sign this app out everywhere.
      if (t.replaced_by) await db.query('update refresh_tokens set revoked_at = now() where user_id = $1 and app = $2 and revoked_at is null', [t.user_id, t.app]);
      return null;
    }
    if (!t.live || t.status !== 'Active') return null;
    const next = await issue(db, { userId: t.user_id, phone: t.phone, app: t.app }, t.device_id);
    await db.query('update refresh_tokens set revoked_at = now(), replaced_by = $2 where id = $1', [t.id, next.id]);
    return next.tokens;
  });
  if (!out) throw new HttpError(401, AGAIN, 'auth');
  return out;
}

export function registerAppAuth(app: FastifyInstance) {
  app.post('/v1/auth/otp/request', requestCode);
  app.post('/v1/auth/otp/status', codeStatus);
  app.post('/v1/auth/otp/verify', async (req, reply) => {
    const out = await verifyCode(req);
    if ('triesLeft' in out) return reply.status(401).send({ code: 'wrong_code', message: 'That code is not right. Try again.', triesLeft: out.triesLeft });
    return out;
  });
  app.post('/v1/auth/refresh', refresh);
  app.post('/v1/auth/logout', async (req) => {
    await pool.query('update refresh_tokens set revoked_at = now() where token_hash = $1 and revoked_at is null', [sha256(str((req.body as any)?.refreshToken, 200))]);
    return {};
  });
  /** Marketing opt-in toggle in Account settings. */
  app.post('/v1/auth/consent', { preHandler: requireApp() }, async (req) => {
    const on = (req.body as any)?.marketing === true;
    await pool.query(
      `update users set marketing_consent_at = case when $2::boolean then now() end, marketing_version = $3, marketing_source = $4 where id = $1`,
      [req.appUser!.userId, on, CONSENT_VERSION, `${req.appUser!.app}_app_settings`]);
    return { marketing: on };
  });
}
