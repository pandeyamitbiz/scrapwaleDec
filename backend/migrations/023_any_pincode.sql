-- Customers can save an address in any pincode of an active city, even one we have no pincode row for.
-- The address keeps its own city and area; matching sends such orders to an admin.
alter table customer_addresses drop constraint if exists customer_addresses_pincode_fkey;
alter table customer_addresses add column if not exists city text;
alter table customer_addresses add column if not exists area text;
update customer_addresses a set city = p.city, area = p.area from pincodes p where p.pincode = a.pincode and a.city is null;
