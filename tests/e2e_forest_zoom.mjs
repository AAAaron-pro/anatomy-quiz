// 首頁森林：手機／平板兩指縮放、放大後一指拖曳、縮回全景；縮放時不換頁。用法：node tests/e2e_forest_zoom.mjs
import { startStaticServer, launchChrome } from './cdp_helper.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = []; let failures = 0;
async function check(name, fn) { try { await fn(); results.push(['PASS', name]); } catch (e) { failures++; results.push(['FAIL', name, String(e.message || e).slice(0, 300)]); } }
const assert = (ok, msg) => { if (!ok) throw new Error(msg); };
const srv = await startStaticServer(ROOT);
const br = await launchChrome();
const touch = (p, type, pts) => p.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], i) => ({ x, y, id: i })) });
const zoom = (p) => p.evalJs("(function(){var w=document.querySelector('#forest .world');return {t:w.style.transform,z:document.getElementById('forest').classList.contains('zoomed'),reset:!document.querySelector('#forest .f-reset').hidden,sy:scrollY}})()");
for (const [label, w, h] of [['phone', 390, 844], ['ipad', 820, 1180]]) {
  const p = await br.newPage(); await p.setViewport(w, h, { mobile: true, hasTouch: true });
  await p.goto(srv.baseUrl + '/', { timeoutMs: 60000 }); await sleep(2000);
  await p.evalJs("document.querySelector('#depth button:nth-child(2)').click()"); await sleep(3000);
  const cx = w / 2, cy = h * 0.6;
  await check(`[${label}] 兩指張開＝森林放大，出現「縮回全景」`, async () => {
    const before = await zoom(p);
    await touch(p, 'touchStart', [[cx - 40, cy], [cx + 40, cy]]);
    for (let i = 1; i <= 6; i++) { await touch(p, 'touchMove', [[cx - 40 - i * 15, cy], [cx + 40 + i * 15, cy]]); await sleep(30); }
    await touch(p, 'touchEnd', []); await sleep(300);
    const z = await zoom(p);
    const k = +((/scale\(([\d.]+)\)/.exec(z.t) || [])[1] || 1); assert(k > 1.4 && k <= 3, '沒有放大：' + z.t);
    assert(z.z && z.reset, '狀態不對：' + JSON.stringify(z));
    assert(Math.abs(z.sy - before.sy) < 2, '縮放時頁面捲動了');
  });
  await check(`[${label}] 放大後一指拖曳＝在森林裡移動，不換頁`, async () => {
    const a = await zoom(p);
    await touch(p, 'touchStart', [[cx, cy]]);
    for (let i = 1; i <= 6; i++) { await touch(p, 'touchMove', [[cx + i * 12, cy - i * 20]]); await sleep(30); }
    await touch(p, 'touchEnd', []); await sleep(400);
    const b = await zoom(p);
    assert(a.t !== b.t, '拖曳沒有移動：' + b.t);
    assert(Math.abs(b.sy - a.sy) < 2, '拖曳時換頁了：' + a.sy + '→' + b.sy);
  });
  await check(`[${label}] 縮回全景`, async () => {
    await p.evalJs("document.querySelector('#forest .f-reset').click()"); await sleep(300);
    const z = await zoom(p);
    assert(!z.z && z.t === '' && !z.reset, '沒有縮回：' + JSON.stringify(z));
  });
  await check(`[${label}] 沒有 JS 錯誤`, async () => { const t = p.getTelemetry(); const e = t.exceptions.map((x) => x.text || JSON.stringify(x)); assert(!e.length, e.join(' | ')); });
  await p.close();
}
await br.close(); srv.close();
for (const r of results) console.log(r.join('  '));
console.log(failures ? `${failures} FAIL` : 'ALL PASS'); process.exit(failures ? 1 : 0);
