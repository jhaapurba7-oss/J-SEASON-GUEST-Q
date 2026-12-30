-- Rollback-only integration test for the RestroOrder KDS migration.
-- Run as a database owner AFTER the migration. It inserts one synthetic ticket and one
-- synthetic receiver, exercises transitions/report access, then rolls everything back.
begin;
select set_config('app.receiver_verified','true',true);
do $test$
declare
  test_room_id integer;
  test_order_id uuid;
  old_active_order_id uuid;
  original_created_at timestamptz;
  current_created_at timestamptz;
  current_status text;
  current_stage_at timestamptz;
  event_count integer;
  test_receiver_key text;
  report_data jsonb;
  universal_token uuid;
  guest_item_id integer;
  guest_item_price integer;
  guest_ref uuid;
  guest_order_id uuid;
  duplicate_order_id uuid;
  guest_result jsonb;
  bad_price_result jsonb;
  saved_lines_snapshot jsonb;
  saved_total_snapshot integer;
begin
  select id into test_room_id from public.rooms where active order by id limit 1;
  if test_room_id is null then raise exception 'KDS_TEST_NO_ACTIVE_ROOM'; end if;

  select qr_token into universal_token from public.rooms
    where number='Universal QR' and active;
  if universal_token is null then raise exception 'GUEST_TEST_UNIVERSAL_QR_MISSING'; end if;
  select id,price_paisa into guest_item_id,guest_item_price
    from public.items where available and is_listed order by id limit 1;
  if guest_item_id is null then raise exception 'GUEST_TEST_NO_AVAILABLE_MENU_ITEM'; end if;
  update public.settings set last_seen=now() where id=1;

  guest_ref:=extensions.gen_random_uuid();
  guest_result:=public.place_order(universal_token,guest_ref,
    jsonb_build_array(jsonb_build_object('id',guest_item_id,'qty',1)),
    'Synthetic guest-order rollback test',guest_item_price,'GUEST-QA-ROLLBACK');
  if coalesce((guest_result->>'ok')::boolean,false) is not true then
    raise exception 'GUEST_TEST_ORDER_CREATE_FAILED_%',guest_result;
  end if;
  guest_order_id:=(guest_result->>'order_id')::uuid;

  guest_result:=public.place_order(universal_token,guest_ref,
    jsonb_build_array(jsonb_build_object('id',guest_item_id,'qty',1)),
    'Synthetic guest-order rollback test',guest_item_price,'GUEST-QA-ROLLBACK');
  duplicate_order_id:=(guest_result->>'order_id')::uuid;
  if duplicate_order_id is distinct from guest_order_id then
    raise exception 'GUEST_TEST_IDEMPOTENCY_FAILED';
  end if;
  if (select count(*) from public.orders where client_ref=guest_ref) <> 1 then
    raise exception 'GUEST_TEST_DUPLICATE_ORDER_CREATED';
  end if;
  if public.get_order(guest_order_id,extensions.gen_random_uuid()) is not null then
    raise exception 'GUEST_TEST_ORDER_READ_NOT_PRIVATE';
  end if;
  if not public.cancel_order(guest_order_id,guest_ref) then
    raise exception 'GUEST_TEST_OWNER_CANCEL_FAILED';
  end if;
  if public.cancel_order(guest_order_id,guest_ref) then
    raise exception 'GUEST_TEST_DUPLICATE_CANCEL_ACCEPTED';
  end if;
  bad_price_result:=public.place_order(universal_token,extensions.gen_random_uuid(),
    jsonb_build_array(jsonb_build_object('id',guest_item_id,'qty',1)),
    'Invalid price must not save',guest_item_price+1,'GUEST-QA-ROLLBACK');
  if bad_price_result->>'code' <> 'CHANGED' then
    raise exception 'GUEST_TEST_SERVER_PRICE_VALIDATION_FAILED_%',bad_price_result;
  end if;

  -- A later staff catalogue edit must never rewrite an already accepted guest ticket.
  select lines,total into saved_lines_snapshot,saved_total_snapshot
    from public.orders where id=guest_order_id;
  update public.items set price_paisa=guest_item_price+777,name=name||' QA EDIT'
    where id=guest_item_id;
  if (select lines from public.orders where id=guest_order_id) is distinct from saved_lines_snapshot
     or (select total from public.orders where id=guest_order_id) is distinct from saved_total_snapshot then
    raise exception 'GUEST_TEST_MENU_EDIT_CHANGED_EXISTING_ORDER_SNAPSHOT';
  end if;

  insert into public.orders(room_id,room_number,client_ref,note,lines,total)
  values(test_room_id,'KDS-QA-ROLLBACK',extensions.gen_random_uuid(),
    'Synthetic rollback test only',
    '[{"name":"KDS QA ITEM","price":100,"qty":1,"item_code":"QA","uom":"EA"}]'::jsonb,100)
  returning id,created_at into test_order_id,original_created_at;

  -- Active tickets must remain on the KDS board even if they are older than 24 hours.
  insert into public.orders(room_id,room_number,client_ref,status,note,lines,total,created_at,status_updated_at)
  values(test_room_id,'KDS-OLD-ACTIVE-ROLLBACK',extensions.gen_random_uuid(),'preparing',
    'Synthetic old active ticket',
    '[{"name":"Old active QA item","price":100,"qty":1}]'::jsonb,100,
    now()-interval '25 hours',now()-interval '25 hours')
  returning id into old_active_order_id;
  if not (public.staff_board()->'orders' @> jsonb_build_array(jsonb_build_object('id',old_active_order_id))) then
    raise exception 'KDS_TEST_OLD_ACTIVE_TICKET_MISSING';
  end if;

  if public.answer_order(test_order_id,'preparing',null) then
    raise exception 'KDS_TEST_ALLOWED_SKIPPED_STAGE';
  end if;
  if not public.answer_order(test_order_id,'received',null) then
    raise exception 'KDS_TEST_ACCEPT_FAILED';
  end if;
  if public.answer_order(test_order_id,'received',null) then
    raise exception 'KDS_TEST_DUPLICATE_TRANSITION_ACCEPTED';
  end if;
  if not public.answer_order(test_order_id,'preparing',null) then
    raise exception 'KDS_TEST_PREPARING_FAILED';
  end if;
  if not public.answer_order(test_order_id,'received',null) then
    raise exception 'KDS_TEST_RECALL_TO_ACCEPTED_FAILED';
  end if;
  if not public.answer_order(test_order_id,'new',null) then
    raise exception 'KDS_TEST_RECALL_TO_ORDERS_FAILED';
  end if;
  if not public.answer_order(test_order_id,'received',null)
     or not public.answer_order(test_order_id,'preparing',null)
     or not public.answer_order(test_order_id,'ready',null)
     or not public.answer_order(test_order_id,'out_for_delivery',null)
     or not public.answer_order(test_order_id,'delivered',null) then
    raise exception 'KDS_TEST_FORWARD_LIFECYCLE_FAILED';
  end if;

  select status,status_updated_at,created_at
    into current_status,current_stage_at,current_created_at
    from public.orders where id=test_order_id;
  if current_status <> 'delivered' then raise exception 'KDS_TEST_FINAL_STATUS_MISMATCH'; end if;
  if current_stage_at is null then raise exception 'KDS_TEST_STAGE_TIMESTAMP_MISSING'; end if;
  if current_created_at is distinct from original_created_at then raise exception 'KDS_TEST_ORIGINAL_ORDER_TIME_CHANGED'; end if;

  select count(*) into event_count from public.order_status_events where order_id=test_order_id;
  if event_count <> 10 then raise exception 'KDS_TEST_AUDIT_EVENT_COUNT_%',event_count; end if;

  test_receiver_key:=encode(extensions.gen_random_bytes(32),'hex');
  insert into public.restaurant_devices(device_name,token_hash)
  values('KDS rollback test receiver',extensions.digest(convert_to(test_receiver_key,'UTF8'),'sha256'));

  report_data:=public.ticket_report(now()-interval '1 day',now()+interval '1 day',test_receiver_key);
  if not (report_data->'tickets' @> jsonb_build_array(jsonb_build_object('id',test_order_id))) then
    raise exception 'KDS_TEST_REPORT_MISSING_TICKET';
  end if;
  if coalesce((report_data->'summary'->>'completed')::integer,0) < 1 then
    raise exception 'KDS_TEST_REPORT_COMPLETED_COUNT_MISSING';
  end if;
end
$test$;
rollback;
