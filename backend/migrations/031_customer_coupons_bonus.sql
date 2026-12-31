-- Customer bonus coupons. A bonus is extra money the vendor pays the customer on top of the scrap value. Scrapwale pays nothing.
create table customer_coupons (
  id text primary key, code text not null unique,
  bonus_paise int not null check (bonus_paise > 0),
  min_value_paise int not null default 0 check (min_value_paise >= 0),  -- scrap value needed (of the listed categories, if any)
  category_ids text[],                                                 -- null = any scrap; else the bonus counts only for these categories
  max_uses int not null check (max_uses > 0),
  valid_from date not null default current_date, valid_to date,
  active boolean not null default true, note text not null default '',
  created_by text not null, created_at timestamptz not null default now()
);
-- One row per bonus actually earned (an order finished). A customer can use a coupon once.
create table customer_coupon_redemptions (
  id bigserial primary key, coupon_id text not null references customer_coupons(id), customer_id text not null references customers(id),
  order_id text not null references orders(id), bonus_paise int not null, at timestamptz not null default now(),
  unique (coupon_id, customer_id), unique (order_id)
);
-- The coupon the customer typed when booking, and the bonus it is worth on the weighed scrap (0 until weighed, or when the rules are not met).
alter table orders add column coupon_id text references customer_coupons(id);
alter table orders add column coupon_code text;
alter table orders add column bonus_paise int not null default 0;
alter table orders add column bonus_settled boolean not null default false;
-- Each vendor's share of the bonus on a split pickup.
alter table vendor_trips add column bonus_paise int not null default 0;

-- The customer's own log. Rows are added, never edited.
create table customer_transactions (
  id bigserial primary key, customer_id text not null references customers(id) on delete cascade, at timestamptz not null default now(),
  kind text not null check (kind in ('coupon_applied','coupon_not_earned','bonus_earned')),
  order_id text, coupon_code text, amount_paise int, vendor_id text, actor text not null, note text not null default ''
);
create index on customer_transactions (customer_id, at desc, id desc);

alter table vendor_transactions drop constraint if exists vendor_transactions_kind_check;
alter table vendor_transactions add constraint vendor_transactions_kind_check check (kind in
  ('trial_started','trial_extended','plan_extended','plan_paid','setup_fee_paid','setup_fee_waived','payment_failed','refund','coupon','plan_changed','plan_grace','plan_expired','customer_bonus'));
alter table vendor_transactions add column order_id text;
