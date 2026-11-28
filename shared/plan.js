/* 單元頁用：讀首頁設定的考試日期，算出這個單元今天該新學幾個（runtime 的複習頁會採用）。沒設日期就回傳 null。 */
(function () {
  'use strict';
  var META = (window.VR_DATA && window.VR_DATA.meta) || {}, id = META.module;
  try { if (id) localStorage.setItem('hub_last_unit', JSON.stringify(id)); } catch (e) {} // 首頁的「繼續上次」
  window.HUB_PLAN = function () {
    try {
      var exams = JSON.parse(localStorage.getItem('hub_unit_exams_v1') || '{}'), date = exams[id];
      if (!date || !window.HubMerge || !window.VR || !window.VR.Store) return null;
      var U = window.VR_DATA.units, total = Object.keys(U).filter(function (k) { return U[k].content && !U[k].generic && U[k].tier !== 'ref'; }).length;
      var today = new Date(); today.setHours(0, 0, 0, 0);
      var p = window.HubMerge.plan(window.HubMerge.summarize(window.VR.Store.mem, total, Date.now()), date, +today);
      return p && !p.past && p.days > 0 ? p : null;
    } catch (e) { return null; }
  };
})();
