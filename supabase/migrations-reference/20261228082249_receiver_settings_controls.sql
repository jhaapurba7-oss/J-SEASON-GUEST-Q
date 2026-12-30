begin;

-- accepting_orders is used below and by place_order; fresh installs never had it.
alter table public.settings
  add column if not exists accepting_orders boolean not null default true;

alter table public.settings
  add column if not exists late_threshold_minutes integer not null default 3
  check (late_threshold_minutes between 1 and 120);

create or replace function public.receiver_settings(p_device_key text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_id bigint; s public.settings;
begin
  v_id := public.verify_receiver(p_device_key);
  select * into s from public.settings where id = 1;
  if not found then raise exception 'SETTINGS_NOT_FOUND'; end if;
  return jsonb_build_object(
    'hotel_name', s.hotel_name,
    'restaurant_phone', s.restaurant_phone,
    'accepting_orders', s.accepting_orders,
    'late_threshold_minutes', s.late_threshold_minutes,
    'active_rooms', (select count(*) from public.rooms where active)
  );
end
$$;

create or replace function public.save_receiver_settings(
  p_hotel text,
  p_phone text,
  p_accepting boolean,
  p_late_minutes integer,
  p_device_key text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.verify_receiver(p_device_key);
  if coalesce(trim(p_hotel), '') = '' or coalesce(trim(p_phone), '') = ''
     or p_accepting is null or p_late_minutes is null
     or p_late_minutes < 1 or p_late_minutes > 120 then
    raise exception 'SETTINGS_INVALID';
  end if;
  update public.settings
     set hotel_name = left(trim(p_hotel), 80),
         restaurant_phone = left(trim(p_phone), 80),
         accepting_orders = p_accepting,
         late_threshold_minutes = p_late_minutes
   where id = 1;
  begin
    perform realtime.send(jsonb_build_object('table','items'),'changed','restroorder',false);
  exception when others then null;
  end;
end
$$;

revoke all on function public.receiver_settings(text) from public, anon, authenticated;
revoke all on function public.save_receiver_settings(text,text,boolean,integer,text) from public, anon, authenticated;
grant execute on function public.receiver_settings(text) to anon;
grant execute on function public.save_receiver_settings(text,text,boolean,integer,text) to anon;

commit;
