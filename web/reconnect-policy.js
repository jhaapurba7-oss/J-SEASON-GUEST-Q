(function (root) {
  'use strict';
  // Retry quickly at first, then cap the wait so a disconnected receiver keeps recovering.
  function delay(attempt) {
    const value = Number.isFinite(Number(attempt)) ? Math.max(0, Math.floor(Number(attempt))) : 0;
    return Math.min(30000, 2000 * (2 ** Math.min(value, 4)));
  }
  const api = Object.freeze({ delay });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.RECONNECT_POLICY = api;
})(typeof window !== 'undefined' ? window : globalThis);
