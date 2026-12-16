-- Customer app API. One customers row per sign-in and profile (Household, Industry), tied to the WhatsApp login by user_id.
alter table customers add column user_id text references users(id);
alter table customers add column kyc_reason text;
create index on customers (user_id);
-- A phone number has at most one profile per segment.
create unique index customers_user_segment on customers (user_id, segment) where user_id is not null;

create table customer_addresses (
  id text primary key, customer_id text not null references customers(id) on delete cascade,
  label text not null, line text not null, pincode text not null references pincodes(pincode),
  lat double precision not null, lng double precision not null, is_default boolean not null default false,
  created_at timestamptz not null default now(), deleted_at timestamptz
);
create index on customer_addresses (customer_id);

-- What an Industry customer sent for approval. Document files live in vendor_uploads (kinds cust_gst, cust_pan).
create table customer_kyc (
  customer_id text primary key references customers(id) on delete cascade,
  biz text not null, biz_type text not null, owner text not null, gstin text not null, pan text not null, address_id text,
  submitted_at timestamptz not null default now(), review_by text, review_at timestamptz
);

alter table orders add column slot_at timestamptz;
alter table orders add column address_id text;
alter table orders add column address_label text;
alter table orders add column address_line text;
alter table orders add column cancel_reason text;
alter table orders add column client_ref text;
create unique index orders_client_ref on orders (customer_id, client_ref) where client_ref is not null;
create index orders_scheduled on orders (slot_at) where status = 'Scheduled';
