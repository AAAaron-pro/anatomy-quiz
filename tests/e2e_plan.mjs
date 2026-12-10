// 單元頁（shared/plan.js）與首頁（shared/hub.js planHtml）考試計畫的範圍＝排得進複習的構造（b12 B12-03、b15 N15-03／N15-04）：神經有 3 個可學構造圖上沒有框、排不進複習，
// 其他 288 個都學過時，考試計畫不可以再叫人「今天新學 1 個」。用法：node tests/e2e_plan.mjs（本機 Chrome；其他路徑用 CHROME_PATH）
import path from 'node:path';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { startStaticServer, launchChrome } from './cdp_helper.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const srv = await startStaticServer(ROOT), br = await launchChrome();
let n = 0; const ok = (name) => { n++; console.log('PASS', name); };
// 神經：可學但圖上沒有框的構造與排得進複習的數量，照 shared/units.js（scripts/unit_merge.py sync_total 產生）讀，神經資料改版時不用改測試
const NU = (() => { const t = fs.readFileSync(path.join(ROOT, 'shared/units.js'), 'utf8'); const w = {}; new Function('window', t)(w); return w.HUB_UNITS.find((u) => u.id === 'neuro'); })();
const NO_FRAME = NU.noFrame, RV = NU.total, ALL = RV + NO_FRAME.length;
assert.ok(NO_FRAME.length >= 2, '神經要有至少 2 個圖上沒有框的構造才測得到');
try {
  const p = await br.newPage(); await p.setViewport(1366, 900);
  await p.goto(srv.baseUrl + '/neuro/#home', { timeoutMs: 60000 });
  await p.waitFor(() => !!(window.VR && window.VR.Store && window.VR.Store.ready), 30000);
  const r = await p.evalFn(async (skip) => {
    const VR = window.VR, now = Date.now(), d = new Date(now + 10 * 864e5);
    const ymd = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    localStorage.setItem('hub_unit_exams_v1', JSON.stringify({ neuro: ymd }));
    VR.STUDY_UNITS.forEach((k) => { if (skip.indexOf(k) < 0) VR.Store.u(k).fsrs = { lastReview: now - 864e5, due: now + 5 * 864e5, stability: 5, difficulty: 5, reps: 1, lapses: 0 }; });
    VR.Store.save();
    location.hash = '#review'; await new Promise((res) => setTimeout(res, 600));
    const stat = [...document.querySelectorAll('.work-head .stat')].map((s) => s.textContent);
    return { study: VR.STUDY_UNITS.length, plan: window.HUB_PLAN(), stat, head: document.querySelector('.work-head').textContent };
  }, NO_FRAME);
  assert.equal(r.study, ALL);
  assert.ok(r.stat.some((s) => new RegExp('^' + RV + '/' + RV).test(s)), '複習頁：排得進複習的 288 個都學過了 ' + JSON.stringify(r.stat));
  assert.equal(r.plan.days, 10); assert.equal(r.plan.newPerDay, 0, '考試計畫不可以再叫人新學：' + JSON.stringify(r.plan));
  assert.match(r.head, /全部都學過了/); assert.doesNotMatch(r.head, /新學 \d/);
  ok('神經 288 個排得進複習的都學過：考試計畫今天新學 0（分母不含 3 個圖上沒有框的）');
  // 少學一個：要算出今天新學 1
  const r2 = await p.evalFn(() => { const VR = window.VR, k = VR.STUDY_UNITS.find((x) => VR.Store.mem.units[x] && VR.Store.mem.units[x].fsrs); delete VR.Store.mem.units[k].fsrs; VR.Store.save(); return window.HUB_PLAN(); });
  assert.equal(r2.newPerDay, 1);
  ok('還差 1 個：今天新學 1');
  // b15 N15-03：差 1 個有框的沒學，但測驗答對過一個「圖上沒有框」的構造（app.js fsrsQuiz 會幫它寫複習紀錄）：不算已學，單元頁與首頁都還要新學 1
  const r3 = await p.evalFn((k) => { const VR = window.VR, now = Date.now(); VR.Store.u(k).fsrs = { lastReview: now - 864e5, due: now - 1000, stability: 5, difficulty: 5, reps: 1, lapses: 0 }; VR.Store.save(); return { plan: window.HUB_PLAN(), n: Object.keys(VR.Store.mem.units).filter((x) => VR.Store.mem.units[x].fsrs).length }; }, NO_FRAME[1]);
  assert.equal(r3.n, RV, '有複習紀錄的構造數（287 個有框的＋1 個沒有框的）');
  assert.deepEqual([r3.plan.newPerDay, r3.plan.unlearned, r3.plan.due], [1, 1, 0], '沒有框的不算已學、也不算到期：' + JSON.stringify(r3.plan));
  ok('測驗答對過沒有框的構造：單元頁的計畫仍然今天新學 1（分子只數排得進複習的）');
  const home = async () => { await p.goto(srv.baseUrl + '/index.html', { timeoutMs: 60000 }); await p.waitFor(() => !!document.getElementById('x-neuro'), 30000); return p.evalFn(() => document.getElementById('x-neuro').textContent); };
  let h = await home();
  assert.match(h, /今天還要新學 1 個/, '首頁：' + h); assert.doesNotMatch(h, /全部都學過了/, '首頁：' + h);
  ok('同一份紀錄在首頁：也說今天還要新學 1 個，不說「全部都學過了」');
  // b15 N15-04：288 個有框的都學了，管理員校正再幫一個原本沒有框的構造補框（這台的校正快取）→ 單元頁 288/289、首頁也要新學 1
  await p.goto(srv.baseUrl + '/neuro/#home', { timeoutMs: 60000 }); await p.waitFor(() => !!(window.VR && window.VR.Store && window.VR.Store.ready), 30000);
  await p.evalFn((skip) => {
    const VR = window.VR, now = Date.now(), D = window.VR_DATA;
    VR.STUDY_UNITS.forEach((k) => { if (skip.indexOf(k) < 0) VR.Store.u(k).fsrs = { lastReview: now - 864e5, due: now + 5 * 864e5, stability: 5, difficulty: 5, reps: 1, lapses: 0 }; else delete VR.Store.u(k).fsrs; });
    VR.Store.save();
    const fid = Object.keys(D.figs).find((x) => D.figs[x].views[0].marks.length > 2), key = fid + '|' + D.figs[fid].views[0].id;
    localStorage.setItem('hub_fix_neuro', JSON.stringify({ [key]: window.HubFix.orig(key).concat([{ u: skip[0], box: [10, 10, 6, 6] }]) }));
  }, NO_FRAME);
  await sleep(300); await p.reload({ timeoutMs: 60000 }); await p.waitFor(() => !!(window.VR && window.VR.Store && window.VR.Store.ready), 30000);
  const r4 = await p.evalFn(async () => { location.hash = '#review'; await new Promise((res) => setTimeout(res, 600)); return { plan: window.HUB_PLAN(), stat: [...document.querySelectorAll('.work-head .stat')].map((s) => s.textContent) }; });
  assert.ok(r4.stat.some((s) => new RegExp('^' + RV + '/' + (RV + 1)).test(s)), '補框後單元頁 ' + JSON.stringify(r4.stat));
  assert.deepEqual([r4.plan.newPerDay, r4.plan.unlearned], [1, 1], JSON.stringify(r4.plan));
  h = await home();
  assert.match(h, /今天還要新學 1 個/, '首頁：' + h); assert.doesNotMatch(h, /全部都學過了/, '首頁：' + h);
  ok('校正幫沒有框的構造補了框：單元頁 288/289、首頁也說今天還要新學 1 個');
  // b15 N15-05 後半：今天把最後 1 個學完（今天的配額仍是 1）：複習頁不可以一邊「今日新單元 0」「289/289」一邊說「今天新學 1 個」
  await p.goto(srv.baseUrl + '/neuro/#home', { timeoutMs: 60000 }); await p.waitFor(() => !!(window.VR && window.VR.Store && window.VR.Store.ready), 30000);
  const r5 = await p.evalFn(async (k) => {
    const VR = window.VR, now = Date.now(), d = new Date(now), day = d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
    VR.Store.u(k).fsrs = { lastReview: now, due: now + 864e5, stability: 1, difficulty: 5, reps: 1, lapses: 0 }; VR.Store.mem.prefs.introduced[day] = 1; VR.Store.save();
    location.hash = '#review'; await new Promise((res) => setTimeout(res, 600));
    return { plan: window.HUB_PLAN(), stat: [...document.querySelectorAll('.work-head .stat')].map((s) => s.textContent), head: document.querySelector('.work-head').textContent };
  }, NO_FRAME[0]);
  assert.deepEqual([r5.plan.newPerDay, r5.plan.todo, r5.plan.unlearned], [1, 0, 0], JSON.stringify(r5.plan));
  assert.ok(r5.stat.some((s) => new RegExp('^' + (RV + 1) + '/' + (RV + 1)).test(s)) && r5.stat.some((s) => /^0今日新構造/.test(s)), JSON.stringify(r5.stat));
  assert.match(r5.head, /距考試 10 天，全部都學過了/); assert.doesNotMatch(r5.head, /新學 \d/);
  ok('今天學完最後 1 個：複習頁說「全部都學過了」，不再叫人今天新學 1 個（b15 N15-05）');
  assert.deepEqual(p.getTelemetry().exceptions, []);
} finally { await br.close(); await srv.close(); }
console.log(n + ' passed');
