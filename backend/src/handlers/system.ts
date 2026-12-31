import { parseServiceAccount, loadFcm, pushClient, pushProject } from '../notifications/fcm.js';
import { emit } from '../notifications/emit.js';
import { SECRET_NAMES, getSecret, setSecret, type SecretName } from '../secrets.js';
import { keyValue, keysFor, loadRazorpay, razorpayMode, razorpaySecretName, type KeyField, type Mode } from '../razorpay.js';
import { audit, bad, HttpError, notFound } from '../db.js';
import { setting } from '../matching.js';
import { h, paged, need, type Ctx, type Handler } from '../rpc.js';
import { loadOrders, iso } from '../views.js';
import { waPhone } from '../whatsapp.js';
import { setupFeeRupees } from '../vendor/setupFee.js';
import { supportPhone } from '../support.js';
import { hashPassword, newToken } from '../security.js';
import type { AuditEntry, Lead, NotificationTemplate, Permission, Role } from '../../../admin-crm/src/data/types.js';

const ALL_PERMS: Permission[] = ['orders.view', 'orders.dispatch', 'orders.disputes', 'ratings.moderate', 'vendors.view', 'vendors.kyc', 'vendors.edit', 'customers.view', 'customers.edit', 'catalog.edit', 'pricing.edit',
  'templates.edit', 'plans.edit', 'coupons.manage', 'payments.view', 'payments.refund', 'leads.view', 'deletions.manage', 'audit.view', 'health.view', 'settings.edit', 'roles.edit'];

const activeSupers = async (ctx: Ctx) => (await ctx.db.query(`select s.email from staff s join roles r on r.id = s.role_id where r.locked and s.active`)).rows.map((r) => r.email as string);
/** Super Admin = the locked role. Only a Super Admin may see or touch other Super Admins. */
const isSuperActor = async (ctx: Ctx) => !!(await ctx.db.query('select 1 from staff s join roles r on r.id = s.role_id where s.email = $1 and r.locked', [ctx.actor])).rowCount;
const tplFrom = (r: any): NotificationTemplate => ({ id: r.id, event: r.event, audience: r.audience, channel: r.channel, variables: r.variables, titleEn: r.title_en, bodyEn: r.body_en, titleHi: r.title_hi, bodyHi: r.body_hi, active: r.active, updatedAt: iso(r.updated_at)!, updatedBy: r.updated_by });
const auditFilters = (p: any) => {
  const where: string[] = [], params: unknown[] = []; const f = p.filters ?? {};
  if (f.actor) { params.push(f.actor); where.push(`actor = $${params.length}`); }
  if (f.action) { params.push(f.action); where.push(`action = $${params.length}`); }
  if (f.from) { params.push(f.from); where.push(`at >= ($${params.length} || 'T00:00:00+05:30')::timestamptz`); }
  if (f.to) { params.push(f.to); where.push(`at <= ($${params.length} || 'T23:59:59.999+05:30')::timestamptz`); }
  return { where, params };
};
const istStamp = (d: Date) => new Date(+d + 330 * 60000).toISOString().slice(0, 19).replace('T', ' ');

export const system: Record<string, Handler> = {
  'dashboard': h(['orders.view', 'vendors.view'], async (ctx) => {
    const q = async (sql: string) => Number((await ctx.db.query(sql)).rows[0].n);
    const day = `o.created_at > now() - interval '24 hours'`;
    const today = {
      orders: await q(`select count(*) n from orders o where ${day}`), completed: await q(`select count(*) n from orders o where ${day} and status = 'Completed'`),
      searching: await q(`select count(*) n from orders o where ${day} and status = 'Searching'`), noVendor: await q(`select count(*) n from orders o where ${day} and status = 'NoVendorFound'`),
    };
    const week = (await ctx.db.query(
      `select to_char(d, 'Dy') as day, coalesce(count(o.id),0)::int as orders, coalesce(count(o.id) filter (where o.status = 'Completed'),0)::int as completed
         from generate_series((now() at time zone 'Asia/Kolkata')::date - 6, (now() at time zone 'Asia/Kolkata')::date, interval '1 day') d
         left join orders o on (o.created_at at time zone 'Asia/Kolkata')::date = d::date group by d order by d`)).rows;
    const recent = (await ctx.db.query('select id from orders order by created_at desc, id desc limit 6')).rows.map((r) => r.id);
    return {
      today, kycPending: await q(`select count(*) n from vendors where kyc = 'Pending'`), disputes: await q(`select count(*) n from orders where status = 'Disputed'`),
      needsAdmin: await q(`select count(*) n from orders where needs_admin and status in ('Searching','NoVendorFound','Scheduled')`),
      ratingReports: await q(`select count(*) n from ratings where report_by is not null and status = 'Visible'`),
      onlineVendors: await q(`select count(*) n from vendors where online`), expiringSubs: await q(`select count(*) n from vendors where sub in ('Grace','Expired')`),
      weekOrders: week, recent: await loadOrders(ctx.db, recent, false).then((o) => recent.map((id) => o.find((x) => x.id === id)!)),
    };
  }),
  'health': h('health.view', async (ctx) => {
    const jobs = (await ctx.db.query(`select type, count(*) filter (where status='queued')::int queued, count(*) filter (where status='failed')::int failed, count(*) filter (where status='dead')::int dead from jobs group by type order by type`)).rows;
    const stuck = (await ctx.db.query(
      `select id, status, (extract(epoch from now() - created_at)/60)::int as minutes from orders where status in ('Searching','NoVendorFound') and created_at < now() - interval '15 minutes' order by created_at limit 8`)).rows;
    const expiredOffers = Number((await ctx.db.query(`select count(*) n from order_assignments where status='Offered' and expires_at < now() - interval '2 minutes'`)).rows[0].n);
    return {
      listenerAlive: true, queueDepth: jobs.reduce((a, j) => a + j.queued, 0) + expiredOffers, deadJobs: jobs.reduce((a, j) => a + j.dead, 0),
      failedPushes24h: 0, failedPayments24h: Number((await ctx.db.query(`select count(*) n from payments where status='Failed' and at > now() - interval '24 hours'`)).rows[0].n),
      stuckOrders: stuck, jobs,
    };
  }),
  'settings.get': h('settings.edit', async (ctx) => Object.fromEntries((await ctx.db.query('select * from settings')).rows.map((r) => [r.key, r.value]))),
  /** Saves only the keys you send, and only those whose value changed. Each change is audited as old to new. */
  'settings.save': h('settings.edit', async (ctx, s: Record<string, string>) => {
    s = { ...s };
    for (const k of ['trial_days', 'grace_days', 'price_hold_min', 'shortlist_size', 'max_split_vendors']) if (s[k] !== undefined) need(/^\d+$/.test(s[k]), `${k.replaceAll('_', ' ')} must be a whole number.`);
    for (const k of ['match_radius_km', 'customer_wait_s']) if (s[k] !== undefined) need(/^\d+$/.test(s[k]) && +s[k] > 0, `${k.replaceAll('_', ' ')} must be a whole number above 0.`);
    for (const k of ['min_order_value', 'pickup_charge', 'other_charge']) if (s[k] !== undefined) {
      s[k] = String(s[k]).trim() || '0';
      need(/^\d{1,6}$/.test(s[k]), `${k.replaceAll('_', ' ')} must be whole rupees. Use 0 to turn it off.`);
    }
    if (s.other_charge_label !== undefined) s.other_charge_label = String(s.other_charge_label).trim().slice(0, 40);
    if (s.shortlist_size !== undefined) need(+s.shortlist_size >= 1 && +s.shortlist_size <= 5, 'Shortlist size must be 1 to 5.');
    if (s.max_split_vendors !== undefined) need(+s.max_split_vendors >= 1 && +s.max_split_vendors <= 5, 'Max vendors per split order must be 1 to 5.');
    if (s.admin_whatsapp !== undefined) s.admin_whatsapp = s.admin_whatsapp.trim() ? waPhone(s.admin_whatsapp) : '';
    const old = Object.fromEntries((await ctx.db.query('select * from settings')).rows.map((r) => [r.key, r.value as string]));
    const changes: string[] = [];
    for (const [k, v] of Object.entries(s)) {
      // The offer window has its own Super Admin call, so a stale copy here can never overwrite it.
      if (k.startsWith('razorpay_') || k === 'vendor_setup_fee' || k === 'offer_timeout_s' || k === 'support_phone') continue;
      if ((old[k] ?? '') === String(v)) continue;
      await ctx.db.query('insert into settings (key, value) values ($1,$2) on conflict (key) do update set value = excluded.value', [k, String(v)]);
      const show = (x: string | undefined) => (k === 'admin_whatsapp' ? (x ? `...${x.slice(-4)}` : 'empty') : x === undefined || x === '' ? 'empty' : x);
      changes.push(`${k}: ${show(old[k])} to ${show(String(v))}`);
    }
    if (changes.length) await audit(ctx.db, ctx.actor, 'Settings changed', changes.join('; '));
  }),
  /** How long a vendor has to accept before the order goes to the next one. Anyone with settings can read it; only a Super Admin can change it. */
  'settings.getOfferTimeout': h('settings.edit', async (ctx) => ({ seconds: await setting(ctx.db, 'offer_timeout_s', 300), canEdit: await isSuperActor(ctx) })),
  'settings.setOfferTimeout': h('settings.edit', async (ctx, seconds: number) => {
    if (!(await isSuperActor(ctx))) throw new HttpError(403, 'Only a Super Admin can change the offer window.', 'forbidden');
    need(Number.isInteger(seconds) && seconds >= 30 && seconds <= 1800, 'The offer window must be 30 to 1800 seconds (half a minute to 30 minutes).');
    const before = await setting(ctx.db, 'offer_timeout_s', 300);
    await ctx.db.query(`insert into settings (key, value) values ('offer_timeout_s', $1) on conflict (key) do update set value = excluded.value`, [String(seconds)]);
    await audit(ctx.db, ctx.actor, 'Offer window changed', `${before}s to ${seconds}s`);
    return { seconds };
  }),
  /** The number the apps show for Call and WhatsApp support. Anyone with settings can read it; only a Super Admin can change it. Empty removes it. */
  'settings.getSupportPhone': h('settings.edit', async (ctx) => ({ phone: (await supportPhone(ctx.db)).slice(2), canEdit: await isSuperActor(ctx) })),
  'settings.setSupportPhone': h('settings.edit', async (ctx, phone: string) => {
    if (!(await isSuperActor(ctx))) throw new HttpError(403, 'Only a Super Admin can change the support number.', 'forbidden');
    const next = String(phone ?? '').trim() ? waPhone(String(phone)) : '';
    const before = await supportPhone(ctx.db);
    await ctx.db.query(`insert into settings (key, value) values ('support_phone', $1) on conflict (key) do update set value = excluded.value`, [next]);
    const show = (x: string) => (x ? `...${x.slice(-4)}` : 'empty');
    if (before !== next) await audit(ctx.db, ctx.actor, 'Support number changed', `${show(before)} to ${show(next)}`);
    return { phone: next.slice(2) };
  }),
  /** One-time vendor setup fee in rupees. 0 means no fee is charged. */
  'settings.getSetupFee': h('settings.edit', async (ctx) => ({ amount: await setupFeeRupees(ctx.db) })),
  'settings.setSetupFee': h('settings.edit', async (ctx, amount: number) => {
    need(Number.isInteger(amount) && amount >= 0 && amount <= 100000, 'The setup fee must be a whole number of rupees from 0 to 100000.');
    const before = await setupFeeRupees(ctx.db);
    await ctx.db.query(`insert into settings (key, value) values ('vendor_setup_fee', $1) on conflict (key) do update set value = excluded.value`, [String(amount)]);
    await audit(ctx.db, ctx.actor, 'Vendor setup fee changed', `₹${before} to ₹${amount}`);
    return { amount };
  }),
  /** Which keys are set, never their values. `hint` is the last 4 characters. */
  'secrets.status': h('settings.edit', async (ctx) => {
    const out: Record<string, { set: boolean; hint?: string; updatedAt?: string; by?: string }> = {};
    for (const n of SECRET_NAMES) {
      const row = (await ctx.db.query('select updated_at, updated_by from app_secrets where name = $1', [n])).rows[0];
      const v = row ? await getSecret(ctx.db, n) : null;
      out[n] = v ? { set: true, hint: n === 'fcm_service_account' ? (() => { try { return parseServiceAccount(v).project_id; } catch { return 'invalid'; } })() : v.slice(-4), updatedAt: new Date(row.updated_at).toISOString(), by: row.updated_by } : { set: false };
    }
    return out;
  }),
  /** An empty value removes the key. The value is encrypted before it is stored and is not written to the audit log. */
  'secrets.set': h('settings.edit', async (ctx, name: string, value: string) => {
    need((SECRET_NAMES as readonly string[]).includes(name), 'Unknown key.');
    const v = String(value ?? '').trim();
    if (name === 'fcm_service_account') {
      if (v) { try { parseServiceAccount(v); } catch (e) { throw bad((e as Error).message); } }
    } else if (name === 'data_gov_in_key') need(v === '' || /^[A-Za-z0-9]{20,128}$/.test(v), 'That does not look like a data.gov.in API key. Paste only the key.');
    else need(v === '' || /^[A-Za-z0-9_\-]{20,128}$/.test(v), 'That does not look like a Google API key. Paste only the key.');
    await setSecret(ctx.db, name as SecretName, v || null, ctx.actor);
    await audit(ctx.db, ctx.actor, v ? 'Secret set' : 'Secret removed', name);
  }),
  /** Orders waiting for a vendor to be picked by hand, newest first. Feeds the CRM bell; the live stream only says when to ask again. */
  'alerts.list': h('orders.view', async (ctx) => {
    const rows = (await ctx.db.query(
      `select id, area, pincode, city, status, created_at, slot from orders where needs_admin and status in ('Searching','NoVendorFound','Scheduled') order by created_at desc limit 20`)).rows;
    const count = (await ctx.db.query(`select count(*)::int n from orders where needs_admin and status in ('Searching','NoVendorFound','Scheduled')`)).rows[0].n as number;
    return { count, items: rows.map((r) => ({ orderId: r.id, area: r.area, pincode: r.pincode ?? '', city: r.city, status: r.status, slot: r.slot, at: new Date(r.created_at).toISOString() })) };
  }),
  /** Is push set up, and how is it doing. Never returns the key. */
  'notifications.status': h('settings.edit', async (ctx) => {
    await loadFcm(ctx.db);
    const n = async (sql: string) => (await ctx.db.query(sql)).rows[0].n as number;
    return {
      configured: !!pushClient(), project: pushProject(),
      devices: await n(`select count(*)::int n from device_tokens where revoked_at is null`),
      queued: await n(`select count(*)::int n from push_outbox where status in ('queued','sending')`),
      sent24h: await n(`select count(*)::int n from push_outbox where status = 'sent' and updated_at > now() - interval '1 day'`),
      failed24h: await n(`select count(*)::int n from push_outbox where status in ('failed','dropped') and updated_at > now() - interval '1 day'`),
    };
  }),
  /** Sends a test notification to the app signed in with this phone number (10 digits), on whichever app has registered a device. */
  'notifications.testPush': h('settings.edit', async (ctx, phone: string) => {
    const digits = String(phone ?? '').replace(/\D/g, '').slice(-10);
    need(/^[6-9]\d{9}$/.test(digits), 'Enter a 10 digit Indian mobile number.');
    const u = (await ctx.db.query(`select id from users where right(phone, 10) = $1`, [digits])).rows[0];
    need(u, 'No app user has signed in with this number.');
    const dev = (await ctx.db.query(`select distinct app from device_tokens where user_id = $1 and revoked_at is null and push_enabled`, [u.id])).rows;
    need(dev.length, 'This phone has not registered for notifications yet. Open the app and allow notifications.');
    for (const d of dev) await emit(ctx.db, { type: 'test', userId: u.id, app: d.app, dedupe: `test:${Date.now()}:${d.app}` });
    await audit(ctx.db, ctx.actor, 'Sent test notification', `+91 ${digits.slice(0, 2)}xxxxxx${digits.slice(-2)}`);
    return { sent: dev.length };
  }),
  /** Razorpay state for the Settings page. Only the last 4 characters of an id are ever returned; secrets are only reported as set or not. */
  'razorpay.status': h('settings.edit', async (ctx) => {
    const one = (mode: Mode) => {
      const id = keyValue(mode, 'key_id'), sec = keyValue(mode, 'key_secret'), hook = keyValue(mode, 'webhook');
      return { keyIdHint: id.value ? id.value.slice(-4) : undefined, keyIdSource: id.source, secretSet: !!sec.value, secretSource: sec.source, webhookSet: !!hook.value, webhookSource: hook.source, ready: !!keysFor(mode) };
    };
    const row = (await ctx.db.query(`select updated_at, updated_by from app_secrets where name like 'razorpay\\_%' order by updated_at desc limit 1`)).rows[0];
    return { mode: razorpayMode(), test: one('test'), live: one('live'), keysUpdatedAt: row ? new Date(row.updated_at).toISOString() : undefined, keysUpdatedBy: row?.updated_by };
  }),
  'razorpay.setMode': h('settings.edit', async (ctx, mode: Mode) => {
    need(mode === 'test' || mode === 'live', 'Pick Test or Live.');
    need(keysFor(mode), `The ${mode} keys are not set yet. Add the key id and secret first (a ${mode} key starts with rzp_${mode}_).`);
    const before = razorpayMode();
    await ctx.db.query(`insert into settings (key, value) values ('razorpay_mode', $1) on conflict (key) do update set value = excluded.value`, [mode]);
    await loadRazorpay(ctx.db);
    await audit(ctx.db, ctx.actor, 'Razorpay mode changed', `${before} to ${mode}`);
  }),
  /** Keys pasted here are stored encrypted and win over the server env file. A blank field keeps what is there. Values are never written to the audit log. */
  'razorpay.setKeys': h('settings.edit', async (ctx, mode: Mode, v: { keyId?: string; keySecret?: string; webhookSecret?: string }) => {
    need(mode === 'test' || mode === 'live', 'Pick Test or Live.');
    const set: [KeyField, string][] = [];
    const id = (v.keyId ?? '').trim(), sec = (v.keySecret ?? '').trim(), hook = (v.webhookSecret ?? '').trim();
    if (id) { need(new RegExp(`^rzp_${mode}_[A-Za-z0-9]{8,40}$`).test(id), `A ${mode} key id starts with rzp_${mode}_. Check you are in the ${mode} tab.`); set.push(['key_id', id]); }
    if (sec) { need(/^[A-Za-z0-9]{16,64}$/.test(sec), 'That does not look like a Razorpay key secret.'); set.push(['key_secret', sec]); }
    if (hook) { need(hook.length >= 8 && hook.length <= 100 && !/\s/.test(hook), 'The webhook secret needs 8 to 100 characters, no spaces.'); set.push(['webhook', hook]); }
    need(set.length, 'Nothing to save.');
    for (const [f, val] of set) await setSecret(ctx.db, razorpaySecretName(mode, f), val, ctx.actor);
    await loadRazorpay(ctx.db);
    await audit(ctx.db, ctx.actor, 'Razorpay keys changed', `${mode}: ${set.map(([f]) => f).join(', ')}`);
  }),
  'templates.list': h('templates.edit', async (ctx) => (await ctx.db.query('select * from notification_templates order by audience, event')).rows.map(tplFrom)),
  'templates.save': h('templates.edit', async (ctx, t: NotificationTemplate) => {
    const cur = (await ctx.db.query('select * from notification_templates where id = $1', [t.id])).rows[0]; if (!cur) throw notFound(t.id);
    for (const [lang, title, body] of [['English', t.titleEn, t.bodyEn], ['Hindi', t.titleHi, t.bodyHi]] as const) {
      need(title?.trim() && body?.trim(), `${lang} title and message are both needed.`);
      const bad = [...(title + ' ' + body).matchAll(/\{(\w+)\}/g)].map((x) => x[1]).filter((v) => !cur.variables.includes(v));
      need(!bad.length, `${lang} text uses {${bad[0]}}, which this message does not have. Allowed: ${cur.variables.map((v: string) => `{${v}}`).join(', ') || 'none'}.`);
      if (cur.variables.includes('code')) need(body.includes('{code}'), `${lang} message must include {code}.`);
    }
    await ctx.db.query('update notification_templates set title_en=$2, body_en=$3, title_hi=$4, body_hi=$5, active=$6, updated_at=now(), updated_by=$7 where id=$1',
      [t.id, t.titleEn.trim(), t.bodyEn.trim(), t.titleHi.trim(), t.bodyHi.trim(), t.active, ctx.actor]);
    await audit(ctx.db, ctx.actor, 'Template edited', `${cur.event} (${cur.channel})`);
    if (cur.active !== t.active) await audit(ctx.db, ctx.actor, `Template ${t.active ? 'activated' : 'deactivated'}`, `${cur.event} (${cur.channel})`);
  }),

  'roles.list': h('roles.edit', async (ctx): Promise<Role[]> => {
    const sup = await isSuperActor(ctx);
    const rs = (await ctx.db.query('select r.*, (select count(*) from staff s where s.role_id = r.id)::int as members from roles r order by r.locked desc, r.name')).rows.filter((r) => sup || !r.locked);
    const ps = (await ctx.db.query('select * from role_permissions')).rows;
    return rs.map((r) => ({ id: r.id, name: r.name, locked: r.locked, active: r.active, members: r.members, permissions: r.locked ? [...ALL_PERMS] : ps.filter((p) => p.role_id === r.id).map((p) => p.permission) }));
  }),
  'roles.save': h('roles.edit', async (ctx, r: Role) => {
    const cur = (await ctx.db.query('select * from roles where id = $1', [r.id])).rows[0];
    need(!cur?.locked, 'Super Admin always has every permission and cannot be changed.');
    const name = r.name?.trim(); need(name, 'Give the role a name.');
    need(!(await ctx.db.query('select 1 from roles where id <> $1 and lower(name) = lower($2)', [r.id, name])).rowCount, 'A role with this name exists.');
    need((r.permissions ?? []).every((p) => ALL_PERMS.includes(p)), 'Unknown permission.');
    if (cur) await ctx.db.query('update roles set name = $2 where id = $1', [r.id, name]); else await ctx.db.query('insert into roles (id, name) values ($1,$2)', [r.id, name]);
    await ctx.db.query('delete from role_permissions where role_id = $1', [r.id]);
    for (const p of r.permissions) await ctx.db.query('insert into role_permissions (role_id, permission) values ($1,$2)', [r.id, p]);
    await audit(ctx.db, ctx.actor, cur ? 'Role changed' : 'Role added', `${name}: ${r.permissions.length} permissions`);
  }),
  /** Roles are switched off, never deleted. A role with active staff cannot be switched off, and an inactive role cannot be given to anyone. */
  'roles.setActive': h('roles.edit', async (ctx, id: string, active: boolean) => {
    const r = (await ctx.db.query(`select r.*, (select count(*) from staff s where s.role_id = r.id and s.active)::int as n from roles r where id = $1`, [id])).rows[0]; if (!r) throw notFound(id);
    need(!r.locked, 'Super Admin cannot be switched off.');
    need(r.active !== !!active, `${r.name} is already ${active ? 'active' : 'inactive'}.`);
    if (!active) need(r.n === 0, `${r.n} active staff still have this role. Move or disable them first.`);
    await ctx.db.query('update roles set active = $2 where id = $1', [id, !!active]);
    await audit(ctx.db, ctx.actor, active ? 'Role activated' : 'Role deactivated', r.name);
  }),
  'staff.list': h('roles.edit', async (ctx) => (await ctx.db.query('select s.*, r.name as role from staff s join roles r on r.id = s.role_id where $1 or not r.locked order by s.added_at, s.email', [await isSuperActor(ctx)])).rows.map((s) => ({
    email: s.email, name: s.name, role: s.role, active: s.active, addedAt: iso(s.added_at)!, authenticatorResetAt: iso(s.authenticator_reset_at) }))),
  /** New staff get a one-time password, shown once. They set up their authenticator app at first sign-in. */
  'staff.save': h('roles.edit', async (ctx, s: { email: string; name: string; role: string }): Promise<{ tempPassword?: string }> => {
    const mail = (s.email ?? '').trim().toLowerCase(), nm = (s.name ?? '').trim();
    need(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail), 'Enter a valid work email.'); need(nm, "Enter the staff member's name.");
    const role = (await ctx.db.query('select * from roles where name = $1', [s.role])).rows[0]; need(role, 'Pick a role from the list.');
    const sup = await isSuperActor(ctx);
    const cur = (await ctx.db.query('select s.*, r.name as role, r.locked from staff s join roles r on r.id = s.role_id where email = $1', [mail])).rows[0];
    if (cur?.locked && !sup) throw notFound(mail);
    need(role.active || cur?.role === role.name, `${role.name} is inactive. Activate it first or pick another role.`);
    need(sup || !role.locked, 'Only a Super Admin can give the Super Admin role.');
    if (!cur) {
      const pw = newToken().slice(0, 12);
      await ctx.db.query('insert into staff (email, name, role_id, password_hash) values ($1,$2,$3,$4)', [mail, nm, role.id, await hashPassword(pw)]);
      await audit(ctx.db, ctx.actor, 'Staff added', `${mail} as ${role.name}`);
      return { tempPassword: pw };
    }
    if (cur.role !== role.name) {
      need(mail !== ctx.actor, 'You cannot change your own role. Ask another Super Admin.');
      const sup = await activeSupers(ctx);
      need(!(cur.locked && cur.active && sup.length <= 1), 'This is the last Super Admin. Make another person a Super Admin first.');
    }
    const diff = [cur.role !== role.name && `role ${cur.role} to ${role.name}`, cur.name !== nm && `name ${cur.name} to ${nm}`].filter(Boolean);
    await ctx.db.query('update staff set name = $2, role_id = $3 where email = $1', [mail, nm, role.id]);
    await audit(ctx.db, ctx.actor, 'Staff edited', `${mail}: ${diff.length ? diff.join(', ') : 'no change'}`);
    return {};
  }),
  'staff.setActive': h('roles.edit', async (ctx, email: string, active: boolean) => {
    const cur = (await ctx.db.query('select s.*, r.locked from staff s join roles r on r.id = s.role_id where email = $1', [email])).rows[0]; if (!cur || (cur.locked && !(await isSuperActor(ctx)))) throw notFound(email);
    if (!active) {
      need(cur.email !== ctx.actor, 'You cannot disable your own account.');
      need(!(cur.locked && cur.active && (await activeSupers(ctx)).length <= 1), 'This is the last Super Admin. Make another person a Super Admin first.');
    }
    await ctx.db.query('update staff set active = $2 where email = $1', [email, active]);
    if (!active) await ctx.db.query('delete from sessions where email = $1', [email]);
    await audit(ctx.db, ctx.actor, active ? 'Staff enabled' : 'Staff disabled', cur.email);
  }),
  /** For someone who forgot their password. Shown once. The authenticator stays as it is. */
  'staff.resetPassword': h('roles.edit', async (ctx, email: string): Promise<{ tempPassword: string }> => {
    const cur = (await ctx.db.query('select s.email, r.locked from staff s join roles r on r.id = s.role_id where email = $1', [email])).rows[0]; if (!cur || (cur.locked && !(await isSuperActor(ctx)))) throw notFound(email);
    need(cur.email !== ctx.actor, 'Use "Change my password" for your own account.');
    if (cur.locked) need((await ctx.db.query('select 1 from staff s join roles r on r.id = s.role_id where email = $1 and r.locked', [ctx.actor])).rowCount, 'Only a Super Admin can reset a Super Admin password.');
    const pw = newToken().slice(0, 12);
    await ctx.db.query('update staff set password_hash = $2, failed_logins = 0, locked_until = null where email = $1', [cur.email, await hashPassword(pw)]);
    await ctx.db.query('delete from sessions where email = $1', [cur.email]);
    await audit(ctx.db, ctx.actor, 'Password reset', cur.email);
    return { tempPassword: pw };
  }),
  'staff.resetAuthenticator': h('roles.edit', async (ctx, email: string) => {
    const cur = (await ctx.db.query('select s.email, r.locked from staff s join roles r on r.id = s.role_id where email = $1', [email])).rows[0];
    if (!cur || (cur.locked && !(await isSuperActor(ctx)))) throw notFound(email);
    await ctx.db.query('update staff set totp_secret = null, authenticator_reset_at = now() where email = $1', [email]);
    await ctx.db.query('delete from sessions where email = $1', [email]);
    await audit(ctx.db, ctx.actor, 'Authenticator reset', `${cur.email}. They set up a new one at next sign-in.`);
  }),

  'leads.list': h('leads.view', (ctx, p) => paged(ctx, { select: '*', from: 'leads', search: ['name', 'phone', 'message'], filters: { kind: 'kind', status: 'status', city: 'city' },
    sorts: { at: 'at' }, defaultSort: 'at desc, id', map: (rows): Lead[] => rows.map((r) => ({ id: r.id, kind: r.kind, name: r.name, phone: r.phone, city: r.city, message: r.message, at: iso(r.at)!, status: r.status })) }, p)),
  'leads.setStatus': h('leads.view', async (ctx, id: string, s: string) => {
    need(['New', 'Contacted', 'Closed'].includes(s), 'Unknown status.');
    need((await ctx.db.query('update leads set status = $2 where id = $1', [id, s])).rowCount, `Not found: ${id}`);
  }),
  'deletions.list': h('deletions.manage', (ctx, p) => paged(ctx, { select: '*', from: 'deletions', search: ['who', 'phone'], filters: { status: 'status', app: 'app' },
    sorts: { requestedAt: 'requested_at' }, defaultSort: 'requested_at desc, id', map: (rows) => rows.map((r) => ({ id: r.id, who: r.who, phone: r.phone, app: r.app, requestedAt: iso(r.requested_at)!, verified: r.verified, status: r.status, reason: r.reason, note: r.note })) }, p)),
  'deletions.advance': h('deletions.manage', async (ctx, id: string) => {
    const d = (await ctx.db.query('select * from deletions where id = $1 for update', [id])).rows[0]; if (!d) throw notFound(id);
    need(d.verified, 'The phone is not verified yet. Do not delete.');
    need(d.status !== 'Done', 'This request is already done.');
    const next = d.status === 'Requested' ? 'In progress' : 'Done';
    await ctx.db.query('update deletions set status = $2 where id = $1', [id, next]);
    await audit(ctx.db, ctx.actor, 'Deletion ' + next.toLowerCase(), id);
  }),
  'audit.list': h('audit.view', (ctx, p) => { const f = auditFilters(p); return paged(ctx, { select: '*', from: 'audit_log', where: f.where, params: f.params, search: ['actor', 'action', 'target'],
    sorts: { at: 'at', actor: 'actor', action: 'action' }, defaultSort: 'at desc, id desc', map: (rows): AuditEntry[] => rows.map((r) => ({ id: r.id, at: iso(r.at)!, actor: r.actor, action: r.action, target: r.target })) }, p); }),
  'audit.options': h('audit.view', async (ctx) => ({
    actors: (await ctx.db.query('select distinct actor from audit_log order by 1')).rows.map((r) => r.actor), actions: (await ctx.db.query('select distinct action from audit_log order by 1')).rows.map((r) => r.action) })),
  'audit.exportCsv': h('audit.view', async (ctx, p) => {
    const f = auditFilters(p); const params = [...f.params]; const where = [...f.where];
    if (p.q?.trim()) { params.push(`%${p.q.trim().replace(/[\\%_]/g, (m: string) => `\\${m}`)}%`); where.push(`(actor ilike $${params.length} or action ilike $${params.length} or target ilike $${params.length})`); }
    const rows = (await ctx.db.query(`select * from audit_log ${where.length ? 'where ' + where.join(' and ') : ''} order by at desc, id desc`, params)).rows;
    const cell = (v: string) => { const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v; return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe; }; // stops spreadsheets running a cell as a formula
    const csv = ['When (IST),Who,Action,Details', ...rows.map((a) => [istStamp(new Date(a.at)), a.actor, a.action, a.target].map(cell).join(','))].join('\r\n');
    await audit(ctx.db, ctx.actor, 'Audit log exported', `${rows.length} rows${p.filters?.from || p.filters?.to ? `, ${p.filters?.from || 'start'} to ${p.filters?.to || 'now'}` : ''}`);
    return { fileName: `audit-log-${new Date().toISOString().slice(0, 10)}.csv`, csv, rows: rows.length };
  }),
};
export { ALL_PERMS };
