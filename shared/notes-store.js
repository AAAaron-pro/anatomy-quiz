/* 筆記區的本機儲存（首頁、單元頁、筆記區共用，classic script）。
   卡片清單（小，要能同步讀）放 localStorage；打字內容與手寫筆畫（可能很大）放 IndexedDB。
   卡片 id：構造卡＝"<單元>~<構造 key>"（同一個構造只有一張），自訂卡＝"c~<亂數>"，衝突副本＝"c~conflict-<亂數>"。
   刪除留墓碑（deleted:true），其他裝置同步時才知道要刪。雲端：users/{uid}/notes/{id}，見 shared/notes-sync.js。
   清單的 cur＝筆記增量同步讀到哪裡 { uid, t: 最晚的雲端 sAt（微秒）, full: 上次整包同步的時間 }（shared/notes-sync.js），跟著清單一起：清掉本機、換帳號就重新整包同步。
   只存本機、不上雲端的欄位：dirty（待同步）、isNew（還沒上過雲端）、sv（上次同步時雲端那份的 updatedAt）、bv（內文版本）、tier／tierLabel、墓碑的 was／delAt（復原用）。
   事件：hubnotes-change { id, ids, remote }（remote＝別的分頁或雲端改的）、hubnotes-store { ok, why }（清單寫不進這台裝置）。 */
(function () {
  'use strict';
  var PFX = /\/preview\//.test(location.pathname) ? 'Preview_' : ''; // 預覽版和正式版的本機紀錄分開（同 pages_prep.sh 的做法）
  var LS = PFX + 'hub_notes_v1', DB = PFX + 'HubNotes_DB_v1', PEND = PFX + 'hub_notes_pending_v1';
  var META_KEYS = ['mod', 'key', 'en', 'zh', 'href', 'tags', 'createdAt', 'updatedAt', 'deleted', 'hasText', 'hasInk'];
  // 雲端一張卡的上限（firestore.rules：text < 100000 字、ink < 900000 字元；Firestore 一份文件 1 MiB）
  var LIMIT = { text: 100000, ink: 890000, doc: 1000000 };
  // 刪掉的卡，內文多留一天：筆記區的「最近刪除」可以復原（b10 #11）。
  // shortcut: 只在開頁面時清（purge），所以實際保留的是「一天後第一次開頁面」為止；要精準到期再加計時器
  // shortcut（b15 T6）：delAt 用這台的時鐘；刪除時時鐘慢、之後校時，會提早清掉（沒有可信的時間來源，這裡不處理）
  var TRASH_MS = 864e5;
  function expired(m) { return Date.now() - (m.delAt || 0) > TRASH_MS; }
  var FAIL = {};

  function note(type, detail) { try { dispatchEvent(new CustomEvent(type, { detail: detail })); } catch (e) {} }
  function emit(ids, remote) {
    if (typeof ids === 'string') ids = [ids];
    note('hubnotes-change', { id: ids.length === 1 ? ids[0] : null, ids: ids, remote: !!remote });
  }
  function str(v, n) { return (typeof v === 'string' ? v : v == null ? '' : String(v)).slice(0, n); }
  // 同一毫秒連改兩次也要比上一版新。這台的時鐘比上一版慢時（別台時鐘快）往後跳一小段亂數：兩台各自離線改同一張卡才不會剛好得到同一個時間、被當成同一版
  // shortcut: 亂數只有 1000 種，兩台剛好跳到同一個值（約 1/1000）仍會被當成同一版；真的撞到再改成 updatedAt＋裝置 id 一起比
  function now(prev) { var t = Date.now(); return prev && t <= prev ? prev + 1 + Math.floor(Math.random() * 1000) : t; }
  function ver() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  var lastTick = 0;
  function tick() { var t = Date.now(); return (lastTick = t > lastTick ? t : lastTick + 1); } // 這個分頁裡嚴格遞增：暫存與「寫到哪一刻」比先後用
  function cleanTags(a) {
    var out = [];
    (Array.isArray(a) ? a : []).forEach(function (t) { t = String(t).replace(/^#+/, '').trim().slice(0, 24); if (t && out.indexOf(t) < 0) out.push(t); });
    return out.slice(0, 20);
  }
  function idFor(mod, key) { return mod + '~' + key; }
  function live(m) { return !!m && !m.deleted; }

  // ---- 卡片清單（localStorage）----
  var health = { ok: true, corrupt: '' };
  function blank() { return { v: 1, owner: null, items: {} }; }
  // 一筆卡片的型別防護：0＝不是物件（丟掉）、1＝沒問題、2＝有欄位型別不對，已轉成對的
  function fix(m) {
    if (!m || typeof m !== 'object' || Array.isArray(m)) return 0;
    if (typeof m.updatedAt === 'number' && typeof m.mod === 'string' && (m.deleted || (typeof m.en === 'string' && typeof m.zh === 'string' && Array.isArray(m.tags)))) return 1;
    m.updatedAt = +m.updatedAt || 0; m.createdAt = +m.createdAt || m.updatedAt; m.mod = str(m.mod, 40); m.key = str(m.key, 200);
    if (!m.deleted) { m.en = str(m.en, 200); m.zh = str(m.zh, 200); m.href = str(m.href, 300); m.tags = cleanTags(m.tags); }
    return 2;
  }
  // 讀不出來或型別不對的原字串先留一份，之後寫入才不會把救得回來的東西蓋掉；留不住就先不准寫入
  // shortcut: 最多留 3 份（舊的先丟），清單連續壞掉 4 次以上最早那份會不見；要全留得改存 IndexedDB
  function keepRaw(raw) {
    try {
      var ks = Object.keys(localStorage).filter(function (k) { return k.indexOf(LS + '_corrupt_') === 0; }).sort();
      var same = ks.filter(function (k) { return localStorage.getItem(k) === raw; })[0];
      if (same) return same;
      while (ks.length >= 3) localStorage.removeItem(ks.shift());
      var k = LS + '_corrupt_' + Date.now();
      localStorage.setItem(k, raw);
      return k;
    } catch (e) { return ''; }
  }
  function read() {
    var raw = null, o = null, bad = false, out = blank();
    try { raw = localStorage.getItem(LS); } catch (e) {}
    if (raw == null || raw === 'null') return out;
    try { o = JSON.parse(raw); } catch (e) { bad = true; }
    if (o && typeof o === 'object' && !Array.isArray(o) && o.items && typeof o.items === 'object' && !Array.isArray(o.items)) {
      out.owner = typeof o.owner === 'string' ? o.owner : null;
      Object.keys(o.items).forEach(function (id) { var f = fix(o.items[id]); if (f) out.items[id] = o.items[id]; if (f !== 1) bad = true; });
      if (!bad && o.cur && typeof o.cur === 'object') out.cur = o.cur; // 清單有修補過（可能少了卡）就不沿用：下次整包同步補回來
    } else bad = true;
    if (bad) { health.corrupt = keepRaw(raw) || 'lost'; note('hubnotes-store', { ok: health.ok, why: 'corrupt' }); }
    return out;
  }
  var idx = read();
  function write() {
    var ok = health.corrupt !== 'lost'; // 壞掉的清單備份不了：不蓋掉它
    if (ok) try { localStorage.setItem(LS, JSON.stringify(idx)); unsaved = false; } catch (e) { ok = false; }
    if (!ok || !health.ok) { health.ok = ok; note('hubnotes-store', { ok: ok, why: ok ? '' : health.corrupt === 'lost' ? 'corrupt' : 'quota' }); }
    return ok;
  }
  // 別的分頁改了：找出哪幾張變了，開著那張卡的編輯器才知道要重載
  addEventListener('storage', function (e) {
    if (e.key !== LS && e.key != null) return;
    var old = idx.items, ids = [];
    idx = read();
    Object.keys(Object.assign({}, old, idx.items)).forEach(function (id) {
      var a = old[id], b = idx.items[id];
      if (!a || !b || a.updatedAt !== b.updatedAt || !a.deleted !== !b.deleted || a.tier !== b.tier || a.bv !== b.bv || String(a.tags) !== String(b.tags)) ids.push(id); // 標籤：同步時合起來的標籤不改 updatedAt
    });
    if (ids.length) emit(ids, true);
  });

  // ---- IndexedDB：id → { text, ink, bak }（bak＝剛清除的手寫，復原用，只存本機）；連線留著重用，交易照呼叫順序執行 ----
  var dbp = null;
  function open() {
    return dbp || (dbp = new Promise(function (res) {
      try {
        var req = indexedDB.open(DB, 1);
        req.onupgradeneeded = function () { if (!req.result.objectStoreNames.contains('kv')) req.result.createObjectStore('kv'); };
        req.onerror = req.onblocked = function () { dbp = null; res(null); };
        req.onsuccess = function () { var db = req.result; db.onclose = db.onversionchange = function () { dbp = null; try { db.close(); } catch (e) {} }; res(db); };
      } catch (e) { dbp = null; res(null); }
    }));
  }
  // 成功回 fn 交出來的值，任何失敗回 FAIL（不再把「讀不到」當成「空白」）
  function tx(mode, fn, again) {
    return open().then(function (db) {
      if (!db) return FAIL;
      return new Promise(function (res) {
        var out, t;
        try { t = db.transaction('kv', mode); } catch (e) { dbp = null; res(again ? FAIL : tx(mode, fn, true)); return; } // 連線被瀏覽器關掉：重開一次
        t.oncomplete = function () { res(out); };
        t.onerror = t.onabort = function () { res(FAIL); };
        try { fn(t.objectStore('kv'), function (v) { out = v; }); } catch (e) { try { t.abort(); } catch (e2) {} res(FAIL); }
      });
    });
  }
  function inkOk(k) { return k && Array.isArray(k.s) && k.s.length ? k : null; }
  function norm(b) { b = b || {}; var ink = inkOk(b.ink); return { text: str(b.text), ink: ink, bak: ink ? null : inkOk(b.bak) }; }
  function setBody(id, b) { return tx('readwrite', function (st) { st.put({ text: b.text, ink: b.ink, bak: b.bak }, id); }).then(function (r) { return r !== FAIL; }); }
  function delBody(id) { return tx('readwrite', function (st) { st.delete(id); }).then(function (r) { return r !== FAIL; }); }

  // ---- 暫存（localStorage，同步寫）：離開頁面來不及等 IndexedDB、或 IndexedDB 寫不進去時，內文先放這裡；讀的時候以它為準，下次開啟補寫回去 ----
  function pend() { try { var o = JSON.parse(localStorage.getItem(PEND) || 'null'); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch (e) { return {}; } }
  function pendSet(p) { try { if (Object.keys(p).length) localStorage.setItem(PEND, JSON.stringify(p)); else localStorage.removeItem(PEND); return true; } catch (e) { return false; } }
  function unpend(id, upTo) { var p = pend(); if (p[id] && (upTo == null || p[id].t <= upTo)) { delete p[id]; pendSet(p); } }
  function stash(id, m, b) {
    var p = pend(), t = tick(), full;
    p[id] = { text: b.text, ink: b.ink, bak: b.bak, t: t };
    full = pendSet(p);
    if (!full) { p[id] = { text: b.text, t: t }; if (!pendSet(p)) return false; } // 手寫太大放不下：至少留住文字，手寫維持上次存好的
    m.hasText = !!b.text.trim(); if (full) m.hasInk = !!b.ink;
    m.updatedAt = now(m.updatedAt); m.dirty = true; m.bv = ver();
    return write();
  }
  function getBody(id) {
    var p = pend()[id]; // 呼叫當下的暫存（之後才寫的暫存不算，putBody 要靠這個讀到「被蓋掉之前」的那一版）
    return tx('readonly', function (st, set) { var g = st.get(id); g.onsuccess = function () { set(g.result || null); }; }).then(function (raw) {
      var b = norm(raw === FAIL ? null : raw);
      if (p) { b.text = str(p.text); if ('ink' in p) { b.ink = inkOk(p.ink); b.bak = b.ink ? null : inkOk(p.bak); } }
      if (raw === FAIL && !(p && 'ink' in p)) b.failed = true; // 讀不到（不是空白）：呼叫端不可以拿它去蓋掉原本的內容
      return b;
    });
  }
  function recover() { // 上次離開時暫存的內文補寫回 IndexedDB
    var p = pend();
    Object.keys(p).forEach(function (id) {
      var m = idx.items[id];
      if (!m || (m.deleted && !m.was)) { unpend(id, p[id].t); return; }
      getBody(id).then(function (b) { return setBody(id, b); }).then(function (ok) { if (ok) unpend(id, p[id].t); });
    });
  }
  function purge() { // 過了復原期限的墓碑：真的刪掉內文
    var ids = Object.keys(idx.items).filter(function (id) { var m = idx.items[id]; return m.deleted && m.was && expired(m); });
    if (!ids.length) return;
    tx('readwrite', function (st) { ids.forEach(function (id) { st.delete(id); }); }).then(function (r) {
      if (r === FAIL) return;
      ids.forEach(function (id) { var m = idx.items[id]; if (m && m.deleted) { delete m.was; delete m.delAt; } unpend(id); });
      write();
    });
  }
  // 留一份副本卡（衝突時不讓任何一邊的內容不見）；id 含 conflict，帶「衝突副本」標籤
  function fnv(s) { var h = 0x811c9dc5; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(36); }
  // key（同步時給：[哪一邊, 卡片 id, 那一版的 updatedAt]）：同一份內容只留一張副本。兩個分頁同時同步同一個衝突、
  // 或拉雲端寫不進這台而重試時，算出的是同一個 id，已經有了（含已被刪掉的）就不再建（b7 N4、N5）
  function copyCard(m, b, key) {
    var id = 'c~conflict-' + (key ? key[0] + (+key[2] || 0).toString(36) + fnv(key[1]) : ver()), t = Date.now();
    if (key && idx.items[id]) return Promise.resolve(id);
    return setBody(id, { text: b.text, ink: b.ink, bak: null }).then(function (ok) {
      if (!ok) return '';
      idx.items[id] = { mod: m.mod || '', key: '', en: m.en || '', zh: str((m.zh || '') + '（衝突副本）', 200), href: m.href || '', tags: cleanTags(['衝突副本'].concat(m.tags || [])),
        createdAt: t, updatedAt: t, hasText: !!b.text.trim(), hasInk: !!b.ink, dirty: true, isNew: true, bv: ver() };
      if (m.tier) { idx.items[id].tier = m.tier; idx.items[id].tierLabel = m.tierLabel || ''; }
      write(); emit(id);
      return id;
    });
  }
  function inkHas(a, b) { // 手寫 a 是否包含 b 的每一筆
    if (!b) return true; if (!a) return false;
    var have = {}; a.s.forEach(function (x) { have[JSON.stringify(x)] = 1; });
    return b.s.every(function (x) { return have[JSON.stringify(x)]; });
  }
  function parseInk(s) { try { return s ? JSON.parse(s) : null; } catch (e) { return null; } }
  var unsaved = false; // markClean 改了清單還沒寫
  // 打字與手寫用掉雲端上限的比例（≥1＝這張卡雲端收不下）；inkLen＝手寫 JSON 字串長度
  // shortcut: 其他欄位（名稱、標籤、時間）一律估 4000 位元組；欄位變多或變長時要改成真的算整份文件
  function usage(text, inkLen) { return { text: text.length / LIMIT.text, ink: inkLen / LIMIT.ink, doc: (utf8(text) + inkLen + 4000) / LIMIT.doc }; }
  function utf8(s) { return new TextEncoder().encode(s).length; } // Firestore 文件大小算的是 UTF-8 位元組（emoji 4 個，不是 6 個）

  var N = {
    idFor: idFor,
    health: function () { return { ok: health.ok, corrupt: health.corrupt }; },
    list: function () {
      return Object.keys(idx.items).map(function (id) { return Object.assign({ id: id }, idx.items[id]); }).filter(live)
        .sort(function (a, b) { return (b.updatedAt || 0) - (a.updatedAt || 0); });
    },
    get: function (id) { var m = idx.items[id]; return live(m) ? Object.assign({ id: id }, m) : null; },
    has: function (mod, key) { return live(idx.items[idFor(mod, key)]); },
    tags: function () { // 所有用過的標籤，依使用次數
      var c = Object.create(null);
      N.list().forEach(function (m) { (m.tags || []).forEach(function (t) { c[t] = (c[t] || 0) + 1; }); });
      return Object.keys(c).sort(function (a, b) { return c[b] - c[a] || a.localeCompare(b); }).map(function (t) { return [t, c[t]]; });
    },
    // meta：{ mod, key, en, zh, href }；構造卡沿用固定 id，自訂卡（沒有 key）給亂數 id
    add: function (meta) {
      var id = meta.id || (meta.key ? idFor(meta.mod, meta.key) : 'c~' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7));
      var old = idx.items[id];
      if (live(old)) return id;
      var t = now(old && old.updatedAt);
      idx.items[id] = { mod: meta.mod || '', key: meta.key || '', en: str(meta.en, 200), zh: str(meta.zh, 200), href: str(meta.href, 300),
        tags: cleanTags(meta.tags), createdAt: t, updatedAt: t, hasText: false, hasInk: false, dirty: true };
      if (!old) idx.items[id].isNew = true;
      else if (old.was) { delBody(id); unpend(id); } // 蓋過還在復原期限內的墓碑：舊內文不可以跑進新卡
      if (meta.tier) { idx.items[id].tier = meta.tier; idx.items[id].tierLabel = meta.tierLabel || ''; }
      write(); emit(id);
      return id;
    },
    update: function (id, patch) {
      var m = idx.items[id]; if (!live(m)) return false;
      if ('en' in patch) m.en = str(patch.en, 200);
      if ('zh' in patch) m.zh = str(patch.zh, 200);
      if ('tags' in patch) m.tags = cleanTags(patch.tags);
      m.updatedAt = now(m.updatedAt); m.dirty = true;
      var ok = write(); emit(id);
      return ok;
    },
    // 標示等級（醒目／重要／一般）：從單元資料推得，只存本機、不上雲端（每台裝置自己補），也不算一次修改。list：[[id, tier, label], …]，整批只寫一次
    setTiers: function (list) {
      var ids = [];
      list.forEach(function (x) {
        var m = idx.items[x[0]], label = x[2] || '';
        if (!live(m) || (m.tier === x[1] && m.tierLabel === label)) return;
        m.tier = x[1]; m.tierLabel = label; ids.push(x[0]);
      });
      if (ids.length) { write(); emit(ids, true); }
    },
    // 刪除：留墓碑；原本的卡與內文先留著（was），restore 可以復原，過了期限才真的清掉內文
    remove: function (id) {
      var m = idx.items[id]; if (!live(m)) return Promise.resolve(false);
      idx.items[id] = { mod: m.mod, key: m.key, deleted: true, createdAt: m.createdAt, updatedAt: now(m.updatedAt), dirty: true, was: m, delAt: Date.now() };
      if (m.sv != null) idx.items[id].sv = m.sv;
      if (m.isNew) idx.items[id].isNew = true;
      var ok = write(); emit(id);
      return Promise.resolve(ok);
    },
    restore: function (id) {
      var t = idx.items[id]; if (!t || !t.deleted || !t.was || expired(t)) return false; // 過期的：purge 可能正在清內文（b15 T7）
      var m = t.was; m.updatedAt = now(t.updatedAt); m.dirty = true;
      idx.items[id] = m;
      var ok = write(); emit(id);
      return ok;
    },
    // 還沒上過雲端的卡（例如開了沒寫的空白卡）：整筆拿掉，不留墓碑；上過雲端的照一般刪除
    discard: function (id) {
      var m = idx.items[id]; if (!live(m)) return;
      if (!m.isNew) { N.remove(id); return; }
      delete idx.items[id]; unpend(id); delBody(id);
      write(); emit(id);
    },
    getBody: getBody,
    // 存內文。opt.leaving＝正要離開頁面：先同步寫進暫存再寫 IndexedDB；opt.base＝編輯器載入時的內文版本（bv），對不上表示別的分頁／裝置改過，被蓋掉的那版另存副本。
    // 回傳 { code, bv, copy }。code：ok、stashed（IndexedDB 寫不進去，先放暫存）、list（內文存了但清單寫不進去）、fail（都存不了）、gone（卡已刪除）
    putBody: function (id, body, opt) {
      opt = opt || {};
      var m = idx.items[id]; if (!live(m)) return Promise.resolve({ code: 'gone' });
      var b = norm(body), stashed = false, clash = 'base' in opt && opt.base !== m.bv;
      var before = clash ? getBody(id) : Promise.resolve(null);
      if (opt.leaving) stashed = stash(id, m, b);
      else if (!m.dirty) { m.dirty = true; write(); } // 內文寫進去之前先標記待同步，中途被關掉也不會漏推
      var t0 = tick(); // 這次寫成功後，只清掉到這一刻為止的暫存（別的分頁之後才暫存的要留著）
      return before.then(function (old) {
        var keep = old && !old.failed && (old.text !== b.text || JSON.stringify(old.ink) !== JSON.stringify(b.ink)) && (old.text.trim() || old.ink);
        return keep ? copyCard(m, old) : '';
      }).then(function (copy) {
        return setBody(id, b).then(function (ok) {
          var m = idx.items[id];
          if (!live(m)) return { code: 'gone' };
          if (!ok) { stashed = stashed || stash(id, m, b); emit(id); return { code: stashed ? 'stashed' : 'fail', bv: m.bv, copy: copy }; }
          unpend(id, t0);
          if (!opt.leaving) { m.updatedAt = now(m.updatedAt); m.bv = ver(); } // 內文確定寫進去才換版本：別的分頁收到通知時讀得到新內容
          m.hasText = !!b.text.trim(); m.hasInk = !!b.ink; m.dirty = true;
          var w = write(); emit(id);
          return { code: w ? 'ok' : 'list', bv: m.bv, copy: copy };
        });
      });
    },
    // putBody 的結果 → 編輯器的狀態文字（筆記區與臨時筆記共用，兩邊講的才會一樣）
    SAVED: { ok: '已存在這台裝置', stashed: '已暫存在這台裝置（筆記資料庫寫不進去，下次開啟會再補寫）', list: '沒存到：這台裝置的儲存空間滿了', fail: '沒存到：這台裝置存不下（儲存空間不足？）', gone: '沒存到：這張卡已經被刪除了' },
    // 雲端收不下的原因（收得下回空字串）；同步前先擋，不把注定被拒絕的卡送出去
    tooBig: function (text, inkLen) {
      var u = usage(text, inkLen);
      return u.text >= 1 ? '打字超過 ' + LIMIT.text / 10000 + ' 萬字' : u.ink >= 1 ? '手寫太多' : u.doc >= 1 ? '打字加手寫太大' : '';
    },
    // 給編輯器的提示文字：快到上限就先講，超過就說明這張卡不會同步
    limitNote: function (body) {
      var text = str(body.text), inkLen = body.ink ? JSON.stringify(body.ink).length : 0, u = usage(text, inkLen), big = N.tooBig(text, inkLen), pc = function (x) { return Math.round(x * 100) + '%'; };
      if (big) return big + '，這張卡不會同步到雲端（仍存在這台裝置）' + (u.text >= 1 ? '' : '；可以另開一張卡接著寫');
      if (u.text >= 0.8) return '打字已用雲端上限的 ' + pc(u.text) + '（' + LIMIT.text / 10000 + ' 萬字，超過就不會同步）';
      if (u.ink >= 0.8 || u.doc >= 0.8) return '手寫已用雲端上限的 ' + pc(Math.max(u.ink, u.doc)) + '（超過就不會同步，可以另開一張卡）';
      return '';
    },
    // 編輯器存檔（筆記區與臨時筆記共用：兩邊的狀態文字、上限提醒、衝突提示才會一樣，b10 #2、#5）。
    // ed＝這個編輯器（這次打開的這張卡）的狀態 { base, warned }，會被更新：base＝內文版本（交給 putBody 比對有沒有被別的分頁／裝置改過）、warned＝已提醒過的上限等級。
    // 回傳 { code, ok（內文存住了）, saved（狀態列文字）, tips（要跳出來的提示） }
    save: function (id, body, leaving, ed) {
      return N.putBody(id, body, leaving ? { leaving: true, base: ed.base } : { base: ed.base }).then(function (r) {
        if (r.code !== 'gone') ed.base = r.bv; // 清單沒寫成（list）內文也可能已經換版：一律跟上，下次存檔才不會把自己上一版當成別人改的
        var ok = r.code === 'ok' || r.code === 'stashed', lim = r.code === 'ok' ? N.limitNote(body) : '', lv = !lim ? 0 : /不會同步到雲端/.test(lim) ? 2 : 1, tips = [];
        if (r.copy) tips.push('這張卡剛才在別的分頁或裝置也改過：那一版另存成「衝突副本」卡，這裡存的是你現在寫的');
        if (lv > (ed.warned || 0)) tips.push(lim); // 快到上限、超過上限各提醒一次
        ed.warned = lv;
        if (!ok && !leaving) tips.push(N.SAVED[r.code] || N.SAVED.fail);
        return { code: r.code, ok: ok, saved: (N.SAVED[r.code] || N.SAVED.fail) + (lim ? '・' + lim : ''), tips: tips };
      });
    },
    // 還能復原的刪除（內文還沒清掉），最近刪的在前：筆記區的「最近刪除」
    trash: function () {
      return Object.keys(idx.items).filter(function (id) { var m = idx.items[id]; return m.deleted && m.was && !expired(m); })
        .map(function (id) { var m = idx.items[id]; return { id: id, en: m.was.en || '', zh: m.was.zh || '', delAt: m.delAt || 0 }; })
        .sort(function (a, b) { return b.delAt - a.delAt; });
    },
    // 匯入筆記備份（notes.js 先檢查格式、大小與 id）：與雲端合併同一套——比 updatedAt，新的贏；這台的卡有沒同步的修改、內容又不一樣，
    // 被換掉的那份先另存「衝突副本」（keepLocal）。這台刪掉的卡用備份補回來（還在最近刪除、刪除前那版比備份新的，不動）。
    // 接過來的卡記成待同步，之後照常推上雲端。docs：[[id, 雲端格式的文件], …]；回傳 { ok, n: 接過來幾張, kept: 副本卡 ids, old: 這台較新沒動的張數 }
    importCards: function (docs) {
      var pull = [], kept = [], old = 0;
      return docs.reduce(function (p, x) {
        return p.then(function () {
          var id = x[0], d = x[1], m = idx.items[id], lt = !m ? -1 : !m.deleted ? m.updatedAt : m.was && !expired(m) ? m.was.updatedAt : -1;
          if (+d.updatedAt <= lt) { old++; return; }
          if (m && m.deleted && m.was && !expired(m)) N.restore(id); // 先復原：刪除前那版若和備份不一樣，keepLocal 會留成副本
          return N.keepLocal(id, d).then(function (k) {
            if (k.act !== 'pull') { old++; return; } // push＝備份那份沒有內文，留這台的；skip＝這台的內文讀不到，先不動
            if (k.id) kept.push(k.id);
            var cur = idx.items[id]; // 這台那張（墓碑、剛復原的）不比備份舊：時間往後推，同步時才不會又被雲端的刪除蓋掉
            pull.push([id, Object.assign({}, d, { updatedAt: cur && cur.updatedAt >= +d.updatedAt ? now(cur.updatedAt) : +d.updatedAt })]);
          });
        });
      }, Promise.resolve()).then(function () { return N.applyRemoteAll(pull); }).then(function (ok) {
        var ids = pull.map(function (x) { var m = idx.items[x[0]]; if (!m || m.sv !== x[1].updatedAt || m.dirty) return ''; m.dirty = true; delete m.sv; return x[0]; }).filter(Boolean);
        if (ids.length) { write(); emit(ids); }
        return { ok: ok, n: ids.length, kept: kept, old: old };
      });
    },

    // ---- 同步用 ----
    owner: function () { return idx.owner || null; },
    claim: function (uid) { idx.owner = uid; delete idx.cur; write(); },
    cursor: function () { return idx.cur || null; },
    setCursor: function (c) { idx.cur = c; write(); },
    hasLocal: function () { return Object.keys(idx.items).length > 0; },
    dirtyCount: function () { return Object.keys(idx.items).filter(function (id) { return idx.items[id].dirty; }).length; },
    items: function () { return idx.items; },
    // 本機這張卡有還沒同步的修改，雲端卻有更新的版本（d）：不可以靜靜整張換掉。
    // 回傳 { act, id, why }：act＝pull（照常換成雲端版；本機有而雲端沒有的內容已另存成副本卡 id）、
    // push（留本機這份，之後推上去；why＝deleted 雲端是刪除、blank 雲端那份沒有內文）、skip（本機內容讀不到或副本存不了，這輪先不動）
    keepLocal: function (id, d) {
      var m = idx.items[id];
      if (!live(m) || !m.dirty) return Promise.resolve({ act: 'pull' });
      return getBody(id).then(function (b) {
        if (b.failed) return { act: 'skip' };
        m = idx.items[id]; // 等內文的時候清單可能被別的分頁換過：重新拿
        if (!live(m) || !m.dirty) return { act: 'pull' };
        var has = !!(b.text.trim() || b.ink), rtags = cleanTags(d.tags);
        if (d.deleted) {
          if (!has) return { act: 'pull' };
          m.updatedAt = now(Math.max(m.updatedAt, +d.updatedAt || 0)); write();
          return { act: 'push', why: 'deleted' };
        }
        if (has && !str(d.text).trim() && !inkOk(parseInk(d.ink))) { // 雲端那份沒有內文（別台只建了同一張卡，或只改了標籤）：留本機的內文，標籤合起來
          m.tags = cleanTags((m.tags || []).concat(rtags)); if (!m.en) m.en = str(d.en, 200); if (!m.zh) m.zh = str(d.zh, 200);
          m.updatedAt = now(Math.max(m.updatedAt, +d.updatedAt || 0)); write();
          return { act: 'push', why: 'blank' };
        }
        var same = (!b.text.trim() || b.text === d.text) && (!b.ink || JSON.stringify(b.ink) === d.ink) && (!m.en || m.en === d.en) && (!m.zh || m.zh === d.zh) &&
          (m.tags || []).every(function (t) { return rtags.indexOf(t) >= 0; });
        if (same) return { act: 'pull' };
        return copyCard(m, b, ['l', id, m.updatedAt]).then(function (cid) { return cid ? { act: 'pull', id: cid } : { act: 'skip' }; });
      });
    },
    // 反過來：本機這張卡要推上去，但雲端那份在上次同步之後被別台改過（或這張卡從沒同步過、雲端卻已經有同 id 的卡）：
    // 雲端有而本機沒有的內容先另存成副本卡再推。回傳副本卡 id、''（不用留）、false（本機內容讀不到或副本存不了，這輪先不推）
    keepRemote: function (id, d) {
      var m = idx.items[id];
      if (!m || !m.dirty || !d || d.deleted || m.sv === +d.updatedAt) return Promise.resolve('');
      if (m.deleted && !m.isNew && m.sv == null) return Promise.resolve(''); // 這個欄位出現之前就同步過的卡：照舊，刪除直接推
      var rb = norm({ text: d.text, ink: parseInk(d.ink) });
      if (!rb.text.trim() && !rb.ink) return Promise.resolve('');
      var rm = { mod: str(d.mod, 40), en: str(d.en, 200), zh: str(d.zh, 200), href: str(d.href, 300), tags: cleanTags(d.tags), tier: (m.was || m).tier, tierLabel: (m.was || m).tierLabel };
      var copy = function () { return copyCard(rm, rb, ['r', id, d.updatedAt]).then(function (cid) { return cid || false; }); };
      if (m.deleted) return copy();
      return getBody(id).then(function (b) {
        if (b.failed) return false;
        if ((!rb.text.trim() || rb.text === b.text) && (!rb.ink || JSON.stringify(rb.ink) === JSON.stringify(b.ink))) return '';
        // 沒有 sv＝這個欄位出現之前就同步過的卡，不知道上次同步的是哪一版。本機這份已經包含雲端的內文與每一筆手寫（例如只在後面補了字）：
        // 推上去不會少任何東西，不留副本、不提示「兩邊都改過」（b7 N3）；標籤合起來
        if (m.sv == null && !m.isNew && b.text.indexOf(rb.text) >= 0 && inkHas(b.ink, rb.ink)) {
          var cur = idx.items[id], tg = live(cur) && cleanTags((cur.tags || []).concat(rm.tags)); // 等內文時清單可能被別的分頁換過：重新拿
          if (tg && tg.length !== (cur.tags || []).length) { cur.tags = tg; write(); emit(id, true); } // 卡片牆要換上合起來的標籤（b10 #4）
          return '';
        }
        if (b.text.trim() || b.ink) return copy();
        // 本機這張還沒有內文（剛在這台建了同一張卡）：把雲端的內文接過來、標籤合起來再推，不必留副本
        return setBody(id, { text: rb.text, ink: rb.ink, bak: null }).then(function (ok) {
          var m = idx.items[id];
          if (!ok || !live(m)) return ok ? '' : false;
          m.tags = cleanTags((m.tags || []).concat(rm.tags)); m.hasText = !!rb.text.trim(); m.hasInk = !!rb.ink; m.bv = ver();
          write(); emit(id, true);
          return '';
        });
      });
    },
    // 雲端與本機同一個版本的卡：記下 sv、清掉待同步（整批只寫一次）
    markSame: function (remote) {
      var n = 0;
      Object.keys(idx.items).forEach(function (id) {
        var m = idx.items[id], R = remote[id], t = R ? +R.updatedAt : NaN;
        if (t !== m.updatedAt || (m.sv === t && !m.dirty && !m.isNew)) return;
        m.sv = t; delete m.dirty; delete m.isNew; n++;
      });
      if (n) write();
    },
    // 雲端文件 → 寫進本機（比本機新的才會被叫到）。docs：[[id, 文件], …]；內文先進 IndexedDB（一批一個交易），成功才改清單；清單只寫一次、只通知一次。回傳是否全部寫入
    applyRemoteAll: function (docs) {
      var done = [], i = 0;
      function parse(p) {
        var id = p[0], d = p[1] || {}, t = +d.updatedAt || 0, old = idx.items[id] || {};
        if (d.deleted) return { id: id, meta: { mod: str(d.mod, 40), key: str(d.key, 200), deleted: true, createdAt: +d.createdAt || t, updatedAt: t, sv: t } };
        var b = norm({ text: typeof d.text === 'string' ? d.text : '', ink: parseInk(d.ink) });
        var meta = { mod: str(d.mod, 40), key: str(d.key, 200), en: str(d.en, 200), zh: str(d.zh, 200), href: str(d.href, 300), tags: cleanTags(d.tags),
          createdAt: +d.createdAt || t, updatedAt: t, hasText: !!b.text.trim(), hasInk: !!b.ink, bv: ver(), sv: t };
        if (old.tier && old.key === meta.key) { meta.tier = old.tier; meta.tierLabel = old.tierLabel; }
        return { id: id, meta: meta, body: b };
      }
      function finish(ok) { if (done.length) { ok = write() && ok; emit(done, true); } return ok; }
      function step() {
        if (i >= docs.length) return finish(true);
        var part = docs.slice(i, i += 40).map(parse);
        return tx('readwrite', function (st) { part.forEach(function (x) { if (x.body) st.put(x.body, x.id); else st.delete(x.id); }); }).then(function (r) {
          if (r === FAIL) return finish(false);
          part.forEach(function (x) { idx.items[x.id] = x.meta; unpend(x.id); done.push(x.id); });
          return step();
        });
      }
      return step();
    },
    // 本機 → 雲端文件；內文讀不到就回 null（不可以把空白推上去蓋掉雲端）
    toDoc: function (id) {
      var m = idx.items[id]; if (!m) return Promise.resolve(null);
      if (m.deleted) return Promise.resolve({ mod: m.mod || '', key: m.key || '', deleted: true, createdAt: m.createdAt || m.updatedAt, updatedAt: m.updatedAt });
      return getBody(id).then(function (b) {
        var m = idx.items[id], d = {};
        if (b.failed || !live(m)) return null;
        META_KEYS.forEach(function (k) { if (k in m) d[k] = m[k]; });
        d.deleted = false; d.text = b.text; d.ink = b.ink ? JSON.stringify(b.ink) : '';
        return d;
      });
    },
    // 上傳成功：這張卡已經在雲端了；只有在上傳期間沒有再被改過才算乾淨。先記在記憶體，commit() 才寫進清單（一輪同步推很多張時不必每張整包重寫）
    markClean: function (id, updatedAt) {
      var m = idx.items[id]; if (!m) return;
      delete m.isNew; m.sv = updatedAt; if (m.updatedAt === updatedAt) delete m.dirty;
      unsaved = true;
    },
    commit: function () { if (unsaved) { unsaved = false; write(); } },
    plan: plan
  };

  // 純函式：本機 meta 與雲端文件比 updatedAt，新的贏（同時間以雲端為準）。回傳要拉下來與要推上去的 id。
  // 要拉下來的卡若本機還有沒同步的修改（dirty），同步時先經過 keepLocal 才會被換掉。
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

  recover(); purge();
  window.HubNotes = N;
})();
