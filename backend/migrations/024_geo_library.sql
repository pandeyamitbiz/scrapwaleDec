-- Pincode library: India Post states, regions, districts, pincodes and post offices.
-- Nothing here touches cities, zones, pincodes or prices. A city (our word for a district) can be linked to one library district.
-- Library rows are loaded one district at a time from the India Post data (src/geo/).

create table geo_states (
  id text primary key, name text not null unique
);
-- India Post region (for example "Gurgaon Region"), inside a postal circle.
create table geo_regions (
  id text primary key, name text not null unique, circle text
);
create table geo_districts (
  id text primary key, state_id text not null references geo_states(id), name text not null,
  -- The district name(s) in the India Post data. A carved-out district reads its pincodes from its parents.
  source_names text[] not null default '{}',
  carved_from text[] not null default '{}',
  pincode_count int not null default 0, office_count int not null default 0,
  source text, loaded_at timestamptz, loaded_by text,
  unique (state_id, name)
);
-- One row per pincode and district. A pincode on a district border can sit in two districts.
create table geo_pincodes (
  pincode text not null check (pincode ~ '^[1-9][0-9]{5}$'),
  district_id text not null references geo_districts(id) on delete cascade,
  area text not null,
  region_id text references geo_regions(id), division text,
  lat double precision, lng double precision,
  offices int not null default 0, delivery boolean not null default false,
  -- indiapost = as published; inferred = moved to a new district by our rules, check it.
  origin text not null default 'indiapost' check (origin in ('indiapost', 'inferred')),
  note text, updated_at timestamptz not null default now(),
  primary key (pincode, district_id)
);
create index on geo_pincodes (district_id);
create index on geo_pincodes (pincode);
create table geo_post_offices (
  pincode text not null, name text not null, district_id text not null references geo_districts(id) on delete cascade,
  kind text, delivery boolean not null default false, region_id text references geo_regions(id), division text,
  lat double precision, lng double precision,
  primary key (district_id, pincode, name)
);

-- City = district. Existing cities stay as they are (no district) until an admin links them.
alter table cities add column district_id text unique references geo_districts(id);
