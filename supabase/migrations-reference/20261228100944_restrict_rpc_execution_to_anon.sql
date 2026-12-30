-- Keep the browser's existing anon-key RPC contract while removing direct
-- execution inherited by PUBLIC and authenticated users. Each staff mutation
-- wrapper still verifies the existing paired receiver key before doing work.
-- Guest RPCs remain available to anon because the QR guest app uses the
-- Supabase publishable/anon key and the functions enforce their own token or
-- client-reference checks.
--
-- Do not revoke from anon: doing so would break existing printed QR ordering
-- and the already-paired restaurant receiver.

revoke execute on function public.add_rooms(text[], text) from public, authenticated;
grant execute on function public.add_rooms(text[], text) to anon;

revoke execute on function public.answer_order(uuid, text, text, text) from public, authenticated;
grant execute on function public.answer_order(uuid, text, text, text) to anon;

revoke execute on function public.cancel_order(uuid, uuid) from public, authenticated;
grant execute on function public.cancel_order(uuid, uuid) to anon;

revoke execute on function public.clear_menu(text) from public, authenticated;
grant execute on function public.clear_menu(text) to anon;

revoke execute on function public.get_menu(uuid) from public, authenticated;
grant execute on function public.get_menu(uuid) to anon;

revoke execute on function public.get_order(uuid, uuid) from public, authenticated;
grant execute on function public.get_order(uuid, uuid) to anon;

revoke execute on function public.import_menu(jsonb, boolean, text) from public, authenticated;
grant execute on function public.import_menu(jsonb, boolean, text) to anon;

revoke execute on function public.pair_receiver(text) from public, authenticated;
grant execute on function public.pair_receiver(text) to anon;

revoke execute on function public.place_order(uuid, uuid, jsonb, text, integer, text) from public, authenticated;
grant execute on function public.place_order(uuid, uuid, jsonb, text, integer, text) to anon;

revoke execute on function public.remove_item(integer, text) from public, authenticated;
grant execute on function public.remove_item(integer, text) to anon;

revoke execute on function public.remove_room(integer, text) from public, authenticated;
grant execute on function public.remove_room(integer, text) to anon;

revoke execute on function public.save_item(integer, text, text, integer, boolean, text) from public, authenticated;
grant execute on function public.save_item(integer, text, text, integer, boolean, text) to anon;

revoke execute on function public.save_menu_item(integer, text, text, integer, boolean, text, text, text, text, text[], text[], integer, boolean, text) from public, authenticated;
grant execute on function public.save_menu_item(integer, text, text, integer, boolean, text, text, text, text, text[], text[], integer, boolean, text) to anon;

revoke execute on function public.seen_cancel(uuid, text) from public, authenticated;
grant execute on function public.seen_cancel(uuid, text) to anon;

revoke execute on function public.staff_board(text) from public, authenticated;
grant execute on function public.staff_board(text) to anon;

revoke execute on function public.ticket_report(timestamptz, timestamptz, text) from public, authenticated;
grant execute on function public.ticket_report(timestamptz, timestamptz, text) to anon;