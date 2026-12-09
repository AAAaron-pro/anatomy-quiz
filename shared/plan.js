/* 單元頁用：讀首頁設定的考試日期，算出這個單元今天該新學幾個（runtime 的複習頁會採用；考前最後一天是 0）。沒設日期就回傳 null。 */
(function () {
  'use strict';
  var META = (window.VR_DATA && window.VR_DATA.meta) || {}, id = META.module;
  try { if (id) localStorage.setItem('hub_last_unit', JSON.stringify(id)); } catch (e) {} // 首頁的「繼續上次」
  window.HUB_PLAN = function () {
    try {
      var exams = JSON.parse(localStorage.getItem('hub_unit_exams_v1') || '{}'), date = exams[id];
      var VR = window.VR;
      if (!date || !window.HubMerge || !VR || !VR.Store || !VR.STUDY_UNITS) return null;
      // 和首頁同一個算法（shared/merge.js planToday）：已學數用今天開始前的，今天的配額不會跟著變少
      var p = window.HubMerge.planToday(VR.Store.mem, VR.STUDY_UNITS.length, date, Date.now());
      if (p && p.today) return { days: 0, newPerDay: 0 }; // 考試當天不再學新的
      return p && !p.past ? p : null;
    } catch (e) { return null; }
  };
})();
