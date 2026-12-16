-- Each scrap item is priced and counted in one unit (kg by default). Orders keep the unit they were booked in.
alter table subtypes add column unit text not null default 'kg'
  check (unit in ('kg','ton','pc','nos','pair','set','dozen','m','ft','l'));
alter table order_items add column unit text not null default 'kg';

-- Customer app: richer addresses, and the 10 minute wait for a vendor.
alter table customer_addresses add column house text;
alter table customer_addresses add column floor text;
alter table customer_addresses add column landmark text;
alter table orders add column wait_ends_at timestamptz;
alter table orders add column escalated_at timestamptz;
insert into settings (key, value) values ('match_radius_km', '10'), ('customer_wait_s', '600') on conflict (key) do nothing;
