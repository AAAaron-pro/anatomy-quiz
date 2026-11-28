// shared/merge.js 的單元測試：合併規則、摘要與考試計畫。用法：node tests/merge.test.mjs
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const require = createRequire(import.meta.url);
const M = require('../shared/merge.js');
const DAY = 864e5, now = Date.UTC(2026, 10, 29);
let n = 0; const t = (name, fn) => { fn(); n++; console.log('PASS', name); };

const f = (last, due, S = 5) => ({ lastReview: last, due, stability: S, difficulty: 5, reps: 1, lapses: 0 });

t('較新一次複習的紀錄勝出', () => {
  const a = { units: { u1: { fsrs: f(now - 2 * DAY, now + DAY), wrong: 1 } } };
  const b = { units: { u1: { fsrs: f(now - DAY, now + 3 * DAY), wrong: 0 } } };
  const r = M.mergeState(a, b);
  assert.equal(r.changed, true);
  assert.equal(r.state.units.u1.fsrs.lastReview, now - DAY);
  assert.equal(r.state.units.u1.wrong, 1, '錯題次數取較大值，不因合併而消失');
});
t('只存在一邊的單元會保留', () => {
  const r = M.mergeState({ units: { a: { fsrs: f(now, now) } } }, { units: { b: { fsrs: f(now, now) } } });
  assert.deepEqual(Object.keys(r.state.units).sort(), ['a', 'b']);
});
t('雲端是空的不會改動本機', () => {
  const local = { units: { a: { fsrs: f(now, now) } } };
  const r = M.mergeState(local, null);
  assert.equal(r.changed, false); assert.equal(r.state, local);
});
t('本機是空的就採用雲端', () => {
  const remote = { units: { a: { fsrs: f(now, now) } } };
  assert.equal(M.mergeState(null, remote).state, remote);
});
t('同樣的資料合併兩次結果不變（冪等）', () => {
  const a = { units: { u: { fsrs: f(now - DAY, now) } } }, b = { units: { u: { fsrs: f(now - 3 * DAY, now) } } };
  const once = M.mergeState(a, b).state, twice = M.mergeState(once, b);
  assert.equal(twice.changed, false);
});
t('錯題取時間較新的一筆', () => {
  const r = M.mergeState({ units: {}, qwrong: { q1: { n: 1, ts: 1 } } }, { units: {}, qwrong: { q1: { n: 3, ts: 5 }, q2: { n: 1, ts: 2 } } });
  assert.equal(r.state.qwrong.q1.n, 3); assert.ok(r.state.qwrong.q2);
});
t('摘要：已學、掌握（回想率 ≥ 90%）、到期', () => {
  const s = M.summarize({ units: {
    a: { fsrs: f(now, now + 5 * DAY, 10) },          // 剛複習：掌握、未到期
    b: { fsrs: f(now - 30 * DAY, now - DAY, 2) },    // 很久沒複習：未掌握、到期
    c: { wrong: 2 }                                    // 沒有排程：不算已學
  } }, 100, now);
  assert.deepEqual([s.learned, s.mastered, s.due, s.total], [2, 1, 1, 100]);
});
t('回想率曲線：剛複習 = 1，越久越低', () => {
  assert.equal(M.recall(f(now, now, 4), now), 1);
  assert.ok(M.recall(f(now - 10 * DAY, now, 4), now) < M.recall(f(now - DAY, now, 4), now));
});
t('考試計畫：未學平均分完，考前緩衝天全部過一遍', () => {
  const today = Date.parse('2026-11-29T00:00:00');
  const p = M.plan({ total: 300, learned: 100 }, '2026-12-19', today); // 20 天
  assert.equal(p.days, 20); assert.equal(p.buffer, 3); assert.equal(p.learnDays, 17);
  assert.equal(p.newPerDay, Math.ceil(200 / 17));
  assert.equal(p.sweepPerDay, 100);
});
t('考試計畫：沒填日期回傳 null，過期日期標記 past', () => {
  const today = Date.parse('2026-11-29T00:00:00');
  assert.equal(M.plan({ total: 10, learned: 0 }, '', today), null);
  assert.equal(M.plan({ total: 10, learned: 0 }, '2026-11-01', today).past, true);
});
t('考試計畫：只剩 1 天也不會除以零', () => {
  const today = Date.parse('2026-11-29T00:00:00');
  const p = M.plan({ total: 50, learned: 10 }, '2026-11-30', today);
  assert.equal(p.learnDays, 1); assert.ok(Number.isFinite(p.newPerDay));
});
console.log(`\n${n} passed`);
