// Call waiter, request bill and rate the visit.
(() => {
  if (!token) return;
  const open = document.createElement('button');
  open.type = 'button'; open.className = 'fab service-fab noprint'; open.textContent = '🛎 ' + T('Service');
  const box = document.createElement('dialog');
  box.className = 'dish';
  box.setAttribute('aria-label', T('Service'));
  box.innerHTML = '<h2>' + T('Service') + '</h2><label for="svc-loc">' + T('Room or table number') + '</label><input id="svc-loc" maxlength="80">' +
    '<button type="button" class="wide" data-kind="waiter">' + T('Call waiter') + '</button>' +
    '<button type="button" class="wide alt" data-kind="bill">' + T('Request bill') + '</button>' +
    '<p>' + T('Rate your experience') + '</p><div class="stars">' + [1, 2, 3, 4, 5].map(n => '<button type="button" class="alt" data-kind="feedback" data-rating="' + n + '" aria-label="' + n + ' of 5">' + n + '★</button>').join('') + '</div>' +
    '<p id="svc-msg" role="status"></p><button type="button" class="wide alt" data-close>' + T('Close') + '</button>';
  document.body.append(open, box);
  open.onclick = () => { $('svc-loc').value = $('location').value; $('svc-msg').textContent = ''; box.showModal(); };
  box.onclick = async e => {
    if (e.target === box || e.target.closest('[data-close]')) return box.close();
    const b = e.target.closest('[data-kind]');
    if (!b) return;
    const where = $('svc-loc').value.trim();
    if (!where) return $('svc-loc').focus();
    b.disabled = true;
    try {
      const r = await rpc('request_service', { p_token: token, p_location: where, p_kind: b.dataset.kind, p_rating: Number(b.dataset.rating) || null });
      $('svc-msg').textContent = T({ OK: 'Sent. Thank you!', ALREADY: 'Already sent. Please wait.' }[r] || 'Not sent. Please call the restaurant.');
    } catch { $('svc-msg').textContent = T('Not sent. Please call the restaurant.'); }
    b.disabled = false;
  };
})();
