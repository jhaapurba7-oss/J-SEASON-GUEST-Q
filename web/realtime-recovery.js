(function (root) {
  'use strict';

  function create(options) {
    const client = options.client;
    const channelName = options.channelName;
    const onChange = options.onChange || function () {};
    const onStatus = options.onStatus || function () {};
    const onSubscribed = options.onSubscribed || function () {};
    const retryDelay = options.retryDelay || (attempt => Math.min(30000, 2000 * (2 ** Math.min(attempt, 4))));
    const schedule = options.setTimeout || setTimeout;
    const cancel = options.clearTimeout || clearTimeout;
    let channel = null;
    let retryTimer = null;
    let attempts = 0;
    let stopped = false;
    let connected = false;

    function remove(current) {
      try { return Promise.resolve(client.removeChannel(current)).catch(function () {}); }
      catch (_) { return Promise.resolve(); }
    }

    function retry(current, immediate) {
      if (stopped || channel !== current) return;
      if (retryTimer !== null) {
        if (!immediate) return;
        cancel(retryTimer);
        retryTimer = null;
      }
      const wait = immediate ? 0 : Math.max(0, Number(retryDelay(attempts++)) || 0);
      retryTimer = schedule(function () {
        retryTimer = null;
        if (stopped || channel !== current) return;
        channel = null;
        connected = false;
        remove(current).then(function () {
          if (!stopped) connect();
        });
      }, wait);
    }

    function connect() {
      if (stopped || channel) return;
      let next;
      try {
        next = client.channel(channelName)
          .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'app_change_events' }, function (payload) {
            if (!stopped && channel === next) onChange(payload);
          });
        channel = next;
        next.subscribe(function (status) {
          if (stopped || channel !== next) return;
          connected = status === 'SUBSCRIBED';
          onStatus(connected, status);
          if (connected) {
            if (retryTimer !== null) { cancel(retryTimer); retryTimer = null; }
            attempts = 0;
            onSubscribed();
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
            retry(next, false);
          }
        });
      } catch (error) {
        connected = false;
        onStatus(false, 'CHANNEL_ERROR');
        if (next) {
          channel = next;
          retry(next, false);
        } else {
          const wait = Math.max(0, Number(retryDelay(attempts++)) || 0);
          retryTimer = schedule(function () { retryTimer = null; connect(); }, wait);
        }
      }
    }

    return {
      start: connect,
      reconnect: function () {
        if (stopped) return;
        if (channel) retry(channel, true);
        else connect();
      },
      stop: function () {
        stopped = true;
        if (retryTimer !== null) { cancel(retryTimer); retryTimer = null; }
        const current = channel;
        channel = null;
        connected = false;
        return current ? remove(current) : Promise.resolve();
      },
      isConnected: function () { return connected; }
    };
  }

  root.RealtimeRecovery = Object.freeze({ create });
  if (typeof module !== 'undefined' && module.exports) module.exports = root.RealtimeRecovery;
})(typeof window !== 'undefined' ? window : globalThis);
