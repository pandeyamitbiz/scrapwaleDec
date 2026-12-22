-- Why a customer cancelled: cancel_reason holds the chosen reason (shown in the CRM), cancel_note the optional free text.
alter table orders add column cancel_note text;
