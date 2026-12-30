-- The Han Hotel: menu prices already include VAT, so do not add a service charge.
-- Safe to re-run; this only updates the hotel settings row.
update public.settings
set service_percent = 0
where id = 1
  and hotel_name = 'The Han Hotel';
