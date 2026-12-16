-- Scrapwale admin backend. Plain PostgreSQL 16 (PostGIS is optional; distance is computed in the API).
-- Money is integer paise. Times are timestamptz. Revenue is vendor subscriptions only.
create extension if not exists pgcrypto;
create extension if not exists citext;

create table roles (
  id text primary key, name text not null unique, locked boolean not null default false
);
create table role_permissions (
  role_id text not null references roles(id) on delete cascade, permission text not null, primary key (role_id, permission)
);
create table staff (
  email citext primary key, name text not null, role_id text not null references roles(id),
  password_hash text not null, totp_secret text, active boolean not null default true,
  added_at timestamptz not null default now(), authenticator_reset_at timestamptz,
  failed_logins int not null default 0, locked_until timestamptz
);
create table sessions (
  token_hash text primary key, email citext not null references staff(email) on delete cascade,
  created_at timestamptz not null default now(), expires_at timestamptz not null
);

create table cities (id text primary key, name text not null unique, active boolean not null default true);
-- A zone is a price group. Prices are set per zone; every pincode belongs to one zone.
create table zones (
  id text primary key, city text not null references cities(name) on update cascade, name text not null,
  active boolean not null default true, unique (city, name)
);
create table pincodes (
  pincode text primary key check (pincode ~ '^[1-9][0-9]{5}$'), city text not null references cities(name) on update cascade,
  area text not null, lat double precision not null, lng double precision not null,
  zone_id text not null references zones(id), active boolean not null default true
);
create index on pincodes (zone_id);

create table categories (id text primary key, name text not null unique, active boolean not null default true, sort serial);
create table subtypes (
  id text primary key, category_id text not null references categories(id), name text not null,
  active boolean not null default true, sort serial, unique (category_id, name)
);
create table prices (
  subtype_id text not null references subtypes(id), zone_id text not null references zones(id),
  segment text not null check (segment in ('Household','Industry')), paise int not null check (paise > 0),
  primary key (subtype_id, zone_id, segment)
);
create table price_history (
  id bigserial primary key, key text not null, at timestamptz not null default now(), by text not null,
  from_paise int, to_paise int not null, how text not null, note text
);
create index on price_history (key);

create table customers (
  id text primary key, name text not null, phone text not null, segment text not null, city text not null,
  orders int not null default 0, kyc text not null default 'NA', joined_at timestamptz not null default now(),
  status text not null default 'Active'
);

create table fee_plans (
  id text primary key, name text not null unique, kind text not null, period text not null,
  price_paise int not null check (price_paise >= 0), requirement text not null, active boolean not null default true
);
create table vendors (
  id text primary key, shop text not null, owner text not null, phone text not null, city text not null, gstin text,
  kyc text not null default 'Pending', kyc_reason text,
  suspended_reason text, suspended_by text, suspended_at timestamptz,
  online boolean not null default false, sub text not null default 'Trial', plan_name text not null, plan_ends timestamptz,
  rating numeric(2,1) not null default 0, completed int not null default 0, cancel_rate int not null default 0,
  segments text[] not null default '{Household}', joined_at timestamptz not null default now(),
  lat double precision not null, lng double precision not null
);
create table vendor_categories (
  vendor_id text not null references vendors(id) on delete cascade, category_id text not null references categories(id),
  primary key (vendor_id, category_id)
);
create table vendor_service_pincodes (
  vendor_id text not null references vendors(id) on delete cascade, pincode text not null references pincodes(pincode),
  primary key (vendor_id, pincode)
);
-- What the vendor pays per kg by their own list. Shown to the vendor in "My price list" beside our zone price.
create table vendor_price_list (
  vendor_id text not null references vendors(id) on delete cascade, subtype_id text not null references subtypes(id),
  paise int not null check (paise > 0), updated_at timestamptz not null default now(), primary key (vendor_id, subtype_id)
);
create table vendor_kyc_docs (
  id text primary key, vendor_id text not null references vendors(id) on delete cascade, kind text not null,
  file_name text not null, mime text not null, size_kb int not null, uploaded_at timestamptz not null,
  review_ok boolean, review_note text, review_by text, review_at timestamptz
);

create sequence order_seq start 24200;
create table orders (
  id text primary key, customer_id text not null references customers(id), customer text not null, phone text not null,
  segment text not null, city text not null, area text not null, status text not null,
  vendor_id text references vendors(id), vendor text,
  created_at timestamptz not null default now(), slot text not null default 'ASAP',
  estimate_paise int not null default 0, total_paise int,
  lat double precision not null, lng double precision not null, pincode text, zone_id text, zone_name text, zone_why text not null default '',
  handled_by text not null default 'Auto', needs_admin boolean not null default false,
  price_quoted_at timestamptz not null default now(), hub_note text, dispute_reason text, resolution jsonb
);
create index on orders (status, created_at desc);
create index on orders (vendor_id);
create table order_assignments (
  id bigserial primary key, order_id text not null references orders(id) on delete cascade, vendor_id text not null references vendors(id),
  status text not null check (status in ('Offered','Accepted','Declined','Expired','Cancelled')),
  source text not null default 'Auto', rank int not null default 1, distance_km numeric(7,2),
  offered_at timestamptz not null default now(), expires_at timestamptz, decided_at timestamptz
);
create index on order_assignments (order_id);
create index on order_assignments (status, expires_at);
create table order_items (
  id bigserial primary key, order_id text not null references orders(id) on delete cascade, idx int not null,
  category text not null, subtype text not null, subtype_id text, est_kg numeric(8,2) not null, actual_kg numeric(8,2),
  rate_paise int not null default 0, assignment_id bigint references order_assignments(id) on delete set null,
  unique (order_id, idx)
);
create table order_events (
  id bigserial primary key, order_id text not null references orders(id) on delete cascade, type text not null,
  actor text not null, at timestamptz not null default now(), note text
);
create index on order_events (order_id, id);

create table ratings (
  id text primary key, order_id text not null references orders(id), direction text not null,
  from_name text not null, about_name text not null, vendor_id text not null references vendors(id),
  stars int not null check (stars between 1 and 5), comment text not null default '', at timestamptz not null,
  status text not null default 'Visible', report_by text, report_reason text,
  mod_by text, mod_at timestamptz, mod_note text
);

create table payments (
  id text primary key, vendor_id text references vendors(id), vendor text not null, plan text not null,
  amount_paise int not null, gst_paise int not null, status text not null, invoice text, at timestamptz not null, method text not null
);
create table coupons (
  id text primary key, code citext not null unique, kind text not null default 'vendor_subscription' check (kind = 'vendor_subscription'),
  free_days int not null check (free_days between 1 and 365), max_uses int not null check (max_uses >= 1),
  valid_from date not null default current_date, valid_to date, active boolean not null default true,
  note text not null default '', created_by text not null, created_at timestamptz not null default now()
);
create table coupon_redemptions (
  id bigserial primary key, coupon_id text not null references coupons(id), vendor_id text not null references vendors(id),
  at timestamptz not null default now(), by text not null, ends_before timestamptz, ends_after timestamptz,
  unique (coupon_id, vendor_id)
);

create table notification_templates (
  id text primary key, event text not null, audience text not null, channel text not null, variables text[] not null default '{}',
  title_en text not null, body_en text not null, title_hi text not null, body_hi text not null,
  active boolean not null default true, updated_at timestamptz not null default now(), updated_by text not null
);
create table leads (
  id text primary key, kind text not null, name text not null, phone text not null, city text not null,
  message text not null, at timestamptz not null default now(), status text not null default 'New'
);
create table deletions (
  id text primary key, who text not null, phone text not null, app text not null, requested_at timestamptz not null default now(),
  verified boolean not null default false, status text not null default 'Requested'
);
create table settings (key text primary key, value text not null);
-- Append-only: the API role gets INSERT and SELECT only (see README).
create table audit_log (
  id bigserial primary key, at timestamptz not null default now(), actor text not null, action text not null, target text not null
);
create index on audit_log (at desc);
create table jobs (
  id bigserial primary key, type text not null, payload jsonb not null default '{}', run_at timestamptz not null default now(),
  status text not null default 'queued', attempts int not null default 0, last_error text
);
