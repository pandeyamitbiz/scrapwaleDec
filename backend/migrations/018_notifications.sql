-- Push and in-app notifications. The inbox (notifications) is the source of truth; push is only one way of delivering a row.
-- See plans/firebase-notifications.md.
create table device_tokens (
  id bigserial primary key,
  user_id text not null references users(id) on delete cascade,
  app text not null check (app in ('customer','vendor')),
  device_id text not null,
  fcm_token text not null unique,
  platform text not null default 'android' check (platform in ('android','ios')),
  app_version text, language text,
  push_enabled boolean not null default true,
  created_at timestamptz not null default now(), last_seen_at timestamptz not null default now(),
  revoked_at timestamptz,
  unique (app, device_id)
);
create index on device_tokens (user_id) where revoked_at is null;

create table notifications (
  id bigserial primary key,
  user_id text not null references users(id) on delete cascade,
  app text not null check (app in ('customer','vendor')),
  type text not null,
  title_en text not null, body_en text not null, title_hi text not null, body_hi text not null,
  data jsonb not null default '{}',
  urgent boolean not null default false,
  dedupe_key text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz,
  delivered_at timestamptz,
  read_at timestamptz,
  unique (user_id, dedupe_key)
);
create index on notifications (user_id, id desc);
create index on notifications (user_id) where read_at is null;

create table push_outbox (
  id bigserial primary key,
  notification_id bigint not null references notifications(id) on delete cascade,
  device_token_id bigint not null references device_tokens(id) on delete cascade,
  status text not null default 'queued' check (status in ('queued','sending','sent','failed','dropped')),
  attempts int not null default 0,
  next_attempt_at timestamptz not null default now(),
  error_code text, fcm_message_id text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index on push_outbox (status, next_attempt_at);
