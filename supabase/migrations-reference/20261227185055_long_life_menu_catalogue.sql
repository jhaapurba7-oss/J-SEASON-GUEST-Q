-- Long-life menu catalogue: archived items, immutable order snapshots, searchable metadata and secure image storage.
begin;

alter table public.items
  add column if not exists description text not null default '',
  add column if not exists image_url text,
  add column if not exists image_path text,
  add column if not exists dietary_tags text[] not null default '{}',
  add column if not exists allergens text[] not null default '{}',
  add column if not exists display_order integer not null default 0,
  add column if not exists is_featured boolean not null default false,
  add column if not exists archived_at timestamptz,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

create index if not exists items_menu_search_idx
  on public.items using gin (to_tsvector('simple',
    coalesce(name,'') || ' ' || coalesce(category,'') || ' ' ||
    coalesce(item_code,'') || ' ' || coalesce(description,'')));
create index if not exists items_catalogue_state_idx on public.items(is_listed,available,category,display_order);

create table if not exists public.menu_item_audit (
  id bigint generated always as identity primary key,
  item_id integer,
  item_code text,
  item_name text not null,
  action text not null check (action in ('created','updated','archived','restored','image_changed','imported')),
  before_data jsonb,
  after_data jsonb,
  changed_at timestamptz not null default now(),
  actor_device_id bigint references public.restaurant_devices(id) on delete set null
);
create index if not exists menu_item_audit_item_time_idx on public.menu_item_audit(item_id,changed_at desc);
alter table public.menu_item_audit enable row level security;
revoke all on public.menu_item_audit from public,anon,authenticated;

create or replace function public.stamp_menu_item_updated_at()
returns trigger language plpgsql set search_path=public as $$
begin
  new.updated_at:=now();
  return new;
end $$;
drop trigger if exists items_stamp_updated_at on public.items;
create trigger items_stamp_updated_at before update on public.items
for each row execute function public.stamp_menu_item_updated_at();

-- Public read only. Uploads are accepted only by the authenticated Edge Function,
-- which verifies the existing paired receiver key before using its server secret.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('menu-images','menu-images',true,5242880,array['image/jpeg','image/png','image/webp'])
on conflict(id) do update set public=true,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

create or replace function public.save_menu_item_core(
  p_id integer,p_category text,p_name text,p_price integer,p_available boolean,
  p_item_code text,p_uom text,p_description text,p_image_url text,
  p_dietary_tags text[],p_allergens text[],p_display_order integer,p_is_featured boolean,
  p_actor_device_id bigint default null
) returns integer
language plpgsql security definer set search_path=public as $$
declare old_item public.items; new_item public.items; v_id integer; v_action text;
begin
  if coalesce(trim(p_category),'')='' or coalesce(trim(p_name),'')='' then raise exception 'NAME_REQUIRED'; end if;
  if length(trim(p_category))>80 or length(trim(p_name))>120 then raise exception 'ITEM_TEXT_TOO_LONG'; end if;
  if p_price is null or p_price<=0 or p_price>99999999 then raise exception 'INVALID_PRICE'; end if;
  if p_available is null then raise exception 'AVAILABILITY_REQUIRED'; end if;
  if p_description is not null and length(p_description)>500 then raise exception 'DESCRIPTION_TOO_LONG'; end if;
  if p_image_url is not null and p_image_url<>'' and p_image_url !~ '^https://' then raise exception 'IMAGE_URL_MUST_USE_HTTPS'; end if;
  if exists(select 1 from public.items where lower(category)=lower(trim(p_category))
      and lower(name)=lower(trim(p_name)) and id is distinct from p_id) then
    raise exception 'DUPLICATE';
  end if;
  if nullif(trim(coalesce(p_item_code,'')),'') is not null and exists(
      select 1 from public.items where item_code=trim(p_item_code) and id is distinct from p_id) then
    raise exception 'DUPLICATE_ITEM_CODE';
  end if;

  if p_id is null then
    insert into public.items(category,name,price_paisa,available,item_code,uom,is_listed,
      description,image_url,dietary_tags,allergens,display_order,is_featured,archived_at)
    values(trim(p_category),trim(p_name),p_price,p_available,nullif(trim(coalesce(p_item_code,'')),''),
      nullif(trim(coalesce(p_uom,'')),''),true,coalesce(p_description,''),
      nullif(trim(coalesce(p_image_url,'')),''),coalesce(p_dietary_tags,'{}'),
      coalesce(p_allergens,'{}'),coalesce(p_display_order,0),coalesce(p_is_featured,false),null)
    returning * into new_item;
    v_action:='created';
  else
    select * into old_item from public.items where id=p_id for update;
    if not found then raise exception 'ITEM_NOT_FOUND'; end if;
    update public.items set
      category=trim(p_category),name=trim(p_name),price_paisa=p_price,available=p_available,
      item_code=case when p_item_code is null then old_item.item_code else nullif(trim(p_item_code),'') end,
      uom=case when p_uom is null then old_item.uom else nullif(trim(p_uom),'') end,
      description=case when p_description is null then old_item.description else trim(p_description) end,
      image_url=case when p_image_url is null then old_item.image_url else nullif(trim(p_image_url),'') end,
      dietary_tags=coalesce(p_dietary_tags,old_item.dietary_tags),
      allergens=coalesce(p_allergens,old_item.allergens),
      display_order=coalesce(p_display_order,old_item.display_order),
      is_featured=coalesce(p_is_featured,old_item.is_featured),
      is_listed=true,archived_at=null
    where id=p_id returning * into new_item;
    v_action:=case when old_item.archived_at is not null or not old_item.is_listed then 'restored' else 'updated' end;
  end if;
  v_id:=new_item.id;
  insert into public.menu_item_audit(item_id,item_code,item_name,action,before_data,after_data,actor_device_id)
  values(v_id,new_item.item_code,new_item.name,v_action,
    case when p_id is null then null else to_jsonb(old_item) end,
    to_jsonb(new_item),p_actor_device_id);
  return v_id;
end $$;
revoke all on function public.save_menu_item_core(integer,text,text,integer,boolean,text,text,text,text,text[],text[],integer,boolean,bigint) from public,anon,authenticated;

create or replace function public.save_menu_item(
  p_id integer,p_category text,p_name text,p_price integer,p_available boolean,
  p_item_code text,p_uom text,p_description text,p_image_url text,
  p_dietary_tags text[],p_allergens text[],p_display_order integer,p_is_featured boolean,p_device_key text
) returns integer
language plpgsql security definer set search_path=public as $$
declare v_device bigint;
begin
  v_device:=public.verify_receiver(p_device_key);
  perform set_config('app.receiver_verified','true',true);
  return public.save_menu_item_core(p_id,p_category,p_name,p_price,p_available,p_item_code,p_uom,
    p_description,p_image_url,p_dietary_tags,p_allergens,p_display_order,p_is_featured,v_device);
end $$;
revoke all on function public.save_menu_item(integer,text,text,integer,boolean,text,text,text,text,text[],text[],integer,boolean,text) from public;
grant execute on function public.save_menu_item(integer,text,text,integer,boolean,text,text,text,text,text[],text[],integer,boolean,text) to anon,authenticated;

create or replace function public.remove_item(p_id integer)
returns void language plpgsql security definer set search_path=public as $$
declare old_item public.items;
begin
  perform need_staff();
  select * into old_item from public.items where id=p_id for update;
  if not found or not old_item.is_listed then return; end if;
  update public.items set is_listed=false,available=false,archived_at=now() where id=p_id;
  insert into public.menu_item_audit(item_id,item_code,item_name,action,before_data,after_data)
  select p_id,old_item.item_code,old_item.name,'archived',to_jsonb(old_item),to_jsonb(i)
  from public.items i where i.id=p_id;
end $$;

create or replace function public.remove_item(p_id integer,p_device_key text)
returns void language plpgsql security definer set search_path=public as $$
begin
  perform public.verify_receiver(p_device_key);
  perform set_config('app.receiver_verified','true',true);
  perform public.remove_item(p_id);
end $$;
revoke all on function public.remove_item(integer) from public,anon,authenticated;
revoke all on function public.remove_item(integer,text) from public;
grant execute on function public.remove_item(integer,text) to anon,authenticated;

create or replace function public.clear_menu()
returns integer language plpgsql security definer set search_path=public as $$
declare r record; n integer:=0;
begin
  perform need_staff();
  for r in select * from public.items where is_listed for update loop
    update public.items set is_listed=false,available=false,archived_at=now() where id=r.id;
    insert into public.menu_item_audit(item_id,item_code,item_name,action,before_data,after_data)
    select r.id,r.item_code,r.name,'archived',to_jsonb(r),to_jsonb(i) from public.items i where i.id=r.id;
    n:=n+1;
  end loop;
  return n;
end $$;

create or replace function public.clear_menu(p_device_key text)
returns integer language plpgsql security definer set search_path=public as $$
begin
  perform public.verify_receiver(p_device_key);
  perform set_config('app.receiver_verified','true',true);
  return public.clear_menu();
end $$;
revoke all on function public.clear_menu() from public,anon,authenticated;
revoke all on function public.clear_menu(text) from public;
grant execute on function public.clear_menu(text) to anon,authenticated;

create or replace function public.import_menu(p_rows jsonb,p_replace boolean)
returns integer language plpgsql security definer set search_path=public as $$
declare l jsonb; old_item public.items; v_id integer; n integer:=0; kept integer[]:='{}';
  v_tags text[]; v_allergens text[]; r record; v_available boolean;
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
      when nullif(l->>'dietary_tags','') is not null then regexp_split_to_array(l->>'dietary_tags','[,;]')
      else null end;
    v_allergens:=case when jsonb_typeof(l->'allergens')='array'
      then array(select jsonb_array_elements_text(l->'allergens'))
      when nullif(l->>'allergens','') is not null then regexp_split_to_array(l->>'allergens','[,;]')
      else null end;
    v_available:=coalesce(nullif(l->>'available','')::boolean,case when v_id is null then true else old_item.available end);
    v_id:=public.save_menu_item_core(v_id,l->>'category',l->>'name',(l->>'price')::integer,v_available,
      case when l ? 'item_code' then l->>'item_code' else null end,
      case when l ? 'uom' then l->>'uom' else null end,
      case when l ? 'description' then l->>'description' else null end,
      case when l ? 'image_url' then l->>'image_url' else null end,
      v_tags,v_allergens,
      case when l ? 'display_order' and nullif(l->>'display_order','') is not null then (l->>'display_order')::integer else null end,
      case when l ? 'is_featured' then (l->>'is_featured')::boolean else null end,
      null);
    kept:=array_append(kept,v_id);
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

create or replace function public.import_menu(p_rows jsonb,p_replace boolean,p_device_key text)
returns integer language plpgsql security definer set search_path=public as $$
begin
  perform public.verify_receiver(p_device_key);
  perform set_config('app.receiver_verified','true',true);
  return public.import_menu(p_rows,p_replace);
end $$;
revoke all on function public.import_menu(jsonb,boolean) from public,anon,authenticated;
revoke all on function public.import_menu(jsonb,boolean,text) from public;
grant execute on function public.import_menu(jsonb,boolean,text) to anon,authenticated;

create or replace function public.menu_media_authorize(p_device_key text)
returns boolean language plpgsql security definer set search_path=public as $$
begin
  perform public.verify_receiver(p_device_key);
  return true;
end $$;
revoke all on function public.menu_media_authorize(text) from public;
grant execute on function public.menu_media_authorize(text) to service_role;

create or replace function public.set_menu_item_image(p_item_id integer,p_image_url text,p_image_path text,p_device_key text)
returns boolean language plpgsql security definer set search_path=public as $$
declare v_device bigint; old_item public.items; new_item public.items;
begin
  v_device:=public.verify_receiver(p_device_key);
  if p_image_url is null
     or p_image_url !~ '^https://[a-z0-9-]+[.]supabase[.]co/storage/v1/object/public/menu-images/'
     or split_part(p_image_url,'/storage/v1/object/public/menu-images/',2) <> p_image_path
     or p_image_path !~ ('^'||p_item_id::text||'/[0-9a-f-]+[.](webp|png|jpg)
    raise exception 'INVALID_MENU_IMAGE_PATH';
  end if;
  select * into old_item from public.items where id=p_item_id and is_listed for update;
  if not found then raise exception 'ITEM_NOT_FOUND'; end if;
  update public.items set image_url=p_image_url,image_path=p_image_path where id=p_item_id returning * into new_item;
  insert into public.menu_item_audit(item_id,item_code,item_name,action,before_data,after_data,actor_device_id)
  values(p_item_id,new_item.item_code,new_item.name,'image_changed',
    jsonb_build_object('image_url',old_item.image_url,'image_path',old_item.image_path),
    jsonb_build_object('image_url',new_item.image_url,'image_path',new_item.image_path),v_device);
  return true;
end $$;
revoke all on function public.set_menu_item_image(integer,text,text,text) from public;
grant execute on function public.set_menu_item_image(integer,text,text,text) to service_role;

create or replace function public.get_menu(p_token uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare r public.rooms; s public.settings;
begin
  select * into r from public.rooms where qr_token=p_token and active;
  if not found then return '{"bad":true}'; end if;
  select * into s from public.settings where id=1;
  return jsonb_build_object('room',r.number,'hotel',s.hotel_name,'phone',s.restaurant_phone,'online',public.online(),
    'items',(select coalesce(jsonb_agg(jsonb_build_object(
      'id',i.id,'category',i.category,'name',i.name,'price',i.price_paisa,'available',i.available,
      'item_code',i.item_code,'uom',i.uom,'description',i.description,'image_url',i.image_url,
      'dietary_tags',i.dietary_tags,'allergens',i.allergens,'is_featured',i.is_featured
    ) order by i.display_order,i.category,i.name),'[]'::jsonb)
    from public.items i where i.is_listed));
end $$;

create or replace function public.staff_board()
returns jsonb language plpgsql security definer set search_path=public as $$
begin
  perform need_staff();
  update public.settings set last_seen=now() where id=1;
  return jsonb_build_object(
    'orders',(select coalesce(jsonb_agg(jsonb_build_object(
      'id',o.id,'number',o.number,'room',o.room_number,'status',o.status,'reason',o.reason,
      'seen',o.cancel_seen,'lines',o.lines,'note',o.note,'total',o.total,'at',o.created_at,
      'status_at',o.status_updated_at
    ) order by o.created_at desc),'[]'::jsonb)
      from public.orders o where o.status='new' or (o.status='cancelled' and not o.cancel_seen)
         or o.created_at>now()-interval '24 hours'),
    'rooms',(select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'number',r.number,'token',r.qr_token)
      order by length(r.number),r.number),'[]'::jsonb) from public.rooms r where r.active),
    'items',(select coalesce(jsonb_agg(jsonb_build_object(
      'id',i.id,'category',i.category,'name',i.name,'price',i.price_paisa,'available',i.available,
      'item_code',i.item_code,'uom',i.uom,'description',i.description,'image_url',i.image_url,
      'dietary_tags',i.dietary_tags,'allergens',i.allergens,'is_featured',i.is_featured,
      'is_listed',i.is_listed,'archived_at',i.archived_at,'created_at',i.created_at,'updated_at',i.updated_at
    ) order by i.is_listed desc,i.category,i.name),'[]'::jsonb) from public.items i)
  );
end $$;

create or replace function public.place_order(p_token uuid,p_client_ref uuid,p_lines jsonb,p_note text,p_expected integer,p_location text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare r public.rooms; o public.orders; l jsonb; i public.items; q integer; out_lines jsonb:='[]'; sub integer:=0; loc text;
begin
  select * into r from public.rooms where qr_token=p_token and active for update;
  if not found then return '{"ok":false,"code":"BAD_ROOM"}'; end if;
  loc:=left(trim(coalesce(p_location,'')),80);
  if loc='' then return '{"ok":false,"code":"LOCATION_REQUIRED"}'; end if;
  select * into o from public.orders where client_ref=p_client_ref and room_id=r.id;
  if found then return jsonb_build_object('ok',true,'order_id',o.id); end if;
  if not public.online() then return '{"ok":false,"code":"OFFLINE"}'; end if;
  if (select count(*) from public.orders where room_id=r.id and room_number=loc and status='new')>=3 then return '{"ok":false,"code":"TOO_MANY"}'; end if;
  if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) not between 1 and 50 then return '{"ok":false,"code":"EMPTY"}'; end if;
  if (select count(*)<>count(distinct e->>'id') from jsonb_array_elements(p_lines) e) then return '{"ok":false,"code":"BAD_QTY"}'; end if;
  for l in select value from jsonb_array_elements(p_lines) loop
    q:=(l->>'qty')::integer;
    if q is null or q not between 1 and 20 then return '{"ok":false,"code":"BAD_QTY"}'; end if;
    select * into i from public.items where id=(l->>'id')::integer and available and is_listed;
    if not found then return '{"ok":false,"code":"CHANGED"}'; end if;
    sub:=sub+i.price_paisa*q;
    out_lines:=out_lines||jsonb_build_object(
      'item_id',i.id,'name',i.name,'price',i.price_paisa,'qty',q,'item_code',i.item_code,'uom',i.uom,
      'description',i.description,'image_url',i.image_url
    );
  end loop;
  if sub is distinct from p_expected then return '{"ok":false,"code":"CHANGED"}'; end if;
  insert into public.orders(room_id,room_number,client_ref,note,lines,total)
  values(r.id,loc,p_client_ref,nullif(left(trim(p_note),300),''),out_lines,sub) returning * into o;
  return jsonb_build_object('ok',true,'order_id',o.id);
end $$;

create or replace function public.ticket_report(p_from timestamptz,p_to timestamptz,p_device_key text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare result jsonb;
begin
  perform public.verify_receiver(p_device_key);
  perform set_config('app.receiver_verified','true',true);
  if p_from is null or p_to is null or p_to<=p_from or p_to-p_from>interval '93 days' then raise exception 'INVALID_REPORT_RANGE'; end if;
  select jsonb_build_object(
    'summary',jsonb_build_object(
      'tickets',count(*),'completed',count(*) filter(where status='delivered'),
      'open',count(*) filter(where status in ('new','received','preparing','ready','out_for_delivery')),
      'cancelled',count(*) filter(where status in ('cancelled','rejected')),
      'order_value',coalesce(sum(total) filter(where status not in ('cancelled','rejected')),0),
      'average_ticket',coalesce(round(avg(total) filter(where status not in ('cancelled','rejected'))),0)
    ),
    'tickets',coalesce((select jsonb_agg(jsonb_build_object(
      'id',o.id,'number',o.number,'location',o.room_number,'created_at',o.created_at,'status',o.status,'total',o.total
    ) order by o.created_at desc) from public.orders o where o.created_at>=p_from and o.created_at<p_to),'[]'::jsonb),
    'items',coalesce((select jsonb_agg(jsonb_build_object(
      'item_id',x.item_id,'name',x.name,'item_code',x.item_code,'quantity',x.qty,'value',x.value,
      'catalogue_status',case when i.id is null then 'Historical item' when i.is_listed then 'Active' else 'Archived' end
    ) order by x.value desc)
    from (
      select nullif(l->>'item_id','')::integer item_id,l->>'name' name,l->>'item_code' item_code,
        sum((l->>'qty')::integer) qty,sum((l->>'price')::integer*(l->>'qty')::integer) value
      from public.orders o cross join lateral jsonb_array_elements(o.lines) l
      where o.created_at>=p_from and o.created_at<p_to and o.status not in ('cancelled','rejected')
      group by nullif(l->>'item_id','')::integer,l->>'name',l->>'item_code'
    ) x left join public.items i on i.id=x.item_id),'[]'::jsonb)
  ) into result from public.orders o where o.created_at>=p_from and o.created_at<p_to;
  return coalesce(result,'{"summary":{"tickets":0,"completed":0,"open":0,"cancelled":0,"order_value":0,"average_ticket":0},"tickets":[],"items":[]}'::jsonb);
end $$;
revoke all on function public.ticket_report(timestamptz,timestamptz,text) from public,anon,authenticated;
grant execute on function public.ticket_report(timestamptz,timestamptz,text) to anon,authenticated;

commit;
) then
    raise exception 'INVALID_MENU_IMAGE_PATH';
  end if;
  select * into old_item from public.items where id=p_item_id and is_listed for update;
  if not found then raise exception 'ITEM_NOT_FOUND'; end if;
  update public.items set image_url=p_image_url,image_path=p_image_path where id=p_item_id returning * into new_item;
  insert into public.menu_item_audit(item_id,item_code,item_name,action,before_data,after_data,actor_device_id)
  values(p_item_id,new_item.item_code,new_item.name,'image_changed',
    jsonb_build_object('image_url',old_item.image_url,'image_path',old_item.image_path),
    jsonb_build_object('image_url',new_item.image_url,'image_path',new_item.image_path),v_device);
  return true;
end $$;
revoke all on function public.set_menu_item_image(integer,text,text,text) from public;
grant execute on function public.set_menu_item_image(integer,text,text,text) to service_role;

create or replace function public.get_menu(p_token uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare r public.rooms; s public.settings;
begin
  select * into r from public.rooms where qr_token=p_token and active;
  if not found then return '{"bad":true}'; end if;
  select * into s from public.settings where id=1;
  return jsonb_build_object('room',r.number,'hotel',s.hotel_name,'phone',s.restaurant_phone,'online',public.online(),
    'items',(select coalesce(jsonb_agg(jsonb_build_object(
      'id',i.id,'category',i.category,'name',i.name,'price',i.price_paisa,'available',i.available,
      'item_code',i.item_code,'uom',i.uom,'description',i.description,'image_url',i.image_url,
      'dietary_tags',i.dietary_tags,'allergens',i.allergens,'is_featured',i.is_featured
    ) order by i.display_order,i.category,i.name),'[]'::jsonb)
    from public.items i where i.is_listed));
end $$;

create or replace function public.staff_board()
returns jsonb language plpgsql security definer set search_path=public as $$
begin
  perform need_staff();
  update public.settings set last_seen=now() where id=1;
  return jsonb_build_object(
    'orders',(select coalesce(jsonb_agg(jsonb_build_object(
      'id',o.id,'number',o.number,'room',o.room_number,'status',o.status,'reason',o.reason,
      'seen',o.cancel_seen,'lines',o.lines,'note',o.note,'total',o.total,'at',o.created_at,
      'status_at',o.status_updated_at
    ) order by o.created_at desc),'[]'::jsonb)
      from public.orders o where o.status='new' or (o.status='cancelled' and not o.cancel_seen)
         or o.created_at>now()-interval '24 hours'),
    'rooms',(select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'number',r.number,'token',r.qr_token)
      order by length(r.number),r.number),'[]'::jsonb) from public.rooms r where r.active),
    'items',(select coalesce(jsonb_agg(jsonb_build_object(
      'id',i.id,'category',i.category,'name',i.name,'price',i.price_paisa,'available',i.available,
      'item_code',i.item_code,'uom',i.uom,'description',i.description,'image_url',i.image_url,
      'dietary_tags',i.dietary_tags,'allergens',i.allergens,'is_featured',i.is_featured,
      'is_listed',i.is_listed,'archived_at',i.archived_at,'created_at',i.created_at,'updated_at',i.updated_at
    ) order by i.is_listed desc,i.category,i.name),'[]'::jsonb) from public.items i)
  );
end $$;

create or replace function public.place_order(p_token uuid,p_client_ref uuid,p_lines jsonb,p_note text,p_expected integer,p_location text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare r public.rooms; o public.orders; l jsonb; i public.items; q integer; out_lines jsonb:='[]'; sub integer:=0; loc text;
begin
  select * into r from public.rooms where qr_token=p_token and active for update;
  if not found then return '{"ok":false,"code":"BAD_ROOM"}'; end if;
  loc:=left(trim(coalesce(p_location,'')),80);
  if loc='' then return '{"ok":false,"code":"LOCATION_REQUIRED"}'; end if;
  select * into o from public.orders where client_ref=p_client_ref and room_id=r.id;
  if found then return jsonb_build_object('ok',true,'order_id',o.id); end if;
  if not public.online() then return '{"ok":false,"code":"OFFLINE"}'; end if;
  if (select count(*) from public.orders where room_id=r.id and room_number=loc and status='new')>=3 then return '{"ok":false,"code":"TOO_MANY"}'; end if;
  if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) not between 1 and 50 then return '{"ok":false,"code":"EMPTY"}'; end if;
  if (select count(*)<>count(distinct e->>'id') from jsonb_array_elements(p_lines) e) then return '{"ok":false,"code":"BAD_QTY"}'; end if;
  for l in select value from jsonb_array_elements(p_lines) loop
    q:=(l->>'qty')::integer;
    if q is null or q not between 1 and 20 then return '{"ok":false,"code":"BAD_QTY"}'; end if;
    select * into i from public.items where id=(l->>'id')::integer and available and is_listed;
    if not found then return '{"ok":false,"code":"CHANGED"}'; end if;
    sub:=sub+i.price_paisa*q;
    out_lines:=out_lines||jsonb_build_object(
      'item_id',i.id,'name',i.name,'price',i.price_paisa,'qty',q,'item_code',i.item_code,'uom',i.uom,
      'description',i.description,'image_url',i.image_url
    );
  end loop;
  if sub is distinct from p_expected then return '{"ok":false,"code":"CHANGED"}'; end if;
  insert into public.orders(room_id,room_number,client_ref,note,lines,total)
  values(r.id,loc,p_client_ref,nullif(left(trim(p_note),300),''),out_lines,sub) returning * into o;
  return jsonb_build_object('ok',true,'order_id',o.id);
end $$;

create or replace function public.ticket_report(p_from timestamptz,p_to timestamptz,p_device_key text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare result jsonb;
begin
  perform public.verify_receiver(p_device_key);
  perform set_config('app.receiver_verified','true',true);
  if p_from is null or p_to is null or p_to<=p_from or p_to-p_from>interval '93 days' then raise exception 'INVALID_REPORT_RANGE'; end if;
  select jsonb_build_object(
    'summary',jsonb_build_object(
      'tickets',count(*),'completed',count(*) filter(where status='delivered'),
      'open',count(*) filter(where status in ('new','received','preparing','ready','out_for_delivery')),
      'cancelled',count(*) filter(where status in ('cancelled','rejected')),
      'order_value',coalesce(sum(total) filter(where status not in ('cancelled','rejected')),0),
      'average_ticket',coalesce(round(avg(total) filter(where status not in ('cancelled','rejected'))),0)
    ),
    'tickets',coalesce((select jsonb_agg(jsonb_build_object(
      'id',o.id,'number',o.number,'location',o.room_number,'created_at',o.created_at,'status',o.status,'total',o.total
    ) order by o.created_at desc) from public.orders o where o.created_at>=p_from and o.created_at<p_to),'[]'::jsonb),
    'items',coalesce((select jsonb_agg(jsonb_build_object(
      'item_id',x.item_id,'name',x.name,'item_code',x.item_code,'quantity',x.qty,'value',x.value,
      'catalogue_status',case when i.id is null then 'Historical item' when i.is_listed then 'Active' else 'Archived' end
    ) order by x.value desc)
    from (
      select nullif(l->>'item_id','')::integer item_id,l->>'name' name,l->>'item_code' item_code,
        sum((l->>'qty')::integer) qty,sum((l->>'price')::integer*(l->>'qty')::integer) value
      from public.orders o cross join lateral jsonb_array_elements(o.lines) l
      where o.created_at>=p_from and o.created_at<p_to and o.status not in ('cancelled','rejected')
      group by nullif(l->>'item_id','')::integer,l->>'name',l->>'item_code'
    ) x left join public.items i on i.id=x.item_id),'[]'::jsonb)
  ) into result from public.orders o where o.created_at>=p_from and o.created_at<p_to;
  return coalesce(result,'{"summary":{"tickets":0,"completed":0,"open":0,"cancelled":0,"order_value":0,"average_ticket":0},"tickets":[],"items":[]}'::jsonb);
end $$;
revoke all on function public.ticket_report(timestamptz,timestamptz,text) from public,anon,authenticated;
grant execute on function public.ticket_report(timestamptz,timestamptz,text) to anon,authenticated;

commit;
