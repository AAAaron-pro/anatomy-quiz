/* 舊版（v1）學習紀錄 → v2 單元。純函式，tests/migrate.test.mjs 直接測試。 */
(function (g) {
  'use strict';
  function blank() { return { v: 2, units: {}, attempts: [], sessions: [], qwrong: {}, favs: {}, prefs: { newPerDay: 20, introduced: {} }, migrated: null }; }
  // Pure: old v1 state -> v2 state. Split cards copy their FSRS/weak state onto every unit they now cover.
  function migrateV1(old, legacy, now) {
    var m = blank();
    if (!old || typeof old !== 'object') return m;
    // 舊紀錄可能是壞的（欄位型別不對、陣列裡有 null）：壞的那一筆略過，其餘照轉，不能讓整個 App 開不起來
    var obj = function (x) { return x && typeof x === 'object' && !Array.isArray(x) ? x : {}; };
    legacy = obj(legacy);
    var fsrsOld = obj(old.fsrs), concepts = obj(old.concepts), attempts = Array.isArray(old.attempts) ? old.attempts : [];
    var cardUnits = obj(legacy.cardUnits);
    var touched = {};
    function slot(k) { return (m.units[k] = m.units[k] || { wrong: 0, streak: 0, weak: false }); }
    Object.keys(fsrsOld).forEach(function (cardId) {
      var f = fsrsOld[cardId];
      if (!f || typeof f !== 'object') return;
      (cardUnits[cardId] || []).forEach(function (k) {
        var s = slot(k);
        if (!s.fsrs || f.due < s.fsrs.due) s.fsrs = JSON.parse(JSON.stringify(f));
        touched[k] = 1;
      });
    });
    Object.keys(concepts).forEach(function (cid) {
      var c = obj(concepts[cid]);
      var cardId = c.cardId || obj(legacy.cidCard)[cid];
      (cardUnits[cardId] || []).forEach(function (k) {
        var s = slot(k);
        s.wrong = Math.max(s.wrong, +c.wrong || 0);
        if (c.weak) { s.weak = true; s.streak = 0; s.src = '舊版：' + cid; }
        touched[k] = 1;
      });
    });
    var last = {};
    attempts.forEach(function (a) {
      if (!a || typeof a !== 'object' || typeof a.qid !== 'string') return;
      m.attempts.push({ qid: a.qid, ok: !!a.ok, ts: a.ts });
      var l = (last[a.qid] = last[a.qid] || { n: 0 });
      if (!a.ok) l.n++;
      l.ok = !!a.ok; l.ts = a.ts;
    });
    Object.keys(last).forEach(function (q) { if (!last[q].ok) m.qwrong[q] = { n: last[q].n, ts: last[q].ts }; });
    m.migrated = { at: now, fromKeys: Object.keys(old).length, cards: Object.keys(fsrsOld).length, concepts: Object.keys(concepts).length, units: Object.keys(touched).length };
    m.legacyV1 = old; // 原樣保留，可回溯
    return m;
  }

  g.VR_blank = blank;
  g.VR_migrateV1 = migrateV1;
})(typeof window !== 'undefined' ? window : globalThis);
