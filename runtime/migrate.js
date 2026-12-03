/* 舊版（v1）學習紀錄 → v2 單元。純函式，tests/migration_v2.mjs 直接測試。 */
(function (g) {
  'use strict';
  function blank() { return { v: 2, units: {}, attempts: [], sessions: [], qwrong: {}, prefs: { newPerDay: 20, introduced: {} }, migrated: null }; }
  // Pure: old v1 state -> v2 state. Split cards copy their FSRS/weak state onto every unit they now cover.
  function migrateV1(old, legacy, now) {
    var m = blank();
    if (!old || typeof old !== 'object') return m;
    var cardUnits = legacy.cardUnits || {};
    var touched = {};
    function slot(k) { return (m.units[k] = m.units[k] || { wrong: 0, streak: 0, weak: false }); }
    Object.keys(old.fsrs || {}).forEach(function (cardId) {
      (cardUnits[cardId] || []).forEach(function (k) {
        var s = slot(k);
        var f = old.fsrs[cardId];
        if (!s.fsrs || (f && f.due < s.fsrs.due)) s.fsrs = JSON.parse(JSON.stringify(f));
        touched[k] = 1;
      });
    });
    Object.keys(old.concepts || {}).forEach(function (cid) {
      var c = old.concepts[cid] || {};
      var cardId = c.cardId || (legacy.cidCard || {})[cid];
      (cardUnits[cardId] || []).forEach(function (k) {
        var s = slot(k);
        s.wrong = Math.max(s.wrong, c.wrong || 0);
        if (c.weak) { s.weak = true; s.streak = 0; s.src = '舊版：' + cid; }
        touched[k] = 1;
      });
    });
    var last = {};
    (old.attempts || []).forEach(function (a) {
      m.attempts.push({ qid: a.qid, ok: !!a.ok, ts: a.ts });
      var l = (last[a.qid] = last[a.qid] || { n: 0 });
      if (!a.ok) l.n++;
      l.ok = !!a.ok; l.ts = a.ts;
    });
    Object.keys(last).forEach(function (q) { if (!last[q].ok) m.qwrong[q] = { n: last[q].n, ts: last[q].ts }; });
    m.migrated = { at: now, fromKeys: Object.keys(old).length, cards: Object.keys(old.fsrs || {}).length, concepts: Object.keys(old.concepts || {}).length, units: Object.keys(touched).length };
    m.legacyV1 = old; // 原樣保留，可回溯
    return m;
  }

  g.VR_blank = blank;
  g.VR_migrateV1 = migrateV1;
})(typeof window !== 'undefined' ? window : globalThis);
