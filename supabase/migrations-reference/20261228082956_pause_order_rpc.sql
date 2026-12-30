begin;

create or replace function public.place_order(
  p_token uuid,
  p_client_ref uuid,
  p_lines jsonb,
  p_note text,
  p_expected integer,
  p_location text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.rooms;
  o public.orders;
  l jsonb;
  i public.items;
  q integer;
  out_lines jsonb := '[]';
  sub integer := 0;
  loc text;
begin
  select * into r
  from public.rooms
  where qr_token = p_token and active
  for update;

  if not found then
    return '{"ok":false,"code":"BAD_ROOM"}';
  end if;

  loc := left(trim(coalesce(p_location, '')), 80);
  if loc = '' then
    return '{"ok":false,"code":"LOCATION_REQUIRED"}';
  end if;

  select * into o
  from public.orders
  where client_ref = p_client_ref and room_id = r.id;

  -- Preserve idempotency for a previously accepted order even while ordering is paused.
  if found then
    return jsonb_build_object('ok', true, 'order_id', o.id);
  end if;

  if not coalesce((select accepting_orders from public.settings where id = 1), false) then
    return '{"ok":false,"code":"PAUSED"}';
  end if;

  if not public.online() then
    return '{"ok":false,"code":"OFFLINE"}';
  end if;

  if (select count(*) from public.orders
      where room_id = r.id and room_number = loc and status = 'new') >= 3 then
    return '{"ok":false,"code":"TOO_MANY"}';
  end if;

  if jsonb_typeof(p_lines) is distinct from 'array'
     or jsonb_array_length(p_lines) not between 1 and 50 then
    return '{"ok":false,"code":"EMPTY"}';
  end if;

  if (select count(*) <> count(distinct e->>'id')
      from jsonb_array_elements(p_lines) e) then
    return '{"ok":false,"code":"BAD_QTY"}';
  end if;

  for l in select value from jsonb_array_elements(p_lines) loop
    q := (l->>'qty')::integer;
    if q is null or q not between 1 and 20 then
      return '{"ok":false,"code":"BAD_QTY"}';
    end if;

    select * into i
    from public.items
    where id = (l->>'id')::integer and available and is_listed;

    if not found then
      return '{"ok":false,"code":"CHANGED"}';
    end if;

    sub := sub + i.price_paisa * q;
    out_lines := out_lines || jsonb_build_object(
      'item_id', i.id,
      'name', i.name,
      'price', i.price_paisa,
      'qty', q,
      'item_code', i.item_code,
      'uom', i.uom,
      'description', i.description,
      'image_url', i.image_url
    );
  end loop;

  if sub is distinct from p_expected then
    return '{"ok":false,"code":"CHANGED"}';
  end if;

  insert into public.orders(room_id, room_number, client_ref, note, lines, total)
  values (r.id, loc, p_client_ref, nullif(left(trim(p_note), 300), ''), out_lines, sub)
  returning * into o;

  return jsonb_build_object('ok', true, 'order_id', o.id);
end
$$;

commit;
