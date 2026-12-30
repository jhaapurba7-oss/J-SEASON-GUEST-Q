-- J Season Hotel: universal QR menu, CSV item metadata, hotel-PC pairing and guest order progress.
-- Run setup.sql first on a fresh Supabase project. This migration is safe to re-run for the menu seed.

alter table public.items add column if not exists item_code text;
alter table public.items add column if not exists uom text;
alter table public.items add column if not exists is_listed boolean not null default true;
create unique index if not exists items_item_code_unique on public.items(item_code) where item_code is not null;

alter table public.settings add column if not exists pairing_pin_hash bytea;
update public.settings set pairing_pin_hash=extensions.digest(convert_to('12345','UTF8'),'sha256')
where id=1 and pairing_pin_hash is null;

insert into public.rooms(number,qr_token,active)
values ('Universal QR','00000000-0000-4000-8000-000000000001'::uuid,true)
on conflict (number) do update set qr_token=excluded.qr_token,active=true;

-- Keep legacy sample rows out of the guest-facing menu without deleting them.
update public.items set available=false,is_listed=false where item_code is null;

insert into public.items(category,name,price_paisa,available,item_code,uom,is_listed) values
('TEA','MASALA MILK TEA',18000,true,'82','CUP',true),
('TEA','MILK TEA',15000,true,'81','CUP',true),
('MOCKTAIL','STRAWBERRY FIZZ',46000,true,'80','GLS',true),
('MOCKTAIL','PINEAPPLE FIZZ',46000,true,'79','GLS',true),
('MOCKTAIL','FRUIT PUNCH',50000,true,'78','GLS',true),
('MOCKTAIL','SUNRISE',46000,true,'77','GLS',true),
('MOCKTAIL','BLUE LAGOON',46000,true,'76','GLS',true),
('MOCKTAIL','VIRGIN COLADA',48000,true,'75','GLS',true),
('MOCKTAIL','VIRGIN MOJITO',46000,true,'74','GLS',true),
('COLD DRINKS','MANGO LASSI',30000,true,'73','GLS',true),
('COLD DRINKS','BANANA LASSI',30000,true,'72','GLS',true),
('COLD DRINKS','STRAWBERRY LASSI',30000,true,'71','GLS',true),
('COLD DRINKS','VANILLA LASSI',30000,true,'70','GLS',true),
('COLD DRINKS','PLAIN LASSI',25000,true,'69','GLS',true),
('COLD DRINKS','CHOCOLATE LASSI',30000,true,'68','GLS',true),
('COLD DRINKS','SWEET LASSI',28000,true,'67','GLS',true),
('COLD DRINKS','CHOCOLATE MILKSHAKE',30000,true,'66','GLS',true),
('COLD DRINKS','MANGO MILKSHAKE',30000,true,'65','GLS',true),
('COLD DRINKS','BANANA MILKSHAKE',30000,true,'64','GLS',true),
('COLD DRINKS','STRAWBERRY MILKSHAKE',30000,true,'63','GLS',true),
('COLD DRINKS','OREO MILKSHAKE',30000,true,'62','GLS',true),
('COLD DRINKS','HAZELNUT MILKSHAKE',26000,true,'61','GLS',true),
('COLD DRINKS','CARAMEL MILKSHAKE',26000,true,'60','GLS',true),
('COLD DRINKS','VANILLA MILKSHAKE',26000,true,'59','GLS',true),
('COLD DRINKS','MINT LEMONADE',20000,true,'58','GLS',true),
('COLD DRINKS','LEMONADE',16000,true,'57','GLS',true),
('COLD DRINKS','FRESH LIME SODA',15000,true,'56','GLS',true),
('COLD DRINKS','SODA',12000,true,'55','GLS',true),
('COLD DRINKS','SPRITE',12000,true,'54','GLS',true),
('COLD DRINKS','COKE',12000,true,'53','GLS',true),
('COLD DRINKS','FANTA',12000,true,'52','GLS',true),
('HOT BEVERAGES','HOT CHOCOLATE',28000,true,'51','CUP',true),
('HOT BEVERAGES','HOT LEMON WITH GINGER AND HONEY',22000,true,'50','CUP',true),
('HOT BEVERAGES','HOT LEMON WITH HONEY',18000,true,'49','CUP',true),
('TEA','STRAWBERRY MATCHA LATTE',38000,true,'48','CUP',true),
('TEA','HAZELNUT MATCHA LATTE',36000,true,'47','CUP',true),
('TEA','CARAMEL MATCHA LATTE',36000,true,'46','CUP',true),
('TEA','VANILLA MATCHA LATTE',36000,true,'45','CUP',true),
('TEA','ICED MATCHA',32000,true,'44','CUP',true),
('TEA','CLASSIC MATCHA',30000,true,'43','CUP',true),
('TEA','LEMON ICED TEA',28000,true,'42','CUP',true),
('TEA','LEMON TEA',10000,true,'41','CUP',true),
('TEA','PEACH ICED TEA',28000,true,'40','CUP',true),
('TEA','CHINESE TEA',20000,true,'39','CUP',true),
('TEA','GREEN TEA (POT)',25000,true,'38','CUP',true),
('TEA','GREEN TEA (CUP)',10000,true,'37','CUP',true),
('TEA','BLACK TEA (POT)',20000,true,'36','CUP',true),
('TEA','BLACK TEA ( CUP)',8000,true,'35','CUP',true),
('COFFEE','ICED HAZELNUT LATTE',32000,true,'34','CUP',true),
('COFFEE','ICED CARAMEL LATTE',32000,true,'33','CUP',true),
('COFFEE','ICED VANILLA LATTE',32000,true,'32','CUP',true),
('COFFEE','ICED MOCHA',32000,true,'31','CUP',true),
('COFFEE','ICED LATTE',32000,true,'30','CUP',true),
('COFFEE','ICED AMERICANO',28000,true,'29','CUP',true),
('COFFEE','MOCHA',30000,true,'28','CUP',true),
('COFFEE','DOPPIO',20000,true,'20','CUP',true),
('COFFEE','HAZELNUT LATTE',30000,true,'27','CUP',true),
('COFFEE','CARAMEL LATTE',30000,true,'26','CUP',true),
('COFFEE','VANILLA LATTE',30000,true,'25','CUP',true),
('COFFEE','CAFE LATTE',28000,true,'24','CUP',true),
('COFFEE','CAPPUCCINO',28000,true,'23','CUP',true),
('COFFEE','AMERICANO DOUBLE SHOT',28000,true,'22','CUP',true),
('COFFEE','AMERICANO',26000,true,'21','CUP',true),
('COFFEE','ESPRESSO',18000,true,'19','CUP',true),
('IRD SNACKS','YOGA BAR (MULTIGRAIN) IRD',20000,true,'10','POR',true),
('IRD SNACKS','PROTEIN BAR (DARK CHOCOLATE) IRD',20000,true,'9','POR',true),
('IRD SNACKS','BOUNTY IRD',28000,true,'11','POR',true),
('IRD SNACKS','PROTEIN BAR (APRICOT FIG) IRD',20000,true,'8','POR',true),
('IRD SNACKS','PROTEIN BAR (BLUEBERRY PIE) IRD',20000,true,'7','POR',true),
('IRD SNACKS','M&M''S (COCO''S BAR) IRD',28000,true,'6','POR',true),
('IRD SNACKS','M&M''S (CRISPY CHOCOLATE BAR) IRD',28000,true,'5','POR',true),
('IRD SNACKS','M&M''S (ALMOND BAR) IRD',28000,true,'4','POR',true),
('IRD SNACKS','ORIGINAL KITKAT IRD',28000,true,'3','POR',true),
('IRD SNACKS','WHITE CHOCOLATE KITKAT IRD',28000,true,'2','POR',true),
('IRD SNACKS','SNICKERS IRD',20000,true,'12','POR',true),
('IRD DRINKS','SPRITE IRD',8000,true,'13','POR',true),
('IRD DRINKS','COKE IRD',8000,true,'14','POR',true),
('IRD DRINKS','FANTA IRD',8000,true,'15','POR',true),
('IRD DRINKS','SODA IRD',8000,true,'16','POR',true),
('IRD DRINKS','COCONUT WATER IRD',20000,true,'18','POR',true),
('IRD DRINKS','RED BULL IRD',20000,true,'17','POR',true),
('IRD SNACKS','PRINGLES IRD',20000,true,'1','POR',true)
on conflict (item_code) where item_code is not null do update
set category=excluded.category,name=excluded.name,price_paisa=excluded.price_paisa,
available=true,uom=excluded.uom,is_listed=true;

create or replace function public.get_menu(p_token uuid) returns jsonb
language plpgsql security definer set search_path=public as
$fn$
declare r rooms; s settings;
begin
 select * into r from rooms where qr_token=p_token and active;
 if not found then return '{"bad":true}'; end if;
 select * into s from settings where id=1;
 return jsonb_build_object('room',r.number,'hotel',s.hotel_name,'phone',s.restaurant_phone,'online',online(),
  'vat',s.vat_percent,'service',s.service_percent,'inclusive',s.prices_include_tax,
  'items',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'category',category,'name',name,'price',price_paisa,
      'available',available,'item_code',item_code,'uom',uom) order by first_id,id),'[]')
   from (select *,min(id) over(partition by category) first_id from items where is_listed) t));
end
$fn$;

create or replace function public.place_order(p_token uuid,p_client_ref uuid,p_lines jsonb,p_note text,p_expected integer,p_location text)
returns jsonb language plpgsql security definer set search_path=public as
$fn$
declare r rooms; s settings; o orders; l jsonb; i items; q int; out_lines jsonb:='[]'; sub int:=0; svc int; total int; loc text;
begin
 select * into r from rooms where qr_token=p_token and active for update;
 if not found then return '{"ok":false,"code":"BAD_ROOM"}'; end if;
 loc:=left(trim(coalesce(p_location,'')),80);
 if loc='' then return '{"ok":false,"code":"LOCATION_REQUIRED"}'; end if;
 select * into o from orders where client_ref=p_client_ref and room_id=r.id;
 if found then return jsonb_build_object('ok',true,'order_id',o.id); end if;
 if not online() then return '{"ok":false,"code":"OFFLINE"}'; end if;
 if (select count(*) from orders where room_id=r.id and room_number=loc and status='new')>=3 then return '{"ok":false,"code":"TOO_MANY"}'; end if;
 if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) not between 1 and 50 then return '{"ok":false,"code":"EMPTY"}'; end if;
 if (select count(*)<>count(distinct e->>'id') from jsonb_array_elements(p_lines) e) then return '{"ok":false,"code":"BAD_QTY"}'; end if;
 for l in select * from jsonb_array_elements(p_lines) loop
  q:=(l->>'qty')::int;
  if q is null or q not between 1 and 20 then return '{"ok":false,"code":"BAD_QTY"}'; end if;
  select * into i from items where id=(l->>'id')::int and available and is_listed;
  if not found then return '{"ok":false,"code":"CHANGED"}'; end if;
  sub:=sub+i.price_paisa*q;
  out_lines:=out_lines||jsonb_build_object('name',i.name,'price',i.price_paisa,'qty',q,'item_code',i.item_code,'uom',i.uom);
 end loop;
 select * into s from settings where id=1;
 total:=sub;
 if not s.prices_include_tax then svc:=round(sub*s.service_percent/100); total:=sub+svc+round((sub+svc)*s.vat_percent/100); end if;
 if total is distinct from p_expected then return '{"ok":false,"code":"CHANGED"}'; end if;
 insert into orders(room_id,room_number,client_ref,note,lines,total)
 values(r.id,loc,p_client_ref,nullif(left(trim(p_note),300),''),out_lines,total) returning * into o;
 return jsonb_build_object('ok',true,'order_id',o.id);
end
$fn$;

alter table public.orders drop constraint if exists orders_status_check;
alter table public.orders add constraint orders_status_check
check(status in('new','received','preparing','ready','delivered','rejected','cancelled'));

create or replace function public.answer_order(p_order_id uuid,p_status text,p_reason text default null)
returns boolean language plpgsql security definer set search_path=public as
$fn$
declare current_status text;
begin
 perform need_staff();
 select status into current_status from orders where id=p_order_id for update;
 if not found then return false; end if;
 if p_status='rejected' and current_status='new' then
  update orders set status='rejected',reason=left(coalesce(p_reason,''),100) where id=p_order_id;
 elsif (current_status,p_status) in (('new','received'),('received','preparing'),('preparing','ready'),('ready','delivered')) then
  update orders set status=p_status,reason=null where id=p_order_id;
 else return false; end if;
 return true;
end
$fn$;

create or replace function public.import_menu(p_rows jsonb,p_replace boolean)
returns int language plpgsql security definer set search_path=public as
$fn$
declare l jsonb; old items; n int:=0; kept int[]:='{}';
begin
 perform need_staff();
 if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows)=0 then raise exception 'EMPTY'; end if;
 for l in select * from jsonb_array_elements(p_rows) loop
  select * into old from items where lower(category)=lower(trim(l->>'category')) and lower(name)=lower(trim(l->>'name'));
  perform save_item(old.id,l->>'category',l->>'name',(l->>'price')::int,coalesce(old.available,true));
  update items set item_code=nullif(l->>'item_code',''),uom=nullif(l->>'uom',''),is_listed=true
   where lower(category)=lower(trim(l->>'category')) and lower(name)=lower(trim(l->>'name'));
  select kept||id into kept from items where lower(category)=lower(trim(l->>'category')) and lower(name)=lower(trim(l->>'name'));
  n:=n+1;
 end loop;
 if p_replace then update items set is_listed=false,available=false where id<>all(kept); end if;
 return n;
end
$fn$;

create or replace function public.pair_receiver(p_code text)
returns text language plpgsql security definer set search_path=public,extensions as
$fn$
declare v_id bigint; v_key text;
begin
 if p_code is null or length(p_code)>20 then raise exception 'INVALID_PAIRING_CODE'; end if;
 update public.settings set pairing_pin_hash=null
  where id=1 and pairing_pin_hash=extensions.digest(convert_to(p_code,'UTF8'),'sha256')
  returning id into v_id;
 if v_id is null then raise exception 'INVALID_PAIRING_CODE_OR_ALREADY_PAIRED'; end if;
 v_key:=encode(extensions.gen_random_bytes(32),'hex');
 insert into public.restaurant_devices(device_name,token_hash)
 values('Hotel Restaurant PC',extensions.digest(convert_to(v_key,'UTF8'),'sha256'));
 return v_key;
end
$fn$;

create or replace function public.staff_board() returns jsonb language plpgsql security definer set search_path=public as
$fn$
begin
 perform need_staff(); update settings set last_seen=now() where id=1;
 return jsonb_build_object(
  'orders',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'number',number,'room',room_number,'status',status,'reason',reason,'seen',cancel_seen,'lines',lines,'note',note,'total',total,'at',created_at) order by created_at),'[]')
   from orders where status='new' or (status='cancelled' and not cancel_seen) or created_at>now()-interval '24 hours'),
  'rooms',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'number',number,'token',qr_token) order by length(number),number),'[]') from rooms where active),
  'items',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'category',category,'name',name,'price',price_paisa,'available',available,'item_code',item_code,'uom',uom) order by category,name),'[]') from items where is_listed));
end
$fn$;

revoke all on function public.pair_receiver(text) from public;
revoke all on function public.place_order(uuid,uuid,jsonb,text,integer,text) from public;
revoke execute on function public.place_order(uuid,uuid,jsonb,text,integer) from public,anon,authenticated;
grant execute on function public.get_menu(uuid),public.place_order(uuid,uuid,jsonb,text,integer,text),public.get_order(uuid,uuid),
 public.cancel_order(uuid,uuid),public.pair_receiver(text) to anon,authenticated;
