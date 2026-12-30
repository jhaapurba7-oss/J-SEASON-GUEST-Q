-- STEP 1. Read only: changes nothing. Paste into Supabase > SQL Editor > Run.
-- Every "required" row must say OK. "info" rows are for you to read.
with checks(ord,level,item,ok) as (values
 (1,'required','table orders, items, rooms, settings', to_regclass('public.orders') is not null and to_regclass('public.items') is not null and to_regclass('public.rooms') is not null and to_regclass('public.settings') is not null),
 (2,'required','menu catalogue columns', (select count(*)=5 from information_schema.columns where table_schema='public' and table_name='items' and column_name in('display_order','archived_at','is_listed','description','is_featured'))),
 (3,'required','settings.accepting_orders', exists(select 1 from information_schema.columns where table_schema='public' and table_name='settings' and column_name='accepting_orders')),
 (4,'required','orders.status_updated_at', exists(select 1 from information_schema.columns where table_schema='public' and table_name='orders' and column_name='status_updated_at')),
 (5,'required','function save_menu_item_core', to_regprocedure('public.save_menu_item_core(integer,text,text,integer,boolean,text,text,text,text,text[],text[],integer,boolean,bigint)') is not null),
 (6,'required','function verify_receiver', to_regprocedure('public.verify_receiver(text)') is not null),
 (7,'required','function place_order (with location)', to_regprocedure('public.place_order(uuid,uuid,jsonb,text,integer,text)') is not null),
 (8,'required','printed universal QR is active', exists(select 1 from public.rooms where qr_token='00000000-0000-4000-8000-000000000001' and active)),
 (9,'info','order limit already installed', exists(select 1 from pg_trigger where tgname='orders_waiting_limit')),
 (10,'info','waiter/bill/feedback already installed', to_regclass('public.service_requests') is not null),
 (11,'info','a restaurant PC is paired', exists(select 1 from public.restaurant_devices where active))
)
select level, item, case when ok then 'OK' when level='required' then 'MISSING - STOP' else 'no' end as result from checks order by ord;
