/* 獸醫解剖圖譜 v2 — 單元化圖譜學習系統（離線多檔，classic script 以便 file:// 直接開啟）；科目差異集中在 VR_DATA.meta */
(function () {
  'use strict';
  var D = window.VR_DATA;
  // 上鎖的單元（shared/release.js）：直接開網址或改 hash 也只看到「校正中」，不載入內容
  var UID = document.documentElement.dataset.unit;
  if (window.hubLocked && UID && window.hubLocked(UID)) {
    document.title = '校正中';
    document.body.innerHTML = '<main class="locked-page" data-testid="locked-page" style="min-height:100dvh;display:grid;place-items:center;padding:24px;text-align:center"><div><h1 style="margin:0 0 8px">這個單元還在校正中</h1><p style="margin:0 0 20px">內容確認完成後就會開放。</p><a href="../" style="display:inline-flex;align-items:center;min-height:48px;padding:0 20px;border-radius:8px;border:1px solid currentColor;text-decoration:none">回首頁</a></div></main>';
    return;
  }
  var META = D.meta || {}; // 沒有 meta 時沿用生殖系統的預設值
  var REF_TEXT = META.refText || '非生殖構造，在圖上用來定位鄰近的生殖器官。';
  var GROUPS = META.groups || [['M', '公畜'], ['F', '母畜']];
  var GROUP_WORD = GROUPS.every(function (g) { return g[0] === 'M' || g[0] === 'F'; }) ? '公母' : '分區'; // 神經、肌肉的分組是部位，不是公母（錯題本篩選列的字要跟著換）
  var TABLES = D.tables || []; // 選配：[{id, title, note?, cols:[...], rows:[[...]]}]
  var PR = D.practice || null; // 選配：路徑・支配練習（scripts/practice/<unit>.json），有才開 #path
  var U = D.units, FIGS = D.figs, QUIZ = D.quiz, IMG_BASE = META.imgBase || '../'; // 整合站每個單元的圖片放在自己資料夾裡（imgBase './'）
  var TIER = {
    // 分級文字可由 META.tierText 覆寫（骨骼的講義重點不是紅綠字）
    key: { label: (META.tierText || {}).key ? META.tierText.key[0] : '醒目標示', hint: (META.tierText || {}).key ? META.tierText.key[1] : META.keyNeedsExam ? '講義紅字或綠字，而且考古出現過' : '講義以紅字或綠字特別標出' },
    note: { label: '重要單字', hint: META.keyNeedsExam ? '講義其他頁標出、有專頁說明，或紅綠字但考古沒出現過' : '講義其他頁標出，或有專頁說明' },
    base: { label: (META.tierText || {}).base ? META.tierText.base[0] : '一般標註', hint: (META.tierText || {}).base ? META.tierText.base[1] : '圖上一般字體標籤' },
    ref: { label: '背景構造', hint: META.refHint || '非生殖構造，供定位' }
  };
  var SPECIES = META.species || { M: ['公牛', '公羊', '公豬', '公馬', '公犬', '公貓'], F: ['母牛', '母羊', '母豬', '母馬', '母犬', '母貓'] };
  var GLYPH = { y: '●', n: '○', s: '◐', u: '–' };
  var TAGS = { past: '重點', mix: '易混', clin: '臨床', extra: '補充' }; // extra＝講義沒寫、依文獻或臨床常規補充（使用者 2026-11-30：要和講義內容分開標示）
  var RELCLS = { '空間': 'sp', '功能': 'fn', '流向': 'fl' };
  var RAIL_ON = '本圖構造', RAIL_IDX = '構造索引';

  // ---------- derived indexes ----------
  var VIEW = {}; // "fig|view" -> view
  var FIG_ORDER = [];
  D.tree.forEach(function (sx) { sx.branches.forEach(function (br) { br.figs.forEach(function (f) { FIG_ORDER.push(f); }); }); });
  Object.keys(FIGS).forEach(function (fid) { FIGS[fid].views.forEach(function (v) { v.fig = fid; VIEW[fid + '|' + v.id] = v; }); });
  var INCOMING = {};
  Object.keys(U).forEach(function (k) {
    var c = U[k].content;
    (c && c.rel || []).forEach(function (r) {
      if (!U[r[0]]) return;
      (INCOMING[r[0]] = INCOMING[r[0]] || []).push([k, r[1], r[2]]);
    });
  });
  function rels(k) {
    var out = [], seen = {};
    var own = (U[k].content && U[k].content.rel) || [];
    own.forEach(function (r) { if (U[r[0]] && !seen[r[0]]) { seen[r[0]] = 1; out.push({ k: r[0], type: r[1], text: r[2], dir: 'out' }); } });
    (INCOMING[k] || []).forEach(function (r) { if (!seen[r[0]]) { seen[r[0]] = 1; out.push({ k: r[0], type: r[1], text: r[2], dir: 'in' }); } });
    return out;
  }
  // 併進主單元的小部位：子 key → 主單元 content.parts 裡的介紹（單元頁「部位細節」、點圖上的字時的說明）
  var PART = {};
  Object.keys(U).forEach(function (k) { ((U[k].content && U[k].content.parts) || []).forEach(function (x) { if (U[x[0]]) PART[x[0]] = { to: k, text: x[1] || '' }; }); });
  // 主單元：有 partOf 的照 partOf；沒有 partOf、自己也沒內容、但列在某個主單元「部位細節」（content.parts）裡的，也導到那個主單元（b6 D2：神經 28、肌肉 20 個）
  function partTo(k) { if (!k || !U[k]) return null; var to = U[k].partOf || (!U[k].content && PART[k] ? PART[k].to : null); return to && U[to] && U[to].content ? to : null; }
  var STUDY_UNITS = Object.keys(U).filter(function (k) { return U[k].content && !U[k].generic && U[k].tier !== 'ref'; });

  // ---------- storage (v2, non-destructive migration from v1) ----------
  // 每個科目各用一組儲存鍵，同一個 file:// 來源下不會互相覆蓋學習紀錄
  var ST = META.store || {}, DB_NAME = ST.db || 'VetRepro_DB_v1', LS_V2 = ST.ls || 'VetRepro_v2', LS_V1 = ST.lsV1 || 'VetRepro_Fallback_v1';
  var blank = window.VR_blank;
  var IDB_WAIT = 3000; // IndexedDB 開不起來也不回應（B3-02：被別的分頁的舊版本擋住、瀏覽器卡住）時最多等這麼久，之後當成失敗、改用 localStorage
  function idb(mode, key, val, late) { // 逾時回傳 undefined（其他失敗是 null／false）；late(v)：逾時之後 IndexedDB 才讀到的值（B12-01：不能丟，要併回記憶體）
    return new Promise(function (done) {
      var out = false, timer = setTimeout(function () { out = true; done(undefined); }, IDB_WAIT);
      var res = function (v) { clearTimeout(timer); if (out && late) late(v); else done(v); };
      try {
        var req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = function () { if (!req.result.objectStoreNames.contains('kv')) req.result.createObjectStore('kv'); };
        req.onsuccess = function () {
          try {
            var tx = req.result.transaction('kv', mode), st = tx.objectStore('kv');
            var db = req.result;
            if (mode === 'readonly') { var g = st.get(key); g.onsuccess = function () { res(g.result || null); }; g.onerror = function () { res(null); }; }
            else { st.put(val, key); tx.onerror = tx.onabort = function () { res(false); }; }
            tx.oncomplete = function () { db.close(); if (mode !== 'readonly') res(true); };
          } catch (e) { res(null); }
        };
        req.onerror = function () { res(null); };
      } catch (e) { res(null); }
    });
  }
  function lsRaw(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsGet(k) { try { var s = lsRaw(k); return s ? JSON.parse(s) : null; } catch (e) { return null; } }

  var migrateV1 = window.VR_migrateV1;

  var SESS_MAX = window.HubMerge.SESS_MAX;
  // 讀進來的紀錄一律補齊結構、丟掉型別不對的值：壞檔、舊格式、別台裝置或雲端合併帶進來的壞值都不會讓整個 App 每次都當掉
  // （讀檔、匯入、分頁合併都會跑；雲端合併後由 shared/sync.js 呼叫 VR.normalize）
  // 排程欄位（B3-04）：時間可能是 ISO 字串（舊版、手改的備份）、數字可能是字串或缺少。時間一律轉成毫秒；
  // 缺 due 的卡照 lastReview＋stability 補、補不出來就當成現在到期（算進已學的卡一定要排得到），不能讓 NaN 進到排程與標頭
  function fixFsrs(f) {
    var t = function (x) { var v = typeof x === 'string' && x && !isFinite(+x) ? Date.parse(x) : +x; return isFinite(v) && v > 0 ? v : 0; };
    var n = function (x) { var v = +x; return isFinite(v) && v >= 0 ? v : 0; };
    f.lastReview = t(f.lastReview); if (!f.lastReview) delete f.lastReview;
    if (!(+f.stability > 0 && isFinite(+f.stability))) delete f.stability; else f.stability = +f.stability;
    if (!isFinite(+f.difficulty) || f.difficulty === null || f.difficulty === '') delete f.difficulty; else f.difficulty = Math.min(10, Math.max(1, +f.difficulty));
    f.reps = Math.floor(n(f.reps)); f.lapses = Math.floor(n(f.lapses));
    var due = t(f.due);
    f.due = due || (f.lastReview && f.stability ? f.lastReview + Math.round(f.stability * 86400000) : 0);
  }
  var ATT_MAX = 5000, LEGACY_MAX = 1000000, FAV_MAX = 1000;
  function jsonLen(x) { try { return JSON.stringify(x).length; } catch (e) { return Infinity; } }
  function permOk(o) { return Array.isArray(o) && o.length >= 2 && o.length <= 8 && o.every(function (v, i) { return typeof v === 'number' && v >= 0 && v < o.length && v % 1 === 0 && o.indexOf(v) === i; }); } // 選項順序：0..n-1 各出現一次（LETTERS 最多 8 個代號）
  function normalize(o) {
    var m = blank();
    if (!o || typeof o !== 'object') return m;
    var obj = function (x) { return x && typeof x === 'object' && !Array.isArray(x) ? x : {}; };
    var key = function (x) { return typeof x === 'string' && x !== '' && !(x in Object.prototype); }; // constructor、toString 這類鍵會查到原型上的函式
    m.units = obj(o.units);
    Object.keys(m.units).forEach(function (k) {
      var u = m.units[k];
      if (!u || typeof u !== 'object' || Array.isArray(u) || !key(k)) delete m.units[k];
      else if (u.fsrs && (typeof u.fsrs !== 'object' || Array.isArray(u.fsrs))) delete u.fsrs;
      else if (u.fsrs) fixFsrs(u.fsrs);
    });
    m.sessSince = +o.sessSince || 0;
    // 作答流水（attempts）已不再寫入，只留每次測驗紀錄上線前（ts < sessSince）的那段給錯題本「較早的練習」讀
    m.attempts = (Array.isArray(o.attempts) ? o.attempts : []).filter(function (a) { return a && typeof a === 'object' && key(a.qid) && +a.ts > 0 && +a.ts < (m.sessSince || Infinity); }).sort(function (a, b) { return a.ts - b.ts; });
    // 大小上限（b14 F5）：壞檔或灌水的備份不能讓每次存檔都寫好幾 MB、把 localStorage 撐爆。超過只留最近 ATT_MAX 筆，裁了記在 normalize.cut 讓匯入畫面明講
    normalize.cut = null;
    if (m.attempts.length > ATT_MAX) { normalize.cut = { att: m.attempts.length }; m.attempts = m.attempts.slice(-ATT_MAX); }
    var qw = obj(o.qwrong); // 值必須是 {n: 數字, ts}
    Object.keys(qw).forEach(function (id) { var w = qw[id]; if (w && typeof w === 'object' && key(id) && isFinite(+w.n)) m.qwrong[id] = { n: Math.max(0, +w.n), ts: +w.ts || 0 }; });
    // 每次測驗：錯題項必須是 {q: 題號} 或 {s: '圖|視角|單元'}；數字欄位轉成數字；只留最近 SESS_MAX 次
    m.sessions = (Array.isArray(o.sessions) ? o.sessions : []).filter(function (x) { return x && typeof x === 'object' && typeof x.id === 'string' && x.id && Array.isArray(x.it) && +x.t0 > 0; });
    m.sessions.forEach(function (x) {
      x.it = x.it.filter(function (it) { return it && typeof it === 'object' && (it.s == null ? key(it.q) : typeof it.s === 'string' && it.s.split('|').length === 3 && key(it.s.split('|')[2])); }).slice(0, SESS_ITEMS); // 寫入時每次最多 SESS_ITEMS 項，壞檔不能塞 5 萬項
      x.it.forEach(function (it) { if ('o' in it && !permOk(it.o)) delete it.o; }); // 作答當時的選項顯示順序（qord）：只收 0..n-1 的排列、最多 8 個
      x.t0 = +x.t0; x.t1 = Math.max(x.t0, +x.t1 || 0); x.n = Math.max(0, +x.n || 0); x.ok = Math.min(x.n, Math.max(0, +x.ok || 0));
      x.k = x.k === 'spot' ? 'spot' : 'quiz'; if (!has(MODE_ZH, x.m) || x.m === 'old') x.m = 'drill'; if (typeof x.sc !== 'string') x.sc = '';
    });
    m.sessions.sort(function (a, b) { return a.t0 - b.t0; });
    if (m.sessions.length > SESS_MAX) m.sessions = m.sessions.slice(-SESS_MAX);
    m.qz = +o.qz || 0; // 清除刷題紀錄的時間（shared/merge.js clearNow）
    // 收藏圖譜：{'圖|視角': {t, on}}，取消收藏留 on:false（跨裝置合併用，shared/merge.js）。壞的略過；超過 FAV_MAX 張只留最近按的
    var fv = obj(o.favs), fk = Object.keys(fv).filter(function (k) { var v = fv[k]; return key(k) && k.indexOf('|') > 0 && k.length <= 200 && v && typeof v === 'object' && isFinite(+v.t) && +v.t > 0; });
    if (fk.length > FAV_MAX) fk = fk.sort(function (a, b) { return fv[b].t - fv[a].t; }).slice(0, FAV_MAX);
    m.favs = {}; fk.forEach(function (k) { m.favs[k] = { t: +fv[k].t, on: !!fv[k].on }; });
    var pr = obj(o.prefs);
    m.prefs = { newPerDay: [10, 20, 30, 50].indexOf(+pr.newPerDay) >= 0 ? +pr.newPerDay : 20, introduced: {}, lastAtlas: typeof pr.lastAtlas === 'string' ? pr.lastAtlas : null };
    Object.keys(obj(pr.introduced)).forEach(function (d) { var v = +pr.introduced[d]; if (key(d) && isFinite(v) && v > 0) m.prefs.introduced[d] = Math.floor(v); }); // 每天新學幾個：只收正的數字（B3-04：字串會讓「今日新單元」變 NaN）
    if (+pr.npdTs > 0) m.prefs.npdTs = +pr.npdTs; // 每日新單元是哪時候改的（shared/merge.js 兩台裝置取較新的那次）
    m.migrated = o.migrated && typeof o.migrated === 'object' ? o.migrated : null;
    var am = obj(o.aliasMoved); Object.keys(am).forEach(function (k) { if (key(k) && typeof am[k] === 'string') (m.aliasMoved = m.aliasMoved || {})[k] = am[k]; }); // 搬過的舊名（moveAliases）
    // 舊版原始資料（只留著備查，程式不讀）：物件才收，超過 LEGACY_MAX 字元不留
    if (o.legacyV1 && typeof o.legacyV1 === 'object') { if (jsonLen(o.legacyV1) <= LEGACY_MAX) m.legacyV1 = o.legacyV1; else (normalize.cut = normalize.cut || {}).legacy = 1; }
    m.savedAt = +o.savedAt || 0;
    return m;
  }
  // 小部位（partOf）沒有可搬的東西：併過留下的歸零紀錄（moveAliases）或本來就是空的。不算一個構造的紀錄（匯入確認列的構造數也不算，b18 新3）
  function merged0(k, a) { return !!(U[k] && U[k].partOf && a && !a.fsrs && !a.seen && !a.weak && !(+a.wrong > 0)); }
  // 內容改版時被合併或改名的單元，把學習紀錄搬到新名字（舊名留在 aliasMoved 以便追查）；讀檔、匯入、雲端合併後都跑一次
  function moveAliases(mem) {
    var alias = (D.legacy || {}).unitAlias || {}, now = Date.now();
    // 別名的目標本身又是併進主單元的小部位時要再搬一次：一直搬到沒有可搬的為止（B3-05：原本要載入兩次才到位）
    for (var moved = true, pass = 0; moved && pass < 5; pass++) {
      moved = false;
      Object.keys(mem.units || {}).forEach(function (k) {
        var to = !U[k] ? alias[k] : U[k].partOf; // partOf：併進主單元的小部位（scripts/unit_merge.json absorb），紀錄也搬過去
        if (to && U[to] && (!U[k] || U[to].content)) {
          var a = mem.units[k], b = mem.units[to], again = has(mem.aliasMoved || {}, k);
          if (merged0(k, a)) { if (again && !a.merged) a.merged = 1; return; } // 已併過留下的歸零紀錄（見下；這台併過、舊版留下沒標記的補上）或本來就是空的：沒有東西可搬
          // 兩邊都有紀錄：逐欄合併（同雲端合併 shared/merge.js mergeUnit：刷題狀態取較新、排程取較近一次複習、看過取最早），不整筆丟掉一邊
          var m = b ? window.HubMerge.mergeUnit(b, a) : a;
          // 小部位第一次併進主單元（B12-06）：兩個是不同構造，弱點任一邊是就算、錯幾次相加；純改名（同一個構造）照上面取較新。
          // 已搬過又出現的（舊版裝置或雲端還留著舊 key）是同一份紀錄的副本，只取較新，不再相加
          if (b && U[k] && !again) { m.weak = !!(a.weak || b.weak); m.wrong = (+a.wrong || 0) + (+b.wrong || 0); }
          mem.units[to] = m;
          (mem.aliasMoved = mem.aliasMoved || {})[k] = to;
          // 相加要跨裝置只做一次（b14 F8）：aliasMoved 只在這台裝置，別台不知道「已經加過」。所以小部位那筆不刪，改留一筆歸零的紀錄
          //（錯 0、非弱點、merged 標記）跟著進度上雲：別台還留著的舊紀錄合併時一律輸給它（shared/merge.js mergeUnit 看 merged，不比時間：
          // b18 F8 搬的這台時鐘快時 wTs 會被別台當成未來而輸掉），那台再跑到這裡就沒有東西可加。wTs 留給還沒更新的舊版比時間用。
          // 純改名是「取較新」，本來就冪等，照舊刪掉舊名
          if (U[k]) mem.units[k] = { wrong: 0, streak: 0, weak: false, wTs: now, merged: 1 }; else delete mem.units[k];
          moved = true;
        }
      });
    }
    return mem;
  }
  // 別的分頁（或首頁的雲端合併）、匯入檔、晚到的 IndexedDB 那份紀錄併進 mem（shared/merge.js mergeState 只合併會上雲的欄位，以 mem 為底）
  // 只存在這台裝置的欄位（b14 F4／F4b）mergeState 不管，這裡兩邊都要保住，否則「合併」會把 disk 那邊的丟掉：
  //   attempts（錯題本「較早的練習」）依 題號＋時間 去重聯集（清除刷題紀錄 qz 之前的照樣丟；normalize 只留 sessSince 之前的）；legacyV1、migrated 兩邊都有時留 mem 那份
  //   sessSince：兩邊的 attempts 已各自用自己的 sessSince 濾過，合併後取較晚的（0＝那邊還沒有測驗紀錄、全部都是較早的練習，當成無限大），
  //   最後的 normalize 才不會用較早的那個把另一邊的較早練習丟掉（b18 F4：兩台裝置更新時間不同）
  function mergeDisk(mem, disk) {
    disk = normalize(disk);
    var out = window.HubMerge.mergeState(mem, disk).state, seen = {}, qz = +out.qz || 0;
    out.sessSince = +mem.sessSince > 0 && +disk.sessSince > 0 ? Math.max(+mem.sessSince, +disk.sessSince) : 0;
    out.attempts = (Array.isArray(out.attempts) ? out.attempts : []).concat(disk.attempts).filter(function (a) { var id = a && a.qid + '|' + a.ts; if (!a || seen[id] || !(+a.ts >= qz)) return false; return (seen[id] = true); });
    if (!out.legacyV1 && disk.legacyV1) out.legacyV1 = disk.legacyV1;
    if (!out.migrated && disk.migrated) out.migrated = disk.migrated;
    return moveAliases(normalize(out));
  }
  var LS_ATLAS = LS_V2 + '_atlas', LS_REPLACED = LS_V2 + '_replaced';
  var Store = {
    mem: blank(),
    ready: false,
    raw: null, // 這個分頁上次讀到或寫出的 localStorage 內容；和現在的不一樣＝別的分頁存過
    init: function () {
      var self = this;
      var ls = lsGet(LS_V2);
      self.raw = lsRaw(LS_V2);
      // IndexedDB 逾時後才回應（B12-01）：那時已用 localStorage（可能是空的或較舊的）開始。在讀到之前不寫 IndexedDB（idbHold），
      // 否則同時卡住的寫入可能先落地、把 IndexedDB 裡較新的紀錄蓋掉；讀到了就併進記憶體再存
      var late = function (db) { self.idbHold = false; if (db && db.v === 2 && !self.replaced) self.mem = mergeDisk(self.mem, db); self.save(); navBadges(); };
      return idb('readonly', 'state_v2', null, late).then(function (db) {
        self.idbHold = db === undefined;
        var a = ls && ls.v === 2 ? ls : null, b = db && db.v === 2 ? db : null;
        var cur = a && b ? ((+b.savedAt || 0) > (+a.savedAt || 0) ? b : a) : (a || b); // 取較新的一份
        self.ready = true;
        if (cur) {
          self.mem = normalize(cur);
          moveAliases(self.mem);
          // 計時測驗／考古卷的進度只在記憶體裡，重新整理（或分頁被回收）後接不回去：紀錄裡沒交卷的那一筆標成中途離開
          self.mem.sessions.forEach(function (s) { if (s.m !== 'drill' && !s.done && !s.quit) s.quit = 1; });
          return 'v2';
        }
        var oldLs = lsGet(LS_V1);
        return (oldLs ? Promise.resolve(oldLs) : idb('readonly', 'state')).then(function (old) {
          if (old && (Object.keys(old.fsrs || {}).length || Object.keys(old.concepts || {}).length || (old.attempts || []).length)) {
            self.mem = normalize(migrateV1(old, D.legacy, Date.now()));
            self.mem.legacyV1 = old;
            self.save();
            return 'migrated';
          }
          return 'new';
        });
      });
    },
    // 同一單元開兩個分頁各自作答：把別的分頁存的紀錄併進記憶體（存檔前、收到 storage 事件時），後存的才不會整份蓋掉先存的。回傳有沒有併
    // shortcut: 靠 localStorage 發現別的分頁，localStorage 寫不進去（滿了或被停用）時退回「後存蓋先存」, 有人回報同時開兩個分頁掉紀錄時改用 BroadcastChannel 或 IndexedDB 版本號
    pull: function (raw) {
      if (!raw || raw === this.raw) return false;
      try { this.mem = mergeDisk(this.mem, JSON.parse(raw)); this.raw = raw; return true; } catch (e) { return false; }
    },
    save: function () {
      if (!this.ready) return; // 初始化讀取完成前不寫入，避免空白狀態蓋掉真正的紀錄
      if (this.replace) { this.replace = false; try { localStorage.setItem(LS_REPLACED, String(Date.now())); } catch (e) {} } // 匯入取代：不併回舊紀錄，並通知同單元的其他分頁重新載入
      else this.pull(lsRaw(LS_V2));
      this.mem.savedAt = Date.now();
      var s = JSON.stringify(this.mem), lsOk = false, self = this;
      try { localStorage.setItem(LS_V2, s); this.raw = s; lsOk = true; } catch (e) {}
      (this.idbHold ? Promise.resolve(false) : idb('readwrite', 'state_v2', JSON.parse(s))).then(function (ok) {
        // 兩邊都寫不進去（B3-01）：一定要講，不可以裝作存好了；持續失敗時一分鐘提醒一次
        if (ok === true || lsOk) {
          self.failAt = 0;
          // 只有 localStorage 寫不進去（b14 F5：紀錄太大或空間滿了）：這個單元頁還讀得到（IndexedDB），但首頁進度、別的分頁與雲端同步都讀 localStorage，不講的話使用者以為都存好了
          if (lsOk) self.lsFailAt = 0;
          else if (ok === true && Date.now() - (self.lsFailAt || 0) > 60000) { self.lsFailAt = Date.now(); toast('只存到這個瀏覽器的備用資料庫：這台裝置的儲存空間不足或紀錄太大，首頁的進度與其他分頁暫時看不到這次的變動。請清出空間，或到設定按「複製紀錄文字」備份。', 8000); }
          return;
        }
        if (Date.now() - (self.failAt || 0) > 60000) { self.failAt = Date.now(); toast('沒存到：這台裝置存不下學習紀錄（儲存空間不足？），重新整理後這次的作答與複習會不見。請先清出空間，或到設定按「複製紀錄文字」備份。', 8000); }
      });
    },
    u: function (k) { return (this.mem.units[k] = this.mem.units[k] || { wrong: 0, streak: 0, weak: false }); }
  };
  addEventListener('storage', function (e) {
    if (e.key === 'hub_theme' || e.key === null) applyTheme(); // 別的分頁（首頁、別的單元）換了主題
    if (e.key === LS_REPLACED && e.newValue) { location.reload(); return; } // 別的分頁匯入並取代了整份紀錄：這個分頁記憶體裡的舊紀錄不能再併回去
    if (e.key === LS_V2 && Store.ready && Store.pull(e.newValue)) navBadges(); // 不重畫（可能正在作答或打字），只更新徽章
  });
  function markWrong(k, why) { var s = Store.u(k); s.wTs = Date.now(); s.wrong = (s.wrong || 0) + 1; s.streak = 0; s.weak = true; s.src = why || s.src; }
  // 弱點要答對兩次、兩次相隔 30 分鐘以上才移除（lastOkSession＝上次計入的答對時間；舊紀錄存的是頁面載入時間，同樣是時間戳）
  function markRight(k) { var s = Store.u(k), now = Date.now(); if (!s.weak || now - (+s.lastOkSession || 0) < SESS_GAP) return; s.wTs = now; s.lastOkSession = now; s.streak = (s.streak || 0) + 1; if (s.streak >= 2) s.weak = false; }
  // 學習進度：在圖譜或單元頁點開過、或在複習翻過面，就算看過（記第一次的時間；已有複習排程的也算）
  // 使用導覽（runtime/tour.js）進行中：導覽替使用者換頁、選構造，那些不算使用者自己看的，不記進學習進度、也不記「上次看的圖」
  function touring() { return !!(window.HubTour && window.HubTour.isOpen()); }
  function markSeen(k) {
    if (!k || !U[k] || !U[k].content || U[k].generic || U[k].tier === 'ref' || touring()) return;
    var s = Store.u(k); if (s.seen) return;
    s.seen = Date.now(); Store.save();
  }
  function isSeen(k) { var s = Store.mem.units[k]; return !!(s && (s.seen || s.fsrs)); }
  function weakUnits() { return Object.keys(Store.mem.units).filter(function (k) { return U[k] && Store.mem.units[k].weak; }); }

  // ---------- 複習排程：簡化版 FSRS（不是完整的 FSRS v4，B12-09） ----------
  // 和 FSRS v4 一樣的只有兩塊：回想率曲線 R＝(1＋t/9S)^−1、記得後的穩定度公式（下面 grow，預設權重）。
  // 其餘沿用 v1 自訂的數字，所以舊紀錄的排程意義不變：難度更新（−0.55·(評分−3)＋往 5 拉 10%）、新卡初始穩定度 0.25／0.6／1.5／4 天、
  // 忘了後 S＝0.35·S^0.4（下限 0.2）、記得後下限 0.45、上限 365 天（學期考試用，不排一年以上）。tests/fsrs.test.mjs 照這個分法驗
  function fsrs(prev, rating, now) {
    var DAY = 86400000, p = prev || {};
    var clampD = function (v) { return Math.round(Math.min(10, Math.max(1, v)) * 100) / 100; };
    var el = +p.lastReview > 0 ? Math.max(0, (now - p.lastReview) / DAY) : 0;
    var d = isFinite(p.difficulty) ? p.difficulty : (5 - 0.8 * (rating - 3));
    var s = isFinite(p.stability) && p.stability > 0 ? p.stability : ({ 1: 0.25, 2: 0.6, 3: 1.5, 4: 4 }[rating] || 1);
    var reps = p.reps || 0, lapses = p.lapses || 0;
    var r = reps > 0 ? Math.pow(1 + el / (9 * Math.max(0.1, s)), -1) : 1;
    if (reps > 0) {
      d = clampD(d - 0.55 * (rating - 3) + 0.1 * (5 - d));
      if (rating === 1) { lapses++; s = Math.max(0.2, Math.round(0.35 * Math.pow(s, 0.4) * 100) / 100); }
      else {
        // 記得後的穩定度（FSRS v4 公式）：S' = S·(1 + e^w8·(11−D)·S^−w9·(e^{w10·(1−R)}−1)·{困難 w15｜記得 1｜很熟 w16})，預設權重 w8..w10＝1.49、0.14、0.94，w15＝0.29、w16＝2.61。
        // 三個評分共用同一個成長項、只差一個遞增的係數，所以「困難 ≤ 記得 ≤ 很熟」一定成立（B3-06）；R＝1（剛複習完又評一次）時成長項是 0，
        // 不到期的卡反覆按「很熟」不會灌高排程（B3-07）；準時（R≈0.9）記得的倍率約 ×2.5–3.5，間隔長得比舊公式快（B3-15）
        var grow = Math.exp(1.49) * (11 - d) * Math.pow(s, -0.14) * (Math.exp(0.94 * (1 - r)) - 1);
        s = Math.round(Math.min(365, Math.max(0.45, s * (1 + grow * (rating === 2 ? 0.29 : rating === 4 ? 2.61 : 1)))) * 100) / 100;
      }
    } else { d = clampD(d); if (rating === 1) lapses++; }
    reps++;
    return { reps: reps, lapses: lapses, difficulty: d, stability: s, retrievability: Math.round(r * 100) / 100, lastRating: rating, lastReview: now, due: rating === 1 ? now : now + Math.max(600000, Math.round(s * DAY)) };
  }
  function ivl(ms) {
    var m = ms / 60000;
    if (m < 60) return Math.max(1, Math.round(m)) + ' 分';
    if (m < 1440) return Math.round(m / 60) + ' 小時';
    var d = m / 1440;
    return d < 30 ? Math.round(d) + ' 天' : (d < 365 ? Math.round(d / 30) + ' 個月' : (d / 365).toFixed(1) + ' 年');
  }

  // ---------- helpers ----------
  function has(o, k) { return k != null && Object.prototype.hasOwnProperty.call(o, k); }
  // 合併掉的舊單元 key（scripts/unit_merge.json）：舊網址、舊筆記連結、舊題目紀錄都轉到合併後的單元
  function ukey(k) { if (has(U, k)) return k; var a = ((D.legacy || {}).unitAlias || {})[k]; return a && has(U, a) ? a : null; }
  function aliases(u) { var out = []; (u.en.match(/\(([^)]+)\)/g) || []).forEach(function (g) { g.slice(1, -1).split(/\s*[,;\/]\s*/).forEach(function (x) { if (x) out.push(x); }); }); return out; } // 括號裡是別名，可有多個（逗號分隔）
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  // 學習內容英文為主、中文為輔（使用者 2026-11-30）：構造名稱、圖版標題、功能與考點英文在前；介面文字（選單、標題、按鈕）維持中文
  function zhTag(t) { return t ? '<small class="zh">' + esc(t) + '</small>' : ''; }
  // 筆記區（shared/notes-store.js）：把這個構造做成一張捷徑卡；已加入就連到筆記區打開那張卡
  function noteBtn(k, cls) {
    var NT = window.HubNotes; if (!NT || !META.module) return '';
    return NT.has(META.module, k) ? '<a class="' + cls + ' note-on" href="../notes/#' + encodeURIComponent(NT.idFor(META.module, k)) + '" title="打開這張筆記卡">✓ 筆記卡</a>'
      : '<button type="button" class="' + cls + '" data-note-add="' + k + '" title="加入筆記區">＋ 筆記卡</button>';
  }
  function unitHref(k) { var u = U[k], a = (u.apps || [])[0]; return u.content || partTo(k) ? 'unit/' + k : a ? 'atlas/' + a.fig + '/' + a.view + '/' + k : 'unit/' + k; }
  // 臨時筆記區（shared/quicknotes.js）要知道「現在看的是哪個構造」：圖譜選取、單元頁、複習卡
  var lastSel;
  function selectedUnit() { return (R.page === 'atlas' || R.page === 'unit') ? R.unit : R.page === 'review' ? RV.cur : null; }
  function notifySel() { var k = selectedUnit() || null; if (k === lastSel) return; lastSel = k; try { dispatchEvent(new CustomEvent('vr-select', { detail: { unit: k } })); } catch (e) {} }
  // 刷題頁的筆記（使用者 2026-12-03：要能把這題的筆記加到想要的單元）：臨時筆記區用 VR.quizQ() 拿目前這題、預填相關單元
  var QQ = null, lastQ;
  function notifyQ() { var q = R.page === 'quiz' ? QQ : null, s = q ? q.id + (Q.answered[q.id] ? '+' : '') : null; if (s === lastQ) return; lastQ = s; try { dispatchEvent(new CustomEvent('vr-quizq', { detail: { id: q ? q.id : null } })); } catch (e) {} }
  var NAMES; // 題目文字裡提到的構造：英文名（含括號裡的別名）整詞比對
  function mentions(txt) {
    if (!NAMES) { NAMES = []; Object.keys(U).forEach(function (k) { var u = U[k]; if (u.tier === 'ref' || u.generic) return; String(u.en || '').toLowerCase().split(/\s*[()\/]\s*/).forEach(function (n) { n = n.trim(); if (n.length >= 4) NAMES.push([n, k]); }); }); NAMES.sort(function (a, b) { return b[0].length - a[0].length; }); }
    var t = ' ' + String(txt || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ') + ' ', out = [], seen = {};
    NAMES.forEach(function (x) { var n = ' ' + x[0].replace(/[^a-z0-9]+/g, ' ') + ' '; if (!seen[x[1]] && (t.indexOf(n) >= 0 || t.indexOf(n.slice(0, -1) + 's ') >= 0)) { seen[x[1]] = 1; out.push(x[1]); } });
    return out;
  }
  function quizQ() {
    var q = R.page === 'quiz' ? QQ : null; if (!q) return null;
    var done = !!Q.answered[q.id], units = (q.units || []).filter(function (k) { return U[k]; });
    // 作答前只從選項找（選項本來就看得到）；q.units 第一個常是正解，作答後才帶入，免得先洩題
    var txt = [].concat(q.opts || [], (q.pairs || []).map(function (p) { return p.label; }), q.options || [], done ? [q.explain, q.clozeAns, (q.keyConcepts || []).join(' ')] : []).join(' . ');
    var seenEn = {}; units.forEach(function (k) { seenEn[enName(U[k])] = 1; });
    var ment = (done ? (q.rel || []).filter(function (k) { return U[k]; }) : []).concat(mentions(txt)).filter(function (k) { var e = enName(U[k]); if (units.indexOf(k) >= 0 || seenEn[e]) return false; seenEn[e] = 1; return true; }).slice(0, 8);
    return { id: q.id, stem: q.q, sex: q.sex || '', answered: done, units: done ? units : [], mentions: ment };
  }
  function findUnits(t, n, sex) { // 名稱開頭符合的排前面；有給性別（這題是母畜題）時同性別的優先
    t = String(t || '').trim().toLowerCase(); if (!t) return [];
    var hits = [];
    SEARCH.forEach(function (x, i) {
      var at = x.s.indexOf(t); if (at < 0) return;
      var en = enName(U[x.k]).toLowerCase(), r = en.indexOf(t) === 0 || at === 0 ? 0 : x.s.indexOf(' ' + t) >= 0 ? 1 : 2;
      hits.push([r * 2 + (sex && U[x.k].sex && U[x.k].sex !== sex ? 1 : 0), i, x.k]);
    });
    return hits.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; }).slice(0, n || 8).map(function (h) { return h[2]; });
  }
  function addNote(k) {
    var NT = window.HubNotes, u = U[k], a = (u.apps || [])[0]; if (!NT || !u) return;
    NT.add({ mod: META.module, key: k, en: enName(u), zh: u.zh, tier: u.tier, tierLabel: (TIER[u.tier] || {}).label, href: unitHref(k) });
    toast('已加入筆記區：' + enName(u) + ' ' + u.zh);
    render();
  }
  // 構造中文預設遮住、點一下才顯示（使用者 2026-12-02）；換到別的構造就全部重新遮住，不記憶
  var ZH = { sel: undefined, open: {} };
  // solo＝主內容區單獨出現的（單元標題、檢視面板、部位細節、複習答案、指認回饋）：一顆按鈕，可 Tab、觸控高度 44px（.zhs）；
  //   遮住時讀屏念「顯示中文」、翻開後才是中文本身（b16 N5、N1）。
  // 其餘在清單列、連結、選項按鈕、表格列裡（b16 N7）：不可以按鈕裡再包按鈕、也不各佔一個 Tab 停點 → 沒有 role、tabindex=-1，
  //   遮住時 aria-hidden（讀屏只念英文名）；滑鼠、觸控照樣可點，鍵盤使用者從主內容區那一顆翻（同一構造一起切換）
  function zhAttr(on, solo) { return solo ? ' role="button" tabindex="0" aria-pressed="' + !!on + '"' + (on ? '' : ' aria-label="顯示中文"') : ' tabindex="-1"' + (on ? '' : ' aria-hidden="true"'); }
  function zhv(k, tag, solo) { tag = tag || 'small'; var t = U[k] && U[k].zh, on = ZH.open[k]; return t ? '<' + tag + ' class="zh zhv' + (solo ? ' zhs' : '') + (on ? ' on' : '') + '" data-zk="' + esc(k) + '" lang="zh-Hant-TW"' + zhAttr(on, solo) + ' title="點一下顯示／隱藏中文">' + esc(t) + '</' + tag + '>' : ''; }
  function zhSet(x, on) {
    x.classList.toggle('on', !!on);
    if (x.classList.contains('zhs')) { x.setAttribute('aria-pressed', !!on); if (on) x.removeAttribute('aria-label'); else x.setAttribute('aria-label', '顯示中文'); }
    else if (on) x.removeAttribute('aria-hidden'); else x.setAttribute('aria-hidden', 'true');
  }
  function zhReset() { var s = selectedUnit() || null; if (s === ZH.sel) return; ZH.sel = s; ZH.open = {}; $$('.zhv.on').forEach(function (x) { zhSet(x, false); }); }
  function nmHtml(k) { return '<span lang="en">' + esc(enName(U[k])) + '</span>' + zhv(k, 'i'); }
  function biHtml(en, zh) { return en ? '<span lang="en">' + esc(en) + '</span>' + zhTag(String(zh).replace(/\s*\/?\s+[A-Za-z][A-Za-z ]*$/, '')) : esc(zh); } // 目錄的中文常帶英文尾巴（「公牛 Bull」），英文已在前就拿掉
  function lgEn(t) { return /[\u3400-\u9fff]/.test(String(t || '')) ? '' : ' lang="en"'; } // 純英文（沒有中文字）的內容段標 lang=en，讀屏才用英文念（b13 D3）；中英混排的不標
  function enZh(en, zh) { return en ? '<span class="en-line" lang="en">' + esc(en) + '</span><span class="zh-line">' + esc(zh) + '</span>' : esc(zh); } // 功能與考點：英文在上、中文緊接在下（使用者中文理解較快，兩個都留）
  function examLi(c) {
    var li = function (x, i) { return '<li><span class="tag ' + x[0] + '">' + TAGS[x[0]] + '</span>' + enZh((c.examEn || [])[i], x[1]) + '</li>'; }, main = '', extra = '';
    c.exam.forEach(function (x, i) { if (x[0] === 'extra') extra += li(x, i); else main += li(x, i); });
    return main + (extra ? '<li class="extra-head">補充（講義未提及）</li>' + extra : '');
  }
  function relNm(k) { return '<span class="rel-nm"><span lang="en">' + esc(enName(U[k])) + '</span>' + zhv(k) + '</span>'; } // chip 裡英文在上、中文小字在下（iPad 沒有滑鼠，title 提示點不出來）
  function vZh(v) { return v.en ? '<small class="zh">' + esc(v.label.replace(/\s*\((C |L |S\d )?p\.[^)]*\)\s*$/, '')) + '</small>' : ''; }
  function figEn(f) { return f.en || f.title; }
  function vEn(v) { return v.en || v.label; }
  // 點喇叭聽發音（runtime/pron.js，只有肌肉、神經開）：說明面板與構造頁標題的英文名後面一顆喇叭，面板在標題下方；其他單元原樣輸出英文名
  function pronTitle(u) { return window.VRPron && VRPron.enabled ? VRPron.title(enName(u)) : esc(enName(u)); }
  function pronPanel(u) { return window.VRPron && VRPron.enabled ? VRPron.panel(enName(u)) : ''; }
  function enName(u) { return u.en.replace(/(^|[\s(])\S/g, function (c) { return c.toUpperCase(); }).replace(/ (Of|And|The|In|To|With|Et|For|By|On|At) /g, function (m) { return m.toLowerCase(); }); }
  // 講義圖網址：公開網站沒有明文圖（shared/imgcrypt.js 會解密）。知道是加密站後，重繪時直接用解密好的圖，
  // 還沒解密完就先放透明圖，不要每次重繪都先打一次明文網址拿 404 再換圖
  var BLANK = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
  function isrc(v) { // v：圖（view），占位圖照圖的比例佔位，題目圖才不會縮成一個點
    var u = IMG_BASE + v.img, h = window.HubImg, b = h && h.cached(u), enc = false;
    if (b) return 'src="' + b + '"';
    try { enc = sessionStorage.getItem('hub_img_enc') === '1'; } catch (e) {}
    return enc ? 'src="' + BLANK + '" data-isrc="' + esc(u) + '" class="enc-ph" style="--ar:' + (v.w || 4) + '/' + (v.h || 3) + '"' : 'src="' + esc(u) + '"';
  }
  // 手機直向（≤640px）：底部分頁列、速查頁、題目圖局部放大；平板與桌機不受影響
  var PHONE = window.matchMedia('(max-width:640px)');
  // 題目圖放大到被問的框（＋指向點）。框多在圖邊、指引線往內畫，所以範圍至少六成並往圖中央偏
  function cropFor(m) {
    if (!m || !PHONE.matches) return null;
    var b = m.box, xs = [b[0], b[0] + b[2]], ys = [b[1], b[1] + b[3]];
    if (m.at) { xs.push(m.at[0]); ys.push(m.at[1]); }
    var axis = function (a) { var lo = Math.min.apply(0, a), hi = Math.max.apply(0, a), c = (lo + hi) / 2; return [c + (50 - c) * 0.55, Math.max(hi - lo + 8, 62)]; };
    var X = axis(xs), Y = axis(ys), s = Math.min(2.2, 100 / X[1], 100 / Y[1]);
    if (s < 1.15) return null;
    var o = function (c) { return Math.max(0, Math.min(100, (s * c - 50) / (s - 1))); }; // 以 o 為原點放大 s 倍時，c 會落在畫面正中（貼邊時夾住，不露白）
    return { s: s, ox: o(X[0]), oy: o(Y[0]), cx: X[0], cy: Y[0] };
  }
  function qimgHtml(v, m, svgId, alt) {
    var c = cropFor(m);
    return '<button class="qimg' + (c ? ' cropped' : '') + '" id="qimg" aria-label="放大圖片"><span class="crop"' + (c ? ' style="--s:' + c.s.toFixed(2) + ';--ox:' + c.ox.toFixed(1) + '%;--oy:' + c.oy.toFixed(1) + '%" data-s="' + c.s.toFixed(2) + '" data-cx="' + c.cx.toFixed(1) + '" data-cy="' + c.cy.toFixed(1) + '"' : '') + '><img alt="' + alt + '" ' + isrc(v) + '><svg viewBox="0 0 100 100" preserveAspectRatio="none" id="' + svgId + '" aria-hidden="true"></svg></span></button>';
  }
  function toast(t, ms) { $$('.toast').forEach(function (x) { x.parentNode.removeChild(x); }); var el = document.createElement('div'); el.className = 'toast'; el.textContent = t; document.body.appendChild(el); setTimeout(function () { el.remove(); }, ms || 2400); }
  function unitViews(k) {
    var seen = {}, out = [];
    U[k].apps.forEach(function (a) { var id = a.fig + '|' + a.view; if (!seen[id] && VIEW[id]) { seen[id] = 1; out.push(VIEW[id]); } });
    return out;
  }
  function bestMark(k) {
    var best = null, bv = null;
    unitViews(k).forEach(function (v) {
      v.marks.forEach(function (m) {
        if (m.u !== k) return;
        var sc = (m.at ? 2 : 0) + (m.emph ? 1 : 0);
        if (!best || sc > best.sc) { best = { sc: sc, m: m }; bv = v; }
      });
    });
    return best ? { m: best.m, v: bv } : null;
  }
  var RVU = null; // 排得進複習的構造＝可學而且圖上有框（神經、肌肉各有 3 個只有文字的構造排不進來；b6 D9 複習進度的分母只算這些）
  // 校正套用（shared/fixes.js applyOne：本機存檔、sync.js 拉到雲端的新版）會把那張圖的 marks 換成新陣列：任何一張換過就重算（b19：補了框的構造原本要重新整理才算進來）
  var RVM = null, VKEYS = Object.keys(VIEW);
  function rvUnits() {
    var cur = VKEYS.map(function (k) { return VIEW[k].marks; });
    if (!RVU || cur.some(function (m, i) { return m !== RVM[i]; })) { RVU = STUDY_UNITS.filter(bestMark); RVM = cur; }
    return RVU;
  }
  var NS = 'http://www.w3.org/2000/svg';
  function svgEl(tag, a) { var e = document.createElementNS(NS, tag); for (var k in a) e.setAttribute(k, a[k]); return e; }
  function tierCls(k) { return 't-' + U[k].tier; }
  // 圖上樣式以「這一頁」是否醒目為準；其他頁醒目的單字降為「重要單字」
  // 框的分級＝單字的分級（使用者 12-02：以單字為準，同一個單字所有框同一級）；骨骼沒有紅框，維持舊規則
  function viewTier(m) { if (window.HubFix) return HubFix.markTier(m); var t = U[m.u].tier; return META.tierText ? (t === 'key' ? 'note' : t) : t; }
  function cite(v) { return v.cite || ''; }

  // ---------- routing ----------
  var R = { page: 'atlas', fig: null, view: null, unit: null };
  function parseHash() {
    var raw = location.hash.replace(/^#\/?/, ''), p;
    try { p = decodeURIComponent(raw).split('/'); } catch (e) { p = raw.split('/'); }
    var page = p[0] || 'home';
    if (page === 'map') page = 'sp'; // 舊的關聯圖網址（筆記、書籤）改到跨物種大表
    if (['home', 'atlas', 'unit', 'sp', 'quiz', 'review', 'mistakes', 'spot', 'peek'].concat(TABLES.length ? ['tables'] : [], PR ? ['path'] : [], XS_ON ? ['exam'] : []).indexOf(page) < 0) page = 'home'; // spot 各單元都能用（手機刷題的看圖指認），peek＝手機速查
    if (META.spot && page === 'quiz') page = 'spot'; // 骨骼的測驗就是圖上指認（跑台考），沒有文字題
    if (NOSP && page === 'sp') page = TABLES.length ? 'tables' : 'home'; // 肌肉、神經沒有跨物種表（使用者 2026-12-04：換成起止點／支配／作用對照）
    R.page = page;
    if (page === 'atlas') {
      R.fig = has(FIGS, p[1]) ? p[1] : (R.fig || FIG_ORDER[0]);
      var f = FIGS[R.fig];
      R.view = f.views.some(function (v) { return v.id === p[2]; }) ? p[2] : (R.view && f.views.some(function (v) { return v.id === R.view; }) ? R.view : f.views[0].id);
      R.unit = ukey(p[3]);
      var la = R.fig + '/' + R.view; // 上次看的圖只記在這台裝置（不上雲）：另存一個小鍵，換圖不必重寫整份紀錄、也不觸發雲端同步
      if (Store.mem.prefs.lastAtlas !== la && !touring()) { Store.mem.prefs.lastAtlas = la; try { localStorage.setItem(LS_ATLAS, la); } catch (e) {} }
    } else if (page === 'unit') {
      var uk = ukey(p[1]); R.part = partTo(uk) ? uk : null; // 小部位的網址開主單元，捲到「部位細節」那一列
      R.unit = (R.part ? partTo(uk) : uk) || R.unit || pickDefaultUnit();
    } else if (page === 'sp') {
      R.unit = ukey(p[1]); if (partTo(R.unit)) R.unit = partTo(R.unit); // #sp/構造：捲到那一列並標出來
    } else if (page === 'exam') {
      R.xs = has(XS, p[1]) ? p[1] : null; // #exam/<id>：標出那一條並捲到畫面中
    }
  }
  function pickDefaultUnit() { return STUDY_UNITS.filter(function (k) { return U[k].tier === 'key'; })[0] || STUDY_UNITS[0]; }
  function go(h) { if (location.hash !== '#' + h) location.hash = h; else render(); }
  function setHashSilently(h) { try { history.replaceState(null, '', '#' + h); } catch (e) {} }

  // ---------- shell ----------
  function navBadges() {
    // 徽章＝錯題頁實際要處理的項目：答錯未改正的題目＋複習時忘記的單元（測驗連帶標記的單元不重複計）
    var w = openWrong().length + weakUnits().length;
    var due = reviewQueue(true).due;
    $('#nb-mistakes').textContent = w; $('#nb-mistakes').hidden = !w;
    $('#nb-review').textContent = due; $('#nb-review').hidden = !due;
    var mb = $('#mb-review'); if (mb) { mb.textContent = due; mb.hidden = !due; }
  }
  var lastDrill = META.spot ? 'spot' : 'quiz';
  function renderNav() {
    $$('nav.pages a').forEach(function (a) { a.setAttribute('aria-current', a.dataset.p === R.page ? 'page' : 'false'); });
    if (R.page === 'quiz' || R.page === 'spot' || R.page === 'path') lastDrill = R.page;
    var tab = { quiz: 'drill', spot: 'drill', path: 'drill', unit: 'peek', sp: 'peek', mistakes: 'home', tables: 'home', exam: 'home' }[R.page] || R.page;
    $$('.mtabs a').forEach(function (a) { a.setAttribute('aria-current', a.dataset.m === tab ? 'page' : 'false'); if (a.dataset.m === 'drill') a.setAttribute('href', '#' + lastDrill); });
    navBadges();
  }
  // 手機刷題：看圖指認／選擇・填空切換（骨骼只有指認）
  function drillSeg() {
    if (META.spot || !PHONE.matches) return '';
    return '<div class="dseg" role="group" aria-label="題型">' + [['spot', '看圖指認'], ['quiz', '選擇・填空']].concat(PR ? [['path', '路徑・支配']] : []).map(function (x) { return '<a href="#' + x[0] + '" aria-current="' + (R.page === x[0] ? 'page' : 'false') + '">' + x[1] + '</a>'; }).join('') + '</div>';
  }

  // ---------- rail (figure tree + unit index) ----------
  var railTab = 'figs';
  function railFigs() {
    return D.tree.map(function (sx) {
      return '<div class="tree-sex">' + esc(sx.label) + '</div>' + (sx.intro ? '<p class="tree-intro">' + esc(sx.intro) + '</p>' : '') + sx.branches.map(function (br) {
        var open = br.figs.indexOf(R.fig) >= 0;
        return '<details class="br"' + (open ? ' open' : '') + '><summary>' + esc(br.label) + '</summary>' + (br.intro ? '<p class="br-intro">' + esc(br.intro) + '</p>' : '') + br.figs.map(function (fid) {
          var f = FIGS[fid];
          return '<a class="row" href="#atlas/' + fid + '" aria-current="' + (fid === R.fig) + '"><span class="nm"><span lang="en">' + esc(f.enShort || f.en || f.short || f.title) + '</span><i class="zh">' + esc(f.short || f.title) + '</i></span><span class="cnt">' + f.views.length + '</span></a>';
        }).join('') + '</details>';
      }).join('');
    }).join('');
  }
  // 本圖單元：依重要程度分組、組內照圖上先後；側欄清單和 ↑↓ 用同一個順序
  function viewUnits(v) {
    var ks = [], seen = {}, vt = {}, rank = { key: 0, note: 1, base: 2, ref: 3 };
    v.marks.forEach(function (m) { var t = viewTier(m); if (!seen[m.u]) { seen[m.u] = 1; ks.push(m.u); vt[m.u] = t; } else if (rank[t] < rank[vt[m.u]]) vt[m.u] = t; });
    return { vt: vt, order: ['key', 'note', 'base', 'ref'].reduce(function (a, t) { return a.concat(ks.filter(function (k) { return vt[k] === t; })); }, []) };
  }
  function railViewUnits(v) {
    var vu = viewUnits(v), ks = vu.order, vt = vu.vt;
    var html = '';
    ['key', 'note', 'base', 'ref'].forEach(function (t) {
      var list = ks.filter(function (k) { return vt[k] === t; });
      if (!list.length) return;
      html += '<h3>' + TIER[t].label + '　' + list.length + '</h3>' + list.map(function (k) {
        return '<button class="row" data-unit="' + k + '" aria-current="' + (k === R.unit) + '"><span class="sw t-' + t + '"></span><span class="nm">' + nmHtml(k) + '</span>' + (U[k].exam ? '<span class="flag">考</span>' : '') + '</button>';
      }).join('');
    });
    return (html || '<p class="muted" style="padding:8px">這張圖沒有可辨識的構造標籤。</p>') + '<div class="muted" style="font-size:12px;border-top:1px solid var(--line);margin-top:10px;padding:10px 8px;display:grid;gap:4px">' + ['key', 'note', 'base', 'ref'].map(function (t) { return '<span><span class="sw t-' + t + '"></span> ' + TIER[t].label + '：' + TIER[t].hint + '</span>'; }).join('') + '</div>';
  }
  // 側欄整個重繪會把清單捲回頂端：同一份清單（同分頁、同張圖）就還原原本位置，選中的列已看得到就不動；
  // 換清單才把選中的列置中。只捲 .rail-body，不用 scrollIntoView（它會連整頁／抽屜一起捲）
  var railKey = null;
  function renderRail(extraTabLabel, extraHtml) {
    var rail = $('#rail'), oldBody = $('.rail-body', rail), keepY = oldBody ? oldBody.scrollTop : 0;
    var key = railTab === 'figs' || railTab === 'favs' ? railTab : extraTabLabel + (extraTabLabel === RAIL_ON ? '|' + R.fig + '|' + R.view : ''); // 收藏清單換張圖也是同一份：保留捲動位置，選中的列帶進可見範圍
    var same = key === railKey && !rail.hidden && !!oldBody; railKey = key;
    rail.innerHTML = '<div class="rail-tabs" role="tablist"><button role="tab" aria-controls="railBody" data-rt="figs" aria-selected="' + (railTab === 'figs') + '">圖版目錄</button><button role="tab" aria-controls="railBody" data-rt="units" aria-selected="' + (railTab === 'units') + '">' + extraTabLabel + '</button><button role="tab" aria-controls="railBody" data-rt="favs" aria-selected="' + (railTab === 'favs') + '">收藏圖譜</button></div><div class="rail-body" id="railBody" role="tabpanel">' + (railTab === 'figs' ? railFigs() : railTab === 'favs' ? railFavs() : extraHtml) + '</div>';
    var body = $('.rail-body', rail), cur = $('.row[aria-current="true"]', body);
    if (same) body.scrollTop = keepY;
    if (!cur) return;
    // 呼叫端接著才切版面（#main 欄位、#rail.hidden），等這一輪排版完再量
    requestAnimationFrame(function () {
      if (!cur.isConnected || !body.clientHeight) return;
      var br = body.getBoundingClientRect(), cr = cur.getBoundingClientRect();
      if (!same) body.scrollTop += cr.top - br.top - (body.clientHeight - cr.height) / 2;
      else railReveal(body, cur);
    });
  }
  function railReveal(body, cur) { // 選中的列在側欄可見範圍外時，只捲側欄把它帶進來
    var br = body.getBoundingClientRect(), cr = cur.getBoundingClientRect();
    if (cr.top < br.top) body.scrollTop += cr.top - br.top - 8;
    else if (cr.bottom > br.bottom) body.scrollTop += cr.bottom - br.bottom + 8;
  }

  // ---------- 收藏圖譜 ----------
  // Store.mem.favs＝{'圖|視角': {t: 最後一次按的時間, on}}；取消收藏留 on:false（跨裝置合併時較新的取消才贏得過較舊的收藏，shared/merge.js）。
  // 清單依收藏時間排、先收藏的在上面；資料裡已經沒有的圖留在紀錄裡但不列出
  function favOn(k) { var f = (Store.mem.favs || {})[k]; return !!(f && f.on); }
  function favList() { var fv = Store.mem.favs || {}; return Object.keys(fv).filter(function (k) { return fv[k].on && VIEW[k]; }).sort(function (a, b) { return fv[a].t - fv[b].t || (a < b ? -1 : 1); }); }
  // 出處的短寫：講義頁碼（p.28、C p.4），骨骼沒有頁碼改用 Fig. 5-3，都沒有就不顯示
  function citeShort(v) { var c = cite(v), m = /(?:^|\s)((?:[A-Z] )?p\.\s*\S+)$/.exec(c) || /Fig\. ?[\w-]+/.exec(c); return m ? m[1] || m[0] : ''; }
  function railFavs() {
    var ks = favList();
    if (!ks.length) return '<p class="muted" style="padding:8px">還沒有收藏的圖。看圖譜時按圖上方的「收藏」，那張圖就會收進這裡。</p>';
    return '<h3>' + ks.length + ' 張・先收藏的在上面</h3>' + ks.map(function (k) {
      var v = VIEW[k], f = FIGS[v.fig], en = vEn(v).replace(/\s*\((C |L |S\d )?p\.[^)]*\)\s*$/, ''), zh = f.short || f.title, cs = citeShort(v);
      // 左欄縮圖＋頁碼、右欄圖名占滿剩下的寬：英文最多 3 行、中文 2 行，截掉的滑上去看 title
      return '<a class="row fav-row" href="#atlas/' + v.fig + '/' + v.id + '" title="' + esc(en + '\n' + zh) + '" aria-current="' + (R.page === 'atlas' && v.fig === R.fig && v.id === R.view) + '"><span class="fav-th"><img loading="lazy" alt="" ' + isrc(v) + '>' + (cs ? '<span class="cnt">' + esc(cs) + '</span>' : '') + '</span><span class="nm"><span' + lgEn(en) + '>' + esc(en) + '</span><i class="zh">' + esc(zh) + '</i></span></a>';
    }).join('');
  }
  function favBtnIn(on) { return '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/></svg><span>' + (on ? '已收藏' : '收藏') + '</span>'; }
  function favBtnHtml(on) { return '<button type="button" class="fav-btn" id="favBtn" data-testid="fav-btn" aria-pressed="' + on + '" title="' + (on ? '已收藏，按一下取消' : '收藏這張圖') + '">' + favBtnIn(on) + '</button>'; }
  function thumbFav(k) { return favOn(k) ? '<b class="fav-mk" aria-hidden="true">★</b><b class="vh">（已收藏）</b>' : ''; }
  // 按收藏：只改按鈕、縮圖標記和（開著的）收藏清單，不重畫整張圖（翻開的遮字、選中的構造都留著）
  function favToggle() {
    var k = R.fig + '|' + R.view; if (!VIEW[k]) return;
    var fv = Store.mem.favs = Store.mem.favs || {}, p = fv[k], now = Date.now(), on = !favOn(k);
    // 前一次的時間不比現在舊（同一毫秒連按，或別台時鐘快、但還在合併容忍的 TOL 內）：往後推 1，合併時這次才贏；
    // ≥ 現在＋TOL 的是未來時間，合併本來就讓它輸，用現在就好
    fv[k] = { t: p && p.t >= now && p.t < now + window.HubMerge.TOL ? p.t + 1 : now, on: on };
    Store.save();
    on = favOn(k);
    var b = $('#favBtn'); if (b) { b.setAttribute('aria-pressed', on); b.title = on ? '已收藏，按一下取消' : '收藏這張圖'; b.innerHTML = favBtnIn(on); }
    var th = $('#stage .thumb[aria-current="true"]'); if (th) { $$('.fav-mk,.vh', th).forEach(function (x) { x.remove(); }); th.insertAdjacentHTML('beforeend', thumbFav(k)); }
    if (railTab === 'favs') renderRail(RAIL_ON, railViewUnits(atlasView()));
    toast(on ? '已收藏這張圖' : '已取消收藏');
  }

  // ---------- atlas ----------
  var mode = 'explore', revealed = {};
  // 講義圖單獨縮放（不縮放整頁）：倍率 1–6，換圖重設；放大版面（藏頂列、目錄、縮圖列）只存本機、不同步
  var PZ = { s: 1, x: 0, y: 0, pts: {}, pinch: null, d0: null, moved: false }, BIG = lsRaw('vr_atlas_big') === '1';
  function atlasView() { return VIEW[R.fig + '|' + R.view]; }
  var lastViewKey = null;
  function renderAtlas() {
    var v = atlasView(), f = FIGS[R.fig];
    if (mode === 'edit' && !window.HUB_ADMIN) mode = 'explore';
    if (lastViewKey !== R.fig + '|' + R.view) { revealed = {}; lastViewKey = R.fig + '|' + R.view; PZ.s = 1; PZ.x = PZ.y = 0; }
    if (!R.unit && railTab === 'units' && !v.marks.length) railTab = 'figs';
    renderRail(RAIL_ON, railViewUnits(v));
    var old = $('#stage .strip'), sameFig = !!old && old.dataset.fig === R.fig, keepX = sameFig ? old.scrollLeft : 0;
    $('#main').className = 'page cols page-atlas' + (BIG ? ' big' : '');
    $('#stage').hidden = false; $('#ins').hidden = false; $('#rail').hidden = false; $('#work').hidden = true;
    $('#stage').innerHTML =
      '<div class="stage-head"><h1>' + biHtml(f.en, f.title) + '</h1><span class="cite"' + lgEn(vEn(v)) + '>' + esc(vEn(v)) + (v.en ? '（' + esc(v.label.replace(/\s*\((C |L |S\d )?p\.[^)]*\)\s*$/, '')) + '）' : '') + ' · ' + esc(cite(v)) + '</span>' +
      '<div class="stage-tools">' + pzTools(f) + favBtnHtml(favOn(R.fig + '|' + R.view)) + '<div class="seg" role="group" aria-label="圖版模式"><button data-mode="explore" aria-pressed="' + (mode === 'explore') + '">探索</button><button data-mode="cover" aria-pressed="' + (mode === 'cover') + '">遮字自測</button>' + (window.HUB_ADMIN ? '<button data-mode="edit" aria-pressed="' + (mode === 'edit') + '">校正</button>' : '') + '</div>' + bigBtnHtml() + '</div></div>' +
      '<div class="plate-wrap" id="plateWrap"><div class="plate" id="plate"><img id="plateImg" alt="' + esc(f.title + '：' + v.label) + '" draggable="false" ' + isrc(v) + '><svg id="ov" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"></svg></div>' +
      (mode === 'cover' ? '<span class="plate-hint">點灰色字框作答後翻開<span class="kb-only">；<kbd>R</kbd> 重新遮住</span></span>' : '') + '</div>' +
      '<div class="strip" data-fig="' + R.fig + '" aria-label="同一主題的其他視角">' + f.views.map(function (x) {
        return '<a class="thumb" href="#atlas/' + R.fig + '/' + x.id + '" aria-current="' + (x.id === R.view) + '"><img loading="lazy" alt="" ' + isrc(x) + '><span lang="en">' + esc(vEn(x)) + '</span>' + vZh(x) + thumbFav(R.fig + '|' + x.id) + '</a>';
      }).join('') + '</div>';
    if (mode === 'edit') edInit(v); else buildMarkers(v);
    fitPlate();
    drawPlate();
    renderInspector();
    // 整列重繪會把縮圖列捲回開頭：先還原原本位置，再只捲縮圖列讓選中的剛好可見（scrollIntoView 會連整頁一起捲）
    var strip = $('#stage .strip'), cur = $('.thumb[aria-current="true"]', strip);
    strip.scrollLeft = keepX;
    if (cur) {
      var sr = strip.getBoundingClientRect(), cr = cur.getBoundingClientRect();
      var dx = cr.left < sr.left ? cr.left - sr.left : cr.right > sr.right ? cr.right - sr.right : 0;
      if (dx) strip.scrollBy({ left: dx, behavior: sameFig && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto' });
    }
  }
  function fitPlate() {
    var wrap = $('#plateWrap'), plate = $('#plate'), v = atlasView();
    if (!wrap || !plate || !v) return;
    var narrow = window.innerWidth < 1024 && !BIG; // 放大版面：手機、iPad 也用框的實際高度
    if (!narrow) wrap.style.height = ''; // 先清掉窄版留下的高度再量（轉向、切換版面）
    var W = wrap.clientWidth, H = wrap.clientHeight;
    if (narrow) H = Math.min(window.innerHeight * 0.62, W * v.h / v.w);
    var ar = v.w / v.h, w = W, h = W / ar;
    if (h > H) { h = H; w = H * ar; }
    plate.style.width = Math.floor(w) + 'px'; plate.style.height = Math.floor(h) + 'px';
    if (narrow) wrap.style.height = Math.ceil(h) + 'px';
  }
  var PZI = function (d) { return '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + d + '"/></svg>'; };
  function pzTools(f) { // 放大版面時縮圖列藏起來，標題列補上一張／下一張；校正模式不給縮放
    var i = f.views.map(function (x) { return x.id; }).indexOf(R.view);
    return (BIG ? '<button type="button" class="tbtn big-btn" data-railbtn aria-label="開啟目錄">' + PZI('M4 7h16M4 12h16M4 17h16') + '</button><div class="pz-nav" role="group" aria-label="換圖"><button type="button" class="tbtn" data-vstep="-1" aria-label="上一張">' + PZI('M15 5l-7 7 7 7') + '</button><span class="pz-cnt">第 ' + (i + 1) + '／' + f.views.length + ' 張</span><button type="button" class="tbtn" data-vstep="1" aria-label="下一張">' + PZI('M9 5l7 7-7 7') + '</button></div>' : '') +
      (mode === 'edit' ? '' : '<div class="pz" role="group" aria-label="圖片縮放"><button type="button" class="tbtn" data-pz="out" aria-label="縮小圖片">' + PZI('M20 20l-4.6-4.6M8 11h6M17.5 11a6.5 6.5 0 1 1-13 0a6.5 6.5 0 1 1 13 0') + '</button><button type="button" class="tbtn" data-pz="fit" aria-label="重設縮放"><span class="pz-n">100%</span><span class="pz-r">重設</span></button><button type="button" class="tbtn" data-pz="in" aria-label="放大圖片">' + PZI('M20 20l-4.6-4.6M8 11h6M11 8v6M17.5 11a6.5 6.5 0 1 1-13 0a6.5 6.5 0 1 1 13 0') + '</button></div>');
  }
  function bigBtnHtml() { return '<button type="button" class="tbtn big-btn" data-big aria-pressed="' + BIG + '" aria-label="' + (BIG ? '還原版面' : '放大版面') + '">' + PZI(BIG ? 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5' : 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5') + '<span>' + (BIG ? '還原版面' : '放大版面') + '</span></button>'; }
  function bigToggle(on) {
    BIG = on; try { localStorage.setItem('vr_atlas_big', on ? '1' : '0'); } catch (e) {}
    var fb = document.activeElement && document.activeElement.closest && document.activeElement.closest('[data-big]');
    renderAtlas(); if (fb) $('[data-big]').focus();
  }
  function pzApply() {
    var wrap = $('#plateWrap'), pl = $('#plate'); if (!wrap || !pl) return;
    if (mode === 'edit' || PZ.s <= 1) { PZ.s = 1; PZ.x = PZ.y = 0; }
    // 平移夾在框內：放大後比框大就要蓋滿框、比框小就整張留在框內；圖可能靠上對齊，用圖原本的中心算
    var lim = function (v, c, a, A) { var p = a / 2 - c, q = A - a / 2 - c; return Math.max(Math.min(p, q), Math.min(Math.max(p, q), v)); };
    PZ.x = lim(PZ.x, pl.offsetLeft + pl.offsetWidth / 2, pl.offsetWidth * PZ.s, wrap.clientWidth);
    PZ.y = lim(PZ.y, pl.offsetTop + pl.offsetHeight / 2, pl.offsetHeight * PZ.s, wrap.clientHeight);
    pl.style.transform = PZ.s > 1 ? 'translate(' + PZ.x + 'px,' + PZ.y + 'px) scale(' + PZ.s + ')' : '';
    pl.style.setProperty('--pz', PZ.s);
    wrap.classList.toggle('zoomed', PZ.s > 1);
    var g = $('#stage .pz'); if (g) { g.classList.toggle('pz-on', PZ.s > 1); $('.pz-n', g).textContent = Math.round(PZ.s * 100) + '%'; }
  }
  function pzTo(s, px, py) { // px, py：相對圖原本中心的座標，縮放時這一點不動
    s = Math.max(1, Math.min(6, s)); var k = s / PZ.s;
    PZ.x = px - (px - PZ.x) * k; PZ.y = py - (py - PZ.y) * k; PZ.s = s; pzApply();
  }
  function pzPt(x, y) { var pl = $('#plate'), r = $('#plateWrap').getBoundingClientRect(); return [x - r.left - pl.offsetLeft - pl.offsetWidth / 2, y - r.top - pl.offsetTop - pl.offsetHeight / 2]; }
  function pzBtn(z) {
    if (z === 'fit') { PZ.s = 1; pzApply(); return; }
    var r = $('#plateWrap').getBoundingClientRect(), p = pzPt(r.left + r.width / 2, r.top + r.height / 2); // 以框的中心縮放
    pzTo(PZ.s * (z === 'in' ? 1.5 : 1 / 1.5), p[0], p[1]);
  }
  (function () {
    var st = $('#stage'), on = function (e) { return R.page === 'atlas' && mode !== 'edit' && e.target.closest && e.target.closest('#plateWrap'); };
    if (!st) return;
    // 滾輪：≥1024 與放大版面直接縮放；窄版整頁要捲動，只有 Ctrl／⌘ 或已放大時才攔。Ctrl＋滾輪（含觸控板捏合）一律不讓瀏覽器縮放整頁
    st.addEventListener('wheel', function (e) {
      if (!on(e) || !(e.ctrlKey || e.metaKey || PZ.s > 1 || window.innerWidth >= 1024 || BIG)) return;
      e.preventDefault();
      var d = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1), p = pzPt(e.clientX, e.clientY);
      pzTo(PZ.s * (e.ctrlKey ? Math.pow(1.01, -Math.max(-50, Math.min(50, d))) : Math.pow(1.0015, -d)), p[0], p[1]); // 觸控板捏合的 deltaY 很小，曲線比一般滾輪靈敏
    }, { passive: false });
    st.addEventListener('dblclick', function (e) { if (!on(e) || e.target.closest('.mk')) return; var p = pzPt(e.clientX, e.clientY); if (PZ.s > 1) { PZ.s = 1; pzApply(); } else pzTo(2.5, p[0], p[1]); });
    // 拖曳／捏合：移動超過 6px 才算拖曳，確定是拖曳才 capture（pointerdown 就 capture 的話 click 落不到標籤上）
    st.addEventListener('pointerdown', function (e) {
      if (!on(e) || e.button > 0) return;
      if (!Object.keys(PZ.pts).length) { PZ.moved = false; PZ.d0 = [e.clientX, e.clientY]; }
      PZ.pts[e.pointerId] = [e.clientX, e.clientY]; PZ.pinch = null;
    });
    st.addEventListener('pointermove', function (e) {
      var prev = PZ.pts[e.pointerId], wrap = $('#plateWrap'); if (!prev || !wrap) return;
      var ids = Object.keys(PZ.pts);
      if (ids.length === 1) {
        if (PZ.s <= 1 && !PZ.moved) return; // 沒放大時單指沒有東西可拖：手指點標籤晃一下仍算點擊
        if (!PZ.moved && Math.hypot(e.clientX - PZ.d0[0], e.clientY - PZ.d0[1]) < 6) return;
        if (!PZ.moved) { PZ.moved = true; if (PZ.s > 1) try { wrap.setPointerCapture(e.pointerId); } catch (er) {} }
        if (PZ.s > 1) { PZ.x += e.clientX - prev[0]; PZ.y += e.clientY - prev[1]; pzApply(); }
        PZ.pts[e.pointerId] = [e.clientX, e.clientY]; return;
      }
      PZ.moved = true; PZ.pts[e.pointerId] = [e.clientX, e.clientY];
      var a = PZ.pts[ids[0]], b = PZ.pts[ids[1]], dist = Math.hypot(a[0] - b[0], a[1] - b[1]), mid = pzPt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
      if (PZ.pinch) { pzTo(PZ.s * dist / PZ.pinch.d, mid[0], mid[1]); PZ.x += mid[0] - PZ.pinch.m[0]; PZ.y += mid[1] - PZ.pinch.m[1]; pzApply(); }
      PZ.pinch = { d: dist, m: mid };
    });
    var up = function (e) { delete PZ.pts[e.pointerId]; PZ.pinch = null; if (e.type === 'pointercancel' && !Object.keys(PZ.pts).length) PZ.moved = false; }; // 被瀏覽器接手捲動：後面不會有 click
    window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
    document.addEventListener('click', function (e) { if (!PZ.moved) return; PZ.moved = false; if (e.detail && e.target.closest && e.target.closest('#plateWrap')) { e.preventDefault(); e.stopPropagation(); } }, true); // e.detail 0＝鍵盤 Enter 點標籤，不擋 // 拖曳、捏合放開後的那一下不算點標籤
    // Safari（Mac 觸控板）捏合送 gesture 事件：縮放圖片，不縮放整頁；iPad 手指捏合已由 pointer 處理，這裡只擋預設
    var g0 = 1;
    st.addEventListener('gesturestart', function (e) { if (!on(e)) return; e.preventDefault(); g0 = PZ.s; });
    st.addEventListener('gesturechange', function (e) { if (!on(e)) return; e.preventDefault(); if (Object.keys(PZ.pts).length) return; var p = pzPt(e.clientX, e.clientY); pzTo(g0 * e.scale, p[0], p[1]); });
  })();
  function buildMarkers(v) {
    var plate = $('#plate');
    v.marks.forEach(function (m, i) {
      var b = document.createElement('button');
      b.className = 'mk'; b.dataset.unit = m.u; b.dataset.i = i;
      b.style.left = (m.box[0] + m.box[2] / 2) + '%'; b.style.top = (m.box[1] + m.box[3] / 2) + '%';
      b.style.width = (m.box[2] + 1) + '%'; b.style.height = (m.box[3] + 2) + '%';
      b.setAttribute('aria-label', U[m.u].en + ' ' + U[m.u].zh);
      plate.appendChild(b);
      if (m.at) {
        var a = document.createElement('button');
        a.className = 'mk at'; a.dataset.unit = m.u; a.dataset.i = i; a.tabIndex = -1; a.setAttribute('aria-hidden', 'true');
        a.style.left = m.at[0] + '%'; a.style.top = m.at[1] + '%';
        plate.appendChild(a);
      }
    });
  }
  function rectEdge(b, p, AR) {
    var cx = b[0] + b[2] / 2, cy = b[1] + b[3] / 2, dx = p[0] - cx, dy = (p[1] - cy) / AR;
    var tx = dx ? (b[2] / 2) / Math.abs(dx) : Infinity, ty = dy ? (b[3] / 2 / AR) / Math.abs(dy) : Infinity;
    var t = Math.min(tx, ty, 1);
    return [cx + dx * t, cy + dy * t * AR];
  }
  // 畫框時四邊外擴（% 圖寬／圖高）：使用者要舊值 0.3／0.6 的 40%，太大密集排列的字會互相重疊
  var PADX = .12, PADY = .24;
  function drawMarks(ov, v, sel, opts) {
    opts = opts || {};
    ov.textContent = '';
    var AR = v.w / v.h, plate = ov.parentNode;
    var selMarks = v.marks.filter(function (m) { return m.u === sel; });
    var defs = svgEl('defs', {}), mask = svgEl('mask', { id: 'spot' + (opts.id || '') });
    mask.appendChild(svgEl('rect', { x: 0, y: 0, width: 100, height: 100, fill: '#fff' }));
    selMarks.forEach(function (m) {
      if (m.at) mask.appendChild(svgEl('ellipse', { cx: m.at[0], cy: m.at[1], rx: 6, ry: 6 * AR, fill: '#000' }));
      mask.appendChild(svgEl('rect', { x: m.box[0] - .3, y: m.box[1] - .5, width: m.box[2] + .6, height: m.box[3] + 1, rx: .6, fill: '#000' }));
    });
    defs.appendChild(mask); ov.appendChild(defs);
    var spot = svgEl('rect', { 'class': 'spot', x: 0, y: 0, width: 100, height: 100, fill: 'var(--dim)', mask: 'url(#spot' + (opts.id || '') + ')' });
    spot.style.opacity = selMarks.length && !opts.noSpot ? 0.62 : 0; // 2026-12-13 圖譜不畫引線後只靠打光指位置，暗部由 0.5 加深到 0.62
    ov.appendChild(spot);
    if (opts.blind) (v.blind || []).forEach(function (b) { ov.appendChild(svgEl('rect', { x: b[0] - .3, y: b[1] - .6, width: b[2] + .6, height: b[3] + 1.2, fill: '#dfe6e4' })); }); // 遮答案的框要蓋滿字（含下緣），維持原外擴，不跟標籤框縮小
    v.marks.forEach(function (m, mi) {
      var u = U[m.u], vt = viewTier(m), c = 'var(--p-' + vt + ')', on = m.u === sel;
      var x = m.box[0] - PADX, y = m.box[1] - PADY, w = m.box[2] + 2 * PADX, h = m.box[3] + 2 * PADY;
      var covered = ('coverAll' in opts) ? (opts.coverAll === true || !!(opts.coverAll && opts.coverAll[m.u])) : (mode === 'cover' && !revealed[mi]);
      if (covered) {
        var num = opts.nums && opts.nums[m.u], rs = opts.res && m.u in opts.res ? opts.res[m.u] : null; // 填圖卷：格子印題號，交卷後框線改對錯色
        ov.appendChild(svgEl('rect', { x: x, y: y, width: w, height: h, rx: .4, fill: on ? '#17201f' : (num ? '#fff' : '#dfe6e4'), stroke: rs == null ? (num ? '#36597a' : c) : (rs ? 'var(--ok)' : 'var(--carmine)'), 'stroke-width': on || rs != null ? 1.5 : 1, 'vector-effect': 'non-scaling-stroke' }));
        if (!opts.noQ || num) {
          var t = svgEl('text', { x: x + w / 2, y: y + h / 2, 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': Math.min(h * 0.7, 3.2), 'font-weight': num ? 600 : 400, fill: on ? '#fff' : (rs === false ? 'var(--carmine)' : '#36597a'), 'font-family': 'system-ui' });
          t.setAttribute('transform', 'translate(' + (x + w / 2) + ' ' + (y + h / 2) + ') scale(' + (1 / AR) + ' 1) translate(' + -(x + w / 2) + ' ' + -(y + h / 2) + ')');
          t.textContent = num || '?'; ov.appendChild(t);
        }
      } else if ((!opts.hideOthers || on) && !(m.hl === false && !on)) { // 管理員可以把某個標籤設成不打光
        if (vt === 'key' || vt === 'note') {
          ov.appendChild(svgEl('rect', { 'class': 'hl', x: x, y: y, width: w, height: h, rx: .4, fill: c, 'fill-opacity': on ? .22 : .09, stroke: c, 'stroke-width': on ? 1.5 : 1, 'vector-effect': 'non-scaling-stroke' }));
        } else if (on) {
          ov.appendChild(svgEl('rect', { 'class': 'hl', x: x, y: y, width: w, height: h, rx: .4, fill: c, 'fill-opacity': .18, stroke: c, 'stroke-width': 1.5, 'vector-effect': 'non-scaling-stroke' }));
        } else {
          ov.appendChild(svgEl('rect', { 'class': 'hl', x: x, y: y + h - .25, width: w, height: .9, fill: c, 'fill-opacity': vt === 'ref' ? .3 : .7 }));
        }
      }
      // 2026-12-13 使用者要求試用：圖譜（有打光）只打光，不畫引線與端點；沒打光的地方（noSpot：測驗、指認、複習等）照舊畫
      if (on && m.at && opts.noSpot) {
        var s = rectEdge([x, y, w, h], m.at, AR);
        var len = Math.hypot((m.at[0] - s[0]) * plate.clientWidth / 100, (m.at[1] - s[1]) * plate.clientHeight / 100);
        var ln = svgEl('line', { 'class': 'lead on', x1: s[0], y1: s[1], x2: m.at[0], y2: m.at[1], stroke: c, 'vector-effect': 'non-scaling-stroke' });
        ln.style.setProperty('--len', Math.ceil(len) || 1);
        ov.appendChild(ln);
        ov.appendChild(svgEl('ellipse', { cx: m.at[0], cy: m.at[1], rx: .9, ry: .9 * AR, stroke: c, 'stroke-width': 3, fill: '#fff', 'vector-effect': 'non-scaling-stroke' }));
        ov.appendChild(svgEl('ellipse', { cx: m.at[0], cy: m.at[1], rx: .35, ry: .35 * AR, fill: c }));
        ov.appendChild(svgEl('ellipse', { 'class': 'anc-pulse', cx: m.at[0], cy: m.at[1], rx: .9, ry: .9 * AR, stroke: c, 'vector-effect': 'non-scaling-stroke' }));
      }
    });
  }
  function drawPlate() { var ov = $('#ov'); if (!ov) return; if (mode === 'edit') edDraw(); else drawMarks(ov, atlasView(), R.unit); pzApply(); }
  // 滑鼠移到字上時先預覽它指向哪裡（虛線），點下去才正式選取
  function hoverPreview(i) {
    var ov = $('#ov'); if (!ov) return;
    var old = $('#hov', ov); if (old) old.remove();
    // 2026-12-13 圖譜改成只打光、不畫引線，滑鼠預覽的虛線與空心圓也一併停用：只清掉舊的 #hov 就返回（要恢復時拿掉下一行）
    return;
    if (i == null) return;
    var v = atlasView(), m = v.marks[i];
    if (!m || !m.at || m.u === R.unit || (mode === 'cover' && !revealed[i])) return;
    var AR = v.w / v.h, g = svgEl('g', { id: 'hov' });
    var s = rectEdge([m.box[0] - PADX, m.box[1] - PADY, m.box[2] + 2 * PADX, m.box[3] + 2 * PADY], m.at, AR);
    g.appendChild(svgEl('line', { x1: s[0], y1: s[1], x2: m.at[0], y2: m.at[1], stroke: 'var(--ink)', 'stroke-width': 1.5, 'stroke-dasharray': '4 4', 'vector-effect': 'non-scaling-stroke', fill: 'none' }));
    g.appendChild(svgEl('ellipse', { cx: m.at[0], cy: m.at[1], rx: .7, ry: .7 * AR, fill: 'none', stroke: 'var(--ink)', 'stroke-width': 1.5, 'vector-effect': 'non-scaling-stroke' }));
    ov.appendChild(g);
  }
  document.addEventListener('pointerover', function (e) { if (e.pointerType !== 'mouse') return; var b = e.target.closest && e.target.closest('#plate .mk'); hoverPreview(b ? +b.dataset.i : null); });

  var facet = 0;
  function facetPanes(k) {
    var u = U[k], c = u.content;
    var sex = u.sex || 'M';
    if (!c && partTo(k)) { var pk = partTo(k), pt = PART[k] || {};
      return [['介紹', function () {
        return '<p class="part-of">屬於 <a href="#unit/' + k + '"><b lang="en">' + esc(enName(U[pk])) + '</b> ' + esc(U[pk].zh) + '</a> 的一部分，內容整理在那個構造的「部位細節」。</p>' + (pt.text ? '<p>' + esc(pt.text) + '</p>' : '') + appearList(k);
      }]];
    }
    if (!c) {
      return [['介紹', function () {
        return '<p>' + (u.tier === 'ref' ? REF_TEXT : (u.generic ? '這是籠統的圖上標籤，請對照圖中位置理解它指的是哪一層或哪一條構造。' : '這個構造的詳細內容尚未建立。')) + '</p>' + appearList(k);
      }]];
    }
    var tabs = [
      ['介紹', function () { return c.intro.map(function (p) { return '<p' + lgEn(p) + '>' + esc(p) + '</p>'; }).join('') + appearList(k); }],
      ['交互作用', function () {
        if (!c.inter.length) return '<p class="muted">講義與教科書沒有特別描述這個構造的交互作用。</p>';
        return '<ol class="chain">' + c.inter.map(function (r, i) { return '<li><span class="n">' + (i + 1) + '</span><span class="s">' + esc(r[0]) + ' → <b>' + esc(r[1]) + '</b> · ' + esc(r[2]) + '</span><span class="e">結果：' + esc(r[3]) + '</span></li>'; }).join('') + '</ol>';
      }],
      ['功能', function () { return '<p class="big">' + enZh(c.fnMainEn, c.fnMain) + '</p><ul class="pts">' + c.fnPts.map(function (p) { return '<li>' + esc(p) + '</li>'; }).join('') + '</ul>'; }],
      NOSP ? [META.factsShort || '整理', function () { return factsTable(c); }] : ['跨物種', function () { return spTable(c, sex, k); }],
      ['考點', function () { return c.exam.length ? '<ul class="pts plain">' + examLi(c) + '</ul>' : '<p class="muted">沒有另外整理考點。</p>'; }]
    ];
    return NOSP ? tabs.filter(function (t) { return !(t[0] === '交互作用' && !c.inter.length); }) : tabs; // 肌肉、神經沒有交互作用資料時不放空分頁
  }
  // 六個物種寫的都一樣時，收成一行，避免灌水表格
  // 肌肉、神經（META.noSp）：跨物種比較換成「起止點・支配・作用」這類條列事實（content.facts＝[[標題, 內容]]，英文，照講義）
  var NOSP = !!META.noSp, FACTS_TITLE = META.factsTitle || '重點整理';
  function factsTable(c) {
    if (!c.facts || !c.facts.length) return '<p class="muted">沒有特別記載。</p>';
    return '<table class="sp facts"><tbody>' + c.facts.map(function (f) { return '<tr><th scope="row"' + lgEn(f[0]) + '>' + esc(f[0]) + '</th><td' + lgEn(f[1]) + '>' + esc(f[1]) + '</td></tr>'; }).join('') + '</tbody></table>';
  }
  // 外部 3D 解剖（IVALA Learn）介紹（scripts/ext3d.json → meta.ext3d，使用者 2026-12-17）：總覽右欄一個「想看 3D 模型？」連結區，點開介紹小視窗。只做一般外連，要各自用 VIN 帳號登入
  var EXT3D = META.ext3d || null;
  function ext3dHome() {
    if (!EXT3D) return '';
    return '<div class="explain" style="display:grid;gap:2px"><button type="button" class="tour-link" data-ext3d-open style="font:600 16px var(--f-display);margin:0;justify-self:start;text-align:left">想看 3D 模型？</button>' +
      '<span class="muted" style="font-size:13px"><span lang="en">IVALA Learn</span>：獸醫系學生免費，申請後隔天就能開始用。</span></div>';
  }
  function openExt3d() {
    var d = $('#ext3dDlg');
    if (!d) { d = document.createElement('dialog'); d.id = 'ext3dDlg'; d.className = 'ext3d-dlg'; d.setAttribute('aria-labelledby', 'ext3dTtl'); document.body.appendChild(d); }
    var x = function (href, txt) { return '<a href="' + esc(href) + '" target="_blank" rel="noopener noreferrer">' + txt + '</a>'; }, en = function (t) { return '<span lang="en">' + t + '</span>'; };
    d.innerHTML = '<form method="dialog"><button class="icon-btn dlg-close" aria-label="關閉">✕</button></form><div class="ext3d-doc"><h2 id="ext3dTtl">想看 3D 模型？</h2>' +
      '<p>' + en('IVALA Learn') + ' 是用電腦斷層和真實標本做的獸醫 3D 解剖，瀏覽器直接開、不用安裝，構造可以轉、可以點、可以隱藏。這是外部網站，不是本站內容。</p>' +
      '<h3>怎麼開始（獸醫系學生免費）</h3><ol class="pts"><li>' + x(EXT3D.join, '申請 VIN 學生帳號') + '，用學校信箱申請。</li><li>等審核通過。我們自己申請是隔天就開通，實際時間依 VIN 審核。</li>' +
      '<li>' + x(EXT3D.url, '登入 VIN 開 3D Learning') + '，進 ' + en('Anatomy Viewer') + '，從選單挑物種與部位。</li></ol>' +
      '<h3>和這個單元最相關</h3><ul class="pts">' + EXT3D.related.map(function (r) { return '<li><b lang="en">' + esc(r[0]) + '</b><br>' + esc(r[1]) + '</li>'; }).join('') + '</ul>' +
      '<h3>除了 3D 模型還有</h3><ul class="pts"><li>自測模式（' + en('Test Yourself') + '）：把名稱藏起來，點構造自己打名字，馬上對答案。</li>' +
      '<li>選擇題：任何一個 3D 場景都能自動出題，可選一般用名或拉丁名（' + en('NAV') + '）；另外有犬前肢、後肢、胸腔的題庫。</li><li>閃卡：依物種、部位、系統分類，可以自己組牌組。</li>' +
      '<li>其他 3D 內容：內臟、血管、心臟（含超音波切面模擬）、體表分區，也有馬、牛等其他動物。</li><li>方位術語教學：在 3D 骨架上示範 ' + en('proximal') + '／' + en('distal') + ' 這類用語與關節動作。</li></ul>' +
      '<p class="muted" style="font-size:12.5px;margin:12px 0 0">每個人要用自己的帳號，不能共用（官方偵測到共用會停權）。官方建議用電腦的 ' + en('Chrome') + ' 或 ' + en('Firefox') + '，平板與手機還不建議。' + x(EXT3D.guide, 'IVALA 的官方說明') + '</p></div>';
    if (d.showModal && !d.open) d.showModal();
  }
  function spTable(c, sex, k) {
    if (!c.sp && c.spSee && U[c.spSee[0]]) { var to = c.spSee[0]; // 開口／部位單元：物種差異就是主構造的差異，不重複列一次
      return '<p>物種差異同 <a href="#' + unitHref(to) + '"><b lang="en">' + esc(enName(U[to]).replace(/\s*\(.*?\)\s*/g, ' ').trim()) + '</b> ' + esc(U[to].zh) + '</a>，看那個構造的跨物種表 ›</p>' + (c.spSee[1] ? '<p>' + esc(c.spSee[1]) + '</p>' : ''); }
    if (!c.sp) return '<p class="muted">沒有特別記載。</p>';
    var names = SPECIES[sex] || SPECIES['*'] || SPECIES[Object.keys(SPECIES)[0]];
    var core = c.sp.map(function (s, i) { return s[0] + '|' + s[1].replace(names[i], '').replace(/^[（(]?(公|母)?(牛|羊|豬|馬|犬|貓)[）)]?/, '').replace(/^(具有|具|有)/, '').trim(); });
    var uniq = core.filter(function (x, i) { return core.indexOf(x) === i; });
    var big = k && spxRow(k) ? '<p style="margin:10px 0 0"><a class="spx-link" href="#sp/' + k + '">在跨物種大表裡和其他構造一起比 ›</a></p>' : '';
    if (uniq.length === 1) return '<p><span class="g ' + c.sp[0][0] + '">' + GLYPH[c.sp[0][0]] + '</span>' + (META.spAllSame || '六個物種都') + (c.sp[0][0] === 'n' ? '沒有' : '有') + '，講義與教科書沒有強調物種差異。</p>';
    var legend = '<p class="muted sp-legend" style="font-size:12.5px;margin:6px 0 0">● 典型、完整存在　◐ 有，但部分／較小／不恆定／形態位置不同　○ 沒有　– 講義與教科書沒有提到</p>';
    return legend + '<table class="sp"><tbody>' + c.sp.map(function (s, i) { return '<tr><th scope="row">' + names[i] + '</th><td><span class="g ' + s[0] + '">' + GLYPH[s[0]] + '</span>' + esc(s[1].replace(names[i] + '：', '').replace(/^(公|母)?(牛|羊|豬|馬|犬|貓)\s*[：:]\s*/, '')) + '</td></tr>'; }).join('') + '</tbody></table>' + big; // 圖例只放表格上方一條（使用者回報上下兩條措辭不同很亂）
  }
  function appearList(k) {
    var vs = unitViews(k);
    if (vs.length < 2) return '';
    return '<p class="muted vlinks" style="font-size:13px;margin-top:12px">出現在 ' + vs.length + ' 張圖：' + vs.slice(0, 6).map(function (v) { return '<a lang="en" href="#atlas/' + v.fig + '/' + v.id + '/' + k + '">' + esc(vEn(v).replace(/\s*\((C |L |S\d )?p\.\d+.*$/, '').slice(0, 36)) + '</a>'; }).join('、') + (vs.length > 6 ? '…' : '') + '</p>';
  }
  function verifyBadge(u) { // 預設都視為已查核，只標「未查核」（使用者 12-02 要求拿掉「已查核／已對照講義」）
    if (!u.content || u.verify) return '';
    return '<span class="vbadge warn" title="內容尚未經獨立查核">未查核</span>';
  }
  function renderInspector() {
    if (mode === 'edit') { edPanel(); return; }
    var ins = $('#ins'), k = R.unit;
    document.body.classList.toggle('has-sel', !!k);
    if (!k) {
      var av = atlasView(), hasAt = !!(av && av.marks.some(function (m) { return m.at; }));
      ins.innerHTML = '<div class="empty"><div><strong>點圖上的字開始</strong><p>有框線的是講義特別標出的重要單字，底線是一般標註。' + (hasAt ? '<br>有些字點了會把它指的位置打亮。' : '') + '</p><p class="kbd-only"><kbd>J</kbd> <kbd>K</kbd> 上／下一個目錄　<kbd>↑</kbd> <kbd>↓</kbd> 切換構造　<kbd>←</kbd> <kbd>→</kbd> 換頁（到底接下一個目錄）　數字鍵 切換說明分頁　<kbd>F</kbd> 收藏這張圖</p></div></div>';
      return;
    }
    var u = U[k], panes = facetPanes(k);
    markSeen(k);
    if (facet >= panes.length) facet = 0;
    var rl = rels(k);
    ins.innerHTML = '<div class="ins-head ' + tierCls(k) + '"><div class="ins-act">' + noteBtn(k, 'rel') + '<button class="icon-btn" id="closeIns" aria-label="關閉">✕</button></div>' + // 筆記鈕放右上角、✕ 在它右邊（使用者 2026-12-12：手機不用往下滑才看到）
      '<span class="tier"><span class="sw ' + tierCls(k) + '"></span>' + TIER[u.tier].label + (u.exam ? '<span class="flag">考古題出現過</span>' : '') + verifyBadge(u) + '</span>' +
      '<h2 lang="en">' + pronTitle(u) + '</h2>' + zhv(k, 'span', 1) + '<span class="src" lang="en">' + esc((atlasView() && atlasView().marks.some(function (m) { return m.u === k; }) ? atlasView() : unitViews(k)[0] || {}).cite || '') + '</span>' + pronPanel(u) + '</div>' +
      '<div class="tabs" role="tablist">' + panes.map(function (p, i) { return '<button role="tab" aria-controls="insPane" aria-selected="' + (i === facet) + '" data-facet="' + i + '">' + p[0] + (panes.length > 1 ? ' <kbd>' + (i + 1) + '</kbd>' : '') + '</button>'; }).join('') + '</div>' +
      '<div class="ins-body"><div class="pane" id="insPane" role="tabpanel">' + panes[facet][1]() + '</div>' +
      '<div class="rels"><span class="lbl">關聯</span>' + rl.slice(0, 4).map(function (r) { return '<button class="rel" data-unit="' + r.k + '" title="' + esc(r.text) + '"><em>' + r.type + '</em>' + relNm(r.k) + '</button>'; }).join('') +
      (u.content || partTo(k) ? '<a class="rel primary" href="#unit/' + k + '">構造頁</a>' : '') + '</div></div>'; // ins-body：手機上說明＋關聯一起捲動，關聯在最下面；平板桌機 display:contents 不影響版面
  }
  function selectUnit(k) {
    R.unit = k; zhReset();
    setHashSilently('atlas/' + R.fig + '/' + R.view + (k ? '/' + k : ''));
    $$('#rail .row[data-unit]').forEach(function (b) { b.setAttribute('aria-current', String(b.dataset.unit === k)); });
    var body = $('#rail .rail-body'), cur = body && $('.row[aria-current="true"]', body);
    if (cur && body.clientHeight) railReveal(body, cur); // ↑↓ 換構造時側欄跟著捲（B1-06）
    drawPlate(); renderInspector(); notifySel();
    if (k) sheetReveal(k);
  }
  // 手機／iPad 的說明面板是從底部升起的抽屜：選中的字框或它指向的點會被蓋住時，把整頁往上捲，讓兩者都在抽屜上方（B1-07）
  function sheetReveal(k) {
    var ins = $('#ins'), cs = getComputedStyle(ins), pl = $('#plate'), v = atlasView();
    if (cs.position !== 'fixed' || !pl || !v) return;
    var pr = pl.getBoundingClientRect(), insTop = innerHeight - (parseFloat(cs.bottom) || 0) - ins.offsetHeight; // 抽屜升起後的上緣（動畫還在跑，不能量 getBoundingClientRect）
    var head = $('.top') ? $('.top').getBoundingClientRect().bottom : 0, ys = function (m) { var y = [pr.top + m.box[1] / 100 * pr.height, pr.top + (m.box[1] + m.box[3]) / 100 * pr.height]; if (m.at) y.push(pr.top + m.at[1] / 100 * pr.height); return y; };
    var ms = v.marks.filter(function (m) { return m.u === k; }); if (!ms.length) return;
    var m = ms.filter(function (x) { var y = ys(x); return y[0] < innerHeight && y[1] > 0; })[0] || ms[0], y = ys(m), lo = Math.max.apply(null, y), hi = Math.min.apply(null, y);
    if (lo > insTop - 12) window.scrollBy(0, Math.min(lo - insTop + 24, hi - head - 8)); // 往上捲到看得見，但字框上緣不捲進頂列底下
  }
  // 鍵盤換頁：←→ 在同一個目錄（圖版）的視角之間走，走到底接上一個／下一個目錄；J／K 直接跳目錄
  function stepFig(dir) {
    var fi = FIG_ORDER.indexOf(R.fig) + dir;
    if (fi < 0 || fi >= FIG_ORDER.length) { toast(dir > 0 ? '已經是最後一個目錄' : '已經是第一個目錄'); return; }
    go('atlas/' + FIG_ORDER[fi] + '/' + FIGS[FIG_ORDER[fi]].views[0].id);
  }
  function stepView(dir) {
    var vs = FIGS[R.fig].views, i = vs.map(function (x) { return x.id; }).indexOf(R.view) + dir;
    if (i >= 0 && i < vs.length) { go('atlas/' + R.fig + '/' + vs[i].id); return; }
    var fi = FIG_ORDER.indexOf(R.fig) + dir;
    if (fi < 0 || fi >= FIG_ORDER.length) { toast(dir > 0 ? '已經是最後一頁' : '已經是第一頁'); return; }
    var nv = FIGS[FIG_ORDER[fi]].views;
    go('atlas/' + FIG_ORDER[fi] + '/' + nv[dir > 0 ? 0 : nv.length - 1].id);
  }
  function selectRelated(k) {
    var v = atlasView();
    if (v.marks.some(function (m) { return m.u === k; })) return selectUnit(k);
    var vs = unitViews(k);
    if (vs.length) go('atlas/' + vs[0].fig + '/' + vs[0].id + '/' + k); else go('unit/' + k);
  }

  // ---------- unit page ----------
  var unitFilter = { sex: 'all', tier: 'study', q: '' };
  function unitIndexHtml() {
    var ks = Object.keys(U).filter(function (k) {
      var u = U[k];
      if (unitFilter.tier === 'study' && (!u.content || u.generic)) return false;
      if (unitFilter.tier === 'key' && u.tier !== 'key') return false;
      if (unitFilter.tier === 'exam' && !u.exam) return false;
      if (unitFilter.sex !== 'all' && u.sex !== unitFilter.sex) return false;
      return true;
    });
    var order = { key: 0, note: 1, base: 2, ref: 3 };
    ks.sort(function (a, b) { return order[U[a].tier] - order[U[b].tier] || enName(U[a]).localeCompare(enName(U[b]), 'en'); });
    var chips = '<div class="filter">' + [['all', '全部']].concat(GROUPS).map(function (x) { return '<button class="chip" data-usex="' + x[0] + '" aria-pressed="' + (unitFilter.sex === x[0]) + '">' + x[1] + '</button>'; }).join('') + '</div><div class="filter">' +
      [['study', '有內容'], ['key', KEY_SHORT]].concat(HAS_EXAM ? [['exam', '考古']] : []).map(function (x) { return '<button class="chip" data-utier="' + x[0] + '" aria-pressed="' + (unitFilter.tier === x[0]) + '">' + x[1] + '</button>'; }).join('') + '</div>';
    return chips + '<h3>' + ks.length + ' 個構造</h3>' + ks.map(function (k) {
      return '<a class="row" href="#unit/' + k + '" aria-current="' + (k === R.unit) + '"><span class="sw ' + tierCls(k) + '"></span><span class="nm">' + nmHtml(k) + '</span>' + (U[k].exam ? '<span class="flag">考</span>' : '') + (Store.mem.units[k] && Store.mem.units[k].weak ? '<span class="flag" style="color:var(--ochre)">弱</span>' : '') + '</a>';
    }).join('');
  }
  // 部位細節：併進這個單元的小部位與連接標籤（使用者 12-03：不用每個 head／body／吻合都開一個單元）
  function partsHtml(c) {
    var ps = (c.parts || []).filter(function (x) { return U[x[0]]; });
    if (!ps.length) return '';
    return '<h2>部位細節</h2><div><ul class="parts">' + ps.map(function (x) {
      var k = x[0], v = unitViews(k)[0];
      return '<li id="part-' + k + '"' + (R.part === k ? ' class="on"' : '') + '><b lang="en">' + esc(enName(U[k])) + '</b> ' + zhv(k, 'span', 1) + (x[1] ? '<p' + lgEn(x[1]) + '>' + esc(x[1]) + '</p>' : '') + (v ? '<a class="muted" href="#atlas/' + v.fig + '/' + v.id + '/' + k + '">在圖上看 ›</a>' : '') + '</li>';
    }).join('') + '</ul></div>';
  }
  function renderUnit() {
    railTab = 'units';
    renderRail(RAIL_IDX, unitIndexHtml());
    $('#main').className = 'page cols2';
    $('#stage').hidden = true; $('#ins').hidden = true; $('#rail').hidden = false; $('#work').hidden = false;
    var k = R.unit, u = U[k], c = u.content, sex = u.sex || 'M';
    markSeen(k);
    var w = $('#work');
    w.className = 'panel unit-main';
    var vs = unitViews(k), rl = rels(k);
    var body;
    if (!c) {
      body = '<div class="unit-grid"><section><h2>介紹</h2><div><p>' + (u.tier === 'ref' ? REF_TEXT : u.generic ? '籠統的圖上標籤，請到圖版上看它在各張圖中指的是什麼。' : '這個構造的詳細內容尚未建立，請到圖版上看它的位置。') + '</p></div></section></div>';
    } else {
      body = '<div class="unit-grid">' +
        '<section><h2>介紹</h2><div>' + c.intro.map(function (p) { return '<p' + lgEn(p) + '>' + esc(p) + '</p>'; }).join('') + '</div>' + partsHtml(c) +
        '<h2>功能</h2><div><p class="big">' + enZh(c.fnMainEn, c.fnMain) + '</p><ul class="pts">' + c.fnPts.map(function (p) { return '<li>' + esc(p) + '</li>'; }).join('') + '</ul></div></section>' +
        '<section>' + (NOSP && !c.inter.length ? '' : '<h2>交互作用</h2><div>' + (c.inter.length ? '<ol class="chain">' + c.inter.map(function (r, i) { return '<li><span class="n">' + (i + 1) + '</span><span class="s">' + esc(r[0]) + ' → <b>' + esc(r[1]) + '</b> · ' + esc(r[2]) + '</span><span class="e">結果：' + esc(r[3]) + '</span></li>'; }).join('') + '</ol>' : '<p class="muted">沒有特別記載。</p>') + '</div>') +
        '<h2>考點</h2><div>' + (c.exam.length ? '<ul class="pts plain">' + examLi(c) + '</ul>' : '<p class="muted">沒有另外整理考點，照上面的整理背即可。</p>') + '</div></section>' +
        (NOSP ? '<section><h2>' + esc(FACTS_TITLE) + '</h2><div>' + factsTable(c) + '</div></section></div>' : '<section><h2>跨物種</h2><div>' + spTable(c, sex, k) + '</div></section></div>');
    }
    w.innerHTML = '<div class="unit-head ' + tierCls(k) + '"><div><h1 lang="en">' + pronTitle(u) + '</h1>' + zhv(k, 'span', 1) + '</div><div class="meta"><span class="tier-inline" style="color:var(--tc);font-size:12px;display:inline-flex;gap:6px;align-items:center"><span class="sw ' + tierCls(k) + '"></span>' + TIER[u.tier].label + '</span>' + (u.exam ? '<span class="flag">考古題出現過</span>' : '') + verifyBadge(u) +
      (c && spxRow(k) ? '<a class="btn ghost" href="#sp/' + k + '">跨物種表</a>' : '') + (c && bestMark(k) ? '<button class="btn ghost" data-drill="' + k + '">複習這個</button>' : '') + '</div>' + noteBtn(k, 'btn ghost unit-note') + pronPanel(u) + '</div>' + body + // 筆記鈕在標題列最右；寬度 <1024（手機、iPad 直向）和標題同一列貼右上（app.css .unit-note）
      '<div class="unit-foot"><span class="lbl">出現在</span><div class="strip">' + vs.map(function (v) { return '<a class="thumb" href="#atlas/' + v.fig + '/' + v.id + '/' + k + '"><img loading="lazy" alt="" ' + isrc(v) + '><span lang="en">' + esc(vEn(v)) + '</span>' + vZh(v) + '</a>'; }).join('') + '</div>' +
      (rl.length ? '<span class="lbl">關聯</span><div class="chiprow">' + rl.slice(0, 10).map(function (r) { return '<a class="rel" href="#unit/' + r.k + '" title="' + esc(r.text) + '"><em>' + r.type + '</em>' + relNm(r.k) + '</a>'; }).join('') + '</div>' : '') + '</div>';
  }

  // ---------- 標示等級多選（使用者 2026-12-03：拿掉「全部等級」，三個預設都選，可多選；最後一個不能取消） ----------
  var TIERS3 = ['key', 'note', 'base'].filter(function (t) { return STUDY_UNITS.some(function (k) { return U[k].tier === t; }); }); // 只列這個單元真的有的等級（骨骼沒有「重要單字」）
  var HAS_EXAM = STUDY_UNITS.some(function (k) { return U[k].exam; }); // 沒有考古構造的單元（骨骼）不畫「考古」篩選
  var KEY_SHORT = META.tierText ? TIER.key.label : '醒目'; // 篩選鈕上的短名：等級文字被覆寫的單元（骨骼＝講義重點）用它自己的叫法
  function tierSet() { return { key: 1, note: 1, base: 1 }; }
  function tierAllOn(set) { return TIERS3.every(function (t) { return set[t]; }); }
  function tierPass(set, t) { return tierAllOn(set) || !!set[t]; } // 三個都選＝不篩（背景構造、沒有單元的題目也照常列出）
  function tierToggle(set, t) {
    if (set[t] && TIERS3.filter(function (x) { return set[x]; }).length === 1) { toast('至少要留一個標示等級'); return false; }
    set[t] = set[t] ? 0 : 1; return true;
  }
  function tierChips(attr, set, cnt) { return TIERS3.map(function (t) { return '<button class="chip" data-' + attr + '="' + t + '" aria-pressed="' + !!set[t] + '"><span class="sw t-' + t + '"></span>' + esc(TIER[t].label) + (cnt ? '<span class="mono">' + cnt(t) + '</span>' : '') + '</button>'; }).join(''); }

  // ---------- 跨物種大表（使用者 2026-12-03：取代關聯圖。有物種差異的構造列在左邊一長排，格子只寫「和別的物種不一樣的地方」，方便記憶） ----------
  // 符號沿用各單元 content.sp（● 典型完整存在；◐ 有但部分／較小／不恆定／形態位置不同；○ 沒有；– 講義與教科書沒有提到），內容不另寫，改單元資料這裡就跟著變
  var SPX = { g: 'all', t: tierSet(), ex: false, mode: 'full', q: '', exs: !PHONE.matches, shown: {}, rows: null, focus: null }; // exs：顯示考古句（手機欄寬窄，預設收起）
  SPX.sort = 'lvl'; try { if (localStorage.getItem('vr_spx_sort') === 'ord') SPX.sort = 'ord'; } catch (e) {}
  try { var spm = localStorage.getItem('vr_spx_mode'); if (['full', 'glyph', 'quiz'].indexOf(spm) >= 0) SPX.mode = spm; } catch (e) {}
  var SP_EN = { '牛': 'cattle', '羊': 'sheep', '豬': 'pig', '馬': 'horse', '犬': 'dog', '貓': 'cat', '雞': 'chicken', '鴨鵝': 'duck · goose', '鴿': 'pigeon', '鸚鵡': 'parrot', '猛禽': 'raptor', '哺乳類': 'mammal', '人': 'human' };
  var SP_TOK = { // 考古整理句子裡點名到哪個物種（只用在已人工對到該構造的條目上，標 ★）
    '牛': /牛|反芻|\b(cows?|bulls?|cattle|bovine|ruminants?)\b/i, '羊': /羊(?![膜水])|反芻|\b(ewes?|rams?|sheep|goats?|ovine|ruminants?)\b/i, '豬': /豬|\b(sows?|boars?|pigs?|swine|porcine)\b/i,
    '馬': /(^|[^海])馬|\b(mares?|stallions?|horses?|equine)\b/i, '犬': /犬|狗|\b(bitch|dogs?|canine)\b/i, '貓': /貓|\b(queens?|toms?|cats?|feline)\b/i,
    '雞': /雞|\b(chickens?|hens?|roosters?|cocks?)\b/i, '鴨鵝': /鴨|鵝|\b(ducks?|geese|goose|waterfowl)\b/i, '鴿': /鴿|\b(pigeons?|doves?)\b/i, '鸚鵡': /鸚鵡|\bparrots?|psittac/i,
    '猛禽': /猛禽|\b(raptors?|owls?|hawks?|eagles?|falcons?)\b/i, '哺乳類': /哺乳|\bmammals?/i, '人': /人類|\bhumans?\b/i
  };
  function spNames(sex) { return SPECIES[sex] || SPECIES['*'] || SPECIES[Object.keys(SPECIES)[0]]; }
  function spShort(n) { return String(n).replace(/^(公|母)(?=.)/, ''); }
  function spClean(t, name) { return String(t || '').replace(name + '：', '').replace(/^(公|母)?(牛|羊|豬|馬|犬|貓)\s*[：:]\s*/, '').trim(); }
  function reEsc(x) { return String(x).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  function spNorm(t, name, zh) { // 比較前拿掉開頭的物種名（「公牛具…」）與構造本身的中文名（「提睪肌發達」→「發達」），只留真正描述
    t = spClean(t, name).replace(new RegExp('^(?:' + reEsc(name) + '|' + reEsc(spShort(name)) + ')(?:的|之)?\\s*[：:]?\\s*'), '');
    var zs = String(zh || '').split(/[／\/、（(]/)[0].trim();
    return spClauses(t).map(function (c) { if (zs.length >= 2 && c.indexOf(zs) === 0) { var r = c.slice(zs.length).replace(/^(?:的|之|\s)+/, ''); if (r) return r; } return c; });
  }
  function spClauses(t) { // 依逗號、分號、句號切成小句，括號裡的逗號不切
    var out = [], cur = '', depth = 0;
    for (var i = 0; i < t.length; i++) {
      var ch = t[i];
      if ('（(［['.indexOf(ch) >= 0) depth++; else if ('）)］]'.indexOf(ch) >= 0) depth = Math.max(0, depth - 1);
      if (!depth && '，,；;。'.indexOf(ch) >= 0) { if (cur.trim()) out.push(cur.trim()); cur = ''; } else cur += ch;
    }
    if (cur.trim()) out.push(cur.trim());
    return out;
  }
  function spxEm(t) { // 否定／缺少用紅、特別發達用單元色、數字加粗：一眼看到「哪裡不一樣」
    var re = /(不明顯|不發達|不恆定|不存在|不形成|沒有|缺乏|缺如|退化|無|缺|僅|只有)|(最[大長厚寬多高粗發達顯著]+|特有|唯一|特化|發達|顯著|粗大|巨大|很大|較大|較長|較多)|(\d+(?:\.\d+)?(?:\s*[–~\-－]\s*\d+(?:\.\d+)?)?\s*(?:對|個|枚|葉|條|根|塊|節|片|層|cm|mm|%|kg)?)/g;
    var out = '', last = 0, m;
    while ((m = re.exec(t))) {
      out += esc(t.slice(last, m.index)) + '<b class="' + (m[1] ? 'neg' : m[2] ? 'pos' : 'num') + '">' + esc(m[0]) + '</b>';
      last = re.lastIndex;
    }
    return out + esc(t.slice(last));
  }
  function spxRows() {
    if (SPX.rows) return SPX.rows;
    var first = {}, ord = 0, gi = {};
    FIG_ORDER.forEach(function (fid) { FIGS[fid].views.forEach(function (v) { v.marks.forEach(function (m) { if (!has(first, m.u)) first[m.u] = ord++; }); }); });
    GROUPS.forEach(function (g, i) { gi[g[0]] = i; });
    var exItems = {};
    ((META.examSummary || {}).items || []).forEach(function (it) { if (it.mod === META.module || !META.module) (it.units || []).forEach(function (k) { (exItems[k] = exItems[k] || []).push(it); }); });
    var rows = [];
    STUDY_UNITS.forEach(function (k) {
      var u = U[k], sp = u.content && u.content.sp;
      if (!sp || sp.length < 2) return;
      var names = spNames(u.sex || 'M'), shorts = names.map(spShort);
      var ref = shorts.map(function (s) { return /^(哺乳類|人)$/.test(s); });
      var txt = sp.map(function (s, i) { return spClean(s[1], names[i]); });
      for (var pass = 0; pass < 2; pass++) txt = txt.map(function (t, i) { // 「與犬相同」：換成那個物種的原文
        var m = t.match(/^(?:構造|形態|結構|大致|其餘|其他)?(?:與|同)\s*(\S{1,4}?)\s*(?:相同|一樣|類似)?[。.]?$/); if (!m) return t;
        var j = names.indexOf(m[1]); if (j < 0) j = shorts.indexOf(spShort(m[1]));
        return j >= 0 && j !== i && !/^(?:構造|形態|結構|大致|其餘|其他)?(?:與|同)/.test(txt[j]) ? txt[j] : t;
      });
      var cl = txt.map(function (t, i) { return spNorm(t, names[i], u.zh); }), core = [], nCore = ref.filter(function (x) { return !x; }).length;
      cl.forEach(function (c, i) { if (!ref[i]) core.push(c); });
      var common = (core[0] || []).filter(function (x) { return core.every(function (c) { return c.indexOf(x) >= 0; }); });
      var res = cl.map(function (c) { return c.filter(function (x) { return common.indexOf(x) < 0; }).join('，'); });
      var gl = sp.map(function (s) { return s[0]; });
      var freq = {}, rfreq = {}, maxG = 0, maxR = 0, majR = null;
      gl.forEach(function (g, i) { if (!ref[i]) { freq[g] = (freq[g] || 0) + 1; maxG = Math.max(maxG, freq[g]); } });
      res.forEach(function (r, i) { if (!ref[i]) { rfreq[r] = (rfreq[r] || 0) + 1; if (rfreq[r] > maxR) { maxR = rfreq[r]; majR = r; } } });
      var majG = Object.keys(freq).filter(function (g) { return freq[g] === maxG; });
      var gDiff = Object.keys(freq).length > 1 || gl.some(function (g, i) { return ref[i] && majG.indexOf(g) < 0; });
      var tDiff = res.some(function (r, i) { return r !== res[0]; });
      if (!gDiff && !tDiff) return; // 每個物種都一樣：不上大表
      var odd = gl.map(function (g, i) {
        if (shorts[i] === '人') return 0; // 骨骼的人欄只當參考，不標差異框（使用者 2026-12-03：無視人的部分）
        if (majG.length === 1 && g !== majG[0]) return 2; // 符號和多數不同：最該記的差異
        if (maxR * 2 > nCore && res[i] && res[i] !== majR && (ref[i] || rfreq[res[i]] === 1)) return 1; // 多數物種寫法一樣、只有它不同（符號相同）
        return 0;
      });
      var items = exItems[k] || [], star = shorts.map(function (s) { return items.some(function (it) { return SP_TOK[s] && SP_TOK[s].test(it.t); }); });
      rows.push({ k: k, u: u, gi: has(gi, u.sex) ? gi[u.sex] : GROUPS.length, ord: has(first, k) ? first[k] : 1e6, names: names, shorts: shorts, ref: ref, gl: gl, res: res, common: common.join('，'), odd: odd, items: items, star: star, exam: !!(u.exam || items.length), gDiff: gDiff, lvl: spxLvl(gl.filter(function (g, i) { return shorts[i] !== '人'; }), ref.filter(function (x, i) { return shorts[i] !== '人'; })), nOdd: odd.filter(Boolean).length });
    });
    rows.sort(function (a, b) { return a.gi - b.gi || a.ord - b.ord; });
    return (SPX.rows = rows);
  }
  // 差異程度（使用者 2026-12-03：紅色差異優先、黃色部分差異其次、綠色沒太大差異放最下面）。對照欄（哺乳類／人）另成一級，不然禽類幾乎每列都因哺乳類 ○ 排到最上面
  var SPX_LVL = ['有物種沒有（○）', '有物種只有部分或較小（◐），或講義與教科書沒有提到（–）', '只和對照欄不同', '各物種符號都一樣']; // 標題要和 spxLvl 的規則一致（B3-18）：第 1 級也收「● 與 – 混在一起」；第 3 級的描述不一定不同
  function spxLvl(gl, ref) { // ref：會另成一級的對照欄（禽類的哺乳類）；骨骼的「人」傳進來前就拿掉，完全不影響等級
    var core = gl.filter(function (g, i) { return !ref[i]; });
    if (core.indexOf('n') >= 0 && core.some(function (g) { return g !== 'n'; })) return 0;
    if (core.indexOf('s') >= 0 && core.some(function (g) { return g !== 's'; })) return 1;
    if (core.some(function (g) { return g !== core[0]; })) return 1; // 例：● 與 – 混在一起
    return gl.some(function (g, i) { return ref[i] && g !== core[0]; }) ? 2 : 3; // 只算禽類的哺乳類欄；骨骼的「人」不看（使用者 2026-12-03）
  }
  function spxSorted(rows) { return SPX.sort === 'lvl' ? rows.slice().sort(function (a, b) { return a.gi - b.gi || a.lvl - b.lvl || a.ord - b.ord; }) : rows; }
  function spxRow(k) { if (NOSP) return null; return spxRows().filter(function (r) { return r.k === k; })[0] || null; }
  function spxFilter(r) {
    if (SPX.g !== 'all' && r.u.sex !== SPX.g) return false;
    if (!tierPass(SPX.t, r.u.tier)) return false;
    if (SPX.ex && !r.exam) return false;
    if (SPX.mode === 'glyph' && !r.gDiff) return false; // 只看符號：符號全一樣（只有文字不同）的列不列
    if (SPX.q) { var q = SPX.q.toLowerCase(); if ((r.u.en + ' ' + (r.u.zh || '')).toLowerCase().indexOf(q) < 0) return false; }
    return true;
  }
  function spxGl(g) { return '<span class="gl d-' + g + '" role="img" aria-label="' + GLYPH[g] + '" title="' + GLYPH[g] + '"></span>'; } // 用 CSS 畫圓點，各平台字型的 ◐ 大小不一
  function spxCell(r, i) {
    var g = r.gl[i], id = r.k + ':' + i, cls = 'c-' + g + (r.odd[i] === 2 ? ' odd' : r.odd[i] === 1 ? ' oddt' : '') + (r.ref[i] ? ' refc' : '');
    var star = r.star[i] ? '<i class="spx-star" title="考古重點有點名這個物種">★</i>' : '';
    if (SPX.mode === 'quiz' && !SPX.shown[id]) return '<td class="hid' + (r.ref[i] ? ' refc' : '') + '"><button class="spx-q" data-spxc="' + esc(id) + '" aria-label="翻開 ' + esc(r.names[i]) + '">？</button></td>';
    var body = SPX.mode === 'glyph' || !r.res[i] ? '' : '<span class="tx">' + spxEm(r.res[i]) + '</span>';
    return '<td class="' + cls + '">' + spxGl(g) + star + body + '</td>';
  }
  function spxTable() {
    var rows = spxSorted(spxRows().filter(spxFilter));
    var cols = rows[0] ? rows[0].shorts : spNames(GROUPS[0][0]).map(spShort), nc = cols.length, html = '', lastG = null, lastL = null;
    var sameCols = rows.every(function (r) { return r.shorts.join() === cols.join(); });
    rows.forEach(function (r) {
      if (r.gi !== lastG) {
        lastG = r.gi; var g = GROUPS[r.gi], n = rows.filter(function (x) { return x.gi === r.gi; }).length;
        html += '<tr class="spx-sec"><th scope="rowgroup" colspan="' + (nc + 1) + '"><span><b>' + esc(g ? g[1] : '其他') + '</b><small>' + n + ' 個構造' + (sameCols ? '' : '　' + r.names.map(esc).join('・')) + '</small></span></th></tr>';
        lastL = null;
      }
      if (SPX.sort === 'lvl' && r.lvl !== lastL) {
        lastL = r.lvl; var nl = rows.filter(function (x) { return x.gi === r.gi && x.lvl === r.lvl; }).length;
        html += '<tr class="spx-lvl l' + r.lvl + '"><th colspan="' + (nc + 1) + '"><span><i></i>' + SPX_LVL[r.lvl] + '<small>' + nl + '</small></span></th></tr>';
      }
      var ex = r.items.length ? '<div class="spx-ex">' + r.items.slice(0, 2).map(function (it) { return '<span><b>考古</b>' + esc(it.t) + '</span>'; }).join('') + '</div>' : '';
      html += '<tr data-k="' + r.k + '"' + (SPX.focus === r.k ? ' class="focus"' : '') + '><th scope="row" class="' + tierCls(r.k) + '"><a href="#unit/' + r.k + '"><span class="nm" lang="en">' + esc(enName(r.u)) + '</span>' + (r.exam ? '<span class="flag">考</span>' : '') + '</a>' + zhv(r.k) +
        (r.common ? '<div class="spx-common"><b>共通</b>' + esc(r.common) + '</div>' : '') + ex + '</th>' + r.gl.map(function (_, i) { return spxCell(r, i); }).join('') + '</tr>';
    });
    if (!rows.length) html = '<tr><td colspan="' + (nc + 1) + '" class="muted" style="padding:24px">沒有符合條件的構造。</td></tr>';
    var head = '<thead><tr><th scope="col" class="spx-corner">構造 <small>' + rows.length + '</small></th>' + cols.map(function (c, i) {
      return '<th scope="col"' + (/^(哺乳類|人)$/.test(c) ? ' class="refc"' : '') + '><span class="spx-col">' + esc(c) + '<small>' + (c === '人' ? 'human・參考' : esc(SP_EN[c] || '')) + '</small></span></th>';
    }).join('') + '</tr></thead>';
    return '<table class="spx' + (SPX.mode === 'glyph' ? ' compact' : '') + (SPX.exs ? ' exs' : '') + '">' + head + '<tbody>' + html + '</tbody></table>';
  }
  function renderSpx() {
    $('#main').className = 'page'; $('#rail').hidden = true; $('#stage').hidden = true; $('#ins').hidden = true; $('#work').hidden = false;
    var w = $('#work'); w.className = 'panel work spx-page';
    var rows = spxRows(), cols = rows[0] ? rows[0].shorts : [];
    if (R.unit && SPX.focus !== R.unit) { // 從單元頁點進來：先把會擋住這一列的篩選清掉
      SPX.focus = R.unit;
      var fr = spxRow(R.unit); if (fr && !spxFilter(fr)) { SPX.g = 'all'; SPX.t = tierSet(); SPX.ex = false; SPX.q = ''; }
    }
    var chips = function (attr, list, cur) { return list.map(function (x) { return '<button class="chip" data-' + attr + '="' + x[0] + '" aria-pressed="' + (String(cur) === String(x[0])) + '">' + x[1] + '</button>'; }).join(''); };
    var grp = GROUPS.length <= 3 ? '<div class="filter">' + chips('spxg', [['all', '全部']].concat(GROUPS), SPX.g) + '</div>'
      : '<select class="sp-sel" id="spxG" aria-label="系統">' + [['all', '全部系統']].concat(GROUPS).map(function (g) { return '<option value="' + g[0] + '"' + (SPX.g === g[0] ? ' selected' : '') + '>' + esc(g[1]) + '</option>'; }).join('') + '</select>';
    w.innerHTML = '<div class="work-head spx-head">' + // 篩選在左、標題與搜尋在右，壓成一列，表格空間留大（使用者 2026-12-03）
      '<div class="wh-opts">' + grp +
      '<div class="filter" role="group" aria-label="標示等級（可多選）">' + tierChips('spxt', SPX.t) + '</div>' +
      (HAS_EXAM ? '<div class="filter"><button class="chip" data-spxex="1" aria-pressed="' + SPX.ex + '">只看考古</button><button class="chip" data-spxexs="1" aria-pressed="' + SPX.exs + '">顯示考古句</button></div>' : '') +
      '<div class="filter" role="group" aria-label="排序">' + chips('spxs', [['lvl', '差異大的先'], ['ord', '講義順序']], SPX.sort) + '</div>' +
      '<div class="filter spx-mode" role="group" aria-label="顯示方式">' + chips('spxm', [['full', '完整'], ['glyph', '只看符號'], ['quiz', '遮住自測']], SPX.mode) + (SPX.mode === 'quiz' ? '<button class="chip" data-spxall="1">全部翻開</button>' : '') + '</div>' +
      '</div><div class="spx-title"><h1>跨物種比較</h1><input class="field spx-q-in" id="spxQ" type="search" placeholder="找構造（英／中）" autocomplete="off" aria-label="找構造" value="' + esc(SPX.q) + '"></div></div>' +
      '<div class="spx-wrap" id="spxWrap">' + spxTable() + '</div>' +
      '<div class="spx-legend"><span>' + spxGl('y') + '典型、完整存在</span><span>' + spxGl('s') + '有，但部分／較小／不恆定／形態位置不同</span><span>' + spxGl('n') + '沒有</span><span>' + spxGl('u') + '講義與教科書沒有提到</span><span><i class="sw-odd"></i>和多數物種不同</span><span><i class="spx-star">★</i>考古重點點名</span><span class="muted">格子只寫和別的物種不同的地方，共通的寫在構造名下方</span></div>';
    if (SPX.focus && !SPX.nojump) requestAnimationFrame(function () {
      var tr = $('#spxWrap tr[data-k="' + SPX.focus + '"]'), wr = $('#spxWrap'); if (!tr || !wr) return;
      var head = $('#spxWrap thead'), top = tr.offsetTop - (head ? head.offsetHeight : 0) - 24;
      wr.scrollTop = Math.max(0, top);
      if (wr.scrollHeight <= wr.clientHeight + 4) tr.scrollIntoView({ block: 'center' }); // 平板直向整頁捲動時
    });
  }
  function spxRedraw() { var wr = $('#spxWrap'); if (!wr) return renderSpx(); var st = wr.scrollTop, sl = wr.scrollLeft; renderSpx(); wr = $('#spxWrap'); if (wr) { wr.scrollTop = st; wr.scrollLeft = sl; } }
  document.addEventListener('click', function (e) {
    var el = e.target.closest && e.target.closest('[data-spxs],[data-spxg],[data-spxt],[data-spxex],[data-spxexs],[data-spxm],[data-spxc],[data-spxall]'); if (!el || R.page !== 'sp') return;
    var d = el.dataset, keep = false;
    if (d.spxc) { SPX.shown[d.spxc] = 1; var td = el.parentNode, p = d.spxc.split(':'), r = spxRow(p[0]); if (r && td) td.outerHTML = spxCell(r, +p[1]); return; }
    if (d.spxs) { SPX.sort = d.spxs; try { localStorage.setItem('vr_spx_sort', SPX.sort); } catch (er) {} }
    else if (d.spxg) SPX.g = d.spxg;
    else if (d.spxt) { if (!tierToggle(SPX.t, d.spxt)) return; }
    else if (d.spxex) SPX.ex = !SPX.ex;
    else if (d.spxexs) { SPX.exs = !SPX.exs; el.setAttribute('aria-pressed', String(SPX.exs)); var tb = $('#spxWrap .spx'); if (tb) { tb.classList.toggle('exs', SPX.exs); return; } keep = true; } // 只切 class，不重建整張表（B3-14）
    else if (d.spxm) { SPX.mode = d.spxm; SPX.shown = {}; keep = true; try { localStorage.setItem('vr_spx_mode', SPX.mode); } catch (er) {} }
    else if (d.spxall) { spxRows().forEach(function (r) { r.gl.forEach(function (_, i) { SPX.shown[r.k + ':' + i] = 1; }); }); keep = true; }
    SPX.nojump = true;
    if (keep) spxRedraw(); else { renderSpx(); var wr = $('#spxWrap'); if (wr) wr.scrollTop = 0; }
    SPX.nojump = false;
  });
  var spxQT = 0; // 搜尋：打字停 150ms 才重建表格，連續打字不會每個字都整張重建（B3-14）
  document.addEventListener('input', function (e) { if (e.target.id === 'spxQ') { var v = e.target.value.trim(); clearTimeout(spxQT); spxQT = setTimeout(function () { if (R.page !== 'sp') return; SPX.q = v; var wr = $('#spxWrap'); if (wr) { wr.innerHTML = spxTable(); wr.scrollTop = 0; } }, 150); } });
  document.addEventListener('change', function (e) { if (e.target.id === 'spxG') { SPX.g = e.target.value; SPX.nojump = true; renderSpx(); SPX.nojump = false; } });

  // ---------- quiz ----------
  var Q = { filter: 'all', list: [], i: 0, answered: {} };
  // 題目順序每次隨機
  var QID = Object.create(null); QUIZ.forEach(function (q) { QID[q.id] = 1; }); // 不帶原型：紀錄裡叫 constructor 的題號不會查到東西
  function qwN(id) { var w = Store.mem.qwrong[id]; return w && w.n > 0 ? w.n : 0; } // 這題還沒改正的錯誤次數（紀錄裡的壞值當 0）
  function openWrong() { return Object.keys(Store.mem.qwrong).filter(function (id) { return qwN(id) && QID[id]; }); }
  // 選項顯示順序：題庫裡自編題的正解多半排第一個（生殖 67%、禽類 66%），顯示時洗牌。data-opt、作答與錯題紀錄仍用題庫原本的序號，代號 A–E 照顯示位置給。
  // 詳解裡寫死的選項代號（Answer: (B)、Option A is wrong、選項 C、D 錯…；生殖 120 題、禽類 2 題）跟著改寫成新位置（optText）。
  // 不洗的題（optFixed）：是非題、整份考古題（照原卷）、題幹或選項引用了選項代號（OPT_LET）、任何地方引用了選項位置（OPT_POS）、
  // 詳解裡有認不出是不是選項代號的獨立字母（圖上的 A–E 切面、「A places …」這類不規則寫法）
  var OPT_LET = /\b([Oo]ptions?|[Cc]hoices?|[Aa]nswers?|[Dd]istractors?)\s*:?\s*\(?[A-E]\b|\([A-E]\)|（[A-E]）|\b[A-E]\s+(is|are|was|were)\s+(the\s+)?(correct|wrong|incorrect|right|true|false|not)\b|\b[A-E](\s*,\s*[A-E])*\s*,?\s*(and|or|&)\s+[A-E]\b(?![-'’])|選項\s*[A-E]|[A-E]\s*選項/;
  var OPT_POS = /\b([Aa]ll|[Nn]one|[Bb]oth|[Nn]either|[Ee]ither|[Aa]ny|[Tt]wo|[Ee]ach) of the (above|following|options|choices|answers)\b|\b([Aa]bove|[Ff]irst|[Ss]econd|[Tt]hird|[Ff]ourth|[Ll]ast) (options?|distractors?)\b|以上皆|以上都|以上何|上述|(^|\n)([Tt]he )?([Rr]everse|[Oo]pposite)\.?(\n|$)/; // 最後一種：整個選項就是「The reverse」（指前一個選項）
  var LETTERS = 'ABCDEFGH', ORD = new WeakMap(); // 以 Q.answered 這個物件為鍵：每一輪（Q.answered 換新）重洗一次，同一輪內重畫順序不變
  // 詳解裡算「選項代號」的寫法（只認這幾種；一串代號＝A、B and C 這樣的列舉）：
  //   句首的 (A)／Answer: B、正解 B、答案：(B)／Option A、選項 A、B／句首的「A is wrong」「B and D are wrong」「C 正確」「A、D 錯」
  var EX_REF = (function () {
    var L = '[A-E]', sep = '(?:\\s*[,、]\\s*|\\s*,?\\s+(?:and|or)\\s+|\\s*[和與及或]\\s*)', list = L + '(?:' + sep + L + ')*', end = "(?![A-Za-z0-9'’-])";
    return new RegExp('(?:^|[.;:。；：，、]\\s*)\\(' + L + '\\)(?:' + sep + '\\(' + L + '\\))*' +
      '|(?:[Aa]nswers?(?:\\s+(?:is|are))?|正確答案|正解|答案)\\s*[:：為是選]?\\s*\\(?' + list + '\\)?' + end +
      '|(?:[Oo]ptions?|選項)\\s*' + list + end +
      '|(?:^|[.;:。；：，)）]\\s*)' + list + '(?=\\s*(?:錯|正確|不正確|皆|均|都)|\\s+(?:is|are|was|were)\\s+(?:therefore\\s+|thus\\s+|also\\s+|all\\s+|both\\s+)?(?:wrong|correct|incorrect|right|not)\\b)', 'g');
  })();
  var EX_OK = /[Tt]ype [A-E]\b|[A-E]\s*型|[Vv]itamin [A-E]\b|維生素\s*[A-E]|\bB(?= (?:cells?|lymphocytes?)\b|\s*(?:細胞|淋巴))/g; // 不是選項代號的字母：type B、A 型、vitamin D、B cells
  var EX_LONE = /(^|[^A-Za-z0-9'’&°-])[A-E](?![A-Za-z0-9'’-])/, EX_ART = /(^|[^A-Za-z0-9'’&°-])A(?= [a-z])/g; // 獨立的大寫 A–E；句子裡的冠詞 A
  // 把詳解裡的選項代號換成顯示位置的代號（ord[顯示位置]＝題庫序號）。回傳 null＝樣式不規則：還有認不出來的獨立字母，或代號超出這題的選項數
  function optText(text, ord) {
    text = String(text || ''); var refs = 0, bad = false;
    var out = text.replace(EX_REF, function (m) {
      refs++;
      return m.replace(/(^|[^A-Za-z])([A-E])(?![A-Za-z])/g, function (_, pre, c) { var pos = ord.indexOf(LETTERS.indexOf(c)); if (pos < 0) bad = true; return pre + '\u0001' + LETTERS[pos]; });
    });
    var rest = out.replace(/\u0001./g, '~').replace(EX_OK, '~');
    if (!refs) rest = rest.replace(EX_ART, '$1~'); // 詳解完全沒提選項代號時，「A hen can…」的 A 是冠詞；有提的話分不出來，當不規則
    return bad || EX_LONE.test(rest) ? null : out.replace(/\u0001/g, '');
  }
  // 這題的選項能不能洗牌：題幹、選項、詳解提到選項代號或位置（All of the above、the first option…）就不洗
  // shortcut: 靠上面幾條英文／中文樣式認，認不出的新寫法會被洗亂, 題庫加了新寫法或有人回報代號對不上時再補樣式或在題目標 fixed
  function optFixed(q) {
    var id = q.opts.map(function (_, i) { return i; });
    return q.opts.length < 3 || OPT_LET.test([q.q].concat(q.opts).join('\n')) || OPT_POS.test([q.q, q.explain, q.explainZh].concat(q.opts).join('\n')) || optText(q.explain, id) == null || optText(q.explainZh, id) == null;
  }
  function qord(q, o) { // o：錯題本記下的作答當時順序（sessions 的 it.o），題目選項數沒變就照它顯示
    if (o && o.length === q.opts.length && permOk(o)) return o;
    var m = ORD.get(Q.answered); if (!m) ORD.set(Q.answered, m = Object.create(null));
    var paper = T.mode === 'paper', k = (paper ? 'p ' : '') + q.id; // 考古卷照原卷順序，和刷題的洗牌分開記
    if (!m[k]) { var id = q.opts.map(function (_, i) { return i; }); m[k] = paper || optFixed(q) ? id : shuffle(id); }
    return m[k];
  }
  var HAS_PAST = QUIZ.some(function (q) { return (q.badges || []).indexOf('past_exam') >= 0; }); // 沒有考古題就不顯示這個篩選
  var HAS_EXT = QUIZ.some(function (q) { return q.ext; });
  // 加權洗牌（q.w：考古卷原題 3、考古重點 2）：權重越高越常排在前面，一輪內每題仍只出一次
  function wshuffle(a) { return a.map(function (q) { return [q, -Math.log(1 - Math.random()) / (q.w || 1)]; }).sort(function (x, y) { return x[1] - y[1]; }).map(function (x) { return x[0]; }); }
  function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function quizPool(f) { // f：篩選鍵（省略＝目前的 Q.filter；範圍選單用來算各選項題數）
    f = f || Q.filter;
    return QUIZ.filter(function (q) {
      if (PHONE.matches && (q.type === 'sa' || q.type === 'essay')) return false; // 手機刷題只出點選／短填空，長文作答留給平板與電腦
      if (f === 'ext') return !!q.ext;
      if (q.ext && f !== 'weak') return false; // 延伸題（對不到考古重點）預設不出（使用者 2026-12-02：九成題目要對應考古）
      if (f === 'sa') return q.type === 'sa' || q.type === 'essay'; // 問答題：先寫再逐點自評
      if (GROUPS.some(function (g) { return g[0] === f; })) return q.sex === f;
      if (f === 'past') return (q.badges || []).indexOf('past_exam') >= 0;
      if (f.indexOf('xs:') === 0) return (q.pts || []).indexOf(f.slice(3)) >= 0; // 只刷對到某一條考古重點的題目
      if (f === 'weak') return (q.units || []).some(function (k) { return Store.mem.units[k] && Store.mem.units[k].weak; }) || qwN(q.id) > 0;
      return true;
    });
  }
  function renderQuiz() {
    $('#main').className = 'page'; $('#rail').hidden = true; $('#stage').hidden = true; $('#ins').hidden = true; $('#work').hidden = false;
    if (T.mode === 'drill' && (!Q.list.length || Q.stale)) { Q.list = wshuffle(quizPool()); Q.i = Math.min(Q.i, Math.max(0, Q.list.length - 1)); Q.stale = false; }
    var w = $('#work'); w.className = 'panel work';
    var q = Q.list[Q.i], tp = testPanel('quiz'); QQ = null;
    var scopes = [['all', '全部']].concat(META.quizGroups === false ? [] : GROUPS, HAS_PAST ? [['past', '考古題']] : [], !PHONE.matches && quizPool('sa').length ? [['sa', '問答題']] : [], [['weak', '只考弱點']], HAS_EXT ? [['ext', '延伸題']] : [], Q.filter.indexOf('xs:') === 0 ? [[Q.filter, '考古重點 ' + xsLabel(XS[Q.filter.slice(3)])]] : []);
    var head = '<div class="work-head wh-quiz">' + drillSeg() + '<h1>刷題</h1>' + modeBar('quiz') + '<div class="wh-opts">' + (T.mode === 'paper' || testRunning() ? '' : optSel('qScope', '範圍', (Q.only ? [['__only', Q.only + '（' + Q.list.length + '）']] : []).concat(scopes.map(function (x) { return [x[0], x[1] + '（' + quizPool(x[0]).length + '）']; })), Q.only ? '__only' : Q.filter)) + '</div>' + (tp == null ? '<div class="wh-count"><span class="mono muted">' + (q ? (Q.i + 1) + ' / ' + Q.list.length : '0') + '</span>' + testClock() + '<div class="progress"><i style="width:' + (Q.list.length ? (Q.list.filter(function (x) { return Q.answered[x.id]; }).length / Q.list.length * 100) : 0) + '%"></i></div></div>' : '') + '</div>';
    if (tp != null) { w.innerHTML = head + '<div class="work-body">' + tp + '</div><div class="work-foot"></div>'; testDraw(); notifyQ(); return; }
    if (!q) { w.innerHTML = head + '<div class="work-body"><div class="empty"><div><strong>這個範圍沒有題目</strong>換一個範圍試試。</div></div></div><div class="work-foot"></div>'; notifyQ(); return; }
    var a = Q.answered[q.id]; QQ = q;
    var img = q.fig && q.view && VIEW[q.fig + '|' + q.view] && q.showImage !== false;
    var meta = '<div class="qmeta">' + (q.examRef ? '<span class="tag past">' + esc(q.examRef) + '</span>' : '') + ((q.pts || []).length ? '<span class="tag past">考古重點</span>' : '') + '<span>' + { mc: '選擇題', cloze: '填空題', sa: '問答題', matching: '配合題', essay: '申論題' }[q.type] + '</span>' + ((q.accept || []).length > 1 ? '<span class="tag mix">不只一個正解</span>' : '') + '</div>';
    var body = '<div class="qgrid' + (img ? '' : ' noimg') + '"><div style="display:grid;gap:14px">' + meta + '<p class="qstem" lang="en">' + esc(q.q) + '</p>' + quizInput(q, a) + (a ? quizFeedback(q, a) : '') + '</div>' +
      (img ? qimgHtml(VIEW[q.fig + '|' + q.view], q.target && VIEW[q.fig + '|' + q.view].marks.filter(function (m) { return m.u === q.target; })[0], 'qov', '題目圖片') : '') + '</div>';
    w.innerHTML = head + '<div class="work-body">' + body + '</div><div class="work-foot"><button class="btn ghost" data-qnav="-1">上一題 <kbd>K</kbd></button><button class="btn" data-qnav="1">' + (a ? '下一題' : '跳過') + ' <kbd>Enter</kbd></button></div>';
    if (img) {
      var v = VIEW[q.fig + '|' + q.view];
      drawMarks($('#qov'), v, q.target || null, { coverAll: true, blind: true, noQ: true, noSpot: true, id: 'q' }); // 看圖指認題標出被問的標籤
      if (a) { $('#qov').textContent = ''; if (q.target) drawMarks($('#qov'), v, q.target, { noQ: true, noSpot: true, id: 'q' }); }
    }
    notifyQ();
  }
  function quizInput(q, a, o) {
    if (q.type === 'mc') {
      var acc = (q.accept && q.accept.length ? q.accept : [q.ans]);
      return '<div class="opts">' + qord(q, o).map(function (i, pos) { // i＝題庫原本的序號（紀錄用），pos＝顯示位置（代號用）
        var o = q.opts[i], cls = a ? (acc.indexOf(i) >= 0 ? ' right' : (a.pick === i ? ' wrong' : '')) : '';
        return '<button class="opt' + cls + '" data-opt="' + i + '"' + (a ? ' disabled' : '') + '><span class="k">' + LETTERS[pos] + '</span><span lang="en">' + esc(o) + '</span>' + (a && acc.indexOf(i) >= 0 ? '<span style="margin-left:auto">✓</span>' : (a && a.pick === i ? '<span style="margin-left:auto">✗</span>' : '')) + '</button>';
      }).join('') + '</div>';
    }
    if (q.type === 'cloze') return '<div style="display:flex;gap:8px"><input class="field" id="clozeIn" autocomplete="off" aria-label="填空答案（英文）" placeholder="輸入答案（英文）" ' + (a ? 'readonly value="' + esc(a.text) + '"' : '') + '><button class="btn" data-cloze="1"' + (a ? ' disabled' : '') + '>送出</button></div>';
    if (q.type === 'matching') {
      return '<div class="match">' + q.pairs.map(function (p, i) {
        var pick = a ? a.picks[i] : '';
        return '<label><span>' + esc(p.label) + '</span><select data-pair="' + i + '"' + (a ? ' disabled' : '') + '><option value="">選擇</option>' + q.options.map(function (o) { return '<option' + (pick === o ? ' selected' : '') + '>' + esc(o) + '</option>'; }).join('') + '</select>' + (a ? '<span class="' + (pick === p.ans ? 'verdict ok">✓' : 'verdict no">✗ ' + esc(p.ans)) + '</span>' : '<span></span>') + '</label>';
      }).join('') + '</div>' + (a ? '' : '<div><button class="btn" data-match="1">送出</button></div>');
    }
    // sa / essay: self-graded against key concepts
    return '<textarea class="field" id="saIn" aria-label="你的答案" placeholder="先寫下你的答案，再對照得分要點"' + (a ? ' readonly' : '') + '>' + (a ? esc(a.text) : '') + '</textarea>' + (a ? '' : '<div><button class="btn" data-sa="1">對照要點</button></div>');
  }
  function quizFeedback(q, a, noNote, o) {
    var ok = a.ok;
    var out = '';
    if (q.type === 'mc') { var ord = qord(q, o); out += '<div class="verdict ' + (ok ? 'ok">答對' : 'no">答錯') + '　正解：' + (q.accept && q.accept.length > 1 ? q.accept : [q.ans]).map(function (i) { return LETTERS[ord.indexOf(i)]; }).sort().join(', ') + '</div>'; }
    if (q.type === 'cloze') out += '<div class="verdict ' + (ok ? 'ok">答對' : 'no">答錯') + '　正解：' + esc(q.clozeAns) + '</div>';
    if (q.type === 'matching') out += '<div class="verdict ' + (ok ? 'ok">全部答對' : 'no">有答錯') + '</div>';
    if (q.type === 'sa' || q.type === 'essay') {
      var kcs = q.keyConcepts || [];
      if (kcs.length) { // 逐點自評：自動比對到的先勾，自己對照答案增減，達七成算答對
        if (!a.marks) a.marks = kcs.map(function (k, i) { return !!(a.hits && a.hits[i]); });
        var got = a.marks.filter(Boolean).length, done = a.ok != null;
        out += '<div class="kp-wrap"><p class="kp-head"><b>得分要點</b>　<span class="muted">' + (done ? '你的自評' : '勾選你的答案有寫到的要點（自動比對到的已先勾）') + '</span></p><ol class="kp-list">' + kcs.map(function (k, i) {
          return '<li><button type="button" class="kp' + (a.marks[i] ? ' on' : '') + '" data-kp="' + i + '" aria-pressed="' + a.marks[i] + '"' + (done ? ' disabled' : '') + '><span class="kp-box" aria-hidden="true">' + (a.marks[i] ? '✓' : '') + '</span><span>' + esc(k) + '</span>' + (done ? '' : '<kbd class="kbd-only">' + (i < 9 ? i + 1 : '') + '</kbd>') + '</button></li>';
        }).join('') + '</ol>' + (done ? '<div class="verdict ' + (ok ? 'ok' : 'no') + '">自評：' + got + ' / ' + kcs.length + ' 個要點' + (ok ? '' : '（未達七成）') + '</div>'
          : '<div class="kp-foot"><span class="mono">' + got + ' / ' + kcs.length + '</span><button class="btn" data-self-done="1">確認分數 <kbd class="kbd-only">Enter</kbd></button></div>') + '</div>';
      } else if (a.ok == null) out += '<div style="display:flex;gap:8px;flex-wrap:wrap"><span class="muted" style="align-self:center">自評：</span><button class="btn ghost" data-self="1">有寫到要點 <kbd class="kbd-only">1</kbd></button><button class="btn ghost" data-self="0">沒寫到要點 <kbd class="kbd-only">2</kbd></button></div>';
      else out += '<div class="verdict ' + (ok ? 'ok">自評：有寫到要點' : 'no">自評：沒寫到要點') + '</div>';
      if (q.rubric) out += '<div class="explain"><p><b>評分標準</b></p><ul class="pts">' + q.rubric.map(function (r) { return '<li>' + esc(r) + '</li>'; }).join('') + '</ul></div>';
    }
    var ex = function (t) { return q.type === 'mc' ? optText(t, qord(q, o)) || t || '' : t || ''; }; // 選擇題：詳解裡的選項代號跟著顯示順序改寫
    out += '<div class="explain"><p>' + (q.explainZh ? enZh(ex(q.explain), ex(q.explainZh)) : '<span lang="en">' + esc(ex(q.explain)) + '</span>') + '</p>' + ((q.units || []).concat(q.rel || []).length ? '<div class="chiprow">' + (q.units || []).filter(function (k) { return U[k]; }).map(function (k) { return '<a class="rel" href="#unit/' + k + '"><em>構造</em><span lang="en">' + esc(enName(U[k])) + '</span>' + zhv(k) + '</a>'; }).concat((q.rel || []).filter(function (k) { return U[k]; }).map(function (k) { return '<a class="rel opt" href="#unit/' + k + '" title="其他選項的構造"><em>選項</em><span lang="en">' + esc(enName(U[k])) + '</span>' + zhv(k) + '</a>'; })).join('') + '</div>' : '') + '</div>';
    return out + xsBox(q) + (!noNote && window.HubNotes && META.module ? '<div class="qnote-row"><button type="button" class="btn ghost" data-qnote="1" title="寫下這題的筆記，選要加到哪些構造的筆記卡">這題寫筆記・加到構造</button></div>' : '');
  }
  // ---------- 考古重點整理（使用者 2026-12-02：每一題都要能指向考古重點整理；資料由 scripts/exam_style.py 寫入 META.examSummary 與 q.pts） ----------
  var XS = {}; ((META.examSummary || {}).items || []).forEach(function (it) { XS[it.id] = it; });
  function xsLabel(it) { return it ? it.sec + (it.sec === '補充投影片' ? '' : ' ' + it.n) : ''; }
  function xsBox(q) {
    if (!META.examSummary) return '';
    var pts = (q.pts || []).filter(function (id) { return XS[id]; });
    return '<div class="xsum"><div class="xsum-h"><b>考古重點整理</b><button class="btn ghost" data-xsum="">看整份整理</button></div>' +
      (pts.length ? pts.map(function (id) { var it = XS[id]; return '<button class="xs-item" data-xsum="' + id + '"><span class="tag past">' + esc(xsLabel(it)) + '</span>' + esc(it.t) + '</button>'; }).join('')
        : '<p class="muted" style="margin:0">' + (q.ext ? '延伸題：考古整理沒有直接對應，優先度較低。' : '考古卷原題，整理沒有另外列出。') + '</p>') + '</div>';
  }
  function openXsum(id) {
    var d = $('#xsumDlg');
    if (!d) { d = document.createElement('dialog'); d.id = 'xsumDlg'; d.className = 'xsum-dlg'; document.body.appendChild(d); }
    var cnt = {}; QUIZ.forEach(function (q) { (q.pts || []).forEach(function (p) { cnt[p] = (cnt[p] || 0) + 1; }); });
    var mods = { repro: '生殖', avian: '禽類', muscle: '肌肉', neuro: '神經' }, own = META.module, groups = [];
    (META.examSummary.items || []).slice().sort(function (x, y) { return (x.mod !== own) - (y.mod !== own); }).forEach(function (it) { var g = (it.sec === '補充投影片' ? '補充投影片（不在整理內）' : (mods[it.mod] || it.mod) + '・' + it.sec); if (!groups.length || groups[groups.length - 1][0] !== g) groups.push([g, []]); groups[groups.length - 1][1].push(it); });
    d.innerHTML = '<form method="dialog"><button class="icon-btn dlg-close" aria-label="關閉">✕</button></form><div class="xsum-doc"><h2>' + esc(META.examSummary.title) + '</h2><p class="muted" style="margin:0 0 8px">點「刷這條」只出對到這一條的題目；數字是這個單元對到的題數。</p>' +
      groups.map(function (g) { return '<h3>' + esc(g[0]) + '</h3><ol>' + g[1].map(function (it) { return '<li id="xs-' + it.id + '" class="' + (it.id === id ? 'on' : '') + (it.mod !== own && !cnt[it.id] ? ' other' : '') + '"><span class="tag past">' + esc(xsLabel(it)) + '</span>' + esc(it.t) + (cnt[it.id] ? ' <button class="chip" data-xsdrill="' + it.id + '">刷這條（' + cnt[it.id] + ' 題）</button>' : '') + '</li>'; }).join('') + '</ol>'; }).join('') + '</div>';
    if (d.showModal && !d.open) d.showModal();
    var on = id && d.querySelector('#xs-' + id); if (on) on.scrollIntoView({ block: 'center' });
  }
  // ---------- 考古整理頁 #exam（使用者 2026-12-17：考古重點整理要有地方直接點進去看，不必等刷題作答）----------
  // 內容就是 META.examSummary 原文，不改寫；有講義大段（META.groups）的單元依大段分組、組內照資料順序，沒有的照 openXsum 的分法（自己單元在前、「單元・sec」小標）
  var XS_ON = !!(META.examSummary && (META.examSummary.items || []).length);
  var XS_MODS = { repro: '生殖', avian: '禽類', muscle: '肌肉', neuro: '神經' };
  var XS_PEER = { neuro: ['../muscle/#exam', '肌肉的考古整理 →'], muscle: ['../neuro/#exam', '神經的考古整理 →'] }[META.module];
  function xpSecs() { // [{id, name, subs:[{name, items}]}]：有講義大段時每段一個 sub（不另加小標）
    var items = META.examSummary.items, gs = META.groups, out = [];
    var mixed = items.some(function (it) { return it.mod && it.mod !== META.module; }); // 生殖與禽類共用一份整理（禽類雖有系統分組，生殖的條目分不進去）：照 openXsum 的分法
    if (gs && gs.length && !mixed) {
      var ids = gs.map(function (g) { return g[0]; }), by = {}, prev = ids[0];
      items.forEach(function (it) {
        var k = (it.units || []).filter(function (x) { return has(U, x); })[0], g = k && U[k].sex;
        if (ids.indexOf(g) < 0) g = String(it.id || '').charAt(0).toUpperCase();
        if (ids.indexOf(g) < 0) g = prev; // 都對不到：跟前一條同組
        prev = g; (by[g] = by[g] || []).push(it);
      });
      gs.forEach(function (g) { if (by[g[0]]) out.push({ id: g[0], name: g[1], subs: [{ name: '', items: by[g[0]] }] }); });
      return out;
    }
    var own = META.module;
    items.slice().sort(function (x, y) { return (x.mod !== own) - (y.mod !== own); }).forEach(function (it) {
      var s = out[out.length - 1], sub = it.sec === '補充投影片' ? '補充投影片（不在整理內）' : (XS_MODS[it.mod] || it.mod) + '・' + it.sec;
      if (!s || s.id !== it.mod) out.push(s = { id: it.mod, name: (XS_MODS[it.mod] || it.mod) + (it.mod === own ? '' : '（別的單元）'), subs: [] });
      var b = s.subs[s.subs.length - 1];
      if (!b || b.name !== sub) s.subs.push(b = { name: sub, items: [] });
      b.items.push(it);
    });
    return out;
  }
  function xpItem(it) {
    var n = quizPool('xs:' + it.id).length, ks = (it.units || []).filter(function (k) { return has(U, k); });
    var other = it.mod && it.mod !== META.module && !n;
    return '<li class="xp-it' + (it.id === R.xs ? ' on' : '') + (other ? ' other' : '') + '" id="xp-' + esc(it.id) + '">' +
      '<p class="xp-t"><span class="tag past">' + esc(xsLabel(it)) + '</span>' + esc(it.t) + '</p>' +
      (ks.length || n ? '<div class="xp-acts">' + ks.map(function (k) { return '<a class="rel" href="#unit/' + k + '">' + relNm(k) + '</a>'; }).join('') +
        (n ? '<button type="button" class="chip xp-drill" data-xsdrill="' + esc(it.id) + '">刷這條（' + n + ' 題）</button>' : '') + '</div>' : '') + '</li>';
  }
  function renderExam() {
    $('#main').className = 'page page-exam'; $('#rail').hidden = true; $('#stage').hidden = true; $('#ins').hidden = true; $('#work').hidden = false;
    var w = $('#work'); w.className = 'panel work';
    var xs = META.examSummary, secs = xpSecs();
    w.innerHTML = '<div class="work-head xp-head"><h1>' + esc(xs.title) + '</h1><span class="muted xp-n">共 ' + xs.items.length + ' 條</span>' +
      (XS_PEER ? '<a class="xp-peer" href="' + XS_PEER[0] + '">' + XS_PEER[1] + '</a>' : '') +
      (secs.length > 1 ? '<nav class="xp-toc" aria-label="跳到段落">' + secs.map(function (s) { return '<button type="button" data-xpgo="' + esc(s.id) + '">' + esc(s.name) + '<span class="mono">' + s.subs.reduce(function (a, b) { return a + b.items.length; }, 0) + '</span></button>'; }).join('') + '</nav>' : '') + '</div>' +
      '<div class="work-body xp-body"><div class="xp-doc"><p class="muted xp-hint">和刷題後看到的考古重點整理是同一份。點構造名稱看那個構造；「刷這條」只出對到這一條的題目。</p>' +
      secs.map(function (s) {
        return '<section class="xp-sec" id="xpg-' + esc(s.id) + '"><h2 tabindex="-1">' + esc(s.name) + '</h2>' + s.subs.map(function (b) {
          return (b.name ? '<h3>' + esc(b.name) + '</h3>' : '') + '<ol class="xp-list">' + b.items.map(xpItem).join('') + '</ol>';
        }).join('') + '</section>';
      }).join('') + '</div></div>';
  }
  // ---------- 每次測驗的紀錄（錯題本「依測驗」：使用者 2026-12-03 要能分開看每一次測驗錯了哪些） ----------
  // 一筆＝{id, k:'quiz'|'spot', m:'drill'|'t10'|'t30'|'paper', sc:範圍文字, t0, t1, n:作答數, ok:答對數, tot?:測驗題數, done?, quit?,
  //        it:[錯題 {q:題號, a?:你的答案, o?:選擇題當時的選項顯示順序} 或 {s:'圖|視角|單元', p?|a?}；交卷時沒作答的加 sk:1]}，跟著學習紀錄同步（shared/cloud.js slim、shared/merge.js）
  // 刷單題：同一範圍連續作答算一次，停超過 30 分鐘、換範圍或換模式就開新的一次；計時測驗與考古卷：按開始到交卷算一次
  var SESS_ITEMS = 100, SESS_GAP = 30 * 60000, SS = { drill: null };
  var QBY = Object.create(null); QUIZ.forEach(function (q) { QBY[q.id] = q; });
  function sessFind(id) { var ss = Store.mem.sessions || []; for (var i = 0; i < ss.length; i++) if (ss[i].id === id) return ss[i]; return null; }
  function sessNew(o) {
    var now = Date.now(); if (!Store.mem.sessSince) Store.mem.sessSince = now;
    o.id = (META.module || 'u') + '-' + now.toString(36) + '-' + Math.random().toString(36).slice(2, 6);
    o.t0 = o.t1 = now; o.n = 0; o.ok = 0; o.it = [];
    var ss = Store.mem.sessions = Store.mem.sessions || []; ss.push(o);
    if (ss.length > SESS_MAX) ss.splice(0, ss.length - SESS_MAX);
    return o;
  }
  function scopeName(list, v) { var x = list.filter(function (g) { return g[0] === v; })[0]; return x ? x[1] : v; }
  function quizScopeLabel() {
    if (Q.only) return Q.only;
    if (Q.filter.indexOf('xs:') === 0) return '考古重點 ' + xsLabel(XS[Q.filter.slice(3)]);
    return scopeName([['all', '全部'], ['past', '考古題'], ['sa', '問答題'], ['weak', '只考弱點'], ['ext', '延伸題']].concat(GROUPS), Q.filter);
  }
  function spotScopeLabel() {
    if (SP.only) return SP.only;
    if (SP.scope === 'paper') { var pv0 = VIEW[SP.view], pf = SP.view && FIGS[SP.view.split('|')[0]]; return '填圖卷' + (pv0 && pf ? '：' + figEn(pf) + '｜' + vEn(pv0) : ''); }
    if (SP.scope === 'sheet') { var v = VIEW[SP.view], f = SP.view && FIGS[SP.view.split('|')[0]]; return '整張圖' + (v && f ? '：' + figEn(f) + '｜' + vEn(v) : ''); }
    return scopeName([['all', '全部'], ['weak', '只考弱點']].concat(GROUPS), SP.grp);
  }
  // 錯題本要顯示「你的答案」：選擇題存選項序號、配對存陣列、文字只留前 60 字
  function ansBrief(a) { if (!a) return undefined; if (typeof a.pick === 'number' && a.pick >= 0) return a.pick; if (a.picks) return a.picks; if (a.text != null) return String(a.text).slice(0, 60); return undefined; }
  function sessLog(kind, item, ok) {
    var c, now = Date.now();
    if (testRunning()) { if ((T.page === 'spot') !== (kind === 'spot')) return; c = sessFind(T.sid); }
    else {
      var sc = kind === 'spot' ? spotScopeLabel() : quizScopeLabel();
      c = sessFind(SS.drill);
      if (!c || c.k !== kind || c.m !== 'drill' || c.sc !== sc || now - c.t1 > SESS_GAP) { c = sessNew({ k: kind, m: 'drill', sc: sc }); SS.drill = c.id; }
    }
    if (!c) return;
    c.t1 = now; c.n++;
    if (ok) c.ok++;
    else if (item && c.it.length < SESS_ITEMS && !c.it.some(function (x) { return item.q ? x.q === item.q : x.s === item.s; })) c.it.push(item);
  }
  // 測驗結束（交卷＝done，中途離開＝quit）：交卷時把沒作答的題目也列進這次的錯題；一題都沒答的不留紀錄
  function sessClose(done) {
    var c = sessFind(T.sid); T.sid = null; if (!c) return;
    var push = function (x) { if (c.it.length < SESS_ITEMS) c.it.push(x); };
    if (done) {
      c.done = 1;
      if (T.page === 'spot') SP.list.slice(0, SP.i).forEach(function (it) { if (!T.log.some(function (x) { return x.it === it; })) push({ s: it.fig + '|' + it.view + '|' + it.u, sk: 1 }); });
      else Q.list.forEach(function (q) { if (!graded(q)) push(qItem(q, { q: q.id, sk: 1 })); });
    } else c.quit = 1;
    if (!c.n) Store.mem.sessions = Store.mem.sessions.filter(function (x) { return x !== c; });
    else c.t1 = Date.now();
    Store.save();
  }
  function qItem(q, x) { if (q.type === 'mc') x.o = qord(q).slice(); return x; } // 選擇題記下當時的選項顯示順序：錯題本與重做照這個順序和代號顯示（使用者 12-10 決定）
  function graded(q) { var a = Q.answered[q.id]; return !!a && a.ok != null; } // 問答題按了 Check 還沒自評的不算作答（沒記分、沒進錯題）
  function norm(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9一-鿿]+/g, ' ').trim(); }
  function recordQuiz(q, ok, a) {
    sessLog('quiz', ok ? null : qItem(q, { q: q.id, a: ansBrief(a) }), ok);
    if (ok) { if (Store.mem.qwrong[q.id]) Store.mem.qwrong[q.id] = { n: 0, ts: Date.now() }; (q.units || []).forEach(markRight); } // n:0 當作「已改正」的墓碑，跨裝置合併時才不會讓舊錯題復活
    else { Store.mem.qwrong[q.id] = { n: ((Store.mem.qwrong[q.id] || {}).n || 0) + 1, ts: Date.now() }; (q.units || []).forEach(function (k) { markWrong(k, '測驗：' + (q.examRef || String(q.q).replace(/^\[[^\]]*\]\s*/, '').slice(0, 18) + '…')); }); }
    (q.units || []).forEach(function (k) { fsrsQuiz(k, ok); });
    Store.save(); navBadges();
  }
  // 問答題自評的預勾：只是幫忙，不是送分。一個重點要預勾，答案得寫到它多數的關鍵字（4 個字母以上、整字比對），題幹本來就有的字不算
  function saHits(q, text) {
    var words = function (t) { var o = {}; norm(t).split(' ').forEach(function (w) { o[' ' + w] = 1; }); return o; }, ans = words(text), stem = words(q.q);
    return (q.keyConcepts || []).map(function (k) {
      var ws = norm(k).split(' ').filter(function (w) { return w.length > 3 && !stem[' ' + w]; });
      return ws.length > 0 && ws.filter(function (w) { return ans[' ' + w]; }).length * 2 > ws.length;
    });
  }
  function answerQuiz(kind, val) {
    var q = Q.list[Q.i]; if (!q || Q.answered[q.id] || T.done) return;
    var a;
    if (kind === 'mc') { if (q.type !== 'mc' || !(val >= 0 && val < q.opts.length && val % 1 === 0)) return; var acc = q.accept && q.accept.length ? q.accept : [q.ans]; a = { pick: val, ok: acc.indexOf(val) >= 0 }; }
    else if (kind === 'cloze') { var t = $('#clozeIn').value; if (!t.trim()) return; a = { text: t, ok: (q.clozeAccept || [q.clozeAns]).some(function (x) { return norm(x) === norm(t); }) }; }
    else if (kind === 'match') { var picks = $$('[data-pair]').map(function (s) { return s.value; }); a = { picks: picks, ok: q.pairs.every(function (p, i) { return picks[i] === p.ans; }) }; }
    else if (kind === 'sa') {
      var tx = $('#saIn').value, hits = saHits(q, tx);
      a = { text: tx, hits: hits, ok: null };
    }
    Q.answered[q.id] = a;
    if (a.ok != null) recordQuiz(q, a.ok, a);
    if (timed()) { T.lock = tnow(); qStep(1); return; } // 計時測驗：作答後直接下一題，交卷才看對錯
    renderQuiz();
  }
  function kpToggle(i) { var q = Q.list[Q.i], a = q && Q.answered[q.id]; if (!a || a.ok != null || !a.marks || a.marks[i] == null) return; a.marks[i] = !a.marks[i]; renderQuiz(); var b = $('[data-kp="' + i + '"]'); if (b) b.focus(); }
  function selfConfirm() { var q = Q.list[Q.i], a = q && Q.answered[q.id]; if (!a || a.ok != null || !a.marks) return; selfGrade(a.marks.filter(Boolean).length / a.marks.length >= 0.7); }
  function selfGrade(ok) { var q = Q.list[Q.i], a = q && Q.answered[q.id]; if (!a || a.ok != null) return; a.ok = ok; recordQuiz(q, ok, a); renderQuiz(); }
  function qStep(d) {
    var n = Q.list.length;
    if (timed()) { // 只在還沒作答的題目間移動；全部答完就交卷
      for (var s = 1; s <= n; s++) { var j = ((Q.i + d * s) % n + n) % n; if (!Q.answered[Q.list[j].id]) { Q.i = j; renderQuiz(); return; } }
      finishTest(); return;
    }
    if (d > 0 && Q.i >= n - 1 && n) {
      if (testRunning()) { finishTest(); return; } // 考古卷最後一題再按下一題＝看成績
      if (T.mode === 'drill') { if (Q.only) { Q.only = null; toast('這次的錯題做完了，接著照範圍隨機刷題'); } Q.list = wshuffle(quizPool()); Q.answered = {}; Q.i = 0; renderQuiz(); return; } // 刷單題：刷完一輪自動洗牌接著刷
    }
    Q.i = Math.max(0, Math.min(n - 1, Q.i + d)); renderQuiz();
  }

  // ---------- 測驗模式：刷單題（無限）／10、30 分鐘計時（交卷後成績與錯題回顧）／整份考古題（原卷順序、即時詳解、最後出成績） ----------
  var T = { mode: 'drill', on: false, done: false, start: 0, end: 0, used: 0, tick: 0, page: '', log: [], draw: [], paper: '' };
  var TMIN = { t10: 10, t30: 30 };
  var PAPERS = {}; // examRef 開頭的年份＝一份考古卷
  QUIZ.forEach(function (q) { var y = (/^(\d{4})\b/.exec(q.examRef || '') || [])[1]; if (y) (PAPERS[y] = PAPERS[y] || []).push(q); });
  var PAPER_IDS = Object.keys(PAPERS).sort(); T.paper = PAPER_IDS[PAPER_IDS.length - 1] || '';
  // 考古卷依題號分三段、段內照號碼：選擇（Q／MC／Quiz）→ 填充、配對（Fill、Matching）→ 簡答申論（SA／Essay）
  function paperKey(q) { var r = q.examRef.replace(/^\d{4}\s*/, ''); return (/^(Q|MC)/i.test(r) ? 0 : /^(SA|Essay)/i.test(r) ? 2 : 1) * 1000 + +((r.match(/\d+/) || [0])[0]); }
  function isLong(q) { return q.type === 'sa' || q.type === 'essay'; }
  function paperQs(y) { return (PAPERS[y] || []).filter(function (q) { return !(PHONE.matches && isLong(q)); }).sort(function (a, b) { return paperKey(a) - paperKey(b); }); } // 手機不出長文作答（和刷題同一個規則）
  function testRunning() { return T.on && !T.done; }
  // 計時測驗作答後馬上換下一題，選項鈕、圖片出現在同一個位置：0.4 秒內手指／滑鼠的下一下（手抖、雙擊）是上一題的殘留，不算作答、也不開放大圖
  // shortcut: 固定 0.4 秒（一般雙擊間隔），0.4 秒內真的連答兩題會被吞掉第二下, 有人反映作答被吞時改成可調或改看 pointerdown 的間隔
  function tapGuard(e) { return e.isTrusted && timed() && tnow() - (T.lock || 0) < 400; }
  document.addEventListener('click', function (e) { if (tapGuard(e)) { e.preventDefault(); e.stopImmediatePropagation(); } }, true); // 最先攔：選項、圖片放大、中文遮罩都不處理這一下（N-04）
  // 鍵盤作答走同一道保護（b14 F3）：按住不放的自動重複（e.repeat）一律不算——按住 Enter 會一路跳題到交卷、按住數字鍵會連答；計時作答後 0.4 秒內的下一鍵也不算
  function keyGuard(e) { return e.repeat || tapGuard(e); }
  // 計時用的時鐘：以 performance.now()（單調、不受改系統時間影響）為主；牆上時鐘比它多走的部分（裝置睡著時 performance.now 可能停住）
  // 只在超過之前看過的最大差距時才補上。系統時間往回調不會倒退，之後再撥回原來的時間也不會被當成一下過了很久（N-02、N-03）
  // 設計取捨（b14 F2，不改行為）：
  //   (1) 測驗中系統時間往前跳（手動改、對時）和「裝置睡著、牆上時鐘照走」從頁面裡看是同一件事（差距變大），分不出來 → 一律算時間過了；
  //       往前改 1 小時會立刻時間到交卷。寧可這樣，也不讓「睡一覺回來繼續考」變成可行。
  //   (2) 系統時間往回調之後，在追回原本的差距之前又睡著：只看差距的最大值時睡掉的那段不計。若改成「差距每次變大都累加」，
  //       往回調再撥回原時間就會被當成過了很久而自動交卷（N-02 擋下的舊行為）。
  //       補（b18 F2）：睡眠通常伴隨分頁隱藏（iPad 鎖屏、闔上筆電）。隱藏到再顯示之間牆上時鐘比 performance.now 多走的部分＝睡掉的時間，
  //       接在隱藏那一刻的差距上補進去（TN 至少是「隱藏時的 TN＋睡掉的」），往回調過也照算。這段期間往前改時間一樣分不出來，同 (1)。
  //       沒有隱藏就睡著（少見）維持原狀；撥回原時間沒有隱藏、顯示，不會走到這裡（N-02 照舊）
  var TN = -Infinity, TH = null; // TN＝看過的最大「牆上時鐘 − performance.now()」；TH＝分頁隱藏那一刻
  function tnow() { var p = performance.now(); TN = Math.max(TN, Date.now() - p); return p + TN; }
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') { tnow(); TH = { w: Date.now(), p: performance.now(), tn: TN }; return; }
    if (!TH) return;
    var slept = (Date.now() - TH.w) - (performance.now() - TH.p); // 1 秒以內當成誤差
    if (slept > 1000) TN = Math.max(TN, TH.tn + slept);
    TH = null;
  });
  function timed() { return testRunning() && !!TMIN[T.mode]; }
  function fmtLeft(ms) { var s = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2); }
  // 測驗結果寫回單元 FSRS：答錯＝重來；答對只在到期或還沒學過時記「良好」（未到期答對不動排程）；同樣結果 10 分鐘內不重複記
  function fsrsQuiz(k, ok) {
    if (STUDY_UNITS.indexOf(k) < 0) return;
    var s = Store.u(k), f = s.fsrs, now = Date.now(), r = ok ? 3 : 1;
    if ((ok && f && f.due > now) || (f && f.lastRating === r && now - f.lastReview < 600000)) return;
    s.fsrs = fsrs(f, r, now);
  }
  function setMode(m) { if (testRunning()) sessClose(false); SS.drill = null; Q.only = SP.only = null; clearInterval(T.tick); T.mode = m; T.on = T.done = false; T.log = []; Q.answered = {}; Q.i = 0; Q.stale = true; SP.list = []; SP.built = false; }
  function startTest(page) {
    var n = TMIN[T.mode];
    if (page === 'spot') { SP.scope = 'rand'; spotBuild(); SP.built = true; SP.list = SP.list.slice(0, n * 2); } // 指認約 30 秒一題
    else Q.list = T.mode === 'paper' ? paperQs(T.paper)
      : wshuffle(quizPool().filter(function (q) { return !isLong(q); })).slice(0, n * 1.5); // 約 40 秒一題；簡答申論要自評，不放進計時測驗
    if (!(page === 'spot' ? SP.list : Q.list).length) return; // 這個範圍沒有題目：不開始（開始畫面也不給 Start）
    Q.i = 0; Q.answered = {}; T.log = []; T.on = true; T.done = false; T.page = page; T.start = tnow(); T.end = n ? T.start + n * 60000 : 0;
    T.sid = sessNew({ k: page === 'spot' ? 'spot' : 'quiz', m: T.mode, sc: T.mode === 'paper' ? T.paper : (page === 'spot' ? spotScopeLabel() : quizScopeLabel()), tot: page === 'spot' ? SP.list.length : Q.list.length }).id;
    clearInterval(T.tick); if (n) T.tick = setInterval(tickTest, 1000);
  }
  function tickTest() {
    if (!timed()) { clearInterval(T.tick); return; }
    var left = T.end - tnow(), el = $('#tleft');
    if (el) { el.textContent = fmtLeft(left); el.classList.toggle('low', left < 60000); }
    if (left <= 0) finishTest();
  }
  function finishTest() { clearInterval(T.tick); T.done = true; T.used = Math.min(tnow(), T.end || Infinity) - T.start; sessClose(true); if (R.page === T.page) render(); }
  function modeBar(page) {
    var ms = [['drill', '刷題'], ['t10', '10 分鐘測驗'], ['t30', '30 分鐘測驗']].concat(page === 'quiz' && PAPER_IDS.length ? [['paper', '整份考古題']] : []);
    var short = { drill: '刷題', t10: '10 分鐘', t30: '30 分鐘', paper: '考古卷' }; // 手機一排放四格，用短名
    return '<div class="tseg" role="group" aria-label="測驗模式">' + ms.map(function (x) { return '<button data-tmode="' + x[0] + '" aria-pressed="' + (T.mode === x[0]) + '"><span class="l">' + x[1] + '</span><span class="s" aria-hidden="true">' + short[x[0]] + '</span></button>'; }).join('') + '</div>';
  }
  // 次要選項（出題範圍、題型…）：原生下拉，安靜的樣式；opts＝[[值, 文字]]
  function optSel(id, label, opts, cur) {
    return '<label class="osel"><span>' + label + '</span><select id="' + id + '">' + opts.map(function (x) { return '<option value="' + esc(x[0]) + '"' + (x[0] === cur ? ' selected' : '') + '>' + esc(x[1]) + '</option>'; }).join('') + '</select></label>';
  }
  function testClock() {
    if (!testRunning()) return '';
    return (T.end ? '<span class="mono tclock" id="tleft" role="timer" aria-label="剩餘時間">' + fmtLeft(T.end - tnow()) + '</span>' : '') + '<button class="btn ghost" data-tfinish="1">' + (T.end ? '交卷' : '結束') + '</button>';
  }
  function testDraw() { T.draw.forEach(function (d) { var s = $('#' + d[0]); if (s) drawMarks(s, d[1], d[2], { noQ: true, noSpot: true, id: d[0] }); }); T.draw = []; }
  // 回傳測驗模式要畫的內容（開始畫面／成績）；null＝照一般作答畫面
  function testPanel(page) {
    if (T.mode === 'drill' || (testRunning() && T.page === page)) return null;
    if (testRunning()) return '<div class="empty"><div><strong>另一個測驗頁正在計時測驗</strong><p><a class="btn" href="#' + T.page + '">回到測驗</a> <button class="btn ghost" data-tquit="1">放棄這次測驗</button></p></div></div>';
    if (T.done && T.page === page) return testSummary(page);
    var n = TMIN[T.mode], intro, cnt;
    if (T.mode === 'paper') {
      cnt = paperQs(T.paper).length; var cut = (PAPERS[T.paper] || []).length - cnt;
      intro = '<div class="filter" style="padding:0;justify-content:center">' + PAPER_IDS.map(function (y) { return '<button class="chip" data-tpaper="' + y + '" aria-pressed="' + (T.paper === y) + '">' + y + ' · ' + paperQs(y).length + ' 題</button>'; }).join('') + '</div><p>這份考古卷的全部題目，依大題分組、照題號順序（選擇 → 填空與配合 → 簡答與申論）。每題作答後立刻批改，最後看總分。</p>' +
        (cut ? '<p class="muted">手機上略過 ' + cut + ' 題簡答／申論；要寫這些題請改用平板或電腦開這份考古卷。</p>' : '');
    } else if (page === 'spot') { cnt = Math.min(n * 2, spotGrp(spotAll()).length); intro = '<p>' + cnt + ' 個標籤 · ' + n + ' 分鐘。題型與範圍照上面的選單。交卷時才批改，之後看分數與每個答錯的標籤。</p>'; }
    else { cnt = Math.min(n * 1.5, quizPool().filter(function (q) { return !isLong(q); }).length); intro = '<p>' + cnt + ' 題 · ' + n + ' 分鐘（選擇與填空，範圍照上面的選單）。交卷時才批改，之後看分數與每一題答錯的題目。</p>'; }
    return '<div class="empty"><div class="tstart"><strong>' + (n ? n + ' 分鐘測驗' : '考古卷 ' + esc(T.paper)) + '</strong>' + intro + '<p>' + (cnt ? '<button class="btn" data-tstart="1">開始</button>' : '<span class="muted">' + (T.mode === 'paper' ? '這份考古卷沒有手機上能作答的題目。' : '這個範圍沒有可以測的題目，請在上面換一個範圍。') + '</span>') + '</p></div></div>';
  }
  function testSummary(page) {
    var ok = 0, n, rows = [], skipped = 0; T.draw = [];
    if (page === 'spot') {
      n = SP.list.length;
      SP.list.forEach(function (it, i) {
        var a = (T.log.filter(function (x) { return x.it === it; })[0] || {}).a;
        if (a && a.ok) { ok++; return; }
        if (!a) { skipped++; if (i >= SP.i) return; } // 時間到還沒輪到的只計數，不列出
        var v = VIEW[it.fig + '|' + it.view], id = 'ts' + i; T.draw.push([id, v, it.u]);
        rows.push('<details class="tmiss"><summary><span class="tag past">' + (a ? '答錯' : '未作答') + '</span><span lang="en">' + esc(spotName(it.u)) + '</span>' + zhv(it.u) + '</summary><div class="tmiss-b"><p class="muted">' + esc(figEn(FIGS[it.fig]) + '｜' + vEn(v)) + (a ? '　你的答案：' + esc(a.pick ? spotName(a.pick) : a.text) : '') + '</p>' + qimgHtml(v, v.marks.filter(function (m) { return m.u === it.u; })[0], id, '指認圖片') + '</div></details>');
      });
    } else {
      n = Q.list.length;
      Q.list.forEach(function (q, i) {
        var a = Q.answered[q.id], gr = graded(q); if (a && a.ok) { ok++; return; }
        if (!gr) skipped++;
        var b = a ? Object.assign({}, a, { ok: false }) : { ok: false, text: '', picks: [], pick: -1, hits: [] };
        var v = q.target && VIEW[q.fig + '|' + q.view], id = 'tq' + i; if (v) T.draw.push([id, v, q.target]);
        rows.push('<details class="tmiss"><summary><span class="tag past">' + (gr ? '答錯' : a ? '未自評' : '未作答') + '</span>' + (q.examRef ? esc(q.examRef) + '　' : '') + '<span lang="en">' + esc(q.q) + '</span></summary><div class="tmiss-b">' + quizInput(q, b) + quizFeedback(q, b) + (v ? qimgHtml(v, v.marks.filter(function (m) { return m.u === q.target; })[0], id, '題目圖片') : '') + '</div></details>');
      });
    }
    return '<div class="tsum"><div class="tscore"><b>' + ok + ' / ' + n + '</b><span>' + (n ? Math.round(ok / n * 100) : 0) + '% 答對 · 用時 ' + fmtLeft(T.used) + (skipped ? ' · ' + skipped + ' 題未作答' : '') + '</span></div>' +
      '<p><button class="btn" data-tstart="1">' + (T.mode === 'paper' ? '重做這份考古卷' : '再測一次') + '</button> <button class="btn ghost" data-tmode="drill">回到刷題</button></p>' +
      (rows.length ? '<h2>檢討（' + rows.length + '）</h2>' + rows.join('') : '<p>全部答對。</p>') + '</div>';
  }


  // ---------- 指認（META.spot）：模擬跑台考，圖上標出一處，寫出名稱；沿用舊版骨骼 App 的選擇／填空／整張圖巡覽 ----------
  var SP = { type: PHONE.matches ? 'mc' : 'fill', opt: 4, scope: 'rand', order: 'topdown', grp: 'all', view: null, list: [], i: 0, a: null, tries: 0, hint: false, ok: 0, n: 0 }; // 手機預設 4 選 1（用點的）
  function spotItems(v, fig) { var seen = {}, out = []; v.marks.forEach(function (m) { if (m.tx) return; /* 內文或標題裡的字（肌肉、神經的文字投影片）：不是指認圖上的構造，不出題 */ if (U[m.u] && U[m.u].content && U[m.u].tier !== 'ref' && !seen[m.u]) { seen[m.u] = 1; out.push({ fig: fig.id, view: v.id, u: m.u, box: m.box }); } }); return out; }
  function spotOrder(list, mode) {
    var c = function (it) { return [it.box[0] + it.box[2] / 2, it.box[1] + it.box[3] / 2]; };
    if (mode === 'random') return shuffle(list);
    if (mode === 'topdown') return list.slice().sort(function (a, b) { var pa = c(a), pb = c(b), ba = Math.floor(pa[1] / 5), bb = Math.floor(pb[1] / 5); return ba !== bb ? ba - bb : pa[0] - pb[0]; });
    var mx = 0, my = 0; list.forEach(function (it) { mx += c(it)[0] / list.length; my += c(it)[1] / list.length; });
    var ang = function (it) { var p = c(it), t = Math.atan2(p[1] - my, p[0] - mx) + Math.PI / 2; return t < 0 ? t + 2 * Math.PI : t; }; // 從 12 點鐘方向開始
    var out = list.slice().sort(function (a, b) { return ang(a) - ang(b); });
    return mode === 'ccw' ? [out[0]].concat(out.slice(1).reverse()) : out;
  }
  function spotAll() { var all = []; FIG_ORDER.forEach(function (fid) { FIGS[fid].views.forEach(function (v) { all = all.concat(spotItems(v, FIGS[fid])); }); }); return all; }
  function spotGrp(all) { // 隨機出題的範圍（全部／分組／只考弱點）
    var weak = {}; weakUnits().forEach(function (k) { weak[k] = 1; });
    return all.filter(function (it) { return SP.grp === 'all' || (SP.grp === 'weak' ? weak[it.u] : U[it.u].sex === SP.grp); });
  }
  function spotBuild() {
    var all = spotAll();
    if (SP.scope === 'paper') {
      var pv = paperViews(), pk = pv.some(function (x) { return x[0] === SP.view; }) ? SP.view : (pv[0] && pv[0][0]);
      SP.view = pk;
      SP.list = spotOrder(paperPick(all.filter(function (it) { return it.fig + '|' + it.view === pk; })), 'topdown');
      SP.paper = { ans: {}, done: false, peek: false, t0: Date.now() };
    } else if (SP.scope === 'sheet') {
      var key = SP.view || (all[0] && all[0].fig + '|' + all[0].view);
      SP.view = key;
      SP.list = spotOrder(all.filter(function (it) { return it.fig + '|' + it.view === key; }), SP.order);
    } else SP.list = shuffle(spotGrp(all));
    SP.i = 0; SP.a = null; SP.opts = null; SP.tries = 0; SP.hint = false; SP.ok = 0; SP.n = 0; // opts 一定要清：換了題目清單還留著上一題的選項，裡面不會有這題的正解
  }
  // 填圖卷：模擬肌肉段考的線稿填圖（一張圖標號 8–20 格，全部寫完再交卷），只出標籤夠多的圖
  var PAPER_MIN = 8, PAPER_MAX = 20;
  function paperViews() {
    var out = []; FIG_ORDER.forEach(function (fid) { FIGS[fid].views.forEach(function (v) { var n = spotItems(v, FIGS[fid]).length; if (n >= PAPER_MIN) out.push([fid + '|' + v.id, figEn(FIGS[fid]) + '｜' + vEn(v) + '（' + Math.min(n, PAPER_MAX) + ' 格）', n]); }); });
    return out.sort(function (a, b) { return b[2] - a[2]; });
  }
  function paperPick(list) { // 超過 20 格：考古構造、醒目、重要單字優先，固定挑法（再做一次是同一張卷）
    if (list.length <= PAPER_MAX) return list;
    var rank = function (it) { var u = U[it.u], t = { key: 0, note: 1 }[u.tier]; return (u.exam ? 0 : 3) + (t == null ? 2 : t); };
    return list.map(function (it, i) { return [rank(it), i]; }).sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; }).slice(0, PAPER_MAX).map(function (x) { return list[x[1]]; });
  }
  function paperFmt(sec) { return Math.floor(sec / 60) + ':' + ('0' + sec % 60).slice(-2); }
  function renderPaper(w, head) {
    var P = SP.paper, list = SP.list;
    if (!list.length) { w.innerHTML = head + '<div class="work-body"><div class="empty"><div><strong>沒有標籤夠多、能出填圖卷的圖</strong></div></div></div><div class="work-foot"></div>'; return; }
    var v = VIEW[list[0].fig + '|' + list[0].view], got = 0;
    var rows = list.map(function (it, i) {
      var n = i + 1, r = P.res && P.res[i], val = P.ans[n] || '';
      if (r && r.ok) got++;
      return '<li class="pp-row' + (r ? (r.ok ? ' ok' : ' no') : '') + '"><span class="pp-n mono">' + n + '</span>' + (P.done
        ? '<span class="pp-a">' + (val ? '<span class="pp-you">' + esc(val) + '</span>' : '<span class="muted">（空白）</span>') + (r.ok ? '' : '<a class="pp-key" href="#unit/' + it.u + '">' + esc(spotName(it.u)) + '</a>') + '</span><span class="pp-mark" role="img" aria-label="' + (r.ok ? '答對' : '答錯') + '">' + (r.ok ? '✓' : '✗') + '</span>'
        : '<input class="field pp-in" data-pp="' + n + '" value="' + esc(val) + '" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="第 ' + n + ' 格">') + '</li>';
    }).join('');
    var filled = list.filter(function (it, i) { return String(P.ans[i + 1] || '').trim(); }).length;
    var score = P.done ? '<p class="pp-score"><b>' + got + ' / ' + list.length + '</b>　' + Math.round(got / list.length * 100) + ' 分　<span class="muted">用時 ' + paperFmt(P.sec) + '</span></p>' + (P.local ? '<p class="muted names-off" style="font-size:13px;margin:0">' + NAMES_OFF + '</p>' : '') : '<p class="qstem">Write the English name for each numbered label.</p>';
    w.innerHTML = head + '<div class="work-body"><div class="qgrid paper">' + qimgHtml(v, null, 'spov', '填圖卷圖片') + '<div class="pp-side">' + score + '<ol class="pp-list">' + rows + '</ol></div></div></div>' +
      '<div class="work-foot">' + (P.done
        ? '<button class="btn" data-pp-again="1">再做一次</button> <button class="btn ghost" data-pp-peek="1">' + (P.peek ? '顯示題號' : '顯示原圖標籤') + '</button> <button class="btn ghost" data-sp-next="1">下一張圖</button>'
        : '<span class="muted mono" id="ppFilled">' + filled + ' / ' + list.length + '</span> <button class="btn" data-pp-submit="1"' + (P.wait ? ' disabled>比對中…' : '>交卷') + '</button>') + '</div>';
    paperDraw(null);
  }
  function paperDraw(focusU) {
    var P = SP.paper, ov = $('#spov'); if (!ov || !SP.list.length) return;
    var v = VIEW[SP.list[0].fig + '|' + SP.list[0].view];
    if (P.done && P.peek) { drawMarks(ov, v, null, { coverAll: false, noSpot: true, id: 's' }); return; }
    var nums = {}, res = null; SP.list.forEach(function (it, i) { nums[it.u] = i + 1; });
    if (P.done) { res = {}; SP.list.forEach(function (it, i) { res[it.u] = P.res[i].ok; }); }
    drawMarks(ov, v, focusU, { coverAll: true, blind: true, noQ: true, noSpot: true, nums: nums, res: res, id: 's' }); // 沒出題的標籤只遮不印問號
  }
  // 填圖卷寫到一半要換模式、換圖、換出題方式（會重新出卷、清掉答案）：先問（N-06）。回傳可不可以換
  function paperDirty() { var P = SP.paper; return !!(R.page === 'spot' && T.mode === 'drill' && SP.scope === 'paper' && P && !P.done && Object.keys(P.ans).some(function (n) { return String(P.ans[n] || '').trim(); })); }
  function paperLeave() {
    return !paperDirty() || confirm('填圖卷還沒交卷，換了之後已填的答案會清掉。確定要換？');
  }
  function paperSubmit(waited) {
    var P = SP.paper; if (!P || P.done || P.wait) return;
    $$('[data-pp]').forEach(function (x) { P.ans[x.dataset.pp] = x.value; });
    var empty = SP.list.filter(function (it, i) { return !String(P.ans[i + 1] || '').trim(); }).length;
    if (waited !== true && empty && !confirm('還有 ' + empty + ' 格沒填，空白會算答錯。確定交卷？')) return;
    var local = false, res = SP.list.map(function (it, i) { var ok = spotCheck(P.ans[i + 1] || '', it.u) === 0; local = local || spotCheck.local; return { ok: ok }; });
    if (local && waited !== true) { // 有容錯命中的格子、別單元的名單還沒載到：等它（同 spotAnswer），載到或逾時再改一次
      // 等待中交卷鈕停用並標「比對中」（b18 新2：原本沒有任何回饋、再按被靜默忽略）；用時算到按交卷那一刻，不含等名單的時間
      var sb = $('[data-pp-submit]'); if (sb) { sb.disabled = true; sb.textContent = '比對中…'; }
      P.wait = true; P.subAt = Date.now(); namesReady().then(function () { P.wait = false; if (R.page === 'spot' && SP.paper === P && !P.done) paperSubmit(true); });
      return;
    }
    P.res = res; if (local) P.local = 1;
    P.done = true; P.sec = Math.round((((waited === true && P.subAt) || Date.now()) - P.t0) / 1000);
    // 一次交卷＝一筆自己的紀錄（不併進刷單題那一筆）：錯題本才分得出每一次幾分、那次寫了什麼
    var pv = VIEW[SP.view], c = sessNew({ k: 'spot', m: 'fill', sc: pv ? figEn(FIGS[pv.fig]) + '｜' + vEn(pv) : '', tot: SP.list.length });
    c.t0 = Math.min(c.t0, P.t0); c.done = 1;
    SP.list.forEach(function (it, i) {
      var ok = P.res[i].ok;
      if (ok) markRight(it.u); else markWrong(it.u, '填圖卷：' + FIGS[it.fig].title);
      fsrsQuiz(it.u, ok);
      c.n++; if (ok) c.ok++; else c.it.push({ s: it.fig + '|' + it.view + '|' + it.u, a: String(P.ans[i + 1] || '').slice(0, 60) });
    });
    Store.save(); navBadges(); renderSpot();
  }
  function spotName(k) { return enName(U[k]).replace(/\s*\(.*?\)\s*/g, ' ').trim(); }
  function spotNorm(s) { return String(s || '').toLowerCase().replace(/\(.*?\)/g, ' ').replace(/^(the|a|an)\s+/, '').replace(/\bbones\b/g, 'bone').replace(/\bmammillary\b/g, 'mamillary').replace(/\bischiadic\b/g, 'ischiatic').replace(/[^a-z0-9一-鿿]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^(m|mm|musculus|musculi) (?=\S)/, '').replace(/(\S) (muscle|muscles|m)$/, '$1'); } // 肌肉名前面的 M.、後面的 muscle 不影響對錯
  function lev(a, b) { var d = [], i, j; for (i = 0; i <= a.length; i++) d[i] = [i]; for (j = 0; j <= b.length; j++) d[0][j] = j; for (i = 1; i <= a.length; i++) for (j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[a.length][b.length]; }
  // 一個構造算對的寫法：英文名、去掉結尾 bone／of … 的短名、中文名、括號裡的別名（講義用語與 NAV 名稱、合併進來的舊單元名）
  function spotKeys(u) { return [spotNorm(u.en), spotNorm(u.en.replace(/ (bone|of the \w+|of \w+)$/, '')), spotNorm(u.zh)].concat(aliases(u).map(spotNorm)).filter(Boolean); }
  var SPOT_NAMES; // 每個構造的英文全名與別名（不含短名、中文），用來擋「拼字容錯其實是寫成另一個構造」
  // 別的單元的構造也要算（N-01：ilium／ileum、frontal bone／lobe）：全部單元的名稱清單 runtime/names.js（35 KB，scripts/spot_names.py 產生），
  // 第一次開看圖指認時才載入。沒載到就只能比這個單元，容錯命中會把別單元的構造判成答對（b14 F1），所以：
  // 載入失敗（離線、被擋、404）拿掉標籤，下次畫看圖指認或作答時再試；作答時名單還沒到就等它（namesReady，最多 NAMES_WAIT），
  // 逾時才只比這個單元，並在回饋註明（spotCheck.local）
  var NAMES_P = null, NAMES_WAIT = 3000;
  function loadNames() { // 回傳 Promise<有沒有載到>
    if (window.VR_NAMES) return Promise.resolve(true);
    return NAMES_P || (NAMES_P = new Promise(function (done) {
      var s = document.createElement('script'); s.id = 'vrNames'; s.src = '../runtime/names.js?v=0cb4359c';
      s.onload = function () { SPOT_NAMES = null; done(!!window.VR_NAMES); };
      s.onerror = function () { document.head.removeChild(s); NAMES_P = null; done(false); };
      document.head.appendChild(s);
    }));
  }
  function namesReady() { return window.VR_NAMES ? Promise.resolve(true) : Promise.race([loadNames(), new Promise(function (ok) { setTimeout(function () { ok(false); }, NAMES_WAIT); })]); }
  var NAMES_OFF = '跨單元名稱比對暫時無法使用（名單沒有載到）：這次只和本單元的構造名稱比對，拼字接近別單元構造的答案可能被算對。';
  // 別的單元對同一個構造的寫法（單複數 papilla／papillae、eyelid／eyelids，英美拼法 coeliac／celiac）不算「另一個構造」
  function variant(a, b) { if (a.length > b.length) { var t = a; a = b; b = t; } return (b.indexOf(a) === 0 && /^(s|es|e)$/.test(b.slice(a.length))) || a.replace(/oe/g, 'e') === b.replace(/oe/g, 'e'); }
  function spotCheck(text, k) { // 回傳 0＝對、正數＝差幾個字母（99＝空白，或寫的是另一個構造）
    var t = spotNorm(text), u = U[k]; spotCheck.local = false; if (!t) return 99;
    var keys = spotKeys(u);
    if (keys.indexOf(t) >= 0) return 0;
    var c = keys[0], d = lev(t, c), tol = c.length > 8 ? 2 : (c.length > 4 ? 1 : 0);
    if (d > tol) return d;
    if (!window.VR_NAMES) spotCheck.local = true; // 走到這裡才需要別單元的名稱；名單還沒載到＝這次只比了本單元
    // 容錯命中（差 1–2 個字母）：內／外、大／小、mesencephalon／metencephalon 這種只差一兩個字母的是不同構造。
    // 輸入和另一個構造的名稱一樣近或更近（含完全相同）就判錯，而且不給「差一點」重試
    if (!SPOT_NAMES) SPOT_NAMES = Object.keys(U).map(function (x) { return [x, U[x].en]; }).concat((window.VR_NAMES || []).map(function (en) { return [null, en]; })).map(function (x) { return [x[0], [spotNorm(x[1])].concat(aliases({ en: x[1] }).map(spotNorm)).filter(Boolean)]; });
    var other = SPOT_NAMES.some(function (x) {
      return x[0] !== k && x[1].some(function (n) { return keys.indexOf(n) < 0 && Math.abs(n.length - t.length) <= d && lev(t, n) <= d && !(x[0] === null && keys.some(function (c) { return variant(n, c); })); }); // 和這題同名的構造（別的圖上的同一個名稱）不算「另一個」
    });
    return other ? 99 : 0;
  }
  function spotOpts(it) {
    var same = shuffle(FIGS[it.fig].views.filter(function (v) { return v.id === it.view; })[0].marks.map(function (m) { return m.u; }).filter(function (k, i, a) { return k !== it.u && a.indexOf(k) === i && U[k].content && U[k].tier !== 'ref' && spotName(k) !== spotName(it.u); }));
    var more = shuffle(STUDY_UNITS.filter(function (k) { return U[k].sex === U[it.u].sex && k !== it.u && same.indexOf(k) < 0; }));
    return shuffle([it.u].concat(same.concat(more).slice(0, SP.opt - 1)));
  }
  function renderSpot() {
    $('#main').className = 'page'; $('#rail').hidden = true; $('#stage').hidden = true; $('#ins').hidden = true; $('#work').hidden = false;
    loadNames();
    if (T.mode === 'paper' && !testRunning()) setMode('drill'); // 考古卷只有文字題
    if (!SP.list.length && !SP.built) { SP.built = true; spotBuild(); }
    var w = $('#work'); w.className = 'panel work';
    var it = SP.list[SP.i], a = SP.a;
    var views = []; FIG_ORDER.forEach(function (fid) { FIGS[fid].views.forEach(function (v) { if (spotItems(v, FIGS[fid]).length) views.push([fid + '|' + v.id, figEn(FIGS[fid]) + '｜' + vEn(v)]); }); }); // 只列有構造可以指認的圖（純文字投影片、沒有標籤的照片不列）
    var drill = T.mode === 'drill', run = testRunning(), tp = testPanel('spot');
    var paper = drill && !run && SP.scope === 'paper', pviews = drill ? paperViews() : [];
    var head = '<div class="work-head wh-quiz">' + drillSeg() + '<h1>刷題：圖上指認</h1>' + modeBar('spot') + '<div class="wh-opts">' + (run || paper ? '' :
      optSel('spType', '題型', [['fill', '填空'], ['mc4', '4 選 1'], ['mc6', '6 選 1']], SP.type === 'fill' ? 'fill' : 'mc' + SP.opt)) +
      (drill ? optSel('spScope', '出題', [['rand', '隨機出題'], ['sheet', '整張圖']].concat(pviews.length ? [['paper', '填圖卷']] : []), SP.scope) : '') +
      (paper ? optSel('spView', '圖', pviews.map(function (x) { return [x[0], x[1]]; }), SP.view) : run ? '' : drill && SP.scope === 'sheet'
        ? optSel('spView', '圖', views, SP.view) + optSel('spOrder', '順序', [['topdown', '由上而下'], ['cw', '順時針'], ['ccw', '逆時針'], ['random', '隨機']], SP.order)
        : optSel('spGrp', '範圍', (SP.only ? [['__only', SP.only + '（' + SP.list.length + '）']] : []).concat([['all', '全部']], GROUPS, [['weak', '只考弱點']]), SP.only ? '__only' : SP.grp)) +
      '</div>' + (tp == null && !paper ? '<div class="wh-count"><span class="mono muted">' + (it ? (SP.i + 1) + ' / ' + SP.list.length : '0') + (SP.n && !run ? '　答對 ' + SP.ok + '/' + SP.n : '') + '</span>' + testClock() + '</div>' : '') + '</div>';
    if (tp != null) { w.innerHTML = head + '<div class="work-body">' + tp + '</div><div class="work-foot"></div>'; testDraw(); return; }
    if (paper) { renderPaper(w, head); return; }
    if (!it) {
      w.innerHTML = head + '<div class="work-body"><div class="empty"><div>' + (SP.n ? '<strong>這一輪結束：答對 ' + SP.ok + '/' + SP.n + '</strong>' : '<strong>這個範圍沒有可以指認的標籤</strong>') + '<p><button class="btn" data-sp-again="1">再來一輪</button>' + (SP.scope === 'sheet' ? ' <button class="btn ghost" data-sp-next="1">下一張圖</button>' : '') + '</p></div></div></div><div class="work-foot"></div>';
      return;
    }
    var v = VIEW[it.fig + '|' + it.view], u = U[it.u], ans = '';
    if (SP.type === 'mc') {
      if (!SP.opts) SP.opts = spotOpts(it);
      ans = '<div class="opts">' + SP.opts.map(function (k, i) {
        var cls = a ? (k === it.u ? ' right' : (a.pick === k ? ' wrong' : '')) : '';
        return '<button class="opt' + cls + '" data-sp-opt="' + k + '"' + (a ? ' aria-disabled="true" tabindex="-1"' : '') + '><span class="k">' + (i + 1) + '</span><span lang="en">' + esc(spotName(k)) + (a ? '<br>' + zhv(k) : '') + '</span></button>';
      }).join('') + '</div>';
    } else {
      var hint = spotName(it.u).split(' ').map(function (x) { return x[0] + x.slice(1).replace(/./g, '_'); }).join(' ');
      ans = '<div style="display:flex;gap:8px"><input class="field" id="spIn" aria-label="這個構造的名稱" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="寫英文名（中文也可以）" ' + (a ? 'readonly value="' + esc(a.text) + '"' : '') + '><button class="btn" data-sp-send="1"' + (a ? ' disabled' : '') + '>送出</button></div>' +
        (!a ? '<div class="muted" style="font-size:13px">' + (SP.hint ? '提示：<span class="mono">' + esc(hint) + '</span>' : '<button class="chip" data-sp-hint="1">顯示開頭字母 <kbd class="kbd-only">Tab</kbd></button>') + (SP.tries ? '　<span style="color:var(--carmine)">很接近：差 ' + SP.tries + ' 個字母，再試一次</span>' : '') + '</div>' : '');
    }
    var fb = a ? '<div class="verdict ' + (a.ok ? 'ok">答對' : 'no">答錯') + '</div>' + (a.local ? '<p class="muted names-off" style="font-size:13px;margin:0">' + NAMES_OFF + '</p>' : '') + '<div class="explain"><p><b lang="en">' + esc(spotName(it.u)) + '</b>　' + zhv(it.u, 'span', 1) + '</p><p class="muted">' + esc(u.content.intro[0]) + '</p><div class="chiprow"><a class="rel" href="#unit/' + it.u + '"><em>構造</em>' + esc(enName(u)) + zhv(it.u) + '</a></div></div>' : '';
    w.innerHTML = head + '<div class="work-body"><div class="qgrid"><div style="display:grid;gap:14px;align-content:start"><div class="qmeta"><span lang="en">' + esc(a ? figEn(FIGS[it.fig]) + '｜' + vEn(v) : maskName(figEn(FIGS[it.fig]) + '｜' + vEn(v), u)) + '</span></div><p class="qstem" lang="en">Which structure is marked by the dark box?</p>' + ans + fb + '</div>' +
      qimgHtml(v, v.marks.filter(function (m) { return m.u === it.u; })[0], 'spov', '指認圖片') + '</div></div>' +
      '<div class="work-foot"><button class="btn" data-sp-go="1">' + (a ? '下一題' : '跳過') + ' <kbd class="kbd-only">Enter</kbd></button></div>';
    drawMarks($('#spov'), v, it.u, a ? { noQ: true, noSpot: true, id: 's' } : { coverAll: true, blind: true, noQ: true, noSpot: true, id: 's' });
    if (!a && SP.type === 'fill') { var inp = $('#spIn'); if (inp && matchMedia('(pointer:fine)').matches) inp.focus(); }
  }
  function spotAnswer(text, pick, waited) {
    var it = SP.list[SP.i]; if (!it || SP.a || SP.wait) return;
    var ok, local = false;
    if (SP.type === 'mc') ok = pick === it.u;
    else {
      if (!String(text || '').trim()) return;
      var d = spotCheck(text, it.u); ok = d === 0; local = spotCheck.local;
      if (local && !waited) { // 容錯命中但別單元的名單還沒載到：先等（送出鈕暫停），載到或逾時再判一次
        var run = testRunning(), sb = $('[data-sp-send]'); SP.wait = true; if (sb) sb.disabled = true;
        namesReady().then(function () { SP.wait = false; if (R.page === 'spot' && SP.list[SP.i] === it && !SP.a && testRunning() === run) spotAnswer(text, pick, true); });
        return;
      }
      if (!ok && !SP.tries && d <= 3 && !timed()) { SP.tries = d; renderSpot(); var inp = $('#spIn'); if (inp) { inp.value = text; inp.focus(); inp.select(); } return; } // 差一點點：給一次重試，不算錯
    }
    SP.a = { text: text, pick: pick, ok: ok }; if (local) SP.a.local = 1; SP.n++; if (ok) SP.ok++;
    if (ok) markRight(it.u); else markWrong(it.u, '指認：' + FIGS[it.fig].title);
    fsrsQuiz(it.u, ok);
    sessLog('spot', ok ? null : (pick ? { s: it.fig + '|' + it.view + '|' + it.u, p: pick } : { s: it.fig + '|' + it.view + '|' + it.u, a: String(text || '').slice(0, 60) }), ok);
    Store.save(); navBadges();
    if (timed()) { T.lock = tnow(); T.log.push({ it: it, a: SP.a }); spotNext(); return; } // 計時測驗：直接下一題，交卷才看對錯
    renderSpot();
  }
  function spotNext() { SP.i++; SP.a = null; SP.wait = false; SP.opts = null; SP.tries = 0; SP.hint = false; if (timed() && SP.i >= SP.list.length) { finishTest(); return; } renderSpot(); }

  // ---------- 路徑・支配（#path，D.practice）：路徑排序、路徑填空、配對＋十二對腦神經。作答狀態只在記憶體，對錯照填圖卷寫進構造紀錄 ----------
  var PV = { tab: 'order', sel: {}, st: null, ro: null, drag: null };
  var PR_TABS = [['order', '路徑排序'], ['fill', '路徑填空'], ['match', '配對']], CN_K = [['m', 'Motor'], ['s', 'Sensory'], ['p', 'Parasympathetic']]; // 依考點講義腦神經支配總表的三欄，可複選
  var prIcon = function (d, w, h) { return '<svg width="' + (w || 20) + '" height="' + (h || 20) + '" viewBox="0 0 ' + (w || 24) + ' ' + (h || 24) + '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>'; };
  var PR_GRIP = prIcon('<path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" stroke-width="3.2"/>'), PR_UP = prIcon('<path d="M6 15l6-6 6 6"/>'), PR_DN = prIcon('<path d="M6 9l6 6 6-6"/>');
  var PR_ARROW = prIcon('<path d="M8 1v22M3 18l5 5 5-5"/>', 16, 26).replace('<svg', '<svg class="pr-arrow"');
  var PR_CROSS = '<span class="pr-x"><span lang="en">✕ crosses to the opposite side</span>／在這裡交叉到對側</span>';
  function prPast(a) { var p = function (g) { return (g.past || []).length > 0; }; return a.filter(p).concat(a.filter(function (g) { return !p(g); })); } // 考古出現過的排前面
  function prGroups(tab) { return !PR ? [] : tab === 'match' ? prPast(PR.matches || []).concat(PR.cn ? [Object.assign({ id: '__cn' }, PR.cn)] : []) : prPast(PR.paths || []); }
  function prGroup() { var gs = prGroups(PV.tab), id = PV.sel[PV.tab]; return gs.filter(function (g) { return g.id === id; })[0] || gs[0] || null; }
  function prCite(c) { return (c || []).length ? '<p class="muted pr-cite">' + c.map(function (x) { var m = /^([A-Z]+)0*(\d+)$/.exec(x); return esc(!m ? '講義 ' + x : m[1] === 'T' ? '考點講義 p.' + m[2] : '講義 ' + m[1] + ' p.' + m[2]); }).join('、') + '</p>' : ''; } // S041 → 講義 S p.41（和圖版的頁碼寫法一樣）；T＝考點講義
  function prExplain(g) { return '<div class="explain"><p>' + enZh(g.explain || '', g.explainZh || '') + '</p>' + prCite(g.cite) + '</div>'; }
  function prMark(ok) { return '<span class="pp-mark" role="img" aria-label="' + (ok ? '答對' : '答錯') + '">' + (ok ? '✓' : '✗') + '</span>'; }
  function prScore(got, n, sec) { return '<p class="pp-score"><b>' + got + ' / ' + n + '</b>　' + Math.round(got / n * 100) + ' 分' + (sec != null ? '　<span class="muted">用時 ' + paperFmt(sec) + '</span>' : '') + '</p>'; }
  function prCrossIdx(g) { for (var i = 0; i < g.stations.length; i++) if (g.stations[i].cross) return i; return -1; }
  function prShuffle(n) { var a = [], i; for (i = 0; i < n; i++) a.push(i); if (n < 2) return a; do a = shuffle(a); while (a.every(function (x, j) { return x === j; })); return a; } // 保證一開始不是正確順序
  function prState(g) {
    var s = { key: PV.tab + '|' + g.id, done: false, t0: Date.now() };
    if (PV.tab === 'order') s.ord = prShuffle(g.stations.length);
    else if (PV.tab === 'fill') { s.ans = {}; s.cross = ''; }
    else if (g.id === '__cn') s.fib = {};
    else { s.left = shuffle(g.pairs.map(function (p, i) { return i; })); s.right = shuffle(g.options); s.link = {}; s.sel = null; }
    return s;
  }
  // 填空判分：講義名（去括號）與 accept 用看圖指認的正規化比；有對應構造的再走看圖指認的判分（構造別名、中文名、拼字容錯＋別單元同名檢查）
  function prFillOk(text, st) {
    var t = spotNorm(text); if (!t) return false;
    if ([st.en].concat(st.accept || []).map(spotNorm).indexOf(t) >= 0) return true;
    return !!(st.u && U[st.u]) && spotCheck(text, st.u) === 0;
  }
  function prRecord(g, items) { // items：[[構造 key, 對錯]]；比照 paperSubmit：沒有對應構造的不記
    var why = '路徑練習：' + (g.zh || g.title);
    items.forEach(function (x) { if (!x[0] || !U[x[0]]) return; if (x[1]) markRight(x[0]); else markWrong(x[0], why); fsrsQuiz(x[0], x[1]); });
    Store.save(); navBadges();
  }
  function prSync() { var s = PV.st; if (!s || s.done || !s.ans) return; $$('[data-pf]').forEach(function (x) { s.ans[x.dataset.pf] = x.value; }); var c = $('#prCross'); if (c) s.cross = c.value; }
  // 路徑填空寫到一半？只讀不寫：畫面上還沒同步進 PV.st 的格子也算（VR.busy 用，不能動到狀態）
  function prDirty() {
    var s = PV.st; if (!s || s.done || !s.ans) return false;
    var c = $('#prCross'), filled = function (v) { return !!String(v || '').trim(); };
    return filled(c ? c.value : s.cross) || Object.keys(s.ans).some(function (k) { return filled(s.ans[k]); }) || $$('[data-pf]').some(function (x) { return filled(x.value); });
  }
  function prLeave() { // 路徑填空寫到一半要換題組或分頁：先問（同 paperLeave）
    prSync();
    return !prDirty() || confirm('路徑填空還沒交卷，換了之後已填的答案會清掉。確定要換？');
  }
  function prPick(id) { if (id === prGroup().id || !prLeave()) return false; PV.sel[PV.tab] = id; PV.st = null; return true; } // 題組按鈕與選單共用
  function prTitle(lead, g) { return '<p class="qstem" lang="en">' + lead + esc(g.title) + '</p>' + (g.zh ? '<p class="muted pr-zh">' + esc(g.zh) + '</p>' : ''); }
  function prCleanup() { if (PV.ro) { PV.ro.disconnect(); PV.ro = null; } if (PV.on) { document.removeEventListener('scroll', prLines, true); removeEventListener('resize', prFitLines); PV.on = false; } PV.drag = null; }
  function prFitLines() { prFit(); prLines(); }
  // 右欄（神經）sticky 釘在捲動範圍上緣；右欄比可視高度還高（扣掉手機底部固定的分頁列與作答列）就退回一般捲動，免得下面的選項永遠捲不到
  // 捲動的是桌機的 .work-body，或 ≤1023px 的整頁（body）；兩者都是一般捲動容器，不是會位移的固定面板
  function prFit() {
    var box = $('#prMatch'), col = box && box.querySelector('.pr-col + .pr-col'); if (!box || !col) return;
    var sc = box.parentElement; while (sc && !(/auto|scroll/.test(getComputedStyle(sc).overflowY) && sc.scrollHeight > sc.clientHeight)) sc = sc.parentElement;
    if (sc === document.body || sc === document.documentElement) sc = null;
    var cover = sc ? 0 : $$('.mtabs,.work-foot').filter(function (e) { return /fixed|sticky/.test(getComputedStyle(e).position); }).reduce(function (n, e) { return n + e.offsetHeight; }, 0);
    box.classList.toggle('tall', col.offsetHeight > (sc ? sc.clientHeight : innerHeight) - cover - 24);
  }
  function renderPath() {
    $('#main').className = 'page'; $('#rail').hidden = true; $('#stage').hidden = true; $('#ins').hidden = true; $('#work').hidden = false;
    prCleanup();
    var w = $('#work'), gs = prGroups(PV.tab), g = prGroup(); w.className = 'panel work';
    if (g && (!PV.st || PV.st.key !== PV.tab + '|' + g.id)) PV.st = prState(g);
    var head = '<div class="work-head wh-quiz">' + drillSeg() + '<h1>路徑・支配</h1><div class="tseg pr-tabs" role="group" aria-label="練習種類">' + PR_TABS.map(function (x) { return '<button type="button" data-prtab="' + x[0] + '" aria-pressed="' + (PV.tab === x[0]) + '">' + x[1] + '</button>'; }).join('') + '</div></div>';
    if (!g) { w.innerHTML = head + '<div class="work-body"><div class="empty"><div><strong>這一類還沒有題目</strong></div></div></div><div class="work-foot"></div>'; return; }
    var pick = gs.length > 6 // 題組多時按鈕會佔掉手機好幾屏：改用原生選單
      ? '<select class="field pr-gsel" id="prGsel" aria-label="選擇題組">' + gs.map(function (x) { return '<option value="' + esc(x.id) + '"' + (x.id === g.id ? ' selected' : '') + '>' + ((x.past || []).length ? '考古・' : '') + esc(x.title + (x.zh ? '｜' + x.zh : '')) + '</option>'; }).join('') + '</select>'
      : '<div class="pr-groups" role="group" aria-label="題組">' + gs.map(function (x) { return '<button type="button" class="chip" data-prg="' + esc(x.id) + '" aria-pressed="' + (x.id === g.id) + '">' + ((x.past || []).length ? '<span class="tag past">考古</span>' : '') + '<span lang="en">' + esc(x.title) + '</span></button>'; }).join('') + '</div>';
    var b = PV.tab === 'order' ? prOrderHtml(g) : PV.tab === 'fill' ? prFillHtml(g) : g.id === '__cn' ? prCnHtml(g) : prMatchHtml(g);
    w.innerHTML = head + '<div class="work-body">' + pick + b[0] + '</div><div class="work-foot">' + b[1] + '</div>';
    var box = $('#prMatch');
    if (box) { // 視窗變寬變窄、欄位換行都會改變容器大小；右欄 sticky，捲動時線的右端點會動（scroll 不冒泡，用捕獲接住任何捲動容器）
      if (window.ResizeObserver) { PV.ro = new ResizeObserver(prFitLines); PV.ro.observe(box); }
      document.addEventListener('scroll', prLines, true); addEventListener('resize', prFitLines); PV.on = true;
      prFitLines();
    }
  }
  function prRedraw(focusSel) { // 重畫但不跳回頂端；鍵盤操作的焦點留在同一個控制項
    var wb = $('#work .work-body'), y = wb ? wb.scrollTop : 0, y2 = $('#work').scrollTop;
    renderPath();
    wb = $('#work .work-body'); if (wb) wb.scrollTop = y; $('#work').scrollTop = y2;
    var f = focusSel && $(focusSel); if (f && !f.disabled) f.focus({ preventScroll: true });
  }
  function prOrderHtml(g) {
    var s = PV.st, n = g.stations.length, got = 0;
    var rows = s.ord.map(function (si, pos) {
      var st = g.stations[si], ok = si === pos; if (ok) got++;
      return '<li class="pr-row' + (s.done ? (ok ? ' ok' : ' no') : '') + '">' + (s.done ? '<span></span>' : '<span class="pr-grip" data-grip="' + pos + '" aria-hidden="true">' + PR_GRIP + '</span>') + '<span class="pp-n mono">' + (pos + 1) + '</span><span class="pr-t"><span lang="en">' + esc(st.en) + '</span>' + (s.done ? '<small class="zh">' + esc(st.zh || '') + '</small>' : '') + '</span>' +
        (s.done ? prMark(ok) : '<span class="pr-mv"><button type="button" class="btn ghost" data-prmv="' + pos + ':-1" aria-label="上移：' + esc(st.en) + '"' + (pos ? '' : ' disabled') + '>' + PR_UP + '</button><button type="button" class="btn ghost" data-prmv="' + pos + ':1" aria-label="下移：' + esc(st.en) + '"' + (pos < n - 1 ? '' : ' disabled') + '>' + PR_DN + '</button></span>') + '</li>';
    }).join('');
    var res = s.done ? '<h2 class="pr-h">正確順序</h2><ol class="pr-key">' + g.stations.map(function (st) { return '<li><span lang="en">' + esc(st.en) + '</span> <small class="zh">' + esc(st.zh || '') + '</small>' + (st.cross ? ' ' + PR_CROSS : '') + '</li>'; }).join('') + '</ol>' + prExplain(g) : '';
    return [(s.done ? prScore(got, n) : prTitle('Put the stations in order: ', g)) + '<ol class="pr-list" id="prOrd">' + rows + '</ol>' + res,
      s.done ? '<button type="button" class="btn" data-pragain="1">再排一次</button>' : '<button type="button" class="btn" data-prcheck="1">檢查</button><span class="muted">拖曳左邊的把手，或用上移／下移鈕排列</span>'];
  }
  function prFillHtml(g) {
    var s = PV.st, n = g.stations.length, xi = prCrossIdx(g), got = 0;
    var boxes = g.stations.map(function (st, i) {
      var ok = s.done && s.res[i], val = s.ans[i] || ''; if (ok) got++;
      return '<li class="pr-box' + (s.done ? (ok ? ' ok' : ' no') : '') + '">' + (i ? PR_ARROW : '') + '<div class="pr-card"><span class="pp-n mono">' + (i + 1) + '</span>' + (s.done
        ? '<span class="pp-a">' + (val.trim() ? '<span class="pp-you" lang="en">' + esc(val) + '</span>' : '<span class="muted">（空白）</span>') + (ok ? '' : '<b class="pp-key" lang="en">' + esc(st.en) + '</b>') + '<small class="zh">' + esc(st.zh || '') + '</small>' + (st.cross ? PR_CROSS : '') + '</span>' + prMark(ok)
        : '<input class="field pp-in" data-pf="' + i + '" value="' + esc(val) + '" autocomplete="off" autocapitalize="off" spellcheck="false" lang="en" aria-label="第 ' + (i + 1) + ' 站">') + '</div></li>';
    }).join('');
    if (s.done && s.crossOk) got++;
    var q = '這條路徑在第幾站交叉到對側？', cx = xi < 0 ? '' : s.done
      ? '<p class="pr-xq ' + (s.crossOk ? 'ok' : 'no') + '">' + prMark(s.crossOk) + ' ' + q + '　你選：' + (s.cross ? '第 ' + esc(s.cross) + ' 站' : '（未選）') + (s.crossOk ? '' : '　正解：第 ' + (xi + 1) + ' 站') + '</p>'
      : '<label class="osel pr-xsel"><span>' + q + '</span><select id="prCross"><option value="">選擇</option>' + g.stations.map(function (st, i) { return '<option value="' + (i + 1) + '"' + (String(i + 1) === s.cross ? ' selected' : '') + '>第 ' + (i + 1) + ' 站</option>'; }).join('') + '</select></label>';
    var filled = g.stations.filter(function (st, i) { return String(s.ans[i] || '').trim(); }).length;
    return [(s.done ? prScore(got, n + (xi < 0 ? 0 : 1), s.sec) : prTitle('Write the English name of each station: ', g)) + '<ol class="pr-flow">' + boxes + '</ol>' + cx + (s.done ? prExplain(g) : ''),
      s.done ? '<button type="button" class="btn" data-pragain="1">再做一次</button>' : '<span class="muted mono" id="prFilled">' + filled + ' / ' + n + '</span> <button type="button" class="btn" data-prsubmit="1"' + (s.wait ? ' disabled>比對中…' : '>交卷') + '</button>'];
  }
  function prSubmit() {
    var s = PV.st, g = prGroup(); if (!s || s.done || s.wait || !s.ans) return;
    prSync();
    var xi = prCrossIdx(g), empty = g.stations.filter(function (st, i) { return !String(s.ans[i] || '').trim(); }).length + (xi >= 0 && !s.cross ? 1 : 0);
    if (empty && !confirm('還有 ' + empty + ' 格沒填，空白會算答錯。確定交卷？')) return;
    s.wait = true; s.sec = Math.round((Date.now() - s.t0) / 1000);
    var sb = $('[data-prsubmit]'); if (sb) { sb.disabled = true; sb.textContent = '比對中…'; }
    namesReady().then(function () { // 拼字容錯要比對別單元的名稱（同填圖卷）
      s.wait = false; if (PV.st !== s) return;
      s.res = g.stations.map(function (st, i) { return prFillOk(s.ans[i], st); });
      s.crossOk = xi >= 0 && +s.cross === xi + 1; s.done = true;
      prRecord(g, g.stations.map(function (st, i) { return [st.u, s.res[i]]; }));
      if (R.page === 'path') prRedraw();
    });
  }
  function prMatchHtml(g) {
    var s = PV.st, n = g.pairs.length, got = 0, linked = Object.keys(s.link).length;
    var left = s.left.map(function (pi) {
      var p = g.pairs[pi], to = s.link[pi], ok = s.done && to === p.b; if (ok) got++;
      return '<li><button type="button" class="pr-item' + (s.done ? (ok ? ' ok' : ' no') : '') + '" data-ml="' + pi + '" aria-pressed="' + (s.sel === pi) + '"' + (s.done ? ' aria-disabled="true"' : '') + '><span lang="en">' + esc(p.a) + '</span>' + (s.done ? '<small class="zh">' + esc(p.zh || '') + '</small>' : '') +
        '<span class="pr-to">' + (to ? '→ <span lang="en">' + esc(to) + '</span>' : '未連線') + '</span>' + (s.done ? '<span class="pr-res">' + prMark(ok) + (ok ? '' : ' 正解：<b lang="en">' + esc(p.b) + '</b>') + '</span>' : '') + '</button></li>';
    }).join('');
    var right = s.right.map(function (o, j) { return '<li><button type="button" class="pr-item" data-mr="' + j + '"' + (s.done ? ' aria-disabled="true"' : '') + '><span lang="en">' + esc(o) + '</span></button></li>'; }).join('');
    return [(s.done ? prScore(got, n) : prTitle('', g) + '<p class="muted pr-tip">先點左邊一項，再點右邊要接的那一項；再點一次可以改接。右邊一項可以接很多條線。</p>') +
      '<div class="pr-match" id="prMatch"><div class="pr-col"><h2 class="pr-h" lang="en">' + esc(g.left || '') + '</h2><ul>' + left + '</ul></div><div class="pr-col"><h2 class="pr-h" lang="en">' + esc(g.right || '') + '</h2><ul>' + right + '</ul></div><svg class="pr-lines" id="prLines" aria-hidden="true"></svg></div>' + (s.done ? prExplain(g) : ''),
      s.done ? '<button type="button" class="btn" data-pragain="1">再做一次</button>' : '<span class="muted mono">' + linked + ' / ' + n + '</span> <button type="button" class="btn" data-prcheck="1"' + (linked < n ? ' disabled' : '') + '>檢查</button>' + (linked < n ? '<span class="muted">全部連好才能檢查</span>' : '')];
  }
  function prLines() { // 連線畫在兩欄上面那層 SVG：每次重量座標（隱藏時量到 0 就不畫）
    var box = $('#prMatch'), svg = $('#prLines'), s = PV.st, g = prGroup(); if (!box || !svg || !s || !s.link) return;
    var r0 = box.getBoundingClientRect(); svg.textContent = ''; if (!r0.width) return;
    Object.keys(s.link).forEach(function (pi) {
      var a = box.querySelector('[data-ml="' + pi + '"]'), b = box.querySelector('[data-mr="' + s.right.indexOf(s.link[pi]) + '"]'); if (!a || !b) return;
      var ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect(), ok = s.done ? s.link[pi] === g.pairs[pi].b : null;
      svg.appendChild(svgEl('line', { x1: ra.right - r0.left, y1: ra.top + ra.height / 2 - r0.top, x2: rb.left - r0.left, y2: rb.top + rb.height / 2 - r0.top, 'class': 'pr-ln' + (ok == null ? '' : ok ? ' ok' : ' no') }));
    });
  }
  function prCnHas(f) { return !!f && CN_K.some(function (k) { return f[k[0]]; }); }
  function prCnHtml(g) {
    var s = PV.st, n = g.items.length, got = 0, picked = g.items.filter(function (c, i) { return prCnHas(s.fib[i]); }).length;
    var rows = g.items.map(function (c, i) {
      var f = s.fib[i] || {}, ok = s.done && CN_K.every(function (k) { return !!f[k[0]] === c[k[0]]; }); if (ok) got++;
      return '<li class="pr-cn' + (s.done ? (ok ? ' ok' : ' no') : '') + '"><span class="pr-cnn"><span class="mono">' + esc(c.n) + '</span> <span lang="en">' + esc(c.en) + '</span>' + (s.done ? ' <small class="zh">' + esc(c.zh || '') + '</small>' : '') + '</span>' +
        '<span class="pr-fib" role="group" aria-label="' + esc(c.n) + ' 的纖維（可複選）">' + CN_K.map(function (k) { return '<button type="button" class="chip" lang="en" data-cnf="' + i + ':' + k[0] + '" aria-pressed="' + !!f[k[0]] + '"' + (s.done ? ' disabled' : '') + '>' + k[1] + '</button>'; }).join('') + '</span>' +
        (s.done ? '<span class="pr-res">' + prMark(ok) + (ok ? '' : ' 正解：<b lang="en">' + CN_K.filter(function (k) { return c[k[0]]; }).map(function (k) { return k[1]; }).join(' + ') + '</b>') + '</span>' : '') + '</li>';
    }).join('');
    return [(s.done ? prScore(got, n) : prTitle('', g) + '<p class="muted pr-tip">每一對把有的纖維都按起來：Motor／Sensory／Parasympathetic（可複選）</p>') + '<ol class="pr-cns">' + rows + '</ol>' + (s.done ? prExplain(g) : ''),
      s.done ? '<button type="button" class="btn" data-pragain="1">再做一次</button>' : '<span class="muted mono">' + picked + ' / ' + n + '</span> <button type="button" class="btn" data-prcheck="1"' + (picked < n ? ' disabled' : '') + '>檢查</button>' + (picked < n ? '<span class="muted">每一對至少按一個才能檢查</span>' : '')];
  }
  function prMove(a, b) { var o = PV.st.ord; if (PV.st.done || b < 0 || b >= o.length || a === b) return; o.splice(b, 0, o.splice(a, 1)[0]); }
  function prCheck() {
    var s = PV.st, g = prGroup(); if (!s || s.done) return;
    if (s.ord) { s.done = true; prRecord(g, s.ord.map(function (si, pos) { return [g.stations[si].u, si === pos]; })); }
    else if (s.fib) { if (!g.items.every(function (c, i) { return prCnHas(s.fib[i]); })) return; s.done = true; prRecord(g, g.items.map(function (c, i) { return [c.u, CN_K.every(function (k) { return !!s.fib[i][k[0]] === c[k[0]]; })]; })); }
    else if (s.link) { if (Object.keys(s.link).length < g.pairs.length) return; s.done = true; prRecord(g, g.pairs.map(function (p, i) { return [p.u, s.link[i] === p.b]; })); }
    prRedraw();
  }
  document.addEventListener('click', function (e) {
    if (R.page !== 'path' || !e.target.closest) return;
    var t = e.target, el, s = PV.st;
    if ((el = t.closest('[data-prtab]'))) { if (el.dataset.prtab !== PV.tab && prLeave()) { PV.tab = el.dataset.prtab; PV.st = null; prRedraw('[data-prtab="' + PV.tab + '"]'); } return; }
    if ((el = t.closest('[data-prg]'))) { if (prPick(el.dataset.prg)) prRedraw('[data-prg="' + el.dataset.prg + '"]'); return; }
    if ((el = t.closest('[data-prmv]'))) { var mv = el.dataset.prmv.split(':'), to = +mv[0] + +mv[1]; prMove(+mv[0], to); prRedraw('[data-prmv="' + to + ':' + mv[1] + '"]'); return; }
    if (t.closest('[data-prcheck]')) { prCheck(); return; }
    if (t.closest('[data-prsubmit]')) { prSubmit(); return; }
    if (t.closest('[data-pragain]')) { PV.st = prState(prGroup()); prRedraw(); return; }
    if (!s || s.done) return;
    if ((el = t.closest('[data-ml]'))) { var pi = +el.dataset.ml; s.sel = s.sel === pi ? null : pi; prRedraw('[data-ml="' + pi + '"]'); return; }
    if ((el = t.closest('[data-mr]'))) { if (s.sel == null) { toast('先點左邊一項，再點右邊要接的'); return; } s.link[s.sel] = s.right[+el.dataset.mr]; s.sel = null; prRedraw('[data-mr="' + el.dataset.mr + '"]'); return; }
    if ((el = t.closest('[data-cnf]'))) { var c = el.dataset.cnf.split(':'), f = s.fib[c[0]] = s.fib[c[0]] || {}; f[c[1]] = !f[c[1]]; prRedraw('[data-cnf="' + el.dataset.cnf + '"]'); }
  });
  document.addEventListener('input', function (e) { var x = e.target; if (x.dataset && x.dataset.pf != null && PV.st && PV.st.ans) { PV.st.ans[x.dataset.pf] = x.value; var f = $('#prFilled'); if (f) f.textContent = $$('[data-pf]').filter(function (y) { return y.value.trim(); }).length + ' / ' + $$('[data-pf]').length; } });
  document.addEventListener('change', function (e) {
    if (e.target.id === 'prCross' && PV.st) PV.st.cross = e.target.value;
    if (e.target.id === 'prGsel') { if (prPick(e.target.value)) prRedraw('#prGsel'); else e.target.value = prGroup().id; } // 取消就把選單改回原本的題組
  });
  document.addEventListener('keydown', function (e) { // Enter 跳下一格；最後一格跳到交叉題或交卷鈕（不直接交）
    var x = e.target; if (!(x.dataset && x.dataset.pf != null) || e.key !== 'Enter') return;
    e.preventDefault(); var nx = $('[data-pf="' + (+x.dataset.pf + 1) + '"]') || $('#prCross') || $('[data-prsubmit]'); if (nx) nx.focus();
  });
  // 排序拖曳：Pointer Events（滑鼠、手指、Apple Pencil）。按下時先量好每列位置（拖曳中各列會位移），放開才落位
  document.addEventListener('pointerdown', function (e) {
    var gp = e.target.closest && e.target.closest('[data-grip]'), rows = $$('#prOrd > li');
    if (!gp || !PV.st || PV.st.done || !rows.length || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault(); try { gp.setPointerCapture(e.pointerId); } catch (x) {}
    var from = +gp.dataset.grip, rs = rows.map(function (r) { return r.getBoundingClientRect(); });
    PV.drag = { id: e.pointerId, from: from, to: from, y0: e.clientY, rows: rows, mids: rs.map(function (r) { return r.top + r.height / 2; }), h: rs[from].height };
    rows[from].classList.add('dragging'); $('#prOrd').classList.add('sorting');
  });
  document.addEventListener('pointermove', function (e) {
    var d = PV.drag; if (!d || e.pointerId !== d.id) return;
    if (!d.rows[d.from].isConnected) { PV.drag = null; return; }
    var dy = e.clientY - d.y0, c = d.mids[d.from] + dy, to = d.from;
    d.mids.forEach(function (m, i) { if (i < d.from && c < m) to = Math.min(to, i); if (i > d.from && c > m) to = Math.max(to, i); });
    d.to = to;
    d.rows.forEach(function (r, i) { r.style.transform = i === d.from ? 'translateY(' + dy + 'px)' : i > d.from && i <= to ? 'translateY(' + -d.h + 'px)' : i < d.from && i >= to ? 'translateY(' + d.h + 'px)' : ''; });
  });
  function prDrop(e) { var d = PV.drag; if (!d || e.pointerId !== d.id) return; PV.drag = null; if (e.type === 'pointerup') prMove(d.from, d.to); if (R.page === 'path') prRedraw(); }
  document.addEventListener('pointerup', prDrop);
  document.addEventListener('pointercancel', prDrop);


  // ---------- 管理員校正（圖譜的「校正」模式）：拖框、改大小、拖引線端點、換構造、新增／刪除，存到雲端給所有人用 ----------
  var ED = { key: null, marks: [], sel: -1, tool: null, dirty: false, drag: null }, ED_OPTS = null;
  function edInit(v) { var key = R.fig + '|' + R.view; if (ED.key !== key) ED = { key: key, marks: JSON.parse(JSON.stringify(v.marks)), sel: -1, tool: null, dirty: false, drag: null }; }
  function edPct(e) { var r = $('#plate').getBoundingClientRect(); return [Math.max(0, Math.min(100, (e.clientX - r.left) / r.width * 100)), Math.max(0, Math.min(100, (e.clientY - r.top) / r.height * 100))]; }
  function r2(x) { return Math.round(x * 100) / 100; }
  function unitLabel(k) { return U[k] ? U[k].zh + '｜' + U[k].en : ''; }
  function edDraw() {
    var plate = $('#plate'), ov = $('#ov'); if (!plate) return;
    $$('.ed', plate).forEach(function (n) { n.remove(); });
    ov.textContent = '';
    plate.classList.add('editing'); plate.classList.toggle('ed-cross', !!ED.tool);
    ED.marks.forEach(function (m, i) {
      var on = i === ED.sel, b = document.createElement('div');
      b.className = 'ed ed-box' + (on ? ' on' : '') + (U[m.u] ? ' tv-' + viewTier(m) : ' nou') + (m.hl === false ? ' nohl' : ''); b.dataset.ei = i;
      b.style.cssText = 'left:' + m.box[0] + '%;top:' + m.box[1] + '%;width:' + m.box[2] + '%;height:' + m.box[3] + '%';
      b.innerHTML = '<span class="ed-name">' + esc(U[m.u] ? U[m.u].zh : '未指定') + '</span>' + (on ? '<i class="ed-h" data-eh="' + i + '"></i>' : '');
      plate.appendChild(b);
      if (m.at) {
        var a = document.createElement('div'); a.className = 'ed ed-at' + (on ? ' on' : ''); a.dataset.ea = i;
        a.style.cssText = 'left:' + m.at[0] + '%;top:' + m.at[1] + '%'; plate.appendChild(a);
        ov.appendChild(svgEl('line', { x1: m.box[0] + m.box[2] / 2, y1: m.box[1] + m.box[3] / 2, x2: m.at[0], y2: m.at[1], stroke: on ? 'var(--carmine)' : 'var(--teal)', 'stroke-width': on ? 2 : 1, 'vector-effect': 'non-scaling-stroke' }));
      }
    });
  }
  function edPanel() {
    var ins = $('#ins'), m = ED.marks[ED.sel], v = atlasView(), fixed = window.HubFix && HubFix.has(ED.key);
    document.body.classList.add('has-sel');
    if (!ED_OPTS) ED_OPTS = Object.keys(U).filter(function (k) { return !U[k].generic; }).map(function (k) { return '<option value="' + esc(unitLabel(k)) + '"></option>'; }).join('');
    ins.innerHTML = '<div class="ed-panel"><h2>校正標籤位置</h2><p class="muted">' + esc(v.label) + '　' + ED.marks.length + ' 個標籤' +
      (ED.dirty ? '　<b style="color:var(--carmine)">有未儲存的修改</b>' : (fixed ? '　目前是校正後的版本' : '')) + '</p>' +
      '<div class="ed-row"><button class="btn ghost" data-ed="add" aria-pressed="' + (ED.tool === 'add') + '">＋ 新增標籤</button></div>' +
      (m ? '<div class="ed-sel"><label>這個框是<input class="field" id="edUnit" list="edUnits" autocomplete="off" placeholder="輸入中文或英文名稱" value="' + esc(unitLabel(m.u)) + '"></label>' +
        (U[m.u] && window.HubFix ? '<div class="ed-tier" role="group" aria-label="分級"><span>分級</span>' + ['key', 'note', 'base'].map(function (t) { return '<button class="btn ghost tv-' + t + '" data-ed="t:' + t + '" aria-pressed="' + (viewTier(m) === t) + '">' + TIER[t].label + '</button>'; }).join('') +
          '<small class="muted">AI 判斷：' + TIER[HubFix.markTier(m, true)].label + (U[m.u].tier !== HubFix.markTier(m, true) ? '（已手動改）' : '') + '・改了會套用到這個單字的每一頁</small></div>' : '') +
        '<div class="ed-row"><button class="btn ghost" data-ed="at" aria-pressed="' + (ED.tool === 'at') + '">' + (m.at ? '重設引線端點' : '加上引線端點') + '</button>' + (m.at ? '<button class="btn ghost" data-ed="noat">移除端點</button>' : '') + '<button class="btn ghost" data-ed="hl" aria-pressed="' + (m.hl !== false) + '">打光：' + (m.hl === false ? '關' : '開') + '</button><button class="btn ghost" data-ed="del">刪除這個標籤</button></div>' +
        '<p class="muted" style="font-size:13px;margin:0">拖曳框移動（打光的位置）、拖右下角圓點改大小、拖白色圓點改引線端點；「打光」關掉就只在被問到時才標亮。方向鍵微調（Shift 加大），Delete 刪除。</p></div>'
        : '<p class="muted" style="margin:0">' + (ED.tool === 'add' ? '在圖上拖出新框的範圍。' : '點一個框來修改，或按「新增標籤」在圖上拖出新框。') + '</p>') +
      '<div class="ed-row"><button class="btn" data-ed="save"' + (ED.dirty ? '' : ' disabled') + '>儲存到雲端</button><button class="btn ghost" data-ed="undo"' + (ED.dirty ? '' : ' disabled') + '>放棄修改</button>' + (fixed ? '<button class="btn ghost" data-ed="reset">還原原始標籤</button>' : '') + '</div>' +
      '<datalist id="edUnits">' + ED_OPTS + '</datalist></div>';
  }
  function edChange() { ED.dirty = true; edDraw(); edPanel(); }
  function edAction(a) {
    var m = ED.marks[ED.sel];
    if (a === 'add') ED.tool = ED.tool === 'add' ? null : 'add';
    else if (a === 'at' && m) ED.tool = ED.tool === 'at' ? null : 'at';
    else if (a === 'noat' && m) { m.at = null; ED.dirty = true; }
    else if (a === 'hl' && m) { if (m.hl === false) delete m.hl; else m.hl = false; ED.dirty = true; }
    else if (a.indexOf('t:') === 0 && m) { m.t = a.slice(2); m.tAt = Date.now(); ED.dirty = true; } // 以單字為準：存檔後這個單字每一頁的框都改成這一級（記時間，多頁改過時以最後一次為準）
    else if (a === 'del' && m) { ED.marks.splice(ED.sel, 1); ED.sel = -1; ED.dirty = true; }
    else if (a === 'save') {
      if (ED.marks.some(function (x) { return !U[x.u]; })) { toast('還有框沒指定是哪個構造'); return; }
      HubFix.save(ED.key, ED.marks); ED.dirty = false; ED.key = null; renderAtlas(); return;
    } else if (a === 'undo') { ED.key = null; renderAtlas(); return; }
    else if (a === 'reset') { if (!confirm('還原成原始標籤？雲端上這張圖的校正會被刪除。')) return; HubFix.save(ED.key, null); ED.key = null; renderAtlas(); return; }
    edDraw(); edPanel();
  }
  document.addEventListener('pointerdown', function (e) {
    if (mode !== 'edit' || R.page !== 'atlas') return;
    var plate = e.target.closest && e.target.closest('#plate'); if (!plate) return;
    e.preventDefault();
    var p = edPct(e), h = e.target.closest('[data-eh]'), a = e.target.closest('[data-ea]'), b = e.target.closest('[data-ei]');
    if (ED.tool === 'at' && ED.marks[ED.sel]) { ED.marks[ED.sel].at = [r2(p[0]), r2(p[1])]; ED.tool = null; edChange(); return; }
    if (ED.tool === 'add') { ED.marks.push({ u: '', box: [r2(p[0]), r2(p[1]), 0, 0], at: null }); ED.sel = ED.marks.length - 1; ED.drag = { kind: 'new', i: ED.sel, p: p }; }
    else if (h) ED.drag = { kind: 'size', i: +h.dataset.eh, p: p, box: ED.marks[+h.dataset.eh].box.slice() };
    else if (a) { ED.sel = +a.dataset.ea; ED.drag = { kind: 'at', i: ED.sel }; }
    else if (b) { ED.sel = +b.dataset.ei; ED.drag = { kind: 'move', i: ED.sel, p: p, box: ED.marks[ED.sel].box.slice() }; }
    else ED.sel = -1;
    try { plate.setPointerCapture(e.pointerId); } catch (x) {}
    edDraw(); edPanel();
  });
  document.addEventListener('pointermove', function (e) {
    var d = ED.drag; if (!d || mode !== 'edit') return;
    var p = edPct(e), m = ED.marks[d.i]; if (!m) return;
    if (d.kind === 'move') m.box = [r2(Math.max(0, Math.min(100 - d.box[2], d.box[0] + p[0] - d.p[0]))), r2(Math.max(0, Math.min(100 - d.box[3], d.box[1] + p[1] - d.p[1]))), d.box[2], d.box[3]];
    else if (d.kind === 'size') m.box = [d.box[0], d.box[1], r2(Math.min(100 - d.box[0], Math.max(0.8, d.box[2] + p[0] - d.p[0]))), r2(Math.min(100 - d.box[1], Math.max(0.8, d.box[3] + p[1] - d.p[1])))]; // 不超出圖（B3-12）
    else if (d.kind === 'new') m.box = [r2(Math.min(p[0], d.p[0])), r2(Math.min(p[1], d.p[1])), r2(Math.abs(p[0] - d.p[0])), r2(Math.abs(p[1] - d.p[1]))];
    else if (d.kind === 'at') m.at = [r2(p[0]), r2(p[1])];
    d.moved = true; ED.dirty = true; edDraw();
  });
  document.addEventListener('pointerup', function () {
    var d = ED.drag; if (!d) return; ED.drag = null;
    if (d.kind === 'new') { var m = ED.marks[d.i]; ED.tool = null; if (m.box[2] < 0.8 || m.box[3] < 0.8) { ED.marks.splice(d.i, 1); ED.sel = -1; } }
    edDraw(); edPanel();
    if (d.kind === 'new' && ED.sel >= 0) { var inp = $('#edUnit'); if (inp) inp.focus(); }
  });

  // ---------- review (FSRS over units, on the figure) ----------
  var RV = { cur: null, flipped: false, only: null, n: 0, gap: {} }, pendingDrill = null;
  function today() { var d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
  // 圖版標題常直接含答案（例：「提睪肌起源」），翻面前把這個單元的中英文名換成底線
  function maskName(t, u) { // 英文標題大小寫不一（Testis／testis），別名在括號裡：由長到短、不分大小寫遮掉
    var base = u.en.replace(/\s*\(.*?\)\s*/g, ' ').trim();
    var core = base.replace(/\s+(muscles?|bones?|glands?|nerves?|arter(y|ies)|veins?|ligaments?)$/i, ''); // 「origin of the cremaster」也要遮
    [u.zh, u.zh.replace(/（.*?）|\(.*?\)/g, '').trim(), u.en, base, core.length > 3 ? core : ''].concat(aliases(u), (u.zh.match(/（([^）]+)）/g) || []).map(function (x) { return x.slice(1, -1); })).filter(function (x) { return x && x.length > 1; }).sort(function (a, b) { return b.length - a.length; }).forEach(function (x) { t = t.replace(new RegExp(x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), '＿＿'); });
    return t;
  }
  function interleave(ks) { var by = {}, order = []; ks.forEach(function (k) { var f = U[k].apps[0].fig; if (!by[f]) { by[f] = []; order.push(f); } by[f].push(k); }); var out = []; for (var i = 0; out.length < ks.length; i++) order.forEach(function (f) { if (by[f][i]) out.push(by[f][i]); }); return out; }
  function reviewQueue(countOnly) {
    var now = Date.now(), due = [], fresh = [];
    rvUnits().forEach(function (k) {
      var f = (Store.mem.units[k] || {}).fsrs;
      if (f) { if (f.due <= now) due.push(k); } else fresh.push(k);
    });
    due.sort(function (a, b) { return Store.mem.units[a].fsrs.due - Store.mem.units[b].fsrs.due; });
    var pri = { key: 0, note: 1, base: 2 };
    fresh.sort(function (a, b) { return (U[b].exam - U[a].exam) || (pri[U[a].tier] - pri[U[b].tier]) || FIG_ORDER.indexOf(U[a].apps[0].fig) - FIG_ORDER.indexOf(U[b].apps[0].fig); });
    var intro = Store.mem.prefs.introduced[today()] || 0;
    var left = Math.max(0, newPerDay() - intro);
    if (countOnly) return { due: due.length, fresh: Math.min(left, fresh.length) };
    var all = due.concat(interleave(fresh.slice(0, left))); // 先依重點挑出今天的新卡，再只調整出卡順序
    // 剛按「忘了」的卡至少隔 4 張再出，否則只是在考剛看過的短期記憶
    var ready = all.filter(function (k) { return !(k in RV.gap) || RV.n - RV.gap[k] >= 4; });
    return ready.length ? ready.concat(all.filter(function (k) { return ready.indexOf(k) < 0; })) : all;
  }
  // 有考試日期時，每日新單元依首頁的考試計畫（shared/plan.js 提供 window.HUB_PLAN）
  function plan() { return window.HUB_PLAN ? window.HUB_PLAN() : null; }
  function newPerDay(p) { p = p === undefined ? plan() : p; return p && p.newPerDay != null ? p.newPerDay : (Store.mem.prefs.newPerDay || 20); }
  function renderReview() {
    $('#main').className = 'page'; $('#rail').hidden = true; $('#stage').hidden = true; $('#ins').hidden = true; $('#work').hidden = false;
    var w = $('#work'); w.className = 'panel work';
    var pl = plan();
    if (RV.only && !bestMark(RV.only)) RV.only = null; // 圖上沒有框的構造出不了圖卡（B3-03）
    var q = RV.only ? [RV.only] : reviewQueue();
    var cnt = reviewQueue(true);
    if (!RV.cur || q.indexOf(RV.cur) < 0) { RV.cur = q[0] || null; RV.flipped = false; }
    zhReset();
    var head = '<div class="work-head"><h1>' + (RV.only ? '單一構造複習' : '今日複習') + '</h1><div class="stats"><div class="stat"><b>' + cnt.due + '</b><span>到期</span></div><div class="stat"><b>' + cnt.fresh + '</b><span>今日新構造</span></div><div class="stat"><b>' + rvUnits().filter(function (k) { return (Store.mem.units[k] || {}).fsrs; }).length + '/' + rvUnits().length + '</b><span>已學構造</span></div></div><span style="margin-left:auto"></span>' + (pl ? '<span class="muted" style="font-size:13px">' + (pl.days ? '依考試計畫：距考試 ' + pl.days + ' 天，' + (pl.todo ? '今天還要新學 ' + pl.todo + ' 個' : pl.unlearned ? '今天的新構造學完了' : '全部都學過了') : '今天考試：只複習，不學新的') + '</span>' : '<label class="muted" style="font-size:13px">每日新構造 <select id="npd" class="field" style="min-height:44px;width:auto;padding:0 8px">' + [10, 20, 30, 50].map(function (n) { return '<option' + (n === Store.mem.prefs.newPerDay ? ' selected' : '') + '>' + n + '</option>'; }).join('') + '</select></label>') + '</div>';
    if (!RV.cur) {
      w.innerHTML = head + '<div class="work-body"><div class="empty"><div><strong>今天的複習做完了</strong>可以去圖譜用「遮字自測」多練幾張圖，或明天再來。</div></div></div><div class="work-foot"><a class="btn ghost" href="#atlas">回圖譜</a></div>';
      return;
    }
    var k = RV.cur, u = U[k], bm = bestMark(k), v = bm.v;
    var f = (Store.mem.units[k] || {}).fsrs, now = Date.now();
    var cover = {}; cover[k] = 1;
    var ans = RV.flipped ? '<div class="answer"><h2 lang="en">' + esc(enName(u)) + '</h2><div>' + zhv(k, 'span', 1) + '</div><p class="big" style="margin-top:12px">' + enZh(u.content.fnMainEn, u.content.fnMain) + '</p>' + (u.content.exam[0] ? '<p><span class="tag ' + u.content.exam[0][0] + '">' + TAGS[u.content.exam[0][0]] + '</span>' + enZh((u.content.examEn || [])[0], u.content.exam[0][1]) + '</p>' : '') + '<a class="rel" href="#unit/' + k + '"><em>構造</em>看完整內容</a></div>'
      : '<div class="answer"><p class="qstem">圖上深色框住的是什麼構造？</p><p class="muted">先在心裡說出英文與中文名稱，再翻面。</p><p class="muted mono" style="font-size:12px">' + esc(maskName(figEn(FIGS[v.fig]), u)) + (FIGS[v.fig].en ? '<br>' + esc(maskName(FIGS[v.fig].title, u)) : '') + '</p></div>';
    var foot = RV.flipped ? '<div class="rate">' + [[1, '忘了'], [2, '困難'], [3, '記得'], [4, '很熟']].map(function (r) {
      var nx = fsrs(f, r[0], now).due - now;
      return '<button class="r' + r[0] + '" data-rate="' + r[0] + '">' + r[1] + ' <kbd>' + r[0] + '</kbd><small>' + ivl(nx) + '</small></button>';
    }).join('') + '</div>' : '<button class="btn" data-flip="1" style="min-width:200px">翻面 <kbd>Space</kbd></button>' + (f ? '' : '<span class="muted" style="font-size:13px">新構造</span>');
    w.innerHTML = head + '<div class="work-body"><div class="card-stage">' + qimgHtml(v, bm.m, 'rvov', '複習圖片') + ans + '</div></div><div class="work-foot">' + foot + '</div>';
    var ov = $('#rvov');
    drawMarks(ov, v, k, { coverAll: RV.flipped ? false : cover, blind: !RV.flipped, noQ: true, noSpot: true, hideOthers: true, id: 'rv' });
  }
  function rate(r) {
    var k = RV.cur; if (!k || !RV.flipped) return;
    var s = Store.u(k);
    if (!s.fsrs) Store.mem.prefs.introduced[today()] = (Store.mem.prefs.introduced[today()] || 0) + 1;
    s.fsrs = fsrs(s.fsrs, r, Date.now());
    RV.n++; if (r === 1) RV.gap[k] = RV.n; else delete RV.gap[k];
    if (r === 1) markWrong(k, '複習忘了'); else if (r >= 3) markRight(k);
    Store.save(); navBadges();
    if (RV.only) { RV.only = null; toast('已記錄，回到今日複習'); }
    RV.cur = null; RV.flipped = false;
    renderReview();
  }

  // ---------- mistakes ----------
  // ---------- 對照表（遮格自測）：神經的腦神經／顱孔、小腦腳這類「多欄對照」最有效率的學法是整列整欄遮起來回想 ----------
  var TB = { i: 0, hide: null, shown: {} };
  // 版面（使用者 2026-12-13：軀幹、頭部那些 5 欄長文字的表只剩一小格能看）：標題列放大段分頁＋上一張／下一張，
  // 下面小分組、標題＋遮欄、一行說明之後就是表格；表格不自己捲，整個內容區（≥1024）或整頁（≤1023）一起捲，表頭黏在上緣。
  function renderTables() {
    $('#main').className = 'page'; $('#rail').hidden = true; $('#stage').hidden = true; $('#ins').hidden = true; $('#work').hidden = false;
    var w = $('#work'); w.className = 'panel work';
    var t = TABLES[TB.i] || TABLES[0];
    // 同一張表重畫（點開格子、切遮欄、打亂）保留內容區捲動位置；換表回到頂端。只沿用對照表自己的內容區，從別頁進來不沿用
    var old = $('#work .work-body.tb-body'), keepY = old && TB.drawn === TB.i ? old.scrollTop : 0;
    var rows = TB.order ? TB.order.map(function (i) { return t.rows[i]; }) : t.rows;
    var stack = t.cols.length >= 3; // 手機（≤640）3 欄以上改直排：每列一塊，格子左邊小字欄名
    var cell = function (r, c, txt) {
      var hidden = TB.hide === c && c > 0 && !TB.shown[r + ':' + c], th = stack ? ' data-th="' + esc(t.cols[c]) + '"' : '';
      return '<td' + th + (hidden ? ' class="tb-hide"><button class="tb-cell" data-tbcell="' + r + ':' + c + '" aria-label="翻開這格">？</button>' : lgEn(txt) + '>' + esc(txt)) + '</td>';
    };
    // 第 2 欄起的表頭可以點：點一下遮那一欄、再點一下取消（第 1 欄是列名，不可遮）
    var head = function (c, i) {
      if (!i) return '<th' + lgEn(c) + '>' + esc(c) + '</th>';
      var on = TB.hide === i;
      return '<th><button class="tb-th" data-tbhide="' + i + '" aria-pressed="' + on + '" title="' + (on ? '取消遮住這一欄' : '遮住這一欄') + '"' + lgEn(c) + '>' + esc(c) + '</button></th>';
    };
    var note = t.note ? '<p class="tb-note">' + esc(t.note) + '</p>' : '';
    w.innerHTML = '<div class="work-head tb-head"><h1>對照表</h1>' + tbHead(t) + '</div><div class="work-body tb-body">' +
      tbNav(t) +
      '<div class="tb-bar">' + (t.short ? '<h2 class="tb-title">' + esc(t.title) + '</h2>' : note) + // 沒有另外的表名（按鈕上就是全名）時，說明接在這一列左邊，不多佔一列
      '<div class="tb-hides"><span class="muted" style="font-size:13px">遮住：</span><button class="chip" data-tbhide="" aria-pressed="' + (TB.hide == null) + '">不遮</button>' + '<button class="chip" data-tbshuf="1" aria-pressed="' + !!TB.order + '">打亂列順序</button>' +
      t.cols.slice(1).map(function (c, i) { return '<button class="chip" data-tbhide="' + (i + 1) + '" aria-pressed="' + (TB.hide === i + 1) + '">' + esc(c) + '</button>'; }).join('') + '</div></div>' +
      (t.short ? note : '') +
      '<div class="tb-wrap"><table class="tb' + (stack ? ' tb-stack' : '') + '"><thead><tr>' + t.cols.map(head).join('') + '</tr></thead><tbody>' +
      rows.map(function (row, r) { return '<tr>' + row.map(function (txt, c) { return cell(r, c, txt); }).join('') + '</tr>'; }).join('') + '</tbody></table></div></div>';
    TB.drawn = TB.i;
    tbFit();
    var wb = $('#work .work-body'); if (wb) wb.scrollTop = keepY;
  }
  // 欄寬交給瀏覽器依內容長度分配；>640 時第一欄（列名）比其他欄長、分到超過表格寬 30% 才把它固定在 30%。
  // 手機不限：直排的表沒有欄寬，2 欄的表（像「吸氣肌與呼氣肌」右欄很短）讓列名多佔一點反而好讀
  function tbFit() {
    var tb = $('#work table.tb'); if (!tb) return;
    tb.classList.remove('tb-cap');
    if (matchMedia('(max-width:640px)').matches || getComputedStyle(tb).display !== 'table') return;
    var th = tb.rows[0].cells[0];
    if (th.getBoundingClientRect().width > tb.getBoundingClientRect().width * 0.3) tb.classList.add('tb-cap');
  }
  var tbFitT; window.addEventListener('resize', function () { clearTimeout(tbFitT); tbFitT = setTimeout(function () { if (R.page === 'tables') tbFit(); }, 120); }); // iPad 轉向、視窗縮放
  // 對照表分兩層（使用者 2026-12-05：30 個按鈕平鋪太亂）：標題列是講義大段的分頁，內容區最上面是目前大段的小分組（各組接續排成一段，放不下才換行）；
  // 順序＝學習順序，上一張／下一張跨組接續。分組寫在 scripts/table_groups.json（assemble.py 套用成 t.group／t.sub／t.short）；沒分組的單元照舊平鋪。
  function tbGroups() {
    var gs = [];
    TABLES.forEach(function (x, i) {
      var g = gs[gs.length - 1];
      if (!g || g.name !== x.group) gs.push(g = { name: x.group, first: i, subs: [] });
      var s = g.subs[g.subs.length - 1];
      if (!s || s.name !== x.sub) g.subs.push(s = { name: x.sub, items: [] });
      s.items.push(i);
    });
    return gs;
  }
  function tbChip(x, i) { return '<button class="chip" data-tbi="' + i + '" aria-pressed="' + (i === TB.i) + '"' + (x.short ? ' title="' + esc(x.title) + '"' : '') + '>' + esc(x.short || x.title) + '</button>'; }
  // 標題列：大段分頁（>640）、下拉選單（手機）、上一張／下一張
  function tbHead(t) {
    if (!t.group) return '';
    var gs = tbGroups(), n = TABLES.length;
    var step = function (d, lab, sym) { var j = TB.i + d; return '<button class="btn ghost tb-step" data-tbi="' + j + '"' + (j < 0 || j >= n ? ' disabled' : '') + ' aria-label="' + lab + '">' + sym + '</button>'; };
    return '<div class="seg tb-groups" role="group" aria-label="對照表大分類">' +
      gs.map(function (g) { var c = g.subs.reduce(function (a, s) { return a + s.items.length; }, 0); return '<button data-tbi="' + g.first + '" aria-pressed="' + (g.name === t.group) + '">' + esc(g.name) + '<span class="mono">' + c + '</span></button>'; }).join('') + '</div>' +
      '<select class="field tb-pick" aria-label="選對照表">' + gs.map(function (g) { return g.subs.map(function (s) { return '<optgroup label="' + esc(g.name + '｜' + s.name) + '">' + s.items.map(function (i) { return '<option value="' + i + '"' + (i === TB.i ? ' selected' : '') + '>' + esc(TABLES[i].short || TABLES[i].title) + '</option>'; }).join('') + '</optgroup>'; }).join(''); }).join('') + '</select>' +
      '<div class="tb-pager">' + step(-1, '上一張', '‹') + '<span class="mono">' + (TB.i + 1) + ' / ' + n + '</span>' + step(1, '下一張', '›') + '</div>';
  }
  // 內容區最上面：目前大段的小分組（組名＋該組按鈕）；沒分組的單元平鋪全部
  function tbNav(t) {
    if (!t.group) return '<div class="rowline">' + TABLES.map(tbChip).join('') + '</div>';
    var cur = tbGroups().filter(function (g) { return g.name === t.group; })[0];
    return '<div class="tb-subs">' + cur.subs.map(function (s) { return '<div class="tb-sg"><span class="tb-sub-l">' + esc(s.name) + '</span>' + s.items.map(function (i) { return tbChip(TABLES[i], i); }).join('') + '</div>'; }).join('') + '</div>';
  }
  document.addEventListener('change', function (e) { // 手機：分組按鈕太佔高度，改用下拉選單（optgroup＝大段｜小分組）
    if (!e.target.classList.contains('tb-pick')) return;
    TB.i = +e.target.value; TB.hide = null; TB.shown = {}; TB.order = null; renderTables();
  });
  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-tbi],[data-tbhide],[data-tbcell],[data-tbshuf]'); if (!el) return;
    if (el.dataset.tbshuf) { var ix = (TABLES[TB.i] || TABLES[0]).rows.map(function (_, i) { return i; }), o = ix; if (TB.order) o = null; else if (ix.length > 1) { do { o = shuffle(ix); } while (o.join() === ix.join()); } TB.order = o; TB.shown = {}; }
    else if (el.dataset.tbi != null) { TB.i = +el.dataset.tbi; TB.hide = null; TB.shown = {}; TB.order = null; }
    else if (el.dataset.tbhide != null) { var h = el.dataset.tbhide === '' ? null : +el.dataset.tbhide; TB.hide = TB.hide === h ? null : h; TB.shown = {}; } // 同一欄（表頭或按鈕）再點一次＝取消遮住
    else TB.shown[el.dataset.tbcell] = 1;
    renderTables();
  });

  // ---------- 錯題本：依測驗／答錯的題目／弱點單元三個分頁（使用者 2026-12-03），都能用公母、標示等級篩選 ----------
  var MK = { view: 'sess', sex: 'all', tier: tierSet(), open: {}, firstOpen: true };
  try { var mkv = localStorage.getItem('vr_mk_view'); if (['sess', 'qs', 'units'].indexOf(mkv) >= 0) MK.view = mkv; } catch (e) {}
  var MODE_ZH = { drill: '刷題', t10: '10 分鐘測驗', t30: '30 分鐘測驗', paper: '考古卷', fill: '填圖卷', old: '較早的練習' };
  function qUnit(q) { return q && (q.units || []).filter(function (k) { return U[k]; })[0]; }
  // 篩選用的分類：題目看它主要考的構造（q.units 第一個）的標示等級，公母先看題目自己標的
  function mkMeta(x) {
    if (x.unit) return { k: x.unit };
    if (x.s) return { k: x.s.split('|')[2] };
    var q = QBY[x.q]; return { k: qUnit(q), sex: q && q.sex };
  }
  function mkOk(m, sex, tier) {
    sex = sex || MK.sex; tier = tier || MK.tier;
    var u = U[m.k];
    if (sex !== 'all' && (m.sex || (u && u.sex)) !== sex) return false;
    if (!tierPass(tier, u && u.tier)) return false;
    return true;
  }
  function mkChips(items) {
    var ms = items.map(mkMeta), cnt = function (sx, tr) { return ms.filter(function (m) { return mkOk(m, sx, tr); }).length; };
    var sexRow = META.quizGroups === false ? '' : '<div class="filter" role="group" aria-label="' + GROUP_WORD + '">' + [['all', GROUP_WORD === '公母' ? '公母都看' : '全部分區']].concat(GROUPS).map(function (g) { return '<button class="chip" data-mksex="' + esc(g[0]) + '" aria-pressed="' + (MK.sex === g[0]) + '">' + esc(g[1]) + '<span class="mono">' + cnt(g[0], MK.tier) + '</span></button>'; }).join('') + '</div>';
    var tierRow = '<div class="filter" role="group" aria-label="標示等級（可多選）">' + tierChips('mktier', MK.tier, function (t) { var o = {}; o[t] = 1; return cnt(MK.sex, o); }) + '</div>';
    return '<div class="mk-filters">' + sexRow + tierRow + '</div>';
  }
  function tierTag(k) { var u = U[k]; return u && TIER[u.tier] ? '<span class="mk-tier"><span class="sw t-' + u.tier + '"></span>' + esc(TIER[u.tier].label) + '</span>' : ''; }
  function sexTag(m) { var g = GROUPS.filter(function (x) { return x[0] === (m.sex || (U[m.k] || {}).sex); })[0]; return g && META.quizGroups !== false ? '<span class="mk-tier">' + esc(g[1]) + '</span>' : ''; }
  function hm(t) { var d = new Date(t); return d.getHours() + ':' + ('0' + d.getMinutes()).slice(-2); }
  function dayLabel(t) {
    var d = new Date(t), z = new Date(); z.setHours(0, 0, 0, 0);
    var diff = Math.round((z - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5);
    return (diff === 0 ? '今天 ' : diff === 1 ? '昨天 ' : '') + (d.getMonth() + 1) + '/' + d.getDate() + '（' + '日一二三四五六'[d.getDay()] + '）';
  }
  function sessTitle(s) { return (s.k === 'spot' && s.m !== 'fill' ? '圖上指認・' : '') + (s.m === 'paper' ? '考古卷 ' + s.sc : (MODE_ZH[s.m] || s.m)); }
  // 這個功能上線前的作答（只存在這台裝置的 attempts）：依作答時間每隔 30 分鐘以上切成一次，沒有模式資訊
  function oldSessions() {
    var cut = Store.mem.sessSince || Infinity, out = [], cur = null;
    (Store.mem.attempts || []).filter(function (a) { return a && +a.ts < cut && QBY[a.qid]; }).sort(function (a, b) { return a.ts - b.ts; }).forEach(function (a) {
      if (!cur || a.ts - cur.t1 > SESS_GAP) { cur = { id: 'old-' + a.ts, k: 'quiz', m: 'old', sc: '依作答時間自動分段', t0: a.ts, t1: a.ts, n: 0, ok: 0, it: [] }; out.push(cur); }
      cur.t1 = a.ts; cur.n++;
      if (a.ok) cur.ok++; else if (!cur.it.some(function (x) { return x.q === a.qid; })) cur.it.push({ q: a.qid });
    });
    return out;
  }
  function allSessions() { return (Store.mem.sessions || []).filter(function (s) { return s.n > 0; }).concat(oldSessions()).sort(function (a, b) { return b.t0 - a.t0; }); }
  function sessAny(id) { return allSessions().filter(function (s) { return s.id === id; })[0]; }
  function mzRow(s, x, i) {
    var m = mkMeta(x), tag = '<span class="tag past">' + (x.sk ? '未作答' : '答錯') + '</span>', txt, st = '';
    if (x.s) {
      var k = m.k, w = Store.mem.units[k];
      txt = '<span lang="en">' + esc(U[k] ? spotName(k) : k) + '</span>' + (U[k] ? zhv(k) : '');
      st = w && w.weak ? '<span class="mk-st no">仍是弱點</span>' : '<span class="mk-st ok">已不是弱點</span>';
    } else {
      var q = QBY[x.q], qw = Store.mem.qwrong[x.q];
      txt = (q.examRef ? esc(q.examRef) + '　' : '') + '<span lang="en">' + esc(q.q.length > 160 ? q.q.slice(0, 160) + '…' : q.q) + '</span>';
      st = qw && qw.n > 0 ? '<span class="mk-st no">還沒改正</span>' : '<span class="mk-st ok">已改正</span>';
    }
    return '<details class="tmiss mz" data-mz="' + esc(s.id) + '~' + i + '"><summary>' + tag + txt + '<span class="mk-tags">' + st + sexTag(m) + tierTag(m.k) + '</span></summary><div class="tmiss-b"></div></details>';
  }
  var MZN = 0;
  function mzFill(d) {
    var b = d.querySelector('.tmiss-b'); if (!b || b.childElementCount) return;
    var p = d.dataset.mz.split('~'), s = sessAny(p[0]), x = s && s.it[+p[1]]; if (!x) return;
    var id = 'mz' + (++MZN), v, k, html;
    if (x.s) {
      var f = x.s.split('|'); k = f[2]; v = VIEW[f[0] + '|' + f[1]];
      var mk = v && v.marks.filter(function (m) { return m.u === k; })[0];
      if (!mk || !U[k]) { b.innerHTML = '<p class="muted">這個標籤已不在目前的圖上。</p>'; return; }
      html = '<p class="muted">' + esc(figEn(FIGS[f[0]]) + '｜' + vEn(v)) + (x.sk ? '' : '　你的答案：' + esc(x.p ? (U[x.p] ? spotName(x.p) : x.p) : (x.a || ''))) + '</p>' + qimgHtml(v, mk, id, '指認圖片') +
        '<div class="chiprow"><a class="rel" href="#unit/' + k + '"><em>構造</em><span lang="en">' + esc(enName(U[k])) + '</span>' + zhv(k) + '</a></div>';
    } else {
      var q = QBY[x.q], a = { ok: false, text: '', picks: [], pick: -1, hits: [] };
      if (!x.sk) { if (typeof x.a === 'number') a.pick = x.a; else if (Array.isArray(x.a)) a.picks = x.a; else if (typeof x.a === 'string') a.text = x.a; }
      k = q.target; v = k && q.fig && VIEW[q.fig + '|' + q.view];
      html = '<div class="ss-acts"><button class="btn ghost" data-redo1="' + esc(q.id) + '">重做這題</button></div>' + quizInput(q, a, x.o) + quizFeedback(q, a, true, x.o) + (v ? qimgHtml(v, v.marks.filter(function (m) { return m.u === k; })[0], id, '題目圖片') : '');
    }
    b.innerHTML = html;
    var sv = document.getElementById(id); if (sv && v) drawMarks(sv, v, k, { noQ: true, noSpot: true, id: id });
  }
  document.addEventListener('toggle', function (e) {
    var d = e.target; if (!d || !d.dataset) return;
    if (d.dataset.mz && d.open) mzFill(d);
    if (d.dataset.sess) MK.open[d.dataset.sess] = d.open;
  }, true);
  function sessHtml(s) {
    var its = s.it.map(function (x, i) { return [x, i]; }).filter(function (p) { return p[0].s || QBY[p[0].q]; });
    var shown = its.filter(function (p) { return mkOk(mkMeta(p[0])); });
    var wrong = s.it.filter(function (x) { return !x.sk; }).length, sk = s.it.length - wrong, filt = MK.sex !== 'all' || !tierAllOn(MK.tier);
    var meta = hm(s.t0) + (s.t1 - s.t0 > 60000 ? '–' + hm(s.t1) : '') + ' · 答對 ' + s.ok + '/' + s.n + '（' + Math.round(s.ok / s.n * 100) + '%）' + (s.tot ? ' · 共 ' + s.tot + ' 題' : '') + (sk ? ' · 未作答 ' + sk : '') + (s.quit ? ' · 中途離開' : '');
    var open = MK.open[s.id] != null ? MK.open[s.id] : false;
    return '<details class="sess" data-sess="' + esc(s.id) + '"' + (open ? ' open' : '') + '><summary><span class="ss-t"><b>' + esc(sessTitle(s)) + '</b>' + (s.m === 'paper' ? '' : '<span class="ss-sc">' + esc(s.sc || '') + '</span>') + '</span><span class="ss-m">' + meta + '</span><span class="ss-w' + (shown.length ? '' : ' zero') + '">' + (filt ? '符合 ' + shown.length : (wrong ? '錯 ' + wrong : '全對')) + '</span></summary>' +
      '<div class="ss-b">' + (shown.length ? '<div class="ss-acts"><button class="btn" data-sredo="' + esc(s.id) + '">重做這次的錯題（' + shown.length + '）</button></div>' + shown.map(function (p) { return mzRow(s, p[0], p[1]); }).join('')
        : '<p class="muted">' + (its.length ? '這次的錯題沒有符合篩選的。' : '這次全部答對。') + '</p>') + '</div></details>';
  }
  function mkSessView() {
    var ss = allSessions(), items = [];
    ss.forEach(function (s) { s.it.forEach(function (x) { if (x.s || QBY[x.q]) items.push(x); }); });
    var filt = MK.sex !== 'all' || !tierAllOn(MK.tier);
    var list = filt ? ss.filter(function (s) { return s.it.some(function (x) { return (x.s || QBY[x.q]) && mkOk(mkMeta(x)); }); }) : ss;
    if (MK.firstOpen) { MK.firstOpen = false; var f0 = ss.filter(function (s) { return s.it.length; })[0]; if (f0 && MK.open[f0.id] == null) MK.open[f0.id] = true; } // 進來時展開最近一次有錯題的
    var out = '', day = '';
    list.forEach(function (s) { var d = dayLabel(s.t0); if (d !== day) { day = d; out += '<h2 class="mk-day">' + esc(d) + '</h2>'; } out += sessHtml(s); });
    return mkChips(items) + (ss.length ? (list.length ? out : '<p class="muted">沒有符合篩選的測驗。</p>') : '<p class="muted">還沒有測驗紀錄。在「刷題」作答後，每一次都會列在這裡。</p>');
  }
  function mkQsView() {
    var qs = openWrong().sort(function (a, b) { return (Store.mem.qwrong[b].ts || 0) - (Store.mem.qwrong[a].ts || 0); });
    var shown = qs.filter(function (id) { return mkOk(mkMeta({ q: id })); });
    return mkChips(qs.map(function (id) { return { q: id }; })) +
      (shown.length ? '<div class="ss-acts"><button class="btn" data-redo="">全部重做（' + shown.length + '）</button></div><div class="list">' + shown.map(function (id) {
        var q = QBY[id], m = mkMeta({ q: id });
        return '<div class="item"><div><h3 style="font:500 15px var(--f-body)">' + (q.examRef ? '<span class="tag past">' + esc(q.examRef) + '</span>' : '') + esc(q.q.length > 140 ? q.q.slice(0, 140) + '…' : q.q) + '</h3></div><div class="acts"><button class="btn" data-redo="' + esc(id) + '">重做</button></div><p>錯 ' + Store.mem.qwrong[id].n + ' 次 · ' + dayLabel(Store.mem.qwrong[id].ts || Date.now()) + '<span class="mk-tags">' + sexTag(m) + tierTag(m.k) + '</span></p></div>';
      }).join('') + '</div>' : '<p class="muted">' + (qs.length ? '沒有符合篩選的題目。' : '沒有答錯還沒改正的題目。') + '</p>');
  }
  function mkUnitsView() {
    var ws = weakUnits().sort(function (a, b) { return (Store.mem.units[b].wrong || 0) - (Store.mem.units[a].wrong || 0); });
    var shown = ws.filter(function (k) { return mkOk({ k: k }); });
    return mkChips(ws.map(function (k) { return { unit: k }; })) + '<p class="muted" style="margin:0;font-size:13px">答對兩次、而且兩次相隔 30 分鐘以上，弱點才會移除。</p>' +
      (shown.length ? '<div class="list">' + shown.map(function (k) {
        var s = Store.mem.units[k];
        return '<div class="item"><div><h3><span lang="en">' + esc(enName(U[k])) + '</span> ' + zhv(k) + '</h3></div><div class="acts"><a class="btn ghost" href="#unit/' + k + '">看構造</a>' + (U[k].content && bestMark(k) ? '<button class="btn" data-drill="' + k + '">複習</button>' : '') + '</div><p>錯 ' + (s.wrong || 0) + ' 次 · 連對 ' + (s.streak || 0) + '/2' + (s.src ? ' · 來源：' + esc(s.src) : '') + '<span class="mk-tags">' + sexTag({ k: k }) + tierTag(k) + '</span></p></div>';
      }).join('') + '</div>' : '<p class="muted">' + (ws.length ? '沒有符合篩選的弱點構造。' : '目前沒有弱點構造。') + '</p>');
  }
  function renderMistakes() {
    $('#main').className = 'page'; $('#rail').hidden = true; $('#stage').hidden = true; $('#ins').hidden = true; $('#work').hidden = false;
    var w = $('#work'); w.className = 'panel work';
    var mig = Store.mem.migrated, nq = openWrong().length, nu = weakUnits().length;
    var tabs = [['sess', '依測驗', '']].concat(QUIZ.length ? [['qs', '答錯的題目', nq]] : [], [['units', '弱點構造', nu]]); // 沒有文字題的單元（骨骼）不畫「答錯的題目」
    if (MK.view === 'qs' && !QUIZ.length) MK.view = 'sess'; // vr_mk_view 各單元共用，別的單元記住的分頁這裡可能沒有
    w.innerHTML = '<div class="work-head wh-mk"><h1>錯題與弱點</h1><div class="tseg mk-seg" role="group" aria-label="錯題本檢視">' + tabs.map(function (t) { return '<button data-mkview="' + t[0] + '" aria-pressed="' + (MK.view === t[0]) + '">' + t[1] + (t[2] !== '' ? ' <span class="mono">' + t[2] + '</span>' : '') + '</button>'; }).join('') + '</div></div><div class="work-body mk-body">' +
      (mig && MK.view === 'units' ? '<div class="explain"><p>已從舊版轉入學習紀錄：' + (+mig.cards || 0) + ' 張卡片的複習排程、' + (+mig.concepts || 0) + ' 個概念，對應到 ' + (+mig.units || 0) + ' 個新版構造。舊資料原樣保留在備份中。</p></div>' : '') +
      (MK.view === 'qs' ? mkQsView() : MK.view === 'units' ? mkUnitsView() : mkSessView()) +
      '</div><div class="work-foot"><a class="btn ghost" href="#' + (META.spot ? 'spot' : 'quiz') + '">去刷題</a><a class="btn ghost" href="#review">去複習</a></div>';
  }
  // 重做：題目放進刷單題的清單（範圍顯示「重做…」），從按的那題開始，做完接著照範圍隨機刷
  function quitOk() { return !testRunning() || confirm('測驗還在進行，去重做會結束這次測驗（記成中途離開）。確定？'); }
  function redoQs(ids, startId, label, its) { // its：錯題本的紀錄項，有記選項順序（o）的照當初的順序與代號出題；後面的蓋前面的
    var qs = ids.map(function (id) { return QBY[id]; }).filter(function (q) { return q && !(PHONE.matches && (q.type === 'sa' || q.type === 'essay')); });
    if (!qs.length) { toast(PHONE.matches ? '這些是簡答／申論題，請在平板或電腦上重做' : '沒有可以重做的題目'); return; }
    if (!quitOk()) return;
    setMode('drill');
    Q.list = qs; Q.i = Math.max(0, qs.map(function (q) { return q.id; }).indexOf(startId)); Q.answered = {}; Q.stale = false; Q.only = label;
    var om = Object.create(null); ORD.set(Q.answered, om);
    (its || []).forEach(function (x) { var q = x && QBY[x.q]; if (q && x.o && qord(q, x.o) === x.o) om[q.id] = x.o.slice(); });
    go('quiz');
  }
  function sessRedo(id) {
    var s = sessAny(id); if (!s) return;
    var its = s.it.filter(function (x) { return (x.s || QBY[x.q]) && mkOk(mkMeta(x)); }), d = new Date(s.t0);
    var label = '重做 ' + (d.getMonth() + 1) + '/' + d.getDate() + ' ' + hm(s.t0) + ' 的錯題';
    if (s.k !== 'spot') { redoQs(its.map(function (x) { return x.q; }), null, label, its); return; }
    var list = its.map(function (x) { var p = x.s.split('|'), v = VIEW[p[0] + '|' + p[1]], m = v && v.marks.filter(function (mm) { return mm.u === p[2]; })[0]; return m && U[p[2]] ? { fig: p[0], view: p[1], u: p[2], box: m.box } : null; }).filter(Boolean);
    if (!list.length) { toast('這次的錯題已不在目前的圖上'); return; }
    if (!quitOk()) return;
    setMode('drill');
    SP.scope = 'rand'; // 重做是一題一題指認：上次停在「填圖卷／整張圖」也要換回來
    SP.list = list; SP.built = true; SP.i = 0; SP.a = null; SP.opts = null; SP.tries = 0; SP.hint = false; SP.ok = SP.n = 0; SP.only = label;
    go('spot');
  }

  // ---------- 速查（手機）：一個單元一張小卡，只放名稱、功能一句話、考點 ----------
  var PK = { q: '', f: 'all' };
  function peekList() {
    var t = PK.q.trim().toLowerCase(), order = { key: 0, note: 1, base: 2 };
    var ks = STUDY_UNITS.filter(function (k) {
      var u = U[k];
      if (PK.f === 'exam' && !u.exam) return false;
      if (PK.f === 'key' && u.tier !== 'key') return false;
      if (PK.f === 'weak' && !(Store.mem.units[k] && Store.mem.units[k].weak)) return false;
      return !t || (u.zh + ' ' + u.en).toLowerCase().indexOf(t) >= 0;
    }).sort(function (a, b) { return order[U[a].tier] - order[U[b].tier] || enName(U[a]).localeCompare(enName(U[b]), 'en'); });
    return '<p class="muted pk-n">' + ks.length + ' 個構造</p>' + (ks.length ? ks.map(function (k) {
      var u = U[k], c = u.content;
      return '<article class="pk ' + tierCls(k) + '"><a class="pk-h" href="#unit/' + k + '"><span class="sw ' + tierCls(k) + '"></span><span class="nm">' + nmHtml(k) + '</span>' + (u.exam ? '<span class="flag">考</span>' : '') + '</a>' +
        '<p class="pk-fn">' + enZh(c.fnMainEn, c.fnMain) + '</p>' + (NOSP && c.facts && c.facts.length ? factsTable(c) : '') + (c.exam.length ? '<ul class="pts plain">' + examLi(c) + '</ul>' : '') + '</article>';
    }).join('') : '<div class="empty"><div><strong>找不到符合的構造</strong>換個關鍵字或篩選。</div></div>');
  }
  function renderPeek() {
    $('#main').className = 'page'; $('#rail').hidden = true; $('#stage').hidden = true; $('#ins').hidden = true; $('#work').hidden = false;
    var w = $('#work'); w.className = 'panel work';
    w.innerHTML = '<div class="work-head"><h1>速查</h1>' + (NOSP ? (TABLES.length ? '<a class="btn ghost spx-go" href="#tables">對照表</a>' : '') : '<a class="btn ghost spx-go" href="#sp">跨物種大表</a>') + (XS_ON ? '<a class="btn ghost spx-go" href="#exam">考古整理</a>' : '') + '<input class="field" id="pkIn" type="search" placeholder="搜尋構造（英文或中文）" autocomplete="off" aria-label="搜尋構造" value="' + esc(PK.q) + '"><div class="wh-opts"><div class="filter" style="padding:0">' +
      [['all', '全部']].concat(HAS_EXAM ? [['exam', '考古']] : [], [['key', KEY_SHORT], ['weak', '弱點']]).map(function (x) { return '<button class="chip" data-pkf="' + x[0] + '" aria-pressed="' + (PK.f === x[0]) + '">' + x[1] + '</button>'; }).join('') + '</div></div></div>' +
      '<div class="work-body" id="pkList">' + peekList() + '</div>';
  }
  document.addEventListener('toggle', function (e) { var d = e.target; if (d.matches && d.matches('details.lp')) HOME.open[d.dataset.br] = d.open; }, true); // 總覽：記住哪些目錄展開，重畫後維持
  document.addEventListener('input', function (e) { if (e.target.dataset && e.target.dataset.pp && SP.paper) { SP.paper.ans[e.target.dataset.pp] = e.target.value; var pf = $('#ppFilled'); if (pf) pf.textContent = $$('[data-pp]').filter(function (x) { return x.value.trim(); }).length + ' / ' + SP.list.length; } });
  document.addEventListener('focusin', function (e) { if (e.target.dataset && e.target.dataset.pp && SP.list[e.target.dataset.pp - 1]) paperDraw(SP.list[e.target.dataset.pp - 1].u); }); // 正在寫的那格在圖上反白
  document.addEventListener('input', function (e) { if (e.target.id === 'pkIn') { PK.q = e.target.value; $('#pkList').innerHTML = peekList(); } });

  // ---------- home ----------
  // 目錄（分組）裡可學的構造，依圖版出現順序；每個構造記第一次出現的圖，供「跳到該分類第一個」
  function branchUnits(br) {
    var out = [], seen = {};
    br.figs.forEach(function (fid) { FIGS[fid].views.forEach(function (v) { v.marks.forEach(function (m) { var u = U[m.u]; if (u.content && !u.generic && u.tier !== 'ref' && !seen[m.u]) { seen[m.u] = 1; out.push({ k: m.u, fig: fid, view: v.id }); } }); }); });
    return out;
  }
  function branchStats(br) {
    var all = branchUnits(br), done = all.filter(function (x) { return (Store.mem.units[x.k] || {}).fsrs; }).length;
    return { all: all.length, done: done };
  }
  // 學習進度：醒目標示／重要單字／一般標註三類，各自的總數、看過數與第一個構造
  var TIER3 = ['key', 'note', 'base'];
  function branchLearn(br) {
    var cat = {}, all = 0, done = 0;
    TIER3.forEach(function (t) { cat[t] = { all: 0, done: 0, first: null }; });
    branchUnits(br).forEach(function (x) {
      var c = cat[U[x.k].tier]; if (!c) return;
      c.all++; all++; if (!c.first) c.first = x;
      if (isSeen(x.k)) { c.done++; done++; }
    });
    return { cat: cat, all: all, done: done };
  }
  var HOME = { mode: 'learn', open: {} }; // 每次打開單元頁預設看學習進度；切換只記在這個分頁
  function learnBar(st) {
    return '<span class="lpbar" role="img" aria-label="' + TIER3.filter(function (t) { return st.cat[t].all; }).map(function (t) { return TIER[t].label + ' ' + st.cat[t].done + '/' + st.cat[t].all; }).join('，') + '">' + TIER3.filter(function (t) { return st.cat[t].all; }).map(function (t) {
      var c = st.cat[t];
      return '<span class="t-' + t + '" style="flex:' + c.all + ' 1 0"><i style="width:' + (c.done / c.all * 100) + '%"></i></span>';
    }).join('') + '</span>';
  }
  function branchLearnHtml(br, id) {
    var st = branchLearn(br);
    return '<details class="item lp" data-br="' + id + '"' + (HOME.open[id] ? ' open' : '') + '><summary><h3 style="font:600 15px var(--f-body)">' + esc(br.label) + '</h3><span class="mono muted" style="font-size:12px">' + st.done + '/' + st.all + '</span>' + learnBar(st) + '</summary>' +
      '<div class="lp-cats">' + TIER3.filter(function (t) { return st.cat[t].all; }).map(function (t) {
        var c = st.cat[t], f = c.first;
        return '<a class="lp-cat t-' + t + '" href="#atlas/' + f.fig + '/' + f.view + '/' + f.k + '" title="跳到這一類的第一個構造"><span class="sw t-' + t + '"></span><span class="nm">' + TIER[t].label + '</span><span class="mono muted">' + c.done + '/' + c.all + '</span><span class="progress"><i style="width:' + (c.done / c.all * 100) + '%"></i></span></a>';
      }).join('') + '<a class="lp-go" href="#atlas/' + br.figs[0] + '">到圖譜看這個目錄 →</a></div></details>';
  }
  function renderHome() {
    $('#main').className = 'page page-home'; $('#rail').hidden = true; $('#stage').hidden = true; $('#ins').hidden = true; $('#work').hidden = false;
    var w = $('#work'); w.className = 'panel work';
    var cnt = reviewQueue(true), ws = weakUnits(), last = Store.mem.prefs.lastAtlas;
    var studied = STUDY_UNITS.filter(function (k) { return (Store.mem.units[k] || {}).fsrs; }).length;
    var cols = D.tree.map(function (sx) {
      return '<section style="min-width:0"><h2 style="font:600 18px var(--f-display);margin:0 0 8px">' + esc(sx.label) + '</h2><div class="list">' + sx.branches.map(function (br, bi) {
        if (HOME.mode === 'learn') return branchLearnHtml(br, D.tree.indexOf(sx) + '-' + bi);
        var st = branchStats(br);
        return '<a class="item" style="text-decoration:none;color:inherit;padding:8px 12px" href="#atlas/' + br.figs[0] + '"><div><h3 style="font:600 15px var(--f-body)">' + esc(br.label) + '</h3></div><span class="mono muted" style="font-size:12px">' + st.done + '/' + st.all + '</span><div class="progress" style="grid-column:1/-1;max-width:none"><i style="width:' + (st.all ? st.done / st.all * 100 : 0) + '%"></i></div></a>';
      }).join('') + '</div></section>';
    }).join('');
    var seenN = STUDY_UNITS.filter(isSeen).length;
    w.innerHTML = '<div class="work-head"><h1>總覽</h1><span class="muted" style="font-size:13px">' + STUDY_UNITS.length + ' 個構造 · ' + Object.keys(FIGS).length + ' 組圖版 · ' + (META.spot ? spotAll().length + ' 個圖上標籤可指認' : QUIZ.length + ' 題') + '</span>' +
      (XS_ON ? '<a class="xp-entry" href="#exam">考古重點整理<span class="mono">' + META.examSummary.items.length + ' 條</span><span aria-hidden="true">→</span></a>' : '') + // 使用者 2026-12-17：整理要有地方直接點進去；手機總覽第一個畫面就看得到
      '<div class="hseg" role="group" aria-label="進度類型">' + [['learn', '學習進度'], ['review', '複習進度']].map(function (x) { return '<button type="button" data-hmode="' + x[0] + '" aria-pressed="' + (HOME.mode === x[0]) + '">' + x[1] + '</button>'; }).join('') + '</div>' +
      '<span class="muted" style="font-size:13px" data-testid="home-progress-sum">' + (HOME.mode === 'learn' ? '已看過 ' + seenN + '/' + STUDY_UNITS.length + '　' + TIER3.filter(function (t) { return STUDY_UNITS.some(function (k) { return U[k].tier === t; }); }).map(function (t) { return '<span class="sw t-' + t + '"></span> ' + TIER[t].label; }).join('　') : '已排入複習 ' + rvUnits().filter(function (k) { return (Store.mem.units[k] || {}).fsrs; }).length + '/' + rvUnits().length) + '</span></div>' +
      '<div class="work-body" style="grid-template-columns:minmax(0,1fr) minmax(0,1fr) minmax(260px,.8fr);align-items:start">' + cols +
      '<div class="explain" style="display:grid;gap:8px;grid-column:1/3;grid-row:2"><b style="font:600 16px var(--f-display)">考古題出現過的構造</b><div class="chiprow">' + Object.keys(U).filter(function (k) { return U[k].exam && U[k].content && !U[k].generic; }).sort(function (a, b) { return enName(U[a]).localeCompare(enName(U[b]), 'en'); }).map(function (k) { return '<a class="rel" href="#unit/' + k + '">' + relNm(k) + '</a>'; }).join('') + '</div></div>' +
      '<section style="display:grid;gap:12px;grid-row:1/3;grid-column:3"><div class="explain" style="display:grid;gap:10px"><b style="font:600 16px var(--f-display)">今天</b><div class="stats"><div class="stat"><b>' + cnt.due + '</b><span>到期複習</span></div><div class="stat"><b>' + cnt.fresh + '</b><span>新構造</span></div><div class="stat"><b>' + studied + '</b><span>已學構造</span></div></div><a class="btn" href="#review">開始複習</a>' + (last ? '<a class="btn ghost" href="#atlas/' + esc(last) + '">回到上次看的圖</a>' : '<a class="btn ghost" href="#atlas/' + (META.startFig || 'm_general_accessory_glands') + '">' + esc(META.startLabel || '從副性腺開始看圖') + '</a>') + '</div>' +
      '<div class="explain" style="display:grid;gap:8px"><b style="font:600 16px var(--f-display)">弱點 ' + ws.length + '</b>' + (ws.length ? ws.slice(0, 5).map(function (k) { return '<a class="rel" href="#unit/' + k + '">' + relNm(k) + '</a>'; }).join('') + '<a href="#mistakes" style="font-size:13px">看全部</a>' : '<span class="muted" style="font-size:13px">還沒有。刷題或複習答錯的構造會出現在這裡。</span>') + '</div>' + ext3dHome() +
      '<div class="muted" style="font-size:12.5px;line-height:1.7">怎麼用：<br>1. 圖譜：點講義圖上的字，看它指的構造和重點說明。<br>2. 遮字自測：把字蓋住，點了再翻開。<br>3. 複習：每天到期的構造會在圖上考你。<br>4. 刷題：' + (META.spot || !QUIZ.length ? '看圖指認（選擇、填空、填圖卷）' : '刷題（選擇、填空等）與看圖指認') + '，答錯會記到弱點。<br><button type="button" class="tour-link" data-tour="all">看一次使用導覽</button></div></section></div>';
  }

  // ---------- render ----------
  function syncInert() {
    var narrow = window.innerWidth < 1024;
    var rail = $('#rail'), ins = $('#ins');
    if (narrow && !document.body.classList.contains('rail-open')) rail.setAttribute('inert', ''); else rail.removeAttribute('inert');
    if (narrow && !document.body.classList.contains('has-sel')) ins.setAttribute('inert', ''); else ins.removeAttribute('inert');
  }
  new MutationObserver(syncInert).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  window.addEventListener('resize', syncInert);
  function render() {
    parseHash();
    zhReset();
    document.body.classList.remove('rail-open');
    if (R.page !== 'atlas') document.body.classList.remove('has-sel');
    if (R.page !== 'review') RV.only = null;
    else if (pendingDrill) { RV.only = pendingDrill; RV.cur = pendingDrill; RV.flipped = false; pendingDrill = null; }
    $('#railBtn').hidden = ['atlas', 'unit'].indexOf(R.page) < 0;
    QQ = null;
    if (R.page !== 'path') prCleanup();
    renderNav();
    ({ home: renderHome, atlas: renderAtlas, unit: renderUnit, sp: renderSpx, quiz: renderQuiz, review: renderReview, mistakes: renderMistakes, tables: renderTables, spot: renderSpot, peek: renderPeek, path: renderPath, exam: renderExam })[R.page]();
    if (R.page !== 'atlas') $('#work').scrollTop = 0;
    if (R.page === 'exam' && R.xs) { var xe = document.getElementById('xp-' + R.xs); if (xe && xe.scrollIntoView) xe.scrollIntoView({ block: 'center' }); }
    if (R.page === 'unit' && R.part) { var pe = document.getElementById('part-' + R.part); if (pe && pe.scrollIntoView) pe.scrollIntoView({ block: 'center' }); }
    syncInert();
    notifySel(); notifyQ();
  }

  // ---------- events ----------
  // 點遮住的中文：只顯示／隱藏中文，不觸發外層的列、連結或按鈕；同一構造在畫面上的中文一起切換
  document.addEventListener('click', function (e) {
    var z = e.target.closest && e.target.closest('.zhv'); if (!z) return;
    e.preventDefault(); e.stopPropagation();
    var k = z.dataset.zk; ZH.open[k] = !ZH.open[k];
    $$('.zhv').forEach(function (x) { if (x.dataset.zk === k) zhSet(x, ZH.open[k]); });
  }, true);
  // 鍵盤：焦點在「中文」上按 Enter／空白鍵＝點一下（b13 D1）；攔在捕獲階段，不觸發外層的列、連結與快捷鍵
  document.addEventListener('keydown', function (e) {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.classList && e.target.classList.contains('zhv')) { e.preventDefault(); e.stopPropagation(); e.target.click(); }
  }, true);
  document.addEventListener('click', function (e) {
    var t = e.target;
    var el;
    if ((el = t.closest('[data-rt]'))) { railTab = el.dataset.rt; if (R.page === 'atlas') renderRail(RAIL_ON, railViewUnits(atlasView())); else renderRail(RAIL_IDX, unitIndexHtml()); return; }
    if ((el = t.closest('#plate .mk'))) {
      // 密集標籤的 44px 熱區會重疊：改選「字框含點擊點」或中心最近的那個
      var pr = $('#plate').getBoundingClientRect(), px = (e.clientX - pr.left) / pr.width * 100, py = (e.clientY - pr.top) / pr.height * 100;
      if (e.clientX || e.clientY) {
        var best = null, bd = 1e9;
        atlasView().marks.forEach(function (m, i) {
          var inBox = px >= m.box[0] && px <= m.box[0] + m.box[2] && py >= m.box[1] && py <= m.box[1] + m.box[3];
          var d = Math.hypot((px - (m.box[0] + m.box[2] / 2)) * pr.width / 100, (py - (m.box[1] + m.box[3] / 2)) * pr.height / 100);
          if (inBox) d = -100 + d / 1000; // 點在字框裡一律選這個字框（B1-04：別的構造的指向點就在旁邊也不能搶走）；字框重疊時取中心較近的
          else if (m.at) { var da = Math.hypot((px - m.at[0]) * pr.width / 100, (py - m.at[1]) * pr.height / 100); if (da < 22) d = Math.min(d, da - 22); }
          if (d < bd) { bd = d; best = i; }
        });
        if (best != null && bd < 40) el = $('#plate .mk[data-i="' + best + '"]') || el;
      }
      var k = el.dataset.unit;
      if (mode === 'cover') revealed[+el.dataset.i] = 1;
      selectUnit(k === R.unit && mode === 'explore' && !el.classList.contains('at') ? null : k);
      return;
    }
    if (t.closest('[data-ext3d-open]')) { openExt3d(); return; }
    if (t.id === 'ext3dDlg') { t.close(); return; } // 點背景關閉（內容區填滿整個視窗，點到 dialog 本身＝點背景）
    if (t.closest('#favBtn')) { favToggle(); return; }
    if ((el = t.closest('[data-pz]'))) { pzBtn(el.dataset.pz); return; }
    if ((el = t.closest('[data-vstep]'))) { stepView(+el.dataset.vstep); return; }
    if (t.closest('[data-big]')) { bigToggle(!BIG); return; }
    if ((el = t.closest('[data-ed]'))) { edAction(el.dataset.ed); return; }
    if ((el = t.closest('[data-mode]'))) { if (mode === 'edit' && ED.dirty && el.dataset.mode !== 'edit' && !confirm('有未儲存的校正，確定離開？')) return; if (el.dataset.mode === 'edit') ED.key = null; mode = el.dataset.mode; revealed = {}; if (mode === 'cover') R.unit = null; renderAtlas(); setHashSilently('atlas/' + R.fig + '/' + R.view); return; }
    if ((el = t.closest('#rail [data-unit]'))) { selectUnit(el.dataset.unit); document.body.classList.remove('rail-open'); return; }
    if ((el = t.closest('#ins [data-facet]'))) { facet = +el.dataset.facet; renderInspector(); return; }
    if ((el = t.closest('#ins .rel[data-unit]'))) { selectRelated(el.dataset.unit); return; }
    if (t.closest('#closeIns')) { selectUnit(null); return; }
    if ((el = t.closest('[data-usex]'))) { unitFilter.sex = el.dataset.usex; renderRail(RAIL_IDX, unitIndexHtml()); return; }
    if ((el = t.closest('[data-utier]'))) { unitFilter.tier = el.dataset.utier; renderRail(RAIL_IDX, unitIndexHtml()); return; }
    if ((el = t.closest('[data-hmode]'))) { HOME.mode = el.dataset.hmode; renderHome(); return; }
    if ((el = t.closest('[data-drill]'))) { pendingDrill = el.dataset.drill; go('review'); return; }
    if ((el = t.closest('[data-pkf]'))) { PK.f = el.dataset.pkf; $$('[data-pkf]').forEach(function (b) { b.setAttribute('aria-pressed', String(b === el)); }); $('#pkList').innerHTML = peekList(); return; }
    if ((el = t.closest('[data-tmode]'))) { if (testRunning() ? !confirm('要放棄進行中的測驗嗎？') : !paperLeave()) return; setMode(el.dataset.tmode); render(); return; }
    if (t.closest('[data-tstart]')) { startTest(R.page); render(); return; }
    if ((el = t.closest('[data-tpaper]'))) { T.paper = el.dataset.tpaper; render(); return; }
    if (t.closest('[data-tfinish]')) { var left = R.page === 'spot' ? SP.list.length - SP.i : Q.list.filter(function (x) { return !graded(x); }).length; if (!left || confirm('還有 ' + left + ' 題沒作答，確定現在交卷？')) finishTest(); return; }
    if (t.closest('[data-tquit]')) { setMode(T.mode); render(); return; }
    if ((el = t.closest('[data-xsum]'))) { openXsum(el.dataset.xsum); return; }
    if ((el = t.closest('[data-xpgo]'))) { var xg = document.getElementById('xpg-' + el.dataset.xpgo); if (xg) { xg.scrollIntoView({ block: 'start' }); var xh = xg.querySelector('h2'); if (xh) xh.focus({ preventScroll: true }); } return; } // 考古整理頁的段落導覽：捲到那段，焦點移到段標題（鍵盤接著往下讀）
    if ((el = t.closest('[data-xsdrill]'))) { var xd = $('#xsumDlg'); if (xd && xd.open) xd.close(); if (testRunning()) return; setMode('drill'); Q.filter = 'xs:' + el.dataset.xsdrill; Q.stale = true; Q.i = 0; Q.answered = {}; go('quiz'); return; }
    if ((el = t.closest('[data-opt]'))) { answerQuiz('mc', +el.dataset.opt); return; }
    if (t.closest('[data-cloze]')) { answerQuiz('cloze'); return; }
    if (t.closest('[data-match]')) { answerQuiz('match'); return; }
    if (t.closest('[data-sa]')) { answerQuiz('sa'); return; }
    if ((el = t.closest('[data-kp]'))) { kpToggle(+el.dataset.kp); return; }
    if (t.closest('[data-self-done]')) { selfConfirm(); return; }
    if ((el = t.closest('[data-self]'))) { selfGrade(el.dataset.self === '1'); return; }
    if ((el = t.closest('[data-qnav]'))) { qStep(+el.dataset.qnav); return; }
    // 舊版用 quizPool() 找這題：延伸題、手機的簡答題不在範圍裡就找不到，結果從隨機一題開始（使用者 2026-12-03 回報）
    if ((el = t.closest('[data-redo]'))) {
      var rl = openWrong().filter(function (id) { return mkOk(mkMeta({ q: id })); }).sort(function (a, b) { return (Store.mem.qwrong[b].ts || 0) - (Store.mem.qwrong[a].ts || 0); });
      redoQs(rl, el.dataset.redo, '重做答錯的題目', [].concat.apply([], allSessions().reverse().map(function (s) { return s.it; }))); return; // 同一題錯過好幾次：照最近一次的選項順序
    }
    if ((el = t.closest('[data-redo1]'))) { var mz = el.closest('[data-mz]').dataset.mz.split('~'), ms = sessAny(mz[0]); redoQs([el.dataset.redo1], el.dataset.redo1, '重做這一題', ms ? [ms.it[+mz[1]]] : null); return; } // 依測驗裡展開的那一題：只重做它
    if ((el = t.closest('[data-sredo]'))) { sessRedo(el.dataset.sredo); return; }
    if ((el = t.closest('[data-mkview]'))) { MK.view = el.dataset.mkview; try { localStorage.setItem('vr_mk_view', MK.view); } catch (e) {} renderMistakes(); $('#work').scrollTop = 0; return; }
    if ((el = t.closest('[data-mksex]'))) { MK.sex = el.dataset.mksex; renderMistakes(); return; }
    if ((el = t.closest('[data-mktier]'))) { if (tierToggle(MK.tier, el.dataset.mktier)) renderMistakes(); return; }
    if ((el = t.closest('[data-note-add]'))) { addNote(el.dataset.noteAdd); return; }
    if (t.closest('[data-flip]')) { RV.flipped = true; markSeen(RV.cur); renderReview(); return; }
    if ((el = t.closest('[data-rate]'))) { rate(+el.dataset.rate); return; }
    if ((el = t.closest('[data-z]'))) { zoomBtn(el.dataset.z); return; }
    if ((el = t.closest('[data-sp-opt]'))) { spotAnswer(null, el.dataset.spOpt); return; }
    if (t.closest('[data-sp-send]')) { spotAnswer($('#spIn').value); return; }
    if (t.closest('[data-sp-hint]')) { SP.hint = true; renderSpot(); return; }
    if (t.closest('[data-sp-go]')) { spotNext(); return; }
    if (t.closest('[data-pp-submit]')) { paperSubmit(); return; }
    if (t.closest('[data-pp-again]')) { spotBuild(); renderSpot(); var f0 = $('[data-pp]'); if (f0 && matchMedia('(pointer:fine)').matches) f0.focus(); return; }
    if (t.closest('[data-pp-peek]')) { SP.paper.peek = !SP.paper.peek; renderSpot(); return; }
    if (t.closest('[data-sp-again]')) { SP.only = null; spotBuild(); renderSpot(); return; }
    if (t.closest('[data-sp-next]')) { var ks = $$('#spView option').map(function (o) { return o.value; }); SP.view = ks[(ks.indexOf(SP.view) + 1) % ks.length]; spotBuild(); renderSpot(); return; }
    if ((el = t.closest('#qimg'))) { openZoom(el); return; }
    if (t.closest('#railBtn,[data-railbtn]')) { document.body.classList.toggle('rail-open'); return; }
    if (document.body.classList.contains('rail-open') && !t.closest('#rail')) document.body.classList.remove('rail-open');
    if (t.closest('#setBtn')) { openSettings(); return; }
  });
  document.addEventListener('change', function (e) {
    if (e.target.id === 'edUnit') { var hit = Object.keys(U).filter(function (k) { return unitLabel(k) === e.target.value || U[k].zh === e.target.value.trim() || U[k].en.toLowerCase() === e.target.value.trim().toLowerCase(); })[0]; if (hit && ED.marks[ED.sel]) { ED.marks[ED.sel].u = hit; edChange(); } else toast('找不到這個構造，請從清單選'); return; }
    if (/^sp(View|Scope|Order|Grp)$/.test(e.target.id)) { // 換出題選單＝重新出題
      if (e.target.value === '__only') return;
      if (!paperLeave()) { renderSpot(); return; } // 填圖卷寫到一半：只問這一次（b14 F9：原本這裡問完，下面換圖、換出題方式又各問一次）。取消：選單畫回原本的值，答案還在 SP.paper.ans
      SP.only = null;
    }
    if (e.target.id === 'spView') { SP.view = e.target.value; spotBuild(); renderSpot(); return; }
    if (e.target.id === 'qScope') { if (e.target.value === '__only') return; Q.only = null; Q.filter = e.target.value; Q.stale = true; Q.i = 0; Q.answered = {}; renderQuiz(); return; } // 換範圍＝重新測，不顯示舊作答
    if (e.target.id === 'spType') { SP.type = e.target.value === 'fill' ? 'fill' : 'mc'; SP.opt = e.target.value === 'mc6' ? 6 : 4; SP.opts = null; SP.tries = 0; renderSpot(); return; } // 已作答的題保留作答（SP.a）：換題型不能把同一題再答一次
    if (e.target.id === 'spScope') { SP.scope = e.target.value; spotBuild(); renderSpot(); return; }
    if (e.target.id === 'spOrder') { SP.order = e.target.value; spotBuild(); renderSpot(); return; }
    if (e.target.id === 'spGrp') { SP.grp = e.target.value; spotBuild(); renderSpot(); return; }
    if (e.target.id === 'npd') { Store.mem.prefs.newPerDay = +e.target.value; Store.mem.prefs.npdTs = Date.now(); Store.save(); RV.cur = null; renderReview(); }
  });
  document.addEventListener('keydown', function (e) {
    if (e.target.id === 'spIn') { if (e.key === 'Enter') { e.preventDefault(); if (!keyGuard(e)) spotAnswer(e.target.value); } else if (e.key === 'Tab' && !SP.hint) { e.preventDefault(); SP.hint = true; var tv = e.target.value; renderSpot(); $('#spIn').value = tv; } return; }
    if (e.target.dataset && e.target.dataset.pp && e.key === 'Enter') { e.preventDefault(); var nx = $('[data-pp="' + (+e.target.dataset.pp + 1) + '"]'); if (nx) nx.focus(); else { var sb = $('[data-pp-submit]'); if (sb) sb.focus(); } return; } // Enter 跳下一格；最後一格跳到交卷鈕（不直接交，免得誤按）
    if (e.target.closest && e.target.closest('input,textarea,select')) { if (e.key === 'Enter' && e.target.id === 'clozeIn' && !keyGuard(e)) answerQuiz('cloze'); return; }
    if ($('dialog[open]')) return;
    // 目錄抽屜開著（iPad 直向、手機）：Esc 關抽屜；其他快捷鍵不能動到抽屜後面的圖（B1-12）
    if (document.body.classList.contains('rail-open')) { if (e.key === 'Escape') { e.preventDefault(); document.body.classList.remove('rail-open'); var rb = $('[data-railbtn]') || $('#railBtn'); if (rb) rb.focus(); } return; }
    var key = e.key;
    if (R.page === 'atlas' && mode === 'edit') {
      var em = ED.marks[ED.sel]; if (!em) return;
      var st = e.shiftKey ? 1 : 0.2, mv = { ArrowLeft: [-st, 0], ArrowRight: [st, 0], ArrowUp: [0, -st], ArrowDown: [0, st] }[key];
      if (mv) { e.preventDefault(); em.box[0] = r2(Math.max(0, Math.min(100 - em.box[2], em.box[0] + mv[0]))); em.box[1] = r2(Math.max(0, Math.min(100 - em.box[3], em.box[1] + mv[1]))); edChange(); } // 夾在圖內（B3-12）
      else if (key === 'Delete' || key === 'Backspace') { e.preventDefault(); edAction('del'); }
      else if (key === 'Escape') { ED.sel = -1; ED.tool = null; edDraw(); edPanel(); }
      return;
    }
    if (R.page === 'atlas') {
      if (e.altKey || e.ctrlKey || e.metaKey) return; // Alt+← 是瀏覽器上一頁
      var order = viewUnits(atlasView()).order, lk = key.toLowerCase();
      if (lk === 'j' || lk === 'k') { e.preventDefault(); stepFig(lk === 'j' ? 1 : -1); }
      else if (key === 'ArrowRight' || key === 'ArrowLeft') { e.preventDefault(); stepView(key === 'ArrowRight' ? 1 : -1); }
      else if ((key === 'ArrowDown' || key === 'ArrowUp') && order.length && mode !== 'cover') { // 遮字自測時不切單元，免得直接看到答案
        e.preventDefault(); var dn = key === 'ArrowDown' ? 1 : -1, i = order.indexOf(R.unit);
        selectUnit(order[i < 0 ? (dn > 0 ? 0 : order.length - 1) : (i + dn + order.length) % order.length]);
      }
      else if (/^[1-5]$/.test(key) && R.unit) { facet = +key - 1; renderInspector(); }
      else if (key === 'Escape') { if (R.unit) selectUnit(null); else if (BIG) bigToggle(false); } // 有選構造先取消選取，再按一次還原版面
      else if ((key === '+' || key === '=' || key === '-' || key === '0') && mode !== 'edit') { e.preventDefault(); pzBtn(key === '0' ? 'fit' : key === '-' ? 'out' : 'in'); }
      else if ((key === 'r' || key === 'R') && mode === 'cover') { revealed = {}; drawPlate(); }
      else if (lk === 'f' && !e.shiftKey && !e.repeat) { e.preventDefault(); favToggle(); } // 按住不放不連續切換
    } else if (R.page === 'quiz') {
      var q = Q.list[Q.i];
      if (!q || testPanel('quiz') != null) return; // 開始畫面／成績頁不接作答鍵
      if (key === 'j' || key === 'k') { qStep(key === 'j' ? 1 : -1); return; } // 翻題不是作答：按住連翻照常（b18 新1），不過 keyGuard
      if (keyGuard(e)) return; // 作答鍵（數字、自評、Enter）：長按與計時作答後 0.4 秒內的鍵不算
      var a = Q.answered[q.id];
      if (/^[1-9]$/.test(key) && q.type === 'mc' && !a) { if (+key <= q.opts.length) answerQuiz('mc', qord(q)[+key - 1]); } // 數字鍵＝顯示位置；超出這題選項數的鍵不作答（是非題只有 1、2）
      else if (a && a.ok == null && a.marks && /^[1-9]$/.test(key)) kpToggle(+key - 1);
      else if (a && a.ok == null && a.marks && key === 'Enter' && !(e.target.closest && e.target.closest('button,a,select'))) selfConfirm();
      else if ((key === '1' || key === '2') && a && a.ok == null && !a.marks) selfGrade(key === '1');
      else if (key === 'Enter' && !(e.target.closest && e.target.closest('button,a,select'))) qStep(1);
    } else if (R.page === 'spot') {
      if (testPanel('spot') != null || SP.scope === 'paper' || keyGuard(e)) return; // 填圖卷沒有單題快捷鍵
      var sit = SP.list[SP.i];
      if (sit && !SP.a && SP.type === 'mc' && SP.opts && /^[1-6]$/.test(key) && SP.opts[+key - 1]) spotAnswer(null, SP.opts[+key - 1]);
      else if (key === 'Enter' && !(e.target.closest && e.target.closest('button,a,select'))) spotNext();
    } else if (R.page === 'review') {
      if (key === ' ' && !RV.flipped && RV.cur) { e.preventDefault(); RV.flipped = true; markSeen(RV.cur); renderReview(); }
      else if (/^[1-4]$/.test(key) && RV.flipped) rate(+key);
    }
  });
  window.addEventListener('hashchange', function () {
    // 校正有未存的修改時換到別張圖（改網址、←→、點目錄）：先問，取消就回到原本那張（B3-13）
    if (mode === 'edit' && ED.dirty && ED.key) {
      var p = location.hash.replace(/^#\/?/, '').split('/');
      if ((p[0] !== 'atlas' || p[1] + '|' + p[2] !== ED.key) && !confirm('有未儲存的校正，確定離開？')) { setHashSilently('atlas/' + ED.key.replace('|', '/')); return; }
      if (p[0] !== 'atlas' || p[1] + '|' + p[2] !== ED.key) ED.dirty = false;
    }
    render();
  });
  window.addEventListener('beforeunload', function (e) { if (mode === 'edit' && ED.dirty) { e.preventDefault(); e.returnValue = ''; } }); // 關分頁、重新整理
  addEventListener('hubnotes-change', function (e) { if (e.detail && e.detail.remote && R.page === 'unit' && Store.ready) render(); }); // 筆記區在別的分頁加減卡片

  // 放大檢視：圖固定在視窗範圍內，滾輪／雙指縮放、拖曳移動；Esc、✕、點背景或換頁都會關閉
  var ZM = { s: 1, x: 0, y: 0, pts: {}, pinch: null };
  function zoomFit() {
    var st = $('#zoomStage'), c = $('#zoomBox'), im = c.querySelector('img');
    var ar = (im && im.naturalWidth) ? im.naturalWidth / im.naturalHeight : 4 / 3;
    var w = Math.min(st.clientWidth, st.clientHeight * ar);
    c.style.width = Math.floor(w) + 'px'; c.style.height = Math.floor(w / ar) + 'px';
    ZM.s = 1; ZM.x = 0; ZM.y = 0; zoomApply();
  }
  function zoomApply() {
    var st = $('#zoomStage'), c = $('#zoomBox');
    var mx = Math.max(0, (c.offsetWidth * ZM.s - st.clientWidth) / 2), my = Math.max(0, (c.offsetHeight * ZM.s - st.clientHeight) / 2);
    ZM.x = Math.max(-mx, Math.min(mx, ZM.x)); ZM.y = Math.max(-my, Math.min(my, ZM.y));
    c.style.transform = 'translate(' + ZM.x + 'px,' + ZM.y + 'px) scale(' + ZM.s + ')';
    st.classList.toggle('zoomed', ZM.s > 1);
  }
  function zoomTo(s, px, py) { // px, py：相對舞台中心的座標，縮放時這一點不動
    s = Math.max(1, Math.min(6, s)); var k = s / ZM.s;
    ZM.x = px - (px - ZM.x) * k; ZM.y = py - (py - ZM.y) * k; ZM.s = s; zoomApply();
  }
  function zoomPt(e) { var r = $('#zoomStage').getBoundingClientRect(); return [e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2]; }
  function zoomBtn(z) { if (z === 'fit') zoomFit(); else zoomTo(ZM.s * (z === 'in' ? 1.5 : 1 / 1.5), 0, 0); }
  function openZoom(el) {
    var d = $('#zoom'), c = $('#zoomBox');
    c.innerHTML = el.innerHTML; c.style.transform = '';
    if (d.showModal && !d.open) d.showModal();
    var im = c.querySelector('img');
    var cr = c.querySelector('.crop[data-s]');
    var fit = function () { zoomFit(); if (cr) { ZM.s = +cr.dataset.s; ZM.x = -ZM.s * (cr.dataset.cx / 100 - 0.5) * c.offsetWidth; ZM.y = -ZM.s * (cr.dataset.cy / 100 - 0.5) * c.offsetHeight; zoomApply(); } }; // 手機局部放大的圖：放大檢視從同一塊開始，再自己拖、捏
    if (im) im.onload = fit; // 加密圖可能還是透明占位圖，解密換圖後要重新量比例
    fit();
  }
  (function () {
    var d = $('#zoom'), st = $('#zoomStage');
    if (!d || !st) return;
    d.addEventListener('click', function (e) { if (e.target === d) d.close(); }); // 點背景關閉
    window.addEventListener('hashchange', function () { if (d.open) d.close(); });
    window.addEventListener('resize', function () { if (d.open) zoomFit(); });
    st.addEventListener('wheel', function (e) { e.preventDefault(); var p = zoomPt(e); zoomTo(ZM.s * Math.pow(1.0015, -e.deltaY), p[0], p[1]); }, { passive: false });
    st.addEventListener('dblclick', function (e) { var p = zoomPt(e); if (ZM.s > 1) zoomFit(); else zoomTo(2.5, p[0], p[1]); });
    st.addEventListener('pointerdown', function (e) { st.setPointerCapture(e.pointerId); ZM.pts[e.pointerId] = [e.clientX, e.clientY]; ZM.pinch = null; });
    st.addEventListener('pointermove', function (e) {
      var prev = ZM.pts[e.pointerId]; if (!prev) return;
      var ids = Object.keys(ZM.pts);
      if (ids.length === 1) { ZM.x += e.clientX - prev[0]; ZM.y += e.clientY - prev[1]; ZM.pts[e.pointerId] = [e.clientX, e.clientY]; zoomApply(); return; }
      ZM.pts[e.pointerId] = [e.clientX, e.clientY];
      var a = ZM.pts[ids[0]], b = ZM.pts[ids[1]], dist = Math.hypot(a[0] - b[0], a[1] - b[1]);
      var r = st.getBoundingClientRect(), mid = [(a[0] + b[0]) / 2 - r.left - r.width / 2, (a[1] + b[1]) / 2 - r.top - r.height / 2];
      if (ZM.pinch) { zoomTo(ZM.s * dist / ZM.pinch.d, mid[0], mid[1]); ZM.x += mid[0] - ZM.pinch.m[0]; ZM.y += mid[1] - ZM.pinch.m[1]; zoomApply(); }
      ZM.pinch = { d: dist, m: mid };
    });
    function up(e) { delete ZM.pts[e.pointerId]; ZM.pinch = null; }
    st.addEventListener('pointerup', up); st.addEventListener('pointercancel', up);
  })();
  var rz;
  window.addEventListener('resize', function () { clearTimeout(rz); rz = setTimeout(function () { if (R.page === 'atlas') { fitPlate(); drawPlate(); } }, 120); });

  // ---------- search ----------
  var SEARCH = Object.keys(U).filter(function (k) { return U[k].tier !== 'ref' && !U[k].generic; }).map(function (k) { return { k: k, s: (U[k].zh + ' ' + U[k].en).toLowerCase() }; });
  var sIn = $('#q'), sList = $('#qlist'), sIdx = 0;
  function searchRender() {
    var t = sIn.value.trim().toLowerCase();
    if (!t) { sList.hidden = true; return; }
    var hits = SEARCH.filter(function (x) { return x.s.indexOf(t) >= 0; }).slice(0, 12);
    sIdx = 0;
    sList.innerHTML = hits.length ? hits.map(function (h, i) { return '<li><button data-go="' + h.k + '" class="' + (i ? '' : 'on') + '">' + nmHtml(h.k) + '<span class="s-tier ' + tierCls(h.k) + '"><span class="sw ' + tierCls(h.k) + '"></span>' + TIER[U[h.k].tier].label + '</span></button></li>'; }).join('') : '<li class="muted" style="padding:8px">找不到「' + esc(t) + '」</li>';
    sList.hidden = false;
  }
  sIn.addEventListener('input', searchRender);
  sIn.addEventListener('keydown', function (e) {
    if (e.isComposing || e.keyCode === 229) return; // 注音／拼音選字中的 Enter、方向鍵是給輸入法的（B1-09）
    var bs = $$('button', sList);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); sIdx = (sIdx + (e.key === 'ArrowDown' ? 1 : -1) + bs.length) % Math.max(1, bs.length); bs.forEach(function (b, i) { b.classList.toggle('on', i === sIdx); }); }
    if (e.key === 'Enter' && bs[sIdx]) { bs[sIdx].click(); }
    if (e.key === 'Escape') { sIn.value = ''; sList.hidden = true; }
  });
  sList.addEventListener('click', function (e) { var b = e.target.closest('[data-go]'); if (b) { sIn.value = ''; sList.hidden = true; go('unit/' + b.dataset.go); } });
  document.addEventListener('click', function (e) { if (!e.target.closest('.search')) sList.hidden = true; });

  // ---------- settings: theme, backup ----------
  // 主題全站一份：localStorage hub_theme（首頁 shared/hub.js、筆記區、各單元頁共用；頁首的小 script 在畫面出來前就先套用）
  function themePref() { var t = lsGet('hub_theme'); return t === 'light' || t === 'dark' ? t : 'system'; }
  function applyTheme() { var t = themePref(); if (t !== 'system') document.documentElement.setAttribute('data-theme', t); else document.documentElement.removeAttribute('data-theme'); }
  var pendingImport = null, clearAsk = 0;
  var V1_SRC = !/_none$/.test(LS_V1); // 只有生殖系統有舊版（單檔版）紀錄可轉入（其他單元的 lsV1 是 *_none）
  var LOCAL = location.protocol === 'file:' || /\/app\//.test(location.pathname) || !!META.module; // 線上版（claude.ai）擋下載，只留複製／貼上；整合站可下載
  function openSettings() {
    var d = $('#settings');
    var th = themePref();
    var mig = Store.mem.migrated;
    d.innerHTML = '<form method="dialog"><button class="icon-btn dlg-close" aria-label="關閉">✕</button></form><div class="settings"><h2>設定與備份</h2>' +
      '<div class="rowline"><span>主題</span>' + [['system', '跟隨系統'], ['light', '淺色'], ['dark', '深色']].map(function (x) { return '<button class="chip" data-theme-set="' + x[0] + '" aria-pressed="' + (th === x[0]) + '">' + x[1] + '</button>'; }).join('') + '</div>' +
      '<div class="rowline"><span>使用導覽</span><button type="button" class="btn ghost" data-tour="base">重看基本功能</button><button type="button" class="btn ghost" data-tour="unit">重看這個單元的工具</button></div>' + // 點擊由 runtime/tour.js 處理
      '<div class="rowline">' + (LOCAL ? '<button class="btn ghost" id="exportBtn">匯出學習紀錄</button>' : '') + '<button class="btn ghost" id="copyBtn">複製紀錄文字</button><button class="btn ghost" id="importBtn">匯入備份檔</button><button class="btn ghost" id="pasteBtn">貼上紀錄文字</button><input type="file" id="importIn" accept="application/json" hidden></div><div id="importConfirm" class="rowline" hidden></div>' +
      '<p class="muted" style="margin:0;font-size:12.5px">備份檔與紀錄文字只含「' + esc(META.title || '這個單元') + '」的紀錄；其他單元要到各自單元頁的設定匯出、匯入。換裝置時：登入雲端同步最省事；沒登入就在舊裝置按「複製紀錄文字」，到新裝置同一個單元按「貼上紀錄文字」。</p>' +
      (mig ? '<p class="muted" style="margin:0;font-size:13px">已從舊版轉入：' + (+mig.cards || 0) + ' 張卡片排程、' + (+mig.concepts || 0) + ' 個概念 → ' + (+mig.units || 0) + ' 個構造。</p>' : V1_SRC ? '<p class="muted" style="margin:0;font-size:13px">沒有偵測到舊版（單檔版）紀錄；若在其他瀏覽器用過舊版，請在舊版匯出後在此匯入。</p>' : '') +
      '<div class="rowline"><button class="btn ghost" id="clearQuizBtn">清除刷題紀錄</button><span class="muted" style="font-size:12.5px">題庫改版後用：清掉這個單元的錯題、每次測驗紀錄與弱點；複習排程、看過、筆記不動，登入的其他裝置也會跟著清掉</span></div>' +
      '<div class="rowline"><button class="btn ghost" id="wipeBtn">清除這台裝置上的紀錄</button><span class="muted" style="font-size:12.5px">借用別人的裝置後用：刪掉這台裝置上全部單元的學習進度、考試日期與全部筆記（只留主題設定）。雲端的紀錄不會被刪；還登入著的話下次同步會再載回來，所以請先到首頁登出</span></div>' +
      '</div>';
    d.showModal();
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-theme-set]');
    if (b) { try { if (b.dataset.themeSet === 'system') localStorage.removeItem('hub_theme'); else localStorage.setItem('hub_theme', JSON.stringify(b.dataset.themeSet)); } catch (e2) {} applyTheme(); openSettings(); }
    if (e.target.closest('#importBtn')) { $('#importIn').click(); return; }
    if (e.target.closest('#clearQuizBtn')) {
      if (Date.now() - clearAsk > 6000) { clearAsk = Date.now(); toast('再按一次「清除刷題紀錄」確認，清掉後無法復原'); return; }
      clearAsk = 0; window.HubMerge.clearNow(Store.mem, Date.now()); Q.stale = true; Store.save(); // clearNow：清除時間取「現在」與本機最大時間戳較晚的，別台的舊紀錄合併後才不會復活
      toast('已清除這個單元的刷題與錯題紀錄'); $('#settings').close(); render(); return;
    }
    if (e.target.closest('#wipeBtn')) {
      if (!confirm(WIPE_TEXT) ||
        !confirm('最後確認：真的要刪除這台裝置上的紀錄？刪除後無法復原。')) return;
      wipeDevice().then(function () { location.reload(); }); return;
    }
    if (e.target.closest('#importOk')) {
      var mg = pendingImport.merge; // 照確認列上寫的做（b10 #1：載入檔案時算一次，之後同步狀態變了也不改）
      // 合併以本機為底：只在這台的欄位（legacyV1、migrated、上次的圖）兩邊都有時留本機的（b18 F4）
      if (mg) Store.mem = mergeDisk(Store.mem, pendingImport.m); else { Store.mem = pendingImport.m; Store.replace = Store.replaced = true; }
      pendingImport = null; Store.save(); toast(mg ? '已匯入，並和目前的紀錄合併' : '已匯入學習紀錄'); $('#settings').close(); render(); return;
    }
    if (e.target.closest('#importCancel')) { pendingImport = null; $('#importConfirm').hidden = true; return; }
    if (e.target.closest('#copyBtn')) {
      var txt = backupText();
      var done = function () { toast('已複製學習紀錄，可貼到其他裝置'); };
      var fallback = function () { var ta = $('#pasteIn') || document.createElement('textarea'); ta.value = txt; if (!ta.id) { ta.id = 'pasteIn'; ta.className = 'field'; $('#importConfirm').replaceChildren(ta); $('#importConfirm').hidden = false; } ta.select(); toast('請長按選取後複製'); };
      try { navigator.clipboard.writeText(txt).then(done, fallback); } catch (err) { fallback(); }
      return;
    }
    if (e.target.closest('#pasteBtn')) {
      var box = $('#importConfirm');
      box.innerHTML = '<textarea class="field" id="pasteIn" placeholder="把在其他裝置複製的紀錄文字貼在這裡"></textarea><button class="btn" id="pasteOk">讀取</button>';
      box.hidden = false; $('#pasteIn').focus(); return;
    }
    if (e.target.closest('#pasteOk')) { loadImportText($('#pasteIn').value); return; }
    if (e.target.closest('#exportBtn')) {
      var blob = new Blob([backupText(true)], { type: 'application/json' });
      var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = (ST.file || 'vet-repro-v2') + '-backup-' + today() + '.json'; document.body.appendChild(a); a.click(); a.remove();
    }
  });
  document.addEventListener('change', function (e) {
    if (e.target.id !== 'importIn' || !e.target.files[0]) return;
    var r = new FileReader();
    r.onload = function () { loadImportText(r.result); };
    r.readAsText(e.target.files[0]);
    e.target.value = ''; // 同一個檔案再選一次也要觸發 change
  });
  // 清除這台裝置上的紀錄（B8-05、b14 F6）：全部單元的進度（shared/units.js 的 ls／lsV1／db）、筆記（shared/notes-store.js、quicknotes.js 的鍵）、
  // 以及其他記在這台裝置的東西（hub_ 開頭的鍵：考試日期、登入帳號記號、未上傳的標記校正、手寫筆設定、繼續上次…），只留主題 hub_theme。
  // 正式版與預覽版同一個網域（預覽版的鍵多一個 Preview_ 前綴，scripts/pages_prep.sh），兩邊一起清。雲端不動，登出在首頁
  var WIPE_TEXT = '要清除這台裝置上的紀錄嗎？\n\n會刪掉（正式版與預覽版都清）：\n・全部單元的學習進度（複習排程、看過、錯題、測驗紀錄）\n・全部筆記卡（含手寫、還沒加到構造的草稿）\n・各單元的考試日期\n・手寫筆設定、「繼續上次」的位置、登入帳號的記號、還沒上傳的標記校正\n只保留：主題（淺色／深色）設定。\n不會動：雲端的紀錄與其他裝置。\n\n沒有登入、或還沒同步上去的紀錄（考試日期只存在這台裝置）會永久消失。';
  // 筆記模組還有沒存的字時，它 0.7 秒後的自動存檔或離開頁面時的 flush 會把剛清掉的卡片寫回來（b14 F7）。
  // 先把臨時筆記面板關掉（shared/quicknotes.js close：存完才關），等它關好就沒有東西可寫回；之後離開頁面的事件也不再傳給任何模組。
  // 攔截要在這裡（app.js 一載入）就註冊：pagehide 的目標是 window 本身，同一個目標上的監聽照註冊先後執行（capture 不會先跑），
  // 清除時才加的話排在筆記模組的 flush 後面、攔不到（b18 F7：關面板超過 2 秒時，還沒存的字在重新載入時被寫回）
  var quiet = false;
  ['pagehide', 'visibilitychange'].forEach(function (ev) { addEventListener(ev, function (e) { if (quiet) e.stopImmediatePropagation(); }, true); });
  function notesQuiet() {
    var pn = $('.qn'), x = pn && !pn.hidden && $('.qn-x', pn);
    if (x) x.click();
    return new Promise(function (ok) {
      var n = 0, t = setInterval(function () { if (!x || pn.hidden || ++n > 40) { clearInterval(t); quiet = true; ok(); } }, 50);
    });
  }
  function wipeDevice() {
    Store.ready = false; // 這個分頁之後不再存檔，記憶體裡的紀錄不會寫回去
    var units = window.HUB_UNITS ? Promise.resolve() : new Promise(function (ok) { var s = document.createElement('script'); s.src = '../shared/units.js?v=f149c4aa'; s.onload = s.onerror = ok; document.head.appendChild(s); });
    return notesQuiet().then(function () { return units; }).then(function () {
      var both = function (k) { k = String(k).replace(/^Preview_/, ''); return [k, 'Preview_' + k]; };
      var dbs = both(DB_NAME).concat(both('HubNotes_DB_v1')), now = String(Date.now()), rm = function (k) { try { localStorage.removeItem(k); } catch (e) {} };
      [LS_V2, LS_ATLAS, LS_V1].forEach(function (k) { both(k).forEach(rm); });
      Object.keys(localStorage).forEach(function (k) { var base = k.replace(/^Preview_/, ''); if (base.indexOf('hub_') === 0 && base !== 'hub_theme') rm(k); });
      try { Object.keys(sessionStorage).forEach(function (k) { if (k.indexOf('hub_notes_') === 0) sessionStorage.removeItem(k); }); } catch (e) {} // 筆記區「回到這個單元」、篩選條件
      (window.HUB_UNITS || []).forEach(function (u) {
        [u.ls, u.ls && u.ls + '_atlas', u.lsV1].forEach(function (k) { if (k) both(k).forEach(rm); });
        if (u.db) dbs = dbs.concat(both(u.db));
        if (u.ls) both(u.ls).forEach(function (k) { try { localStorage.setItem(k + '_replaced', now); rm(k + '_replaced'); } catch (e) {} }); // 開著那個單元的其他分頁重新載入，不把記憶體裡的舊紀錄存回來
      });
      try { localStorage.setItem('hub_wiped_at', now); rm('hub_wiped_at'); } catch (e) {} // 開著的首頁分頁也重新載入（shared/hub.js），之後改考試日期才不會把記憶體裡已刪的日期寫回（b18 F6）
      return Promise.all(dbs.map(function (n) { return new Promise(function (ok) { var r = indexedDB.deleteDatabase(n); r.onsuccess = r.onerror = r.onblocked = ok; }); }));
    });
  }
  // 這個分頁正在和雲端同步（shared/sync.js 把頂列圓點標成 ok／err；local＝未登入、other＝紀錄屬於別的帳號不同步）
  function cloudOn() { var b = $('#syncDot'), st = b && b.dataset.s; return st === 'ok' || st === 'err'; }
  // 備份檔只含一個單元的紀錄（每個單元各自一組儲存鍵）：匯出時標上單元，匯入時不屬於這個單元就拒絕，免得別單元的備份把這裡整份取代成 0 筆
  function backupText(pretty) { var o = { unit: META.module || UID || '', unitTitle: META.title || '' }; Object.keys(Store.mem).forEach(function (k) { o[k] = Store.mem[k]; }); return JSON.stringify(o, null, pretty ? 1 : 0); }
  // 這份備份是不是這個單元的：{why: 拒絕理由}、{unsure: 1}（判斷不出來，要使用者再確認）或 {}（確定是）
  function importCheck(obj, m) {
    var me = META.module || UID || '';
    if (typeof obj.unit === 'string' && obj.unit && me) return obj.unit === me ? {} : { why: '這是「' + (typeof obj.unitTitle === 'string' && obj.unitTitle ? obj.unitTitle : obj.unit) + '」的備份，請到那個單元的設定匯入' };
    // 舊備份沒有單元標記。題號與圖 id 各單元都不重複：有一個是這個單元現有的就確定（B12-02：構造名很多單元共用，只看構造會認錯）
    var ids = Object.keys(m.qwrong), figs = [m.prefs.lastAtlas ? m.prefs.lastAtlas.split('/')[0] : ''];
    m.sessions.forEach(function (x) { x.it.forEach(function (it) { if (it.s) figs.push(it.s.split('|')[0]); else ids.push(it.q); }); });
    if (ids.some(function (q) { return QID[q]; }) || figs.some(function (f) { return has(FIGS, f); })) return {};
    var ks = Object.keys(m.units), mine = ks.filter(function (k) { return ukey(k); }).length;
    if (!ks.length && !ids.length && !m.attempts.length) return { why: '檔案裡沒有任何學習紀錄' };
    if (ks.length && mine / ks.length < 0.5) return { why: '檔案裡的構造只有 ' + mine + '／' + ks.length + ' 個屬於這個單元，看起來是別的單元的備份，請到那個單元的設定匯入' };
    return { unsure: 1 }; // 只剩構造名（別的單元也可能有）或改版前的舊題號：不擋，但要講清楚
  }
  function loadImportText(text) {
    {
      pendingImport = null; if ($('#importOk')) { $('#importConfirm').hidden = true; $('#importConfirm').innerHTML = ''; } // 上一個檔案的確認列不能留著（B1-02：選了壞檔後按確認會匯入前一個檔）；貼上的文字框留著讓人改
      try {
        var obj = JSON.parse(text), m;
        if (obj && obj.v === 2) m = moveAliases(normalize(obj));
        else if (obj && (obj.fsrs || obj.concepts)) m = moveAliases(normalize(migrateV1(obj, D.legacy, Date.now())));
        else throw new Error('格式不符');
        var cut = normalize.cut; // 超過大小上限被裁掉的部分（moveAliases 不會再跑 normalize）
        var chk = importCheck(obj, m);
        if (chk.why) { toast('沒有匯入：' + chk.why); return; }
        // 這個版本沒有的構造（不在 U，舊名也搬不到現有構造）不匯入（b18 F5：標了單元、灌 20 萬個構造的檔不可整包收、每次存檔都寫）
        var unk = Object.keys(m.units).filter(function (k) { return !has(U, k); });
        if (unk.length) { unk.forEach(function (k) { delete m.units[k]; }); (cut = cut || {}).unk = unk.length; }
        pendingImport = { m: m, merge: cloudOn() };
        // 構造數不算小部位的歸零紀錄（b18 新3：那是「已併進主單元」的標記，不是一個構造的紀錄）
        var real = function (us) { return Object.keys(us).filter(function (k) { return !merged0(k, us[k]); }).length; };
        var box = $('#importConfirm'), n = real(m.units);
        var cur = real(Store.mem.units);
        var warn = chk.unsure ? '<strong style="font-size:13px">無法確認單元：這份備份沒有單元標記，裡面也沒有這個單元現有的題號或圖，只有構造名稱或改版前的舊題號（構造名稱別的單元也可能有）。確定是「' + esc(META.title || '這個單元') + '」的備份再按「仍要' + (pendingImport.merge ? '合併' : '取代') + '」。</strong>' : '';
        if (cut) warn += '<strong style="font-size:13px">這些不會匯入：' + [cut.att ? '「較早的練習」有 ' + cut.att + ' 筆，只留最近 ' + ATT_MAX + ' 筆' : '', cut.legacy ? '舊版原始資料超過大小上限，不保留' : '', cut.unk ? cut.unk + ' 個構造這個版本沒有，不匯入' : ''].filter(Boolean).join('；') + '。</strong>';
        box.innerHTML = warn + (pendingImport.merge
          ? '<span style="font-size:13px">檔案有 ' + n + ' 個構造的紀錄（目前 ' + cur + ' 個）。你已登入雲端同步，匯入的紀錄會和目前（含雲端）的紀錄合併，不會取代：兩邊都有的構造各取較新的。</span><button class="btn" id="importOk">' + (chk.unsure ? '仍要合併' : '確認合併') + '</button>'
          : '<span style="font-size:13px">檔案有 ' + n + ' 個構造的紀錄，會取代這台裝置目前的紀錄（目前 ' + cur + ' 個）。建議先匯出備份。之後登入時，雲端的紀錄仍會併進來。</span><button class="btn" id="importOk">' + (chk.unsure ? '仍要取代' : '確認取代') + '</button>') + '<button class="btn ghost" id="importCancel">取消</button>';
        box.hidden = false;
      } catch (err) { toast('匯入失敗：內容不是這個系統的學習紀錄'); }
    }
  }

  // ---------- boot ----------
  window.VR = { module: META.module || '', selected: selectedUnit, unitInfo: function (k) { k = ukey(k); var u = k && U[k]; return u ? { key: k, en: enName(u), zh: u.zh, tier: u.tier, tierLabel: (TIER[u.tier] || {}).label, href: unitHref(k) } : null; }, migrateV1: migrateV1, moveAliases: moveAliases, fsrs: fsrs, Store: Store, markWrong: markWrong, markRight: markRight, normalize: normalize, navBadges: navBadges, optText: optText, optFixed: optFixed, render: render, toast: toast, STUDY_UNITS: STUDY_UNITS, rvUnits: rvUnits, quizQ: quizQ, findUnits: findUnits, bigToggle: function (on) { if (R.page === 'atlas' && BIG !== !!on) bigToggle(!!on); }, busy: function () { return testRunning() || paperDirty() || prDirty(); } }; // busy：計時測驗／考古卷進行中、填圖卷或路徑填空寫到一半（tour.js 不在這時開導覽；只讀、不跳 confirm） // rvUnits：排得進複習的構造 key（可學而且圖上有框，bestMark）；shared/plan.js 算今日計畫用同一份規則（b15 N15-06）
  if (META.title) { document.title = META.title; $('.brand').textContent = META.title; }
  if (XS_ON) { // 頂列「考古整理」：各單元 index.html 的導覽是靜態的，這裡補上（放在對照表後面，沒有對照表就放最後）
    var xpNav = $('nav.pages'), xpA = document.createElement('a'), xpAfter = xpNav && $('a[data-p="tables"]', xpNav);
    xpA.href = '#exam'; xpA.dataset.p = 'exam'; xpA.textContent = '考古整理';
    if (xpAfter) xpAfter.insertAdjacentElement('afterend', xpA); else if (xpNav) xpNav.appendChild(xpA);
  }
  (function () { // 手機底部分頁列（CSS 只在 ≤640px 顯示）
    var ic = function (d) { return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + d + '"/></svg>'; };
    var nav = document.createElement('nav'); nav.className = 'mtabs'; nav.setAttribute('aria-label', '手機分頁');
    nav.innerHTML = [['home', '總覽', 'M4 11l8-6 8 6v9H4z'], ['review', '複習', 'M20 12a8 8 0 1 1-3-6.2M20 4v5h-5'], ['peek', '速查', 'M5 6h14M5 12h14M5 18h9'], ['drill', '刷題', 'M5 19l3-1 10-10-2-2L6 16zM14 6l2 2'], ['atlas', '圖譜', 'M4 5h16v14H4zM4 15l5-4 4 3 3-2 4 3']].map(function (x) {
      return '<a href="#' + (x[0] === 'drill' ? lastDrill : x[0]) + '" data-m="' + x[0] + '">' + ic(x[2]) + '<span>' + x[1] + '</span>' + (x[0] === 'review' ? '<span class="badge soft" id="mb-review" hidden></span>' : '') + '</a>';
    }).join('');
    document.body.appendChild(nav);
    var onPhone = function () { Q.stale = true; if (Store.ready) render(); };
    if (PHONE.addEventListener) PHONE.addEventListener('change', onPhone); else PHONE.addListener(onPhone);
  })();
  Store.init().then(function (how) {
    var la = lsRaw(LS_ATLAS); if (la) Store.mem.prefs.lastAtlas = la;
    applyTheme();
    render();
    window.VR.ready = true; try { dispatchEvent(new CustomEvent('vr-ready')); } catch (e) {} // runtime/tour.js：第一次畫好才開導覽
    if (how === 'migrated') toast('已把舊版學習紀錄轉入新版（舊資料保留）');
  });
})();
