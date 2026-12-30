-- Add covering indexes for audited device references and order-to-room lookups.
create index if not exists menu_item_audit_actor_device_id_idx on public.menu_item_audit(actor_device_id);
create index if not exists order_status_events_actor_device_id_idx on public.order_status_events(actor_device_id);
create index if not exists orders_room_id_idx on public.orders(room_id);
