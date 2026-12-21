// Worker: sends queued pushes. Safe to run from several processes (rows are claimed with skip locked) and to run again after a crash.
import { pool } from '../db.js';
import { pushClient, type PushMessage } from './fcm.js';

const MAX_ATTEMPTS = 5;
/** Seconds to wait before attempt n+1 (n = attempts so far): 15 s, 1 min, 5 min, 30 min. */
export const backoff = (attempts: number) => [15, 60, 300, 1800][Math.min(attempts, 4) - 1] ?? 1800;

/** Vendor alerts that get their own sound have their own Android channel (a channel's sound is fixed once created). Ids match apps/vendor push_service.dart. */
const OWN_CHANNEL: Record<string, string> = { 'order.assigned': 'order_assigned', 'order.cancelled_vendor': 'order_cancelled' };
export const channelOf = (type: string) => OWN_CHANNEL[type] ?? (type.startsWith('offer.') ? 'new_orders' : type.startsWith('order.') ? 'order_updates' : 'account');

/** What goes to the phone. New-order offers are data-only so the app can draw its own loud offer screen; everything else shows by itself. */
export function toMessage(n: any, token: string, lang: 'en' | 'hi'): PushMessage {
  const title = lang === 'hi' ? n.title_hi : n.title_en, body = lang === 'hi' ? n.body_hi : n.body_en;
  const offer = n.type === 'offer.new';
  const ttl = n.expires_at ? Math.max(1, (new Date(n.expires_at).getTime() - Date.now()) / 1000) : 86_400;
  return {
    token, title: offer ? undefined : title, body: offer ? undefined : body,
    data: { ...(n.data ?? {}), notificationId: String(n.id), type: n.type, title, body, urgent: n.urgent ? '1' : '0', channel: channelOf(n.type), ...(n.expires_at ? { expiresAt: new Date(n.expires_at).toISOString() } : {}) },
    channelId: channelOf(n.type), urgent: !!n.urgent, ttlSeconds: ttl,
    collapseKey: offer && n.data?.assignmentId ? `offer-${n.data.assignmentId}` : undefined,
  };
}

/** One pass. Returns how many pushes were sent. Does nothing until a service account is uploaded. */
export async function sendQueued(limit = 50): Promise<number> {
  const client = pushClient();
  if (!client) return 0;
  const claimed = (await pool.query(
    `update push_outbox set status = 'sending', attempts = attempts + 1, updated_at = now() where id in (
       select id from push_outbox where (status = 'queued' and next_attempt_at <= now()) or (status = 'sending' and updated_at < now() - interval '2 minutes')
       order by id limit $1 for update skip locked) returning id`, [limit])).rows.map((r) => r.id);
  if (!claimed.length) return 0;
  const rows = (await pool.query(
    `select o.id as oid, o.attempts, t.id as tid, t.fcm_token, t.revoked_at, coalesce(u.language, 'en') as lang, n.*
       from push_outbox o join notifications n on n.id = o.notification_id join device_tokens t on t.id = o.device_token_id join users u on u.id = n.user_id
      where o.id = any($1)`, [claimed])).rows;
  let sent = 0;
  await Promise.all(rows.map(async (r) => {
    const done = (status: string, extra: Record<string, any> = {}) => pool.query(
      `update push_outbox set status = $2, error_code = $3, fcm_message_id = $4, next_attempt_at = coalesce($5, next_attempt_at), updated_at = now() where id = $1`,
      [r.oid, status, extra.code ?? null, extra.id ?? null, extra.next ?? null]);
    if (r.revoked_at || (r.expires_at && new Date(r.expires_at) < new Date())) return done('dropped', { code: r.revoked_at ? 'token_revoked' : 'expired' });
    const res = await client.send(toMessage(r, r.fcm_token, r.lang === 'hi' ? 'hi' : 'en'));
    if (res.ok) { sent++; await done('sent', { id: res.id }); return; }
    if (res.badToken) {
      await pool.query('update device_tokens set revoked_at = now() where id = $1', [r.tid]);
      return done('failed', { code: res.code });
    }
    if (res.retry && r.attempts < MAX_ATTEMPTS) return done('queued', { code: res.code, next: new Date(Date.now() + backoff(r.attempts) * 1000) });
    return done('failed', { code: res.code });
  }));
  return sent;
}

/** Nightly housekeeping: old sent rows, old inbox rows, tokens not seen for 60 days. */
export async function cleanup() {
  await pool.query(`delete from push_outbox where status in ('sent','failed','dropped') and updated_at < now() - interval '14 days'`);
  await pool.query(`update push_outbox set status = 'dropped', error_code = 'stale' where status = 'queued' and created_at < now() - interval '1 day'`);
  await pool.query(`delete from notifications where created_at < now() - interval '90 days' and read_at is not null`);
  await pool.query(`delete from notifications where created_at < now() - interval '180 days'`);
  await pool.query(`delete from device_tokens where coalesce(revoked_at, last_seen_at) < now() - interval '60 days'`);
}
