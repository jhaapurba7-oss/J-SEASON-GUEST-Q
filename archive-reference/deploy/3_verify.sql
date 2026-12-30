-- STEP 3. Read only. Every row must say PASS.
with t as (select '00000000-0000-4000-8000-000000000001'::uuid t),
m as (select public.get_menu(t) j from t),
checks(ord,item,ok) as (
 select 1,'guest menu loads for the printed QR', (select j ? 'items' and jsonb_array_length(j->'items')>0 from m)
 union all select 2,'pause state reaches guests', (select j ? 'paused' from m)
 union all select 3,'staff board keeps display order', pg_get_functiondef('public.staff_board()'::regprocedure) like '%display_order%'
 union all select 4,'universal QR cannot be switched off', pg_get_functiondef('public.remove_room(integer)'::regprocedure) like '%000000000001%'
 union all select 5,'order limit installed', exists(select 1 from pg_trigger where tgname='orders_waiting_limit')
 union all select 6,'service requests installed', to_regclass('public.service_requests') is not null
 union all select 7,'guests can order', has_function_privilege('anon','public.place_order(uuid,uuid,jsonb,text,integer,text)','execute') and has_function_privilege('anon','public.get_menu(uuid)','execute')
 union all select 8,'guests cannot call staff-only functions', not has_function_privilege('anon','public.staff_board()','execute') and not has_function_privilege('anon','public.remove_room(integer)','execute') and not has_function_privilege('anon','public.import_menu(jsonb,boolean)','execute')
 union all select 9,'all tables have row level security', not exists(select 1 from pg_class c where c.relnamespace='public'::regnamespace and c.relkind='r' and not c.relrowsecurity)
 union all select 10,'default pairing code 12345 is off', not exists(select 1 from public.settings where pairing_pin_hash=extensions.digest(convert_to('12345','UTF8'),'sha256'))
)
select item, case when ok then 'PASS' else 'FAIL' end as result from checks order by ord;
