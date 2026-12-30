let waiting = 0, board = { orders: [], rooms: [], items: [] }, audio, timers, busy;
let reconnectTimer = null, reconnectAttempt = 0, receiverConnecting = false;
const RECONNECT = window.RECONNECT_POLICY;
let receiverKey = localStorage.getItem('restroorder.receiverKey') || '';
const KDS = window.KDS_RULES;
const MENU_DRAFTS = window.MENU_DRAFTS;
const menuDrafts = MENU_DRAFTS.createStore();
let chimeEnabled = localStorage.getItem('restroorder.chime') !== 'false';
// each alert has its own sound: new order, late order (faster, higher), cancellation (falling)
const TONES = { new: [880, 880, 880], late: [1200, 1200, 1200, 1200, 1200], cancel: [660, 500, 350], test: [880, 660, 880] };
function beep(kind = 'new', force = false) {
  if (!audio || (!chimeEnabled && !force)) return; audio.resume().catch(() => {});
  TONES[kind].forEach((f, i) => { const o = audio.createOscillator(), g = audio.createGain(), at = audio.currentTime + i * (kind === 'late' ? .16 : .25); o.frequency.value = f; g.gain.value = .5;
    o.connect(g).connect(audio.destination); o.start(at); o.stop(at + (kind === 'late' ? .1 : .18)); });
}
const waitedMin = o => Math.floor((Date.now() - new Date(o.at)) / 60000);
const isLate = o => o.status === 'new' && waitedMin(o) >= (Number(window.RESTROORDER_LATE_THRESHOLD) || 3);
const isCancel = o => o.status === 'cancelled' && !o.seen;
let tick = 0, rejecting;
let lastOrdersSignature = '', lastItemsSignature = '';
let setupRefreshPending = false, refreshQueued = false;
let realtimeRecovery = null, realtimeConnected = false, realtimeDebounce = null;
const ordersSignature = rows => JSON.stringify(rows || []);
const itemsSignature = rows => JSON.stringify(rows || []);
// repeats until every order is answered and every cancellation is marked seen
let lateShown = '';
function alarm() {
  // a ticket turns late with no database change, so redraw and notify here
  const late = board.orders.filter(isLate).map(o => o.id).join();
  if (late !== lateShown) { lateShown = late; draw(); notify(); }
  const due = [];
  if (board.orders.some(isCancel)) due.push('cancel');
  if (board.orders.some(isLate)) due.push('late'); else if (board.orders.some(o => o.status === 'new')) due.push('new');
  if (due.length) beep(due[tick++ % due.length]);
}
async function awake() { try { await navigator.wakeLock.request('screen'); } catch {} }
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  if (timers) { awake(); refresh(); if (!realtimeConnected && realtimeRecovery) realtimeRecovery.reconnect(); }
  else if (receiverKey) connectReceiver();
});
const WHY_NOT = ['Item finished', 'Kitchen closed', 'Please call us'];
const actions = o => {
  if (isCancel(o)) return `<button data-seen="${o.id}">Acknowledge cancellation</button>`;
  if (o.status === 'rejected' || o.status === 'cancelled' || o.status === 'delivered') return `<span class="muted">${{ rejected: 'Rejected', cancelled: 'Cancelled by guest', delivered: 'Delivered ✓' }[o.status]}${o.reason ? ': ' + esc(o.reason) : ''}</span>`;
  if (rejecting === o.id) return `<p>Why reject?</p>${WHY_NOT.map(w => `<button class="alt" data-o="${o.id}" data-s="rejected" data-why="${w}">${w}</button> `).join('')}<button data-back>Back</button>`;
  const next = KDS.next(o.status), previous = KDS.previous(o.status);
  return (next ? `<button data-o="${o.id}" data-s="${next.status}">${next.label}</button>` : '') +
    (previous ? ` <button class="alt" data-o="${o.id}" data-s="${previous.status}" data-recall="true">Recall</button>` : '') +
    (o.status === 'new' ? ` <button class="alt" data-reject="${o.id}">Reject</button>` : '');
};
const card = o => {
  const stageAt = o.status_at || o.at;
  const stageSeconds = KDS.elapsedSeconds(stageAt);
  return `<article class="card kds-ticket ${isCancel(o) ? 'gone' : isLate(o) ? 'new late' : o.status === 'new' ? 'new' : ''}">
    ${isCancel(o) ? '<p class="flag">CANCELLED — DO NOT PREPARE</p>' : isLate(o) ? `<p class="flag">Waiting ${waitedMin(o)} min — PRIORITY</p>` : ''}
    <div class="ticket-head"><div><h3 class="room">Location: ${esc(o.room)}</h3><strong>Order #${esc(o.number)}</strong></div>
      <div class="ticket-times"><span>${new Date(o.at).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}</span><b data-timer data-start="${new Date(stageAt).getTime()}">${KDS.formatDuration(stageSeconds)}</b><small>In this stage</small></div></div>
    <p class="ticket-elapsed">Order age: <b data-timer data-start="${new Date(o.at).getTime()}">${KDS.formatDuration(KDS.elapsedSeconds(o.at))}</b></p>
    <ul class="ticket-lines">${o.lines.map(l => `<li><b class="qty">${esc(l.qty)} ×</b> <span>${esc(l.name)}</span>${l.item_code ? `<small>Code ${esc(l.item_code)}</small>` : ''}</li>`).join('')}</ul>
    ${o.note ? `<p class="kitchen-note"><b>Kitchen note:</b> ${esc(o.note)}</p>` : ''}
    <div class="ticket-actions"><button class="alt" data-kot="${o.id}">Print / Reprint KOT</button> ${actions(o)}</div>
  </article>`;
};
function printKot(o) {
  const w = window.open('', '_blank', 'width=420,height=720');
  if (!w) return say('Printing was blocked. Allow pop-ups for the restaurant dashboard, then use Print / Reprint KOT again.');
  const lines = (o.lines || []).map(l =>
    '<tr><td class="qty">' + esc(l.qty) + ' ×</td><td><b>' + esc(l.name) + '</b>' +
    (l.item_code || l.uom ? '<small>' + (l.item_code ? 'Code ' + esc(l.item_code) : '') + (l.uom ? ' · ' + esc(l.uom) : '') + '</small>' : '') +
    '</td></tr>').join('');
  const html = '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>KOT-' + esc(o.number) + '</title>' +
    '<style>@page{size:80mm auto;margin:4mm}*{box-sizing:border-box}body{width:72mm;margin:0 auto;color:#000;font:13px/1.35 Arial,sans-serif}h1{font-size:18px;text-align:center;margin:0 0 5px}h2{font-size:17px;text-align:center;margin:4px 0}.meta{text-align:center;border-top:1px dashed #000;border-bottom:1px dashed #000;padding:7px 0;margin:8px 0}.room{font-size:22px;font-weight:800}.muted{font-size:11px}table{width:100%;border-collapse:collapse;margin:10px 0}td{padding:7px 2px;border-bottom:1px dashed #aaa;vertical-align:top;font-size:15px}.qty{width:17mm;font-size:17px;font-weight:800}small{display:block;font-size:10px;margin-top:2px}.note{border:1px solid #000;padding:7px;margin-top:10px;font-weight:700;white-space:pre-wrap}.foot{text-align:center;border-top:1px dashed #000;padding-top:7px;margin-top:12px;font-size:10px}@media print{body{width:72mm}}</style></head><body>' +
    '<h1>KITCHEN ORDER TICKET</h1><h2>ORDER #' + esc(o.number) + '</h2>' +
    '<div class="meta"><div class="room">' + esc(o.room) + '</div><div>' + esc(new Date(o.at).toLocaleString()) + '</div><div class="muted">REPRINT AVAILABLE FROM LIVE ORDERS</div></div>' +
    '<table><tbody>' + lines + '</tbody></table>' +
    (o.note ? '<div class="note">SPECIAL INSTRUCTIONS<br>' + esc(o.note) + '</div>' : '') +
    '<div class="foot">RESTROORDER · KITCHEN COPY<br>Verify all items before dispatch.</div>' +
    '<script>window.onload=function(){setTimeout(function(){window.focus();window.print()},250)};window.onafterprint=function(){window.close()}<\/script></body></html>';
  w.document.open(); w.document.write(html); w.document.close();
}
function view(name) {
  for (const v of ['orders', 'qr', 'setup', 'reports']) $(v).hidden = v !== name;
  $('showqr').textContent = name === 'qr' ? 'Back to orders' : 'Guest QR';
  $('showsetup').textContent = name === 'setup' ? 'Back to orders' : 'Menu & items';
  $('note').hidden = true;
}
function drawStats() {
  const count = s => board.orders.filter(o => o.status === s).length;
  const waits = board.orders.filter(o => o.status === 'new').map(waitedMin);
  const sales = board.orders.filter(o => o.status === 'delivered').reduce((t, o) => t + Number(o.total || 0), 0);
  if ($('kdsstats')) $('kdsstats').innerHTML = [['New', count('new')], ['Preparing', count('preparing')], ['Ready', count('ready')], ['Out for delivery', count('out_for_delivery')],
    ['Longest wait', (waits.length ? Math.max(...waits) : 0) + ' min'], ['Delivered (24h)', count('delivered')], ['Delivered value', rs(sales)]]
    .map(([k, v]) => '<div><span>' + k + '</span><b>' + v + '</b></div>').join('');
}
setInterval(() => { if (timers) drawStats(); }, 30000);
function setDark(on) {
  document.documentElement.classList.toggle('dark', on);
  $('darkmode').textContent = on ? 'Light mode' : 'Dark mode';
  try { localStorage.setItem('restroorder.dark', on ? '1' : ''); } catch {}
}
$('darkmode').onclick = () => setDark(!document.documentElement.classList.contains('dark'));
setDark(localStorage.getItem('restroorder.dark') === '1');
$('showorders').onclick = () => view('orders');
$('showreports').onclick = () => { view('reports'); if (!$('reportfrom').value) { const d=new Date(), day=x=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kathmandu'}).format(x); $('reportto').value=day(d); d.setDate(d.getDate()-6); $('reportfrom').value=day(d); } runTicketReport(); };
function updateTicketTimers() { document.querySelectorAll('[data-timer][data-start]').forEach(el => { const start=Number(el.dataset.start); if(Number.isFinite(start)) el.textContent=KDS.formatDuration(KDS.elapsedSeconds(start)); }); }
setInterval(updateTicketTimers, 1000);
function draw() {
  const fresh = board.orders.filter(o => o.status === 'new');
  const active = board.orders.filter(o => KDS.ACTIVE_STATUSES.includes(o.status));
  const history = board.orders.filter(o => ['delivered','rejected','cancelled'].includes(o.status) && !isCancel(o)).sort((a,b)=>new Date(b.at)-new Date(a.at));
  const cancelled = board.orders.filter(isCancel).sort((a,b)=>new Date(b.at)-new Date(a.at));
  document.title = fresh.length ? `(${fresh.length}) NEW ORDER` : 'Restaurant KDS';
  const summary = {};
  active.forEach(o => (o.lines || []).forEach(l => { summary[l.name] = (summary[l.name] || 0) + Number(l.qty || 0); }));
  const summaryRows = Object.entries(summary).sort((a,b)=>a[0].localeCompare(b[0])).map(([name,qty])=>`<li><b>${qty} ×</b> ${esc(name)}</li>`).join('');
  const stages = KDS.STAGES.map(stage => {
    const orders = active.filter(o=>o.status===stage.status).sort((a,b)=>new Date(b.at)-new Date(a.at));
    return `<section class="kds-column" data-stage="${stage.status}"><div class="kds-column-head"><h2>${stage.title}</h2><span class="count">${orders.length}</span></div><div class="kds-column-body">${orders.map(card).join('') || '<p class="muted empty-stage">No tickets</p>'}</div></section>`;
  }).join('');
  const scrollX = window.scrollX, scrollY = window.scrollY;
  const openState = [...$('orders').querySelectorAll('details')].map(d => [d.className, d.querySelector('summary').textContent.split(/[(·]/)[0], d.open]);
  const boardScrollLeft = document.querySelector('.kds-board')?.scrollLeft || 0;
  $('orders').innerHTML = `<div id="kdsstats" class="kds-stats noprint"></div><details class="kds-summary"><summary>Order summary · ${active.length} active tickets · ${Object.values(summary).reduce((a,b)=>a+b,0)} items</summary>${summaryRows ? `<ul>${summaryRows}</ul>` : '<p class="muted">No active items.</p>'}</details><div class="kds-board">${stages}</div>` +
    (cancelled.length ? `<details class="kds-history" open><summary>Unacknowledged cancellations (${cancelled.length})</summary>${cancelled.map(card).join('')}</details>` : '') +
    (history.length ? `<details class="kds-history"><summary>Recent completed / rejected / acknowledged tickets (${history.length})</summary>${history.slice(0,50).map(card).join('')}</details>` : '');
  $('orders').querySelectorAll('details').forEach(d => {
    const was = openState.find(x => x[0] === d.className && x[1] === d.querySelector('summary').textContent.split(/[(·]/)[0]);
    if (was) d.open = was[2];
  });
  drawStats();
  lastOrdersSignature = ordersSignature(board.orders);
  waiting = fresh.length;
  updateTicketTimers();
  requestAnimationFrame(() => {
    window.scrollTo(scrollX, scrollY);
    const nextBoard = document.querySelector('.kds-board');
    if (nextBoard) nextBoard.scrollLeft = boardScrollLeft;
  });
}
// a system notification for orders that arrive while this screen is in the background
const told_ = new Set();
async function notify() {
  const due = board.orders.filter(o => o.status === 'new' || isCancel(o)).map(o => ({ o, kind: isCancel(o) ? 'cancel' : isLate(o) ? 'late' : 'new' })).filter(x => !told_.has(x.kind + x.o.id));
  due.forEach(x => told_.add(x.kind + x.o.id));
  if (due.some(x => x.kind === 'cancel')) beep('cancel');
  if (!document.hidden || !due.length || !window.Notification || Notification.permission !== 'granted') return;
  const title = { new: 'New order', late: 'Order still waiting', cancel: 'ORDER CANCELLED' };
  try { const reg = await navigator.serviceWorker.ready;
    for (const { o, kind } of due) await reg.showNotification(`${title[kind]}: Location ${o.room}`, { body: o.lines.map(l => l.qty + ' x ' + l.name).join(', '), tag: o.id, renotify: true, icon: 'icon-192.png', requireInteraction: true }); } catch {}
}
addEventListener('online', () => {
  if (!receiverKey) return;
  if (timers) { refresh(); if (!realtimeConnected && realtimeRecovery) realtimeRecovery.reconnect(); }
  else connectReceiver();
});
addEventListener('offline', () => { realtimeConnected = false; if (timers) { $('live').textContent = 'OFFLINE'; say('No internet. Orders cannot arrive.'); beep(); } });
async function refresh() {
  if (busy) { refreshQueued = true; return false; }
  busy = true;
  try {
    const nextBoard = await rpc('staff_board', { p_device_key: receiverKey });
    const ordersChanged = ordersSignature(nextBoard.orders) !== lastOrdersSignature;
    const itemsChanged = itemsSignature(nextBoard.items) !== lastItemsSignature;
    board = nextBoard;
    $('live').textContent = realtimeConnected ? 'Connected · live updates' : 'Connected · auto-refresh';
    say(''); $('login').hidden = true; $('app').hidden = false;
    if (ordersChanged) draw();
    if (itemsChanged) {
      if (!$('setup').hidden) {
        if ($('setup').contains(document.activeElement)) setupRefreshPending = true;
        else drawSetup();
      } else {
        lastItemsSignature = itemsSignature(board.items);
      }
      if (window.refreshCategorySuggestions) window.refreshCategorySuggestions();
    }
    notify();
    return true;
  } catch {
    $('live').textContent = 'OFFLINE · reconnecting';
    say('Connection lost. Orders cannot arrive. Check the internet; this receiver will retry automatically.');
    beep();
    return false;
  } finally {
    busy = false;
    if (refreshQueued) {
      refreshQueued = false;
      setTimeout(() => refresh(), 0);
    }
  }
}
function startRealtime() {
  if (realtimeRecovery) return;
  realtimeRecovery = RealtimeRecovery.create({
    client: db,
    channelName: 'restroorder-staff-changes',
    retryDelay: RECONNECT.delay,
    onChange: () => {
      clearTimeout(realtimeDebounce);
      realtimeDebounce = setTimeout(() => refresh(), 180);
    },
    onStatus: connected => {
      realtimeConnected = connected;
      if ($('live') && connected) $('live').textContent = 'Connected · live updates';
      else if ($('live') && timers) $('live').textContent = 'Connected · polling fallback';
    },
    onSubscribed: () => refresh()
  });
  realtimeRecovery.start();
}
async function connectReceiver({ announce = false } = {}) {
  if (!receiverKey || receiverConnecting) return false;
  receiverConnecting = true;
  if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
  try {
    board = await rpc('staff_board', { p_device_key: receiverKey });
    localStorage.setItem('restroorder.receiverKey', receiverKey);
    $('login').hidden = true;
    $('app').hidden = false;
    $('live').textContent = 'Connected · auto-refresh';
    say('');
    draw();
    notify();
    if (announce) beep();
    awake();
    startRealtime();
    if (!timers) timers = [setInterval(refresh, 15000), setInterval(alarm, 3000)];
    reconnectAttempt = 0;
    return true;
  } catch {
    $('live').textContent = 'Connection needed · retrying';
    say('The saved receiver pairing is intact, but the connection is unavailable. This PC will retry automatically; check the internet connection.');
    const delay = RECONNECT.delay(reconnectAttempt++);
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      connectReceiver();
    }, delay);
    return false;
  } finally {
    receiverConnecting = false;
  }
}
$('login').onsubmit = async e => {
  e.preventDefault();
  const typedCode = $('receiver-key').value.trim();
  // An existing paired receiver always takes precedence. A normal reconnect
  // must never replace or delete its saved key because a code was typed.
  let candidate = receiverKey || typedCode;
  if (!candidate) return say('Enter the Hotel pairing code.');
  if (window.Notification && Notification.permission === 'default') Notification.requestPermission().catch(() => {});
  audio = audio || new (window.AudioContext || window.webkitAudioContext)(); audio.resume();
  if (!receiverKey) {
    try {
      receiverKey = await rpc('pair_receiver', { p_code: candidate });
      if (typeof receiverKey !== 'string' || receiverKey.length < 40) {
        receiverKey = '';
        return say('Pairing code was not accepted, has expired, or pairing is temporarily locked. Contact the administrator.');
      }
      localStorage.setItem('restroorder.receiverKey', receiverKey);
      $('receiver-key').value = '';
    }
    catch { return say('Hotel code was not accepted or has already been used. Contact the hotel administrator to reset pairing.'); }
  }
  await connectReceiver({ announce: true });
};
$('orders').onclick = async e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.kot) { const o = board.orders.find(x => x.id === b.dataset.kot); if (o) printKot(o); return; }
  if (b.dataset.reject) { rejecting = b.dataset.reject; return draw(); }
  if ('back' in b.dataset) { rejecting = null; return draw(); }
  if (b.dataset.recall && !confirm('Recall this ticket to ' + b.dataset.s.replaceAll('_',' ') + '? The action will be recorded.')) return;
  b.disabled = true;
  if (b.dataset.seen) {
    try { await rpc('seen_cancel', { p_order_id: b.dataset.seen, p_device_key: receiverKey }); busy = false; await refresh(); }
    catch { b.disabled = false; say('Not saved. Check the internet and press again.'); }
    return;
  }
  try { const saved = await rpc('answer_order', { p_order_id: b.dataset.o, p_status: b.dataset.s, p_reason: b.dataset.why || null, p_device_key: receiverKey }); rejecting = null; busy = false; await refresh();
    if (!saved) say('This order was already answered or cancelled.'); }
  catch { b.disabled = false; say('Not saved. Check the internet and press again.'); }
};
$('showqr').onclick = () => {
  view($('qr').hidden ? 'qr' : 'orders');
  const base = window.CONFIG.publicUrl || new URL('./', location.href).href;
  const q = qrcode(0, 'Q'); q.addData(base + 'index.html?t=00000000-0000-4000-8000-000000000001'); q.make();
  $('codes').innerHTML = `<div class="qr"><img alt="The Han Hotel" src="https://www.thehanhotel.com/wp-content/uploads/2026/08/hanlogo.png" style="display:block;max-width:150px;max-height:55px;object-fit:contain;margin:0 auto 8px" onerror="this.remove()"><strong class="qr-brand">The Han Hotel</strong><h2>Universal Guest QR — All Locations</h2>${q.createSvgTag({ cellSize: 5, margin: 18, scalable: true })}<b>Scan to view menu and order</b><p>Guest enters room number or current area after scanning.</p></div>`;
};
$('print').onclick = () => print();
$('testsound').onclick = () => { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); audio.resume().catch(() => {}); beep('test'); setTimeout(() => beep('late', true), 1200); setTimeout(() => beep('cancel', true), 2400); };
$('togglechime').onclick = async () => {
  if (!audio) {
    audio = new (window.AudioContext || window.webkitAudioContext)();
    try { await audio.resume(); } catch {}
    if (chimeEnabled) { beep('test', true); return; }
  }
  chimeEnabled = !chimeEnabled;
  localStorage.setItem('restroorder.chime', String(chimeEnabled));
  $('togglechime').textContent = chimeEnabled ? 'Chime: On' : 'Chime: Off';
  if (chimeEnabled) beep('test', true);
};
$('togglechime').textContent = chimeEnabled ? 'Chime: On' : 'Chime: Off';


const told = t => { $('note').textContent = t; $('note').hidden = false; $('note').scrollIntoView({ block: 'nearest' }); };
const paisa = t => /^\d{1,6}(\.\d{1,2})?$/.test(t.trim()) && +t > 0 ? Math.round(+t * 100) : null;
function tagsFrom(value) { return String(value || '').split(/[|,;]/).map(x=>x.trim()).filter(Boolean); }
function drawSetup() {
  const scrollX = window.scrollX, scrollY = window.scrollY;
  const term=($('itemsearch')?.value||'').trim().toLowerCase();
  const state=$('itemstate')?.value||'active';
  const category=$('itemcategoryfilter')?.value||'';
  const categories=[...new Set(board.items.map(i=>i.category).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
  const select=$('itemcategoryfilter'), previous=select.value;
  select.innerHTML='<option value="">All categories</option>'+categories.map(c=>'<option value="'+esc(c)+'">'+esc(c)+'</option>').join('');
  if(categories.includes(previous)) select.value=previous;
  const active=board.items.filter(i=>i.is_listed!==false&&!i.archived_at);
  const archived=board.items.filter(i=>i.is_listed===false||i.archived_at);
  let items=board.items.filter(i=>{
    const isArchived=i.is_listed===false||!!i.archived_at;
    if(state==='active'&&isArchived)return false;
    if(state==='archived'&&!isArchived)return false;
    if(state==='soldout'&&(isArchived||i.available))return false;
    if(category&&i.category!==category)return false;
    const fields=[i.name,i.category,i.item_code,i.uom,i.description,...(i.dietary_tags||[]),...(i.allergens||[])];
    return !term||fields.some(v=>String(v||'').toLowerCase().includes(term));
  });
  $('catalogue-summary').textContent=active.length+' active · '+active.filter(i=>i.available).length+' available · '+active.filter(i=>!i.available).length+' sold out · '+archived.length+' archived';
  $('itemsetup').innerHTML=items.map(i=>{
    const archived=i.is_listed===false||!!i.archived_at;
    return `<article class="menu-admin-item ${archived?'is-archived':''}" data-item="${i.id}">
      <div class="menu-admin-photo">${i.image_url?`<img src="${esc(i.image_url)}" alt="${esc(i.name)} photo" loading="lazy">`:'<span>No photo</span>'}</div>
      <div class="menu-admin-fields">
        <div class="menu-admin-grid">
          <label>Item name<input class="item-name" value="${esc(i.name)}" maxlength="120" ${archived?"disabled":""}></label>
          <label>Category<input class="item-category" value="${esc(i.category)}" maxlength="80" ${archived?"disabled":""}></label>
          <label>Item code<input class="item-code" value="${esc(i.item_code||'')}" maxlength="40" ${archived?"disabled":""}></label>
          <label>Unit<input class="item-uom" value="${esc(i.uom||'')}" maxlength="20" ${archived?"disabled":""}></label>
          <label>Price (NPR)<input inputmode="decimal" class="price" value="${(i.price/100).toFixed(2)}" ${archived?"disabled":""}></label>
          <label>Display order<input type="number" min="0" step="1" class="item-order" value="${Number(i.display_order||0)}" ${archived?"disabled":""}></label>
        </div>
        <label>Description<textarea class="item-description" rows="2" maxlength="500" ${archived?"disabled":""}>${esc(i.description||'')}</textarea></label>
        <div class="menu-admin-grid">
          <label>Dietary tags<input class="item-dietary" value="${esc((i.dietary_tags||[]).join(' | '))}" placeholder="Vegetarian | Vegan" ${archived?"disabled":""}></label>
          <label>Allergens<input class="item-allergens" value="${esc((i.allergens||[]).join(' | '))}" placeholder="Dairy | Nuts" ${archived?"disabled":""}></label>
        </div>
        <div class="menu-admin-checks">
          <label><input type="checkbox" class="item-featured" ${i.is_featured?'checked':''} ${archived?"disabled":""}> Featured</label>
          <label><input type="checkbox" class="item-available" ${i.available?'checked':''} ${archived?'disabled':''}> Available</label>
          <span class="catalogue-status ${archived?'archived':''}">${archived?'ARCHIVED':i.available?'ACTIVE · AVAILABLE':'ACTIVE · SOLD OUT'}</span>
        </div>
      </div>
      <div class="menu-admin-actions">
        <span class="menu-draft-indicator muted" ${menuDrafts.has(i.id)?'':'hidden'}>Unsaved changes — save to publish.</span>
        <button type="button" class="alt" data-discard="${i.id}" ${menuDrafts.has(i.id)?'':'hidden'}>Discard edits</button>
        ${archived?`<button class="alt" data-restore="${i.id}">Restore to menu</button>`:`<button data-save="${i.id}">Save changes</button>
        <button class="alt" data-image-pick="${i.id}">Upload photo</button>
        <input type="file" data-image="${i.id}" accept="image/jpeg,image/png,image/webp" hidden>
        <button class="alt" data-sold="${i.id}">${i.available?'Mark sold out':'Publish item'}</button><button class="alt" data-del="${i.id}">Archive item</button>`}
      </div>
    </article>`;
  }).join('')||'<p class="muted">No matching catalogue items.</p>';
  $('itemsetup').querySelectorAll('[data-item]').forEach(row => {
    if (menuDrafts.apply(row.dataset.item, row)) {
      const indicator = row.querySelector('.menu-draft-indicator');
      if (indicator) indicator.hidden = false;
    }
  });
  lastItemsSignature = itemsSignature(board.items);
  requestAnimationFrame(() => window.scrollTo(scrollX, scrollY));
}
$('setup').addEventListener('focusout', () => setTimeout(() => {
  if (setupRefreshPending && !$('setup').contains(document.activeElement)) {
    setupRefreshPending = false;
    drawSetup();
  }
}, 0));
$('itemsearch').oninput=drawSetup;
$('itemstate').onchange=drawSetup;
$('itemcategoryfilter').onchange=drawSetup;
$('setup').addEventListener('input', e => {
  const row = e.target.closest('[data-item]');
  if (!row || e.target.matches('input[data-image]')) return;
  menuDrafts.capture(row.dataset.item, row);
  const indicator = row.querySelector('.menu-draft-indicator');
  const discard = row.querySelector('[data-discard]');
  if (indicator) indicator.hidden = false;
  if (discard) discard.hidden = false;
});
addEventListener('beforeunload', e => {
  if (!menuDrafts.size) return;
  e.preventDefault();
  e.returnValue = '';
});
async function change(work,done,clearDraftId=null) {
  let result;
  try {
    result = await work();
  } catch(e) {
    busy = false;
    told(/DUPLICATE_ITEM_CODE/.test(e.message)?'That item code is already assigned.':/DUPLICATE/.test(e.message)?'That item is already in this category.':'Not saved. Check the details and internet, then try again.');
    return false;
  }
  busy = false;
  const synced = await refresh();
  if (synced && clearDraftId !== null) menuDrafts.clear(clearDraftId);
  drawSetup();
  if (!synced) {
    told('Saved on the server, but this screen could not refresh. Reconnect and verify the item before trying again.');
    return true;
  }
  told(typeof done === 'function' ? done(result) : done);
  return true;
}
const saveMenuItem=(i,more={})=>{
  const x=Object.assign({},i,more);
  return rpc('save_menu_item',{
    p_id:x.id??null,p_category:x.category,p_name:x.name,p_price:x.price,p_available:x.available,
    p_item_code:x.item_code??null,p_uom:x.uom??null,p_description:x.description??null,
    p_image_url:x.image_url??null,p_dietary_tags:x.dietary_tags??null,p_allergens:x.allergens??null,
    p_display_order:x.display_order??null,p_is_featured:x.is_featured??null,p_device_key:receiverKey
  });
};
async function loadXlsx() {
  if(window.XLSX)return window.XLSX;
  if(window.sheetJsLoading)return window.sheetJsLoading;
  window.sheetJsLoading=new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';
    script.async=true; script.onload=()=>window.XLSX?resolve(window.XLSX):reject(new Error('Excel reader did not load'));
    script.onerror=()=>reject(new Error('Excel reader unavailable. Export the workbook as CSV UTF-8 or paste the Excel rows.'));
    document.head.append(script);
  }).catch(error=>{window.sheetJsLoading=null;throw error;});
  return window.sheetJsLoading;
}
async function optimizeMenuImage(file) {
  if(file.size>5*1024*1024)throw new Error('Choose an image under 5 MB.');
  if(!/^image\/(jpeg|png|webp)$/.test(file.type))throw new Error('Use a JPG, PNG or WebP image.');
  if(!('createImageBitmap' in window))return file;
  const bitmap=await createImageBitmap(file), scale=Math.min(1,1200/Math.max(bitmap.width,bitmap.height));
  const canvas=document.createElement('canvas'); canvas.width=Math.max(1,Math.round(bitmap.width*scale)); canvas.height=Math.max(1,Math.round(bitmap.height*scale));
  canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height); bitmap.close();
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',.82));
  return blob||file;
}
async function uploadMenuImage(itemId,file) {
  try {
    const image=await optimizeMenuImage(file);
    const response=await fetch(window.CONFIG.url+'/functions/v1/menu-image',{
      method:'POST',headers:{apikey:window.CONFIG.key,'x-receiver-key':receiverKey,'x-item-id':String(itemId),'Content-Type':image.type},body:image
    });
    const result=await response.json().catch(()=>({}));
    if(!response.ok||!result.ok)throw new Error(result.error||'Image upload failed.');
    busy=false; await refresh(); drawSetup(); told('Photo uploaded and published to guest menus.');
    return true;
  } catch(e) { told(e.message||'Photo was not saved. Check the connection and try again.'); return false; }
}
$('showsetup').onclick = () => { view($('setup').hidden ? 'setup' : 'orders'); drawSetup(); };
$('itemform').onsubmit=async e=>{
  e.preventDefault();
  const price=paisa($('price').value),name=$('name').value.trim(),category=$('cat').value.trim();
  if(!category||!name||price===null)return told('Enter a category, item name and valid price.');
  const file=$('itemimage').files[0]||null;
  try{
    const id=await saveMenuItem({id:null,category,name,price,available:true,item_code:$('itemcode').value.trim()||null,
      uom:$('uom').value.trim()||null,description:$('description').value.trim(),dietary_tags:tagsFrom($('dietary').value),
      allergens:tagsFrom($('allergens').value),display_order:Number($('displayorder').value||0),is_featured:$('featured').checked});
    busy=false; await refresh(); drawSetup(); $('itemform').reset(); $('displayorder').value='0';
    told('Menu item #'+id+' saved and published.');
    if(file)await uploadMenuImage(id,file);
  }catch(err){told(/DUPLICATE_ITEM_CODE/.test(err.message)?'That item code is already assigned.':/DUPLICATE/.test(err.message)?'That item already exists in this category.':'Item was not saved. Check the fields and connection, then try again.');}
};
// Step 1 shows what will change. Nothing is saved until "Import now".
let checked = null;
const clearPreview = () => { checked = null; $('preview').hidden = true; };
const show = html => { $('preview').innerHTML = html; $('preview').hidden = false; $('preview').scrollIntoView({ block: 'nearest' }); };
$('bulk').oninput = $('replace').onchange = clearPreview;
$('file').onchange=async()=>{
  clearPreview(); const f=$('file').files[0]; if(!f)return;
  try{
    const bytes=await new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(new Uint8Array(r.result));r.onerror=no;r.readAsArrayBuffer(f);});
    if(/\.xlsx?$/i.test(f.name)){
      const XLSX=await loadXlsx(),workbook=XLSX.read(bytes,{type:'array'});
      if(!workbook.SheetNames.length)throw new Error('Workbook has no sheets.');
      $('bulk').value=XLSX.utils.sheet_to_csv(workbook.Sheets[workbook.SheetNames[0]]);
    }else{
      try{$('bulk').value=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}
      catch{$('bulk').value=new TextDecoder(bytes[0]===0xFF?'utf-16le':'windows-1252').decode(bytes);}
    }
    $('file').value=''; $('import').click();
  }catch(e){$('file').value='';show(esc(e.message||'Could not read this file.'));}
};
$('import').onclick=async()=>{
  clearPreview();
  if(menuDrafts.size)return show('Save or discard all unsaved item edits before importing a menu.');
  const {rows,errors}=parseMenu($('bulk').value);
  if(errors.length)return show('<b>Nothing imported. Fix these first:</b><br>'+errors.slice(0,12).map(esc).join('<br>')+(errors.length>12?`<br>and ${errors.length-12} more`:''));
  busy=false; await refresh();
  if($('live').textContent!=='Connected'&&!$('live').textContent.includes('Connected'))return show('Cannot import while the restaurant PC is offline.');
  const key=i=>i.item_code?'code:'+String(i.item_code).toLowerCase():'name:'+JSON.stringify([i.category.toLowerCase(),i.name.toLowerCase()]);
  const current=new Map(board.items.map(i=>[key(i),i]));
  const added=rows.filter(r=>!current.has(key(r)));
  const changed=rows.filter(r=>current.has(key(r))&&JSON.stringify([current.get(key(r)).price,current.get(key(r)).name,current.get(key(r)).category,current.get(key(r)).description||'',current.get(key(r)).image_url||''])!==JSON.stringify([r.price,r.name,r.category,r.description||'',r.image_url||'']));
  const restored=rows.filter(r=>current.has(key(r))&&(current.get(key(r)).is_listed===false||current.get(key(r)).archived_at));
  const inFile=new Set(rows.map(key));
  const gone=$('replace').checked?board.items.filter(i=>i.is_listed!==false&&!i.archived_at&&!inFile.has(key(i))):[];
  const list=(title,items,render)=>items.length?`<details><summary>${title}: ${items.length}</summary>${items.slice(0,60).map(render).join('<br>')}${items.length>60?'<br>…':''}</details>`:'';
  checked={rows,replace:$('replace').checked};
  show(`<b>${rows.length} row(s) validated — nothing changed yet.</b>`+
    list('New items',added,r=>esc(r.name)+' · '+rs(r.price))+
    list('Updated items',changed,r=>esc(r.name)+' · new price '+rs(r.price))+
    list('Archived items to restore',restored,r=>esc(r.name))+
    list('Active items to archive',gone,i=>esc(i.name))+
    '<p class="muted">Historical tickets are not changed. Items missing from a full-menu import are archived, not deleted.</p>'+
    '<button id="confirm" class="wide">Confirm and publish import</button>');
};
$('preview').onclick = async e => {
  if (e.target.id !== 'confirm' || !checked) return;
  const job = checked; e.target.disabled = true;
  if (await change(() => rpc('import_menu', { p_rows: job.rows, p_replace: job.replace, p_device_key: receiverKey }), n => `${n} item(s) imported. Guest phones refresh automatically within about 15 seconds.`)) {
    $('bulk').value = ''; $('replace').checked = false; clearPreview();
  } else e.target.disabled = false;
};
// the latest menu from the database, saved as a file on this device
async function download() {
  busy = false; await refresh();
  if (!$('live').textContent.startsWith('Connected')) { told('No connection. Menu not downloaded.'); return false; }
  if (!board.items.length) { told('The menu is empty.'); return false; }
  const a = document.createElement('a'), now = new Date();
  a.href = URL.createObjectURL(new Blob([menuCsv(board.items)], { type: 'text/csv;charset=utf-8' }));
  a.download = `menu-${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}.csv`;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); return true;
}
$('export').onclick = async () => { if (await download()) told('Menu downloaded.'); };
$('exportxlsx').onclick=async()=>{
  busy=false; await refresh();
  if(!$('live').textContent.includes('Connected'))return told('Cannot export while offline.');
  try{
    const XLSX=await loadXlsx();
    const headers=['Item Name','Item Code','Category','Rate','UOM','Description','Image URL','Dietary Tags','Allergens','Display Order','Featured','Available','Catalogue Status','Archived At'];
    const rows=board.items.map(i=>[i.name,i.item_code||'',i.category,Number(i.price||0)/100,i.uom||'',i.description||'',i.image_url||'',
      (i.dietary_tags||[]).join(' | '),(i.allergens||[]).join(' | '),i.display_order||0,i.is_featured?'Yes':'No',i.available?'Yes':'No',
      i.is_listed===false||i.archived_at?'Archived':'Active',i.archived_at||'']);
    const wb=XLSX.utils.book_new(),ws=XLSX.utils.aoa_to_sheet([headers,...rows]);
    ws['!cols']=[{wch:32},{wch:14},{wch:20},{wch:12},{wch:12},{wch:48},{wch:50},{wch:25},{wch:25},{wch:14},{wch:12},{wch:12},{wch:18},{wch:25}];
    XLSX.utils.book_append_sheet(wb,ws,'Menu Catalogue');
    XLSX.writeFile(wb,'the-han-menu-catalogue.xlsx');
    told('Excel catalogue exported, including archived items.');
  }catch(e){told('Excel export unavailable. Use Export full catalogue CSV instead.');}
};

// a backup is always downloaded first
$('clearmenu').onclick=async()=>{
  if(menuDrafts.size)return told('Save or discard all unsaved item edits before archiving the menu.');
  if(!await download())return;
  const active=board.items.filter(i=>i.is_listed!==false&&!i.archived_at).length;
  if(prompt(`A full catalogue backup was downloaded. Type ARCHIVE to hide all ${active} active items. Historical tickets will remain.`)!=='ARCHIVE')return told('No items were changed.');
  clearPreview(); await change(()=>rpc('clear_menu',{p_device_key:receiverKey}),n=>`${n} active item(s) archived. Historical reports are preserved.`);
};
$('setup').addEventListener('click',e=>{
  const b=e.target.closest('button'); if(!b)return; const d=b.dataset;
  if (d.discard) { menuDrafts.clear(d.discard); drawSetup(); return; }
  const id=+(d.save||d.sold||d.del||d.restore||d['image-pick']||0);
  const i=board.items.find(x=>x.id===id);
  if(d.imagePick||d.imagePick=== ''||b.hasAttribute('data-image-pick')){const row=b.closest('[data-item]');row?.querySelector('input[data-image]')?.click();return;}
  if(d.save){
    const row=b.closest('[data-item]'),price=paisa(row.querySelector('.price').value);
    const name=row.querySelector('.item-name').value.trim(),category=row.querySelector('.item-category').value.trim();
    if(price===null||!name||!category)return told('Enter a valid item name, category and price.');
    return change(()=>saveMenuItem(i,{name,category,price,item_code:row.querySelector('.item-code').value.trim()||'',uom:row.querySelector('.item-uom').value.trim()||'',
      description:row.querySelector('.item-description').value.trim(),dietary_tags:tagsFrom(row.querySelector('.item-dietary').value),
      allergens:tagsFrom(row.querySelector('.item-allergens').value),display_order:Number(row.querySelector('.item-order').value||0),
      is_featured:row.querySelector('.item-featured').checked,available:row.querySelector('.item-available').checked}), 'Menu item saved and published.', i.id);
  }
  if(d.sold){if(menuDrafts.has(i.id))return told('Save or discard this item’s unsaved edits before changing availability.');return change(()=>saveMenuItem(i,{available:!i.available}),i.available?'Marked sold out.':'Back in stock.');}
  if(d.del&&menuDrafts.has(i.id))return told('Save or discard this item’s unsaved edits before archiving it.');
  if(d.del&&confirm('Archive '+i.name+'? It will disappear from guest menus, but remain in historical reports and can be restored.'))
    return change(()=>rpc('remove_item',{p_id:i.id,p_device_key:receiverKey}),'Item archived. Historical ticket records remain unchanged.');
  if(d.restore){if(menuDrafts.has(i.id))return told('Save or discard this item’s unsaved edits before restoring it.');return change(()=>saveMenuItem(i,{available:true}), 'Item restored to guest menu.');}
  if(b.hasAttribute('data-image-pick')){b.closest('[data-item]')?.querySelector('input[data-image]')?.click();return;}
}); 
$('setup').addEventListener('change',async e=>{
  const input=e.target.closest('input[data-image]'); if(!input||!input.files?.[0])return;
  const itemId=Number(input.dataset.image),file=input.files[0]; input.value='';
  await uploadMenuImage(itemId,file);
});


// Reconnect automatically after a restaurant-PC restart when this browser has
// already been paired. The receiver heartbeat is refreshed by staff_board().
// Keep the pairing form unavailable while the existing receiver reconnects.
if (receiverKey) {
  $('login').hidden = true;
  $('live').textContent = 'Reconnecting to Supabase…';
  connectReceiver();
}


// Ticket analysis uses a receiver-authenticated RPC and a bounded date range.
let lastTicketReport = null;
async function runTicketReport() {
  const from=$('reportfrom').value, to=$('reportto').value;
  if (!from || !to || from>to) { $('reportbody').innerHTML='<p class="msg">Choose a valid report date range.</p>'; return; }
  $('reportbody').innerHTML='<p class="muted">Analysing tickets…</p>';
  try {
    const start=new Date(from+'T00:00:00+05:45').toISOString();
    const end=new Date(new Date(to+'T00:00:00+05:45').getTime()+86400000).toISOString();
    const data=await rpc('ticket_report',{p_from:start,p_to:end,p_device_key:receiverKey});
    lastTicketReport=data;
    const m=data.summary||{}, money=v=>rs(Number(v||0));
    const stat=(label,value)=>'<div class="metric"><span>'+esc(label)+'</span><b>'+esc(value)+'</b></div>';
    $('reportbody').innerHTML='<div class="metric-grid">'+stat('Tickets',m.tickets||0)+stat('Completed',m.completed||0)+stat('Open',m.open||0)+stat('Cancelled / rejected',m.cancelled||0)+stat('Order value (incl. undelivered)',money(m.order_value))+stat('Average ticket',money(m.average_ticket))+'</div>'+
      ['status', 'location'].map(k => { const n = {}; (data.tickets||[]).forEach(t => { n[t[k]] = (n[t[k]] || 0) + 1; });
        return '<h3>Tickets by '+k+'</h3><p>'+(Object.entries(n).map(([v,c]) => esc(v)+': <b>'+c+'</b>').join(' · ')||'No tickets')+'</p>'; }).join('')+
      '<h3>Item performance</h3><div class="table-wrap"><table><thead><tr><th>Item</th><th>Code</th><th>Qty</th><th>Recorded value</th><th>Catalogue</th></tr></thead><tbody>'+((data.items||[]).map(i=>'<tr><td>'+esc(i.name)+'</td><td>'+esc(i.item_code||'—')+'</td><td>'+esc(i.quantity)+'</td><td>'+money(i.value)+'</td><td><span class="report-status '+(i.catalogue_status==='Archived'?'archived':'')+'">'+esc(i.catalogue_status||'Historical item')+'</span></td></tr>').join('')||'<tr><td colspan="5">No item data</td></tr>')+'</tbody></table></div>'+
      '<h3>Ticket register</h3><div class="table-wrap"><table><thead><tr><th>Ticket</th><th>Location</th><th>Time</th><th>Status</th><th>Final total</th></tr></thead><tbody>'+((data.tickets||[]).map(o=>'<tr><td>#'+esc(o.number)+'</td><td>'+esc(o.location)+'</td><td>'+esc(new Date(o.created_at).toLocaleString())+'</td><td>'+esc(o.status)+'</td><td>'+money(o.total)+'</td></tr>').join('')||'<tr><td colspan="5">No tickets in this range</td></tr>')+'</tbody></table></div>'+
      '<p class="muted">Recorded RestroOrder ticket value is an operational sales summary, not an accounting or tax report.</p>';
  } catch(e) { $('reportbody').innerHTML='<p class="msg">Report unavailable. The premium operations database migration must be installed before this report can run.</p>'; }
}
$('runreport').onclick=runTicketReport;
function downloadReportCsv(filename, rows) {
  // guest-typed text must not run as a spreadsheet formula
  const safe = value => String(value == null ? '' : value).replace(/^(?=\s*[=+\-@])/, "'");
  const cell = value => '"' + safe(value).replace(/"/g, '""') + '"';
  const csv = '\uFEFF' + rows.map(row => row.map(cell).join(',')).join('\r\n') + '\r\n';
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a'); a.href = url; a.download = filename; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
$('exportreport').onclick=()=>{
  if(!lastTicketReport) return told('Run a report first.');
  const rows=[['Ticket','Location','Created','Status','Final total'],...(lastTicketReport.tickets||[]).map(o=>[o.number,o.location,o.created_at,o.status,(o.total/100).toFixed(2)])];
  downloadReportCsv('ticket-register.csv', rows);
};
$('exportitems').onclick=()=>{
  if(!lastTicketReport) return told('Run a report first.');
  const rows=[['Item','Item Code','Quantity','Recorded value (Rs)','Catalogue Status'],...(lastTicketReport.items||[]).map(i=>[i.name,i.item_code||'',i.quantity,(Number(i.value||0)/100).toFixed(2),i.catalogue_status||'Historical item'])];
  downloadReportCsv('item-performance.csv', rows);
};

// Browsers block sound after a reload until someone taps the screen.
if (receiverKey && !audio) { $('togglechime').textContent = 'Tap to turn sound on'; $('togglechime').classList.add('needs-tap'); }
document.addEventListener('click', () => {
  if (!audio) { audio = new (window.AudioContext || window.webkitAudioContext)(); audio.resume().catch(() => {}); }
  $('togglechime').textContent = chimeEnabled ? 'Chime: On' : 'Chime: Off';
  $('togglechime').classList.remove('needs-tap');
});
$('printreport').onclick = () => print();
