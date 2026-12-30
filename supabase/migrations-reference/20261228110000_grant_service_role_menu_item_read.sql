-- Allow the server-only menu-image Edge Function to verify that an item exists.
-- This does not grant read access to anon or authenticated browser clients.
grant select on table public.items to service_role;
-- Supabase grants new tables to browser roles by default; the app reads only through functions.
revoke all on table public.items from anon, authenticated;

do $$
begin
  if not has_table_privilege('service_role', 'public.items', 'SELECT') then
    raise exception 'service_role must be able to read public.items for menu image uploads';
  end if;
  if has_table_privilege('anon', 'public.items', 'SELECT')
     or has_table_privilege('authenticated', 'public.items', 'SELECT') then
    raise exception 'Menu catalogue must remain unavailable through direct browser table reads';
  end if;
end $$;
