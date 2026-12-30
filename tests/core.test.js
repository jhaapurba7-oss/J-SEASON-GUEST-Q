'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const parseMenu = require('../web/csv.js');
const KDS = require('../web/kds-rules.js');
const MenuDrafts = require('../web/menu-drafts.js');
const RealtimeRecovery = require('../web/realtime-recovery.js');

test('staff Menu Studio initializes its draft store before using it', () => {
  const staff = fs.readFileSync('web/staff.js', 'utf8');
  const html = fs.readFileSync('web/staff.html', 'utf8');
  assert.match(staff, /const MENU_DRAFTS = window\.MENU_DRAFTS;/);
  assert.match(staff, /const menuDrafts = MENU_DRAFTS\.createStore\(\);/);
  assert.ok(html.indexOf('menu-drafts.js') >= 0);
  assert.ok(html.indexOf('menu-drafts.js') < html.indexOf('staff.js'));
});

test('production menu CSV has 82 unique coded items and required fields', () => {
  const { rows, errors } = parseMenu(fs.readFileSync('J season menu.csv', 'utf8'));
  assert.deepEqual(errors, []);
  assert.equal(rows.length, 82);
  assert.equal(new Set(rows.map(row => row.item_code)).size, 82);
  assert.ok(rows.every(row => row.item_code && row.uom && row.category && row.name && row.price > 0));
});

test('menu CSV export can be imported without losing item identity or prices', () => {
  const { rows } = parseMenu(fs.readFileSync('J season menu.csv', 'utf8'));
  const exported = parseMenu(parseMenu.menuCsv(rows));
  assert.deepEqual(exported.errors, []);
  assert.equal(exported.rows.length, rows.length);
  assert.deepEqual(exported.rows.map(x => [x.name,x.item_code,x.category,x.price,x.uom]),
    rows.map(x => [x.name,x.item_code,x.category,x.price,x.uom]));
});

test('menu catalogue metadata and archived state survive CSV export/import', () => {
  const items = [{
    name: 'QA Dumplings', item_code: 'QA-001', category: 'Chinese', price: 45000, uom: 'PLATE',
    description: 'Hand-folded dumplings', image_url: 'https://images.example.test/dumplings.webp',
    dietary_tags: ['Vegetarian'], allergens: ['Soy'], display_order: 3, is_featured: true,
    available: false, is_listed: false, archived_at: '2026-12-28T12:00:00Z'
  }];
  const parsed = parseMenu(parseMenu.menuCsv(items));
  assert.deepEqual(parsed.errors, []);
  assert.equal(parsed.rows.length, 1);
  assert.deepEqual(parsed.rows[0].dietary_tags, ['Vegetarian']);
  assert.deepEqual(parsed.rows[0].allergens, ['Soy']);
  assert.equal(parsed.rows[0].description, 'Hand-folded dumplings');
  assert.equal(parsed.rows[0].image_url, 'https://images.example.test/dumplings.webp');
  assert.equal(parsed.rows[0].catalogue_status, 'Archived');
  assert.equal(parsed.rows[0].available, false);
  assert.equal(parsed.rows[0].is_featured, true);
});

test('legacy CSV import leaves absent menu metadata unspecified', () => {
  const parsed = parseMenu('Category,Item,Price\r\nDrinks,Milk tea,150\r\n');
  assert.deepEqual(parsed.errors, []);
  assert.equal(parsed.rows[0].description, null);
  assert.equal(parsed.rows[0].image_url, null);
  assert.equal(parsed.rows[0].dietary_tags, null);
  assert.equal(parsed.rows[0].allergens, null);
});

test('KDS status progression is explicit and does not permit skipping stages', () => {
  assert.deepEqual(KDS.ACTIVE_STATUSES, ['new','received','preparing','ready','out_for_delivery']);
  assert.equal(KDS.next('new').status, 'received');
  assert.equal(KDS.next('received').status, 'preparing');
  assert.equal(KDS.next('received').label, 'Send to Kitchen');
  assert.equal(KDS.STAGES.find(stage => stage.status === 'received').title, 'Accepted by Receiver');
  assert.equal(KDS.STAGES.find(stage => stage.status === 'preparing').title, 'Kitchen');
  assert.equal(KDS.next('preparing').status, 'ready');
  assert.equal(KDS.next('ready').status, 'out_for_delivery');
  assert.equal(KDS.next('out_for_delivery').status, 'delivered');
  assert.equal(KDS.next('delivered'), null);
  assert.equal(KDS.next('rejected'), null);
  assert.equal(KDS.previous('preparing').status, 'received');
  assert.equal(KDS.previous('out_for_delivery').status, 'ready');
  assert.equal(KDS.previous('new'), null);
});

test('guest order retries reuse the same client reference and submitted snapshot', () => {
  const guest = fs.readFileSync('web/guest.js', 'utf8');
  assert.match(guest, /pending = pending \|\|/);
  assert.match(guest, /p_client_ref: ref/);
  assert.match(guest, /p_expected: pending\.total/);
  assert.match(guest, /p_lines: pending\.lines/);
  assert.match(guest, /get_order', \{ p_order_id: sent, p_client_ref: ref \}/);
  assert.match(guest, /cancel_order', \{ p_order_id: sent, p_client_ref: ref \}/);
});

test('rollback KDS integration test covers idempotency, validation and full ticket lifecycle', () => {
  const sql = fs.readFileSync('tests/kds-lifecycle.sql', 'utf8');
  for (const marker of [
    'GUEST_TEST_IDEMPOTENCY_FAILED',
    'GUEST_TEST_DUPLICATE_ORDER_CREATED',
    'GUEST_TEST_SERVER_PRICE_VALIDATION_FAILED',
    'GUEST_TEST_MENU_EDIT_CHANGED_EXISTING_ORDER_SNAPSHOT',
    'KDS_TEST_ALLOWED_SKIPPED_STAGE',
    'KDS_TEST_DUPLICATE_TRANSITION_ACCEPTED',
    'KDS_TEST_RECALL_TO_ACCEPTED_FAILED',
    'KDS_TEST_FORWARD_LIFECYCLE_FAILED',
    'KDS_TEST_AUDIT_EVENT_COUNT'
  ]) assert.ok(sql.includes(marker), 'missing integration assertion: ' + marker);
});

test('KDS timers are stable, monotonic and formatted for tickets', () => {
  assert.equal(KDS.elapsedSeconds('2026-12-28T00:00:00Z', Date.parse('2026-12-28T00:01:02Z')), 62);
  assert.equal(KDS.formatDuration(62), '01:02');
  assert.equal(KDS.formatDuration(3605), '01:00:05');
  assert.equal(KDS.elapsedSeconds('invalid', Date.now()), 0);
  assert.equal(KDS.elapsedSeconds(Date.now()+5000, Date.now()), 0);
});

test('staff board and migration retain receiver-gated ticket reporting', () => {
  const staff = fs.readFileSync('web/staff.js', 'utf8');
  const migration = fs.readFileSync('tests/fixtures/premium_operations.sql', 'utf8');
  assert.match(staff, /p_device_key: receiverKey/);
  assert.match(migration, /verify_receiver\(p_device_key\)/);
  assert.match(migration, /out_for_delivery/);
  assert.match(migration, /order_status_events/);
});

const CartSnapshot = require('../web/cart-snapshot.js');

test('guest cart keeps the selected price when staff changes the live menu', () => {
  const cart = { '7': 2 };
  const snapshots = { '7': CartSnapshot.capture({ id: 7, name: 'Tea', price: 15000, category: 'Drinks' }) };
  const changedMenu = [{ id: 7, name: 'Tea', price: 18000, category: 'Drinks', available: true }];
  assert.equal(CartSnapshot.total(cart, snapshots), 30000);
  assert.equal(CartSnapshot.changes(cart, snapshots, changedMenu)[0].type, 'changed');
  snapshots['7'] = CartSnapshot.capture(changedMenu[0]); // guest explicitly accepts the new price
  assert.equal(CartSnapshot.total(cart, snapshots), 36000);
  assert.deepEqual(CartSnapshot.changes(cart, snapshots, changedMenu), []);
});

test('guest cart preserves its amount and requires removal when an item is unavailable', () => {
  const cart = { '8': 1 };
  const snapshots = { '8': CartSnapshot.capture({ id: 8, name: 'Noodles', price: 42500 }) };
  assert.equal(CartSnapshot.total(cart, snapshots), 42500);
  assert.equal(CartSnapshot.changes(cart, snapshots, [{ id: 8, name: 'Noodles', price: 42500, available: false }])[0].type, 'unavailable');
});

test('legacy guest cart snapshots are filled once from the current menu', () => {
  const cart = { '9': 1 }, snapshots = {};
  CartSnapshot.restoreMissing(cart, snapshots, [{ id: 9, name: 'Soup', price: 22000, available: true }]);
  assert.equal(snapshots['9'].price, 22000);
  CartSnapshot.restoreMissing(cart, snapshots, [{ id: 9, name: 'Soup', price: 25000, available: true }]);
  assert.equal(snapshots['9'].price, 22000);
});

test('existing receiver pairing is preserved during reconnect and cannot be replaced by the normal form', () => {
  const staff = fs.readFileSync('web/staff.js', 'utf8');
  assert.match(staff, /const typedCode = \$\('receiver-key'\)\.value\.trim\(\)/);
  assert.match(staff, /let candidate = receiverKey \|\| typedCode/);
  assert.match(staff, /if \(!receiverKey\) \{/);
  assert.match(staff, /localStorage\.setItem\('restroorder\.receiverKey', receiverKey\)/);
  assert.doesNotMatch(staff, /localStorage\.removeItem\('restroorder\.receiverKey'\)/);
  assert.match(staff, /if \(receiverKey\) \{\s*\$\('login'\)\.hidden = true;\s*\$\('live'\)\.textContent = 'Reconnecting to Supabase…';\s*connectReceiver\(\);/);
  assert.match(staff, /pair_receiver/); // first-time setup remains available on an unpaired PC
});

test('staff menu changes distinguish a saved mutation from a failed refresh', () => {
  const staff = fs.readFileSync('web/staff.js', 'utf8');
  assert.match(staff, /const synced = await refresh\(\)/);
  assert.match(staff, /Saved on the server, but this screen could not refresh/);
});

test('printed universal QR and local receiver pairing remain stable across app updates', () => {
  const staff = fs.readFileSync('web/staff.js', 'utf8');
  const guest = fs.readFileSync('web/guest.js', 'utf8');
  const common = fs.readFileSync('web/common.js', 'utf8');
  assert.match(staff, /00000000-0000-4000-8000-000000000001/);
  assert.match(staff, /restroorder\.receiverKey/);
  assert.match(guest, /get\('t'\)/);
  assert.match(common, /register\('sw\.js'\)/);
});

test('Windows replacement install keeps the receiver origin stable and refuses a stale server', () => {
  const start = fs.readFileSync('Start on Windows.bat', 'utf8');
  assert.match(start, /config\.js/);
  assert.match(start, /localhost:8000\/staff\.html/);
  assert.match(start, /netstat/);
  assert.match(start, /Port 8000 is already in use/);
  assert.match(start, /Do not clear browser data or re-pair/);
  assert.match(start, /powercfg \/change standby-timeout-ac 0/);
  assert.match(start, /powercfg \/change hibernate-timeout-ac 0/);
  assert.match(start, /Locking Windows is OK/);
  assert.match(start, /closing it stops the local receiver server/);
});



test('RPC permission migration keeps anon guest/receiver access and removes PUBLIC/authenticated grants', () => {
  const migration = fs.readFileSync('supabase/migrations-reference/20261228100944_restrict_rpc_execution_to_anon.sql', 'utf8').toLowerCase();
  const signatures = [
    'add_rooms(text[], text)', 'answer_order(uuid, text, text, text)', 'cancel_order(uuid, uuid)',
    'clear_menu(text)', 'get_menu(uuid)', 'get_order(uuid, uuid)', 'import_menu(jsonb, boolean, text)',
    'pair_receiver(text)', 'place_order(uuid, uuid, jsonb, text, integer, text)', 'remove_item(integer, text)',
    'remove_room(integer, text)', 'save_item(integer, text, text, integer, boolean, text)',
    'save_menu_item(integer, text, text, integer, boolean, text, text, text, text, text[], text[], integer, boolean, text)',
    'seen_cancel(uuid, text)', 'staff_board(text)', 'ticket_report(timestamptz, timestamptz, text)'
  ];
  for (const signature of signatures) {
    assert.ok(migration.includes('revoke execute on function public.' + signature + ' from public, authenticated;'), 'missing revoke for ' + signature);
    assert.ok(migration.includes('grant execute on function public.' + signature + ' to anon;'), 'missing anon grant for ' + signature);
  }
  assert.ok(!migration.includes('to authenticated;'), 'migration must not grant RPC execution to authenticated');
});


test('receiver settings migration is additive and receiver-key protected', () => {
  const migration = fs.readFileSync('supabase/migrations-reference/20261228082249_receiver_settings_controls.sql', 'utf8').toLowerCase();
  assert.match(migration, /add column if not exists late_threshold_minutes/);
  assert.match(migration, /perform public\.verify_receiver\(p_device_key\)/);
  assert.match(migration, /grant execute on function public\.receiver_settings\(text\) to anon/);
  assert.match(migration, /grant execute on function public\.save_receiver_settings\(text,text,boolean,integer,text\) to anon/);
  assert.match(migration, /revoke all on function public\.save_receiver_settings/);
  assert.doesNotMatch(migration, /drop table|truncate table|delete from public\.rooms|update public\.rooms/);
});

test('guest ordering honours live pause state and preserves recent order status locally', () => {
  const guest = fs.readFileSync('web/guest.js', 'utf8');
  assert.match(guest, /menu\.paused/);
  assert.match(guest, /!!menu\.paused/);
  assert.match(guest, /Ordering is temporarily paused by the restaurant/);
  assert.match(guest, /history: orderHistory/);
  assert.match(guest, /Last checked:/);
  assert.match(guest, /guest-location-suggestions/);
  assert.match(guest, /This room number is not in the current room list/);
});

test('receiver settings controls are loaded and use existing receiver RPCs', () => {
  const html = fs.readFileSync('web/staff.html', 'utf8');
  const settings = fs.readFileSync('web/settings.js', 'utf8');
  const staff = fs.readFileSync('web/staff.js', 'utf8');
  assert.match(html, /settings\.js/);
  assert.match(settings, /receiver_settings/);
  assert.match(settings, /save_receiver_settings/);
  assert.match(settings, /add_rooms/);
  assert.match(settings, /remove_room/);
  assert.match(settings, /order-search/);
  assert.match(settings, /refreshCategorySuggestions/);
  assert.match(staff, /RESTROORDER_LATE_THRESHOLD/);
});


test('order RPC rejects new orders while ordering is paused and keeps idempotent retries safe', () => {
  const migration = fs.readFileSync('supabase/migrations-reference/20261228082956_pause_order_rpc.sql', 'utf8');
  assert.match(migration, /accepting_orders from public\.settings/);
  assert.match(migration, /"code":"PAUSED"/);
  assert.ok(migration.indexOf('where client_ref = p_client_ref') < migration.indexOf('code":"PAUSED"'),
    'an already accepted idempotent retry must still return its existing order');
  assert.match(migration, /security definer/i);
});


test('guest and staff use shared Supabase Realtime recovery with polling fallback', () => {
  const guest = fs.readFileSync('web/guest.js', 'utf8');
  const staff = fs.readFileSync('web/staff.js', 'utf8');
  const recovery = fs.readFileSync('web/realtime-recovery.js', 'utf8');
  assert.match(guest, /RealtimeRecovery\.create/);
  assert.match(staff, /RealtimeRecovery\.create/);
  assert.ok(recovery.includes("'postgres_changes'"));
  assert.ok(guest.includes('setInterval(track, 15000)'));
  assert.ok(guest.includes('setInterval(refreshMenu, 15000)'));
  assert.ok(staff.includes('setInterval(refresh, 15000)'));
});

test('staff KDS does not redraw unchanged tickets during background refresh', () => {
  const staff = fs.readFileSync('web/staff.js', 'utf8');
  assert.ok(staff.includes('const ordersChanged = ordersSignature'));
  assert.ok(staff.includes('if (ordersChanged) draw();'));
  assert.ok(staff.includes('lastItemsSignature'));
  assert.ok(staff.includes('window.scrollTo(scrollX, scrollY)'));
  assert.ok(staff.includes('setupRefreshPending'));
});

test('Realtime change-signal migration exposes only non-sensitive change metadata', () => {
  const migration = fs.readFileSync('supabase/migrations-reference/20261228120000_realtime_change_signal.sql', 'utf8').toLowerCase();
  assert.ok(migration.includes('create table if not exists public.app_change_events'));
  assert.ok(migration.includes('alter publication supabase_realtime add table public.app_change_events'));
  assert.ok(migration.includes('grant select on table public.app_change_events to anon'));
  assert.ok(migration.includes('for select to anon using (true)'));
  assert.ok(migration.includes('update of hotel_name, restaurant_phone, accepting_orders, late_threshold_minutes'));
  assert.ok(!migration.includes('grant select on table public.items to anon'));
});

test('all browser application scripts parse before release', () => {
  for (const file of [
    'web/config.js', 'web/common.js', 'web/qrcode.js', 'web/csv.js',
    'web/kds-rules.js', 'web/menu-drafts.js', 'web/reconnect-policy.js', 'web/realtime-recovery.js', 'web/staff.js', 'web/settings.js', 'web/guest.js'
  ]) {
    assert.doesNotThrow(() => new Function(fs.readFileSync(file, 'utf8')), file + ' must parse');
  }
});

test('staff loads saved late threshold before first KDS board alert', () => {
  const settings = fs.readFileSync('web/settings.js', 'utf8');
  assert.ok(settings.indexOf('await load();') < settings.indexOf('const result = await originalRefresh();'));
});

test('Menu Studio drafts survive redraws after focus leaves an edited field', () => {
  const makeRow = () => {
    const fields = {
      '.item-name': { value: 'Original item' },
      '.item-category': { value: 'Mains' },
      '.item-code': { value: 'ITEM-1' },
      '.item-uom': { value: 'PLATE' },
      '.price': { value: '450.00' },
      '.item-order': { value: '2' },
      '.item-description': { value: 'Original description' },
      '.item-dietary': { value: 'Vegetarian' },
      '.item-allergens': { value: 'Soy' },
      '.item-featured': { checked: false },
      '.item-available': { checked: true }
    };
    return { querySelector: selector => fields[selector] || null, fields };
  };
  const store = MenuDrafts.createStore();
  const edited = makeRow();
  edited.fields['.price'].value = '525.00';
  edited.fields['.item-name'].value = 'Updated item';
  edited.fields['.item-featured'].checked = true;
  store.capture(42, edited);

  // Simulate the DOM being rebuilt after a receiver refresh and focus having moved away.
  const rebuilt = makeRow();
  assert.equal(store.apply(42, rebuilt), true);
  assert.equal(rebuilt.fields['.price'].value, '525.00');
  assert.equal(rebuilt.fields['.item-name'].value, 'Updated item');
  assert.equal(rebuilt.fields['.item-featured'].checked, true);
  assert.equal(store.size, 1);

  store.clear(42);
  const fromServer = makeRow();
  assert.equal(store.apply(42, fromServer), false);
  assert.equal(fromServer.fields['.price'].value, '450.00');
  assert.equal(store.size, 0);
});

test('Menu Studio draft store keeps separate edits for different menu items', () => {
  const row = price => ({ querySelector: selector => selector === '.price' ? { value: price } : null });
  const store = MenuDrafts.createStore();
  store.capture(1, row('100.00'));
  store.capture(2, row('250.00'));
  assert.equal(store.apply(1, row('0')), true);
  const one = { querySelector: selector => selector === '.price' ? priceOne : null };
  const priceOne = { value: '0' };
  store.apply(1, one);
  assert.equal(priceOne.value, '100.00');
  const priceTwo = { value: '0' };
  store.apply(2, { querySelector: selector => selector === '.price' ? priceTwo : null });
  assert.equal(priceTwo.value, '250.00');
  assert.equal(store.size, 2);
});


test('Menu Studio drafts persist across store recreation and clear only after explicit discard/save', () => {
  const values = new Map();
  const storage = {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); },
    removeItem(key) { values.delete(key); }
  };
  const key = 'qrelia.menuDrafts.test';
  const makeRow = (price, name) => ({
    querySelector(selector) {
      if (selector === '.price') return this.price;
      if (selector === '.item-name') return this.name;
      return null;
    },
    price: { value: price },
    name: { value: name }
  });

  const firstSession = MenuDrafts.createStore({ storage, storageKey: key });
  firstSession.capture(73, makeRow('725.00', 'Edited dumplings'));
  assert.equal(firstSession.size, 1);

  // A fresh store represents a full page reload; the unsaved values must return.
  const afterReload = MenuDrafts.createStore({ storage, storageKey: key });
  const rebuilt = makeRow('450.00', 'Server value');
  assert.equal(afterReload.apply(73, rebuilt), true);
  assert.equal(rebuilt.price.value, '725.00');
  assert.equal(rebuilt.name.value, 'Edited dumplings');

  assert.equal(afterReload.clear(73), true);
  assert.equal(values.has(key), false);
  const afterSave = MenuDrafts.createStore({ storage, storageKey: key });
  assert.equal(afterSave.size, 0);
  assert.equal(afterSave.apply(73, makeRow('450.00', 'Server value')), false);
});

test('Menu Studio remains usable when browser storage is unavailable or malformed', () => {
  const brokenStorage = {
    getItem() { throw new Error('storage blocked'); },
    setItem() { throw new Error('quota exceeded'); },
    removeItem() { throw new Error('storage blocked'); }
  };
  const store = MenuDrafts.createStore({ storage: brokenStorage, storageKey: 'qrelia.menuDrafts.test' });
  const row = { querySelector: selector => selector === '.price' ? { value: '99.00' } : null };
  assert.doesNotThrow(() => store.capture(1, row));
  assert.equal(store.has(1), true);
  const target = { querySelector: selector => selector === '.price' ? price : null };
  const price = { value: '0.00' };
  assert.doesNotThrow(() => store.apply(1, target));
  assert.equal(price.value, '99.00');
  assert.doesNotThrow(() => store.clear(1));
  assert.equal(store.size, 0);
});

const ReconnectPolicy = require('../web/reconnect-policy.js');

test('receiver reconnect backoff is bounded, monotonic and recovers quickly', () => {
  assert.deepEqual([0,1,2,3,4,5,99].map(ReconnectPolicy.delay),
    [2000,4000,8000,16000,30000,30000,30000]);
  assert.equal(ReconnectPolicy.delay(-10), 2000);
  assert.equal(ReconnectPolicy.delay('invalid'), 2000);
});

test('receiver reconnect policy is included in offline app cache and release validation', () => {
  const sw = fs.readFileSync('web/sw.js', 'utf8');
  const html = fs.readFileSync('web/staff.html', 'utf8');
  const workflow = fs.readFileSync('.github/workflows/ci.yml', 'utf8');
  assert.match(sw, /reconnect-policy\.js/);
  assert.match(sw, /qr-order-v22-service/);
  assert.ok(html.indexOf('reconnect-policy.js') < html.indexOf('staff.js'));
  assert.match(workflow, /web\/reconnect-policy\.js/);
});

test('saved receiver automatically retries after startup failure and on online/visibility recovery', () => {
  const staff = fs.readFileSync('web/staff.js', 'utf8');
  assert.match(staff, /async function connectReceiver/);
  assert.match(staff, /RECONNECT\.delay\(reconnectAttempt\+\+\)/);
  assert.match(staff, /reconnectTimer = setTimeout\(\(\) =>/);
  assert.match(staff, /else connectReceiver\(\)/);
  assert.match(staff, /if \(receiverKey\) \{\s*\$\('login'\)\.hidden = true;\s*\$\('live'\)\.textContent = 'Reconnecting to Supabase…';\s*connectReceiver\(\);/);
  assert.match(staff, /localStorage\.setItem\('restroorder\.receiverKey', receiverKey\)/);
  assert.match(staff, /startRealtime\(\)/);
});

test('guest logo fallback and offline cache do not reference a missing logo asset', () => {
  const html = fs.readFileSync('web/index.html', 'utf8');
  const sw = fs.readFileSync('web/sw.js', 'utf8');
  assert.match(html, /onerror="this\.remove\(\)"/);
  assert.doesNotMatch(html, /this\.src='logo\.png'/);
  assert.doesNotMatch(sw, /logo\.png/);
});

test('Realtime subscriptions recover after channel errors and ignore stale channel callbacks', async () => {
  const jobs = new Map();
  const removed = [];
  const channels = [];
  let nextJob = 0;
  const client = {
    channel(name) {
      const channel = {
        name,
        on(event, filter, callback) { this.onChange = callback; return this; },
        subscribe(callback) { this.onStatus = callback; return this; }
      };
      channels.push(channel);
      return channel;
    },
    removeChannel(channel) { removed.push(channel); return Promise.resolve('ok'); }
  };
  const setTimer = (callback, ms) => { const id = ++nextJob; jobs.set(id, { callback, ms }); return id; };
  const clearTimer = id => jobs.delete(id);
  const runNextTimer = () => { const entry = jobs.entries().next().value; if (!entry) throw new Error('No retry timer was scheduled'); jobs.delete(entry[0]); entry[1].callback(); return entry[1]; };
  const states = [], events = [];
  const recovery = RealtimeRecovery.create({
    client,
    channelName: 'test-realtime-recovery',
    retryDelay: attempt => [2000, 4000, 8000][Math.min(attempt, 2)],
    setTimeout: setTimer,
    clearTimeout: clearTimer,
    onStatus: (connected, status) => states.push([connected, status]),
    onChange: payload => events.push(payload.new.topic)
  });

  recovery.start();
  assert.equal(channels.length, 1);
  channels[0].onStatus('CHANNEL_ERROR');
  assert.equal([...jobs.values()][0].ms, 2000);
  runNextTimer();
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(channels.length, 2);
  assert.deepEqual(removed, [channels[0]]);

  channels[1].onStatus('SUBSCRIBED');
  assert.equal(recovery.isConnected(), true);
  channels[1].onChange({ new: { topic: 'menu' } });
  assert.deepEqual(events, ['menu']);

  recovery.reconnect();
  assert.equal([...jobs.values()][0].ms, 0);
  runNextTimer();
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(channels.length, 3);

  // A late callback from a replaced channel must not overwrite current state.
  channels[1].onStatus('CLOSED');
  assert.equal(recovery.isConnected(), false);
  channels[2].onStatus('SUBSCRIBED');
  assert.equal(recovery.isConnected(), true);
  await recovery.stop();
  assert.equal(recovery.isConnected(), false);
});

test('Menu CSV export accepts both live Realtime and polling-fallback connected states', () => {
  const staff = fs.readFileSync('web/staff.js', 'utf8');
  assert.match(staff, /startsWith\('Connected'\)/);
  assert.doesNotMatch(staff, /textContent !== 'Connected'/);
});

test('guest and staff attach the shared Realtime recovery module before app startup', () => {
  const guestHtml = fs.readFileSync('web/index.html', 'utf8');
  const staffHtml = fs.readFileSync('web/staff.html', 'utf8');
  const sw = fs.readFileSync('web/sw.js', 'utf8');
  const guest = fs.readFileSync('web/guest.js', 'utf8');
  const staff = fs.readFileSync('web/staff.js', 'utf8');
  assert.ok(guestHtml.indexOf('realtime-recovery.js') < guestHtml.indexOf('guest.js'));
  assert.ok(staffHtml.indexOf('realtime-recovery.js') < staffHtml.indexOf('staff.js'));
  assert.match(sw, /realtime-recovery\.js/);
  assert.match(sw, /qr-order-v22-service/);
  assert.match(guest, /guestRealtimeConnected = false/);
  assert.match(staff, /realtimeConnected = false/);
});

test('browser configuration fails closed instead of silently targeting the production Supabase project', () => {
  const common = fs.readFileSync('web/common.js', 'utf8');
  assert.match(common, /const supplied = window\.CONFIG \|\| \{\}/);
  assert.match(common, /url: String\(supplied\.url \|\| ''\)/);
  assert.match(common, /key: String\(supplied\.key \|\| ''\)/);
  assert.doesNotMatch(common, /umwlxbmgsbyvduttfqqr\.supabase\.co/);
  assert.doesNotMatch(common, /sb_publishable_75hyg6Yb5uXPDsRPtUmejg_V7OK1K-N/);
  assert.match(common, /Supabase setup is incomplete/);
  assert.match(common, /secret\/service-role key must never be used in the browser/);
});


test('guest premium preferences persist and remain inside the existing kitchen note RPC contract', () => {
  const guest = fs.readFileSync('web/guest.js', 'utf8');
  assert.match(guest, /data-guest-request/);
  assert.match(guest, /guest-spice/);
  assert.match(guest, /guest-occasion/);
  assert.match(guest, /guest-allergy/);
  assert.match(guest, /guest-custom-request/);
  assert.match(guest, /request: \[\.\.\.document\.querySelectorAll\('\[data-guest-request\]:checked'\)\]/);
  assert.match(guest, /Allergy\/dietary: /);
  assert.match(guest, /const add = value =>/);
  assert.match(guest, /return parts\.join\(' \| '\);/);
  assert.match(guest, /p_note: pending\.note/);
  assert.match(guest, /p_lines: pending\.lines/);
  assert.match(guest, /p_expected: pending\.total/);
  assert.match(guest, /shared kitchen/);
});

test('guest keeps tracking and can cancel an order left behind by Order more', () => {
  const guest = fs.readFileSync('web/guest.js', 'utf8');
  assert.match(guest, /async function trackEarlier\(\)/);
  assert.match(guest, /data-cancel-earlier/);
});

test('room add button is captured before awaiting, and the universal QR is not listed as a room', () => {
  const settings = fs.readFileSync('web/settings.js', 'utf8');
  assert.doesNotMatch(settings, /event\.currentTarget\.disabled/);
  assert.match(settings, /room\.token !== '00000000-0000-4000-8000-000000000001'/);
  assert.match(settings, /window\.RESTROORDER_LATE_THRESHOLD = late;/);
});
