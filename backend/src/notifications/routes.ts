// Device registration and the in-app inbox, mounted under /v1/customer and /v1/vendor (the same code, scoped to the signed-in user).
import type { FastifyInstance } from 'fastify';
import { bad, pool, tx } from '../db.js';
import { body, text } from '../vendor/common.js';

const ids = (v: unknown) => (Array.isArray(v) ? v : []).map(Number).filter((n) => Number.isSafeInteger(n) && n > 0).slice(0, 200);

export function notificationRoutes(app: FastifyInstance, kind: 'customer' | 'vendor') {
  const base = `/v1/${kind}`;
  const item = (r: any, lang: string) => {
    const hi = lang === 'hi';
    return { id: r.id, type: r.type, title: hi ? r.title_hi : r.title_en, body: hi ? r.body_hi : r.body_en, data: r.data, urgent: r.urgent,
      createdAt: new Date(r.created_at).toISOString(), expiresAt: r.expires_at ? new Date(r.expires_at).toISOString() : null, readAt: r.read_at ? new Date(r.read_at).toISOString() : null };
  };
  const unread = async (userId: string) => (await pool.query(
    `select count(*)::int as n from notifications where user_id = $1 and app = $2 and read_at is null and (expires_at is null or expires_at > now() or type <> 'offer.new')`, [userId, kind])).rows[0].n as number;

  /** The app calls this after sign-in, on every launch and when Firebase rotates the token. A token belongs to one person: signing in on a shared phone moves it. */
  app.post(`${base}/devices`, async (req) => {
    const b = body(req), token = text(b.fcmToken, 400), deviceId = text(b.deviceId, 100);
    if (token.length < 20 || !/^[\w:\-.]+$/.test(token)) throw bad('Invalid push token.');
    if (!deviceId) throw bad('Missing device id.');
    const platform = b.platform === 'ios' ? 'ios' : 'android';
    await tx(async (db) => {
      await db.query('delete from device_tokens where fcm_token = $1 and (app, device_id) is distinct from ($2, $3)', [token, kind, deviceId]);
      await db.query(
        `insert into device_tokens (user_id, app, device_id, fcm_token, platform, app_version, language, push_enabled)
         values ($1,$2,$3,$4,$5,$6,$7,$8)
         on conflict (app, device_id) do update set user_id = excluded.user_id, fcm_token = excluded.fcm_token, platform = excluded.platform,
           app_version = excluded.app_version, language = excluded.language, push_enabled = excluded.push_enabled, last_seen_at = now(), revoked_at = null`,
        [req.appUser!.userId, kind, deviceId, token, platform, text(b.appVersion, 30) || null, text(b.language, 5) || null, b.pushEnabled !== false]);
    });
    return {};
  });
  /** Call on sign-out so the next person on this phone does not get your alerts. */
  app.delete(`${base}/devices/:deviceId`, async (req) => {
    await pool.query('update device_tokens set revoked_at = now() where user_id = $1 and app = $2 and device_id = $3', [req.appUser!.userId, kind, (req.params as any).deviceId]);
    return {};
  });

  /** Newest first. `before` pages back through older ones; `after` is the catch-up call (everything newer than the last id the app has). */
  app.get(`${base}/notifications`, async (req) => {
    const q = req.query as Record<string, string>, u = req.appUser!;
    const lang = q.lang === 'hi' || q.lang === 'en' ? q.lang : (await pool.query('select language from users where id = $1', [u.userId])).rows[0]?.language ?? 'en';
    const limit = Math.min(Math.max(Number(q.limit) || 30, 1), 100);
    const after = Number(q.after) || 0, before = Number(q.before) || 0;
    const rows = (await pool.query(
      `select * from notifications where user_id = $1 and app = $2 and id > $3 and ($4 = 0 or id < $4) order by id desc limit $5`, [u.userId, kind, after, before, limit])).rows;
    return { items: rows.map((r) => item(r, lang)), unread: await unread(u.userId) };
  });
  app.get(`${base}/notifications/unread-count`, async (req) => ({ unread: await unread(req.appUser!.userId) }));
  app.post(`${base}/notifications/read`, async (req) => {
    const b = body(req), u = req.appUser!;
    if (b.all === true) await pool.query('update notifications set read_at = now(), delivered_at = coalesce(delivered_at, now()) where user_id = $1 and app = $2 and read_at is null', [u.userId, kind]);
    else await pool.query('update notifications set read_at = now(), delivered_at = coalesce(delivered_at, now()) where user_id = $1 and app = $2 and read_at is null and id = any($3)', [u.userId, kind, ids(b.ids)]);
    return { unread: await unread(u.userId) };
  });
  /** The phone says it received these (powers the WhatsApp fallback for missed vendor offers later). */
  app.post(`${base}/notifications/ack`, async (req) => {
    await pool.query('update notifications set delivered_at = now() where user_id = $1 and app = $2 and delivered_at is null and id = any($3)', [req.appUser!.userId, kind, ids(body(req).ids)]);
    return {};
  });
}
