// Firebase Cloud Messaging over the HTTP v1 API, with no SDK: sign a service-account JWT, swap it for an access token, POST the message.
// The service account JSON is stored encrypted in app_secrets (name `fcm_service_account`) and uploaded from CRM Settings. Never log it.
import { createSign } from 'node:crypto';
import type { Db } from '../db.js';
import { getSecret } from '../secrets.js';

export interface PushMessage {
  token: string;
  /** Shown by the system when the app is closed. Left out for data-only messages (new-order offers), which the app draws itself. */
  title?: string; body?: string;
  data: Record<string, string>;
  channelId: string;
  urgent: boolean;
  /** Seconds the message may wait for an offline phone. */
  ttlSeconds: number;
  collapseKey?: string;
}
export type PushResult = { ok: true; id: string } | { ok: false; code: string; retry: boolean; badToken: boolean };
export interface PushClient { send(m: PushMessage): Promise<PushResult> }

export interface ServiceAccount { project_id: string; client_email: string; private_key: string }

/** Throws a message safe to show staff. Returns the parsed account. */
export function parseServiceAccount(raw: string): ServiceAccount {
  let j: any;
  try { j = JSON.parse(raw); } catch { throw new Error('That is not a valid JSON file. Upload the service account key you downloaded from Firebase.'); }
  if (j?.type !== 'service_account' || typeof j.project_id !== 'string' || typeof j.client_email !== 'string' || typeof j.private_key !== 'string' || !j.private_key.includes('PRIVATE KEY'))
    throw new Error('This is not a Firebase service account key (it needs project_id, client_email and private_key).');
  return { project_id: j.project_id, client_email: j.client_email, private_key: j.private_key };
}

const b64 = (v: object | Buffer) => Buffer.from(Buffer.isBuffer(v) ? v : JSON.stringify(v)).toString('base64url');
export function signJwt(sa: ServiceAccount, now = Math.floor(Date.now() / 1000)) {
  const head = b64({ alg: 'RS256', typ: 'JWT' });
  const claim = b64({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 });
  const sig = createSign('RSA-SHA256').update(`${head}.${claim}`).sign(sa.private_key);
  return `${head}.${claim}.${b64(sig)}`;
}

/** How to treat an FCM error: UNREGISTERED and INVALID_ARGUMENT on the token mean the token is dead; quota and server errors are worth retrying. */
export function classify(status: number, body: any): { code: string; retry: boolean; badToken: boolean } {
  const details = JSON.stringify(body?.error?.details ?? '');
  const code = (/UNREGISTERED|SENDER_ID_MISMATCH|INVALID_ARGUMENT|THIRD_PARTY_AUTH_ERROR/.exec(details)?.[0]) ?? body?.error?.status ?? String(status);
  const badToken = status === 404 || code === 'UNREGISTERED' || code === 'SENDER_ID_MISMATCH' || (status === 400 && /registration token|UNREGISTERED/i.test(JSON.stringify(body)));
  const retry = !badToken && (status === 429 || status >= 500 || code === 'UNAVAILABLE' || code === 'INTERNAL' || code === 'QUOTA_EXCEEDED');
  return { code, retry, badToken };
}

export function buildBody(m: PushMessage) {
  const message: any = {
    token: m.token,
    data: m.data,
    android: {
      priority: m.urgent ? 'HIGH' : 'NORMAL',
      ttl: `${Math.max(1, Math.floor(m.ttlSeconds))}s`,
      ...(m.collapseKey ? { collapse_key: m.collapseKey } : {}),
      ...(m.title ? { notification: { channel_id: m.channelId } } : {}),
    },
  };
  if (m.title) message.notification = { title: m.title, body: m.body ?? '' };
  return { message };
}

export function createFcmClient(sa: ServiceAccount, fetchFn: typeof fetch = fetch): PushClient {
  let cached: { token: string; until: number } | null = null;
  const accessToken = async () => {
    if (cached && cached.until > Date.now() + 60_000) return cached.token;
    const r = await fetchFn('https://oauth2.googleapis.com/token', {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: signJwt(sa) }),
    });
    const j: any = await r.json().catch(() => ({}));
    if (!r.ok || !j.access_token) throw new Error(`Google sign-in failed (${r.status}${j.error ? ' ' + j.error : ''})`);
    cached = { token: j.access_token, until: Date.now() + (Number(j.expires_in) || 3600) * 1000 };
    return cached.token;
  };
  return {
    async send(m) {
      try {
        const r = await fetchFn(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(sa.project_id)}/messages:send`, {
          method: 'POST', headers: { authorization: `Bearer ${await accessToken()}`, 'content-type': 'application/json' }, body: JSON.stringify(buildBody(m)),
        });
        const j: any = await r.json().catch(() => ({}));
        if (r.ok) return { ok: true, id: String(j.name ?? '') };
        if (r.status === 401) cached = null;
        return { ok: false, ...classify(r.status, j), retry: r.status === 401 ? true : classify(r.status, j).retry };
      } catch (e) {
        return { ok: false, code: e instanceof Error ? e.message.slice(0, 80) : 'network', retry: true, badToken: false };
      }
    },
  };
}

/** The live client, replaced by loadFcm. Tests put a fake here with setPushClient. */
let client: PushClient | null = null;
let projectId: string | null = null;
export const pushClient = () => client;
export const pushProject = () => projectId;
export function setPushClient(c: PushClient | null, project: string | null = null) { client = c; projectId = project; }

/** Reads the uploaded service account and builds the client. Called at boot and once a minute, like loadRazorpay. */
export async function loadFcm(db: Db) {
  const raw = await getSecret(db, 'fcm_service_account');
  if (!raw) { setPushClient(null); return; }
  try { const sa = parseServiceAccount(raw); setPushClient(createFcmClient(sa), sa.project_id); }
  catch { setPushClient(null); }
}
