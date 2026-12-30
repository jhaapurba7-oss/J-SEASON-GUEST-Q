-- QA fixes. Safe to re-run. Changes functions only; no menu, order, room or token data is modified.
begin;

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

commit;
