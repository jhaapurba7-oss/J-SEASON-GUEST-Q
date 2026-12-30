(function (root) {
  'use strict';
  const STAGES = Object.freeze([
    Object.freeze({ status: 'new', title: 'Orders' }),
    Object.freeze({ status: 'received', title: 'Accepted by Receiver' }),
    Object.freeze({ status: 'preparing', title: 'Kitchen' }),
    Object.freeze({ status: 'ready', title: 'Prepared' }),
    Object.freeze({ status: 'out_for_delivery', title: 'Out for delivery' })
  ]);
  const TRANSITIONS = Object.freeze({
    new: Object.freeze({ status: 'received', label: 'Accept order' }),
    received: Object.freeze({ status: 'preparing', label: 'Send to Kitchen' }),
    preparing: Object.freeze({ status: 'ready', label: 'Mark prepared' }),
    ready: Object.freeze({ status: 'out_for_delivery', label: 'Out for delivery' }),
    out_for_delivery: Object.freeze({ status: 'delivered', label: 'Confirm delivered' })
  });
  const PREVIOUS = Object.freeze({
    received: Object.freeze({ status: 'new', label: 'Recall to Orders' }),
    preparing: Object.freeze({ status: 'received', label: 'Recall to Accepted' }),
    ready: Object.freeze({ status: 'preparing', label: 'Recall to Preparing' }),
    out_for_delivery: Object.freeze({ status: 'ready', label: 'Recall to Prepared' })
  });
  const ACTIVE_STATUSES = Object.freeze(STAGES.map(stage => stage.status));
  function next(status) { return TRANSITIONS[status] || null; }
  function previous(status) { return PREVIOUS[status] || null; }
  function elapsedSeconds(start, now) {
    const parsed = typeof start === 'number' ? start : Date.parse(start);
    if (!Number.isFinite(parsed)) return 0;
    return Math.max(0, Math.floor(((now == null ? Date.now() : now) - parsed) / 1000));
  }
  function formatDuration(seconds) {
    const value = Math.max(0, Math.floor(Number(seconds) || 0));
    const hours = Math.floor(value / 3600), minutes = Math.floor((value % 3600) / 60), secs = value % 60;
    return hours ? [hours, minutes, secs].map(n => String(n).padStart(2, '0')).join(':')
      : [minutes, secs].map(n => String(n).padStart(2, '0')).join(':');
  }
  const api = Object.freeze({ STAGES, ACTIVE_STATUSES, next, previous, elapsedSeconds, formatDuration });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.KDS_RULES = api;
})(typeof window !== 'undefined' ? window : globalThis);
