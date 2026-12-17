// 肌肉單元的 IVALA 3D 外連（scripts/ext3d.json → meta.ext3d，使用者 2026-12-17）E2E：桌機 1280×800、手機 390×844。
// - 肌肉構造頁：整理表下有 a[data-ext3d]（另開、noopener、連到 VIN 3D Learning），點了出現「已複製」提示；手機連結高度 ≥44px、沒有橫向溢出
// - 關節等非肌肉構造沒有；圖譜說明面板的「關聯」列有 3D 連結；總覽有「3D 輔助：IVALA Learn」區塊與三個外連
// - 神經（沒有設定的單元）完全沒有
// 不真的開外站：測試頁在 window 冒泡階段擋掉連結預設動作（app.js 本身不擋，只複製＋提示）。
// 用法：node tests/e2e_ext3d.mjs（本機 Chrome；其他路徑用 CHROME_PATH）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startStaticServer, launchChrome } from './cdp_helper.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = []; let failures = 0;
async function check(name, fn) { try { await fn(); results.push(['PASS', name]); } catch (e) { failures++; results.push(['FAIL', name, String(e.message || e).slice(0, 400)]); } }
const assert = (ok, msg) => { if (!ok) throw new Error(msg); };
const load = (id) => { const w = {}; new Function('window', fs.readFileSync(path.join(ROOT, id, 'data.js'), 'utf8'))(w); return w.VR_DATA; };
const M = load('muscle'), X = M.meta.ext3d, N = load('neuro');
assert(X && X.units.trapezius === 'Trapezius', 'muscle/data.js 沒有 meta.ext3d（跑 python scripts/assemble.py --patch --only muscle）');
const app = M.units.trapezius.apps[0]; // 有斜方肌的圖
const neuroUnit = Object.values(N.units).find((u) => u.content && (u.content.facts || []).length).key;

const srv = await startStaticServer(ROOT);
const br = await launchChrome();
const ev = (p, fn, ...a) => p.evalFn(fn, ...a);
const errs = (p) => { const t = p.getTelemetry(); return [...t.consoleErrors.map((e) => e.text), ...t.exceptions.map((e) => e.text || JSON.stringify(e)), ...t.localHttpErrors.map((e) => e.status + ' ' + e.url)].filter((x) => !/\/images\/.*\.webp|Failed to load resource/.test(x)); };
// 同一頁換 hash 不會觸發 load 事件：換單元才 goto，同單元直接改 location.hash
const open = async (p, unit, r) => {
  if (p.__unit !== unit) {
    await p.goto(srv.baseUrl + '/' + unit + '/#' + r); p.__unit = unit;
    await ev(p, () => { window.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('a[target="_blank"]')) e.preventDefault(); }); });
  } else await ev(p, (h) => { location.hash = h; }, r);
  await sleep(1000);
};
const linkInfo = (sel) => { const a = document.querySelector(sel); if (!a) return null; const r = a.getBoundingClientRect(); return { href: a.href, target: a.target, rel: a.rel, term: a.dataset.ext3d, h: r.height, text: a.textContent.trim() }; };

for (const [label, w, h, touch] of [['desktop', 1280, 800, false], ['phone', 390, 844, true]]) {
  const tag = `[${label}]`;
  const p = await br.newPage(); await p.setViewport(w, h, { mobile: touch, hasTouch: touch });
  await check(`${tag} 肌肉構造頁 trapezius 有 3D 外連與說明`, async () => {
    await open(p, 'muscle', 'unit/trapezius');
    const s = await ev(p, linkInfo, '#work a[data-ext3d="Trapezius"]');
    assert(s, '沒有 a[data-ext3d="Trapezius"]');
    assert(s.href === X.url && /vin\.com\/3dlearning/.test(s.href), 'href 不對：' + s.href);
    assert(s.target === '_blank' && /noopener/.test(s.rel) && /noreferrer/.test(s.rel), 'target／rel 不對：' + s.target + ' ' + s.rel);
    assert(s.text === '在 IVALA 3D 看這塊肌肉 ›', '連結文字不對：' + s.text);
    if (touch) assert(s.h >= 44, '手機上連結高度不到 44px：' + s.h);
    const t = await ev(p, () => ({ over: document.documentElement.scrollWidth > innerWidth + 1, note: document.querySelector('#work .ext3d p').textContent, en: [...document.querySelectorAll('#work .ext3d [lang="en"]')].map((x) => x.textContent) }));
    assert(!t.over, '構造頁橫向溢出');
    assert(/自己的 VIN 帳號/.test(t.note) && t.en.includes('Trapezius') && t.en.some((x) => x.includes(X.scene)), '說明文字不對：' + t.note + ' / ' + t.en);
  });
  await check(`${tag} 點 3D 連結：出現已複製提示（不離開本站）`, async () => {
    await ev(p, () => { try { navigator.clipboard.writeText = () => Promise.reject(new Error('blocked')); } catch (e) {} document.querySelector('#work a[data-ext3d]').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); });
    await sleep(200);
    const s = await ev(p, () => ({ toast: (document.querySelector('.toast') || {}).textContent || '', href: location.href }));
    assert(s.toast === '已複製 Trapezius，到 IVALA 搜尋列貼上', '提示文字不對：' + s.toast);
    assert(/\/muscle\/#unit\/trapezius$/.test(s.href), '頁面被導走：' + s.href);
  });
  await check(`${tag} 關節（hinge-joint）沒有 3D 外連`, async () => {
    await open(p, 'muscle', 'unit/hinge-joint');
    const s = await ev(p, () => ({ h1: (document.querySelector('#work h1') || {}).textContent, n: document.querySelectorAll('a[data-ext3d]').length }));
    assert(/Hinge/.test(s.h1 || ''), '沒有開到 hinge-joint：' + s.h1);
    assert(s.n === 0, '關節頁不該有 3D 外連');
  });
  await check(`${tag} 圖譜說明面板（${app.fig}/${app.view}）有 3D 連結`, async () => {
    await open(p, 'muscle', `atlas/${app.fig}/${app.view}/trapezius`);
    const s = await ev(p, linkInfo, '#ins .rels a.rel[data-ext3d]');
    assert(s, '說明面板沒有 a.rel[data-ext3d]');
    assert(s.term === 'Trapezius' && s.href === X.url && s.target === '_blank' && /noopener/.test(s.rel), '3D 連結屬性不對：' + JSON.stringify(s));
    const a = await ev(p, () => { const x = document.querySelector('#ins .rels a.rel[data-ext3d]'); return { t: x.title, l: x.getAttribute('aria-label') }; });
    assert(a.t === '在 IVALA 3D 看（會複製英文名）' && /3D/.test(a.l || ''), 'title／aria-label 不對：' + JSON.stringify(a));
    if (touch) assert(s.h >= 44, '手機上 3D 連結高度不到 44px：' + s.h);
  });
  await check(`${tag} 肌肉總覽有 3D 輔助區塊與三個外連`, async () => {
    await open(p, 'muscle', 'home');
    const s = await ev(p, () => { const b = [...document.querySelectorAll('#work .explain')].find((x) => /3D 輔助：IVALA Learn/.test(x.textContent)); if (!b) return null; const as = [...b.querySelectorAll('a')]; return { links: as.map((a) => ({ href: a.href, t: a.target, rel: a.rel, h: a.getBoundingClientRect().height })), over: document.documentElement.scrollWidth > innerWidth + 1, text: b.textContent }; });
    assert(s, '總覽沒有「3D 輔助：IVALA Learn」區塊');
    assert(s.links.length === 3, '外連數不是 3：' + s.links.length);
    assert(JSON.stringify(s.links.map((l) => l.href).sort()) === JSON.stringify([X.join, X.url, X.guide].sort()), '外連網址不對：' + s.links.map((l) => l.href));
    assert(s.links.every((l) => l.t === '_blank' && /noopener/.test(l.rel) && /noreferrer/.test(l.rel)), '外連 target／rel 不對');
    if (touch) assert(s.links.every((l) => l.h >= 44), '手機上外連高度不到 44px：' + s.links.map((l) => l.h));
    assert(!s.over, '總覽橫向溢出');
    assert(/不能共用/.test(s.text), '少了不能共用帳號的說明');
  });
  await check(`${tag} 神經總覽與構造頁沒有 3D 外連`, async () => {
    for (const r of ['home', 'unit/' + neuroUnit]) {
      await open(p, 'neuro', r);
      const s = await ev(p, () => ({ n: document.querySelectorAll('[data-ext3d]').length, blk: /3D 輔助/.test(document.body.innerText) }));
      assert(!s.n && !s.blk, `neuro #${r} 不該有 3D 外連`);
    }
  });
  await check(`${tag} 全程沒有 console 錯誤`, async () => { const e = errs(p); assert(!e.length, e.slice(0, 4).join(' | ')); });
  await p.close();
}
await br.close(); await srv.close();
for (const r of results) console.log(r.join('  '));
console.log(`\n${results.length - failures}/${results.length} 通過`);
process.exit(failures ? 1 : 0);
