(function (root) {
  'use strict';

  const FIELDS = Object.freeze({
    '.item-name': 'value',
    '.item-category': 'value',
    '.item-code': 'value',
    '.item-uom': 'value',
    '.price': 'value',
    '.item-order': 'value',
    '.item-description': 'value',
    '.item-dietary': 'value',
    '.item-allergens': 'value',
    '.item-featured': 'checked',
    '.item-available': 'checked'
  });

  function capture(row) {
    const draft = {};
    for (const [selector, property] of Object.entries(FIELDS)) {
      const field = row && row.querySelector(selector);
      if (field) draft[selector] = field[property];
    }
    return draft;
  }

  function apply(row, draft) {
    if (!row || !draft) return false;
    for (const [selector, property] of Object.entries(FIELDS)) {
      const field = row.querySelector(selector);
      if (field && Object.prototype.hasOwnProperty.call(draft, selector)) {
        field[property] = draft[selector];
      }
    }
    return true;
  }

  // Drafts survive redraws and a confirmed browser reload. Storage is best-effort:
  // private browsing/quota restrictions must never prevent the editor from working.
  function createStore(options = {}) {
    const drafts = new Map();
    let storage = null;
    if (Object.prototype.hasOwnProperty.call(options, 'storage')) {
      storage = options.storage;
    } else {
      try { storage = root && root.localStorage; } catch (_) { storage = null; }
    }
    const storageKey = options.storageKey || 'qrelia.menuDrafts.v1';

    function persist() {
      if (!storage) return;
      try {
        if (drafts.size) {
          storage.setItem(storageKey, JSON.stringify([...drafts.entries()]));
        } else {
          storage.removeItem(storageKey);
        }
      } catch (_) {
        // Keep the in-memory draft even when browser storage is unavailable.
      }
    }

    if (storage) {
      try {
        const saved = JSON.parse(storage.getItem(storageKey) || '[]');
        if (Array.isArray(saved)) {
          for (const entry of saved) {
            if (Array.isArray(entry) && entry.length === 2 &&
                (typeof entry[0] === 'string' || typeof entry[0] === 'number') &&
                entry[1] && typeof entry[1] === 'object' && !Array.isArray(entry[1])) {
              drafts.set(String(entry[0]), entry[1]);
            }
          }
        }
      } catch (_) {
        // Ignore malformed/stale browser data; the editor remains usable.
      }
    }

    return Object.freeze({
      capture(id, row) {
        drafts.set(String(id), capture(row));
        persist();
      },
      apply(id, row) {
        const draft = drafts.get(String(id));
        return draft ? apply(row, draft) : false;
      },
      clear(id) {
        const removed = drafts.delete(String(id));
        if (removed) persist();
        return removed;
      },
      clearAll() {
        const hadDrafts = drafts.size > 0;
        drafts.clear();
        if (hadDrafts) persist();
        return hadDrafts;
      },
      has(id) { return drafts.has(String(id)); },
      get size() { return drafts.size; }
    });
  }

  const api = Object.freeze({ capture, apply, createStore });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.MENU_DRAFTS = api;
})(typeof window !== 'undefined' ? window : globalThis);
