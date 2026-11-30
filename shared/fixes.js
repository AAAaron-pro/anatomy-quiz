/* 管理員手動校正的標籤位置：每張圖（view）一份完整的 marks，存在 Firestore corrections/{module}/views/{id}。
   這支在 app.js 之前執行：先把本機快取的校正套進 VR_DATA，畫面一打開就是校正後的位置；sync.js 之後再拿雲端最新版比對。 */
(function () {
  var D = window.VR_DATA; if (!D || !D.meta) return;
  var MOD = D.meta.module || '', LS = 'hub_fix_' + MOD, LSP = 'hub_fix_pending_' + MOD, ORIG = {}, VIEWS = {}, ORIGT = {}, RANK = { key: 0, note: 1, base: 2, ref: 3 };
  Object.keys(D.units).forEach(function (k) { ORIGT[k] = D.units[k].tier; });
  Object.keys(D.figs).forEach(function (fid) { D.figs[fid].views.forEach(function (v) { VIEWS[fid + '|' + v.id] = v; ORIG[fid + '|' + v.id] = JSON.parse(JSON.stringify(v.marks)); }); });

  function read() { try { return JSON.parse(localStorage.getItem(LS) || '{}') || {}; } catch (e) { return {}; } }
  function write(o) { try { localStorage.setItem(LS, JSON.stringify(o)); } catch (e) {} }
  // 還沒成功寫到雲端的校正：雲端版本不會蓋掉它們，下次以管理員登入時重傳
  function pending() { try { return JSON.parse(localStorage.getItem(LSP) || '{}') || {}; } catch (e) { return {}; } }
  function setPending(p) { try { localStorage.setItem(LSP, JSON.stringify(p)); } catch (e) {} }
  function valid(m) { return m && D.units[m.u] && Array.isArray(m.box) && m.box.length === 4 && m.box.every(isFinite) && (!m.at || (m.at.length === 2 && m.at.every(isFinite))); }

  // 分級：管理員可在校正模式把框設成醒目／重要／一般（m.t）；沒設就照 AI：講義有色字（emph）＝醒目、單元是醒目或重要＝重要
  function markTier(m, ai) { var t = ORIGT[m.u]; return (!ai && m.t) || (m.emph ? 'key' : (t === 'key' || t === 'note' ? 'note' : t)); }
  // 單元的分級（單元頁標籤、篩選、複習排序用）：有任何框被手動改過，就取它所有框裡最高的一級；沒改過維持 AI 原判
  function retier() {
    var best = {}, touched = {};
    Object.keys(VIEWS).forEach(function (key) { VIEWS[key].marks.forEach(function (m) { var t = markTier(m); if (m.t) touched[m.u] = 1; if (!best[m.u] || RANK[t] < RANK[best[m.u]]) best[m.u] = t; }); });
    Object.keys(D.units).forEach(function (k) { D.units[k].tier = touched[k] ? best[k] : ORIGT[k]; });
  }

  // 套用一張圖的校正（null＝還原原始資料）；新出現在這張圖的單元也補進 apps，單元頁和複習才找得到這張圖
  function applyOne(key, marks) {
    var v = VIEWS[key]; if (!v) return;
    v.marks = (marks || ORIG[key]).filter(valid).map(function (m) { var c = JSON.parse(JSON.stringify(m)); if (c.t && !RANK.hasOwnProperty(c.t)) delete c.t; return c; }); // 分級值不認得就當沒設，不丟掉整個框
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
    pending: function () { var c = read(); return Object.keys(pending()).map(function (k) { return { key: k, marks: c[k] || null }; }); },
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
      var p = pending(); p[key] = 1; setPending(p);
      window.dispatchEvent(new CustomEvent('hubfix-save', { detail: { key: key, marks: marks ? c[key] : null } }));
    }
  };
})();
