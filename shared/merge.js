/* 學習紀錄的合併與摘要（純函式）。首頁、單元頁同步、tests/merge.test.mjs 共用。
   紀錄格式＝runtime Store.mem：{v:2, units:{key:{fsrs?, wrong, streak, weak, ...}}, qwrong:{}, prefs:{}, savedAt} */
(function (g) {
  'use strict';
  var DAY = 864e5, SESS_MAX = 60;

  function lastOf(s) { return s && s.fsrs ? +s.fsrs.lastReview || 0 : 0; }

  // 單元層級：排程（fsrs）取較近一次複習的那份；弱點狀態（weak／streak）取 wTs 較新的那份，兩者各自比時間，
  // 這樣 A 裝置剛答錯、B 裝置較晚複習同一單元時，弱點不會被 B 蓋掉
  var WEAK_KEYS = ['weak', 'streak', 'src', 'lastOkSession', 'wTs'];
  function mergeUnit(a, b) {
    if (!a) return b; if (!b) return a;
    var la = lastOf(a), lb = lastOf(b);
    var out = JSON.parse(JSON.stringify(la >= lb ? a : b));
    var wa = +a.wTs || 0, wb = +b.wTs || 0;
    var ws = wa === wb ? ((+a.wrong || 0) >= (+b.wrong || 0) ? a : b) : (wa > wb ? a : b);
    WEAK_KEYS.forEach(function (k) { if (ws[k] === undefined) delete out[k]; else out[k] = ws[k]; });
    out.wrong = Math.max(+a.wrong || 0, +b.wrong || 0);
    // 學習進度（看過）：任一台看過就算，保留最早的時間
    var sa = +a.seen || 0, sb = +b.seen || 0;
    if (sa || sb) out.seen = sa && sb ? Math.min(sa, sb) : (sa || sb);
    return out;
  }

  // 清除刷題紀錄：qz＝清除的時間。早於 qz 的錯題、每次測驗紀錄、作答流水、單元弱點（錯幾次、連對、弱點標記）一律丟掉；
  // FSRS 複習排程、看過、偏好、筆記不動。qz 會跟著紀錄同步，其他裝置下次合併時也會丟掉自己的舊紀錄，不會再傳回雲端
  var QUIZ_UNIT_KEYS = ['wrong', 'streak', 'weak', 'src', 'lastOkSession', 'wTs'];
  function clearQuiz(s, qz) {
    if (!s || typeof s !== 'object' || !(qz > 0)) return false;
    var ch = false, n;
    if ((+s.qz || 0) < qz) { s.qz = qz; ch = true; }
    var qw = s.qwrong || {};
    Object.keys(qw).forEach(function (id) { if (!qw[id] || (+qw[id].ts || 0) < qz) { delete qw[id]; ch = true; } });
    ['sessions', 'attempts'].forEach(function (f) {
      if (!Array.isArray(s[f])) return;
      n = s[f].length;
      s[f] = s[f].filter(function (x) { return x && (+(f === 'sessions' ? x.t1 || x.t0 : x.ts) || 0) >= qz; });
      if (s[f].length !== n) ch = true;
    });
    Object.keys(s.units || {}).forEach(function (k) {
      var u = s.units[k];
      if (!u || (+u.wTs || 0) >= qz) return;
      if ((+u.wrong || 0) || (+u.streak || 0) || u.weak || 'src' in u || 'lastOkSession' in u || 'wTs' in u) {
        QUIZ_UNIT_KEYS.forEach(function (x) { delete u[x]; });
        u.wrong = 0; u.streak = 0; u.weak = false; ch = true;
      }
    });
    return ch;
  }

  // 整份紀錄：逐單元合併；錯題取較新的時間；偏好以 savedAt 較新的一方為準
  function mergeState(local, remote) {
    if (!remote || typeof remote !== 'object') return { state: local, changed: false };
    if (!local || typeof local !== 'object') return { state: remote, changed: true };
    var out = JSON.parse(JSON.stringify(local)), changed = false;
    // 任一方清除過刷題紀錄：兩邊都先丟掉清除前的部分再合併
    var qz = Math.max(+local.qz || 0, +remote.qz || 0);
    if (qz) { remote = JSON.parse(JSON.stringify(remote)); clearQuiz(remote, qz); if (clearQuiz(out, qz)) changed = true; }
    out.units = out.units || {};
    Object.keys(remote.units || {}).forEach(function (k) {
      var m = mergeUnit(out.units[k], remote.units[k]);
      if (JSON.stringify(m) !== JSON.stringify(out.units[k])) { out.units[k] = m; changed = true; }
    });
    out.qwrong = out.qwrong || {};
    Object.keys(remote.qwrong || {}).forEach(function (q) {
      var r = remote.qwrong[q], l = out.qwrong[q];
      if (!l || (+r.ts || 0) > (+l.ts || 0)) { out.qwrong[q] = r; changed = true; }
    });
    // 每次測驗的紀錄（錯題本「依測驗」）：依 id 聯集，同一次取最後作答時間（t1）較新的那份；只留最近 SESS_MAX 次
    if (Array.isArray(remote.sessions) && remote.sessions.length) {
      var by = {};
      (out.sessions || []).forEach(function (s) { if (s && s.id) by[s.id] = s; });
      remote.sessions.forEach(function (s) {
        if (!s || !s.id || !Array.isArray(s.it)) return;
        var l = by[s.id];
        if (!l || (+s.t1 || 0) > (+l.t1 || 0)) { by[s.id] = s; changed = true; }
      });
      var all = Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, b) { return (+a.t0 || 0) - (+b.t0 || 0); });
      out.sessions = all.slice(Math.max(0, all.length - SESS_MAX));
    }
    if (remote.prefs) {
      var p = Object.assign({}, out.prefs || {});
      if ((+remote.savedAt || 0) > (+local.savedAt || 0)) Object.assign(p, remote.prefs);
      // 每天已新學幾個要逐天取較大值，否則兩台裝置會各自再排一次當天的新單元
      var li = (local.prefs || {}).introduced || {}, ri = remote.prefs.introduced || {}, intro = {};
      Object.keys(li).concat(Object.keys(ri)).forEach(function (d) { intro[d] = Math.max(+li[d] || 0, +ri[d] || 0); });
      p.introduced = intro;
      if (JSON.stringify(p) !== JSON.stringify(out.prefs)) { out.prefs = p; changed = true; }
    }
    return { state: out, changed: changed };
  }

  // FSRS v4 的回想率（與 runtime 相同曲線）
  function recall(f, now) {
    if (!f || !(f.stability > 0)) return 0;
    var t = Math.max(0, (now - (+f.lastReview || now)) / DAY);
    return Math.pow(1 + t / (9 * f.stability), -1);
  }

  // 首頁卡片用的摘要：已學、已掌握（回想率 ≥ 90%）、今天到期、上次練習時間
  function summarize(state, total, now) {
    now = now || Date.now();
    var units = (state && state.units) || {}, learned = 0, mastered = 0, due = 0, last = 0;
    Object.keys(units).forEach(function (k) {
      var f = units[k] && units[k].fsrs; if (!f) return;
      learned++;
      if (recall(f, now) >= 0.9) mastered++;
      if (+f.due <= now) due++;
      last = Math.max(last, +f.lastReview || 0);
    });
    learned = Math.min(learned, total || learned);
    return { learned: learned, mastered: Math.min(mastered, learned), due: due, last: last, total: total || 0 };
  }

  // 有考試日期時的複習計畫：學新期把未學平均分完，考前緩衝天把全部項目各過一遍，目標考前掌握度 100%
  function plan(sum, examDate, today) {
    if (!examDate) return null;
    var days = Math.round((Date.parse(examDate + 'T00:00:00') - today) / DAY);
    if (days === 0) return { today: true, days: 0 };
    if (!(days >= 1)) return { past: true, days: days };
    // 緩衝天（只複習、整單元過一遍）不能吃掉學新的天數：剩 1–2 天就不留緩衝
    var buffer = days >= 14 ? 3 : days >= 6 ? 2 : days >= 3 ? 1 : 0, learnDays = days - buffer;
    var newLeft = Math.max(0, sum.total - sum.learned), newPerDay = Math.ceil(newLeft / learnDays);
    var reviewPerDay = Math.round(sum.learned * 0.06 + newPerDay * 1.5);
    var sweepPerDay = buffer ? Math.ceil(sum.total / buffer) : 0;
    var minutes = Math.round((newPerDay * 45 + reviewPerDay * 12) / 60);
    return { days: days, buffer: buffer, learnDays: learnDays, newPerDay: newPerDay, reviewPerDay: reviewPerDay,
      sweepPerDay: sweepPerDay, minutes: minutes, sweepMin: Math.round(sweepPerDay * 10 / 60), feasible: minutes <= 180 };
  }

  var api = { SESS_MAX: SESS_MAX, mergeUnit: mergeUnit, mergeState: mergeState, clearQuiz: clearQuiz, recall: recall, summarize: summarize, plan: plan };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else g.HubMerge = api;
})(this);
