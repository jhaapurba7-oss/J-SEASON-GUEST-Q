const token = new URLSearchParams(location.search).get('t'), key = 'order-' + token;
let bumped, shownTotal = 0, turn = 0;
const still = matchMedia('(prefers-reduced-motion: reduce)');
let lost = false, shown = '', menu, cart = {}, cartSnapshot = {}, ref, sent, since, busy, pending, sending, finished;
let locationLabel = localStorage.getItem('restroorder.location') || '';
let selectedCategory='All', selectedDiet='', buzzedStatus = '';
let favs = [];
try { const saved = JSON.parse(localStorage.getItem('restroorder.favs'));
  if (Array.isArray(saved)) favs = saved.map(String); } catch {}
const FAV = '♥ Favourites';
let draft = {}, orderHistory = [], lastCheckedAt = 0;
let menuSignature = '', menuLoading = false, menuRefreshQueued = false, guestRealtimeRecovery = null, guestRealtimeConnected = false;
const RECONNECT = window.RECONNECT_POLICY;
try {
  const s = JSON.parse(localStorage.getItem(key));
  if (s) {
    ({ cart = {}, cartSnapshot = {}, ref, sent, since, pending, draft = {} } = s);
    orderHistory = Array.isArray(s.history) ? s.history.slice(0, 10) : [];
    lastCheckedAt = Number(s.lastCheckedAt) || 0;
  }
} catch {}
ref = ref || uuid();
const save = () => { try { localStorage.setItem(key, JSON.stringify({ cart, cartSnapshot, ref, sent, since, pending, history: orderHistory, lastCheckedAt, draft: { serviceType: $('guest-service-type')?.value || 'room', note: $('note')?.value || '', request: [...document.querySelectorAll('[data-guest-request]:checked')].map(el => el.value), spice: $('guest-spice')?.value || '', allergy: $('guest-allergy')?.value || '', customRequest: $('guest-custom-request')?.value || '', occasion: $('guest-occasion')?.value || '', guestName: $('guest-name')?.value || '', guestPhone: $('guest-phone')?.value || '' } })); } catch {} };
const historyPanel = document.createElement('section');
historyPanel.id = 'earlier-orders';
historyPanel.className = 'card';
historyPanel.hidden = true;
$('done').after(historyPanel);
const STATUS_LABEL = { new: 'Sent', received: 'Received', preparing: 'Preparing', ready: 'Ready', out_for_delivery: 'On the way', delivered: 'Delivered', rejected: 'Not accepted', cancelled: 'Cancelled' };
const DONE_STATUSES = ['delivered', 'rejected', 'cancelled'];
function renderHistory() {
  historyPanel.hidden = !orderHistory.length;
  historyPanel.innerHTML = orderHistory.length
    ? '<h2>Recent orders</h2>' + orderHistory.map(order => '<div class="row"><div><b>Order ' + esc(order.number || '—') + '</b><br><small>' +
      esc(T(STATUS_LABEL[order.status] || 'Sent')) + ' · ' + esc(new Date(order.updatedAt || order.createdAt || Date.now()).toLocaleString()) +
      '</small></div><b>' + rs(Number(order.total || 0)) + '</b>' + (order.status === 'new' && order.id !== sent ? '<button type="button" class="alt" data-cancel-earlier="' + esc(order.id) + '">' + T('Cancel order') + '</button>' : '') +
      '<button type="button" class="alt" data-repeat="' + orderHistory.indexOf(order) + '">Order again</button></div>').join('')
    : '';
}
// Orders left behind by "Order more" still need their status (a rejection must not be missed).
let checkingEarlier = false;
async function trackEarlier() {
  if (checkingEarlier) return; checkingEarlier = true;
  const recent = Date.now() - 86400000;
  let changed = false;
  for (const record of orderHistory) {
    if (record.id === sent || !record.ref || DONE_STATUSES.includes(record.status) || record.createdAt < recent) continue;
    try {
      const o = await rpc('get_order', { p_order_id: record.id, p_client_ref: record.ref });
      if (!o || (o.status === record.status && o.number === record.number)) continue;
      if (o.status === 'rejected' && record.status !== 'rejected') say(T('An earlier order was not accepted.') + (o.reason ? ' ' + o.reason + '.' : '') + call());
      Object.assign(record, { status: o.status, number: o.number, updatedAt: Date.now() });
      changed = true;
    } catch { break; }
  }
  checkingEarlier = false;
  if (changed) { save(); renderHistory(); }
}
historyPanel.onclick = async e => {
  const c = e.target.closest('[data-cancel-earlier]');
  if (c) {
    const record = orderHistory.find(item => item.id === c.dataset.cancelEarlier);
    if (!record || !confirm(T('Cancel order') + '?')) return;
    c.disabled = true;
    try {
      const ok = await rpc('cancel_order', { p_order_id: record.id, p_client_ref: record.ref });
      await trackEarlier(); renderHistory();
      say(ok ? '' : 'Too late to cancel here.' + call());
    } catch { c.disabled = false; say('Not cancelled yet. Try again.' + call()); }
    return;
  }
  const b = e.target.closest('[data-repeat]');
  if (!b || pending || sending || !menu || menu.bad) return;
  if (sent && !finished) return say('Your current order is still in progress. Tap Order more first.');
  const lines = orderHistory[b.dataset.repeat]?.lines || [];
  if (sent) { sent = since = null; finished = false; ref = uuid(); }
  cart = {}; cartSnapshot = {}; let missed = 0;
  for (const l of lines) {
    const item = menu.items.find(i => i.available && (l.item_id != null ? String(i.id) === String(l.item_id) : i.name === l.name));
    if (!item) { missed++; continue; }
    cart[item.id] = Math.min(20, l.qty); cartSnapshot[item.id] = CART_SNAPSHOT.capture(item);
  }
  save(); draw();
  say(missed ? missed + ' item(s) are unavailable now. Check your order before placing it.' : '');
  if (!$('cart').hidden) $('cart').scrollIntoView();
};
$('location').value = locationLabel;
const locationSuggestions = document.createElement('datalist');
locationSuggestions.id = 'guest-location-suggestions';
document.body.append(locationSuggestions);
$('location').setAttribute('list', locationSuggestions.id);
const roomHint = document.createElement('p');
roomHint.className = 'msg';
roomHint.hidden = true;
roomHint.setAttribute('role', 'status');
$('location-help').after(roomHint);
function updateLocationHint() {
  const value = $('location').value.trim();
  const known = Array.isArray(menu?.places) ? menu.places.map(String) : [];
  const numericRoom = serviceType?.value === 'room' && /^\d+$/.test(value);
  roomHint.hidden = !numericRoom || !known.length || known.includes(value);
  roomHint.textContent = roomHint.hidden ? '' : 'This room number is not in the current room list. Check it before placing the order.';
}
$('location').addEventListener('input', () => {
  locationLabel = $('location').value;
  try { localStorage.setItem('restroorder.location', locationLabel); } catch {}
  updateLocationHint();
});
renderHistory();

/* Guest service context: kept in this file so the existing HTML, QR and backend RPC contract remain compatible. */
const serviceFields = document.createElement('div');
serviceFields.id = 'guest-service-fields';
serviceFields.innerHTML = `
  <div class="guest-service-panel">
    <label class="field-label" for="guest-service-type">How would you like your order?</label>
    <select id="guest-service-type" class="guest-control">
      <option value="room">Room delivery</option>
      <option value="table">Dine in (table service)</option>
      <option value="takeaway">Takeaway</option>
    </select>
    <div id="guest-contact-fields" class="guest-contact-panel" hidden>
      <label class="field-label" for="guest-name">Your name <span class="field-optional">Optional</span></label>
      <input id="guest-name" maxlength="60" autocomplete="name" placeholder="Name for the order">
      <label class="field-label" for="guest-phone">Reachable phone number <span class="field-required">Required</span></label>
      <input id="guest-phone" type="tel" inputmode="tel" maxlength="24" autocomplete="tel" placeholder="e.g. 98XXXXXXXX">
      <small class="field-help">Used only if the restaurant needs to clarify your takeaway order. This is not OTP identity verification.</small>
    </div>
    <details class="guest-preferences">
      <summary>Allergy, spice and other requests <span class="field-optional">Optional</span></summary>
      <div class="guest-request-grid" role="group" aria-label="Order preferences">
        <label><input type="checkbox" data-guest-request value="Please include cutlery."> Cutlery</label>
        <label><input type="checkbox" data-guest-request value="Please include extra napkins."> Extra napkins</label>
        <label><input type="checkbox" data-guest-request value="Please pack sauces separately."> Sauces on the side</label>
        <label><input type="checkbox" data-guest-request value="Please do not include ice."> No ice</label>
        <label><input type="checkbox" data-guest-request value="Please call on arrival."> Call on arrival</label>
        <label><input type="checkbox" data-guest-request value="Please avoid disposable cutlery."> No disposable cutlery</label>
      </div>
      <label class="field-label" for="guest-spice">Spice preference</label>
      <select id="guest-spice" class="guest-control"><option value="">As prepared / no preference</option><option value="Mild spice, please.">Mild</option><option value="Medium spice, please.">Medium</option><option value="Hot spice, please.">Hot</option></select>
      <label class="field-label" for="guest-occasion">Occasion <span class="field-optional">Optional</span></label>
      <select id="guest-occasion" class="guest-control"><option value="">No special occasion</option><option value="Birthday occasion.">Birthday</option><option value="Anniversary occasion.">Anniversary</option><option value="Special celebration.">Other celebration</option></select>
      <label class="field-label" for="guest-allergy">Allergy or dietary note <span class="field-optional">Optional</span></label>
      <textarea id="guest-allergy" class="guest-control" rows="2" maxlength="120" placeholder="Tell us about an allergy or dietary requirement"></textarea>
      <small class="field-help">Please contact the restaurant directly about serious allergies. A request cannot guarantee an allergen-free meal because food is prepared in a shared kitchen.</small>
      <label class="field-label" for="guest-custom-request">Anything else? <span class="field-optional">Optional</span></label>
      <textarea id="guest-custom-request" class="guest-control" rows="2" maxlength="140" placeholder="Add a short note for the restaurant"></textarea>
    </details>
  </div>`;
$('location-card').insertBefore(serviceFields, $('location-card').querySelector('label'));
$('location-help').after(serviceFields.querySelector('.guest-preferences'));
const serviceType = $('guest-service-type');
const guestPhone = $('guest-phone');
const guestName = $('guest-name');
const guestRequests = [...document.querySelectorAll('[data-guest-request]')];
const guestSpice = $('guest-spice'), guestAllergy = $('guest-allergy'), guestCustomRequest = $('guest-custom-request'), guestOccasion = $('guest-occasion');
// Restore the exact service context when a guest reloads an unconfirmed order.
if (draft.serviceType && ['room', 'table', 'takeaway'].includes(draft.serviceType)) serviceType.value = draft.serviceType;
if (typeof draft.note === 'string') $('note').value = draft.note.slice(0, 300);
if (Array.isArray(draft.request)) guestRequests.forEach(el => { el.checked = draft.request.includes(el.value); });
else if (typeof draft.request === 'string' && draft.request) guestRequests.forEach(el => { el.checked = el.value === draft.request; });
if (typeof draft.spice === 'string') guestSpice.value = draft.spice;
if (typeof draft.allergy === 'string') guestAllergy.value = draft.allergy.slice(0, 120);
if (typeof draft.customRequest === 'string') guestCustomRequest.value = draft.customRequest.slice(0, 140);
if (typeof draft.occasion === 'string') guestOccasion.value = draft.occasion;
if (typeof draft.guestName === 'string') guestName.value = draft.guestName.slice(0, 60);
if (typeof draft.guestPhone === 'string') guestPhone.value = draft.guestPhone.slice(0, 24);
if (pending && pending.serviceType) serviceType.value = pending.serviceType;
if (pending && pending.location) $('location').value = pending.location;
if (pending && typeof pending.note === 'string') $('note').value = pending.note.slice(0, 300);
function updateServiceFields() {
  const mode = serviceType.value;
  $('guest-contact-fields').hidden = mode !== 'takeaway';
  const label = $('location-card').querySelector('label[for="location"]');
  const input = $('location');
  guestPhone.required = mode === 'takeaway';
  if (mode === 'table') {
    label.textContent = 'Table number';
    input.placeholder = 'Enter your table number';
  } else if (mode === 'takeaway') {
    label.textContent = 'Pickup / delivery location';
    input.placeholder = 'Enter pickup point or delivery location';
  } else {
    label.textContent = 'Room or table number';
    input.placeholder = 'e.g. Room 203 or Table 4';
  }
  updateLocationHint();
}
serviceType.addEventListener('change', () => { updateServiceFields(); save(); });
$('note').addEventListener('input', () => { if (!pending) save(); });
guestRequests.forEach(el => el.addEventListener('change', () => { if (!pending) save(); }));
[guestSpice, guestAllergy, guestCustomRequest, guestOccasion].forEach(el => el.addEventListener('input', () => { if (!pending) save(); }));
[guestSpice, guestOccasion].forEach(el => el.addEventListener('change', () => { if (!pending) save(); }));
guestName.addEventListener('input', () => { if (!pending) save(); });
guestPhone.addEventListener('input', () => { if (!pending) save(); });
updateServiceFields();
if (guestAllergy.value || guestCustomRequest.value || guestSpice.value || guestOccasion.value || guestRequests.some(el => el.checked)) document.querySelector('.guest-preferences').open = true;
let noteTooLong = false;
function buildKitchenNote() {
  const parts = [];
  noteTooLong = false;
  const note = $('note').value.trim();
  const requests = guestRequests.filter(el => el.checked).map(el => el.value);
  const spice = guestSpice.value.trim(), allergy = guestAllergy.value.trim();
  const custom = guestCustomRequest.value.trim(), occasion = guestOccasion.value.trim();
  const add = value => {
    if (!value) return;
    const used = parts.join(' | ').length + (parts.length ? 3 : 0);
    const remaining = 300 - used;
    if (String(value).length > remaining) noteTooLong = true;
    if (remaining > 0) parts.push(String(value).slice(0, remaining));
  };
  // Keep callback and allergy context ahead of optional preferences within the existing 300-char RPC note.
  if (serviceType.value === 'takeaway') {
    const name = guestName.value.trim();
    const phone = guestPhone.value.trim();
    if (name) add('Guest name: ' + name);
    add('Guest contact: ' + phone);
  }
  if (allergy) add('Allergy/dietary: ' + allergy);
  if (note) add(note);
  requests.forEach(add);
  add(spice);
  add(occasion);
  if (custom) add('Guest note: ' + custom);
  return parts.join(' | ');
}

const call = () => menu && menu.phone ? ' Please call ' + menu.phone + '.' : ' Please contact the restaurant for assistance.';
const WHY = { OFFLINE: 'The restaurant cannot receive orders right now.', TOO_MANY: 'Your earlier orders are still waiting.',
  LOCATION_REQUIRED: 'Enter your room or table number.', BAD_ROOM: 'This QR code is not valid. Please call reception.',
  CHANGED: 'The menu or a price just changed. Check your order and place it again.', BAD_QTY: 'You can order up to 20 of each item.', EMPTY: 'Add an item first.' };
const picked = () => Object.keys(cart).filter(id => cart[id] > 0 && cartSnapshot[id]).map(id => cartSnapshot[id]);
function subtotal() { return CART_SNAPSHOT.total(cart, cartSnapshot); }
function serviceCharge() { return Math.round(subtotal() * Number(menu?.service_percent || 0) / 100); }
function total() { return subtotal() + serviceCharge(); }
function cartChanges() { return CART_SNAPSHOT.changes(cart, cartSnapshot, menu.items); }
function drawCategories() {
  const categories=['All',...(favs.length?[FAV]:[]),...new Set(menu.items.map(i=>i.category).filter(Boolean))];
  if(!categories.includes(selectedCategory))selectedCategory='All';
  $('categories').innerHTML=categories.map(c=>`<button type="button" class="category-chip ${selectedCategory===c?'selected':''}" data-category="${esc(c)}" aria-pressed="${selectedCategory===c}">${esc(c)}</button>`).join('');
  $('menu-tools').hidden=false;
  const tagged = menu.items.some(i => (i.dietary_tags || []).length);
  $('dietfilter').hidden = !tagged; document.querySelector('label[for="dietfilter"]').hidden = !tagged;
  if (!tagged) { selectedDiet = ''; $('dietfilter').value = ''; }
}
function visibleMenuItems() {
  const term=($('menusearch').value||'').trim().toLowerCase();
  return menu.items.filter(i=>{
    if(selectedCategory===FAV){if(!favs.includes(String(i.id)))return false;}
    else if(selectedCategory!=='All'&&i.category!==selectedCategory)return false;
    if(selectedDiet&&!(i.dietary_tags||[]).some(t=>String(t).toLowerCase().includes(selectedDiet)))return false;
    const fields=[i.name,i.category,i.item_code,i.description,...(i.dietary_tags||[]),...(i.allergens||[])];
    return !term||fields.some(v=>String(v||'').toLowerCase().includes(term));
  });
}
function draw() {
  const a = document.activeElement, box = a && a.closest('#menu,#sum');
  const keep = box && a.dataset.id ? { box: box.id, id: a.dataset.id, d: a.dataset.d } : null;
  if (keep) queueMicrotask(() => {
    const same = [...$(keep.box).querySelectorAll('button[data-id="' + CSS.escape(keep.id) + '"]')];
    (same.find(b => b.dataset.d === keep.d) || same[0])?.focus({ preventScroll: true });
  });
  const changes=cartChanges();
    const visible=visibleMenuItems(); let cat,html='';
  for(const i of visible){
    if(selectedCategory==='All'&&i.category!==cat)html+=`<h2 class="menu-category-heading">${esc(cat=i.category)}</h2>`;
    const q=cart[i.id]||0, tags=(i.dietary_tags||[]).slice(0,4), allergens=(i.allergens||[]);
    html+=`<article class="guest-menu-item ${i.is_featured?'featured':''}">
      <div class="guest-menu-photo">${i.image_url?`<img src="${esc(i.image_url)}" alt="${esc(i.name)}" loading="lazy" decoding="async" onerror="this.onerror=null;this.parentElement.innerHTML='&lt;div class=&quot;menu-image-placeholder&quot; aria-label=&quot;Food photo unavailable&quot;&gt;🍽️&lt;/div&gt;'">`:`<div class="menu-image-placeholder" role="img" aria-label="Food photo not available">🍽️</div>`}</div>
      <div class="guest-menu-content">
        <button type="button" class="fav" data-fav="${i.id}" aria-pressed="${favs.includes(String(i.id))}" aria-label="Favourite ${esc(i.name)}">♥</button><div class="guest-menu-title"><button type="button" class="dish-name" data-info="${i.id}">${esc(i.name)}</button> ${i.is_featured?'<span class="recommended-tag">Recommended</span>':''}</div>
        ${i.description?`<p class="guest-menu-description">${esc(i.description)}</p>`:''}
        ${tags.length?`<div class="dietary-tags">${tags.map(t=>`<span>${esc(t)}</span>`).join('')}</div>`:''}
        ${allergens.length?`<p class="allergen-note">Allergens: ${esc(allergens.join(', '))}</p>`:''}
        <div class="guest-menu-bottom"><div><b class="guest-menu-price">${rs(i.price)}</b><small>${i.uom?' · '+esc(i.uom):''}</small></div>
          ${!i.available?'<span class="soldout-tag">Sold out</span>':`<div class="step">${q?`<button class="alt" data-id="${i.id}" data-d="-1" aria-label="Remove one ${esc(i.name)}">−</button><b ${i.id==bumped?'class="pop"':''}>${q}</b>`:''}<button data-id="${i.id}" data-d="1" aria-label="Add ${esc(i.name)}">+</button></div>`}
        </div>
      </div>
    </article>`;
  }
  $('menu').innerHTML=html||'<p class="muted menu-empty">No items match this search or filter. Try another category or clear the search.</p>';
  $('menucount').textContent=visible.length+' item'+(visible.length===1?'':'s')+' shown';
  $('categories').hidden=!!sent; $('menu-tools').hidden=!!sent; $('menu').hidden=!!sent; $('done').hidden=!sent; $('cart').hidden=!!sent||!picked().length;
  for(const b of $('menu').querySelectorAll('button'))b.disabled=!!pending;
  $('note').readOnly=!!pending;$('location').disabled=!!pending;if(pending){$('note').value=pending.note;serviceType.disabled=true;guestPhone.disabled=true;guestName.disabled=true;guestRequests.forEach(el => el.disabled=true);guestSpice.disabled=true;guestAllergy.disabled=true;guestCustomRequest.disabled=true;guestOccasion.disabled=true;}else{serviceType.disabled=false;guestPhone.disabled=false;guestName.disabled=false;guestRequests.forEach(el => el.disabled=false);guestSpice.disabled=false;guestAllergy.disabled=false;guestCustomRequest.disabled=false;guestOccasion.disabled=false;}
  $('send').textContent=sending?'Sending':pending?'Send again':T('Place order');
  $('send').disabled=sending||!!menu.paused||(!pending&&(!menu.online||changes.length>0));
  const n=picked().reduce((t,i)=>t+cart[i.id],0);
  $('bar').hidden=!!sent||!n;$('bar').textContent=`${T('View order')} (${n})  ${rs(total())}`;
  $('sum').innerHTML=picked().map(i=>`<div class="row"><div>${cart[i.id]} × ${esc(i.name)}<br><small>${rs(i.price)} each</small></div><span>${rs(cart[i.id]*i.price)}</span><span class="step"><button type="button" class="alt" data-id="${i.id}" data-d="-1" aria-label="Remove one ${esc(i.name)}" ${pending?'disabled':''}>−</button><button type="button" data-id="${i.id}" data-d="1" aria-label="Add ${esc(i.name)}" ${pending?'disabled':''}>+</button></span></div>`).join('')+
    changes.map(c=>c.type==='changed'?`<div class="msg">${esc(c.old.name)} price or name changed in the live menu. Your cart keeps the previous price until you approve the update. Current price: ${rs(c.current.price)}. <button type="button" class="alt" data-accept-price="${esc(c.id)}">Accept updated price</button></div>`:`<div class="msg">${esc(c.old?.name||'An item')} is no longer available. It remains in your cart but cannot be ordered. <button type="button" class="alt" data-remove-unavailable="${esc(c.id)}">Remove item</button></div>`).join('')+
    `<div class="row"><span>Menu prices (VAT included)</span><span>${rs(subtotal())}</span></div>`+
    (Number(menu?.service_percent || 0) > 0 ? `<div class="row"><span>Service charge (${Number(menu.service_percent)}%)</span><span>${rs(serviceCharge())}</span></div>` : '')+
    `<div class="row"><b>Final total</b><b id="amount">${rs(total())}</b></div>`;
  bumped=null;roll(n);
}
let searchTimer;
$('menusearch').oninput=()=>{ clearTimeout(searchTimer); searchTimer=setTimeout(draw,150); };
$('dietfilter').onchange=()=>{selectedDiet=$('dietfilter').value;draw();};
$('categories').onclick=e=>{
  const b=e.target.closest('[data-category]');if(!b)return;
  selectedCategory=b.dataset.category;drawCategories();draw();
};
// counts the total from the old amount to the new one; the last frame is always the exact amount
function roll(n) {
  const from = shownTotal, to = total(), mine = ++turn; shownTotal = to;
  if (from === to || !from || still.matches) return;
  let start;
  const step = now => { if (mine !== turn) return; start = start || now; const k = Math.min(1, (now - start) / 350);
    const text = rs(k < 1 ? Math.round((from + (to - from) * k) / 100) * 100 : to);
    $('bar').textContent = `${T('View order')} (${n})  ${text}`; if ($('amount')) $('amount').textContent = text;
    if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
$('bar').onclick = () => $('cart').scrollIntoView();
$('sum').onclick = e => {
  if (e.target.closest('[data-d]')) return $('menu').onclick(e);
  const accept=e.target.closest('[data-accept-price]'), remove=e.target.closest('[data-remove-unavailable]');
  if(accept&&!pending){const id=accept.dataset.acceptPrice,current=menu.items.find(i=>String(i.id)===String(id));if(!current||!current.available)return;
    cartSnapshot[id]=CART_SNAPSHOT.capture(current);save();draw();}
  if(remove&&!pending){const id=remove.dataset.removeUnavailable;delete cart[id];delete cartSnapshot[id];save();draw();}
};
$('menu').onclick = e => { const b = e.target.closest('button'); if (!b || pending) return;
  if (b.dataset.info) { const item = menu.items.find(i => String(i.id) === b.dataset.info); if (item) showDish(item); return; }
  if (b.dataset.fav) { const f = b.dataset.fav; favs = favs.includes(f) ? favs.filter(x => x !== f) : [...favs, f];
    try { localStorage.setItem('restroorder.favs', JSON.stringify(favs)); } catch {} drawCategories(); draw(); return; } const id = b.dataset.id;
  const liveItem=menu.items.find(i=>String(i.id)===String(id));
  if(+b.dataset.d>0&&cartSnapshot[id]&&liveItem&&(Number(cartSnapshot[id].price)!==Number(liveItem.price)||cartSnapshot[id].name!==liveItem.name)){say('This item changed in the live menu. Review the cart and accept the new price before adding more.');$('cart').scrollIntoView();return;}
  if(+b.dataset.d>0&&!cartSnapshot[id]){const item=liveItem;if(item)cartSnapshot[id]=CART_SNAPSHOT.capture(item);}
  cart[id] = Math.min(20, (cart[id] || 0) + +b.dataset.d); if (cart[id] <= 0) { delete cart[id]; delete cartSnapshot[id]; } bumped = id; save(); draw(); };
$('send').onclick = async () => {
  if (!$('location').value.trim()) { say(serviceType.value === 'table' ? 'Enter your table number before placing the order.' : serviceType.value === 'takeaway' ? 'Enter your pickup or delivery location before placing the order.' : 'Enter your room number or current area before placing the order.'); $('location').focus(); return; }
  if (serviceType.value === 'takeaway') {
    const digits = guestPhone.value.replace(/\D/g, '');
    if (digits.length < 7 || digits.length > 15) { say('Enter a reachable phone number (7–15 digits) for this takeaway / outside order.'); guestPhone.focus(); return; }
  }
  if (!pending && (buildKitchenNote(), noteTooLong)) { say('Your notes are too long to send in full. Please shorten them.'); $('note').focus(); return; }
  if (!pending && !confirm(T('Send this order to') + ' ' + $('location').value.trim() + '?\n' + T('Total') + ': ' + rs(total()))) return;
  say('');
  const orderNote = buildKitchenNote();
  pending = pending || { lines: picked().map(i => ({ id: i.id, qty: cart[i.id] })), note: orderNote, total: total(), serviceType: serviceType.value, location: $('location').value.trim() };
  sending = true; save(); draw();
  let r;
  try { r = await rpc('place_order', { p_token: token, p_client_ref: ref, p_note: pending.note, p_expected: pending.total, p_lines: pending.lines, p_location: (pending.serviceType === 'table' ? 'Table: ' : pending.serviceType === 'takeaway' ? 'Takeaway: ' : '') + (pending.location || $('location').value.trim()) }); }
  catch (err) {
    sending = false;
    // the server refused this order, so nothing was saved
    if (/ORDER_QUEUE_FULL/.test(err?.message)) { pending = null; save(); draw(); say('The kitchen has too many waiting orders.' + call()); return scrollTo(0, 0); }
    draw(); say('Not confirmed yet. Press Send again. It will not be ordered twice.' + call()); return scrollTo(0, 0); }
  sending = false;
  if (r.ok) {
    sent = r.order_id;
    since = Date.now();
    finished = false;
    orderHistory.unshift({
      id: sent, ref, status: 'new', total: pending.total,
      lines: picked().map(item => ({ name: item.name, qty: cart[item.id], price: item.price })),
      createdAt: Date.now(), updatedAt: Date.now()
    });
    orderHistory = orderHistory.slice(0, 10);
    pending = null;
    save();
    renderHistory();
    say(''); draw(); scrollTo(0, 0); return track();
  }
  // the server answered "no", so nothing was saved and the order can be edited again
  pending = null; save();
  await load();
  draw();
  say((r.code === 'PAUSED' ? 'Ordering is temporarily paused by the restaurant. Please try again shortly.' : (WHY[r.code] || 'Order not sent.')) + (['OFFLINE', 'TOO_MANY'].includes(r.code) ? call() : '')); scrollTo(0, 0);
};
async function track() {
  if (!sent || busy || finished) return; busy = true;
  const asked = sent;
  try {
    const o = await rpc('get_order', { p_order_id: sent, p_client_ref: ref });
    if (asked !== sent) { busy = false; return; }
    if (o) {
      lastCheckedAt = Date.now();
      const record = orderHistory.find(item => item.id === sent);
      if (record) {
        record.status = o.status;
        record.number = o.number;
        record.total = o.total;
        record.lines = o.lines;
        record.updatedAt = lastCheckedAt;
      }
      save();
      renderHistory();
      const steps = ['new', 'received', 'preparing', 'ready', 'out_for_delivery', 'delivered'], at = steps.indexOf(o.status);
      const tracker = at < 0 ? '' : '<ol class="tracker" aria-label="Order progress">' + ['Sent', 'Received', 'Preparing', 'Ready', 'On the way', 'Delivered'].map((t, n) => '<li class="' + (n <= at ? 'on' : '') + '"' + (n === at ? ' aria-current="step"' : '') + '>' + T(t) + '</li>').join('') + '</ol>';
      $('done').innerHTML = `<div class="card">${tracker}<h2 aria-live="polite">${({ new: 'Order sent. Waiting for the restaurant.', received: 'Order received by the restaurant ✓', preparing: 'Your order has been sent to the kitchen and is being prepared.', ready: 'Your order is ready ✓', out_for_delivery: 'Your order is on the way.', delivered: 'Your order has been delivered. Thank you!', rejected: 'The restaurant could not take this order.', cancelled: 'You cancelled this order.' }[o.status] || 'Your order status is being updated.')}</h2>
      <p class="muted">Last checked: ${new Date(lastCheckedAt).toLocaleTimeString()}</p>
      ${o.reason ? `<p class="msg">${esc(o.reason)}</p>` : ''}<p>Order ${o.number}</p><ul>${o.lines.map(l => `<li>${l.qty} × ${esc(l.name)}</li>`).join('')}</ul><b>Total ${rs(o.total)}</b>
      ${o.status === 'rejected' || (o.status === 'new' && Date.now() - since > 180000) ? `<p class="msg">${call()}</p>` : ''}</div>${o.status === 'new' ? '<button id="cancel" class="wide alt">' + T('Cancel order') + '</button>' : ''}<button id="again" class="wide alt">${T('Order more')}</button><button id="receipt" class="wide alt noprint">${T('Print summary')}</button>${/\d{6,}/.test(String(menu?.phone || '').replace(/[\s-]/g, '')) ? `<a class="callbtn noprint" href="tel:${esc(String(menu.phone).split(/[,/]/)[0].replace(/[^+\d]/g, ''))}">${T('Call restaurant')}</a>` : ''}`;
    }
    // a short buzz when the restaurant answers (not supported on every phone)
    if (o && ['received', 'preparing', 'ready', 'out_for_delivery', 'delivered', 'rejected'].includes(o.status) && o.status !== buzzedStatus && navigator.vibrate) navigator.vibrate([200, 100, 200]);
    if (o) buzzedStatus = o.status;
    if (o) { finished = !['new', 'received', 'preparing', 'ready', 'out_for_delivery'].includes(o.status); say(''); }
  } catch { say('Connection lost. Checking again...'); }
  busy = false;
}
$('done').onclick = async e => {
  if (e.target.id === 'receipt') return print();
  if (e.target.id === 'cancel') {
    if (!confirm('Cancel this order?')) return;
    e.target.disabled = true;
    try { const ok = await rpc('cancel_order', { p_order_id: sent, p_client_ref: ref });
      busy = finished = false; await track(); if (!ok) say('Too late to cancel here.' + call()); }
    catch { e.target.disabled = false; say('Not cancelled yet. Try again.' + call()); }
    return;
  }
  if (e.target.id !== 'again') return; const left = sent; cart = {}; cartSnapshot = {}; sent = since = null; finished = false; ref = uuid(); $('note').value = ''; guestPhone.value = ''; guestName.value = ''; guestRequests.forEach(el => { el.checked = false; }); guestSpice.value = ''; guestAllergy.value = ''; guestCustomRequest.value = ''; guestOccasion.value = ''; save(); say(''); draw(); if (left) renderHistory(); scrollTo(0, 0); await load(); trackEarlier(); };
async function load() {
  if (menuLoading) { menuRefreshQueued = true; return false; }
  menuLoading = true;
  try {
    const nextMenu = await rpc('get_menu', { p_token: token });
    if (!nextMenu) { say('The menu could not be loaded. Please try again or contact the restaurant.'); return false; }
    if (nextMenu.bad) { menu = nextMenu; say('This QR code is not valid. Please call reception.'); return false; }
    if (!Array.isArray(nextMenu.items)) { say('The menu is temporarily unavailable. Please contact the restaurant.'); return false; }
    const nextSignature = JSON.stringify([
      nextMenu.room, nextMenu.hotel, nextMenu.phone, nextMenu.paused, nextMenu.online,
      nextMenu.places || [],
      nextMenu.items.map(i => [i.id,i.category,i.name,i.price,i.available,i.item_code,i.uom,i.description,
        i.image_url,i.dietary_tags,i.allergens,i.is_featured])
    ]);
    const changed = nextSignature !== menuSignature;
    menu = nextMenu;
    CART_SNAPSHOT.restoreMissing(cart,cartSnapshot,menu.items);
    if (changed) {
      const scrollX = window.scrollX, scrollY = window.scrollY;
      menuSignature = nextSignature;
      locationSuggestions.innerHTML = (menu.places || []).map(place => '<option value="' + esc(place) + '"></option>').join('');
      drawCategories();
      draw();
      requestAnimationFrame(() => window.scrollTo(scrollX, scrollY));
    }
    updateLocationHint();
    save();
    renderHistory();
    $('title').textContent = menu.room === 'Universal QR' ? 'Order Menu' : (/^\d+$/.test(String(menu.room)) ? 'Room ' + menu.room : menu.room);
    $('hotel').textContent = menu.hotel;
    if ($('header-subtitle')) $('header-subtitle').textContent = menu.room === 'Universal QR' ? 'Thoughtful dining, wherever you are.' : 'A considered dining experience, delivered to you.';
    const phoneNumbers=String(menu.phone||'').match(/[+0-9][0-9\s()-]{5,}/g)||[];
    $('hotel-phone').innerHTML=phoneNumbers.length?'Restaurant: '+phoneNumbers.map(n=>{const d=n.replace(/\D/g,'');const tel=d.startsWith('977')?'+'+d:'+977'+d.replace(/^0/,'');return '<a href="tel:'+tel+'">'+esc(n)+'</a>';}).join(' · '):'';
    const state = menu.paused ? 'Ordering is temporarily paused by the restaurant. Please try again shortly.' : menu.online ? '' : WHY.OFFLINE + call();
    if (state) say(state); else if (shown) say('');
    shown = state;
    if (lost) { lost = false; if (!state) say(''); }
    return true;
  } catch {
    lost = true;
    say('No connection. Check your internet. Reconnecting automatically…');
    return false;
  } finally {
    menuLoading = false;
    if (menuRefreshQueued) {
      menuRefreshQueued = false;
      setTimeout(() => load(), 0);
    }
  }
}
// Polling remains as a recovery fallback; Realtime signals trigger immediate secure RPC refreshes.
const refreshMenu = () => { if (!document.hidden && !sent && !sending) load(); };
function connectGuestRealtime() {
  if (guestRealtimeRecovery) return;
  guestRealtimeRecovery = RealtimeRecovery.create({
    client: db,
    channelName: 'restroorder-guest-changes',
    retryDelay: RECONNECT.delay,
    onChange: payload => {
      const topic = payload.new?.topic;
      if (topic === 'menu' || topic === 'settings') refreshMenu();
      if (topic === 'orders') { track(); trackEarlier(); }
    },
    onStatus: connected => { guestRealtimeConnected = connected; },
    onSubscribed: () => {
      refreshMenu();
      if (sent) track();
    }
  });
  guestRealtimeRecovery.start();
}
if (token && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(token)) say('This QR code is not valid. Please call reception.');
else if (token) load().then(async ok => {
  if (!ok && !menu) return setTimeout(() => location.reload(), 8000);
  if (menu.bad) return;
  connectGuestRealtime();
  await track();
  trackEarlier();
  setInterval(track, 15000);
  setInterval(trackEarlier, 15000);
  setInterval(refreshMenu, 15000);
  document.addEventListener('visibilitychange', () => { refreshMenu(); track(); trackEarlier(); if (!guestRealtimeConnected && guestRealtimeRecovery) guestRealtimeRecovery.reconnect(); });
});
else say('Scan a restaurant QR code to view the menu.');
addEventListener('offline', () => { lost = true; guestRealtimeConnected = false; say('No internet. Your order is kept on this phone.'); });
addEventListener('online', () => { if (menu) { refreshMenu(); track(); if (!guestRealtimeConnected && guestRealtimeRecovery) guestRealtimeRecovery.reconnect(); } else location.reload(); });
