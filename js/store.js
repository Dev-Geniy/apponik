/* Мои приложения и черновик в IndexedDB; без неё (приватный режим) — в памяти. */
(function () {
  'use strict';
  let db = null;
  const memory = new Map();
  const request = (r) => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });

  async function open() {
    try {
      const r = indexedDB.open('blockoapp', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('apps', { keyPath: 'id' });
      db = await request(r);
      for (const a of await request(db.transaction('apps').objectStore('apps').getAll())) memory.set(a.id, a);
    } catch (e) {
      db = null;
    }
  }

  function save(item) {
    item.updated = Date.now();
    memory.set(item.id, item);
    if (db) db.transaction('apps', 'readwrite').objectStore('apps').put(item);
    return item;
  }

  function remove(id) {
    memory.delete(id);
    if (db) db.transaction('apps', 'readwrite').objectStore('apps').delete(id);
  }

  const local = {
    get(key, fallback) { try { const v = localStorage.getItem('blockoapp:' + key); return v === null ? fallback : JSON.parse(v); } catch (e) { return fallback; } },
    set(key, value) { try { localStorage.setItem('blockoapp:' + key, JSON.stringify(value)); } catch (e) { /* место кончилось */ } },
    remove(key) { try { localStorage.removeItem('blockoapp:' + key); } catch (e) { /* нет доступа */ } },
  };

  window.Store = {
    open, save, remove, local,
    get: (id) => memory.get(id),
    apps: () => [...memory.values()].filter((a) => a.id !== 'draft').sort((a, b) => b.updated - a.updated),
    uid: () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
  };
})();
