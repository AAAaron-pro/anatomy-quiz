// shared/merge.js 的性質測試（隨機紀錄）：交換、結合、冪等、吸收、單調、清除不復活、測驗上限、未來時間、壞值不拋例外。
// 用法：node tests/merge_props.test.mjs [組數=1500] [seed=1]
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const require = createRequire(import.meta.url);
const M = require('../shared/merge.js');
const N = +process.argv[2] || 1500, SEED = +process.argv[3] || 1;
const DAY = 864e5, NOW = Date.UTC(2026, 11, 1), T0 = NOW - 31 * DAY, CAP = NOW + M.TOL;

let s = SEED >>> 0;
const rnd = () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const ri = (n) => Math.floor(rnd() * n), pick = (a) => a[ri(a.length)], chance = (p) => rnd() < p;
const clone = (x) => JSON.parse(JSON.stringify(x));

// App 會寫出來的紀錄。mode：'plain' 各裝置不同毫秒；'ties' 時間戳只有 4 個值（逼出同毫秒）；'future' 一成的時間戳在未來（裝置時鐘快了）
function gen(dev, mode) {
  const ts = () => mode === 'ties' ? T0 + ri(4) * DAY : mode === 'future' && chance(.1) ? NOW + M.TOL + ri(400 * 24) * 36e5 : T0 + ri(30 * 24 * 60) * 60000 + dev;
  const st = { v: 2, units: {}, qwrong: {}, sessions: [], prefs: { newPerDay: pick([10, 20, 30, 50]), introduced: {} }, qz: 0, savedAt: ts() };
  if (chance(.4)) st.prefs.npdTs = ts();
  for (let i = ri(6); i > 0; i--) {
    const u = { wrong: 0, streak: 0, weak: false };
    if (chance(.6)) { const l = ts(); u.fsrs = { lastReview: l, due: l + (1 + ri(9)) * DAY, stability: 1 + ri(20), difficulty: 1 + ri(9), reps: 1 + ri(5), lapses: ri(3) }; }
    if (chance(.5)) u.seen = ts();
    if (chance(.5)) { u.wTs = ts(); u.wrong = 1 + ri(4); u.weak = chance(.6); u.streak = u.weak ? ri(2) : 2; if (chance(.7)) u.src = '測驗：q' + ri(9); }
    else if (chance(.2)) u.wrong = 1 + ri(4); // 沒有 wTs 的舊資料
    st.units['u' + ri(6)] = u;
  }
  for (let i = ri(5); i > 0; i--) st.qwrong['q' + ri(6)] = { n: ri(4), ts: ts() };
  if (chance(.7)) { st.favs = {}; for (let i = ri(5); i > 0; i--) st.favs['f' + ri(3) + '|v' + ri(3)] = { t: ts(), on: chance(.6) }; } // 收藏圖譜（取消的留 on:false）；舊紀錄沒有這欄
  const seen = {};
  for (let i = chance(.08) ? 55 + ri(6) : ri(5); i > 0; i--) {
    const t0 = ts(), id = 's' + (chance(.5) ? 'x' + ri(8) : dev + '-' + i);
    if (seen[id]) continue; seen[id] = 1;
    st.sessions.push({ id, k: 'quiz', m: 'drill', sc: '全部', t0, t1: t0 + ri(30) * 60000, n: 1 + ri(20), ok: ri(5), it: chance(.5) ? [{ q: 'q' + ri(6), a: ri(4) }] : [] });
  }
  st.sessions.sort((a, b) => a.t0 - b.t0);
  for (let i = ri(3); i > 0; i--) st.prefs.introduced['2026-11-' + String(1 + ri(5)).padStart(2, '0')] = 1 + ri(20);
  if (chance(.25)) { st.qz = ts(); M.clearQuiz(st, st.qz); }
  return st;
}
const sortKeys = (x) => Array.isArray(x) ? x.map(sortKeys) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, sortKeys(x[k])])) : x;
// 只比會上雲的欄位（cloud.js slim）；sessions 依 id 排（同毫秒的先後不算差異）
const canon = (st) => JSON.stringify(sortKeys({ units: st.units || {}, qwrong: st.qwrong || {}, qz: +st.qz || 0, sessions: [...(st.sessions || [])].sort((a, b) => (a.id < b.id ? -1 : 1)), favs: st.favs || {}, prefs: st.prefs || {} }));
const mg = (a, b) => M.mergeState(clone(a), clone(b), NOW).state;
const ch = (a, b) => M.mergeState(clone(a), clone(b), NOW).changed;
const sane = (t) => { t = +t || 0; return t > 0 && t < CAP ? t : 0; };
const vqz = (x) => { const q = +x.qz || 0; return q > 0 && q <= CAP ? q : 0; };
const last = (u) => (u && u.fsrs ? +u.fsrs.lastReview || 0 : 0);
const both = (a, b, f) => Object.keys({ ...a[f], ...b[f] });
const stamps = (m) => [...Object.values(m.units).flatMap((u) => [last(u), u.wTs]), ...Object.values(m.qwrong).map((x) => x.ts), ...m.sessions.flatMap((x) => [x.t0, x.t1]), ...Object.values(m.favs || {}).map((x) => x.t), m.prefs.npdTs].map((t) => +t || 0);

// [名稱, 幾份紀錄, 哪些模式, 違反時回傳 true]
const props = [
  ['交換 merge(a,b)≡merge(b,a)', 2, 'plain ties future', (a, b) => canon(mg(a, b)) !== canon(mg(b, a))],
  ['結合 merge(merge(a,b),c)≡merge(a,merge(b,c))', 3, 'plain ties', (a, b, c) => canon(mg(mg(a, b), c)) !== canon(mg(a, mg(b, c)))],
  ['冪等 merge(a,a)=a 且 changed=false', 1, 'plain ties', (a) => ch(a, a) || canon(mg(a, a)) !== canon(a)],
  ['吸收 merge(a,b) 再併 a 或 b 都不再變動（同步不會來回震盪）', 2, 'plain ties future', (a, b) => { const m = mg(a, b); return ch(m, a) || ch(m, b) || ch(m, m); }],
  ['單調：正常時間的排程 lastReview 不倒退', 2, 'plain ties future', (a, b) => { const m = mg(a, b); return both(a, b, 'units').some((k) => last(m.units[k]) < Math.max(sane(last(a.units[k])), sane(last(b.units[k])))); }],
  ['單調：看過（seen）不消失且取最早', 2, 'plain ties', (a, b) => { const m = mg(a, b); return both(a, b, 'units').some((k) => { const x = +(a.units[k] || {}).seen || 0, y = +(b.units[k] || {}).seen || 0; return (+(m.units[k] || {}).seen || 0) !== (x && y ? Math.min(x, y) : x || y); }); }],
  ['單調：有效的清除時間取最大、每天已新學數逐日取最大', 2, 'plain ties future', (a, b) => { const m = mg(a, b), ia = a.prefs.introduced, ib = b.prefs.introduced; return (+m.qz || 0) !== Math.max(vqz(a), vqz(b)) || Object.keys({ ...ia, ...ib }).some((d) => m.prefs.introduced[d] !== Math.max(+ia[d] || 0, +ib[d] || 0)); }],
  ['單調：清除之後、時間正常的錯題與弱點不消失、時間不倒退', 2, 'plain ties future', (a, b) => { const m = mg(a, b), qz = Math.max(vqz(a), vqz(b)); const lost = (f, tk) => both(a, b, f).some((k) => { const t = Math.max(sane((a[f][k] || {})[tk]), sane((b[f][k] || {})[tk])); return t >= qz && (+(m[f][k] || {})[tk] || 0) < t; }); return lost('qwrong', 'ts') || lost('units', 'wTs'); }],
  ['清除刷題紀錄後舊資料不復活', 2, 'plain ties future', (a, b) => { const m = mg(a, b), qz = +m.qz || 0; return !!qz && (Object.values(m.qwrong).some((x) => (+x.ts || 0) < qz) || m.sessions.some((x) => (+(x.t1 || x.t0) || 0) < qz) || Object.values(m.units).some((u) => (+u.wTs || 0) < qz && ((+u.wrong || 0) || u.weak || (+u.streak || 0) || 'src' in u))); }],
  ['測驗紀錄依 id 聯集、最多 SESS_MAX 次', 2, 'plain ties future', (a, b) => { const m = mg(a, b), qz = +m.qz || 0, ids = new Set(m.sessions.map((x) => x.id)); const all = new Set([...a.sessions, ...b.sessions].filter((x) => x.t1 >= qz && !(qz && x.t1 >= CAP)).map((x) => x.id)); /* 未來時間的測驗遇到有效的清除＝清除前（b7 N1） */ return ids.size !== m.sessions.length || m.sessions.length !== Math.min(all.size, M.SESS_MAX); }],
  ['b7 N1 有效的清除時間遇到未來時間的錯題、測驗、弱點：一律當清除前丟掉，留下的都來自時間正常、不早於清除的那份', 2, 'future', (a, b) => {
    const m = mg(a, b), qz = Math.max(vqz(a), vqz(b)); if (!qz) return false;
    const from = (f, k, tk, t) => [a, b].some((x) => { const v = (x[f] || {})[k]; return v && sane(v[tk]) >= qz && +v[tk] === t; });
    return Object.keys(m.qwrong).some((q) => !from('qwrong', q, 'ts', +m.qwrong[q].ts)) ||
      Object.keys(m.units).some((k) => { const u = m.units[k]; return (u.weak || +u.wrong) && !from('units', k, 'wTs', +u.wTs); }) ||
      m.sessions.some((x) => ![...a.sessions, ...b.sessions].some((y) => y.id === x.id && sane(y.t1) >= qz && y.t1 === x.t1));
  }],
  ['未來的時間：合併後不留未來的時間戳，未來的清除時間不刪任何時間正常的錯題', 2, 'future', (a, b) => { const m = mg(a, b); if ((+m.qz || 0) > CAP || stamps(m).some((t) => t >= CAP)) return true; return !Math.max(vqz(a), vqz(b)) && both(a, b, 'qwrong').some((q) => Math.max(sane((a.qwrong[q] || {}).ts), sane((b.qwrong[q] || {}).ts)) && !m.qwrong[q]); }],
];

let bad = 0;
for (const mode of ['plain', 'ties', 'future']) {
  const cnt = props.map(() => 0); let first = null;
  for (let i = 0; i < N; i++) {
    const st = [gen(1, mode), gen(2, mode), gen(3, mode)];
    props.forEach(([name, arity, modes, fails], j) => { if (modes.split(' ').includes(mode) && fails(...st.slice(0, arity))) { cnt[j]++; first = first || name + '\n' + st.slice(0, arity).map((x) => JSON.stringify(x)).join('\n'); } });
  }
  props.forEach(([name, , modes], j) => { if (modes.split(' ').includes(mode)) { console.log((cnt[j] ? 'FAIL' : 'PASS'), `[${mode}]`, name, `違反 ${cnt[j]}/${N}`); bad += cnt[j]; } });
  if (first) console.log('第一個反例：' + first);
}

// 壞值（雲端或本機被寫壞）：不拋例外，合併結果裡的單元、錯題一定是物件、sessions 一定是合格的陣列
const junk = () => pick([null, undefined, 0, 5, '', 'x', [], [1], {}, { a: 1 }, true, NaN, { n: 'x', ts: 'y' }, { id: 's', it: [] }, { id: 's', it: 'no' }, { fsrs: 5 }, { fsrs: { lastReview: 'z' } }, { wTs: {} }]);
const dirty = () => { const o = {}; for (const k of ['units', 'qwrong', 'sessions', 'attempts', 'prefs', 'favs', 'qz', 'savedAt']) if (chance(.8)) o[k] = chance(.4) ? junk() : k === 'sessions' || k === 'attempts' ? [junk(), junk()] : { u1: junk(), q1: junk(), introduced: junk(), newPerDay: junk(), __proto__: null }; return chance(.05) ? junk() : o; };
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
let thrown = 0, polluted = 0;
for (let i = 0; i < N * 4; i++) {
  const a = dirty(), b = chance(.5) ? dirty() : gen(1, 'plain');
  try {
    for (const m of [M.mergeState(a, b, NOW).state, M.mergeState(b, a, NOW).state]) {
      if (!isObj(m)) continue; // 兩邊都不是紀錄：原樣交回，交給 App 的 normalize
      M.summarize(m, 10, NOW); M.clearNow(clone(m), NOW);
      if (!isObj(a) || !isObj(b)) continue; // 另一邊不是紀錄＝沒有合併，本機原樣交回
      if ([m.units, m.qwrong, m.favs].some((x) => x !== undefined && (!isObj(x) || Object.values(x).some((v) => !isObj(v))))) polluted++;
      if (m.sessions !== undefined && (!Array.isArray(m.sessions) || m.sessions.some((x) => !isObj(x) || !x.id || !Array.isArray(x.it)))) polluted++;
    }
  } catch (e) { if (!thrown++) console.log('拋例外：', e.message, JSON.stringify(a), JSON.stringify(b)); }
}
console.log(thrown || polluted ? 'FAIL' : 'PASS', `壞值 ${N * 4} 組：拋例外 ${thrown}、合併結果留下壞值 ${polluted}`);
assert.equal(bad + thrown + polluted, 0);
console.log(`\n${props.length + 1} 條性質 × ${N} 組（seed ${SEED}）全部成立`);
