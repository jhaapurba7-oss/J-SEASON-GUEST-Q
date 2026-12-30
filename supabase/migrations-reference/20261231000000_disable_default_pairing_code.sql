-- Turn off the publicly known pairing code 12345.
-- Paired receivers, their keys, rooms and QR tokens are not touched.
begin;
update public.settings set pairing_pin_hash = null
 where id = 1 and pairing_pin_hash = extensions.digest(convert_to('12345','UTF8'),'sha256');
commit;

-- To pair a NEW restaurant PC, run this once with your own code (12 to 20 characters):
-- update public.settings set pairing_pin_hash =
--   extensions.digest(convert_to('YOUR-OWN-LONG-CODE','UTF8'),'sha256') where id = 1;
