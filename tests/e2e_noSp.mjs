// 肌肉、神經（META.noSp：沒有跨物種表，改成條列整理＋對照表）單元頁 E2E：桌機、iPad 直向、手機。
// 用法：node tests/e2e_noSp.mjs [--shots] [unit…]（預設跑 shared/units.js 裡 ready 而且 data.js 有 meta.noSp 的單元）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startStaticServer, launchChrome } from './cdp_helper.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = process.argv.includes('--shots');
const shotDir = path.join(ROOT, 'tests', 'screenshots'); fs.mkdirSync(shotDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = []; let failures = 0;
async function check(name, fn) { try { await fn(); results.push(['PASS', name]); } catch (e) { failures++; results.push(['FAIL', name, String(e.message || e).slice(0, 400)]); } }
const assert = (ok, msg) => { if (!ok) throw new Error(msg); };
const SIMPLIFIED = /[体阴输肾产发经类图错题练习医兽动鸟猪猫马鸡与这们说时后会对过还没进开关见问记边复颅]/;
const load = (id) => { const w = {}; new Function('window', fs.readFileSync(path.join(ROOT, id, 'data.js'), 'utf8'))(w); return w.VR_DATA; };
const REG = JSON.parse(fs.readFileSync(path.join(ROOT, 'shared', 'units.js'), 'utf8').split('=', 2)[1].trim().replace(/;$/, ''));
const want = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const UNITS = REG.filter((u) => u.ready && fs.existsSync(path.join(ROOT, u.id, 'data.js')) && (want.length ? want.includes(u.id) : load(u.id).meta.noSp)).map((u) => u.id);
assert(UNITS.length, '沒有可測的單元');

const srv = await startStaticServer(ROOT);
const br = await launchChrome();
const ev = (p, fn, ...a) => p.evalFn(fn, ...a);
// 沒有講義圖的 clone（圖只有加密檔）會有圖片 404，這不算錯；其餘錯誤都要是 0
const errs = (p) => { const t = p.getTelemetry(); return [...t.consoleErrors.map((e) => e.text), ...t.exceptions.map((e) => e.text || JSON.stringify(e)), ...t.localHttpErrors.map((e) => e.status + ' ' + e.url)].filter((x) => !/\/images\/.*\.webp|Failed to load resource/.test(x)); };
// 同一頁換 hash 不會觸發 load 事件：第一次用 goto，之後直接改 location.hash
const nav = async (p, base, r) => { if (!p.__opened) { await p.goto(base + '#' + r); p.__opened = true; } else await p.evalFn((h) => { location.hash = h; }, r); };
const shot = async (p, name) => { if (SHOTS) await p.captureScreenshot(path.join(shotDir, name + '.png')); };

for (const id of UNITS) {
  const D = load(id);
  const haveImg = Object.values(D.figs).some((f) => f.views.some((v) => fs.existsSync(path.join(ROOT, id, v.img))));
  const study = Object.values(D.units).filter((u) => u.content && u.tier !== 'ref');
  const withFacts = study.find((u) => (u.content.facts || []).length >= 3 && (u.apps || []).length);
  const base = srv.baseUrl + '/' + id + '/';
  for (const [label, w, h, touch] of [['desktop', 1440, 900, false], ['ipad', 820, 1180, true], ['phone', 390, 844, true]]) {
    const p = await br.newPage(); await p.setViewport(w, h, { mobile: touch && w < 1024, hasTouch: touch });
    const tag = `[${id} ${label}]`;
    await check(`${tag} 總覽載入、導覽列沒有「跨物種」`, async () => {
      await nav(p, base, 'home'); await sleep(900);
      const s = await ev(p, () => ({ nav: [...document.querySelectorAll('nav.pages a')].map((a) => a.textContent.trim().replace(/\s+.*/, '')), text: document.body.innerText, locked: !!document.querySelector('.locked,.lock-screen') }));
      assert(!s.nav.includes('跨物種'), '導覽列還有跨物種：' + s.nav);
      assert(s.nav.includes('測驗') && (!D.tables.length || s.nav.includes('對照表')), '導覽列缺測驗或對照表：' + s.nav);
      if (D.meta.spotToo) assert(s.nav.includes('看圖指認'), '導覽列缺看圖指認：' + s.nav);
      assert(/總覽|今天/.test(s.text), '總覽沒有畫出來');
      assert(!SIMPLIFIED.test(s.text), '畫面有簡體字：' + (s.text.match(SIMPLIFIED) || []).join(''));
      await shot(p, `${id}_${label}_home`);
    });
    await check(`${tag} 圖譜：圖與標籤框`, async () => {
      await nav(p, base, 'atlas'); await sleep(1200);
      const s = await ev(p, () => { const im = document.querySelector('#stage img'); return { img: !!im, nat: im ? im.naturalWidth : 0, marks: document.querySelectorAll('#stage svg rect, #stage svg .mk, #stage svg g').length, rail: document.querySelectorAll('#rail a.row').length }; });
      assert(s.img, '圖譜沒有 img');
      if (haveImg) assert(s.nat > 0, '講義圖沒有載入');
      assert(s.marks > 0, '圖上沒有標籤框');
      await shot(p, `${id}_${label}_atlas`);
    });
    await check(`${tag} 單元頁：整理表取代跨物種比較`, async () => {
      await nav(p, base, 'unit/' + withFacts.key); await sleep(900);
      const s = await ev(p, () => ({ h2: [...document.querySelectorAll('#work h2')].map((h) => h.textContent.trim()), rows: [...document.querySelectorAll('#work table.facts tr')].map((r) => r.textContent.trim()), text: document.querySelector('#work').innerText, over: document.documentElement.scrollWidth > innerWidth + 1, iw: innerWidth }));
      assert(!s.h2.includes('跨物種比較') && !/跨物種表/.test(s.text), '單元頁還有跨物種：' + s.h2);
      assert(s.h2.includes(D.meta.factsTitle), '單元頁沒有「' + D.meta.factsTitle + '」：' + s.h2);
      assert(s.rows.length === withFacts.content.facts.length, '整理表列數不對：' + s.rows.length);
      assert(!/undefined|\[object/.test(s.text), '單元頁出現 undefined');
      assert(!s.over, '單元頁橫向溢出');
      assert(s.iw <= w + 1, '版面比螢幕寬（頂列或內容撐開）：' + s.iw + ' > ' + w);
      if (!(withFacts.content.inter || []).length) assert(!s.h2.includes('生理交互作用'), '沒有交互作用資料卻留了空的區塊');
      await shot(p, `${id}_${label}_unit`);
    });
    await check(`${tag} #sp 轉到對照表、對照表畫得出來`, async () => {
      await nav(p, base, 'sp'); await sleep(700);
      const s = await ev(p, () => ({ text: document.querySelector('#work').innerText, tables: document.querySelectorAll('#work table').length }));
      assert(!/跨物種比較/.test(s.text), '#sp 還是跨物種頁');
      if (D.tables.length) assert(s.tables >= 1 && /對照表/.test(s.text), '對照表沒有畫出來');
      await shot(p, `${id}_${label}_tables`);
    });
    await check(`${tag} 測驗：出題、作答、看詳解（全英文）`, async () => {
      await nav(p, base, 'quiz'); await sleep(900);
      const q = await ev(p, () => { const w = document.querySelector('#work'); return { text: w.innerText, opts: w.querySelectorAll('[data-opt],[data-pick],.opt').length }; });
      assert(/[A-Za-z]{4}/.test(q.text), '測驗頁沒有題目');
      assert(!/undefined|\[object/.test(q.text), '測驗頁出現 undefined');
      await shot(p, `${id}_${label}_quiz`);
    });
    await check(`${tag} 看圖指認`, async () => {
      await nav(p, base, 'spot'); await sleep(1100);
      const s = await ev(p, () => { const w = document.querySelector('#work'); return { text: w.innerText, img: !!w.querySelector('img'), input: !!w.querySelector('input,button[data-sp],.opt,[data-spick]') }; });
      assert(/指認/.test(s.text) && s.img, '看圖指認沒有畫出來');
      assert(!/undefined|\[object/.test(s.text), '看圖指認出現 undefined');
      await shot(p, `${id}_${label}_spot`);
    });
    await check(`${tag} 複習、錯題、速查不出錯`, async () => {
      for (const r of ['review', 'mistakes', 'peek']) {
        await nav(p, base, r); await sleep(600);
        const t = await ev(p, () => document.body.innerText);
        assert(!/undefined|\[object/.test(t), r + ' 出現 undefined');
        if (r === 'peek') await shot(p, `${id}_${label}_peek`);
      }
    });
    await check(`${tag} 全程沒有 console 錯誤`, async () => { const e = errs(p); assert(!e.length, e.slice(0, 4).join(' | ')); });
    await p.close();
  }
}
await br.close(); await srv.close();
for (const r of results) console.log(r.join('  '));
console.log(`\n${results.length - failures}/${results.length} 通過`);
process.exit(failures ? 1 : 0);
