// shared/merge.js 的單元測試：合併規則、摘要與考試計畫。用法：node tests/merge.test.mjs
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const require = createRequire(import.meta.url);
const M = require('../shared/merge.js');
const DAY = 864e5, now = Date.UTC(2026, 10, 29);
let n = 0; const t = (name, fn) => { fn(); n++; console.log('PASS', name); };

const clone = (x) => JSON.parse(JSON.stringify(x));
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
  const r = M.mergeState(null, remote, now);
  assert.deepEqual(r.state, remote); assert.equal(r.changed, true);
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
t('考試計畫：未學平均分到考前最後一天之前；複習量是今天實際到期的數（B3-08、B3-16）', () => {
  const today = Date.parse('2026-11-29T00:00:00');
  const p = M.plan({ total: 300, learned: 100, due: 40 }, '2026-12-19', today); // 20 天
  assert.equal(p.days, 20); assert.equal(p.buffer, 1); assert.equal(p.learnDays, 19);
  assert.equal(p.newPerDay, Math.ceil(200 / 19));
  assert.equal(p.due, 40); assert.equal(p.minutes, Math.round((p.newPerDay * 45 + 40 * 12) / 60));
  assert.ok(!('reviewPerDay' in p) && !('sweepPerDay' in p), '不再給估計的複習量與「各過一遍」');
});
t('考試計畫：沒填日期回傳 null，過期日期標記 past', () => {
  const today = Date.parse('2026-11-29T00:00:00');
  assert.equal(M.plan({ total: 10, learned: 0 }, '', today), null);
  assert.equal(M.plan({ total: 10, learned: 0 }, '2026-11-01', today).past, true);
});
t('考試計畫：明天就考還沒學完＝今天把剩下的學完（B12-04）；學完了就只複習；學新＋緩衝等於剩下天數', () => {
  const today = Date.parse('2026-11-29T00:00:00');
  const p = M.plan({ total: 50, learned: 10 }, '2026-11-30', today);
  assert.deepEqual([p.learnDays, p.buffer, p.newPerDay], [1, 0, 40]);
  assert.equal(M.plan({ total: 50, learned: 50 }, '2026-11-30', today).newPerDay, 0);
  assert.deepEqual([M.plan({ total: 50, learned: 10 }, '2026-12-01', today).learnDays, M.plan({ total: 50, learned: 10 }, '2026-12-01', today).newPerDay], [1, 40], '後天考：今天學完、明天只複習');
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
t('錯幾次跟著弱點狀態一起取 wTs 較新的一份；兩邊都沒有 wTs 的舊資料才取較大值', () => {
  const A = { units: { u: { weak: true, wTs: 100, wrong: 5 } } }, B = { units: { u: { weak: false, wTs: 300, wrong: 3 } } };
  for (const m of [M.mergeState(A, B, now).state.units.u, M.mergeState(B, A, now).state.units.u]) assert.deepEqual([m.weak, m.wrong, m.wTs], [false, 3, 300]);
  assert.equal(M.mergeState({ units: { u: { wrong: 2 } } }, { units: { u: { wrong: 4 } } }, now).state.units.u.wrong, 4);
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
t('B3-08 每天照當天的計畫學：考前最後一天一定不學新的，而且之前已經全部學完（緩衝不會每天往後退）', () => {
  const day0 = Date.parse('2026-11-29T00:00:00');
  const ymd = (t) => { const x = new Date(t); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
  for (const [total, span] of [[192, 30], [365, 7], [192, 3], [291, 14], [10, 2]]) {
    const exam = ymd(day0 + span * DAY); let learned = 0; const npd = [];
    for (let d = 0; d < span; d++) { const p = M.plan({ total, learned }, exam, day0 + d * DAY); npd.push(p.newPerDay); learned = Math.min(total, learned + p.newPerDay); }
    assert.equal(npd[span - 1], 0, `total=${total} ${span} 天：考前一天新學 ${npd[span - 1]}`);
    assert.equal(learned, total, `total=${total} ${span} 天：考前只學了 ${learned}`);
  }
});
t('B3-09 首頁與單元頁同一天算出同一個每日新學量：都用 planToday，已學數扣掉今天已新學的', () => {
  const day = new Date(2026, 10, 29, 9), key = day.getFullYear() + '-' + (day.getMonth() + 1) + '-' + day.getDate();
  const units = {}; for (let i = 0; i < 30; i++) units['u' + i] = { fsrs: f(+day - (i < 8 ? 0 : 3 * DAY), +day + DAY) };
  const st = { units, prefs: { introduced: { [key]: 8 } } }; // 今天已新學 8 個（u0–u7）
  const before = M.plan({ total: 100, learned: 22 }, '2026-12-29', +new Date(2026, 10, 29));
  const p = M.planToday(st, 100, '2026-12-29', +day + 3 * 36e5);
  assert.equal(p.newPerDay, before.newPerDay, '今天學完之後配額不變');
  assert.equal(M.planToday(st, 100, '2026-12-29', +day + 3 * 36e5 + DAY).newPerDay, Math.ceil((100 - 30) / (p.learnDays - 1)), '隔天才用新的已學數');
  // 兩個呼叫端都用同一個函式（不會再各算各的）
  const src = (f) => require('node:fs').readFileSync(new URL('../shared/' + f, import.meta.url), 'utf8');
  assert.match(src('hub.js'), /M\.planToday\(/); assert.match(src('plan.js'), /HubMerge\.planToday\(/);
  assert.doesNotMatch(src('hub.js'), /M\.plan\(/);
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
// ---- 紅隊 B5 擋下的情境 ----
const HOUR = 36e5;
t('B5-02 時鐘快一天的裝置按了清除（qz 在未來）：不會刪掉正常裝置之後的錯題、測驗、弱點，未來的 qz 作廢', () => {
  const fast = { units: {}, qwrong: {}, sessions: [], qz: now + DAY };
  const mine = { units: { u1: { wrong: 1, streak: 0, weak: true, wTs: now + 3 * HOUR, src: '測驗：q1' } }, qwrong: { q1: { n: 1, ts: now + 3 * HOUR } },
    sessions: [{ id: 's1', t0: now + 3 * HOUR - 60000, t1: now + 3 * HOUR, it: [{ q: 'q1' }] }] };
  for (const r of [M.mergeState(mine, fast, now + 3 * HOUR + 1000), M.mergeState(fast, mine, now + 3 * HOUR + 1000)]) {
    assert.equal(r.state.qwrong.q1.n, 1); assert.equal(r.state.sessions.length, 1); assert.equal(r.state.units.u1.weak, true);
    assert.equal(r.state.qz || 0, 0, '未來的清除時間不留在合併結果裡（寫回雲端後也就修好了）');
  }
  // 年份錯成 2030 的那一次清除：之後每天同步都不受影響；時鐘正常的裝置清除（qz ≤ 現在）照常生效
  const y2030 = { units: {}, qwrong: {}, qz: Date.UTC(2030, 0, 1) };
  assert.ok(M.mergeState({ units: {}, qwrong: { q9: { n: 1, ts: now + 5 * DAY } } }, y2030, now + 5 * DAY + 1).state.qwrong.q9);
  assert.equal(M.mergeState({ units: {}, qwrong: { q9: { n: 1, ts: now - DAY } } }, { units: {}, qz: now }, now + 1).state.qwrong.q9, undefined);
});
t('B5-02 排程：未來時間的那份遇到時間正常的一律讓；只有它一份時留下，時間改成現在、間隔不變', () => {
  const fast = { units: { u: { fsrs: { ...f(now + DAY, now + 4 * DAY), reps: 2 } } } };
  const mine = { units: { u: { fsrs: { ...f(now + 2 * HOUR, now + 3 * DAY), reps: 3 } } } };
  const at = now + 2 * HOUR + 1000;
  assert.equal(M.mergeState(mine, fast, at).state.units.u.fsrs.reps, 3);
  assert.equal(M.mergeState(mine, fast, at).changed, false, '本機剛做的這次複習不會被換掉');
  assert.equal(M.mergeState(fast, mine, at).state.units.u.fsrs.reps, 3);
  const alone = M.mergeState({ units: {} }, fast, at).state.units.u.fsrs;
  assert.deepEqual([alone.reps, alone.lastReview, alone.due - alone.lastReview], [2, at, 3 * DAY]);
  // 容忍值以內（2 分鐘）的時鐘誤差照一般「較新的贏」
  const near = { units: { u: { fsrs: { ...f(at + 60000, at + DAY), reps: 9 } } } };
  assert.equal(M.mergeState(mine, near, at).state.units.u.fsrs.reps, 9);
});
t('B5-02 clearNow：本機的時間戳比時鐘超前也清得掉，寫出的 qz 不會落在未來太遠', () => {
  const s = { units: { u: { wrong: 2, weak: true, wTs: now + 30000 } }, qwrong: { q1: { n: 1, ts: now + 30000 }, q2: { n: 1, ts: now + 9 * DAY } }, sessions: [], attempts: [] };
  const qz = M.clearNow(s, now);
  assert.deepEqual([Object.keys(s.qwrong).length, s.units.u.wrong, s.units.u.weak, s.qz], [0, 0, false, qz]);
  assert.ok(qz > now && qz <= now + M.TOL, 'qz 仍在容忍值以內，別台不會把它當成未來而作廢');
});
t('B5-05 每日新單元：依 npdTs 取較晚改的那份，不看每次作答都會變的 savedAt；沒有 npdTs 的舊資料輸給有的', () => {
  const desk = { units: {}, prefs: { newPerDay: 50, npdTs: now, introduced: {} }, savedAt: now };
  const ipad = { units: {}, prefs: { newPerDay: 20, introduced: {} }, savedAt: now + HOUR }; // 舊分頁之後又做了一次複習
  assert.equal(M.mergeState(ipad, desk, now + HOUR).state.prefs.newPerDay, 50);
  assert.equal(M.mergeState(desk, ipad, now + HOUR).state.prefs.newPerDay, 50);
  const back = { units: {}, prefs: { newPerDay: 20, npdTs: now + 2 * HOUR }, savedAt: now + 2 * HOUR }; // 之後改回 20
  assert.deepEqual([M.mergeState(desk, back, now + DAY).state.prefs.newPerDay, M.mergeState(back, desk, now + DAY).state.prefs.npdTs], [20, now + 2 * HOUR]);
  // 兩邊都是舊資料（沒有 npdTs）：改過的值（不是預設 20）贏，結果與合併順序無關
  const o1 = { units: {}, prefs: { newPerDay: 20 }, savedAt: 9 }, o2 = { units: {}, prefs: { newPerDay: 30 }, savedAt: 1 };
  assert.deepEqual([M.mergeState(o1, o2, now).state.prefs.newPerDay, M.mergeState(o2, o1, now).state.prefs.newPerDay], [30, 30]);
});
t('B5-06 清除後才答錯的那一份只算清除後那一次，合併順序不影響', () => {
  const Q = now - DAY, T = now - HOUR;
  const desk = { units: { u1: { wrong: 0, streak: 0, weak: false } }, qwrong: {}, qz: Q }; // 桌機清除了
  const ipad = { units: { u1: { wrong: 4, streak: 0, weak: true, wTs: T } }, qwrong: { q1: { n: 4, ts: T } } }; // iPad 不知道，累計 3 次後又錯 1 次
  for (const m of [M.mergeState(ipad, desk, now).state, M.mergeState(desk, ipad, now).state]) assert.deepEqual([m.qwrong.q1.n, m.units.u1.wrong, m.units.u1.weak, m.qz], [1, 1, true, Q]);
  // 紅隊的最小反例：三份紀錄不管先併哪兩份結果都一樣
  const a = { units: { u0: { wrong: 3 } } }, b = { units: { u0: { wTs: T } } }, c = { qz: Q };
  const mg = (x, y) => M.mergeState(x, y, now).state;
  assert.deepEqual(mg(mg(a, b), c), mg(a, mg(b, c)));
  // 已經知道這次清除的裝置（qz 相同）之後累計的次數照算
  const known = { units: {}, qwrong: { q1: { n: 3, ts: T } }, qz: Q };
  assert.equal(mg(known, desk).qwrong.q1.n, 3);
});
t('B5-04 雲端或本機有壞值：不拋例外，壞掉的單元、錯題、測驗不會併進來', () => {
  const local = { units: { u1: { wrong: 1 }, u2: 7 }, qwrong: { q1: { n: 1, ts: 1 }, q2: null }, sessions: 'x', prefs: null };
  const remote = { units: { u1: 5, u3: null, u4: { seen: 3 } }, qwrong: { q1: null, q3: 'x' }, sessions: [null, 3, { id: 'a', it: [] }, { id: 'b' }], prefs: 'p', qz: 'x' };
  const m = M.mergeState(local, remote, now).state;
  assert.deepEqual([m.units, m.qwrong, m.sessions], [{ u1: { wrong: 1 }, u4: { seen: 3 } }, { q1: { n: 1, ts: 1 } }, [{ id: 'a', it: [] }]]);
  for (const bad of [5, 'x', [], [1], true]) { assert.equal(M.mergeState(local, bad, now).changed, false); assert.ok(M.mergeState(bad, remote, now).state.units.u4); }
  assert.equal(M.mergeState({ units: 'x', qwrong: 3 }, { units: null, qwrong: [] }, now).state.units.constructor, Object);
  assert.equal(M.summarize({ units: { a: 5, b: { fsrs: 'x' } } }, 3, now).learned, 0);
  assert.equal(M.clearQuiz({ units: { a: null }, qwrong: 5, sessions: [null], attempts: [null, 3] }, now), true);
});
t('B5-18 兩台各 60 次測驗、對方的都比較舊：合併結果和本機一樣時 changed=false', () => {
  const s = (id, t0) => ({ id, k: 'quiz', m: 'drill', t0, t1: t0 + 1000, n: 5, ok: 3, it: [] });
  const mine = { units: {}, sessions: Array.from({ length: 60 }, (_, i) => s('a' + i, now - 60 * HOUR + i * HOUR)) };
  const old = { units: {}, sessions: Array.from({ length: 60 }, (_, i) => s('b' + i, now - 90 * DAY + i * HOUR)) };
  const r = M.mergeState(mine, old, now);
  assert.equal(r.changed, false); assert.deepEqual(r.state.sessions, mine.sessions);
  assert.equal(M.mergeState(old, mine, now).changed, true);
  // 同一毫秒開始的兩次測驗維持本機原來的先後（不會因為重排而誤報有變動）
  const tie = { units: {}, sessions: [s('z', now), s('a', now)] };
  assert.equal(M.mergeState(tie, clone(tie), now).changed, false);
});
t('b7 N1 時鐘快一天時答錯並上雲，修好時鐘後清除：雲端那份（時間還在未來）合併時一起清掉，不會復活', () => {
  const fast = now + DAY, T2 = now + 10 * 60000;
  const wrong = () => ({ units: { u1: { wrong: 2, streak: 0, weak: true, wTs: fast, src: '測驗：q1' } }, qwrong: { q1: { n: 2, ts: fast } },
    sessions: [{ id: 'A-1', k: 'quiz', m: 'drill', t0: fast - 60000, t1: fast, n: 2, ok: 0, it: [{ q: 'q1' }] }] });
  const cloud = wrong(), mine = wrong();
  M.clearNow(mine, T2); // 同一台：時鐘修好後按清除（本機那份先修成現在再清）
  for (const m of [M.mergeState(mine, cloud, T2 + 60000).state, M.mergeState(cloud, mine, T2 + 60000).state]) {
    assert.deepEqual([Object.keys(m.qwrong).length, m.units.u1.weak, m.units.u1.wrong, m.sessions.length], [0, false, 0, 0]);
  }
  // 另一台（時鐘正常）拿到的是已修好時間的那份，之後清除；時鐘快那台再上傳原始那份也不會復活
  const B = M.mergeState({ units: {} }, wrong(), now + 5 * 60000).state;
  M.clearNow(B, now + 15 * 60000);
  const m = M.mergeState(B, wrong(), now + 16 * 60000).state;
  assert.deepEqual([Object.keys(m.qwrong).length, m.units.u1.weak, m.sessions.length], [0, false, 0]);
  // 沒有清除過：未來時間的紀錄照規則 2 留下、時間改成現在
  const keep = M.mergeState({ units: {} }, wrong(), now).state;
  assert.deepEqual([keep.qwrong.q1.ts, keep.units.u1.weak, keep.sessions.length], [now, true, 1]);
});
// ---- b9 變異測試補的斷言（K-M02、M19、M23、M24：原本這些變異改了也沒有測試會失敗） ----
{
  const HOUR = 36e5;
  t('K-M02 時間戳恰好等於 now+TOL 也算未來：輸給正常時間', () => {
    const a = { units: { u: { wrong: 3, wTs: now + M.TOL } } }, b = { units: { u: { wrong: 1, wTs: now - HOUR } } };
    assert.equal(M.mergeState(a, b, now).state.units.u.wrong, 1);
  });
  t('K-M19 每日新單元：未來的 npdTs 輸給正常時間的 npdTs', () => {
    const ok = { units: {}, prefs: { newPerDay: 50, npdTs: now - HOUR } }, fut = { units: {}, prefs: { newPerDay: 30, npdTs: now + DAY } };
    assert.equal(M.mergeState(ok, fut, now).state.prefs.newPerDay, 50);
    assert.equal(M.mergeState(fut, ok, now).state.prefs.newPerDay, 50);
  });
  t('K-M24 本機沒有紀錄：採用雲端時也套規則 2（修未來時間）與規則 3（清除前的丟掉），且不回傳同一個物件', () => {
    // b9 原版斷言「未來時間的錯題改成現在」：第 2 輪 b7 N1 之後，有有效清除時間時未來時間的刷題紀錄一律算清除前（規則 2），改用複習排程驗規則 2
    const remote = { qz: now - DAY, qwrong: { old: { n: 2, ts: now - 2 * DAY }, keep: { n: 1, ts: now - HOUR }, fut: { n: 1, ts: now + DAY } }, units: { u: { fsrs: f(now + DAY, now + 3 * DAY) } }, sessions: [] };
    const r = M.mergeState(null, remote, now);
    assert.equal(r.changed, true);
    assert.deepEqual(Object.keys(r.state.qwrong), ['keep'], '清除前（含時間在未來的）錯題要丟掉');
    assert.deepEqual([r.state.units.u.fsrs.lastReview, r.state.units.u.fsrs.due], [now, now + 2 * DAY], '未來的複習時間改成現在，到期日跟著平移');
    assert.notEqual(r.state, remote, '不可直接沿用雲端物件');
  });
  t('K-M23 JSON 帶 __proto__ 鍵的紀錄：合併結果的 units／qwrong 原型不被換掉', () => {
    const a = JSON.parse('{"units":{},"qwrong":{"q1":{"n":1,"ts":1}}}'), b = JSON.parse('{"units":{"__proto__":{"wrong":9,"wTs":5}},"qwrong":{"__proto__":{"n":7,"ts":9}}}');
    for (const s of [M.mergeState(a, b, now).state, M.mergeState(b, a, now).state]) {
      assert.equal(Object.getPrototypeOf(s.qwrong), Object.prototype); assert.equal(Object.getPrototypeOf(s.units), Object.prototype);
      assert.equal(s.qwrong.n, undefined); assert.equal(s.units.wrong, undefined);
    }
  });
}
const planHtmlSrc = () => { const src = require('node:fs').readFileSync(new URL('../shared/hub.js', import.meta.url), 'utf8'); const i = src.indexOf('  function planHtml(u) {'), j = src.indexOf('\n  }\n', i); return new Function('M', 'lsGet', 'exams', src.slice(i, j + 4) + '; return planHtml;'); };
const ymdAt = (at, d) => { const x = new Date(at + d * DAY); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
const dkey = (at) => { const x = new Date(at); return x.getFullYear() + '-' + (x.getMonth() + 1) + '-' + x.getDate(); };
t('B12-04 首頁考試計畫的文字照實際狀態講：明天考還沒學完要今天學完、全學過不說「一輪」、剩 2 天說「今天」、沒有到期不說「0 個」', () => {
  const at = Date.now();
  const st = (n, due) => { const units = {}; for (let i = 0; i < n; i++) units['u' + i] = { fsrs: f(at - DAY, i < due ? at - 1000 : at + 5 * DAY) }; return { units }; };
  const html = (n, due, d) => planHtmlSrc()(M, (k) => (k === 'k' ? st(n, due) : null), { x: ymdAt(at, d) })({ id: 'x', ls: 'k', total: 291 });
  let h = html(0, 0, 1);
  assert.match(h, /明天就考：今天把還沒學的 <b>291<\/b> 個學完（約 218 分鐘）。/); assert.doesNotMatch(h, /不學新的|0<\/b> [項個]/); assert.match(h, /時間不夠/);
  assert.match(html(291, 0, 1), /明天就考：全部都學過了，今天沒有到期的複習。<\/div>$/);
  assert.match(html(291, 5, 1), /明天就考：把到期的 <b>5<\/b> 個複習完（約 1 分鐘）。/);
  h = html(0, 0, 2); assert.match(h, /還有 <b>2<\/b> 天。還沒學的要在今天學完，考前最後一天只複習、不學新的。今天還要新學 <b>291<\/b> 個（約 218 分鐘）。/); assert.doesNotMatch(h, /前 1 天|全部學過一輪/);
  h = html(291, 3, 10); assert.match(h, /全部都學過了，每天複習到期的就好。今天還要複習到期的 <b>3<\/b> 個（約 1 分鐘）。<\/div>$/); assert.doesNotMatch(h, /全部學過一輪|單元頁的複習會照這個量排/);
  h = html(100, 3, 10); assert.match(h, /還沒學的平均分到前 9 天，每天新學約 <b>22<\/b> 個，考前最後一天只複習、不學新的。今天還要新學 <b>22<\/b> 個、複習到期的 <b>3<\/b> 個（約 17 分鐘）。單元頁的複習會照這個量排。/); assert.match(h, /全部學過一輪/);
});
t('b16／b17 F17 計畫文字：0 的量不講、量詞「個」時間「分鐘」、剩餘量比天數少不說「前 N 天每天新學 1」、警語不叫人「提早開始」', () => {
  const at = Date.now();
  const st = (n, due) => { const units = {}; for (let i = 0; i < n; i++) units['u' + i] = { fsrs: f(at - DAY, i < due ? at - 1000 : at + 5 * DAY) }; return { units }; };
  const html = (n, due, d, total = 145) => planHtmlSrc()(M, (k) => (k === 'k' ? st(n, due) : null), { x: ymdAt(at, d) })({ id: 'x', ls: 'k', total });
  let h = html(0, 0, 200); // 145 個、200 天後考：每天 1 個、145 天學完（原本說「前 199 天每天新學 1」）
  assert.match(h, /還有 <b>200<\/b> 天。每天新學 <b>1<\/b> 個，約 145 天學完，考前最後一天只複習、不學新的。今天還要新學 <b>1<\/b> 個（約 1 分鐘）。/); assert.doesNotMatch(h, /前 199 天/);
  h = html(145, 0, 30); assert.match(h, /全部都學過了，每天複習到期的就好。今天沒有到期的複習。<\/div>$/); assert.doesNotMatch(h, /<b>0<\/b>|約 0 分/);
  h = html(0, 0, 3, 365); assert.match(h, /今天還剩的量超過 90 分鐘/); assert.doesNotMatch(h, /提早開始/);
  for (const [n, due, d, total] of [[0, 0, 1, 291], [291, 5, 1, 291], [0, 0, 2, 291], [100, 3, 10, 291], [0, 0, 200, 145], [145, 0, 30, 145], [0, 0, 3, 192], [10, 10, 0, 50]]) {
    const x = html(n, due, d, total).replace(/<[^>]+>/g, '');
    assert.doesNotMatch(x, /[0-9] ?[項張卡]|到期的卡|[0-9] 分[^鐘]|約 0 |新學約? ?[0-9]+(?![0-9]| 個)/, x);
  }
  // 非法日期當成沒填，不說「已經過了」
  for (const bad of ['2026-02-30', '2026-13-01', 'abc', '20261-01-01', '2026-1-5', 12345, {}, null]) {
    assert.equal(M.plan({ total: 10, learned: 0 }, bad, at), null, String(bad));
    const x = planHtmlSrc()(M, () => null, { x: bad })({ id: 'x', ls: 'k', total: 10 });
    assert.match(x, /沒填也沒關係/); assert.doesNotMatch(x, /已經過了/);
  }
  assert.equal(M.plan({ total: 10, learned: 0 }, '2020-01-01', at).past, true, '真的過去的日期照舊');
});
t('b15 N15-05／b16 N6 今天把配額學完之後：不再同列顯示「還沒學的 N 個」；配額不變、todo 與分鐘數是剩下的（b15 PLAN-intro）', () => {
  const day = new Date(); day.setHours(9, 0, 0, 0); const at = +day, key = dkey(at);
  const mk = (n, today) => { const units = {}; for (let i = 0; i < n; i++) units['u' + i] = { fsrs: f(i < today ? at - 1000 : at - 3 * DAY, at + 5 * DAY) }; return { units, prefs: { introduced: today ? { [key]: today } : {} } }; };
  // 288 個、明天考、今天開始前學了 278：配額 10
  let p = M.planToday(mk(278, 0), 288, ymdAt(at, 1), at);
  assert.deepEqual([p.newPerDay, p.unlearned, p.todo, p.minutes], [10, 10, 10, 8]);
  p = M.planToday(mk(288, 10), 288, ymdAt(at, 1), at); // 今天把 10 個學完之後
  assert.deepEqual([p.newPerDay, p.unlearned, p.todo, p.minutes], [10, 0, 0, 0], '配額仍是 10（單元頁照它排），但還沒學的是 0');
  const real = Date.now; Date.now = () => at;
  try {
    const h = planHtmlSrc()(M, (k) => (k === 'k' ? mk(288, 10) : null), { x: ymdAt(at, 1) })({ id: 'x', ls: 'k', total: 288 });
    assert.match(h, /明天就考：全部都學過了，今天沒有到期的複習。<\/div>$/); assert.doesNotMatch(h, /還沒學的|時間不夠/);
    // 後天考、192 個今天全學完：不再叫人學 192 個，也不出「超過 90 分鐘」
    const h2 = planHtmlSrc()(M, (k) => (k === 'k' ? mk(192, 192) : null), { x: ymdAt(at, 2) })({ id: 'x', ls: 'k', total: 192 });
    assert.match(h2, /全部都學過了/); assert.doesNotMatch(h2, /新學|90 分鐘|時間不夠/);
    // 30 天後考、今天的配額學了一半：講剩下的；學完：「今天的量做完了」
    const q = M.planToday(mk(100, 0), 300, ymdAt(at, 30), at).newPerDay; // 7
    let h3 = planHtmlSrc()(M, (k) => (k === 'k' ? mk(103, 3) : null), { x: ymdAt(at, 30) })({ id: 'x', ls: 'k', total: 300 });
    assert.match(h3, new RegExp('每天新學約 <b>' + q + '</b> 個.*今天還要新學 <b>' + (q - 3) + '</b> 個'));
    h3 = planHtmlSrc()(M, (k) => (k === 'k' ? mk(100 + q, q) : null), { x: ymdAt(at, 30) })({ id: 'x', ls: 'k', total: 300 });
    assert.match(h3, /今天的量做完了。/); assert.doesNotMatch(h3, /今天還要/);
  } finally { Date.now = real; }
  // 今天已新學的要從「今天開始前的已學數」扣掉：40 個、今天學了 30 個（其中 30 個是今天新學的）、4 天後考 → 配額 ceil(40/3)=14，不是 ceil(10/3)=4
  p = M.planToday(mk(30, 30), 40, ymdAt(at, 4), at);
  assert.deepEqual([p.newPerDay, p.todo, p.unlearned], [14, 0, 10]);
});
t('b15 N15-03 已學數只算排得進複習的構造：測驗答對過、圖上沒有框的不算已學也不算到期；「全部都學過了」只在真的學完時出現', () => {
  const at = Date.now(), units = {};
  for (let i = 0; i < 287; i++) units['u' + i] = { fsrs: f(at - DAY, at + 5 * DAY) }; // 288 個有框的學了 287 個
  units['lentiform-nucleus'] = { fsrs: f(at - 3 * DAY, at - 1000) }; // 沒有框、測驗答對留下的紀錄（而且到期了）
  const st = { units }, keys = Array.from({ length: 288 }, (_, i) => 'u' + i), u = { id: 'neuro', ls: 'k', total: 288, noFrame: ['lentiform-nucleus', 'x', 'y'] };
  let s = M.summarize(st, 288, at); assert.equal(s.learned, 288, '只知道總數時分不出來（舊呼叫法）');
  s = M.summarize(st, { keys }, at); assert.deepEqual([s.learned, s.total, s.due], [287, 288, 0], '單元頁：照 VR.rvUnits 的清單');
  s = M.summarize(st, M.scope(u, null), at); assert.deepEqual([s.learned, s.total, s.due], [287, 288, 0], '首頁：照 units.js 的 noFrame');
  assert.ok(s.last >= at - DAY, '上次練習時間照舊');
  assert.equal(M.planToday(st, { keys }, ymdAt(at, 10), at).newPerDay, 1); assert.equal(M.planToday(st, M.scope(u, null), ymdAt(at, 10), at).newPerDay, 1);
  const h = planHtmlSrc()(M, (k) => (k === 'k' ? st : null), { neuro: ymdAt(at, 10) })(u);
  assert.match(h, /還沒學的今天就能學完，考前最後一天只複習、不學新的。今天還要新學 <b>1<\/b> 個/); assert.doesNotMatch(h, /全部都學過了/);
  // 首頁與單元頁用的都是 units.js／rvUnits 的範圍，不是 u.total 這個數字
  const src = (x) => require('node:fs').readFileSync(new URL('../shared/' + x, import.meta.url), 'utf8');
  assert.match(src('hub.js'), /M\.planToday\(lsGet\(u\.ls\), M\.scope\(u, lsGet\('hub_fix_' \+ u\.id\)\)/); assert.match(src('plan.js'), /planToday\(VR\.Store\.mem, \{ keys: /);
});
t('b15 N15-04 管理員校正幫沒有框的構造補了框：首頁分母算回來、它沒學就不說「全部都學過了」；壞掉的校正快取不丟例外', () => {
  const at = Date.now(), units = {};
  for (let i = 0; i < 288; i++) units['u' + i] = { fsrs: f(at - DAY, at + 5 * DAY) };
  const u = { id: 'neuro', ls: 'k', total: 288, noFrame: ['a', 'b', 'c'] }, fix = { 'fig|v1': [{ u: 'u1', box: [1, 1, 5, 5] }, { u: 'b', box: [2, 2, 5, 5] }] };
  assert.deepEqual(M.scope(u, null), { total: 288, skip: ['a', 'b', 'c'] });
  assert.deepEqual(M.scope(u, fix), { total: 289, skip: ['a', 'c'] });
  let s = M.summarize({ units }, M.scope(u, fix), at); assert.deepEqual([s.learned, s.total], [288, 289]);
  const html = (st) => planHtmlSrc()(M, (k) => (k === 'k' ? st : k === 'hub_fix_neuro' ? fix : null), { neuro: ymdAt(at, 10) })(u);
  assert.doesNotMatch(html({ units }), /全部都學過了/); assert.match(html({ units }), /今天還要新學 <b>1<\/b> 個/);
  units.b = { fsrs: f(at - DAY, at + 5 * DAY) }; s = M.summarize({ units }, M.scope(u, fix), at);
  assert.deepEqual([s.learned, s.total], [289, 289]); assert.match(html({ units }), /全部都學過了/);
  for (const bad of ['x', 7, [], { k: 'x' }, { k: [null, 1, 'b', { u: {} }] }, { __proto__: null }]) assert.deepEqual(M.scope(u, bad), { total: 288, skip: ['a', 'b', 'c'] });
  assert.deepEqual(M.scope({ total: 5 }, fix), { total: 5, skip: [] }); assert.deepEqual(M.scope(null, null), { total: 0, skip: [] });
  assert.equal(M.summarize({ units: { __proto__: { fsrs: f(at, at) } } }, M.scope({ total: 5, noFrame: ['__proto__'] }, null), at).learned, 0);
});
t('b15 PLAN-cap 已學數不超過總數（本機有資料裡已經沒有的舊構造紀錄時）；needDays＝照每天的配額幾天學完', () => {
  const at = Date.now(), units = {};
  for (let i = 0; i < 12; i++) units['u' + i] = { fsrs: f(at - DAY, at + 5 * DAY) };
  const s = M.summarize({ units }, 10, at); assert.deepEqual([s.learned, s.total], [10, 10]);
  assert.equal(M.summarize({ units }, M.scope({ total: 10 }, null), at).learned, 10);
  assert.equal(M.summarize({ units }, 0, at).learned, 12, '不知道總數（0）時照實際數');
  const today = Date.parse('2026-11-29T00:00:00');
  assert.equal(M.plan({ total: 145, learned: 0 }, ymdAt(today, 200), today).needDays, 145); // 每天 1 個
  for (const [n, L] of [[10, 9], [10, 4], [5, 4], [192, 29], [9, 9]]) { // 還沒學的不比天數少：每天重算配額，學到最後一個學習日
    let left = n, d = 0; while (left > 0) { left -= Math.ceil(left / (L - d)); d++; }
    assert.equal(d, L, `${n} 個 ${L} 天實際要 ${d} 天`); assert.equal(M.plan({ total: n, learned: 0 }, ymdAt(today, L + 1), today).needDays, L);
  }
});
t('b18 F8 小部位歸零紀錄（merged 標記）一律贏過沒有標記的舊紀錄，不比時間：搬的那台時鐘快（wTs 在未來）也一樣；交換、冪等', () => {
  const at = Date.now(), zero = { wrong: 0, streak: 0, weak: false, wTs: at + 60 * 60000, merged: 1 }; // 時鐘快 1 小時的那台留下的
  const old = { wrong: 2, streak: 0, weak: true, wTs: at - DAY, fsrs: f(at - DAY, at + DAY), seen: at - 2 * DAY };
  for (const [x, y] of [[zero, old], [old, zero]]) {
    const u = M.mergeUnit(clone(x), clone(y), at + M.TOL); assert.deepEqual(u, zero, '舊紀錄（錯 2、排程、看過）不可贏或混進歸零紀錄');
    const r = M.mergeState({ units: { s: clone(x) } }, { units: { s: clone(y) } }, at).state.units.s;
    assert.equal(r.merged, 1); assert.equal(r.wrong, 0); assert.ok(!r.fsrs && !r.seen, JSON.stringify(r));
  }
  assert.deepEqual(M.mergeUnit(clone(zero), clone(zero)), zero, '兩邊都有標記：照一般規則（冪等）');
  const c = M.mergeState({ units: { s: clone(zero) } }, {}, at).state; M.clearQuiz(c, at + 2 * 60 * 60000, Infinity);
  assert.equal(c.units.s.merged, 1, '清除刷題紀錄後標記還在');
});
console.log(`\n${n} passed`);
