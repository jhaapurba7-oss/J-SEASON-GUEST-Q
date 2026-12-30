-- Only if something is wrong after step 2. Puts the four replaced functions back.
-- New tables and the order limit stay: they hold data and older screens ignore them.
begin;
do $$ declare f record; n int := 0; begin
  for f in select definition from ops.function_backup loop execute f.definition; n := n + 1; end loop;
  if n = 0 then raise exception 'No backup found. Nothing was changed.'; end if;
end $$;
notify pgrst, 'reload schema';
commit;
