// 手機版單元頁 E2E（≤640px）：底部分頁列、快速複習（題目圖局部放大）、速查、刷題；桌機不出現手機版面。用法：node tests/e2e_phone.mjs [--shots]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startStaticServer, launchChrome } from './cdp_helper.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = process.argv.includes('--shots');
const shotDir = path.join(ROOT, 'tests', 'screenshots'); fs.mkdirSync(shotDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = []; let failures = 0;
async function check(name, fn) { try { await fn(); results.push(['PASS', name]); } catch (e) { failures++; results.push(['FAIL', name, String(e.message || e).slice(0, 300)]); } }
const assert = (ok, msg) => { if (!ok) throw new Error(msg); };
const SIMPLIFIED = /[体阴输肾产发经类图错题练习医兽动鸟猪猫马鸡与这们说时后会对过还没进开关见问记边复颅]/;
const REG = JSON.parse(fs.readFileSync(path.join(ROOT, 'shared', 'units.js'), 'utf8').split('=', 2)[1].trim().replace(/;$/, ''));
const READY = REG.filter((u) => u.ready);

const srv = await startStaticServer(ROOT);
const br = await launchChrome();
const ev = (p, fn, ...a) => p.evalFn(fn, ...a);
const errs = (p) => { const t = p.getTelemetry(); return [...t.consoleErrors.map((e) => e.text), ...t.exceptions.map((e) => e.text || JSON.stringify(e)), ...t.localHttpErrors.map((e) => e.status + ' ' + e.url)].filter((x) => !/firebase|gstatic|googleapis|fonts/i.test(x)); };
// 畫面內可點的東西都要 ≥ 44px；可橫滑列裡被裁掉一半的不算
const layout = () => {
  const small = [], wide = [], W = innerWidth;
  for (const el of document.querySelectorAll('button, a[href], input, select')) {
    const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
    if (!r.width || !r.height || cs.visibility === 'hidden' || el.closest('[hidden],dialog:not([open])')) continue;
    if (r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > W || el.closest('.wh-opts,.strip')) continue;
    if (r.width < 43.5 || r.height < 43.5) small.push((el.id || el.className || el.tagName) + ' ' + (el.textContent || '').trim().slice(0, 12) + ` ${r.width.toFixed(0)}x${r.height.toFixed(0)}`);
  }
  for (const el of document.querySelectorAll('#work, #work *, .top, .top *')) {
    if (el.closest('.wh-opts,.crop,.strip,.spx-wrap,.tb-wrap,[hidden]')) continue; // 跨物種大表、對照表本身就是可橫滑的表格
    const r = el.getBoundingClientRect(); if (r.width && r.right > W + 1) wide.push(el.tagName + '.' + el.className + ' ' + Math.round(r.right));
  }
  return { small, wide: wide.slice(0, 5), W, tabs: getComputedStyle(document.querySelector('.mtabs')).display, nav: getComputedStyle(document.querySelector('nav.pages')).display };
};

for (const u of READY) {
  const p = await br.newPage(); await p.setViewport(390, 844, { mobile: true, hasTouch: true });
  const go = async (h) => { await ev(p, (x) => { location.hash = x; }, h); await sleep(700); };
  await check(`[phone] ${u.name}：底部分頁列取代頂部分頁、沒有橫向溢出、可點元件 ≥ 44px`, async () => {
    await p.goto(srv.baseUrl + '/' + u.id + '/#home'); await sleep(1500);
    for (const h of ['home', 'review', 'peek', 'sp', 'spot', 'quiz', 'atlas', 'unit']) {
      await go(h); const s = await ev(p, layout);
      assert(s.tabs === 'grid' && s.nav === 'none', h + ' 分頁列：' + s.tabs + '/' + s.nav);
      assert(!s.wide.length && s.W === 390, h + ' 溢出：' + s.wide.join('; ') + ' W=' + s.W);
      assert(!s.small.length, h + ' 太小：' + s.small.join('; '));
      if (SHOTS) await p.captureScreenshot(path.join(shotDir, `phone-${u.id}-${h}.png`));
    }
    await go('atlas'); await sleep(400);
    const ins = await ev(p, () => [document.getElementById('ins').getBoundingClientRect().top, innerHeight]);
    assert(ins[0] >= ins[1], '沒選構造時圖譜說明面板露在分頁列上：top ' + ins[0]);
    await ev(p, () => document.querySelector('#plate .mk').click()); await sleep(500);
    const ins2 = await ev(p, () => [document.getElementById('ins').getBoundingClientRect().bottom, document.querySelector('.mtabs').getBoundingClientRect().top]);
    assert(ins2[0] <= ins2[1] + 1, '說明面板被分頁列蓋住：' + ins2);
    const cur = await ev(p, () => { location.hash = 'quiz'; return new Promise((r) => setTimeout(() => r([...document.querySelectorAll('.mtabs a')].map((a) => a.dataset.m + ':' + a.getAttribute('aria-current') + ':' + a.getAttribute('href'))), 600)); });
    assert(cur.includes('drill:page:#' + (u.id === 'bone' ? 'spot' : 'quiz')), '刷題分頁沒標成目前頁：' + cur);
  });
  await check(`[phone] ${u.name}：快速複習的圖放大到被問的框，點圖從同一塊開始放大檢視，翻面後四個評分鈕在畫面內`, async () => {
    await go('review');
    const s = await ev(p, () => { const c = document.querySelector('#qimg .crop'); return { cropped: document.querySelector('#qimg').classList.contains('cropped'), tf: getComputedStyle(c).transform, s: +c.dataset.s || 1 }; });
    if (s.cropped) assert(s.tf !== 'none' && s.s > 1, '有 cropped 卻沒放大：' + JSON.stringify(s));
    await ev(p, () => document.querySelector('#qimg').click()); await sleep(500);
    const z = await ev(p, () => ({ open: document.getElementById('zoom').open, tf: document.getElementById('zoomBox').style.transform, inner: getComputedStyle(document.querySelector('#zoomBox .crop')).transform }));
    assert(z.open && z.inner === 'none', '放大檢視沒開或還帶著卡片的縮放：' + JSON.stringify(z));
    if (s.cropped) assert(/scale\((?!1\))/.test(z.tf), '放大檢視沒從局部開始：' + z.tf);
    await ev(p, () => document.getElementById('zoom').close());
    await ev(p, () => document.querySelector('[data-flip]').click()); await sleep(400);
    const r = await ev(p, () => [...document.querySelectorAll('.rate button')].map((b) => { const x = b.getBoundingClientRect(); return [Math.round(x.top), Math.round(x.bottom), innerHeight]; }));
    assert(r.length === 4 && r.every((x) => x[0] >= 0 && x[1] <= x[2] - 50), '評分鈕被分頁列蓋住或在畫面外：' + JSON.stringify(r));
  });
  await check(`[phone] ${u.name}：速查卡片有功能一句話與考點，搜尋與篩選會縮小清單，點卡片進單元頁`, async () => {
    await go('peek');
    const n0 = await ev(p, () => document.querySelectorAll('.pk').length);
    const first = await ev(p, () => ({ fn: document.querySelector('.pk .pk-fn').textContent.length, ex: document.querySelectorAll('.pk .pts li').length, en: document.querySelector('.pk .pk-h .nm').firstChild.textContent }));
    assert(n0 > 10 && first.fn > 5, '速查卡太少或沒有功能說明：' + n0 + JSON.stringify(first));
    await p.fillInput('#pkIn', first.en.slice(0, 6)); await sleep(300);
    const n1 = await ev(p, () => document.querySelectorAll('.pk').length);
    assert(n1 >= 1 && n1 < n0, `搜尋「${first.en.slice(0, 6)}」後 ${n1}（原 ${n0}）`);
    assert(await ev(p, () => document.activeElement.id === 'pkIn'), '打字時搜尋框失去焦點');
    await p.fillInput('#pkIn', ''); await sleep(200);
    // 沒有考古構造的單元（骨骼）不畫「考古」篩選（紅隊 D-02：永遠是空的篩選不出現）
    const hasExam = await ev(p, () => window.VR.STUDY_UNITS.some((k) => window.VR_DATA.units[k].exam));
    assert((await ev(p, () => !!document.querySelector('[data-pkf="exam"]'))) === hasExam, '「考古」篩選鈕應該' + (hasExam ? '有' : '沒有'));
    if (hasExam) {
      await ev(p, () => document.querySelector('[data-pkf="exam"]').click()); await sleep(300);
      const n2 = await ev(p, () => [document.querySelectorAll('.pk').length, document.querySelectorAll('.pk .pk-h .flag').length]);
      assert(n2[0] >= 1 && n2[0] <= n0 && n2[0] === n2[1], '考古篩選後應全部帶「考」：' + n2);
    }
    const txt = await ev(p, () => document.body.innerText); assert(!SIMPLIFIED.test(txt), '速查出現簡體字：' + txt.match(SIMPLIFIED));
    await ev(p, () => document.querySelector('[data-pkf="all"]').click());
    await ev(p, () => document.querySelector('.pk .pk-h').click()); await sleep(500);
    assert(/^#unit\//.test(await ev(p, () => location.hash)), '點卡片沒進單元頁');
  });
  await check(`[phone] ${u.name}：刷題看圖指認預設 4 選 1；選擇・填空不出簡答與申論`, async () => {
    await go('spot');
    const s = await ev(p, () => ({ opts: document.querySelectorAll('[data-sp-opt]').length, seg: !!document.querySelector('#work .dseg') }));
    assert(s.opts === 4, '指認不是 4 選 1：' + s.opts);
    assert(s.seg === (u.id !== 'bone'), '題型切換顯示不對：' + s.seg);
    await ev(p, () => document.querySelector('[data-sp-opt]').click()); await sleep(300);
    assert(await ev(p, () => !!document.querySelector('.verdict')), '點選項沒有判對錯');
    if (u.id !== 'bone') {
      await go('quiz');
      const types = new Set();
      for (let i = 0; i < 25; i++) { types.add(await ev(p, () => (document.querySelector('.qmeta') || {}).textContent || '')); await ev(p, () => document.querySelector('[data-qnav="1"]').click()); await sleep(80); }
      assert(![...types].some((t) => /簡答|申論/.test(t)), '手機出現簡答／申論：' + [...types].join(','));
    }
    const e = errs(p); assert(!e.length, e.join(' | '));
  });
  await p.close();
}

// 平板與桌機：不出現手機分頁列、原本頂部分頁照舊、題目圖不放大
for (const [label, w, h, touch] of [['desktop', 1440, 900, false], ['ipad-portrait', 820, 1180, true]]) {
  const p = await br.newPage(); await p.setViewport(w, h, { mobile: touch, hasTouch: touch });
  await check(`[${label}] 沒有手機分頁列、頂部分頁照舊、題目圖不局部放大`, async () => {
    await p.goto(srv.baseUrl + '/repro/#review'); await sleep(1500);
    const s = await ev(p, () => ({ tabs: getComputedStyle(document.querySelector('.mtabs')).display, nav: getComputedStyle(document.querySelector('nav.pages')).display, crop: document.querySelector('#qimg').classList.contains('cropped'), tf: getComputedStyle(document.querySelector('#qimg .crop')).transform }));
    assert(s.tabs === 'none' && s.nav === 'flex' && !s.crop && s.tf === 'none', JSON.stringify(s));
  });
  await p.close();
}

await br.close(); srv.close();
for (const r of results) console.log(r.join('  '));
console.log(`\n${results.length - failures}/${results.length} passed`);
process.exit(failures ? 1 : 0);
