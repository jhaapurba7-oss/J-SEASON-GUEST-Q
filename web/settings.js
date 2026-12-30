(() => {
  const nav = document.querySelector('.ops-nav');
  const app = document.querySelector('#app');
  const orders = document.querySelector('#orders');
  if (!nav || !app || !orders) return;

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'alt';
  button.textContent = 'Settings';
  button.dataset.settings = 'true';
  nav.append(button);

  const panel = document.createElement('section');
  panel.id = 'receiver-settings';
  panel.className = 'workspace';
  panel.hidden = true;
  panel.innerHTML = `
    <div class="card">
      <h2>Restaurant settings</h2>
      <p class="muted">These settings are saved to the configured QRelia database.</p>
      <form id="receiver-settings-form">
        <label for="setting-hotel">Hotel / restaurant name</label>
        <input id="setting-hotel" maxlength="80" required>
        <label for="setting-phone">Restaurant phone</label>
        <input id="setting-phone" maxlength="80" required>
        <label class="inline-check"><input id="setting-accepting" type="checkbox" class="box"> Accept new guest orders</label>
        <label for="setting-late">Mark a new order late after (minutes)</label>
        <input id="setting-late" type="number" min="1" max="120" step="1" required>
        <button class="wide" type="submit">Save settings</button>
      </form>
      <p id="settings-status" class="msg" role="status" hidden></p>
    </div>
    <div class="card">
      <h2>Room master</h2>
      <p class="muted">Add rooms without changing existing room IDs or QR tokens. Deactivating a room stops its old QR from accepting orders.</p>
      <label for="setting-new-rooms">Add room numbers or ranges</label>
      <input id="setting-new-rooms" placeholder="e.g. 101, 102, 201-210">
      <button id="setting-add-rooms" type="button">Add rooms</button>
      <div id="setting-room-list"></div>
    </div>
    <div class="card" id="settings-menu-management">
      <h2>Menu catalogue settings</h2>
      <p class="muted">Manage the live guest menu from one database-backed catalogue. Add dishes, edit names and prices, change categories and availability, upload photos, restore archived items, or archive discontinued dishes. Changes publish to guest QR menus after saving.</p>
      <div id="settings-menu-summary" class="metric-grid" aria-live="polite">
        <div class="metric"><span>Active items</span><b>—</b></div>
        <div class="metric"><span>Sold out</span><b>—</b></div>
        <div class="metric"><span>Archived</span><b>—</b></div>
      </div>
      <button id="settings-open-menu-editor" type="button" class="wide">Open menu editor · Add / Edit / Archive</button>
      <p class="muted">The menu editor includes item code, English / Chinese name, category, NPR price, serving unit, description, dietary tags, allergens, display order, featured status and item photo. Full-menu import includes a preview before publishing.</p>
    </div>`;
  app.insertBefore(panel, orders);

  const searchWrap = document.createElement('div');
  searchWrap.className = 'card noprint';
  searchWrap.innerHTML = '<label for="order-search">Search live and recent orders</label><input id="order-search" type="search" placeholder="Order number, room, dish or note…"><p id="order-search-count" class="muted" aria-live="polite"></p>';
  app.insertBefore(searchWrap, orders);
  const orderSearch = searchWrap.querySelector('#order-search');
  const orderSearchCount = searchWrap.querySelector('#order-search-count');
  function filterOrders() {
    const term = orderSearch.value.trim().toLowerCase();
    const cards = [...orders.querySelectorAll('.kds-ticket')];
    let shown = 0;
    for (const card of cards) {
      const match = !term || card.textContent.toLowerCase().includes(term);
      card.hidden = !match;
      if (match) shown++;
    }
    orderSearchCount.textContent = term ? shown + ' matching ticket(s) of ' + cards.length : cards.length + ' ticket(s)';
  }
  orderSearch.addEventListener('input', filterOrders);
  new MutationObserver(filterOrders).observe(orders, { childList: true });

  const categoryInput = document.getElementById('cat');
  if (categoryInput) {
    const categoryList = document.createElement('datalist');
    categoryList.id = 'restroorder-category-suggestions';
    document.body.append(categoryList);
    categoryInput.setAttribute('list', categoryList.id);
    window.refreshCategorySuggestions = () => {
      const categories = [...new Set((board?.items || []).map(item => String(item.category || '').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
      categoryList.innerHTML = categories.map(value => '<option value="' + esc(value) + '"></option>').join('');
    };
  }

  const $s = id => document.getElementById(id);
  const status = message => {
    const el = $s('settings-status');
    el.textContent = message || '';
    el.hidden = !message;
  };
  const show = () => {
    searchWrap.hidden = true;
    for (const id of ['orders', 'qr', 'setup', 'reports']) {
      const el = document.getElementById(id);
      if (el) el.hidden = true;
    }
    panel.hidden = false;
    button.classList.remove('alt');
    load();
  };
  const hide = () => { panel.hidden = true; button.classList.add('alt'); };
  button.addEventListener('click', show);
  nav.addEventListener('click', event => {
    const target = event.target.closest('button');
    if (target !== button) { hide(); searchWrap.hidden = !target || target.id !== 'showorders'; }
  });

  let settingsLoading = false;
  async function load() {
    if (settingsLoading) return false;
    if (!receiverKey) {
      window.RESTROORDER_SETTINGS_LOADED = false;
      status('Receiver pairing is not available. Start the receiver first.');
      return false;
    }
    settingsLoading = true;
    status('Loading saved settings…');
    try {
      const data = await rpc('receiver_settings', { p_device_key: receiverKey });
      $s('setting-hotel').value = data.hotel_name || '';
      $s('setting-phone').value = data.restaurant_phone || '';
      $s('setting-accepting').checked = !!data.accepting_orders;
      $s('setting-late').value = Number(data.late_threshold_minutes || 3);
      window.RESTROORDER_LATE_THRESHOLD = Number(data.late_threshold_minutes || 3);
      drawRooms();
      drawMenuSummary();
      window.RESTROORDER_SETTINGS_LOADED = true;
      status('Settings loaded from the connected database.');
      return true;
    } catch (error) {
      window.RESTROORDER_SETTINGS_LOADED = false;
      window.RESTROORDER_LATE_THRESHOLD = 3;
      status('Could not load settings. Check the connection and receiver pairing.');
      return false;
    } finally {
      settingsLoading = false;
    }
  }

  function drawRooms() {
    // the universal QR is not a room and must not be switched off here
    const rooms = (board && Array.isArray(board.rooms) ? board.rooms : [])
      .filter(room => room.token !== '00000000-0000-4000-8000-000000000001')
      .sort((a, b) => String(a.number).localeCompare(String(b.number), undefined, { numeric: true }));
    $s('setting-room-list').innerHTML = '<h3>Active rooms (' + rooms.length + ')</h3>' +
      (rooms.length ? rooms.map(room => '<div class="row"><span>Room ' + esc(room.number) +
        '</span><button type="button" class="alt" data-remove-room="' + esc(room.id) +
        '" data-room-number="' + esc(room.number) + '">Deactivate</button></div>').join('') :
        '<p class="muted">No active rooms found.</p>');
  }

  function drawMenuSummary() {
    const items = Array.isArray(board?.items) ? board.items : [];
    const active = items.filter(item => item.is_listed !== false && !item.archived_at);
    const soldOut = active.filter(item => !item.available);
    const archived = items.filter(item => item.is_listed === false || !!item.archived_at);
    $s('settings-menu-summary').innerHTML =
      '<div class="metric"><span>Active items</span><b>' + active.length + '</b></div>' +
      '<div class="metric"><span>Sold out</span><b>' + soldOut.length + '</b></div>' +
      '<div class="metric"><span>Archived</span><b>' + archived.length + '</b></div>';
  }
  $s('settings-open-menu-editor').addEventListener('click', () => {
    panel.hidden = true;
    button.classList.add('alt');
    const menuButton = $s('showsetup');
    if (menuButton) menuButton.click();
    if (typeof drawSetup === 'function') drawSetup();
  });

  $s('receiver-settings-form').addEventListener('submit', async event => {
    event.preventDefault();
    const hotel = $s('setting-hotel').value.trim();
    const phone = $s('setting-phone').value.trim();
    const late = Number($s('setting-late').value);
    if (!hotel || !phone || !Number.isInteger(late) || late < 1 || late > 120) {
      status('Enter a hotel name, phone number and late threshold from 1 to 120 minutes.');
      return;
    }
    const submit = event.submitter;
    if (submit) submit.disabled = true;
    try {
      await rpc('save_receiver_settings', {
        p_hotel: hotel,
        p_phone: phone,
        p_accepting: $s('setting-accepting').checked,
        p_late_minutes: late,
        p_device_key: receiverKey
      });
      window.RESTROORDER_LATE_THRESHOLD = late;
      status('Settings saved to the connected database.');
      await refresh();
      drawRooms();
    } catch (error) {
      status('Settings were not saved. Check the connection and try again.');
    } finally {
      if (submit) submit.disabled = false;
    }
  });

  $s('setting-add-rooms').addEventListener('click', async event => {
    const input = $s('setting-new-rooms');
    const parts = input.value.split(',').map(value => value.trim()).filter(Boolean);
    const numbers = [];
    for (const part of parts) {
      const range = part.match(/^(\d+)\s*-\s*(\d+)$/);
      if (!range) { numbers.push(part); continue; }
      const first = Number(range[1]), last = Number(range[2]);
      if (last < first || last - first > 200) {
        status('Check room range ' + part + '. A range can contain at most 201 rooms.');
        return;
      }
      for (let value = first; value <= last; value++) numbers.push(String(value));
    }
    const unique = [...new Set(numbers)];
    if (!unique.length || unique.some(value => value.length > 40)) {
      status('Enter valid room numbers or ranges.');
      return;
    }
    const addButton = event.currentTarget; // currentTarget is cleared after the first await
    addButton.disabled = true;
    try {
      await rpc('add_rooms', { p_numbers: unique, p_device_key: receiverKey });
      input.value = '';
      await refresh();
      drawRooms();
      status(unique.length + ' room number(s) saved. Existing room QR identities were not changed.');
    } catch (error) {
      status('Rooms were not saved. Check the connection and try again.');
    } finally {
      addButton.disabled = false;
    }
  });

  $s('setting-room-list').addEventListener('click', async event => {
    const target = event.target.closest('[data-remove-room]');
    if (!target) return;
    const roomId = Number(target.dataset.removeRoom);
    const number = target.dataset.roomNumber;
    if (!confirm('Deactivate room ' + number + '? Its existing QR will stop accepting orders.')) return;
    target.disabled = true;
    try {
      await rpc('remove_room', { p_room_id: roomId, p_device_key: receiverKey });
      await refresh();
      drawRooms();
      status('Room ' + number + ' deactivated. Its QR token was not regenerated.');
    } catch (error) {
      target.disabled = false;
      status('Room was not deactivated. Check the connection and try again.');
    }
  });

  const originalRefresh = refresh;
  window.refresh = async function () {
    // Load the saved KDS threshold before the first board refresh can raise alerts.
    if (receiverKey && !window.RESTROORDER_SETTINGS_LOADED) await load();
    const result = await originalRefresh();
    if (result) {
      if (window.refreshCategorySuggestions) window.refreshCategorySuggestions();
      if (!window.RESTROORDER_SETTINGS_LOADED) await load();
      if (!panel.hidden) { drawRooms(); drawMenuSummary(); }
    }
    return result;
  };
  const appObserver = new MutationObserver(() => {
    if (!app.hidden && receiverKey && !window.RESTROORDER_SETTINGS_LOADED) load();
  });
  appObserver.observe(app, { attributes: true, attributeFilter: ['hidden'] });
})();