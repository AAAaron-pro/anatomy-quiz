// 圖譜講義圖單獨縮放＋放大版面 E2E：滾輪／Ctrl＋滾輪／雙擊／拖曳／CDP 兩指捏合只縮放 #plate（#plateWrap 外框、visualViewport.scale、devicePixelRatio 不變），
// 倍率夾在 1–6、平移不出界；放大後點標籤仍選得到、拖曳不會選；＋／−／重設按鈕、鍵盤 + - 0；換圖重設、切換遮字自測保留；
// 放大版面：桌機圖面積 ≥1.5 倍、頂列隱藏、重新整理後保留、Esc 還原、離開圖譜頂列出現；<1024 蓋滿視窗、底部說明面板仍可滑出與關閉。
// 用法：node tests/e2e_plate_zoom.mjs [--shots 目錄]（本機 Chrome；其他路徑用 CHROME_PATH 環境變數）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startStaticServer, launchChrome } from './cdp_helper.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const si = process.argv.indexOf('--shots'), SHOTS = si > 0 ? path.resolve(process.argv[si + 1] || path.join(ROOT, 'tests', 'screenshots')) : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = []; let failures = 0;
async function check(name, fn) { try { await fn(); results.push(['PASS', name]); } catch (e) { failures++; results.push(['FAIL', name, String(e.message || e).slice(0, 400)]); } }
const assert = (ok, msg) => { if (!ok) throw new Error(msg); };

const srv = await startStaticServer(ROOT);
const br = await launchChrome();
const ev = (p, fn, ...a) => p.evalFn(fn, ...a);
const errs = (p) => { const t = p.getTelemetry(); return [...t.consoleErrors.map((e) => e.text), ...t.exceptions.map((e) => e.text || JSON.stringify(e)), ...t.localHttpErrors.map((e) => e.status + ' ' + e.url)].filter((x) => !/firebase|gstatic|googleapis|fonts|images|\.webp|\.enc|解密|金鑰/i.test(x)); };
const shot = async (p, name) => { if (SHOTS) await p.captureScreenshot(path.join(SHOTS, name + '.png')); };
const go = async (p, h) => { await ev(p, (x) => { location.hash = x; }, h); await sleep(600); };

// 目前縮放狀態：倍率、平移、外框、圖的畫面位置、整頁縮放
const S = () => {
  const pl = document.getElementById('plate'), w = document.getElementById('plateWrap');
  const m = /translate\(([-\d.e]+)px,\s*([-\d.e]+)px\)\s*scale\(([\d.e]+)\)/.exec(pl.style.transform) || [0, 0, 0, 1];
  const wr = w.getBoundingClientRect(), pr = pl.getBoundingClientRect(), g = document.querySelector('#stage .pz');
  return {
    s: +m[3], x: +m[1], y: +m[2], wrap: [wr.left, wr.top, wr.width, wr.height].map(Math.round), wr: [wr.left, wr.top, wr.right, wr.bottom], pr: [pr.left, pr.top, pr.right, pr.bottom],
    area: pl.offsetWidth * pl.offsetHeight, vv: visualViewport.scale, dpr: devicePixelRatio, pct: g && g.querySelector('.pz-n').textContent, pzShown: !!g && getComputedStyle(g).display !== 'none',
    hash: location.hash, ta: getComputedStyle(w).touchAction, big: document.getElementById('main').classList.contains('big'), top: getComputedStyle(document.querySelector('.top')).display,
  };
};
// 平移不出界：比框大就要蓋滿框，比框小就整張在框內
const inBounds = (s) => [[0, 2], [1, 3]].every(([a, b]) => (s.pr[b] - s.pr[a] > s.wr[b] - s.wr[a] + 1 ? s.pr[a] <= s.wr[a] + 1 && s.pr[b] >= s.wr[b] - 1 : s.pr[a] >= s.wr[a] - 1 && s.pr[b] <= s.wr[b] + 1));
// 圖上空白處（點下去是圖本身，不是標籤），盡量靠近框的中心
const blankPt = () => {
  const wr = document.getElementById('plateWrap').getBoundingClientRect(), pr = document.getElementById('plate').getBoundingClientRect();
  const L = Math.max(wr.left, pr.left) + 8, T = Math.max(wr.top, pr.top) + 8, Rr = Math.min(wr.right, pr.right) - 8, B = Math.min(wr.bottom, pr.bottom) - 8, cx = (L + Rr) / 2, cy = (T + B) / 2;
  let best = null, bd = 1e9;
  for (let x = L; x <= Rr; x += 12) for (let y = T; y <= B; y += 12) {
    const el = document.elementFromPoint(x, y), d = Math.hypot(x - cx, y - cy);
    if (el && el.id === 'plateImg' && d < bd && [[-14, 0], [14, 0], [0, -14], [0, 14]].every(([dx, dy]) => (document.elementFromPoint(x + dx, y + dy) || {}).id === 'plateImg')) { bd = d; best = [x, y]; }
  }
  return best;
};
// 框內看得到、點中心會點到自己的標籤
const markPt = () => {
  const wr = document.getElementById('plateWrap').getBoundingClientRect();
  for (const b of document.querySelectorAll('#plate .mk:not(.at)')) {
    const r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    if (x > wr.left + 30 && x < wr.right - 30 && y > wr.top + 30 && y < wr.bottom - 30 && (document.elementFromPoint(x, y) || document.body).closest('#plate .mk')) return [x, y, b.dataset.unit];
  }
  return null;
};
const wheel = (p, x, y, dy, mod = 0) => p.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: dy, modifiers: mod });
const key = async (p, k) => { await p.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, text: k.length === 1 ? k : undefined, code: k === 'Escape' ? 'Escape' : undefined, windowsVirtualKeyCode: k === 'Escape' ? 27 : undefined }); await p.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k }); await sleep(150); };
const mouseDrag = async (p, x, y, dx, dy) => {
  await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await p.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  for (let i = 1; i <= 6; i++) await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x + dx * i / 6, y: y + dy * i / 6, button: 'left', buttons: 1 });
  await p.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x + dx, y: y + dy, button: 'left', clickCount: 1 });
  await sleep(250);
};
const dbl = async (p, x, y) => {
  for (const c of [1, 2]) { await p.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: c }); await p.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: c }); }
  await sleep(250);
};
const tp = (x, y, id) => ({ x, y, id, radiusX: 4, radiusY: 4, force: 1 });
const pinch = async (p, cx, cy, d0, d1) => {
  const pts = (d) => [tp(cx - d / 2, cy, 1), tp(cx + d / 2, cy, 2)];
  await p.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(d0) });
  for (let i = 1; i <= 10; i++) { await p.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(d0 + (d1 - d0) * i / 10) }); await sleep(16); }
  await p.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(250);
};
const touchDrag = async (p, x, y, dx, dy) => {
  await p.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [tp(x, y, 1)] });
  for (let i = 1; i <= 8; i++) { await p.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [tp(x + dx * i / 8, y + dy * i / 8, 1)] }); await sleep(16); }
  await p.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(250);
};
const unitOf = (h) => h.replace(/^#/, '').split('/')[3] || '';
const setBig = async (p, on) => { await ev(p, (v) => { localStorage.setItem('vr_atlas_big', v); }, on ? '1' : '0'); };
const near = (a, b, t = 0.02) => Math.abs(a - b) <= t;

// ---------- 桌機 1366×768 ----------
{
  const p = await br.newPage(); await p.setViewport(1366, 768);
  await p.goto(srv.baseUrl + '/bone/#atlas'); await setBig(p, false); await p.reload(); await sleep(1500);
  await shot(p, '桌機_原本版面');
  const s0 = await ev(p, S);
  await check('[桌機] 滾輪在圖上＝只放大 #plate：倍率變大，#plateWrap 外框、visualViewport.scale、devicePixelRatio 不變', async () => {
    const b = await ev(p, blankPt); assert(b, '找不到空白處');
    await wheel(p, b[0], b[1], -300); await sleep(200);
    const s = await ev(p, S);
    assert(s.s > 1.3 && s.pct === Math.round(s.s * 100) + '%', '倍率：' + JSON.stringify(s));
    assert(JSON.stringify(s.wrap) === JSON.stringify(s0.wrap) && s.vv === 1 && s.dpr === s0.dpr, '外框或整頁縮放變了：' + JSON.stringify([s0.wrap, s.wrap, s.vv, s.dpr]));
    assert(inBounds(s) && s.ta === 'none', '出界或 touch-action：' + JSON.stringify(s));
  });
  await check('[桌機] 倍率夾在 1–6、平移不出界', async () => {
    const b = await ev(p, blankPt);
    for (let i = 0; i < 6; i++) await wheel(p, b[0] + 120, b[1] - 80, -2000);
    await sleep(200); let s = await ev(p, S);
    assert(near(s.s, 6) && inBounds(s), '最大：' + JSON.stringify(s));
    for (let i = 0; i < 6; i++) await wheel(p, b[0], b[1], 4000);
    await sleep(200); s = await ev(p, S);
    assert(s.s === 1 && s.x === 0 && s.y === 0 && s.pct === '100%' && s.ta === 'pan-x pan-y', '最小：' + JSON.stringify(s));
  });
  await check('[桌機] 雙擊空白處放大到 2.5×、再雙擊重設；放大後拖曳平移、從標籤上拖曳不會選、單點標籤會選到', async () => {
    let b = await ev(p, blankPt); await dbl(p, b[0], b[1]);
    let s = await ev(p, S); assert(near(s.s, 2.5) && unitOf(s.hash) === '', '雙擊：' + JSON.stringify(s));
    await shot(p, '桌機_圖片放大2.5倍');
    const m = await ev(p, markPt); assert(m, '放大後找不到標籤');
    await mouseDrag(p, m[0], m[1], -60, -40);
    const s2 = await ev(p, S); assert(unitOf(s2.hash) === '' && (s2.x !== s.x || s2.y !== s.y) && inBounds(s2), '拖曳：' + JSON.stringify([s, s2]));
    const m2 = await ev(p, markPt); await p.clickPoint(m2[0], m2[1]); await sleep(400);
    const s3 = await ev(p, S); assert(unitOf(s3.hash) && near(s3.s, 2.5), '點標籤沒選到：' + JSON.stringify(s3));
    await key(p, 'Escape');
    b = await ev(p, blankPt); await dbl(p, b[0], b[1]);
    s = await ev(p, S); assert(s.s === 1, '再雙擊沒重設：' + JSON.stringify(s));
  });
  await check('[桌機] 按鈕 ＋／−／重設、鍵盤 + = - 0', async () => {
    await p.clickSelector('[data-pz="in"]'); let s = await ev(p, S); assert(near(s.s, 1.5), '＋：' + s.s);
    await p.clickSelector('[data-pz="in"]'); s = await ev(p, S); assert(near(s.s, 2.25), '＋＋：' + s.s);
    await p.clickSelector('[data-pz="out"]'); s = await ev(p, S); assert(near(s.s, 1.5), '−：' + s.s);
    await p.clickSelector('[data-pz="fit"]'); s = await ev(p, S); assert(s.s === 1 && s.pct === '100%', '重設：' + s.s);
    await ev(p, () => document.activeElement && document.activeElement.blur());
    await key(p, '+'); s = await ev(p, S); assert(near(s.s, 1.5), '+：' + s.s);
    await key(p, '='); s = await ev(p, S); assert(near(s.s, 2.25), '=：' + s.s);
    await key(p, '-'); s = await ev(p, S); assert(near(s.s, 1.5), '-：' + s.s);
    await key(p, '0'); s = await ev(p, S); assert(s.s === 1, '0：' + s.s);
    assert(await ev(p, () => [...document.querySelectorAll('.pz button')].every((b) => b.getAttribute('aria-label'))), '按鈕沒有 aria-label');
  });
  await check('[桌機] Ctrl＋滾輪（觸控板捏合）在圖上 preventDefault、放大圖片、整頁不縮放', async () => {
    await ev(p, () => { window.__wp = []; window.addEventListener('wheel', (e) => window.__wp.push(e.defaultPrevented)); });
    const b = await ev(p, blankPt);
    for (let i = 0; i < 5; i++) await wheel(p, b[0], b[1], -6, 2); // 觸控板捏合：deltaY 很小
    await sleep(200);
    const s = await ev(p, S), wp = await ev(p, () => window.__wp);
    assert(wp.length === 5 && wp.every(Boolean), 'defaultPrevented：' + JSON.stringify(wp));
    assert(s.s > 1.2 && s.vv === 1, '捏合太不靈敏或整頁縮放：' + JSON.stringify(s));
    await key(p, '0');
  });
  await check('[桌機] 同一張圖重繪保留倍率與位置（遮字自測、收藏、resize），換圖重設', async () => {
    const b = await ev(p, blankPt); await dbl(p, b[0] + 40, b[1] + 30);
    const s = await ev(p, S);
    await p.clickSelector('[data-mode="cover"]'); await sleep(300);
    let t = await ev(p, S); assert(near(t.s, s.s) && near(t.x, s.x, 0.5) && near(t.y, s.y, 0.5), '遮字自測：' + JSON.stringify([s, t]));
    const m = await ev(p, markPt); await p.clickPoint(m[0], m[1]); await sleep(300); // 遮字自測放大後仍可點框翻開
    assert(await ev(p, () => document.querySelectorAll('#ov rect').length > 0) && unitOf((await ev(p, S)).hash), '遮字自測點框沒翻開');
    await p.clickSelector('[data-mode="explore"]'); await sleep(300);
    await p.clickSelector('#favBtn'); await sleep(300); await p.clickSelector('#favBtn'); await sleep(300);
    t = await ev(p, S); assert(near(t.s, s.s), '收藏後：' + JSON.stringify(t));
    await p.setViewport(1280, 720); await sleep(500);
    t = await ev(p, S); assert(near(t.s, s.s) && inBounds(t), 'resize：' + JSON.stringify(t));
    await p.setViewport(1366, 768); await sleep(500);
    await key(p, 'ArrowRight'); await sleep(500);
    t = await ev(p, S); assert(t.s === 1 && t.hash !== s.hash, '換圖沒重設：' + JSON.stringify(t));
    await key(p, 'ArrowLeft'); await sleep(500);
  });
  await check('[桌機] 放大版面：圖面積 ≥1.5 倍、頂列／目錄／縮圖列隱藏、上一張／下一張、重新整理後保留', async () => {
    await go(p, 'atlas'); const a0 = (await ev(p, S)).area;
    await p.clickSelector('[data-big]'); await sleep(400);
    let s = await ev(p, S);
    assert(s.big && s.top === 'none' && s.area >= a0 * 1.5, '面積 ' + a0 + '→' + s.area + ' ' + JSON.stringify(s));
    assert(await ev(p, () => getComputedStyle(document.getElementById('rail')).visibility === 'hidden' && document.getElementById('rail').getBoundingClientRect().right <= 0 && getComputedStyle(document.querySelector('#stage .strip')).display === 'none'), '目錄或縮圖列沒藏');
    assert(await ev(p, () => document.querySelector('[data-big]').getAttribute('aria-pressed') === 'true' && /還原版面/.test(document.querySelector('[data-big]').textContent) && /^第 1／\d+ 張$/.test(document.querySelector('.pz-cnt').textContent)), '切換鈕或張數');
    await shot(p, '桌機_放大版面');
    const h0 = s.hash; await p.clickSelector('[data-vstep="1"]'); await sleep(500);
    s = await ev(p, S); assert(s.hash !== h0 && s.big && /^第 2／/.test(await ev(p, () => document.querySelector('.pz-cnt').textContent)), '下一張：' + s.hash);
    await p.clickSelector('[data-vstep="-1"]'); await sleep(500);
    assert(/^第 1／/.test(await ev(p, () => document.querySelector('.pz-cnt').textContent)), '上一張');
    // 放大版面時頂列的目錄鈕被藏了：標題列的目錄鈕打開抽屜，Esc 關閉
    await p.clickSelector('[data-railbtn]'); await sleep(500);
    assert(await ev(p, () => { const r = document.getElementById('rail'), b = r.getBoundingClientRect(); return document.body.classList.contains('rail-open') && getComputedStyle(r).visibility === 'visible' && b.left >= 0 && b.width > 200 && document.elementFromPoint(b.left + 40, b.top + 40)?.closest('#rail') != null; }), '目錄抽屜沒打開');
    await key(p, 'Escape'); await sleep(500);
    assert(await ev(p, () => !document.body.classList.contains('rail-open') && document.getElementById('main').classList.contains('big')), '目錄抽屜 Esc 沒關或版面被還原');
    await p.reload(); await sleep(1500);
    s = await ev(p, S); assert(s.big && s.top === 'none' && await ev(p, () => localStorage.getItem('vr_atlas_big')) === '1', '重新整理後沒保留：' + JSON.stringify(s));
    const b = await ev(p, blankPt); await wheel(p, b[0], b[1], -300); await sleep(200);
    s = await ev(p, S); assert(s.s > 1.3 && inBounds(s), '放大版面也能縮放：' + JSON.stringify(s));
    await key(p, '0');
  });
  await check('[桌機] Esc：有選構造先取消選取，再按還原版面；切到 #quiz 頂列出現，回圖譜恢復放大版面', async () => {
    const m = await ev(p, markPt); await p.clickPoint(m[0], m[1]); await sleep(300);
    await ev(p, () => document.activeElement && document.activeElement.blur());
    await key(p, 'Escape'); let s = await ev(p, S); assert(!unitOf(s.hash) && s.big, '第一次 Esc：' + JSON.stringify(s));
    await key(p, 'Escape'); s = await ev(p, S); assert(!s.big && s.top !== 'none', '第二次 Esc：' + JSON.stringify(s));
    await p.clickSelector('[data-big]'); await sleep(300);
    await go(p, 'quiz'); assert(await ev(p, () => getComputedStyle(document.querySelector('.top')).display !== 'none' && !document.getElementById('main').classList.contains('big')), '#quiz 頂列沒出現');
    await go(p, 'unit'); assert(await ev(p, () => getComputedStyle(document.querySelector('.top')).display !== 'none'), '構造頁頂列沒出現');
    await go(p, 'atlas'); s = await ev(p, S); assert(s.big && s.top === 'none', '回圖譜：' + JSON.stringify(s));
    await setBig(p, false);
    const e = errs(p); assert(!e.length, e.join(' | '));
  });
  await p.close();
}

// ---------- 觸控：iPad 直向、iPad 橫向、手機 ----------
for (const [tag, W, H] of [['iPad直向', 820, 1180], ['iPad橫向', 1180, 820], ['手機', 390, 844]]) {
  const p = await br.newPage(); await p.setViewport(W, H, { mobile: true, hasTouch: true });
  await p.goto(srv.baseUrl + '/bone/#atlas'); await setBig(p, false); await p.reload(); await sleep(1500);
  const phone = W <= 640;
  if (phone) await shot(p, tag + '_原本版面');
  const s0 = await ev(p, S);
  await check(`[${tag}] 未放大 touch-action: pan-x pan-y；兩指捏合只放大圖片（外框、visualViewport.scale 不變）`, async () => {
    assert(s0.ta === 'pan-x pan-y' && s0.s === 1, '初始：' + JSON.stringify(s0));
    if (phone) assert(!s0.pzShown, '手機沒放大時不該顯示縮放鈕');
    const b = await ev(p, blankPt); await pinch(p, b[0], b[1], 90, 160);
    const s = await ev(p, S);
    assert(s.s > 1.4 && JSON.stringify(s.wrap) === JSON.stringify(s0.wrap) && s.vv === 1 && s.dpr === s0.dpr && inBounds(s) && s.ta === 'none', '捏合：' + JSON.stringify([s0, s]));
  });
  await check(`[${tag}] 放大後單指拖曳平移不選構造；點標籤會選到`, async () => {
    const s = await ev(p, S), m = await ev(p, markPt); if (!m) await shot(p, 'dbg_' + tag); assert(m, '找不到標籤：' + JSON.stringify(s) + JSON.stringify(await ev(p, () => [...document.querySelectorAll('#plate .mk:not(.at)')].slice(0, 3).map((b) => { const r = b.getBoundingClientRect(); return [r.left, r.top, r.width, r.height, (document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) || {}).className]; }))));
    await touchDrag(p, m[0], m[1], 50, 40);
    const s2 = await ev(p, S); assert((s2.x !== s.x || s2.y !== s.y) && !unitOf(s2.hash) && inBounds(s2), '拖曳：' + JSON.stringify([s, s2]));
    const m2 = await ev(p, markPt); await p.clickPoint(m2[0], m2[1], { useTouch: true }); await sleep(500);
    const s3 = await ev(p, S); assert(unitOf(s3.hash), '點標籤：' + JSON.stringify(s3));
    if (W < 1024) await p.clickSelector('#closeIns', { useTouch: true }); else await key(p, 'Escape'); // ≥1024 說明在右欄，沒有關閉鈕
    await sleep(400); assert(!unitOf((await ev(p, S)).hash), '取消選取失敗');
  });
  await check(`[${tag}] 縮放按鈕（命中區 ≥44px、touch-action: manipulation）`, async () => {
    const bs = await ev(p, () => [...document.querySelectorAll('.pz button,[data-big]')].filter((b) => getComputedStyle(b).display !== 'none').map((b) => { const r = b.getBoundingClientRect(); return [b.dataset.pz || 'big', r.width, r.height, getComputedStyle(b).touchAction]; }));
    assert(bs.every((b) => b[1] >= 44 && b[2] >= 44 && b[3] === 'manipulation'), '按鈕：' + JSON.stringify(bs));
    if (phone) {
      assert(JSON.stringify(bs.map((b) => b[0]).sort()) === '["big","fit"]', '手機放大後只留重設與版面切換：' + JSON.stringify(bs));
      assert(await ev(p, () => document.querySelector('[data-pz="fit"]').textContent.includes('重設') && getComputedStyle(document.querySelector('.pz-n')).display === 'none'), '重設字樣');
      const tops = await ev(p, () => [...document.querySelectorAll('.stage-tools > *')].filter((e) => e.getBoundingClientRect().width).map((e) => Math.round(e.getBoundingClientRect().top + e.getBoundingClientRect().height / 2)));
      assert(Math.max(...tops) - Math.min(...tops) < 10, '手機工具列擠成兩列：' + tops);
      await shot(p, tag + '_圖片放大');
      await p.clickSelector('[data-pz="fit"]', { useTouch: true }); await sleep(200);
      const s = await ev(p, S); assert(s.s === 1 && !s.pzShown, '重設後：' + JSON.stringify(s));
    } else {
      await p.clickSelector('[data-pz="fit"]', { useTouch: true }); await sleep(200);
      await p.clickSelector('[data-pz="in"]', { useTouch: true }); await sleep(200);
      let s = await ev(p, S); assert(near(s.s, 1.5), '＋：' + s.s);
      await p.clickSelector('[data-pz="out"]', { useTouch: true }); await sleep(200);
      s = await ev(p, S); assert(s.s === 1, '−：' + s.s);
    }
  });
  await check(`[${tag}] 放大版面` + (W < 1024 ? '：#stage 蓋滿視窗、整頁不捲、底部說明面板可滑出與關閉' : '：頂列、目錄、縮圖列隱藏、圖變大'), async () => {
    await p.clickSelector('[data-big]', { useTouch: true }); await sleep(500);
    let s = await ev(p, S); assert(s.big && s.top === 'none', '沒進放大版面：' + JSON.stringify(s));
    if (W < 1024) {
      const g = await ev(p, () => { const r = document.getElementById('stage').getBoundingClientRect(); return { r: [r.left, r.top, r.width, r.height].map(Math.round), ov: getComputedStyle(document.body).overflow + '/' + getComputedStyle(document.documentElement).overflow, sh: document.scrollingElement.scrollHeight, mt: getComputedStyle(document.querySelector('.mtabs')).display, strip: getComputedStyle(document.querySelector('#stage .strip')).display, wrapH: document.getElementById('plateWrap').style.height }; });
      assert(JSON.stringify(g.r) === JSON.stringify([0, 0, W, H]) && g.strip === 'none' && g.wrapH === '', '版面：' + JSON.stringify(g));
      assert(s.area > s0.area * 1.05, '圖沒有變大：' + s0.area + '→' + s.area);
      await shot(p, tag + '_放大版面');
      await p.clickSelector('[data-railbtn]', { useTouch: true }); await sleep(500);
      assert(await ev(p, () => { const b = document.getElementById('rail').getBoundingClientRect(); return document.body.classList.contains('rail-open') && b.left >= 0 && document.elementFromPoint(b.left + 40, b.top + 40)?.closest('#rail') != null; }), '放大版面的目錄抽屜沒打開');
      await p.clickPoint(W - 20, H / 2, { useTouch: true }); await sleep(500); // 點抽屜外面關閉
      assert(await ev(p, () => !document.body.classList.contains('rail-open')), '目錄抽屜關不掉');
      const m = await ev(p, markPt); await p.clickPoint(m[0], m[1], { useTouch: true }); await sleep(600);
      const ins = await ev(p, () => { const r = document.getElementById('ins').getBoundingClientRect(), pl = document.getElementById('plate'); return { top: r.top, bottom: r.bottom, z: [getComputedStyle(document.getElementById('ins')).zIndex, getComputedStyle(document.getElementById('stage')).zIndex], sel: document.body.classList.contains('has-sel'), hit: document.elementFromPoint(innerWidth / 2, r.top + 30)?.closest('#ins') != null, plTop: pl.offsetTop }; });
      assert(ins.sel && ins.top < H - 100 && ins.hit && +ins.z[0] > +ins.z[1] && ins.plTop === 0, '說明面板沒滑出或被蓋住：' + JSON.stringify(ins));
      await shot(p, tag + '_放大版面_說明面板');
      await p.clickSelector('#closeIns', { useTouch: true }); await sleep(500);
      assert(!(await ev(p, () => document.body.classList.contains('has-sel'))), '說明面板關不掉');
      const b = await ev(p, blankPt); await pinch(p, b[0], b[1], 60, 160);
      s = await ev(p, S); assert(s.s > 1.5 && inBounds(s) && s.vv === 1, '放大版面捏合：' + JSON.stringify(s));
      await p.setViewport(H, W, { mobile: true, hasTouch: true }); await sleep(500); // 轉向後重新夾邊界
      s = await ev(p, S); assert(inBounds(s) && s.s > 1.5, '轉向後：' + JSON.stringify(s));
      await p.setViewport(W, H, { mobile: true, hasTouch: true }); await sleep(500);
    } else {
      assert(s.area > s0.area * 1.3, '圖沒有變大：' + s0.area + '→' + s.area);
      await shot(p, tag + '_放大版面');
    }
    await p.clickSelector('[data-big]', { useTouch: true }); await sleep(400);
    s = await ev(p, S); assert(!s.big && s.top !== 'none', '還原：' + JSON.stringify(s));
    const e = errs(p); assert(!e.length, e.join(' | '));
  });
  await p.close();
}

// ---------- 五個單元各跑一次基本縮放（bone 是真圖，其他在沒有金鑰時是占位圖） ----------
for (const u of ['bone', 'repro', 'avian', 'neuro', 'muscle']) {
  const p = await br.newPage(); await p.setViewport(1366, 768);
  await p.goto(srv.baseUrl + '/' + u + '/#atlas'); await sleep(1500);
  await check(`[${u}] 圖譜滾輪放大、按鈕重設、外框不變`, async () => {
    const s0 = await ev(p, S), r = s0.pr;
    await wheel(p, (r[0] + r[2]) / 2, (r[1] + r[3]) / 2, -400); await sleep(200);
    const s = await ev(p, S); assert(s.s > 1.5 && JSON.stringify(s.wrap) === JSON.stringify(s0.wrap) && inBounds(s), JSON.stringify([s0, s]));
    await p.clickSelector('[data-pz="fit"]'); assert((await ev(p, S)).s === 1, '重設');
    const e = errs(p); assert(!e.length, e.join(' | '));
  });
  await p.close();
}

await br.close(); srv.close();
for (const r of results) console.log(r.join('  '));
console.log(`\n${results.length - failures}/${results.length} passed`);
process.exit(failures ? 1 : 0);
