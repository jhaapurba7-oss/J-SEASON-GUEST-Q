-- STEP 2. The database update. ONE transaction: if anything fails, nothing changes.
-- Run 1_preflight.sql first. Safe to run again.
begin;
set local lock_timeout = '5s';   -- give up rather than make live ordering wait

do $$ begin
  if to_regprocedure('public.save_menu_item_core(integer,text,text,integer,boolean,text,text,text,text,text[],text[],integer,boolean,bigint)') is null
     or not exists(select 1 from information_schema.columns where table_schema='public' and table_name='settings' and column_name='accepting_orders')
  then raise exception 'PREFLIGHT FAILED: this database is older than expected. Nothing was changed.'; end if;
end $$;

-- Keep the current versions of the functions being replaced, for 4_rollback.sql.
create schema if not exists ops;
revoke all on schema ops from public, anon, authenticated;
create table if not exists ops.function_backup(signature text primary key, definition text not null, saved_at timestamptz not null default now());
insert into ops.function_backup(signature,definition)
select s, pg_get_functiondef(to_regprocedure(s)) from unnest(array[
  'public.get_menu(uuid)','public.staff_board()','public.remove_room(integer)','public.import_menu(jsonb,boolean)']) s
where to_regprocedure(s) is not null
on conflict (signature) do nothing;   -- a second run must not overwrite the original backup

-- ===== 20261231000000_disable_default_pairing_code.sql =====
-- Turn off the publicly known pairing code 12345.
-- Paired receivers, their keys, rooms and QR tokens are not touched.
update public.settings set pairing_pin_hash = null
 where id = 1 and pairing_pin_hash = extensions.digest(convert_to('12345','UTF8'),'sha256');

-- To pair a NEW restaurant PC, run this once with your own code (12 to 20 characters):
-- update public.settings set pairing_pin_hash =
--   extensions.digest(convert_to('YOUR-OWN-LONG-CODE','UTF8'),'sha256') where id = 1;

-- ===== 20261231000100_limit_waiting_orders.sql =====
-- Stop order spam: at most 30 unanswered orders per QR code, whatever location is typed.
create or replace function public.limit_waiting_orders() returns trigger
language plpgsql security definer set search_path=public as $$
begin
  if (select count(*) from public.orders where room_id=new.room_id and status='new') >= 30 then
    raise exception 'ORDER_QUEUE_FULL';
  end if;
  return new;
end $$;
revoke all on function public.limit_waiting_orders() from public, anon, authenticated;
drop trigger if exists orders_waiting_limit on public.orders;
create trigger orders_waiting_limit before insert on public.orders
for each row execute function public.limit_waiting_orders();
-- Undo: drop trigger orders_waiting_limit on public.orders;

-- ===== 20261231000200_service_requests.sql =====
-- Guest service requests: call waiter, bill, star feedback.
create table if not exists public.service_requests(
  id bigint generated always as identity primary key,
  room_id int not null references public.rooms,
  location text not null,
  kind text not null check(kind in('waiter','bill','feedback')),
  rating int check(rating between 1 and 5),
  done boolean not null default false,
  created_at timestamptz not null default now());
alter table public.service_requests enable row level security;

create or replace function public.request_service(p_token uuid,p_location text,p_kind text,p_rating int default null)
returns text language plpgsql security definer set search_path=public as $$
declare v_room int; loc text := left(trim(coalesce(p_location,'')),80);
begin
  select id into v_room from rooms where qr_token=p_token and active for update;
  if not found or loc='' or p_kind is null or p_kind not in('waiter','bill','feedback')
     or (p_kind='feedback' and p_rating is null) then return 'INVALID'; end if;
  if exists(select 1 from service_requests where room_id=v_room and location=loc and kind=p_kind and not done) then return 'ALREADY'; end if;
  if (select count(*) from service_requests where room_id=v_room and not done)>=30 then return 'BUSY'; end if;
  if p_kind<>'feedback' and not online() then return 'OFFLINE'; end if;
  insert into service_requests(room_id,location,kind,rating)
    values(v_room,loc,p_kind,case when p_kind='feedback' then p_rating end);
  return 'OK';
end $$;

create or replace function public.service_list(p_device_key text)
returns jsonb language plpgsql security definer set search_path=public as $$
begin
  perform verify_receiver(p_device_key);
  return (select coalesce(jsonb_agg(to_jsonb(s) order by s.created_at),'[]') from service_requests s where not done);
end $$;

create or replace function public.service_done(p_id bigint,p_device_key text)
returns void language plpgsql security definer set search_path=public as $$
begin
  perform verify_receiver(p_device_key);
  update service_requests set done=true where id=p_id;
end $$;

revoke all on function public.request_service(uuid,text,text,int), public.service_list(text), public.service_done(bigint,text) from public, authenticated;
grant execute on function public.request_service(uuid,text,text,int), public.service_list(text), public.service_done(bigint,text) to anon;

-- ===== 20261231000300_qa_fixes.sql =====
-- QA fixes. Safe to re-run. Changes functions only; no menu, order, room or token data is modified.

-- Guest menu: report a paused kitchen, send room suggestions, keep each category together.
create or replace function public.get_menu(p_token uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare r public.rooms; s public.settings;
begin
  select * into r from public.rooms where qr_token=p_token and active;
  if not found then return '{"bad":true}'; end if;
  select * into s from public.settings where id=1;
  return jsonb_build_object('room',r.number,'hotel',s.hotel_name,'phone',s.restaurant_phone,'online',public.online(),
    'paused',not s.accepting_orders,
    'places',(select coalesce(jsonb_agg(x.number order by length(x.number),x.number),'[]'::jsonb)
      from public.rooms x where x.active and x.qr_token<>'00000000-0000-4000-8000-000000000001'),
    'items',(select coalesce(jsonb_agg(jsonb_build_object(
      'id',i.id,'category',i.category,'name',i.name,'price',i.price_paisa,'available',i.available,
      'item_code',i.item_code,'uom',i.uom,'description',i.description,'image_url',i.image_url,
      'dietary_tags',i.dietary_tags,'allergens',i.allergens,'is_featured',i.is_featured
    ) order by i.category_order,i.category_first,i.category,i.display_order,i.name,i.id),'[]'::jsonb)
    from (select *, min(nullif(display_order,0)) over(partition by category) category_order,
                    min(id) over(partition by category) category_first
          from public.items where is_listed) i));
end $$;

-- Staff board: include display_order. Without it, saving any item in the editor reset its order to 0.
create or replace function public.staff_board()
returns jsonb language plpgsql security definer set search_path=public as $$
begin
  perform need_staff();
  update public.settings set last_seen=now() where id=1;
  return jsonb_build_object(
    'orders',(select coalesce(jsonb_agg(jsonb_build_object(
      'id',o.id,'number',o.number,'room',o.room_number,'status',o.status,'reason',o.reason,
      'seen',o.cancel_seen,'lines',o.lines,'note',o.note,'total',o.total,'at',o.created_at,
      'status_at',o.status_updated_at) order by o.created_at desc),'[]'::jsonb)
      from public.orders o
      where o.status in ('new','received','preparing','ready','out_for_delivery')
         or (o.status='cancelled' and not o.cancel_seen)
         or o.created_at>now()-interval '24 hours'),
    'rooms',(select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'number',r.number,'token',r.qr_token)
      order by length(r.number),r.number),'[]'::jsonb) from public.rooms r where r.active),
    'items',(select coalesce(jsonb_agg(jsonb_build_object(
      'id',i.id,'category',i.category,'name',i.name,'price',i.price_paisa,'available',i.available,
      'item_code',i.item_code,'uom',i.uom,'description',i.description,'image_url',i.image_url,
      'dietary_tags',i.dietary_tags,'allergens',i.allergens,'is_featured',i.is_featured,
      'display_order',i.display_order,'is_listed',i.is_listed,'archived_at',i.archived_at,
      'created_at',i.created_at,'updated_at',i.updated_at
    ) order by i.is_listed desc,i.category,i.display_order,i.name),'[]'::jsonb) from public.items i)
  );
end $$;

-- The universal QR must never be switched off from the room list: it would stop every printed code.
create or replace function public.remove_room(p_room_id int)
returns boolean language plpgsql security definer set search_path=public as $$
begin
  perform need_staff();
  update public.rooms set active=false
   where id=p_room_id and qr_token<>'00000000-0000-4000-8000-000000000001';
  return found;
end $$;

-- Menu import: items restored by an import come back orderable, not sold out.
create or replace function public.import_menu(p_rows jsonb,p_replace boolean)
returns integer language plpgsql security definer set search_path=public as $$
declare l jsonb; old_item public.items; v_id integer; n integer:=0; kept integer[]:='{}';
  v_tags text[]; v_allergens text[]; r record; v_available boolean; v_archived boolean;
begin
  perform need_staff();
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows)=0 or jsonb_array_length(p_rows)>500 then
    raise exception 'INVALID_IMPORT_SIZE';
  end if;
  for l in select value from jsonb_array_elements(p_rows) loop
    old_item:=null; v_id:=null;
    if nullif(trim(l->>'item_code'),'') is not null then
      select * into old_item from public.items where item_code=trim(l->>'item_code') order by id limit 1 for update;
      if found then v_id:=old_item.id; end if;
    end if;
    if v_id is null then
      select * into old_item from public.items where lower(category)=lower(trim(l->>'category'))
        and lower(name)=lower(trim(l->>'name')) order by id limit 1 for update;
      if found then v_id:=old_item.id; end if;
    end if;
    v_tags:=case when jsonb_typeof(l->'dietary_tags')='array'
      then array(select jsonb_array_elements_text(l->'dietary_tags'))
      when nullif(l->>'dietary_tags','') is not null then regexp_split_to_array(l->>'dietary_tags','[,;|]')
      else null end;
    v_allergens:=case when jsonb_typeof(l->'allergens')='array'
      then array(select jsonb_array_elements_text(l->'allergens'))
      when nullif(l->>'allergens','') is not null then regexp_split_to_array(l->>'allergens','[,;|]')
      else null end;
    -- An archived item is always stored as unavailable, so restoring it must not copy that back.
    v_available:=coalesce(nullif(l->>'available','')::boolean,
      case when v_id is null or not old_item.is_listed then true else old_item.available end);
    v_id:=public.save_menu_item_core(v_id,l->>'category',l->>'name',(l->>'price')::integer,v_available,
      nullif(trim(l->>'item_code'),''),nullif(trim(l->>'uom'),''),
      case when l ? 'description' then l->>'description' else null end,
      nullif(trim(l->>'image_url'),''),v_tags,v_allergens,
      case when l ? 'display_order' and nullif(l->>'display_order','') is not null then (l->>'display_order')::integer else null end,
      case when l ? 'is_featured' then nullif(l->>'is_featured','')::boolean else null end,null);
    kept:=array_append(kept,v_id);
    v_archived:=lower(coalesce(l->>'catalogue_status','')) in ('archived','deleted')
      or lower(coalesce(l->>'is_listed','true')) in ('false','no','0');
    if v_archived then
      update public.items set is_listed=false,available=false,archived_at=coalesce(archived_at,now()) where id=v_id and is_listed;
      if found then
        insert into public.menu_item_audit(item_id,item_code,item_name,action,after_data)
        select id,item_code,name,'archived',to_jsonb(i) from public.items i where id=v_id;
      end if;
    end if;
    n:=n+1;
  end loop;
  if p_replace then
    for r in select * from public.items where is_listed and not (id=any(kept)) for update loop
      update public.items set is_listed=false,available=false,archived_at=now() where id=r.id;
      insert into public.menu_item_audit(item_id,item_code,item_name,action,before_data,after_data)
      select r.id,r.item_code,r.name,'archived',to_jsonb(r),to_jsonb(i) from public.items i where i.id=r.id;
    end loop;
  end if;
  return n;
end $$;


notify pgrst, 'reload schema';
commit;
select 'Update applied. Now run 3_verify.sql' as result;
