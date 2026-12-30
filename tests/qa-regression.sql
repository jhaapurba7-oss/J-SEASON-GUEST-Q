-- Regression checks for 20261231000300_qa_fixes.sql. Rolls everything back.
-- Run on a disposable database: psql "$QA_DATABASE_URL" -v ON_ERROR_STOP=1 -f tests/qa-regression.sql
begin;
do $$
declare t uuid := '00000000-0000-4000-8000-000000000001'; m jsonb; n int; v_id int; v_room int;
  row jsonb;
begin
  perform set_config('app.receiver_verified','true',true);
  update public.settings set accepting_orders=false where id=1;
  m := public.get_menu(t);
  assert (m->>'paused')::boolean, 'paused kitchen is not reported to guests';
  assert m ? 'places' and not (m->'places') ? 'Universal QR', 'room suggestions wrong';

  -- categories stay together
  select count(*) into n from (
    select c, lag(c) over(order by ord) prev from (
      select value->>'category' c, ordinality ord from jsonb_array_elements(m->'items') with ordinality) a) b
    where c is distinct from prev;
  assert n = (select count(distinct category) from public.items where is_listed), 'categories are interleaved';

  assert (public.staff_board()->'items'->0) ? 'display_order', 'staff board lost display_order';

  -- archive all, then import without an Available column: items must be orderable again
  select jsonb_agg(jsonb_build_object('category',category,'name',name,'price',price_paisa,'item_code',item_code,'available',null))
    into row from public.items where is_listed;
  perform public.clear_menu();
  perform public.import_menu(row,false);
  assert not exists(select 1 from public.items where is_listed and not available), 'restored items came back sold out';

  -- an item deliberately sold out stays sold out on re-import
  select id into v_id from public.items where is_listed limit 1;
  update public.items set available=false where id=v_id;
  perform public.import_menu(row,false);
  assert not (select available from public.items where id=v_id), 'import changed a sold-out item';

  select id into v_room from public.rooms where qr_token=t;
  assert not public.remove_room(v_room), 'universal QR could be deactivated';
  assert (select active from public.rooms where id=v_room), 'universal QR was deactivated';
  raise notice 'qa-regression: all checks passed';
end $$;
rollback;
