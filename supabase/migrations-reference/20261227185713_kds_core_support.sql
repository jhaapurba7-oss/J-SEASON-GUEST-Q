-- KDS prerequisites required by the menu operations and ticket workflow.
alter table public.orders add column if not exists status_updated_at timestamptz;
update public.orders set status_updated_at=coalesce(status_updated_at,created_at,now()) where status_updated_at is null;
alter table public.orders alter column status_updated_at set default now();
alter table public.orders alter column status_updated_at set not null;
create index if not exists orders_status_updated_at_idx on public.orders(status,status_updated_at);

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

create table if not exists public.order_status_events (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders(id) on delete cascade,
  from_status text,
  to_status text not null,
  changed_at timestamptz not null default now()
);
create index if not exists order_status_events_order_time_idx on public.order_status_events(order_id,changed_at);
alter table public.order_status_events enable row level security;
revoke all on public.order_status_events from public,anon,authenticated;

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

insert into public.order_status_events(order_id,from_status,to_status,changed_at)
select o.id,null,o.status,o.created_at from public.orders o
where not exists(select 1 from public.order_status_events e where e.order_id=o.id);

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
    ('new','received'),('received','preparing'),('preparing','ready'),
    ('ready','out_for_delivery'),('out_for_delivery','delivered'),
    ('received','new'),('preparing','received'),('ready','preparing'),('out_for_delivery','ready')
  ) then
    update public.orders set status=p_status,reason=null where id=p_order_id;
  else
    return false;
  end if;
  return true;
end $$;

create or replace function public.answer_order(p_order_id uuid,p_status text,p_reason text,p_device_key text)
returns boolean language plpgsql security definer set search_path=public as $$
begin
  perform public.verify_receiver(p_device_key);
  perform set_config('app.receiver_verified','true',true);
  return public.answer_order(p_order_id,p_status,p_reason);
end $$;
revoke all on function public.answer_order(uuid,text,text) from public,anon,authenticated;
revoke all on function public.answer_order(uuid,text,text,text) from public;
grant execute on function public.answer_order(uuid,text,text,text) to anon,authenticated;
