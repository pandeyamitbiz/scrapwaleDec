-- Why someone asked to delete their account: reason is the chosen preset (text the admin reads), note the optional free text.
alter table deletions add column reason text not null default '';
alter table deletions add column note text not null default '';
