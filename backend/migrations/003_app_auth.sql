-- WhatsApp OTP login for the customer and vendor apps. Phones are stored as WhatsApp sends them: 91XXXXXXXXXX.
create table users (
  id text primary key, phone text not null unique check (phone ~ '^91[6-9][0-9]{9}$'),
  status text not null default 'Active', language text not null default 'en' check (language in ('en','hi')),
  created_at timestamptz not null default now(),
  whatsapp_consent_at timestamptz, consent_version text, consent_source text,
  marketing_consent_at timestamptz, marketing_version text, marketing_source text
);
create table otp_challenges (
  id text primary key, phone text not null, purpose text not null default 'login', app text not null check (app in ('customer','vendor')),
  channel text not null default 'whatsapp', code_hash text not null, language text not null default 'en', marketing boolean not null default false,
  attempts int not null default 0, ip text, device_id text,
  created_at timestamptz not null default now(), expires_at timestamptz not null, consumed_at timestamptz
);
create index on otp_challenges (phone, created_at desc);
create index on otp_challenges (ip, created_at);
create index on otp_challenges (device_id, created_at);
create index on otp_challenges (created_at);
create table refresh_tokens (
  id text primary key, user_id text not null references users(id) on delete cascade, app text not null,
  token_hash text not null unique, device_id text, created_at timestamptz not null default now(),
  expires_at timestamptz not null, revoked_at timestamptz, replaced_by text
);
create index on refresh_tokens (user_id, app);
-- One row per WhatsApp message we send. The code or message text is never stored.
create table notification_log (
  id bigserial primary key, phone text not null, template text not null, ref text,
  wa_message_id text unique, status text not null default 'queued', error_code int,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index on notification_log (ref);
-- Numbers that replied STOP. Keyed by phone because a number can opt out without having an account.
create table whatsapp_optouts (phone text primary key, at timestamptz not null default now());
