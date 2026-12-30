-- Attribute staff-side menu and order lifecycle actions to the paired receiver.
alter table public.order_status_events
  add column if not exists actor_device_id bigint references public.restaurant_devices(id) on delete set null;

create or replace function public.capture_order_status_event()
returns trigger language plpgsql security invoker set search_path=public as $$
declare v_actor bigint;
begin
  v_actor:=nullif(current_setting('app.receiver_device_id',true),'')::bigint;
  if tg_op='INSERT' then
    insert into public.order_status_events(order_id,from_status,to_status,changed_at,actor_device_id)
    values(new.id,null,new.status,new.created_at,v_actor);
  elsif new.status is distinct from old.status then
    insert into public.order_status_events(order_id,from_status,to_status,changed_at,actor_device_id)
    values(new.id,old.status,new.status,now(),v_actor);
  end if;
  return new;
end $$;

create or replace function public.stamp_menu_audit_actor()
returns trigger language plpgsql set search_path=public as $$
begin
  if new.actor_device_id is null then
    new.actor_device_id:=nullif(current_setting('app.receiver_device_id',true),'')::bigint;
  end if;
  return new;
end $$;
drop trigger if exists menu_item_audit_actor_stamp on public.menu_item_audit;
create trigger menu_item_audit_actor_stamp before insert on public.menu_item_audit
for each row execute function public.stamp_menu_audit_actor();

create or replace function public.save_menu_item_core(
  p_id integer,p_category text,p_name text,p_price integer,p_available boolean,
  p_item_code text,p_uom text,p_description text,p_image_url text,
  p_dietary_tags text[],p_allergens text[],p_display_order integer,p_is_featured boolean,
  p_actor_device_id bigint default null
) returns integer
language plpgsql security definer set search_path=public as $$
declare old_item public.items; new_item public.items; v_id integer; v_action text; v_actor bigint;
begin
  if coalesce(trim(p_category),'')='' or coalesce(trim(p_name),'')='' then raise exception 'NAME_REQUIRED'; end if;
  if length(trim(p_category))>80 or length(trim(p_name))>120 then raise exception 'ITEM_TEXT_TOO_LONG'; end if;
  if p_price is null or p_price<=0 or p_price>99999999 then raise exception 'INVALID_PRICE'; end if;
  if p_available is null then raise exception 'AVAILABILITY_REQUIRED'; end if;
  if p_description is not null and length(p_description)>500 then raise exception 'DESCRIPTION_TOO_LONG'; end if;
  if p_image_url is not null and p_image_url<>'' and p_image_url !~ '^https://' then raise exception 'IMAGE_URL_MUST_USE_HTTPS'; end if;
  if exists(select 1 from public.items where lower(category)=lower(trim(p_category))
      and lower(name)=lower(trim(p_name)) and id is distinct from p_id) then raise exception 'DUPLICATE'; end if;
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
  v_actor:=coalesce(p_actor_device_id,nullif(current_setting('app.receiver_device_id',true),'')::bigint);
  insert into public.menu_item_audit(item_id,item_code,item_name,action,before_data,after_data,actor_device_id)
  values(v_id,new_item.item_code,new_item.name,v_action,
    case when p_id is null then null else to_jsonb(old_item) end,to_jsonb(new_item),v_actor);
  return v_id;
end $$;
revoke all on function public.save_menu_item_core(integer,text,text,integer,boolean,text,text,text,text,text[],text[],integer,boolean,bigint) from public,anon,authenticated;

create or replace function public.remove_item(p_id integer)
returns void language plpgsql security definer set search_path=public as $$
declare old_item public.items; v_actor bigint;
begin
  perform need_staff();
  v_actor:=nullif(current_setting('app.receiver_device_id',true),'')::bigint;
  select * into old_item from public.items where id=p_id for update;
  if not found or not old_item.is_listed then return; end if;
  update public.items set is_listed=false,available=false,archived_at=now() where id=p_id;
  insert into public.menu_item_audit(item_id,item_code,item_name,action,before_data,after_data,actor_device_id)
  select p_id,old_item.item_code,old_item.name,'archived',to_jsonb(old_item),to_jsonb(i),v_actor
  from public.items i where i.id=p_id;
end $$;

create or replace function public.remove_item(p_id integer,p_device_key text)
returns void language plpgsql security definer set search_path=public as $$
declare v_device bigint;
begin
  v_device:=public.verify_receiver(p_device_key);
  perform set_config('app.receiver_verified','true',true);
  perform set_config('app.receiver_device_id',v_device::text,true);
  perform public.remove_item(p_id);
end $$;

create or replace function public.clear_menu()
returns integer language plpgsql security definer set search_path=public as $$
declare r record; n integer:=0; v_actor bigint;
begin
  perform need_staff();
  v_actor:=nullif(current_setting('app.receiver_device_id',true),'')::bigint;
  for r in select * from public.items where is_listed for update loop
    update public.items set is_listed=false,available=false,archived_at=now() where id=r.id;
    insert into public.menu_item_audit(item_id,item_code,item_name,action,before_data,after_data,actor_device_id)
    select r.id,r.item_code,r.name,'archived',to_jsonb(r),to_jsonb(i),v_actor from public.items i where i.id=r.id;
    n:=n+1;
  end loop;
  return n;
end $$;

create or replace function public.clear_menu(p_device_key text)
returns integer language plpgsql security definer set search_path=public as $$
declare v_device bigint;
begin
  v_device:=public.verify_receiver(p_device_key);
  perform set_config('app.receiver_verified','true',true);
  perform set_config('app.receiver_device_id',v_device::text,true);
  return public.clear_menu();
end $$;

create or replace function public.import_menu(p_rows jsonb,p_replace boolean,p_device_key text)
returns integer language plpgsql security definer set search_path=public as $$
declare v_device bigint;
begin
  v_device:=public.verify_receiver(p_device_key);
  perform set_config('app.receiver_verified','true',true);
  perform set_config('app.receiver_device_id',v_device::text,true);
  return public.import_menu(p_rows,p_replace);
end $$;

create or replace function public.answer_order(p_order_id uuid,p_status text,p_reason text,p_device_key text)
returns boolean language plpgsql security definer set search_path=public as $$
declare v_device bigint;
begin
  v_device:=public.verify_receiver(p_device_key);
  perform set_config('app.receiver_verified','true',true);
  perform set_config('app.receiver_device_id',v_device::text,true);
  return public.answer_order(p_order_id,p_status,p_reason);
end $$;
