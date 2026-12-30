-- Guest service requests: call waiter, bill, star feedback.
begin;
create table if not exists public.service_requests(
  id bigint generated always as identity primary key,
  room_id int not null references public.rooms,
  location text not null,
  kind text not null check(kind in('waiter','bill','feedback')),
  rating int check(rating between 1 and 5),
  done boolean not null default false,
  created_at timestamptz not null default now());
alter table public.service_requests enable row level security;

create or replace function public.request_service(p_token uuid,p_location text,p_kind text,p_rating int default null)
returns text language plpgsql security definer set search_path=public as $$
declare v_room int; loc text := left(trim(coalesce(p_location,'')),80);
begin
  select id into v_room from rooms where qr_token=p_token and active for update;
  if not found or loc='' or p_kind is null or p_kind not in('waiter','bill','feedback')
     or (p_kind='feedback' and p_rating is null) then return 'INVALID'; end if;
  if exists(select 1 from service_requests where room_id=v_room and location=loc and kind=p_kind and not done) then return 'ALREADY'; end if;
  if (select count(*) from service_requests where room_id=v_room and not done)>=30 then return 'BUSY'; end if;
  if p_kind<>'feedback' and not online() then return 'OFFLINE'; end if;
  insert into service_requests(room_id,location,kind,rating)
    values(v_room,loc,p_kind,case when p_kind='feedback' then p_rating end);
  return 'OK';
end $$;

create or replace function public.service_list(p_device_key text)
returns jsonb language plpgsql security definer set search_path=public as $$
begin
  perform verify_receiver(p_device_key);
  return (select coalesce(jsonb_agg(to_jsonb(s) order by s.created_at),'[]') from service_requests s where not done);
end $$;

create or replace function public.service_done(p_id bigint,p_device_key text)
returns void language plpgsql security definer set search_path=public as $$
begin
  perform verify_receiver(p_device_key);
  update service_requests set done=true where id=p_id;
end $$;

revoke all on function public.request_service(uuid,text,text,int), public.service_list(text), public.service_done(bigint,text) from public, authenticated;
grant execute on function public.request_service(uuid,text,text,int), public.service_list(text), public.service_done(bigint,text) to anon;
commit;
