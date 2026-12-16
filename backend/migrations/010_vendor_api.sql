-- Vendor app API. Files are kept on the server's disk; only their path is stored here.
alter table vendors add column vendor_type text check (vendor_type in ('Individual','Business'));
alter table vendors add column biz_name text;
alter table vendors add column address text;
alter table vendors add column pincode text;
alter table vendors add column upi_id text;
alter table vendors add column submitted_at timestamptz;
alter table vendor_kyc_docs add column path text;

-- What a vendor uploaded from the app. Verification files are copied onto vendor_kyc_docs when the vendor submits,
-- so a half-finished sign-up never appears in the admin review queue.
create table vendor_uploads (
  id text primary key, user_id text not null references users(id) on delete cascade, kind text not null,
  assignment_id bigint references order_assignments(id) on delete cascade,
  file_name text not null, mime text not null, size_kb int not null, path text not null, uploaded_at timestamptz not null default now()
);
create index on vendor_uploads (user_id, kind);
create index on vendor_uploads (assignment_id);

-- One vendor's progress on their share of an order. No row means accepted and not started.
create table vendor_trips (
  assignment_id bigint primary key references order_assignments(id) on delete cascade,
  stage text not null default 'accepted' check (stage in ('accepted','ontheway','arrived','verifying','disputed','done')),
  total_paise int, reply text, updated_at timestamptz not null default now()
);
