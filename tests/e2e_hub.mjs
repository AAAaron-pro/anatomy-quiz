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
    assert(s.layers === 3, '深度導覽層數不對：' + s.layers); // NTUVM＋森林＋進度與考試日期
    assert(!SIMPLIFIED.test(s.text), '首頁出現簡體字');
    const e = errs(p); assert(!e.length, e.join(' | '));
    if (SHOTS) await p.captureScreenshot(path.join(shotDir, `hub-${label}-0.png`));
  });
  await check(`[${label}] 首頁可點元件都 ≥ 44px、沒有橫向捲動`, async () => {
    const s = await ev(p, smallTargets); assert(!s.length, s.join('; '));
    const ox = await ev(p, () => document.documentElement.scrollWidth - innerWidth); assert(ox <= 0, '橫向溢出 ' + ox);
  });
  for (let i = 0; i < REG.length; i++) {
    await check(`[${label}] 森林裡用選單找「${REG[i].name}」：聚焦後圖標出現且在畫面內`, async () => {
      await ev(p, () => scrollTo(0, innerHeight)); await sleep(1300);
      await ev(p, () => { const m = document.querySelector('#forest .f-menu'); if (m.hidden) document.querySelector('#forest .f-menu-btn').click(); });
      await sleep(200);
      await ev(p, (id) => document.querySelector('#forest [data-find="' + id + '"]').click(), REG[i].id); await sleep(3400);
      const s = await ev(p, (id) => ({ cur: [...document.querySelectorAll('#depth button')].findIndex((b) => b.getAttribute('aria-current') === 'true'),
        open: document.querySelector('[data-spot="' + id + '"]').classList.contains('open'),
        box: (() => { const r = document.querySelector('[data-spot="' + id + '"] .ico').getBoundingClientRect(); return [r.left, r.right, r.top, r.bottom]; })() }), REG[i].id);
      assert(s.cur === 1, '導覽停在 ' + s.cur);
      assert(s.open, '圖標沒有出現');
      assert(s.box[0] > -5 && s.box[1] < w + 5 && s.box[2] > -5 && s.box[3] < h + 5, '圖標不在畫面內：' + JSON.stringify(s.box));
      const st = await ev(p, smallTargets); assert(!st.length, st.join('; '));
      if (SHOTS) await p.captureScreenshot(path.join(shotDir, `hub-${label}-${i + 1}.png`));
      await ev(p, () => { const r = document.querySelector('#forest .f-reset'); if (!r.hidden) r.click(); }); await sleep(1200);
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
    await ev(p, (k) => scrollTo(0, k * innerHeight), 2); await sleep(1200);
    await ev(p, (id) => { const d = new Date(Date.now() + 20 * 864e5); const v = d.toISOString().slice(0, 10); const el = document.getElementById('d-' + id); el.focus(); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); }, first.id);
    await sleep(600);
    const s = await ev(p, (id) => ({ plan: document.querySelector('#d-' + id).closest('.exam').innerText, saved: localStorage.getItem('hub_unit_exams_v1'), focus: document.activeElement && document.activeElement.id }), first.id);
    assert(s.focus === 'd-' + first.id, '改日期後輸入框失去焦點（鍵盤逐位輸入會中斷）：' + s.focus);
    assert(/每天新學/.test(s.plan), '沒有出現計畫：' + s.plan.slice(0, 120));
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
    await ev(p, (k) => scrollTo(0, k * innerHeight), 2); await sleep(1200);
    const txt = await ev(p, () => document.querySelector('.sched').innerText);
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
        hub: !!document.querySelector('.hub-link[href^="../"]'), imgs: [...document.querySelectorAll('#stage img')].map((i) => [i.complete, i.naturalWidth]), text: document.body.innerText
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

// 從單元頁點 NTUVM 回首頁，要回到同一個單元那一層
for (const u of READY.slice(0, 2)) {
  const q = await page(1440, 900, false);
  await check(`從 ${u.name} 點 NTUVM 回首頁會停在森林，而且那個單元是打開的`, async () => {
    await q.goto(srv.baseUrl + '/' + u.id + '/'); await sleep(800);
    const href = await ev(q, () => document.querySelector('.hub-link').getAttribute('href'));
    await q.goto(srv.baseUrl + '/' + u.id + '/' + href); await sleep(1500);
    const cur = await ev(q, () => [...document.querySelectorAll('#depth button')].findIndex((b) => b.getAttribute('aria-current') === 'true'));
    const open = await ev(q, (id) => document.querySelector('[data-spot="' + id + '"]').classList.contains('open'), u.id);
    assert(cur === 1 && open, '停在第 ' + cur + ' 層，單元打開：' + open);
  });
  await q.close();
}
// 神經的對照表：遮一欄後出現可點的格子，點開會顯示原文
if (READY.some((u) => u.id === 'neuro')) {
  const q = await page(1440, 900, false);
  await check('神經對照表：遮欄自測可用', async () => {
    await q.goto(srv.baseUrl + '/neuro/#tables'); await sleep(1200);
    const n0 = await ev(q, () => document.querySelectorAll('.tb tbody tr').length); assert(n0 > 2, '表格沒有列：' + n0);
    await ev(q, () => document.querySelector('[data-tbhide="1"]').click()); await sleep(200);
    const hidden = await ev(q, () => document.querySelectorAll('.tb-cell').length); assert(hidden === n0, '遮欄後格子數 ' + hidden + ' ≠ 列數 ' + n0);
    await ev(q, () => document.querySelector('.tb-cell').click()); await sleep(200);
    const after = await ev(q, () => document.querySelectorAll('.tb-cell').length); assert(after === n0 - 1, '點開後沒有顯示原文');
  });
  await q.close();
}
// 首頁設的考試日期會帶進單元的複習頁；複習卡正面的圖版標題不洩漏答案
if (first) {
  const q = await page(1440, 900, false);
  await check(`${first.name} 複習頁：依考試計畫排新學量、正面不洩漏答案`, async () => {
    await q.goto(srv.baseUrl + '/' + first.id + '/'); await sleep(600);
    await ev(q, (id) => { const d = new Date(Date.now() + 10 * 864e5), v = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); localStorage.setItem('hub_unit_exams_v1', JSON.stringify({ [id]: v })); }, first.id);
    await q.goto(srv.baseUrl + '/' + first.id + '/#review'); await sleep(1200);
    const s = await ev(q, () => ({ head: document.querySelector('.work-head').innerText, front: document.querySelector('.answer').innerText, ans: null }));
    assert(/依考試計畫/.test(s.head), '複習頁沒有採用考試計畫：' + s.head.slice(0, 120));
    await ev(q, () => document.querySelector('[data-flip]').click()); await sleep(300);
    const name = await ev(q, () => [document.querySelector('.answer h2').innerText.trim(), document.querySelector('.answer .en').innerText.trim()]);
    assert(name[0] && !s.front.includes(name[0]), '翻面前的提示就含答案「' + name[0] + '」');
    assert(!name[1] || name[1].length < 3 || !s.front.toLowerCase().includes(name[1].toLowerCase()), '翻面前的提示就含英文答案「' + name[1] + '」');
    await ev(q, () => localStorage.removeItem('hub_unit_exams_v1'));
  });
  await check(`${first.name} 複習：按「忘了」的卡不會立刻重出`, async () => {
    await q.goto(srv.baseUrl + '/' + first.id + '/#review'); await q.reload(); await sleep(1000); // 同網址只換 hash 不會重新載入
    const seen = [];
    for (let i = 0; i < 3; i++) {
      const name = await ev(q, () => { document.querySelector('[data-flip]').click(); return document.querySelector('.answer h2').innerText.trim(); });
      seen.push(name);
      await ev(q, (r) => document.querySelector('[data-rate="' + r + '"]').click(), i === 0 ? 1 : 3); await sleep(250);
    }
    assert(seen[1] !== seen[0] && seen[2] !== seen[0], '忘了之後馬上又出現：' + seen.join(' → '));
  });
  await q.close();
}

await br.close(); srv.close();
for (const r of results) console.log(r.join('  '));
console.log(`\n${results.length - failures}/${results.length} passed`);
process.exit(failures ? 1 : 0);
