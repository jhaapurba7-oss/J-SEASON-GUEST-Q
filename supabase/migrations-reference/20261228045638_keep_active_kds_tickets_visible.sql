create or replace function public.staff_board()
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
begin
  perform need_staff();
  update public.settings set last_seen = now() where id = 1;
  return jsonb_build_object(
    'orders', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', o.id, 'number', o.number, 'room', o.room_number,
        'status', o.status, 'reason', o.reason, 'seen', o.cancel_seen,
        'lines', o.lines, 'note', o.note, 'total', o.total,
        'at', o.created_at, 'status_at', o.status_updated_at
      ) order by o.created_at desc), '[]'::jsonb)
      from public.orders o
      where o.status in ('new', 'received', 'preparing', 'ready', 'out_for_delivery')
         or (o.status = 'cancelled' and not o.cancel_seen)
         or o.created_at > now() - interval '24 hours'
    ),
    'rooms', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', r.id, 'number', r.number, 'token', r.qr_token
      ) order by length(r.number), r.number), '[]'::jsonb)
      from public.rooms r where r.active
    ),
    'items', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', i.id, 'category', i.category, 'name', i.name,
        'price', i.price_paisa, 'available', i.available,
        'item_code', i.item_code, 'uom', i.uom,
        'description', i.description, 'image_url', i.image_url,
        'dietary_tags', i.dietary_tags, 'allergens', i.allergens,
        'is_featured', i.is_featured, 'is_listed', i.is_listed,
        'archived_at', i.archived_at, 'created_at', i.created_at,
        'updated_at', i.updated_at
      ) order by i.is_listed desc, i.category, i.name), '[]'::jsonb)
      from public.items i
    )
  );
end
$function$;
