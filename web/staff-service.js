// Waiter calls, bill requests and feedback on the receiver screen.
(() => {
  const panel = document.createElement('section');
  panel.id = 'svc'; panel.className = 'noprint'; panel.setAttribute('aria-live', 'polite'); panel.hidden = true;
  $('app').insertBefore(panel, $('orders'));
  const names = { waiter: '🛎 Waiter', bill: '🧾 Bill', feedback: '★ Feedback' };
  let seen = 0, working = false, alerted = 0;
  async function poll() {
    if (working || !receiverKey || $('app').hidden) return;
    working = true;
    try {
      const rows = await rpc('service_list', { p_device_key: receiverKey });
      panel.hidden = !rows.length;
      panel.innerHTML = rows.map(r => '<div class="svc-card ' + esc(r.kind) + '"><b>' + names[r.kind] + (r.rating ? ' ' + Number(r.rating) + '/5' : '') + '</b> · ' + esc(r.location) +
        ' <small>' + new Date(r.created_at).toLocaleTimeString() + '</small><button type="button" data-done="' + Number(r.id) + '">Done</button></div>').join('');
      const newest = Math.max(0, ...rows.filter(r => r.kind !== 'feedback').map(r => r.id));
      // repeat every 30s until a waiter or bill request is marked Done
      const waiting = rows.some(r => r.kind !== 'feedback');
      if (newest > seen || (waiting && Date.now() - alerted >= 30000)) { seen = Math.max(seen, newest); alerted = Date.now(); beep('new'); }
    } catch {} // the order board already reports connection problems
    working = false;
  }
  panel.onclick = async e => {
    const b = e.target.closest('[data-done]');
    if (!b) return;
    b.disabled = true;
    try { await rpc('service_done', { p_id: Number(b.dataset.done), p_device_key: receiverKey }); await poll(); }
    catch { b.disabled = false; }
  };
  setInterval(poll, 8000);
  poll();
})();
