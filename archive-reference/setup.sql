-- Run once, on a NEW Supabase project: SQL Editor > paste > Run
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

create table settings(id int primary key default 1 check(id=1), hotel_name text not null default 'Our Hotel',
  restaurant_phone text not null default 'the restaurant', vat_percent numeric not null default 13 check(vat_percent>=0),
  service_percent numeric not null default 10 check(service_percent>=0), prices_include_tax boolean not null default false,
  last_seen timestamptz);
create table items(id serial primary key, category text not null, name text not null,
  price_paisa int not null check(price_paisa>0), available boolean not null default true);
create table rooms(id serial primary key, number text unique not null, qr_token uuid unique not null default gen_random_uuid(),
  active boolean not null default true);
create table orders(id uuid primary key default gen_random_uuid(), number serial, room_number text not null,
  room_id int not null references rooms, client_ref uuid unique not null,
  status text not null default 'new' check(status in('new','received','rejected','cancelled')), note text,
  reason text, cancel_seen boolean not null default false,
  lines jsonb not null, total int not null, created_at timestamptz not null default now());
create index orders_board on orders(status, created_at);
create table restaurant_devices(id bigint generated always as identity primary key, device_name text not null default 'Restaurant receiving PC', token_hash bytea not null unique, active boolean not null default true, created_at timestamptz not null default now(), last_seen timestamptz);

alter table settings enable row level security; alter table items enable row level security;
alter table rooms enable row level security; alter table orders enable row level security;
alter table restaurant_devices enable row level security;  -- no policies: receiver device table is reachable only through security-definer functions

create function online() returns boolean language sql security definer set search_path=public as
$$ select coalesce(last_seen > now()-interval '90 seconds', false) from settings where id=1 $$;
create function need_staff() returns void language plpgsql security definer set search_path=public as
$$ begin if current_setting('app.receiver_verified',true) is distinct from 'true' then raise exception 'RECEIVER_DEVICE_REQUIRED'; end if; end $$;

create function get_menu(p_token uuid) returns jsonb language plpgsql security definer set search_path=public as
$$ declare r rooms; s settings; begin
  select * into r from rooms where qr_token=p_token and active; if not found then return '{"bad":true}'; end if;
  select * into s from settings where id=1;
  return jsonb_build_object('room',r.number,'hotel',s.hotel_name,'phone',s.restaurant_phone,'online',online(),
    'vat',s.vat_percent,'service',s.service_percent,'inclusive',s.prices_include_tax,
    'items',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'category',category,'name',name,'price',price_paisa,'available',available) order by first_id,id),'[]')
      from (select *, min(id) over(partition by category) first_id from items) t));
end $$;

create function place_order(p_token uuid, p_client_ref uuid, p_lines jsonb, p_note text, p_expected int) returns jsonb
language plpgsql security definer set search_path=public as
$$ declare r rooms; s settings; o orders; l jsonb; i items; q int; out_lines jsonb:='[]'; sub int:=0; svc int; total int; begin
  select * into r from rooms where qr_token=p_token and active for update; if not found then return '{"ok":false,"code":"BAD_ROOM"}'; end if;
  select * into o from orders where client_ref=p_client_ref and room_id=r.id;
  if found then return jsonb_build_object('ok',true,'order_id',o.id); end if;
  if not online() then return '{"ok":false,"code":"OFFLINE"}'; end if;
  if (select count(*) from orders where room_id=r.id and status='new')>=3 then return '{"ok":false,"code":"TOO_MANY"}'; end if;
  if jsonb_typeof(p_lines) is distinct from 'array' then return '{"ok":false,"code":"EMPTY"}'; end if;
  if jsonb_array_length(p_lines) not between 1 and 50 then return '{"ok":false,"code":"EMPTY"}'; end if;
  if (select count(*)<>count(distinct e->>'id') from jsonb_array_elements(p_lines) e) then return '{"ok":false,"code":"BAD_QTY"}'; end if;
  for l in select * from jsonb_array_elements(p_lines) loop
    q:=(l->>'qty')::int; if q is null or q not between 1 and 20 then return '{"ok":false,"code":"BAD_QTY"}'; end if;
    select * into i from items where id=(l->>'id')::int and available; if not found then return '{"ok":false,"code":"CHANGED"}'; end if;
    sub:=sub+i.price_paisa*q; out_lines:=out_lines||jsonb_build_object('name',i.name,'price',i.price_paisa,'qty',q);
  end loop;
  select * into s from settings where id=1;
  total:=sub;
  if not s.prices_include_tax then svc:=round(sub*s.service_percent/100); total:=sub+svc+round((sub+svc)*s.vat_percent/100); end if;
  if total is distinct from p_expected then return '{"ok":false,"code":"CHANGED"}'; end if;
  insert into orders(room_id,room_number,client_ref,note,lines,total)
    values(r.id,r.number,p_client_ref,nullif(left(trim(p_note),300),''),out_lines,total) returning * into o;
  return jsonb_build_object('ok',true,'order_id',o.id);
end $$;

create function get_order(p_order_id uuid, p_client_ref uuid) returns jsonb language sql security definer set search_path=public as
$$ select jsonb_build_object('status',status,'reason',reason,'number',number,'total',total,'lines',lines) from orders where id=p_order_id and client_ref=p_client_ref $$;

create function staff_board() returns jsonb language plpgsql security definer set search_path=public as
$$ begin perform need_staff(); update settings set last_seen=now() where id=1;
  return jsonb_build_object(
   'orders',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'number',number,'room',room_number,'status',status,'reason',reason,'seen',cancel_seen,'lines',lines,'note',note,'total',total,'at',created_at) order by created_at),'[]')
      from orders where status='new' or (status='cancelled' and not cancel_seen) or created_at>now()-interval '24 hours'),
   'rooms',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'number',number,'token',qr_token) order by length(number),number),'[]') from rooms where active),
   'items',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'category',category,'name',name,'price',price_paisa,'available',available) order by category,name),'[]') from items));
end $$;
create function answer_order(p_order_id uuid, p_status text, p_reason text default null) returns boolean language plpgsql security definer set search_path=public as
$$ begin perform need_staff(); update orders set status=p_status, reason=case when p_status='rejected' then left(p_reason,100) end
  where id=p_order_id and status='new' and p_status in('received','rejected'); return found; end $$;
-- the guest can cancel only their own order, and only before the restaurant answers it
create function cancel_order(p_order_id uuid, p_client_ref uuid) returns boolean language plpgsql security definer set search_path=public as
$$ begin update orders set status='cancelled' where id=p_order_id and client_ref=p_client_ref and status='new'; return found; end $$;
create function seen_cancel(p_order_id uuid) returns void language plpgsql security definer set search_path=public as
$$ begin perform need_staff(); update orders set cancel_seen=true where id=p_order_id and status='cancelled'; end $$;

create function save_item(p_id int, p_category text, p_name text, p_price int, p_available boolean) returns void
language plpgsql security definer set search_path=public as
$$ begin perform need_staff();
  if coalesce(trim(p_category),'')='' or coalesce(trim(p_name),'')='' then raise exception 'NAME_REQUIRED'; end if;
  if exists(select 1 from items where lower(category)=lower(trim(p_category)) and lower(name)=lower(trim(p_name)) and id is distinct from p_id) then raise exception 'DUPLICATE'; end if;
  if p_id is null then insert into items(category,name,price_paisa,available) values(trim(p_category),trim(p_name),p_price,p_available);
  else update items set category=trim(p_category),name=trim(p_name),price_paisa=p_price,available=p_available where id=p_id; end if; end $$;
create function remove_item(p_id int) returns void language plpgsql security definer set search_path=public as
$$ begin perform need_staff(); delete from items where id=p_id; end $$;  -- past orders keep their own copy
create function import_menu(p_rows jsonb, p_replace boolean) returns int language plpgsql security definer set search_path=public as
$$ declare l jsonb; old items; n int:=0; kept int[]:='{}'; begin perform need_staff();
  if jsonb_array_length(p_rows)=0 then raise exception 'EMPTY'; end if;
  for l in select * from jsonb_array_elements(p_rows) loop
    select * into old from items where lower(category)=lower(trim(l->>'category')) and lower(name)=lower(trim(l->>'name'));
    perform save_item(old.id,l->>'category',l->>'name',(l->>'price')::int,coalesce(old.available,true));
    select kept||id into kept from items where lower(category)=lower(trim(l->>'category')) and lower(name)=lower(trim(l->>'name'));
    n:=n+1;
  end loop;
  if p_replace then delete from items where id<>all(kept); end if;
  return n; end $$;
create function clear_menu() returns int language plpgsql security definer set search_path=public as
$$ declare n int; begin perform need_staff(); delete from items where id>0; get diagnostics n = row_count; return n; end $$;  -- past orders keep their own copy
create function add_rooms(p_numbers text[]) returns void language plpgsql security definer set search_path=public as
$$ begin perform need_staff();
  insert into rooms(number) select distinct trim(x) from unnest(p_numbers) x where trim(x)<>''
  on conflict(number) do update set active=true; end $$;
create function remove_room(p_room_id int) returns boolean language plpgsql security definer set search_path=public as
$$ begin perform need_staff(); update rooms set active=false where id=p_room_id; return found; end $$;

create function verify_receiver(p_device_key text) returns bigint language plpgsql security definer set search_path=public,extensions as
$$ declare v_id bigint; begin
  if p_device_key is null or length(p_device_key)<40 then raise exception 'RECEIVER_DEVICE_REQUIRED'; end if;
  select id into v_id from restaurant_devices where active and token_hash=extensions.digest(convert_to(p_device_key,'UTF8'),'sha256') limit 1;
  if v_id is null then raise exception 'INVALID_RECEIVER_DEVICE'; end if;
  update restaurant_devices set last_seen=now() where id=v_id; return v_id; end $$;
create function staff_board(p_device_key text) returns jsonb language plpgsql security definer set search_path=public as
$$ begin perform verify_receiver(p_device_key); perform set_config('app.receiver_verified','true',true); return staff_board(); end $$;
create function answer_order(p_order_id uuid,p_status text,p_reason text,p_device_key text) returns boolean language plpgsql security definer set search_path=public as
$$ begin perform verify_receiver(p_device_key); perform set_config('app.receiver_verified','true',true); return answer_order(p_order_id,p_status,p_reason); end $$;
create function seen_cancel(p_order_id uuid,p_device_key text) returns void language plpgsql security definer set search_path=public as
$$ begin perform verify_receiver(p_device_key); perform set_config('app.receiver_verified','true',true); perform seen_cancel(p_order_id); end $$;
create function save_item(p_id int,p_category text,p_name text,p_price int,p_available boolean,p_device_key text) returns void language plpgsql security definer set search_path=public as
$$ begin perform verify_receiver(p_device_key); perform set_config('app.receiver_verified','true',true); perform save_item(p_id,p_category,p_name,p_price,p_available); end $$;
create function remove_item(p_id int,p_device_key text) returns void language plpgsql security definer set search_path=public as
$$ begin perform verify_receiver(p_device_key); perform set_config('app.receiver_verified','true',true); perform remove_item(p_id); end $$;
create function import_menu(p_rows jsonb,p_replace boolean,p_device_key text) returns int language plpgsql security definer set search_path=public as
$$ begin perform verify_receiver(p_device_key); perform set_config('app.receiver_verified','true',true); return import_menu(p_rows,p_replace); end $$;
create function clear_menu(p_device_key text) returns int language plpgsql security definer set search_path=public as
$$ begin perform verify_receiver(p_device_key); perform set_config('app.receiver_verified','true',true); return clear_menu(); end $$;
create function add_rooms(p_numbers text[],p_device_key text) returns void language plpgsql security definer set search_path=public as
$$ begin perform verify_receiver(p_device_key); perform set_config('app.receiver_verified','true',true); perform add_rooms(p_numbers); end $$;
create function remove_room(p_room_id int,p_device_key text) returns boolean language plpgsql security definer set search_path=public as
$$ begin perform verify_receiver(p_device_key); perform set_config('app.receiver_verified','true',true); return remove_room(p_room_id); end $$;
revoke all on function verify_receiver(text) from public,anon,authenticated;

revoke execute on all functions in schema public from public, anon, authenticated;
grant usage on schema public to anon, authenticated;
grant execute on function get_menu(uuid), place_order(uuid,uuid,jsonb,text,int), get_order(uuid,uuid), cancel_order(uuid,uuid) to anon, authenticated;
revoke all on function staff_board(), answer_order(uuid,text,text), seen_cancel(uuid), save_item(int,text,text,int,boolean), remove_item(int), import_menu(jsonb,boolean), add_rooms(text[]), remove_room(int), clear_menu() from public,anon,authenticated;
grant execute on function staff_board(text), answer_order(uuid,text,text,text), seen_cancel(uuid,text), save_item(int,text,text,int,boolean,text), remove_item(int,text), import_menu(jsonb,boolean,text), clear_menu(text), add_rooms(text[],text), remove_room(int,text) to anon,authenticated;

-- SAMPLE DATA: replace with your menu and rooms (price in paisa, Rs 200 = 20000)
insert into settings default values;
insert into items(category,name,price_paisa) values
 ('Snacks','Veg momo',20000),('Snacks','Chicken momo',28000),('Meals','Veg thali',45000),('Drinks','Milk tea',8000),('Drinks','Mineral water',6000);
insert into rooms(number) values ('101'),('102'),('103'),('201'),('202');
