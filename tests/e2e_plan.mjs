// 單元頁考試計畫（shared/plan.js）的分母＝排得進複習的構造數（b12 B12-03）：神經有 3 個可學構造圖上沒有框、排不進複習，
// 其他 288 個都學過時，考試計畫不可以再叫人「今天新學 1 個」。用法：node tests/e2e_plan.mjs（本機 Chrome；其他路徑用 CHROME_PATH）
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { startStaticServer, launchChrome } from './cdp_helper.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const srv = await startStaticServer(ROOT), br = await launchChrome();
let n = 0; const ok = (name) => { n++; console.log('PASS', name); };
const NO_FRAME = ['dorsal-motor-nucleus-vagus', 'lentiform-nucleus', 'pelvic-splanchnic-nerves']; // 神經：可學但圖上沒有框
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
  assert.equal(r.study, 291);
  assert.ok(r.stat.some((s) => /^288\/288/.test(s)), '複習頁：排得進複習的 288 個都學過了 ' + JSON.stringify(r.stat));
  assert.equal(r.plan.days, 10); assert.equal(r.plan.newPerDay, 0, '考試計畫不可以再叫人新學：' + JSON.stringify(r.plan));
  assert.match(r.head, /今天新學 0 個/);
  ok('神經 288 個排得進複習的都學過：考試計畫今天新學 0（分母不含 3 個圖上沒有框的）');
  // 少學一個：要算出今天新學 1
  const r2 = await p.evalFn(() => { const VR = window.VR, k = VR.STUDY_UNITS.find((x) => VR.Store.mem.units[x] && VR.Store.mem.units[x].fsrs); delete VR.Store.mem.units[k].fsrs; VR.Store.save(); return window.HUB_PLAN(); });
  assert.equal(r2.newPerDay, 1);
  ok('還差 1 個：今天新學 1');
  assert.deepEqual(p.getTelemetry().exceptions, []);
} finally { await br.close(); await srv.close(); }
console.log(n + ' passed');
