/* 筆記區的本機儲存（首頁、單元頁、筆記區共用，classic script）。
   卡片清單（小，要能同步讀）放 localStorage；打字內容與手寫筆畫（可能很大）放 IndexedDB。
   卡片 id：構造卡＝"<單元>~<構造 key>"（同一個構造只有一張），自訂卡＝"c~<亂數>"。
   刪除留墓碑（deleted:true），其他裝置同步時才知道要刪。雲端：users/{uid}/notes/{id}，見 shared/notes-sync.js。 */
(function () {
  'use strict';
  var PFX = /\/preview\//.test(location.pathname) ? 'Preview_' : ''; // 預覽版和正式版的本機紀錄分開（同 pages_prep.sh 的做法）
  var LS = PFX + 'hub_notes_v1', DB = PFX + 'HubNotes_DB_v1';
  var META_KEYS = ['mod', 'key', 'en', 'zh', 'href', 'tags', 'createdAt', 'updatedAt', 'deleted', 'hasText', 'hasInk'];

  function blank() { return { v: 1, owner: null, items: {} }; }
  function read() {
    try { var o = JSON.parse(localStorage.getItem(LS) || 'null'); if (o && o.items && typeof o.items === 'object') return o; } catch (e) {}
    return blank();
  }
  var idx = read();
  function write() { try { localStorage.setItem(LS, JSON.stringify(idx)); return true; } catch (e) { return false; } }
  function emit(id, remote) { try { dispatchEvent(new CustomEvent('hubnotes-change', { detail: { id: id, remote: !!remote } })); } catch (e) {} }
  addEventListener('storage', function (e) { if (e.key === LS) { idx = read(); emit(null, true); } }); // 別的分頁改了

  // ---- IndexedDB：id → { text, ink } ----
  function idb(mode, fn) {
    return new Promise(function (res) {
      try {
        var req = indexedDB.open(DB, 1);
        req.onupgradeneeded = function () { if (!req.result.objectStoreNames.contains('kv')) req.result.createObjectStore('kv'); };
        req.onerror = function () { res(null); };
        req.onsuccess = function () {
          var db = req.result, out = null;
          try {
            var tx = db.transaction('kv', mode), st = tx.objectStore('kv');
            fn(st, function (v) { out = v; });
            tx.oncomplete = function () { db.close(); res(out); };
            tx.onerror = tx.onabort = function () { db.close(); res(null); };
          } catch (e) { db.close(); res(null); }
        };
      } catch (e) { res(null); }
    });
  }
  function getBody(id) {
    return idb('readonly', function (st, set) { var g = st.get(id); g.onsuccess = function () { set(g.result || null); }; })
      .then(function (b) { return { text: (b && typeof b.text === 'string') ? b.text : '', ink: (b && b.ink && Array.isArray(b.ink.s)) ? b.ink : null }; });
  }
  function setBody(id, body) { return idb('readwrite', function (st, set) { st.put(body, id); set(true); }); }
  function delBody(id) { return idb('readwrite', function (st, set) { st.delete(id); set(true); }); }

  function now(prev) { var t = Date.now(); return prev && t <= prev ? prev + 1 : t; } // 同一毫秒連改兩次也要比上一版新
  function cleanTags(a) {
    var out = [];
    (Array.isArray(a) ? a : []).forEach(function (t) { t = String(t).replace(/^#+/, '').trim().slice(0, 24); if (t && out.indexOf(t) < 0) out.push(t); });
    return out.slice(0, 20);
  }
  function idFor(mod, key) { return mod + '~' + key; }
  function live(m) { return !!m && !m.deleted; }

  var N = {
    idFor: idFor,
    list: function () {
      return Object.keys(idx.items).map(function (id) { return Object.assign({ id: id }, idx.items[id]); }).filter(live)
        .sort(function (a, b) { return (b.updatedAt || 0) - (a.updatedAt || 0); });
    },
    get: function (id) { var m = idx.items[id]; return live(m) ? Object.assign({ id: id }, m) : null; },
    has: function (mod, key) { return live(idx.items[idFor(mod, key)]); },
    tags: function () { // 所有用過的標籤，依使用次數
      var c = {};
      N.list().forEach(function (m) { (m.tags || []).forEach(function (t) { c[t] = (c[t] || 0) + 1; }); });
      return Object.keys(c).sort(function (a, b) { return c[b] - c[a] || a.localeCompare(b); }).map(function (t) { return [t, c[t]]; });
    },
    // meta：{ mod, key, en, zh, href }；構造卡沿用固定 id，自訂卡（沒有 key）給亂數 id
    add: function (meta) {
      var id = meta.id || (meta.key ? idFor(meta.mod, meta.key) : 'c~' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7));
      var old = idx.items[id];
      if (live(old)) return id;
      var t = now(old && old.updatedAt);
      idx.items[id] = { mod: meta.mod || '', key: meta.key || '', en: String(meta.en || '').slice(0, 200), zh: String(meta.zh || '').slice(0, 200), href: String(meta.href || '').slice(0, 300),
        tags: cleanTags(meta.tags), createdAt: t, updatedAt: t, hasText: false, hasInk: false, dirty: true };
      if (meta.tier) { idx.items[id].tier = meta.tier; idx.items[id].tierLabel = meta.tierLabel || ''; }
      write(); emit(id);
      return id;
    },
    update: function (id, patch) {
      var m = idx.items[id]; if (!live(m)) return;
      if ('en' in patch) m.en = String(patch.en).slice(0, 200);
      if ('zh' in patch) m.zh = String(patch.zh).slice(0, 200);
      if ('tags' in patch) m.tags = cleanTags(patch.tags);
      m.updatedAt = now(m.updatedAt); m.dirty = true;
      write(); emit(id);
    },
    // 標示等級（醒目／重要／一般）：從單元資料推得，只存本機、不上雲端（每台裝置自己補），也不算一次修改
    setTier: function (id, tier, label) {
      var m = idx.items[id]; if (!live(m) || (m.tier === tier && m.tierLabel === label)) return;
      m.tier = tier; m.tierLabel = label || ''; write(); emit(id, true);
    },
    remove: function (id) {
      var m = idx.items[id]; if (!live(m)) return Promise.resolve();
      idx.items[id] = { mod: m.mod, key: m.key, deleted: true, createdAt: m.createdAt, updatedAt: now(m.updatedAt), dirty: true };
      write(); emit(id);
      return delBody(id);
    },
    getBody: getBody,
    putBody: function (id, body) {
      var m = idx.items[id]; if (!live(m)) return Promise.resolve(false);
      var text = String(body.text || ''), ink = body.ink && body.ink.s && body.ink.s.length ? body.ink : null;
      m.hasText = !!text.trim(); m.hasInk = !!ink; m.updatedAt = now(m.updatedAt); m.dirty = true;
      write();
      return setBody(id, { text: text, ink: ink }).then(function (ok) { emit(id); return ok; });
    },

    // ---- 同步用 ----
    owner: function () { return idx.owner || null; },
    claim: function (uid) { idx.owner = uid; write(); },
    hasLocal: function () { return Object.keys(idx.items).length > 0; },
    dirtyCount: function () { return Object.keys(idx.items).filter(function (id) { return idx.items[id].dirty; }).length; },
    items: function () { return idx.items; },
    // 雲端文件 → 寫進本機（比本機新的才會被叫到）
    applyRemote: function (id, d) {
      var t = +d.updatedAt || 0;
      if (d.deleted) {
        idx.items[id] = { mod: d.mod || '', key: d.key || '', deleted: true, createdAt: +d.createdAt || t, updatedAt: t };
        write(); emit(id, true);
        return delBody(id);
      }
      var ink = null; try { ink = d.ink ? JSON.parse(d.ink) : null; } catch (e) { ink = null; }
      if (ink && !Array.isArray(ink.s)) ink = null;
      var text = typeof d.text === 'string' ? d.text : '', old = idx.items[id] || {};
      idx.items[id] = { mod: d.mod || '', key: d.key || '', en: d.en || '', zh: d.zh || '', href: d.href || '', tags: cleanTags(d.tags),
        createdAt: +d.createdAt || t, updatedAt: t, hasText: !!text.trim(), hasInk: !!(ink && ink.s.length) };
      if (old.tier && old.key === (d.key || '')) { idx.items[id].tier = old.tier; idx.items[id].tierLabel = old.tierLabel; }
      write();
      return setBody(id, { text: text, ink: ink }).then(function () { emit(id, true); });
    },
    // 本機 → 雲端文件
    toDoc: function (id) {
      var m = idx.items[id]; if (!m) return Promise.resolve(null);
      if (m.deleted) return Promise.resolve({ mod: m.mod || '', key: m.key || '', deleted: true, createdAt: m.createdAt || m.updatedAt, updatedAt: m.updatedAt });
      return getBody(id).then(function (b) {
        var d = {};
        META_KEYS.forEach(function (k) { if (k in m) d[k] = m[k]; });
        d.deleted = false; d.text = b.text; d.ink = b.ink ? JSON.stringify(b.ink) : '';
        return d;
      });
    },
    // 只有在上傳期間沒有再被改過才算乾淨
    markClean: function (id, updatedAt) { var m = idx.items[id]; if (m && m.updatedAt === updatedAt && m.dirty) { delete m.dirty; write(); } },
    plan: plan
  };

  // 純函式：本機 meta 與雲端文件比 updatedAt，新的贏（同時間以雲端為準）。回傳要拉下來與要推上去的 id。
  function plan(local, remote) {
    var pull = [], push = [], seen = {};
    Object.keys(remote || {}).concat(Object.keys(local || {})).forEach(function (id) {
      if (seen[id]) return; seen[id] = 1;
      var L = local[id], R = remote[id], lt = L ? +L.updatedAt || 0 : -1, rt = R ? +R.updatedAt || 0 : -1;
      if (R && rt > lt) pull.push(id);
      else if (L && lt > rt) push.push(id);
    });
    return { pull: pull, push: push };
  }

  window.HubNotes = N;
})();
