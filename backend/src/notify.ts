// What we sent on WhatsApp, what Meta says happened to it, and who asked us to stop.
import type { Db } from './db.js';
import { pool, tx } from './db.js';
import { sendOtp, sendUtility, waPhone, WhatsAppError, type Lang, type UtilityTemplate } from './whatsapp.js';

async function logged(db: Db, phone: string, template: string, ref: string | null, send: () => Promise<string>) {
  const id = (await db.query('insert into notification_log (phone, template, ref) values ($1,$2,$3) returning id', [phone, template, ref])).rows[0].id;
  try {
    const waId = await send();
    await db.query(`update notification_log set wa_message_id = $2, status = 'accepted', updated_at = now() where id = $1`, [id, waId ?? null]);
  } catch (e) {
    await db.query(`update notification_log set status = 'failed', error_code = $2, updated_at = now() where id = $1`, [id, e instanceof WhatsAppError ? e.code ?? null : null]);
    throw e;
  }
}

/** Login codes go out even to opted-out numbers: the person just asked for one. */
export const notifyOtp = (phone: string, code: string, lang: Lang, ref: string) =>
  logged(pool, waPhone(phone), 'otp', ref, () => sendOtp(phone, code, lang));

/** Account messages. Returns false, and sends nothing, if the number replied STOP. */
export async function notifyUtility(phone: string, name: UtilityTemplate, params: string[], lang: Lang = 'en') {
  const to = waPhone(phone);
  if ((await pool.query('select 1 from whatsapp_optouts where phone = $1', [to])).rowCount) return false;
  await logged(pool, to, name, null, () => sendUtility(to, name, params, lang));
  return true;
}

const rank = (col: string) => `case ${col} when 'sent' then 1 when 'failed' then 1 when 'delivered' then 2 when 'read' then 3 else 0 end`;

/** Meta can repeat statuses and deliver them out of order, so a row only ever moves forward. */
export async function recordStatus(waId: string, status: string, errorCode: number | null) {
  if (!['sent', 'delivered', 'read', 'failed'].includes(status)) return;
  // 'failed' may replace 'sent' (same rank), never 'delivered' or 'read'.
  await pool.query(
    `update notification_log set status = $2, error_code = $3, updated_at = now()
     where wa_message_id = $1 and status <> 'failed' and ${rank('$2::text')} ${status === 'failed' ? '>=' : '>'} ${rank('status')}`,
    [waId, status, errorCode]);
}

export async function recordStop(from: string) {
  if (!/^\d{8,15}$/.test(from)) return;
  await tx(async (db) => {
    await db.query('insert into whatsapp_optouts (phone) values ($1) on conflict (phone) do update set at = now()', [from]);
    await db.query('update users set whatsapp_consent_at = null, marketing_consent_at = null where phone = $1', [from]);
  });
}
