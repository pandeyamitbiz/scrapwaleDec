-- The radius decides which vendors are offered a pickup (straight line, customer pin to shop pin). Amit, 2026-12-31: 5 km.
insert into settings (key, value) values ('match_radius_km', '5') on conflict (key) do update set value = excluded.value;

-- True when the shop was never pinned on the map and the middle of its pincode stands in, so its distances are only roughly right.
alter table vendors add column loc_approx boolean not null default false;
update vendors v set loc_approx = true from pincodes p where p.pincode = v.pincode and p.lat = v.lat and p.lng = v.lng;

-- One spelling of each city everywhere. Renaming a city used to leave the old name on vendors, customers, addresses and orders.
update vendors t set city = c.name from cities c where t.city <> c.name and lower(btrim(t.city)) = lower(btrim(c.name)) and not exists (select 1 from cities x where x.name = t.city);
update customers t set city = c.name from cities c where t.city <> c.name and lower(btrim(t.city)) = lower(btrim(c.name)) and not exists (select 1 from cities x where x.name = t.city);
update customer_addresses t set city = c.name from cities c where t.city <> c.name and lower(btrim(t.city)) = lower(btrim(c.name)) and not exists (select 1 from cities x where x.name = t.city);
update orders t set city = c.name from cities c where t.city <> c.name and lower(btrim(t.city)) = lower(btrim(c.name)) and not exists (select 1 from cities x where x.name = t.city);

-- The city of a vendor is the city of the shop's pincode; the city of an address is the city of its pincode.
update vendors v set city = p.city from pincodes p where p.pincode = v.pincode and v.city <> p.city;
update customer_addresses a set city = p.city from pincodes p where p.pincode = a.pincode and a.city is distinct from p.city;
-- No usable pincode and a city we do not have: the city most of the vendor's service pincodes are in.
update vendors v set city = m.city from (
  select distinct on (sp.vendor_id) sp.vendor_id, p.city from vendor_service_pincodes sp join pincodes p on p.pincode = sp.pincode
   group by sp.vendor_id, p.city order by sp.vendor_id, count(*) desc, p.city) m
 where m.vendor_id = v.id and not exists (select 1 from cities c where c.name = v.city);

-- A vendor works in one city. Service pincodes in other cities are taken off, and kept here in case one has to go back.
create table vendor_service_pincodes_removed (
  vendor_id text not null, pincode text not null, vendor_city text not null, pincode_city text not null, removed_at timestamptz not null default now()
);
insert into vendor_service_pincodes_removed (vendor_id, pincode, vendor_city, pincode_city)
  select sp.vendor_id, sp.pincode, v.city, p.city from vendor_service_pincodes sp join vendors v on v.id = sp.vendor_id join pincodes p on p.pincode = sp.pincode where p.city <> v.city;
delete from vendor_service_pincodes sp using vendors v, pincodes p where v.id = sp.vendor_id and p.pincode = sp.pincode and p.city <> v.city;

create index vendors_city on vendors (lower(city));

-- No two cities, and no two zones of a city, with the same name in another spelling. Skipped (with a notice) when such rows exist already.
do $$ begin
  if exists (select 1 from cities group by lower(btrim(name)) having count(*) > 1) then raise notice 'cities: duplicate names exist, unique index skipped';
  else create unique index cities_name_once on cities (lower(btrim(name))); end if;
  if exists (select 1 from zones group by city, lower(btrim(name)) having count(*) > 1) then raise notice 'zones: duplicate names exist, unique index skipped';
  else create unique index zones_name_once on zones (city, lower(btrim(name))); end if;
end $$;
