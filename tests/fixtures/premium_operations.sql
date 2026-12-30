-- RestroOrder operations: status audit, ticket analytics and final-price order semantics.
create table if not exists public.order_status_events (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders(id) on delete cascade,
  from_status text,
  to_status text not null,
  changed_at timestamptz not null default now()
);
create index if not exists order_status_events_order_time_idx on public.order_status_events(order_id,changed_at);
alter table public.order_status_events enable row level security;
revoke all on public.order_status_events from anon, authenticated;

create or replace function public.capture_order_status_event()
returns trigger language plpgsql security invoker set search_path=public as $$
begin
  if tg_op='INSERT' then
    insert into public.order_status_events(order_id,from_status,to_status,changed_at)
    values(new.id,null,new.status,new.created_at);
  elsif new.status is distinct from old.status then
    insert into public.order_status_events(order_id,from_status,to_status,changed_at)
    values(new.id,old.status,new.status,now());
  end if;
  return new;
end $$;
drop trigger if exists orders_status_audit on public.orders;
create trigger orders_status_audit after insert or update on public.orders
for each row execute function public.capture_order_status_event();

-- Historical tickets get their creation status only; prior transition times cannot be reconstructed.
insert into public.order_status_events(order_id,from_status,to_status,changed_at)
select o.id,null,o.status,o.created_at from public.orders o
where not exists(select 1 from public.order_status_events e where e.order_id=o.id);

create or replace function public.ticket_report(p_from timestamptz,p_to timestamptz,p_device_key text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare result jsonb;
begin
  perform public.verify_receiver(p_device_key);
  perform set_config('app.receiver_verified','true',true);
  if p_from is null or p_to is null or p_to<=p_from or p_to-p_from>interval '93 days' then
    raise exception 'INVALID_REPORT_RANGE';
  end if;
  select jsonb_build_object(
    'summary',jsonb_build_object(
      'tickets',count(*),
      'completed',count(*) filter(where status='delivered'),
      'open',count(*) filter(where status in ('new','received','preparing','ready','out_for_delivery')),
      'cancelled',count(*) filter(where status in ('cancelled','rejected')),
      'order_value',coalesce(sum(total) filter(where status not in ('cancelled','rejected')),0),
      'average_ticket',coalesce(round(avg(total) filter(where status not in ('cancelled','rejected'))),0)
    ),
    'tickets',coalesce((select jsonb_agg(jsonb_build_object(
      'id',o.id,'number',o.number,'location',o.room_number,'created_at',o.created_at,
      'status',o.status,'total',o.total
    ) order by o.created_at desc) from public.orders o where o.created_at>=p_from and o.created_at<p_to),'[]'::jsonb),
    'items',coalesce((select jsonb_agg(jsonb_build_object('name',x.name,'quantity',x.qty,'value',x.value) order by x.value desc)
      from (select l->>'name' name,sum((l->>'qty')::integer) qty,
        sum((l->>'price')::integer*(l->>'qty')::integer) value
        from public.orders o cross join lateral jsonb_array_elements(o.lines) l
        where o.created_at>=p_from and o.created_at<p_to and o.status not in ('cancelled','rejected')
        group by l->>'name') x),'[]'::jsonb)
  ) into result
  from public.orders o where o.created_at>=p_from and o.created_at<p_to;
  return coalesce(result,'{"summary":{"tickets":0,"completed":0,"open":0,"cancelled":0,"order_value":0,"average_ticket":0},"tickets":[],"items":[]}'::jsonb);
end $$;
revoke all on function public.ticket_report(timestamptz,timestamptz,text) from public,anon,authenticated;
grant execute on function public.ticket_report(timestamptz,timestamptz,text) to anon,authenticated;

-- Ticket totals now equal the sum of displayed item prices. Accounting tax handling remains separate.
create or replace function public.place_order(p_token uuid,p_client_ref uuid,p_lines jsonb,p_note text,p_expected integer,p_location text)
returns jsonb language plpgsql security definer set search_path=public as $fn$
declare r public.rooms; o public.orders; l jsonb; i public.items; q int; out_lines jsonb:='[]'; sub int:=0; loc text;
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
 for l in select * from jsonb_array_elements(p_lines) loop
   q:=(l->>'qty')::int;
   if q is null or q not between 1 and 20 then return '{"ok":false,"code":"BAD_QTY"}'; end if;
   select * into i from public.items where id=(l->>'id')::int and available and is_listed;
   if not found then return '{"ok":false,"code":"CHANGED"}'; end if;
   sub:=sub+i.price_paisa*q;
   out_lines:=out_lines||jsonb_build_object('name',i.name,'price',i.price_paisa,'qty',q,'item_code',i.item_code,'uom',i.uom);
 end loop;
 if sub is distinct from p_expected then return '{"ok":false,"code":"CHANGED"}'; end if;
 insert into public.orders(room_id,room_number,client_ref,note,lines,total)
 values(r.id,loc,p_client_ref,nullif(left(trim(p_note),300),''),out_lines,sub) returning * into o;
 return jsonb_build_object('ok',true,'order_id',o.id);
end $fn$;


-- KDS lifecycle hardening: preserve the original order time and separately track
-- the time spent in the current operational stage.
alter table public.orders add column if not exists status_updated_at timestamptz;
update public.orders set status_updated_at=coalesce(status_updated_at,created_at,now()) where status_updated_at is null;
alter table public.orders alter column status_updated_at set default now();
alter table public.orders alter column status_updated_at set not null;
create index if not exists orders_status_updated_at_idx on public.orders(status,status_updated_at);
create index if not exists orders_room_id_idx on public.orders(room_id);

create or replace function public.stamp_order_status_updated_at()
returns trigger language plpgsql set search_path=public as $$
begin
  if tg_op='INSERT' then
    new.status_updated_at:=coalesce(new.status_updated_at,new.created_at,now());
  elsif new.status is distinct from old.status then
    new.status_updated_at:=now();
  else
    new.status_updated_at:=old.status_updated_at;
  end if;
  return new;
end $$;
drop trigger if exists orders_stamp_status_updated_at on public.orders;
create trigger orders_stamp_status_updated_at before insert or update on public.orders
for each row execute function public.stamp_order_status_updated_at();

alter table public.orders drop constraint if exists orders_status_check;
alter table public.orders add constraint orders_status_check
  check(status in ('new','received','preparing','ready','out_for_delivery','delivered','rejected','cancelled')) not valid;
alter table public.orders validate constraint orders_status_check;

-- Strict order progression; only the paired restaurant receiver may advance a ticket.
create or replace function public.answer_order(p_order_id uuid,p_status text,p_reason text default null)
returns boolean language plpgsql security definer set search_path=public as $$
declare current_status text;
begin
  perform need_staff();
  select status into current_status from public.orders where id=p_order_id for update;
  if not found then return false; end if;
  if p_status='rejected' and current_status='new' then
    update public.orders set status='rejected',reason=left(coalesce(p_reason,''),100) where id=p_order_id;
  elsif (current_status,p_status) in (
    ('new','received'),
    ('received','preparing'),
    ('preparing','ready'),
    ('ready','out_for_delivery'),
    ('out_for_delivery','delivered'),
    ('received','new'),
    ('preparing','received'),
    ('ready','preparing'),
    ('out_for_delivery','ready')
  ) then
    update public.orders set status=p_status,reason=null where id=p_order_id;
  else
    return false;
  end if;
  return true;
end $$;

-- Return stage timestamps to the paired restaurant receiver; guest order reads
-- remain scoped to the matching order id + client reference.
create or replace function public.staff_board()
returns jsonb language plpgsql security definer set search_path=public as $$
begin
  perform need_staff();
  update public.settings set last_seen=now() where id=1;
  return jsonb_build_object(
    'orders',(select coalesce(jsonb_agg(jsonb_build_object(
      'id',o.id,'number',o.number,'room',o.room_number,'status',o.status,'reason',o.reason,
      'seen',o.cancel_seen,'lines',o.lines,'note',o.note,'total',o.total,
      'at',o.created_at,'status_at',o.status_updated_at
    ) order by o.created_at desc),'[]'::jsonb)
      from public.orders o
      where o.status='new' or (o.status='cancelled' and not o.cancel_seen)
         or o.created_at>now()-interval '24 hours'),
    'rooms',(select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'number',r.number,'token',r.qr_token) order by length(r.number),r.number),'[]'::jsonb)
      from public.rooms r where r.active),
    'items',(select coalesce(jsonb_agg(jsonb_build_object(
      'id',i.id,'category',i.category,'name',i.name,'price',i.price_paisa,
      'available',i.available,'item_code',i.item_code,'uom',i.uom
    ) order by i.category,i.name),'[]'::jsonb) from public.items i where i.is_listed)
  );
end $$;

-- Update the reporting definition for the added delivery stage.
