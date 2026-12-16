-- Location proof for pickups: where the vendor was when they marked "reached" and "paid", and where and when each scrap photo was taken.
alter table vendor_trips
  add column arrive_lat double precision, add column arrive_lng double precision, add column arrive_acc_m real,
  add column arrive_at timestamptz, add column arrive_dist_m int,
  add column paid_lat double precision, add column paid_lng double precision, add column paid_acc_m real,
  add column paid_at timestamptz, add column paid_dist_m int;

alter table vendor_uploads
  add column lat double precision, add column lng double precision, add column accuracy_m real,
  add column captured_at timestamptz, add column distance_m int;
