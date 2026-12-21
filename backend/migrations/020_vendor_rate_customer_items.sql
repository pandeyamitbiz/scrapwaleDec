-- Offer window: 5 minutes before the order moves to the next vendor. Only a Super Admin changes it (settings.setOfferTimeout).
insert into settings (key, value) values ('offer_timeout_s', '300') on conflict (key) do nothing;
update settings set value = '300' where key = 'offer_timeout_s' and value = '45';

-- Vendor rating a customer on several parameters. `stars` stays the rounded average so the CRM and the customer app keep working.
alter table ratings add column if not exists params jsonb;

-- A vendor asks for a scrap item that is not in the catalog. Categories and items are owned by the admin; this is only a request.
create table vendor_item_requests (
  id text primary key, vendor_id text not null references vendors(id) on delete cascade,
  name text not null, category_id text references categories(id), unit text not null default 'kg' check (unit in ('kg','ton','pc','nos','pair','set','dozen','m','ft','l')),
  note text not null default '', status text not null default 'Pending' check (status in ('Pending','Approved','Mapped','Rejected')),
  subtype_id text references subtypes(id), admin_note text, decided_by text, decided_at timestamptz,
  created_at timestamptz not null default now()
);
create index on vendor_item_requests (status, created_at);
create index on vendor_item_requests (vendor_id);
