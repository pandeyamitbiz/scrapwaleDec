// WhatsApp Cloud API: the webhook Meta calls, and the template send helpers. Never log the token, app secret or OTP.
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { config } from './config.js';
import { HttpError } from './db.js';
import { recordStatus, recordStop } from './notify.js';
import type { WaTemplateName } from './notifications/waTemplates.js';

export const WEBHOOK_PATH = '/v1/webhooks/whatsapp';
export type Lang = 'en' | 'hi';

const same = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};
const mask = (phone: unknown) => `xxxx${String(phone ?? '').slice(-4)}`;

export function validSignature(raw: Buffer, header: unknown, secret: string) {
  if (!secret || typeof header !== 'string') return false;
  return same(header, 'sha256=' + createHmac('sha256', secret).update(raw).digest('hex'));
}

export async function whatsappWebhook(app: FastifyInstance) {
  // The signature covers the exact bytes Meta sent, so this scope keeps the body unparsed.
  app.removeAllContentTypeParsers();
  app.addContentTypeParser('*', { parseAs: 'buffer' }, (_req, body, done) => done(null, body));

  // logLevel 'warn' stops the request log from printing the URL, which carries the verify token.
  app.get(WEBHOOK_PATH, { logLevel: 'warn' }, async (req, reply) => {
    const q = req.query as Record<string, unknown>;
    const { verifyToken } = config.whatsapp;
    if (q['hub.mode'] !== 'subscribe' || !verifyToken || typeof q['hub.verify_token'] !== 'string' || !same(q['hub.verify_token'], verifyToken)) {
      throw new HttpError(403, 'Verification failed.', 'forbidden');
    }
    return reply.type('text/plain').send(String(q['hub.challenge'] ?? ''));
  });

  app.post(WEBHOOK_PATH, { logLevel: 'warn' }, async (req) => {
    const raw = req.body as Buffer;
    if (!Buffer.isBuffer(raw) || !validSignature(raw, req.headers['x-hub-signature-256'], config.whatsapp.appSecret)) {
      throw new HttpError(401, 'Bad signature.', 'unauthorized');
    }
    let body: any;
    try { body = JSON.parse(raw.toString('utf8')); } catch { throw new HttpError(400, 'Bad request.', 'bad_request'); }
    // A database error answers 500, and Meta then sends the event again.
    for (const entry of body?.entry ?? []) for (const change of entry?.changes ?? []) {
      for (const s of change?.value?.statuses ?? []) {
        app.log.info({ whatsapp: 'status', id: s.id, status: s.status, to: mask(s.recipient_id), errors: s.errors?.map((e: any) => e.code) });
        await recordStatus(String(s.id), String(s.status), s.errors?.[0]?.code ?? null);
      }
      for (const m of change?.value?.messages ?? []) {
        const stop = /^\s*stop\s*$/i.test(m.text?.body ?? '');
        app.log.info({ whatsapp: stop ? 'opt_out' : 'reply', id: m.id, type: m.type, from: mask(m.from) });
        if (stop) await recordStop(String(m.from ?? ''));
      }
    }
    return { ok: true };
  });
}

/** Indian mobile numbers: 10 digits, or with 91 / +91 in front. */
export function waPhone(phone: string) {
  const d = phone.replace(/\D/g, '');
  const local = d.length === 12 && d.startsWith('91') ? d.slice(2) : d;
  if (!/^[6-9]\d{9}$/.test(local)) throw new HttpError(400, 'Enter a valid mobile number.', 'bad_phone');
  return `91${local}`;
}

export class WhatsAppError extends Error {
  constructor(readonly status: number, readonly code: number | undefined, message: string) { super(message); }
}

async function sendTemplate(phone: string, name: string, lang: Lang, components: object[]) {
  const { token, phoneNumberId, apiVersion, languages } = config.whatsapp;
  if (!token) throw new WhatsAppError(0, undefined, 'WHATSAPP_TOKEN is not set.');
  const res = await fetch(`https://graph.facebook.com/${apiVersion}/${phoneNumberId}/messages`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', to: waPhone(phone), type: 'template', template: { name, language: { code: languages[lang] }, ...(components.length ? { components } : {}) } }),
    signal: AbortSignal.timeout(10_000),
  });
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new WhatsAppError(res.status, data?.error?.code, data?.error?.message ?? 'WhatsApp send failed.');
  return data.messages?.[0]?.id as string;
}

const text = (t: string) => ({ type: 'text', text: t });

/** Authentication template: Meta wants the code twice, in the body and in the copy-code button. */
export const sendOtp = (phone: string, code: string, lang: Lang = 'en') =>
  sendTemplate(phone, config.whatsapp.otpTemplate, lang, [
    { type: 'body', parameters: [text(code)] },
    { type: 'button', sub_type: 'url', index: '0', parameters: [text(code)] },
  ]);

export type UtilityTemplate = WaTemplateName | 'vendor_docs_received' | 'vendor_approved' | 'vendor_action_needed' | 'admin_order_needs_vendor';

/** Hands a PDF to Meta and returns its media id, so the file is never on a public link. */
async function uploadPdf(doc: WaDocument) {
  const { token, phoneNumberId, apiVersion } = config.whatsapp;
  if (!token) throw new WhatsAppError(0, undefined, 'WHATSAPP_TOKEN is not set.');
  const form = new FormData();
  form.set('messaging_product', 'whatsapp');
  form.set('type', 'application/pdf');
  form.set('file', new Blob([new Uint8Array(doc.data)], { type: 'application/pdf' }), doc.filename);
  const res = await fetch(`https://graph.facebook.com/${apiVersion}/${phoneNumberId}/media`, {
    method: 'POST', headers: { authorization: `Bearer ${token}` }, body: form, signal: AbortSignal.timeout(20_000),
  });
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok || !data.id) throw new WhatsAppError(res.status, data?.error?.code, data?.error?.message ?? 'WhatsApp upload failed.');
  return data.id as string;
}
export interface WaDocument { data: Buffer; filename: string }

/** params fill {{1}}, {{2}}, ... in the approved template body, in order. `doc` goes in a template whose header is a document. */
export async function sendUtility(phone: string, name: UtilityTemplate, params: string[], lang: Lang = 'en', doc?: WaDocument) {
  const components: object[] = [];
  if (doc) components.push({ type: 'header', parameters: [{ type: 'document', document: { id: await uploadPdf(doc), filename: doc.filename } }] });
  if (params.length) components.push({ type: 'body', parameters: params.map(text) });
  return sendTemplate(phone, name, lang, components);
}
