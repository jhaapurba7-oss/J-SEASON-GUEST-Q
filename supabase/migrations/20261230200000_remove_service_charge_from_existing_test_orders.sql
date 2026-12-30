-- The Han Hotel: remove the former 10% service charge from historical test orders.
-- Only rejected/cancelled orders are adjusted; active/completed orders are never silently rewritten.
with calculated as (
  select o.id,
         coalesce(sum((x->>'price')::bigint * (x->>'qty')::bigint), 0)::integer as menu_subtotal
  from public.orders o
  left join lateral jsonb_array_elements(o.lines) x on true
  group by o.id
)
update public.orders o
set total = c.menu_subtotal
from calculated c
where o.id = c.id
  and o.status in ('rejected', 'cancelled')
  and o.total = c.menu_subtotal + round(c.menu_subtotal * 0.10)::integer;

-- Keep future orders free of a service charge as menu prices are VAT-inclusive.
update public.settings
set service_percent = 0
where id = 1
  and hotel_name = 'The Han Hotel';
