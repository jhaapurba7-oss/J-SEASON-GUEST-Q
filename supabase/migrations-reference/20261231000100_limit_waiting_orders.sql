-- Stop order spam: at most 30 unanswered orders per QR code, whatever location is typed.
begin;
create or replace function public.limit_waiting_orders() returns trigger
language plpgsql security definer set search_path=public as $$
begin
  if (select count(*) from public.orders where room_id=new.room_id and status='new') >= 30 then
    raise exception 'ORDER_QUEUE_FULL';
  end if;
  return new;
end $$;
revoke all on function public.limit_waiting_orders() from public, anon, authenticated;
drop trigger if exists orders_waiting_limit on public.orders;
create trigger orders_waiting_limit before insert on public.orders
for each row execute function public.limit_waiting_orders();
commit;
-- Undo: drop trigger orders_waiting_limit on public.orders;
