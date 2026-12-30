-- Safe Realtime invalidation signals. No order or menu contents are broadcast.
-- Browser clients receive only a topic/revision and then re-fetch through existing credential-checked RPCs.
create table if not exists public.app_change_events (
  topic text primary key check (topic in ('menu', 'orders', 'settings')),
  revision bigint not null default 0,
  changed_at timestamptz not null default now()
);

insert into public.app_change_events(topic, revision)
values ('menu', 0), ('orders', 0), ('settings', 0)
on conflict (topic) do nothing;

alter table public.app_change_events enable row level security;
revoke all on table public.app_change_events from public, authenticated;
grant select on table public.app_change_events to anon;
drop policy if exists "Public clients can observe change signals" on public.app_change_events;
create policy "Public clients can observe change signals"
  on public.app_change_events for select to anon using (true);
alter table public.app_change_events replica identity full;

do $publication$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    raise exception 'Supabase Realtime publication is missing';
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'app_change_events'
  ) then
    execute 'alter publication supabase_realtime add table public.app_change_events';
  end if;
end
$publication$;

create or replace function public.emit_app_change_signal()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_topic text;
begin
  v_topic := case tg_table_name
    when 'items' then 'menu'
    when 'orders' then 'orders'
    when 'settings' then 'settings'
    else null
  end;

  if v_topic is not null then
    update public.app_change_events
       set revision = revision + 1,
           changed_at = clock_timestamp()
     where topic = v_topic;
  end if;
  return null;
end
$function$;

revoke all on function public.emit_app_change_signal() from public, anon, authenticated;

drop trigger if exists items_app_change_signal on public.items;
create trigger items_app_change_signal
  after insert or update or delete on public.items
  for each statement execute function public.emit_app_change_signal();

drop trigger if exists orders_app_change_signal on public.orders;
create trigger orders_app_change_signal
  after insert or update or delete on public.orders
  for each statement execute function public.emit_app_change_signal();

-- staff_board updates settings.last_seen on every poll. Restrict this trigger to
-- business-facing settings columns so receiver heartbeats cannot create a refresh loop.
drop trigger if exists settings_app_change_signal on public.settings;
create trigger settings_app_change_signal
  after insert or delete or update of hotel_name, restaurant_phone, accepting_orders, late_threshold_minutes
  on public.settings
  for each row execute function public.emit_app_change_signal();
