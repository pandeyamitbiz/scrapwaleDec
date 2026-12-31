-- Pickup charge below a minimum order value. The rule is copied onto each order when it is placed, so later settings never change it.
-- All zero means no charge, which is what every existing order gets.
alter table orders
  add column min_order_paise int not null default 0,
  add column rule_pickup_paise int not null default 0,
  add column rule_other_paise int not null default 0,
  add column other_charge_label text not null default '',
  -- What was really kept by the vendors once the scrap was weighed. total_paise is what the customer received, after these.
  add column pickup_charge_paise int not null default 0,
  add column other_charge_paise int not null default 0;
alter table vendor_trips
  add column pickup_charge_paise int not null default 0,
  add column other_charge_paise int not null default 0;
-- Why, by whom and when a customer was blocked.
alter table customers add column blocked_reason text, add column blocked_by text, add column blocked_at timestamptz;
