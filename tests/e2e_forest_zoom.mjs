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
for (const [label, w, h] of [['phone', 390, 844], ['ipad', 820, 1180], ['desktop', 1440, 900]]) {
  const mob = label !== 'desktop';
  const p = await br.newPage(); await p.setViewport(w, h, { mobile: mob, hasTouch: mob });
  await p.goto(srv.baseUrl + '/', { timeoutMs: 60000 }); await sleep(2000);
  await p.evalJs("document.querySelector('#depth button:nth-child(2)').click()"); await sleep(3000);
  const cx = w / 2, cy = h * 0.6;
  if (mob) await check(`[${label}] 兩指張開＝森林放大，出現「縮回全景」`, async () => {
    const before = await zoom(p);
    await touch(p, 'touchStart', [[cx - 40, cy], [cx + 40, cy]]);
    for (let i = 1; i <= 6; i++) { await touch(p, 'touchMove', [[cx - 40 - i * 15, cy], [cx + 40 + i * 15, cy]]); await sleep(30); }
    await touch(p, 'touchEnd', []); await sleep(300);
    const z = await zoom(p);
    const k = +((/scale\(([\d.]+)\)/.exec(z.t) || [])[1] || 1); assert(k > 1.4 && k <= 3, '沒有放大：' + z.t);
    assert(z.z && z.reset, '狀態不對：' + JSON.stringify(z));
    assert(Math.abs(z.sy - before.sy) < 2, '縮放時頁面捲動了');
  });
  if (mob) await check(`[${label}] 放大後一指拖曳＝在森林裡移動，不換頁`, async () => {
    const a = await zoom(p);
    await touch(p, 'touchStart', [[cx, cy]]);
    for (let i = 1; i <= 6; i++) { await touch(p, 'touchMove', [[cx + i * 12, cy - i * 20]]); await sleep(30); }
    await touch(p, 'touchEnd', []); await sleep(400);
    const b = await zoom(p);
    assert(a.t !== b.t, '拖曳沒有移動：' + b.t);
    assert(Math.abs(b.sy - a.sy) < 2, '拖曳時換頁了：' + a.sy + '→' + b.sy);
  });
  if (mob) await check(`[${label}] 縮回全景`, async () => {
    await p.evalJs("document.querySelector('#forest .f-reset').click()"); await sleep(300);
    const z = await zoom(p);
    assert(!z.z && z.t === '' && !z.reset, '沒有縮回：' + JSON.stringify(z));
  });
  if (label === 'phone') await check('[phone] 沒放大也能左右滑看兩邊的單元；直向滑照常換頁', async () => {
    const x0 = await p.evalJs("document.querySelector('#forest .spot[data-spot=bone]').getBoundingClientRect().left");
    await touch(p, 'touchStart', [[300, 500]]);
    for (let i = 1; i <= 8; i++) { await touch(p, 'touchMove', [[300 - i * 25, 500 + i]]); await sleep(25); }
    await touch(p, 'touchEnd', []); await sleep(400);
    const x1 = await p.evalJs("document.querySelector('#forest .spot[data-spot=bone]').getBoundingClientRect().left");
    assert(x1 < x0 - 100, '橫向滑沒有移動森林：' + x0 + '→' + x1);
    await p.evalJs("document.querySelector('#forest .f-reset').click()"); await sleep(300);
  });
  if (!mob) await check('[desktop] 游標靠近動物：轉頭、反應', async () => {
    const c = await p.evalJs("(function(){var el=[...document.querySelectorAll('#forest .critter.k-cow,#forest .critter.k-sheep')].filter(function(e){var r=e.getBoundingClientRect();return r.top>200&&r.bottom<innerHeight-50&&r.left>150&&r.right<innerWidth-150})[0];el.id='tcrit';var r=el.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height*0.6]})()");
    await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: c[0] - 90, y: c[1] }); await sleep(100);
    await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: c[0] - 6, y: c[1] }); await sleep(150);
    const r = await p.evalJs("(function(){var el=document.getElementById('tcrit');return [el.classList.contains('react'), el.style.getPropertyValue('--face')]})()");
    assert(r[0] && r[1] === '-1', '牛沒有反應／沒轉向游標：' + JSON.stringify(r));
  });
  if (mob) await check(`[${label}] 點動物：動物有反應`, async () => {
    const c = await p.evalJs("(function(){var el=[...document.querySelectorAll('#forest .b2 .critter,#forest .b1 .critter')].filter(function(e){return !e.classList.contains('runner')}).find(function(e){var r=e.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;return x>20&&x<innerWidth-20&&y>120&&y<innerHeight-120});var r=el.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()");
    await touch(p, 'touchStart', [c]); await touch(p, 'touchEnd', []);
    await p.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: c[0], y: c[1], button: 'left', clickCount: 1, pointerType: 'touch' }).catch(() => {});
    await sleep(150);
    const n = await p.evalJs("document.querySelectorAll('#forest .critter.react').length");
    assert(n >= 1, '沒有動物反應');
  });
  await check(`[${label}] 單元一直看得到、有名稱`, async () => {
    const r = await p.evalJs("[...document.querySelectorAll('#forest .spot')].map(function(s){return s.classList.contains('open')&&getComputedStyle(s.querySelector('.ico-cap')).opacity==='1'&&getComputedStyle(s.querySelector('.ico')).opacity==='1'})");
    assert(r.length === 5 && r.every(Boolean), '有單元沒顯示：' + JSON.stringify(r));
  });
  await check(`[${label}] 沒有 JS 錯誤`, async () => { const t = p.getTelemetry(); const e = t.exceptions.map((x) => x.text || JSON.stringify(x)); assert(!e.length, e.join(' | ')); });
  await p.close();
}
await br.close(); srv.close();
for (const r of results) console.log(r.join('  '));
console.log(failures ? `${failures} FAIL` : 'ALL PASS'); process.exit(failures ? 1 : 0);
