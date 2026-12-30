-- Keep the legacy settings RPC for already-running receiver clients, but
-- remove inherited PUBLIC and authenticated execution. The function still
-- validates the existing paired receiver key before changing settings.
-- update_settings only exists on older installations; skip it on a fresh one.
do $$
begin
  if to_regprocedure('public.update_settings(text,text,boolean,text)') is not null then
    revoke execute on function public.update_settings(text, text, boolean, text) from public, authenticated;
    grant execute on function public.update_settings(text, text, boolean, text) to anon;
  end if;
end $$;
