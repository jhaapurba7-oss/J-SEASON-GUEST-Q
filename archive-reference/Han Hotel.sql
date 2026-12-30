-- Run AFTER setup.sql. Hotel details and the 26 rooms from the PMS room screen.
-- Rooms match the PMS exactly. The sample menu is kept for testing.
update settings set hotel_name='The Han Hotel', restaurant_phone='01-4506200 or 01-4506201' where id=1;
delete from rooms where number in ('101','102','103','201','202');  -- not real rooms
insert into rooms(number)
  select (f*100 + n)::text from (values (81,9),(82,9),(83,9)) floors(f,last), generate_series(1,last) n
  where f*100 + n <> 8201  -- no such room on the PMS screen
  on conflict(number) do update set active=true;
