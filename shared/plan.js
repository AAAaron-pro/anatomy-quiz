/* 單元頁用：讀首頁設定的考試日期，算出這個單元今天該新學幾個（runtime 的複習頁會採用）。沒設日期就回傳 null。 */
(function () {
  'use strict';
  var META = (window.VR_DATA && window.VR_DATA.meta) || {}, id = META.module;
  try { if (id) localStorage.setItem('hub_last_unit', JSON.stringify(id)); } catch (e) {} // 首頁的「繼續上次」
  function dayKey(d) { return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); } // 與 runtime today() 同格式（月日不補零）
  window.HUB_PLAN = function () {
    try {
      var exams = JSON.parse(localStorage.getItem('hub_unit_exams_v1') || '{}'), date = exams[id];
      var VR = window.VR;
      if (!date || !window.HubMerge || !VR || !VR.Store || !VR.STUDY_UNITS) return null;
      var now = new Date(), today = new Date(now); today.setHours(0, 0, 0, 0);
      var sum = window.HubMerge.summarize(VR.Store.mem, VR.STUDY_UNITS.length, +now);
      // 配額以「今天開始前」的已學數計算：今天學一個，今天的配額不會跟著變少
      sum.learned = Math.max(0, sum.learned - ((VR.Store.mem.prefs.introduced || {})[dayKey(now)] || 0));
      var p = window.HubMerge.plan(sum, date, +today);
      if (p && p.today) return { days: 0, newPerDay: 0 }; // 考試當天不再學新的
      return p && !p.past ? p : null;
    } catch (e) { return null; }
  };
})();
