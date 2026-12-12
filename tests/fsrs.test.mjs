// runtime/app.js 的 fsrs() 數學回歸測試（紅隊 b3：B3-06 評分不單調、B3-07 R=1 灌分、B3-15 成長太慢）
// 從 app.js 原樣抽出 fsrs()（不載入整個 App）。app 是簡化版 FSRS（B12-09）：只有回想率曲線與「記得後的穩定度」是 FSRS v4，
// 難度更新、新卡初始穩定度、忘了後的穩定度、上下限是沿用 v1 的自訂數字（第 6 段鎖住，改了要一併改 app.js 的說明）。對照的 v4 公式與預設權重：
//   S' = S·(1 + e^w8·(11−D)·S^−w9·(e^{w10·(1−R)}−1)·{困難 w15｜記得 1｜很熟 w16})，R = (1 + t/(9S))^−1
//   w8..w10 = 1.49, 0.14, 0.94；w15 = 0.29；w16 = 2.61
// 用法：node tests/fsrs.test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = fs.readFileSync(path.join(ROOT, 'runtime/app.js'), 'utf8');
function grab(name) {
  const i = src.indexOf('  function ' + name + '(');
  if (i < 0) throw new Error('找不到 ' + name);
  let depth = 0;
  for (let k = src.indexOf('{', i); k < src.length; k++) { if (src[k] === '{') depth++; else if (src[k] === '}' && !--depth) return src.slice(i, k + 1); }
}
const fsrs = new Function(grab('fsrs') + '\nreturn fsrs;')();
const DAY = 864e5, T0 = Date.UTC(2026, 11, 8, 4);
let pass = 0, fail = 0;
const check = (name, ok, note) => { if (ok) pass++; else fail++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (note ? '  → ' + note : '')); };
const R = (t, S) => Math.pow(1 + t / (9 * S), -1);
const v4 = (S, D, r, g) => S * (1 + Math.exp(1.49) * (11 - D) * Math.pow(S, -0.14) * (Math.exp(0.94 * (1 - r)) - 1) * (g === 2 ? 0.29 : g === 4 ? 2.61 : 1));

// 1. 單調：任何 D、S、經過天數，困難 ≤ 記得 ≤ 很熟（穩定度與到期時間都是），忘了最早
{
  let bad = [], n = 0;
  for (const D of [1, 2, 3, 5, 6.5, 7, 7.29, 8, 9, 10]) for (const S of [0.3, 1.5, 4, 20, 60, 200, 365]) for (const t of [0, 0.01, 0.5, 1, 3, 10, 30, 100, 400]) {
    const p = { reps: 3, lapses: 2, difficulty: D, stability: S, lastReview: T0 - t * DAY, due: T0 };
    const o = [1, 2, 3, 4].map((g) => fsrs(p, g, T0)); n++;
    if (!(o[0].due <= o[1].due && o[1].due <= o[2].due && o[2].due <= o[3].due && o[1].stability <= o[2].stability && o[2].stability <= o[3].stability)) bad.push(`D=${D} S=${S} t=${t}: ${o.map((x) => x.stability).join('/')}`);
  }
  check('評分單調：忘了 ≤ 困難 ≤ 記得 ≤ 很熟（' + n + ' 組 D×S×經過天數）', !bad.length, bad.length ? bad.length + ' 組違反，例 ' + bad[0] : '0 組違反');
  // 紅隊原例：忘過 2 次的卡 D=7.29、S=20 天，準時（R=0.9）時「困難 25 天｜記得 24 天」
  const p = { reps: 5, lapses: 2, difficulty: 7.29, stability: 20, lastReview: T0 - 20 * DAY, due: T0 };
  const h = (fsrs(p, 2, T0).due - T0) / DAY, g = (fsrs(p, 3, T0).due - T0) / DAY;
  check('B3-06 原例 D=7.29 S=20：記得的間隔 > 困難', g > h, `困難 ${h.toFixed(1)} 天｜記得 ${g.toFixed(1)} 天`);
}
// 2. R=1（剛複習完立刻再評）：不成長，連按幾次都一樣
{
  let p = fsrs(fsrs(null, 3, T0 - 4 * DAY), 3, T0), s0 = p.stability, seq = [s0];
  for (let i = 1; i <= 4; i++) { p = fsrs(p, 4, T0 + i * 15000); seq.push(p.stability); }
  check('B3-07 1 分鐘內連按 4 次「很熟」：穩定度不變', seq.every((x) => x === s0), 'S ' + seq.join(' → '));
  for (const g of [2, 3, 4]) { const q = { reps: 2, difficulty: 5, stability: 10, lastReview: T0 }; check(`R=1 時評 ${g}：S 不變`, fsrs(q, g, T0).stability === 10, 'S=' + fsrs(q, g, T0).stability); }
  // 提前（還沒到期）複習的成長比準時小
  const q = { reps: 2, difficulty: 5, stability: 10, lastReview: T0 - 2 * DAY }, early = fsrs(q, 4, T0).stability, ontime = fsrs({ ...q, lastReview: T0 - 10 * DAY }, 4, T0).stability;
  check('提前 2 天就按「很熟」的成長 < 準時按', early < ontime, `提前 ${early}｜準時 ${ontime}`);
}
// 3. 和 FSRS v4 公式一致（D 用 app 更新後的值），R 曲線 R(t=S)=0.9
{
  let maxErr = 0;
  for (const D0 of [3, 5, 8]) for (const S of [1.5, 10, 60]) for (const g of [2, 3, 4]) {
    const p = { reps: 3, difficulty: D0, stability: S, lastReview: T0 - S * DAY }, o = fsrs(p, g, T0);
    const want = Math.min(365, v4(S, o.difficulty, R(S, S), g)); maxErr = Math.max(maxErr, Math.abs(o.stability - want) / want);
  }
  check('準時複習「記得後的穩定度」＝FSRS v4 公式（D 代 app 自訂難度更新後的值；相對誤差 <1%）', maxErr < 0.01, '最大誤差 ' + (maxErr * 100).toFixed(2) + '%');
  check('R(t=S) = 0.9', Math.abs(fsrs({ reps: 1, difficulty: 5, stability: 7, lastReview: T0 - 7 * DAY }, 3, T0).retrievability - 0.9) < 0.006);
}
// 4. 收斂速度：新卡記得後，每次準時「記得」：到 30 天、365 天要幾次（FSRS v4 預設約第 3、第 5 次；舊公式第 12、第 21 次）
{
  let p = fsrs(null, 3, T0), t = T0, n30 = 0, n365 = 0, ivs = [];
  for (let i = 1; i <= 30 && !n365; i++) { t = p.due; p = fsrs(p, 3, t); const d = (p.due - t) / DAY; ivs.push(Math.round(d)); if (!n30 && d >= 30) n30 = i; if (d >= 365) n365 = i; }
  check('準時記得：第 3–5 次到 30 天', n30 >= 3 && n30 <= 5, `第 ${n30} 次；間隔 ${ivs.join(', ')} 天`);
  check('準時記得：第 5–8 次到 365 天', n365 >= 5 && n365 <= 8, `第 ${n365} 次`);
  const g = fsrs({ reps: 3, difficulty: 5, stability: 5, lastReview: T0 - 5 * DAY }, 3, T0).stability / 5;
  check('D=5、R=0.9 時「記得」倍率 ×2–4（舊公式 ×1.33）', g >= 2 && g <= 4, '×' + g.toFixed(2));
}
// 5. 舊資料相容：舊版存下的狀態照常算、不出 NaN；穩定度上限 365、忘了下限 0.2
{
  const old = { reps: 7, lapses: 1, difficulty: 6.3, stability: 42.5, retrievability: 0.9, lastRating: 3, lastReview: T0 - 40 * DAY, due: T0 - DAY };
  const o = [1, 2, 3, 4].map((g) => fsrs(old, g, T0));
  check('舊版狀態評 1–4：數字都是有限值', o.every((x) => [x.stability, x.difficulty, x.due, x.retrievability].every(Number.isFinite)), o.map((x) => x.stability).join('/'));
  check('穩定度上限 365', fsrs({ reps: 9, difficulty: 1, stability: 360, lastReview: T0 - 2000 * DAY }, 4, T0).stability === 365);
  let p = { reps: 3, difficulty: 5, stability: 20, lastReview: T0 - 20 * DAY }; for (let i = 0; i < 30; i++) p = fsrs(p, 1, T0 + i);
  check('連按 30 次忘了：S≥0.2、D≤10', p.stability >= 0.2 && p.difficulty <= 10, `S=${p.stability} D=${p.difficulty}`);
  check('lastReview 是字串時不出 NaN', Number.isFinite(fsrs({ reps: 3, difficulty: 5, stability: 3, lastReview: '2026-12-01T00:00:00Z' }, 3, T0).due));
}
// 6. 不是 v4 的部分（自訂、沿用 v1）：鎖住現值，app.js 的說明才不會又和程式對不上
{
  const n = [1, 2, 3, 4].map((g) => fsrs(null, g, T0));
  check('新卡初始穩定度（自訂，非 v4 的 0.4／0.6／2.4／5.8）＝0.25／0.6／1.5／4', n.map((x) => x.stability).join('/') === '0.25/0.6/1.5/4', n.map((x) => x.stability).join('/'));
  const d = fsrs({ reps: 2, difficulty: 5, stability: 10, lastReview: T0 - 10 * DAY }, 4, T0).difficulty;
  check('難度更新（自訂，非 v4 的均值回歸）：D=5 評很熟 → 4.45', d === 4.45, 'D=' + d);
  const l = fsrs({ reps: 2, difficulty: 5, stability: 100, lastReview: T0 - 100 * DAY }, 1, T0).stability;
  check('忘了後的穩定度（自訂，非 v4 的 w11 公式）：S=100 → 0.35·100^0.4', l === Math.round(0.35 * Math.pow(100, 0.4) * 100) / 100, 'S=' + l);
}
console.log(`\nfsrs: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
