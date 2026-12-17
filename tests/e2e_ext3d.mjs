// 外部 3D 解剖（IVALA Learn）介紹（scripts/ext3d.json → meta.ext3d，使用者 2026-12-17）E2E：桌機 1280×800、手機 390×844。
// - muscle、neuro、bone 的總覽有「想看 3D 模型？」按鈕（[data-ext3d-open]）；repro、avian 沒有
// - 點了開 #ext3dDlg：標題、三個小標、剛好三個外連（join、url、guide；另開、noopener noreferrer）、「和這個單元最相關」列數＝related 筆數
// - 小視窗完整在視窗內、內容可捲到底、頁面沒有橫向溢出；手機上按鈕、✕、外連點擊區 ≥44px
// - ✕、Esc、點背景都能關，關了焦點回到按鈕；開關不改網址 hash
// - 肌肉構造頁與圖譜說明面板沒有 data-ext3d 連結（每塊肌肉一個外連的舊做法已拿掉）
// 不真的開外站：只讀連結屬性，不點外連。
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
const ON = ['muscle', 'neuro', 'bone'], OFF = ['repro', 'avian'];
const DATA = Object.fromEntries([...ON, ...OFF].map((u) => [u, load(u)]));
for (const u of ON) assert(DATA[u].meta.ext3d && DATA[u].meta.ext3d.related.length, `${u}/data.js 沒有 meta.ext3d（跑 python scripts/assemble.py --patch --only ${u}）`);
const app = DATA.muscle.units.trapezius.apps[0]; // 有斜方肌的圖

const srv = await startStaticServer(ROOT);
const br = await launchChrome();
const ev = (p, fn, ...a) => p.evalFn(fn, ...a);
const errs = (p) => { const t = p.getTelemetry(); return [...t.consoleErrors.map((e) => e.text), ...t.exceptions.map((e) => e.text || JSON.stringify(e)), ...t.localHttpErrors.map((e) => e.status + ' ' + e.url)].filter((x) => !/\/images\/.*\.webp|Failed to load resource/.test(x)); };
const open = async (p, unit, r) => {
  if (p.__unit !== unit) { await p.goto(srv.baseUrl + '/' + unit + '/#' + r); p.__unit = unit; } else await ev(p, (h) => { location.hash = h; }, r);
  await sleep(1000);
};
const isOpen = (p) => ev(p, () => !!(document.getElementById('ext3dDlg') || {}).open);
const focusOnBtn = (p) => ev(p, () => !!(document.activeElement && document.activeElement.matches('[data-ext3d-open]')));
const dlgInfo = () => {
  const d = document.getElementById('ext3dDlg'), doc = d.querySelector('.ext3d-doc'), r = d.getBoundingClientRect();
  const h3s = [...d.querySelectorAll('h3')], relH = h3s.find((h) => h.textContent === '和這個單元最相關');
  const x = d.querySelector('.dlg-close').getBoundingClientRect();
  doc.scrollTop = doc.scrollHeight; const last = doc.lastElementChild.getBoundingClientRect(), dr = doc.getBoundingClientRect(); const bottomOk = last.bottom <= dr.bottom + 1 && last.bottom <= innerHeight + 1; doc.scrollTop = 0;
  return {
    labelled: d.getAttribute('aria-labelledby'), title: (d.querySelector('h2') || {}).textContent, titleId: (d.querySelector('h2') || {}).id,
    h3: h3s.map((h) => h.textContent), relRows: relH && relH.nextElementSibling ? relH.nextElementSibling.querySelectorAll('li').length : -1,
    links: [...d.querySelectorAll('a')].map((a) => ({ href: a.href, t: a.target, rel: a.rel, h: a.getBoundingClientRect().height })),
    box: { l: r.left, t: r.top, r: r.right, b: r.bottom }, vw: innerWidth, vh: innerHeight, over: document.documentElement.scrollWidth > innerWidth + 1, docOver: doc.scrollWidth > doc.clientWidth + 1,
    x: { h: x.height, w: x.width, label: d.querySelector('.dlg-close').getAttribute('aria-label') }, bottomOk, hash: location.hash,
  };
};

for (const [label, w, h, touch] of [['desktop', 1280, 800, false], ['phone', 390, 844, true]]) {
  const tag = `[${label}]`;
  const p = await br.newPage(); await p.setViewport(w, h, { mobile: touch, hasTouch: touch });
  for (const u of ON) {
    const X = DATA[u].meta.ext3d;
    await check(`${tag} ${u} 總覽有「想看 3D 模型？」，點開小視窗內容與外連正確`, async () => {
      await open(p, u, 'home');
      const b = await ev(p, () => { const x = document.querySelector('#work [data-ext3d-open]'); if (!x) return null; const r = x.getBoundingClientRect(); return { text: x.textContent, tag: x.tagName, type: x.type, h: r.height, note: x.nextElementSibling && x.nextElementSibling.textContent, over: document.documentElement.scrollWidth > innerWidth + 1 }; });
      assert(b, '沒有 [data-ext3d-open]');
      assert(b.text === '想看 3D 模型？' && b.tag === 'BUTTON' && b.type === 'button', '按鈕不對：' + JSON.stringify(b));
      assert(b.note === 'IVALA Learn：獸醫系學生免費，申請後隔天就能開始用。', '按鈕下的小字不對：' + b.note);
      assert(b.h >= 44, '按鈕點擊區不到 44px：' + b.h);
      assert(!b.over, '總覽橫向溢出');
      await p.clickSelector('#work [data-ext3d-open]', { useTouch: touch }); await sleep(300);
      assert(await isOpen(p), '#ext3dDlg 沒有開');
      const s = await ev(p, dlgInfo);
      assert(s.title === '想看 3D 模型？' && s.labelled && s.labelled === s.titleId, '標題／aria-labelledby 不對：' + JSON.stringify([s.title, s.labelled, s.titleId]));
      assert(JSON.stringify(s.h3) === JSON.stringify(['怎麼開始（獸醫系學生免費）', '和這個單元最相關', '除了 3D 模型還有']), '小標不對：' + s.h3);
      assert(s.relRows === X.related.length, `「和這個單元最相關」列數 ${s.relRows} ≠ related ${X.related.length}`);
      assert(s.links.length === 3, '外連數不是 3：' + s.links.length);
      assert(JSON.stringify(s.links.map((l) => l.href)) === JSON.stringify([X.join, X.url, X.guide]), '外連網址不對：' + s.links.map((l) => l.href));
      assert(s.links.every((l) => l.t === '_blank' && /noopener/.test(l.rel) && /noreferrer/.test(l.rel)), '外連 target／rel 不對');
      assert(s.box.l >= 0 && s.box.t >= 0 && s.box.r <= s.vw + 0.5 && s.box.b <= s.vh + 0.5, '小視窗超出視窗：' + JSON.stringify(s.box));
      assert(s.bottomOk, '內容捲不到底');
      assert(!s.over && !s.docOver, '橫向溢出');
      assert(s.x.label === '關閉' && s.x.h >= 44 && s.x.w >= 44, '✕ 不對：' + JSON.stringify(s.x));
      if (touch) assert(s.links.every((l) => l.h >= 44), '手機上外連點擊區不到 44px：' + s.links.map((l) => l.h));
      assert(s.hash === '#home', '開小視窗改了網址：' + s.hash);
    });
  }
  await check(`${tag} 小視窗用 ✕、Esc、點背景都能關，焦點回到按鈕`, async () => {
    await open(p, 'muscle', 'home');
    const ways = [['✕', () => p.clickSelector('#ext3dDlg .dlg-close', { useTouch: touch })], ['Esc', () => p.pressKey('Escape')], ['背景', () => p.clickPoint(4, 4, { useTouch: touch })]];
    for (const [name, act] of ways) {
      await p.clickSelector('#work [data-ext3d-open]', { useTouch: touch }); await sleep(250);
      assert(await isOpen(p), `${name}：沒有開`);
      await act(); await sleep(250);
      assert(!(await isOpen(p)), `${name}：沒有關`);
      assert(await focusOnBtn(p), `${name}：關了之後焦點沒回到按鈕`);
      assert((await ev(p, () => location.hash)) === '#home', `${name}：網址被改了`);
    }
  });
  await check(`${tag} 點小視窗裡的文字不會關`, async () => {
    await p.clickSelector('#work [data-ext3d-open]', { useTouch: touch }); await sleep(250);
    await p.clickSelector('#ext3dDlg h2', { useTouch: touch }); await sleep(200);
    assert(await isOpen(p), '點內容就關了');
    await p.pressKey('Escape'); await sleep(200);
  });
  for (const u of OFF) {
    await check(`${tag} ${u} 總覽沒有「想看 3D 模型？」`, async () => {
      await open(p, u, 'home');
      const n = await ev(p, () => document.querySelectorAll('[data-ext3d-open]').length + (/想看 3D 模型/.test(document.body.innerText) ? 1 : 0));
      assert(n === 0, `${u} 不該有 3D 連結區`);
    });
  }
  await check(`${tag} 肌肉構造頁與圖譜說明面板沒有每塊肌肉的 3D 外連`, async () => {
    await open(p, 'muscle', 'unit/trapezius');
    const a = await ev(p, () => ({ h1: (document.querySelector('#work h1') || {}).textContent, n: document.querySelectorAll('[data-ext3d]').length }));
    assert(/Trapezius/.test(a.h1 || ''), '沒有開到 trapezius：' + a.h1);
    assert(a.n === 0, '構造頁還有 data-ext3d');
    await open(p, 'muscle', `atlas/${app.fig}/${app.view}/trapezius`);
    const b = await ev(p, () => ({ rels: !!document.querySelector('#ins .rels'), n: document.querySelectorAll('[data-ext3d]').length }));
    assert(b.rels, '說明面板沒有開');
    assert(b.n === 0, '說明面板還有 data-ext3d');
  });
  await check(`${tag} 全程沒有 console 錯誤`, async () => { const e = errs(p); assert(!e.length, e.slice(0, 4).join(' | ')); });
  await p.close();
}
await br.close(); await srv.close();
for (const r of results) console.log(r.join('  '));
console.log(`\n${results.length - failures}/${results.length} 通過`);
process.exit(failures ? 1 : 0);
