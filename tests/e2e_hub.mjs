// 整合站 E2E：首頁（桌機、iPad 直向觸控）＋每個已組裝的單元頁。用法：node tests/e2e_hub.mjs [--shots]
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
async function page(w, h, touch) { const p = await br.newPage(); await p.setViewport(w, h, { mobile: touch && w < 1024, hasTouch: touch }); return p; }
const ev = (p, fn, ...a) => p.evalFn(fn, ...a);
const errs = (p) => { const t = p.getTelemetry(); return [...t.consoleErrors.map((e) => e.text), ...t.exceptions.map((e) => e.text || JSON.stringify(e)), ...t.localHttpErrors.map((e) => e.status + ' ' + e.url)].filter((x) => !/firebase|gstatic|googleapis|fonts/i.test(x)); };
const smallTargets = () => {
  const out = [];
  for (const el of document.querySelectorAll('button, a[href], input, select')) {
    const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
    if (!r.width || !r.height || cs.visibility === 'hidden' || +cs.opacity === 0 || el.closest('[hidden],dialog:not([open])')) continue;
    if (r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) continue;
    if (cs.pointerEvents === 'none' || el.closest('.el') && getComputedStyle(el.closest('.el')).pointerEvents === 'none') continue;
    if (r.width < 43.5 || r.height < 43.5) out.push((el.id || el.className || el.tagName) + ' ' + (el.textContent || '').trim().slice(0, 14) + ` ${r.width.toFixed(0)}x${r.height.toFixed(0)}`);
  }
  return out;
};

for (const [label, w, h, touch] of [['desktop', 1440, 900, false], ['ipad-portrait', 820, 1180, true]]) {
  const p = await page(w, h, touch);
  await check(`[${label}] 首頁載入、果凍字畫好、沒有錯誤`, async () => {
    await p.goto(srv.baseUrl + '/'); await sleep(1500);
    const s = await ev(p, () => ({ cv: [...document.querySelectorAll('.jwrap canvas')].map((c) => c.width), layers: document.querySelectorAll('#depth button').length, text: document.body.innerText }));
    assert(s.cv.length === 2 && s.cv.every((x) => x > 100), '果凍字 canvas 沒畫出來：' + s.cv);
    assert(s.layers === 1 + REG.length, '深度導覽層數不對：' + s.layers);
    assert(!SIMPLIFIED.test(s.text), '首頁出現簡體字');
    const e = errs(p); assert(!e.length, e.join(' | '));
    if (SHOTS) await p.captureScreenshot(path.join(shotDir, `hub-${label}-0.png`));
  });
  await check(`[${label}] 首頁可點元件都 ≥ 44px、沒有橫向捲動`, async () => {
    const s = await ev(p, smallTargets); assert(!s.length, s.join('; '));
    const ox = await ev(p, () => document.documentElement.scrollWidth - innerWidth); assert(ox <= 0, '橫向溢出 ' + ox);
  });
  for (let i = 0; i < REG.length; i++) {
    await check(`[${label}] 捲到第 ${i + 1} 層（${REG[i].name}）：導覽亮起、單元卡就位`, async () => {
      await ev(p, (k) => scrollTo(0, k * innerHeight), i + 1); await sleep(1300);
      const s = await ev(p, (L) => ({ cur: [...document.querySelectorAll('#depth button')].findIndex((b) => b.getAttribute('aria-current') === 'true'), plate: (() => { const el = document.querySelector('.plate[data-l="' + L + '"]'); if (!el || el.hidden) return null; const r = el.getBoundingClientRect(); return [r.left, r.right]; })() }), i + 1);
      assert(s.cur === i + 1, '導覽停在 ' + s.cur);
      assert(s.plate && s.plate[0] > -5 && s.plate[1] < w + 5, '單元卡沒有完整滑進畫面：' + JSON.stringify(s.plate));
      const st = await ev(p, smallTargets); assert(!st.length, st.join('; '));
      if (SHOTS) await p.captureScreenshot(path.join(shotDir, `hub-${label}-${i + 1}.png`));
    });
  }
  await p.close();
}

// 考試日期 → 計畫；資料要存進本機
const p = await page(1440, 900, false);
await p.goto(srv.baseUrl + '/'); await sleep(800);
const first = READY[0];
if (first) {
  await check(`填 ${first.name} 的考試日期會出現到 100% 的計畫，且存進本機`, async () => {
    const idx = REG.findIndex((u) => u.id === first.id) + 1;
    await ev(p, (k) => scrollTo(0, k * innerHeight), idx); await sleep(1200);
    await ev(p, (id) => { const d = new Date(Date.now() + 20 * 864e5); const v = d.toISOString().slice(0, 10); const el = document.getElementById('d-' + id); el.focus(); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); }, first.id);
    await sleep(600);
    const s = await ev(p, (id) => ({ plan: document.querySelector('#d-' + id).closest('.exam').innerText, saved: localStorage.getItem('hub_unit_exams_v1'), focus: document.activeElement && document.activeElement.id }), first.id);
    assert(s.focus === 'd-' + first.id, '改日期後輸入框失去焦點（鍵盤逐位輸入會中斷）：' + s.focus);
    assert(/考前掌握度到 100%/.test(s.plan), '沒有出現計畫：' + s.plan.slice(0, 120));
    assert(s.saved && s.saved.includes(first.id), '沒有存進本機');
    await ev(p, (id) => document.querySelector('[data-clear="' + id + '"]').click(), first.id); await sleep(400);
    const after = await ev(p, () => localStorage.getItem('hub_unit_exams_v1'));
    assert(!after.includes(first.id), '清除後仍有日期');
  });
}
// 本機進度會反映在首頁
if (first) {
  await check('本機學習紀錄會算進首頁的已學與到期數', async () => {
    await ev(p, (ls) => {
      const now = Date.now(), units = {};
      for (let i = 0; i < 5; i++) units['fake-' + i] = { fsrs: { lastReview: now, due: i < 2 ? now - 1000 : now + 864e5 * 5, stability: 10, difficulty: 5 } };
      localStorage.setItem(ls, JSON.stringify({ v: 2, units, attempts: [], qwrong: {}, prefs: {}, savedAt: now }));
    }, first.ls);
    await p.reload(); await sleep(900);
    const idx = REG.findIndex((u) => u.id === first.id) + 1;
    await ev(p, (k) => scrollTo(0, k * innerHeight), idx); await sleep(1200);
    const txt = await ev(p, () => [...document.querySelectorAll('.copy')].map((c) => c.innerText).join('\n'));
    assert(/已學 5/.test(txt) && /今天到期 2/.test(txt), '首頁沒有反映本機紀錄：' + txt.slice(0, 200));
    await ev(p, (ls) => localStorage.removeItem(ls), first.ls);
  });
}
await p.close();

// 每個單元頁
for (const u of READY) {
  for (const [label, w, h, touch] of [['desktop', 1440, 900, false], ['ipad-portrait', 820, 1180, true]]) {
    const q = await page(w, h, touch);
    await check(`[${label}] ${u.name} 單元頁：載入、單元色、回首頁連結、圖片、沒有錯誤`, async () => {
      await q.goto(srv.baseUrl + '/' + u.id + '/#atlas'); await sleep(1500);
      const s = await ev(q, () => ({
        title: document.title, unit: document.documentElement.dataset.unit, teal: getComputedStyle(document.documentElement).getPropertyValue('--teal').trim(),
        hub: !!document.querySelector('.hub-link[href="../"]'), imgs: [...document.querySelectorAll('#stage img')].map((i) => [i.complete, i.naturalWidth]), text: document.body.innerText
      }));
      assert(s.unit === u.id, 'data-unit=' + s.unit);
      assert(s.hub, '沒有回首頁連結');
      assert(s.imgs.length && s.imgs.every((x) => x[0] && x[1] > 0), '圖版圖片沒載入：' + JSON.stringify(s.imgs.slice(0, 3)));
      assert(!SIMPLIFIED.test(s.text), '單元頁出現簡體字');
      const e = errs(q); assert(!e.length, e.join(' | '));
      if (SHOTS) await q.captureScreenshot(path.join(shotDir, `unit-${u.id}-${label}.png`));
    });
    // 圖上的標記框（.mk）跟著講義文字的大小與位置，屬於 WCAG 2.5.8 的「位置由內容決定」例外；其他按鈕都要 ≥ 44px
    await check(`[${label}] ${u.name} 單元頁：可點元件 ≥ 44px（圖上標記除外）`, async () => { const s = (await ev(q, smallTargets)).filter((x) => !/^mk\b/.test(x)); assert(!s.length, s.slice(0, 8).join('; ')); });
    await q.close();
  }
}

await br.close(); srv.close();
for (const r of results) console.log(r.join('  '));
console.log(`\n${results.length - failures}/${results.length} passed`);
process.exit(failures ? 1 : 0);
