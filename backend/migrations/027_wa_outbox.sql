-- WhatsApp account messages waiting to be sent. A row is written in the same transaction as the change it is about, so a rolled-back change sends nothing.
-- params are the template's {{1}}, {{2}}, ... The invoice PDF is made when the row is sent and is never stored.
create table wa_outbox (
  id bigserial primary key,
  phone text not null,
  template text not null,
  lang text not null default 'en' check (lang in ('en','hi')),
  params jsonb not null default '[]',
  invoice_order_id text,
  dedupe_key text not null unique,
  status text not null default 'queued' check (status in ('queued','sending','sent','skipped','failed','dropped')),
  attempts int not null default 0,
  next_attempt_at timestamptz not null default now(),
  error_code int,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index on wa_outbox (status, next_attempt_at);
