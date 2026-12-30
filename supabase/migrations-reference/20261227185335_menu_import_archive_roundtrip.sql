-- Preserve archived state when an exported full catalogue is imported again.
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
    v_available:=coalesce(nullif(l->>'available','')::boolean,case when v_id is null then true else old_item.available end);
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
