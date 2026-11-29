/* 管理員手動校正的標籤位置：每張圖（view）一份完整的 marks，存在 Firestore corrections/{module}/views/{id}。
   這支在 app.js 之前執行：先把本機快取的校正套進 VR_DATA，畫面一打開就是校正後的位置；sync.js 之後再拿雲端最新版比對。 */
(function () {
  var D = window.VR_DATA; if (!D || !D.meta) return;
  var MOD = D.meta.module || '', LS = 'hub_fix_' + MOD, LSP = 'hub_fix_pending_' + MOD, ORIG = {}, VIEWS = {};
  Object.keys(D.figs).forEach(function (fid) { D.figs[fid].views.forEach(function (v) { VIEWS[fid + '|' + v.id] = v; ORIG[fid + '|' + v.id] = JSON.parse(JSON.stringify(v.marks)); }); });

  function read() { try { return JSON.parse(localStorage.getItem(LS) || '{}') || {}; } catch (e) { return {}; } }
  function write(o) { try { localStorage.setItem(LS, JSON.stringify(o)); } catch (e) {} }
  // 還沒成功寫到雲端的校正：雲端版本不會蓋掉它們，下次以管理員登入時重傳
  function pending() { try { return JSON.parse(localStorage.getItem(LSP) || '{}') || {}; } catch (e) { return {}; } }
  function setPending(p) { try { localStorage.setItem(LSP, JSON.stringify(p)); } catch (e) {} }
  function valid(m) { return m && D.units[m.u] && Array.isArray(m.box) && m.box.length === 4 && m.box.every(isFinite) && (!m.at || (m.at.length === 2 && m.at.every(isFinite))); }

  // 套用一張圖的校正（null＝還原原始資料）；新出現在這張圖的單元也補進 apps，單元頁和複習才找得到這張圖
  function applyOne(key, marks) {
    var v = VIEWS[key]; if (!v) return;
    v.marks = (marks || ORIG[key]).filter(valid).map(function (m) { return JSON.parse(JSON.stringify(m)); });
    var fid = key.split('|')[0];
    v.marks.forEach(function (m) {
      var apps = D.units[m.u].apps || (D.units[m.u].apps = []);
      if (!apps.some(function (a) { return a.fig === fid && a.view === v.id; })) apps.push({ fig: fid, view: v.id });
    });
  }
  var cache = read();
  Object.keys(cache).forEach(function (k) { applyOne(k, cache[k]); });

  window.HubFix = {
    module: MOD,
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
      if (changed) write(next);
      return changed;
    },
    // 管理員存檔：先更新本機，再交給 sync.js 寫雲端（marks 為 null＝刪除這張圖的校正）
    save: function (key, marks) {
      var c = read();
      if (marks) c[key] = marks.filter(valid); else delete c[key];
      write(c); applyOne(key, marks ? c[key] : null);
      var p = pending(); p[key] = 1; setPending(p);
      window.dispatchEvent(new CustomEvent('hubfix-save', { detail: { key: key, marks: marks ? c[key] : null } }));
    }
  };
})();
