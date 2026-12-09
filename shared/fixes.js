/* 管理員手動校正的標籤位置：每張圖（view）一份完整的 marks，存在 Firestore corrections/{module}/views/{id}。
   這支在 app.js 之前執行：先把本機快取的校正套進 VR_DATA，畫面一打開就是校正後的位置；sync.js 之後再拿雲端最新版比對。 */
(function () {
  var D = window.VR_DATA; if (!D || !D.meta) return;
  var MOD = D.meta.module || '', LS = 'hub_fix_' + MOD, LSP = 'hub_fix_pending_' + MOD, ORIG = {}, VIEWS = {}, ORIGT = {}, RANK = { key: 0, note: 1, base: 2, ref: 3 };
  Object.keys(D.units).forEach(function (k) { ORIGT[k] = D.units[k].tier; });
  Object.keys(D.figs).forEach(function (fid) { D.figs[fid].views.forEach(function (v) { VIEWS[fid + '|' + v.id] = v; ORIG[fid + '|' + v.id] = JSON.parse(JSON.stringify(v.marks)); }); });

  function read() { try { return JSON.parse(localStorage.getItem(LS) || '{}') || {}; } catch (e) { return {}; } }
  function write(o) { try { localStorage.setItem(LS, JSON.stringify(o)); } catch (e) {} }
  // 還沒成功寫到雲端的校正：{ 圖: 存的時間 }。雲端版本不會蓋掉它們，下次以管理員登入時重傳（雲端那份比這個時間新就不傳，見 sync.js）
  function pending() { try { return JSON.parse(localStorage.getItem(LSP) || '{}') || {}; } catch (e) { return {}; } }
  function setPending(p) { try { localStorage.setItem(LSP, JSON.stringify(p)); } catch (e) {} }
  // 合併掉的舊單元（scripts/unit_merge.json）：管理員校正存的框若還寫舊 key，轉到合併後的單元，不讓框消失
  var ALIAS = (D.legacy || {}).unitAlias || {};
  // 單元 key 只認資料裡真的有的：__proto__、constructor、toString 這類原型上的名字不算（b8 B8-04）
  function own(o, k) { return typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k); }
  function realias(m) { if (m && !own(D.units, m.u) && own(ALIAS, m.u) && own(D.units, ALIAS[m.u])) m.u = ALIAS[m.u]; return m; }
  function valid(m) {
    if (!(m && own(D.units, m.u) && Array.isArray(m.box) && m.box.length === 4 && m.box.every(isFinite) && (!m.at || (m.at.length === 2 && m.at.every(isFinite))))) return false;
    // 範圍（百分比）：框與指向點夾回圖內。方向鍵推出圖外、拉大超過 100% 後存過的校正，套用時也回到圖上，不會找不到（b3 B3-12）
    var b = m.box, c = function (v, lo, hi) { return Math.min(hi, Math.max(lo, +v)); };
    b[2] = c(b[2], 0.5, 100); b[3] = c(b[3], 0.5, 100); b[0] = c(b[0], 0, 100 - b[2]); b[1] = c(b[1], 0, 100 - b[3]);
    if (m.at) { m.at[0] = c(m.at[0], 0, 100); m.at[1] = c(m.at[1], 0, 100); }
    return true;
  }

  // 分級以「單字」為準（使用者 12-02）：同一個單字在每一頁的框都同一級。AI 原判＝資料裡的單元分級（組裝時已照講義紅框校正）；
  // 管理員在任一頁把框改成醒目／重要／一般（m.t，m.tAt＝改的時間），整個單字跟著改，多頁改過時以最後一次為準。
  // 骨骼沒有紅框（分級是講義重點／圖上標註），框一律畫成重要單字樣式，維持舊規則。
  var BONE = !!D.meta.tierText, WIN = {};
  function aiTier(k) { var t = ORIGT[k]; return BONE && t === 'key' ? 'note' : t; }
  function markTier(m, ai) {
    if (ai) return aiTier(m.u);
    var u = D.units[m.u]; if (!u) return 'base';
    if (m.t && (m.t === u.tier || (+m.tAt || 0) > (WIN[m.u] || 0))) return m.t; // 校正中剛改、還沒存的框先照新選的顯示
    return BONE && !WIN.hasOwnProperty(m.u) ? aiTier(m.u) : u.tier;
  }
  // 單元的分級（標籤、框色、篩選、學習進度、複習排序共用）：有手動改過就取最後一次改的；同時間（舊資料沒有時間）取較高一級
  function retier() {
    var man = {}; WIN = {};
    Object.keys(VIEWS).forEach(function (key) { VIEWS[key].marks.forEach(function (m) {
      if (!m.t || !D.units[m.u]) return;
      var c = man[m.u], at = +m.tAt || 0;
      if (!c || at > c.at || (at === c.at && RANK[m.t] < RANK[c.t])) man[m.u] = { t: m.t, at: at };
    }); });
    Object.keys(D.units).forEach(function (k) { D.units[k].tier = man[k] ? man[k].t : ORIGT[k]; if (man[k]) WIN[k] = man[k].at; });
  }

  // 套用一張圖的校正（null＝還原原始資料）；新出現在這張圖的單元也補進 apps，單元頁和複習才找得到這張圖
  function applyOne(key, marks) {
    if (!own(VIEWS, key)) return; // 雲端或快取裡的圖 key 也只認資料裡有的（__proto__ 不會拿到 Object.prototype）
    var v = VIEWS[key];
    v.marks = (marks || ORIG[key]).map(function (m) { return m && realias(JSON.parse(JSON.stringify(m))); }).filter(valid).map(function (m) { var c = m; if (c.t && !RANK.hasOwnProperty(c.t)) delete c.t; return c; }); // 分級值不認得就當沒設，不丟掉整個框
    var fid = key.split('|')[0];
    v.marks.forEach(function (m) {
      var apps = D.units[m.u].apps || (D.units[m.u].apps = []);
      if (!apps.some(function (a) { return a.fig === fid && a.view === v.id; })) apps.push({ fig: fid, view: v.id });
    });
  }
  var cache = read();
  Object.keys(cache).forEach(function (k) { applyOne(k, cache[k]); });
  retier();

  window.HubFix = {
    module: MOD,
    markTier: markTier,
    orig: function (key) { return JSON.parse(JSON.stringify(ORIG[key] || [])); },
    has: function (key) { return !!read()[key]; },
    // at＝存的時間（舊版只記 1：不知道是什麼時候存的，當成 0，雲端有任何一版就不蓋）
    pending: function () { var c = read(), p = pending(); return Object.keys(p).map(function (k) { return { key: k, marks: c[k] || null, at: +p[k] > 1 ? +p[k] : 0 }; }); },
    done: function (key) { var p = pending(); delete p[key]; setPending(p); },
    // 雲端版本：{key: marks}；和快取不同就套用並回傳 true
    replaceAll: function (remote) {
      var cur = read(), pend = pending(), next = {}, changed = false;
      Object.keys(remote).concat(Object.keys(cur)).forEach(function (k) {
        if (pend[k]) { if (cur[k]) next[k] = cur[k]; return; }
        if (remote[k]) next[k] = remote[k];
        if (JSON.stringify(remote[k] || null) !== JSON.stringify(cur[k] || null)) { changed = true; applyOne(k, remote[k] || null); }
      });
      if (changed) { write(next); retier(); }
      return changed;
    },
    // 管理員存檔：先更新本機，再交給 sync.js 寫雲端（marks 為 null＝刪除這張圖的校正）
    save: function (key, marks) {
      var c = read();
      if (marks) c[key] = marks.filter(valid); else delete c[key];
      write(c); applyOne(key, marks ? c[key] : null); retier();
      var p = pending(); p[key] = Date.now(); setPending(p);
      window.dispatchEvent(new CustomEvent('hubfix-save', { detail: { key: key, marks: marks ? c[key] : null } }));
    }
  };
})();
