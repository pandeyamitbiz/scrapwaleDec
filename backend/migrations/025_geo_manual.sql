-- Admins fix the India Post data by hand: add, edit, switch off, or move a pincode to another district.
-- A row an admin touched is `manual`; reloading a district from India Post never overwrites it.
alter table geo_pincodes add column active boolean not null default true;
alter table geo_pincodes add column manual boolean not null default false;
alter table geo_pincodes add column updated_by text;
alter table geo_pincodes drop constraint if exists geo_pincodes_origin_check;
alter table geo_pincodes add constraint geo_pincodes_origin_check check (origin in ('indiapost', 'inferred', 'manual'));
-- When an admin moves a pincode to another district, the old district is kept here so a reload of it does not bring the pincode back.
alter table geo_pincodes add column moved_from text;
