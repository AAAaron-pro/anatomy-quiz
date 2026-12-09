/* 單元頁用：讀首頁設定的考試日期，算出這個單元今天該新學幾個（runtime 的複習頁會採用；考前最後一天：照計畫走已經學完＝0，還沒學完＝剩下的全部）。沒設日期就回傳 null。 */
(function () {
  'use strict';
  var META = (window.VR_DATA && window.VR_DATA.meta) || {}, id = META.module;
  try { if (id) localStorage.setItem('hub_last_unit', JSON.stringify(id)); } catch (e) {} // 首頁的「繼續上次」
  // 分母＝排得進複習的構造數（可學而且圖上有框；runtime/app.js rvUnits，b12 B12-03）。用 STUDY_UNITS 的話神經、肌肉各有 3 個排不進來，
  // 全部學完也永遠算出「今天新學 1」。app.js 有匯出 VR.rvUnits 就用它；沒有就照同一個規則數（看每個構造的圖上有沒有它的框）
  var RVN = null;
  function rvCount(VR) {
    if (VR.rvUnits) return VR.rvUnits().length;
    if (RVN != null) return RVN;
    var D = window.VR_DATA, V = {};
    Object.keys(D.figs).forEach(function (f) { D.figs[f].views.forEach(function (v) { V[f + '|' + v.id] = v; }); });
    return (RVN = VR.STUDY_UNITS.filter(function (k) {
      return (D.units[k].apps || []).some(function (a) { var v = V[a.fig + '|' + a.view]; return v && v.marks.some(function (m) { return m.u === k; }); });
    }).length);
  }
  window.HUB_PLAN = function () {
    try {
      var exams = JSON.parse(localStorage.getItem('hub_unit_exams_v1') || '{}'), date = exams[id];
      var VR = window.VR;
      if (!date || !window.HubMerge || !VR || !VR.Store || !VR.STUDY_UNITS) return null;
      // 和首頁同一個算法（shared/merge.js planToday）：已學數用今天開始前的，今天的配額不會跟著變少
      var p = window.HubMerge.planToday(VR.Store.mem, rvCount(VR), date, Date.now());
      if (p && p.today) return { days: 0, newPerDay: 0 }; // 考試當天不再學新的
      return p && !p.past ? p : null;
    } catch (e) { return null; }
  };
})();
