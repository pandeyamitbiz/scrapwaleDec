-- Vendor plan payments through Razorpay. A row per checkout; `payments` only ever holds money that was captured.
create table gateway_orders (
  id text primary key,               -- Razorpay order id
  token text not null unique,        -- unguessable key of the web checkout page
  vendor_id text not null references vendors(id),
  plan_id text not null references fee_plans(id),
  amount_paise int not null check (amount_paise > 0),
  mode text not null check (mode in ('test','live')),
  status text not null default 'Created' check (status in ('Created','Paid')),
  payment_id text unique,
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
create index on gateway_orders (vendor_id, created_at);
create sequence invoice_no_seq;
