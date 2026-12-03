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
t('考試計畫：只剩 1 天不留緩衝天，學新＋緩衝不超過剩下天數', () => {
  const today = Date.parse('2026-11-29T00:00:00');
  const p = M.plan({ total: 50, learned: 10 }, '2026-11-30', today);
  assert.deepEqual([p.learnDays, p.buffer, p.sweepPerDay], [1, 0, 0]); assert.ok(Number.isFinite(p.newPerDay));
  const ymd = (t) => { const x = new Date(t); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
  for (let d = 1; d <= 30; d++) { const q = M.plan({ total: 50, learned: 10 }, ymd(today + d * DAY), today); assert.equal(q.learnDays + q.buffer, q.days, 'd=' + d); }
});
t('考試計畫：今天考試另外標示，超過 3 小時標記做不到', () => {
  const today = Date.parse('2026-11-29T00:00:00');
  assert.equal(M.plan({ total: 50, learned: 0 }, '2026-11-29', today).today, true);
  assert.equal(M.plan({ total: 2000, learned: 0 }, '2026-12-01', today).feasible, false);
});
t('已改正的錯題（n:0 墓碑）較新時不會被另一台的舊錯題復活', () => {
  const a = { units: {}, qwrong: { q1: { n: 0, ts: 200 } } }, b = { units: {}, qwrong: { q1: { n: 1, ts: 100 } } };
  assert.equal(M.mergeState(a, b).state.qwrong.q1.n, 0);
  assert.equal(M.mergeState(b, a).state.qwrong.q1.n, 0);
});
t('弱點狀態依 wTs 取較新的一份，與排程分開比', () => {
  // A：較晚複習（lastReview 新）但弱點是舊的；B：較早複習但剛答錯（wTs 新）
  const A = { units: { u: { fsrs: f(now, now + DAY), weak: false, streak: 2, wTs: 100, wrong: 2 } } };
  const B = { units: { u: { fsrs: f(now - DAY, now), weak: true, streak: 0, wTs: 300, wrong: 3 } } };
  const m = M.mergeState(A, B).state.units.u;
  assert.equal(m.fsrs.lastReview, now, '排程取較新複習');
  assert.equal(m.weak, true, '弱點取較新的答錯');
  assert.equal(m.wrong, 3);
  const m2 = M.mergeState(B, A).state.units.u;
  assert.deepEqual([m2.fsrs.lastReview, m2.weak], [now, true], '合併順序不影響結果');
});
t('錯題次數取兩邊最大值，不是跟著弱點勝出的一方', () => {
  const A = { units: { u: { weak: true, wTs: 100, wrong: 5 } } }, B = { units: { u: { weak: false, wTs: 300, wrong: 3 } } };
  const m = M.mergeState(A, B).state.units.u;
  assert.deepEqual([m.weak, m.wrong], [false, 5]);
});
t('每天已新學數逐天取較大值，不被較新的一方整包覆蓋', () => {
  const A = { units: {}, prefs: { introduced: { '2026-11-29': 20, '2026-11-28': 5 } }, savedAt: 1 };
  const B = { units: {}, prefs: { introduced: { '2026-11-29': 3 }, newPerDay: 30 }, savedAt: 9 };
  const p = M.mergeState(A, B).state.prefs;
  assert.deepEqual(p.introduced, { '2026-11-29': 20, '2026-11-28': 5 });
  assert.equal(p.newPerDay, 30, '其他偏好以較新的一方為準');
});
t('掌握門檻：回想率 0.9 上下', () => {
  const S = 10, t9 = (1 / 0.9 - 1) * 9 * S * DAY; // R = 0.9 的時間點
  assert.equal(M.summarize({ units: { a: { fsrs: f(now - t9 * 1.01, now + DAY, S) } } }, 1, now).mastered, 0, '略低於 0.9 不算掌握');
  const s = M.summarize({ units: { a: { fsrs: f(now - t9 * 0.99, now + DAY, S) } } }, 1, now);
  assert.equal(s.mastered, 1);
});
t('緩衝天門檻：14 天留 3 天、13 天留 2 天、6 天留 2 天、5 天留 1 天', () => {
  const today = Date.parse('2026-11-29T00:00:00');
  const ymd = (d) => { const x = new Date(today + d * DAY); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
  assert.deepEqual([14, 13, 6, 5, 3, 2].map((d) => M.plan({ total: 10, learned: 0 }, ymd(d), today).buffer), [3, 2, 2, 1, 1, 0]);
});
t('兩台裝置各自做題後輪流合併，雲端同時保有兩邊的紀錄', () => {
  let cloud = null;
  const push = (local) => { const r = M.mergeState(local, cloud); cloud = r.state; return r.state; };
  const phone = { units: { a: { fsrs: f(now - DAY, now) } }, qwrong: {} };
  const ipad = { units: { b: { fsrs: f(now - 2 * DAY, now) } }, qwrong: {} };
  push(phone); push(ipad);
  assert.deepEqual(Object.keys(cloud.units).sort(), ['a', 'b']);
});
t('學習進度（看過）任一台看過就保留，取最早時間', () => {
  const a = { units: { u: { fsrs: f(now - DAY, now), wrong: 0 } } };
  const b = { units: { u: { seen: now - 5 * DAY, wrong: 0 }, v: { seen: now, wrong: 0 } } };
  const r = M.mergeState(a, b);
  assert.equal(r.state.units.u.seen, now - 5 * DAY, '排程取 a，但 b 的看過紀錄不能丟');
  assert.ok(r.state.units.u.fsrs);
  assert.equal(r.state.units.v.seen, now);
  const c = M.mergeState({ units: { u: { seen: now - DAY } } }, { units: { u: { seen: now - 3 * DAY } } });
  assert.equal(c.state.units.u.seen, now - 3 * DAY);
  assert.equal(M.mergeState(r.state, b).changed, false, '冪等');
});
t('每次測驗的紀錄：依 id 聯集，同一次取較新的，只留最近 SESS_MAX 次', () => {
  const s = (id, t0, t1, it = []) => ({ id, k: 'quiz', m: 'drill', t0, t1, n: it.length, ok: 0, it });
  const a = { units: {}, sessions: [s('x', 1, 5, [{ q: 'q1' }]), s('y', 2, 2)] };
  const b = { units: {}, sessions: [s('x', 1, 9, [{ q: 'q1' }, { q: 'q2' }]), s('z', 3, 3), { id: 'bad' }] };
  const r = M.mergeState(a, b);
  assert.equal(r.changed, true);
  assert.deepEqual(r.state.sessions.map((x) => x.id), ['x', 'y', 'z'], '依開始時間排序、壞資料略過');
  assert.equal(r.state.sessions[0].it.length, 2, '同一次取 t1 較新的那份');
  assert.equal(M.mergeState(r.state, b).changed, false, '冪等');
  assert.equal(M.mergeState(r.state, { units: {}, sessions: [s('x', 1, 4)] }).state.sessions[0].it.length, 2, '較舊的不會蓋掉');
  const many = Array.from({ length: M.SESS_MAX + 5 }, (_, i) => s('m' + i, 100 + i, 100 + i));
  const c = M.mergeState({ units: {}, sessions: [] }, { units: {}, sessions: many }).state.sessions;
  assert.equal(c.length, M.SESS_MAX); assert.equal(c[0].id, 'm5', '超過上限丟最舊的');
});
t('清除刷題紀錄（qz）：清除前的錯題、測驗、作答、弱點丟掉，排程與看過保留；舊裝置合併後也不會傳回去', () => {
  const qz = now - DAY;
  const old = { units: { u: { fsrs: f(now - 3 * DAY, now), seen: now - 9 * DAY, wrong: 4, streak: 1, weak: true, src: '測驗', wTs: now - 2 * DAY },
                         v: { wrong: 1, weak: true, wTs: now - 1000 } },
    qwrong: { q1: { n: 2, ts: now - 2 * DAY }, q2: { n: 1, ts: now - 1000 } },
    sessions: [{ id: 's1', t0: now - 3 * DAY, t1: now - 2 * DAY, it: [] }, { id: 's2', t0: now - 2000, t1: now - 1000, it: [] }],
    attempts: [{ qid: 'q1', ts: now - 2 * DAY }, { qid: 'q2', ts: now - 1000 }], prefs: { newPerDay: 20 } };
  const s = JSON.parse(JSON.stringify(old));
  assert.equal(M.clearQuiz(s, qz), true);
  assert.equal(s.qz, qz);
  assert.deepEqual(Object.keys(s.qwrong), ['q2']);
  assert.deepEqual(s.sessions.map((x) => x.id), ['s2']);
  assert.deepEqual(s.attempts.map((x) => x.qid), ['q2']);
  assert.ok(s.units.u.fsrs && s.units.u.seen, '排程、看過不動');
  assert.equal(s.units.u.weak, false); assert.equal(s.units.u.wrong, 0); assert.equal('src' in s.units.u, false);
  assert.equal(s.units.v.weak, true, '清除後才答錯的保留');
  assert.equal(M.clearQuiz(s, qz), false, '冪等');
  // 雲端已清除（qz），舊 iPad 帶著舊紀錄來合併：舊紀錄被丟掉、合併結果沒有清除前的資料
  const cloud = { units: { u: { fsrs: f(now - 3 * DAY, now), seen: now - 9 * DAY, wrong: 0, streak: 0, weak: false } }, qwrong: {}, sessions: [], qz };
  const r = M.mergeState(old, cloud);
  assert.equal(r.changed, true);
  assert.equal(r.state.qz, qz);
  assert.deepEqual(Object.keys(r.state.qwrong), ['q2']);
  assert.equal(r.state.units.u.wrong, 0); assert.equal(r.state.units.u.weak, false);
  assert.deepEqual(r.state.sessions.map((x) => x.id), ['s2']);
  // 反過來：本機清除過、雲端還是舊的 → 雲端的舊紀錄不會併回來
  const r2 = M.mergeState(s, old);
  assert.deepEqual(Object.keys(r2.state.qwrong), ['q2']);
  assert.equal(r2.state.units.u.wrong, 0);
  assert.equal(M.mergeState(r2.state, old).changed, false, '冪等');
});
console.log(`\n${n} passed`);
