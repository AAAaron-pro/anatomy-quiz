// 首頁不能用滾輪／方向鍵／觸控滑動換層（12-08 使用者要求）；頁面導覽與點第一頁照常。用法：node tests/e2e_home_nav.mjs
import { startStaticServer, launchChrome } from './cdp_helper.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = []; let failures = 0;
async function check(name, fn) { try { await fn(); results.push(['PASS', name]); } catch (e) { failures++; results.push(['FAIL', name, String(e.message || e).slice(0, 300)]); } }
const assert = (ok, msg) => { if (!ok) throw new Error(msg); };
const srv = await startStaticServer(ROOT); const br = await launchChrome();
const p = await br.newPage(); await p.setViewport(1440, 900, {});
await p.goto(srv.baseUrl + '/', { timeoutMs: 60000 }); await sleep(2500);
const sy = () => p.evalJs('scrollY');
await check('滾輪不換層', async () => {
  for (let i = 0; i < 3; i++) { await p.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 700, y: 450, deltaX: 0, deltaY: 300 }); await sleep(300); }
  await sleep(900); assert((await sy()) === 0, 'scrollY=' + (await sy()));
});
await check('方向鍵、PageDown 不換層', async () => {
  for (const key of ['ArrowDown', 'PageDown', 'End']) { await p.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code: key, windowsVirtualKeyCode: { ArrowDown: 40, PageDown: 34, End: 35 }[key] }); await p.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key }); await sleep(300); }
  await sleep(900); assert((await sy()) === 0, 'scrollY=' + (await sy()));
});
await check('頁面導覽在第一頁就看得到，點「森林」會過去', async () => {
  const op = await p.evalJs("getComputedStyle(document.getElementById('depth')).opacity");
  assert(+op > 0.5, '導覽看不到：' + op);
  await p.evalJs("document.querySelector('#depth button:nth-child(2)').click()"); await sleep(2000);
  assert(Math.abs((await sy()) - 900) < 5, 'scrollY=' + (await sy()));
});
await check('森林裡滾輪也不換層', async () => {
  for (let i = 0; i < 3; i++) { await p.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 700, y: 450, deltaX: 0, deltaY: 300 }); await sleep(300); }
  await sleep(900); assert(Math.abs((await sy()) - 900) < 5, 'scrollY=' + (await sy()));
});
await check('回首頁後點一下畫面，照樣走進森林', async () => {
  await p.evalJs("document.querySelector('#depth button:nth-child(1)').click()"); await sleep(2000);
  assert((await sy()) < 5, '沒回到首頁：' + (await sy()));
  await p.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 300, y: 650, button: 'left', clickCount: 1 }); await p.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 300, y: 650, button: 'left', clickCount: 1 });
  await sleep(8500); assert(Math.abs((await sy()) - 900) < 5, 'scrollY=' + (await sy())); // 開場影片約 5.4 秒（shared/gate.js 影片版）
});
await check('沒有 JS 錯誤', async () => { const e = p.getTelemetry().exceptions; assert(!e.length, JSON.stringify(e).slice(0, 300)); });
await br.close(); srv.close();
for (const r of results) console.log(r.join('  '));
console.log(failures ? `${failures} FAIL` : 'ALL PASS'); process.exit(failures ? 1 : 0);
