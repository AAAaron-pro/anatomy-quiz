// 單元首次使用導覽 E2E（runtime/tour.js）：
// 第一次進神經：歡迎卡 → 基本功能 9 步＋神經的工具，每步卡片完整在視窗內、不蓋住目標框、沒有橫向捲軸，完成後記下 base 與 neuro、回到原本的網址；
// 接著進肌肉只出現肌肉的工具，之後兩個單元都不再自動出現；「先不用」／Esc 記成看過並出提示；設定的兩顆重看鈕、總覽的「看一次使用導覽」都能開；
// 導覽中底下的 App 是 inert、鍵盤 →／←／Esc 有效且不觸發 App 快捷鍵；五個單元 × 手機／iPad 直向／iPad 橫向／桌機各跑一輪（每步找得到目標、按鈕 ≥44px、沒有 console 錯誤）；
// 「清除這台裝置上的紀錄」會清掉 hub_tour；localStorage 讀不到時不自動開也不報錯。
// 導覽經過的頁面不算進學習進度（seen、sessions、上次看的圖）；測驗或填圖卷進行中不開導覽（VR.busy）；VR.render() 重畫整頁後框重新對準。
// 用法：node tests/e2e_tour.mjs [--shots 目錄]（本機 Chrome；其他路徑用 CHROME_PATH 環境變數）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startStaticServer, launchChrome } from './cdp_helper.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const si = process.argv.indexOf('--shots'), SHOTS = si > 0 ? path.resolve(process.argv[si + 1] || path.join(ROOT, 'tests', 'screenshots')) : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = []; let failures = 0;
async function check(name, fn) { try { await fn(); results.push(['PASS', name]); } catch (e) { failures++; results.push(['FAIL', name, String(e.message || e).slice(0, 600)]); } }
const assert = (ok, msg) => { if (!ok) throw new Error(msg); };

const srv = await startStaticServer(ROOT);
const br = await launchChrome();
const ev = (p, fn, ...a) => p.evalFn(fn, ...a);
const errs = (p) => { const t = p.getTelemetry(); return [...t.consoleErrors.map((e) => e.text), ...t.exceptions.map((e) => e.text || JSON.stringify(e)), ...t.localHttpErrors.map((e) => e.status + ' ' + e.url)].filter((x) => !/firebase|gstatic|googleapis|fonts|images|\.webp|\.enc|解密|金鑰/i.test(x)); };
const shot = async (p, name) => { if (SHOTS) await p.captureScreenshot(path.join(SHOTS, name + '.png')); };
const SIZES = { phone: [390, 844, true], ipadP: [820, 1180, true], ipadL: [1180, 820, true], desk: [1366, 768, false] };
let nav = 0;
async function open(u, hash = 'home', size = 'desk', opt = {}) {
  const [W, H, touch] = SIZES[size];
  const p = await br.newPage({ tourSeen: opt.tourSeen ?? false });
  if (opt.init) await p.send('Page.addScriptToEvaluateOnNewDocument', { source: opt.init });
  await p.setViewport(W, H, { mobile: touch, hasTouch: touch });
  await go(p, u, hash);
  return p;
}
// 換單元要換網址參數（只換 hash 等不到 load）
async function go(p, u, hash = 'home') { await p.goto(`${srv.baseUrl}/${u}/?n=${++nav}#${hash}`, { timeoutMs: 60000 }); await sleep(1200); }
// 目前這一步：卡片、框、按鈕、版面
const ST = () => {
  const c = document.querySelector('.tour-card'); if (!c) return null;
  const r = c.getBoundingClientRect(), g = document.querySelector('.tour-ring'), gr = g && !g.hidden ? g.getBoundingClientRect() : null;
  const bs = [...c.querySelectorAll('button')].map((b) => { const x = b.getBoundingClientRect(); return [b.textContent.trim(), Math.round(x.width), Math.round(x.height)]; });
  return {
    step: c.dataset.step, place: c.dataset.place, tgt: c.dataset.target, label: c.querySelector('.tour-step').textContent, title: c.querySelector('.tour-title').textContent, body: c.querySelector('.tour-body').textContent,
    card: [r.left, r.top, r.right, r.bottom], ring: gr && [gr.left, gr.top, gr.right, gr.bottom], bs, vw: document.documentElement.clientWidth, vh: innerHeight,
    sw: document.documentElement.scrollWidth, hash: location.hash, inert: [...document.querySelectorAll('.app, .mtabs')].every((x) => x.hasAttribute('inert')),
    focusIn: c.contains(document.activeElement), role: c.getAttribute('role'), modal: c.getAttribute('aria-modal'), lab: !!document.getElementById(c.getAttribute('aria-labelledby')),
  };
};
const state = (p) => ev(p, ST);
// 一步的版面檢查：卡片在視窗內、框不被卡片蓋住（卡片刻意放在框裡的 inside 除外）、沒有橫向捲軸、按鈕 ≥44px、App inert、焦點在卡片裡
function layoutOk(s) {
  const [l, t, r, b] = s.card, e = 0.5;
  assert(l >= -e && t >= -e && r <= s.vw + e && b <= s.vh + e, `${s.step} 卡片超出視窗 ${JSON.stringify(s.card)} ${s.vw}x${s.vh}`);
  if (s.ring && s.place !== 'inside') { const [gl, gt, gr, gb] = s.ring; assert(r <= gl + e || l >= gr - e || b <= gt + e || t >= gb - e, `${s.step} 卡片蓋住目標框 card=${JSON.stringify(s.card)} ring=${JSON.stringify(s.ring)} ${s.place}`); }
  assert(s.sw <= s.vw + 1, `${s.step} 有橫向捲軸 ${s.sw} > ${s.vw}`);
  assert(s.bs.every((x) => x[2] >= 44 && x[1] >= 44), `${s.step} 按鈕小於 44px ${JSON.stringify(s.bs)}`);
  assert(s.inert && s.focusIn && s.role === 'dialog' && s.modal === 'true' && s.lab, `${s.step} inert／焦點／dialog 屬性 ${JSON.stringify([s.inert, s.focusIn, s.role, s.modal, s.lab])}`);
}
const nextBtn = (p) => ev(p, () => document.querySelector('[data-tour-act="next"]').click());
// 從目前這步一路按到結束，回傳每一步的狀態；onStep(s, i) 可截圖
async function runAll(p, onStep) {
  const out = [];
  for (let i = 0; i < 30; i++) {
    await sleep(750);
    const s = await state(p); if (!s) break;
    out.push(s); if (onStep) await onStep(s, i);
    await nextBtn(p);
  }
  await sleep(700);
  return out;
}
const rec = (p) => ev(p, () => JSON.parse(localStorage.getItem('hub_tour') || 'null'));
const toastTxt = (p) => ev(p, () => [...document.querySelectorAll('.toast')].map((t) => t.textContent).join('|'));

// ---------- 第一次進神經 → 再進肌肉 ----------
{
  const p = await open('neuro', 'home');
  let steps = [];
  await check('[neuro] 第一次進來：歡迎卡（不指向東西、開始／先不用）', async () => {
    const s = await state(p);
    assert(s && s.step === 'welcome' && s.title === '第一次來，帶你看一圈' && /大約一分鐘/.test(s.body) && !s.ring && s.place === 'center', JSON.stringify(s));
    assert(s.bs.map((x) => x[0]).join() === '先不用,開始', JSON.stringify(s.bs)); layoutOk(s);
  });
  await check('[neuro] 開始 → 基本功能 9 步＋神經的工具 4 步，每步找得到目標、版面正確', async () => {
    await nextBtn(p); steps = await runAll(p);
    const base = steps.filter((s) => /^base:/.test(s.step)), unit = steps.filter((s) => /^unit:/.test(s.step));
    assert(base.length === 9 && unit.length === 4 && steps.length === 13, steps.map((s) => s.step).join());
    assert(base[2].label === '基本功能 3 / 9' && unit[1].label === '神經單元的工具 2 / 4', base[2].label + ' / ' + unit[1].label);
    assert(unit.map((s) => s.step).join() === 'unit:spotToo,unit:path,unit:tables,unit:facts', unit.map((s) => s.step).join());
    assert(steps[steps.length - 1].bs.some((b) => b[0] === '完成'), '最後一步要是「完成」');
    steps.forEach((s) => { assert(s.tgt === '1', s.step + ' 找不到目標'); layoutOk(s); });
  });
  await check('[neuro] 完成後記下 base 與 neuro、回到 #home、App 不再 inert', async () => {
    const r = await rec(p), x = await ev(p, () => ({ hash: location.hash, open: !!document.querySelector('.tour'), inert: !!document.querySelector('.app[inert], .mtabs[inert]') }));
    assert(r && r.v === 1 && r.base > 0 && r.units.neuro > 0 && !r.units.muscle, JSON.stringify(r));
    assert(x.hash === '#home' && !x.open && !x.inert, JSON.stringify(x));
    const e = errs(p); assert(!e.length, e.join(' | '));
  });
  await check('[muscle] 接著進肌肉：直接是肌肉的工具（沒有歡迎卡與基本功能）', async () => {
    await go(p, 'muscle', 'home');
    const s0 = await state(p); assert(s0 && s0.step === 'unit:spotToo' && s0.label === '肌肉單元的工具 1 / 4', JSON.stringify(s0));
    const all = await runAll(p);
    assert(all.length === 4 && all.every((s) => /^unit:/.test(s.step) && s.tgt === '1'), all.map((s) => s.step + s.tgt).join());
    all.forEach(layoutOk);
    const r = await rec(p); assert(r.units.muscle > 0 && r.units.neuro > 0 && r.base > 0, JSON.stringify(r));
  });
  await check('[neuro/muscle] 看過之後再進兩個單元都不再自動出現', async () => {
    for (const u of ['muscle', 'neuro']) { await go(p, u, 'atlas'); await sleep(500); assert(!(await state(p)), u + ' 又自動出現'); }
  });
  await p.close();
}

// ---------- 先不用／Esc ----------
{
  const p = await open('bone', 'home');
  await check('[bone] 「先不用」：關掉、base 與 bone 記成看過、提示怎麼重看', async () => {
    await ev(p, () => document.querySelector('[data-tour-act="skip"]').click()); await sleep(300);
    const r = await rec(p), t = await toastTxt(p);
    assert(!(await state(p)) && r.base > 0 && r.units.bone > 0, JSON.stringify(r));
    assert(/使用導覽/.test(t) && /設定/.test(t), t);
  });
  await p.close();
}
{
  const p = await open('repro', 'atlas', 'desk');
  await check('[repro] 第 3 步按 Esc：關掉、記成看過、提示、回到原本的網址、焦點不在 body 以外的 inert 元素', async () => {
    const h0 = await ev(p, () => location.hash);
    await nextBtn(p); await sleep(700); await p.pressKey('ArrowRight'); await sleep(700); await p.pressKey('ArrowRight'); await sleep(900);
    const s = await state(p); assert(s && s.step === 'base:ins', JSON.stringify(s && s.step));
    await p.pressKey('Escape'); await sleep(900);
    const r = await rec(p), t = await toastTxt(p), x = await ev(p, () => ({ hash: location.hash, inert: !!document.activeElement.closest('[inert]') }));
    assert(!(await state(p)) && r.base > 0 && r.units.repro > 0, JSON.stringify(r));
    assert(/使用導覽/.test(t), t); assert(x.hash === h0 && !x.inert, JSON.stringify([h0, x]));
  });
  await p.close();
}

// ---------- 重看入口、鍵盤、inert ----------
{
  const p = await open('bone', 'home', 'desk', { tourSeen: true });
  await check('[bone] 已看過：不自動開', async () => { assert(!(await state(p)), '不該自動開'); });
  await check('[bone] 設定「重看基本功能」：關掉設定對話框、從基本功能第 1 步開始；只有 9 步', async () => {
    await p.clickSelector('#setBtn'); await sleep(300);
    const t = await ev(p, () => { const b = document.querySelector('#settings [data-tour="base"]'); return b && b.closest('.rowline').textContent; });
    assert(/使用導覽/.test(t) && /重看基本功能/.test(t) && /重看這個單元的工具/.test(t), t);
    await p.clickSelector('#settings [data-tour="base"]'); await sleep(800);
    const s = await state(p), dlg = await ev(p, () => !!document.querySelector('dialog[open]'));
    assert(s && s.step === 'base:pages' && s.label === '基本功能 1 / 9' && !dlg, JSON.stringify([s && s.step, dlg]));
    const all = [s].concat(await runAll(p).then((x) => x.slice(1)));
    assert(all.length === 9 && all.every((x) => /^base:/.test(x.step)), all.map((x) => x.step).join());
  });
  await check('[bone] 設定「重看這個單元的工具」：只有骨骼的 3 步', async () => {
    await p.clickSelector('#setBtn'); await sleep(300); await p.clickSelector('#settings [data-tour="unit"]'); await sleep(800);
    const all = await runAll(p);
    assert(all.map((x) => x.step).join() === 'unit:spotQuiz,unit:spotScope,unit:spx' && all[0].label === '骨骼單元的工具 1 / 3', all.map((x) => x.step + ' ' + x.label).join());
  });
  await check('[bone] 總覽「看一次使用導覽」：基本功能＋骨骼工具共 12 步；導覽中 App inert，鍵盤 →／← 換步、J／K／↓／數字鍵不動 App', async () => {
    await go(p, 'bone', 'home');
    await p.clickSelector('[data-tour="all"]'); await sleep(800);
    let s = await state(p); assert(s && s.step === 'base:pages', JSON.stringify(s && s.step));
    await p.pressKey('ArrowRight'); await sleep(900);
    s = await state(p); assert(s.step === 'base:atlas' && s.hash === '#atlas/b_skull_bones' && s.inert, JSON.stringify([s.step, s.hash, s.inert]));
    for (const k of ['j', 'k', 'ArrowDown', 'ArrowUp', '2', 'f', '+']) await p.pressKey(k);
    await sleep(400);
    const s2 = await state(p), fav = await ev(p, () => document.querySelector('#favBtn').getAttribute('aria-pressed'));
    assert(s2.step === 'base:atlas' && s2.hash === s.hash && fav === 'false', 'App 快捷鍵被觸發：' + JSON.stringify([s2.step, s2.hash, fav]));
    await p.pressKey('ArrowLeft'); await sleep(800); assert((await state(p)).step === 'base:pages', '← 沒有回上一步');
    await p.pressKey('Enter'); await sleep(900); assert((await state(p)).step === 'base:atlas', 'Enter 沒有下一步');
    // 點遮罩不會點到底下的 App
    await p.clickPoint(5, 760); await sleep(300); assert((await state(p)).step === 'base:atlas', '點遮罩改變了導覽');
    const rest = await runAll(p); assert(rest.length === 11, '總步數 ' + (rest.length + 1));
    const x = await ev(p, () => ({ hash: location.hash, inert: !!document.querySelector('.app[inert], .mtabs[inert]') }));
    assert(x.hash === '#home' && !x.inert, JSON.stringify(x));
    const e = errs(p); assert(!e.length, e.join(' | '));
  });
  await check('[bone] 放大版面中開導覽：先還原版面（頂列看得到）', async () => {
    await go(p, 'bone', 'atlas'); await ev(p, () => document.querySelector('[data-big]').click()); await sleep(300);
    assert(await ev(p, () => document.querySelector('#main').classList.contains('big')), '沒進入放大版面');
    await ev(p, () => window.HubTour.start('base')); await sleep(900);
    const s = await state(p), big = await ev(p, () => document.querySelector('#main').classList.contains('big'));
    assert(s && s.step === 'base:pages' && s.tgt === '1' && !big, JSON.stringify([s && s.step, s && s.tgt, big]));
    await p.pressKey('Escape'); await sleep(500);
  });
  await p.close();
}

// ---------- 五個單元 × 四種尺寸 ----------
const PLAN = { bone: 3, repro: 3, avian: 3, neuro: 4, muscle: 4 };
for (const size of Object.keys(SIZES)) {
  for (const u of Object.keys(PLAN)) {
    const p = await open(u, 'home', size);
    await check(`[${size}] ${u}：完整一輪（歡迎卡＋9＋${PLAN[u]} 步），每步找得到目標、卡片在視窗內不蓋框、按鈕 ≥44px、沒有 console 錯誤`, async () => {
      const all = await runAll(p, async (s, i) => {
        if (u === 'bone') {
          if (s.step === 'welcome') await shot(p, size + '_welcome');
          if (s.step === 'base:atlas') await shot(p, size + '_base2');
          if (s.step === 'base:ins') await shot(p, size + '_base3');
          if (s.step === 'unit:spotQuiz') await shot(p, size + '_bone1');
        }
        if (u === 'neuro' && s.step === 'unit:path') await shot(p, size + '_neuro_path');
      });
      assert(all.length === 1 + 9 + PLAN[u], all.map((s) => s.step).join());
      all.forEach((s) => { if (s.step !== 'welcome') assert(s.tgt === '1', s.step + ' 找不到目標'); layoutOk(s); });
      if (size === 'phone') assert(all[1].body.indexOf('下面這排') === 0, '手機第 1 步要說下面那排：' + all[1].body);
      else assert(all[1].body.indexOf('上面這排') === 0, '平板桌機第 1 步要說上面那排：' + all[1].body);
      const r = await rec(p); assert(r && r.base > 0 && r.units[u] > 0, JSON.stringify(r));
      const e = errs(p); assert(!e.length, e.join(' | '));
    });
    await p.close();
  }
}

// ---------- 轉向 ----------
{
  const p = await open('bone', 'home', 'phone');
  await check('[phone] 導覽中轉成橫向再轉回直向：重新找目標、卡片在視窗內、沒有橫向捲軸', async () => {
    await nextBtn(p); await sleep(700); await nextBtn(p); await sleep(900); // 基本功能第 2 步（圖譜）
    let s = await state(p); assert(s.step === 'base:atlas', s.step); layoutOk(s);
    await p.setViewport(844, 390, { mobile: true, hasTouch: true }); await sleep(800);
    s = await state(p); assert(s.step === 'base:atlas' && s.tgt === '1', JSON.stringify([s.step, s.tgt])); layoutOk(s);
    await nextBtn(p); await sleep(800); await nextBtn(p); await sleep(800); await nextBtn(p); await sleep(800); await nextBtn(p); await sleep(900); // 第 6 步（目錄）：橫向 844 寬看得到目錄鈕
    s = await state(p); assert(s.step === 'base:rail' && s.tgt === '1' && /目錄鈕/.test(s.body), JSON.stringify([s.step, s.tgt, s.body])); layoutOk(s);
    await p.setViewport(390, 844, { mobile: true, hasTouch: true }); await sleep(800);
    s = await state(p); assert(s.tgt === '1' && /速查/.test(s.body), '轉回直向要換成手機的說明：' + s.body); layoutOk(s);
  });
  await p.close();
}

// ---------- 清除這台裝置上的紀錄 ----------
{
  const p = await open('bone', 'home');
  await check('[bone] 「清除這台裝置上的紀錄」後 hub_tour（含預覽版）不見', async () => {
    await ev(p, () => document.querySelector('[data-tour-act="skip"]').click()); await sleep(300);
    await ev(p, () => localStorage.setItem('Preview_hub_tour', '{"v":1,"base":1,"units":{}}'));
    assert((await rec(p)) && (await ev(p, () => localStorage.getItem('Preview_hub_tour'))), '清除前要有紀錄');
    await ev(p, () => { window.confirm = () => true; document.querySelector('#setBtn').click(); document.querySelector('#wipeBtn').click(); });
    await sleep(3500); await p.waitFor(() => document.readyState === 'complete', 15000); await sleep(800);
    const ls = await ev(p, () => [localStorage.getItem('hub_tour'), localStorage.getItem('Preview_hub_tour')]);
    assert(ls[0] === null && ls[1] === null, JSON.stringify(ls));
  });
  await p.close();
}

// ---------- localStorage 讀不到 ----------
{
  const p = await open('neuro', 'home', 'desk', { init: `(() => { const g = Storage.prototype.getItem; Storage.prototype.getItem = function (k) { if (/hub_tour/.test(k)) throw new Error('SecurityError'); return g.call(this, k); }; })();` });
  await check('[neuro] localStorage 讀不到：不自動開、不報錯；重看鈕照樣能開', async () => {
    assert(!(await state(p)), '不該自動開');
    const e = errs(p); assert(!e.length, e.join(' | '));
    await p.clickSelector('[data-tour="all"]'); await sleep(800);
    assert((await state(p)).step === 'base:pages', '重看沒開');
    await p.pressKey('Escape'); await sleep(400);
    const e2 = errs(p); assert(!e2.length, e2.join(' | '));
  });
  await p.close();
}

// ---------- 導覽不算進學習進度 ----------
// 導覽第 3 步會選一個構造、神經／肌肉會開構造頁，經過複習、刷題、看圖指認、路徑・支配、對照表：全都不能留下學習紀錄或「上次看的圖」
const PROG = () => {
  const m = window.VR.Store.mem, units = m.units || {};
  return {
    seen: Object.keys(units).filter((k) => units[k] && units[k].seen), fsrs: Object.keys(units).filter((k) => units[k] && units[k].fsrs),
    weak: Object.keys(units).filter((k) => units[k] && (units[k].weak || units[k].wrong)), sessions: (m.sessions || []).length, qwrong: Object.keys(m.qwrong || {}).length,
    introduced: Object.keys((m.prefs && m.prefs.introduced) || {}).length, lastAtlas: m.prefs && m.prefs.lastAtlas,
    lsAtlas: Object.keys(localStorage).filter((k) => /_atlas$/.test(k)).map((k) => k + '=' + localStorage.getItem(k)),
  };
};
for (const u of ['bone', 'neuro']) {
  const p = await open(u, 'home');
  await check(`[${u}] 全新設定檔跑完整輪導覽：沒有任何 seen／fsrs／錯題／sessions，prefs.lastAtlas 與 localStorage *_atlas 都沒被設`, async () => {
    const before = await ev(p, PROG);
    assert(!before.seen.length && !before.sessions && !before.lastAtlas && !before.lsAtlas.length, '開始前就有紀錄：' + JSON.stringify(before));
    const all = await runAll(p);
    assert(all.length === 1 + 9 + PLAN[u] && all.some((s) => s.step === 'base:ins'), all.map((s) => s.step).join());
    const x = await ev(p, PROG), h = await ev(p, () => location.hash);
    assert(h === '#home', '沒回到總覽：' + h);
    assert(!x.seen.length && !x.fsrs.length && !x.weak.length && !x.sessions && !x.qwrong && !x.introduced, '導覽寫入了學習紀錄：' + JSON.stringify(x));
    assert(x.lastAtlas == null && !x.lsAtlas.length, '導覽改了上次看的圖：' + JSON.stringify(x));
    const home = await ev(p, () => document.querySelector('#work').textContent);
    assert(!/回到上次看的圖/.test(home), '總覽出現「回到上次看的圖」');
  });
  if (u === 'bone') {
    await check('[bone] 導覽結束後使用者自己點構造，照常記成看過、記下上次看的圖', async () => {
      await go(p, 'bone', 'atlas'); await sleep(300);
      await ev(p, () => document.querySelector('#plate .mk').click()); await sleep(500);
      const x = await ev(p, PROG);
      assert(x.seen.length === 1 && x.lastAtlas && x.lsAtlas.length === 1, JSON.stringify(x));
    });
  }
  await p.close();
}
{
  // 開始前使用者正在看某個構造：導覽關掉回到那一頁，照常記（這是使用者自己看的）
  const p = await open('repro', 'home', 'desk', { tourSeen: true });
  await check('[repro] 從構造頁開導覽再跳過：回到原本那頁，原本那個構造照常記成看過；導覽經過的其他構造不記', async () => {
    const k = await ev(p, () => window.VR.STUDY_UNITS.filter((k) => window.VR.Store.mem.units[k] == null)[3]);
    await go(p, 'repro', 'unit/' + k);
    await ev(p, (k) => { const s = window.VR.Store.mem.units[k]; if (s) delete s.seen; }, k); // 只看導覽回來時的行為
    await ev(p, () => window.HubTour.start('base')); await sleep(800);
    for (let i = 0; i < 3; i++) { await nextBtn(p); await sleep(800); } // 走到第 4 步（經過第 3 步的說明面板）
    await p.pressKey('Escape'); await sleep(900);
    const x = await ev(p, PROG), h = await ev(p, () => location.hash);
    assert(h === '#unit/' + k, '沒回到原本那頁：' + h);
    assert(x.seen.join() === k, '應該只有原本那個構造記成看過：' + JSON.stringify(x.seen));
    assert(x.lastAtlas == null && !x.lsAtlas.length, '導覽改了上次看的圖：' + JSON.stringify(x));
  });
  await p.close();
}

// ---------- 測驗進行中不能開導覽 ----------
{
  const p = await open('bone', 'spot', 'desk', { tourSeen: true });
  await check('[bone] 沒有測驗時 VR.busy() 是 false', async () => { assert((await ev(p, () => window.VR.busy())) === false, 'busy 應該是 false'); });
  await check('[bone] 10 分鐘測驗進行中從設定按「重看基本功能」：不開導覽、提示、設定關掉、測驗還在同一頁繼續', async () => {
    await p.clickSelector('[data-tmode="t10"]'); await sleep(200); await p.clickSelector('[data-tstart]'); await sleep(400);
    const c0 = await ev(p, () => ({ busy: window.VR.busy(), clock: (document.getElementById('tleft') || {}).textContent, hash: location.hash }));
    assert(c0.busy === true && c0.clock, '測驗沒開始：' + JSON.stringify(c0));
    await ev(p, () => { window.__asked = 0; window.confirm = () => { window.__asked++; return false; }; });
    await p.clickSelector('#setBtn'); await sleep(300); await p.clickSelector('#settings [data-tour="base"]'); await sleep(800);
    const s = await state(p), t = await toastTxt(p);
    const x = await ev(p, () => ({ busy: window.VR.busy(), clock: !!document.getElementById('tleft'), hash: location.hash, dlg: !!document.querySelector('dialog[open]'), asked: window.__asked, sess: window.VR.Store.mem.sessions.length }));
    assert(!s, '不該開導覽');
    assert(t.indexOf('測驗或填圖卷還沒做完，做完再看導覽') >= 0, 'toast：' + t);
    assert(x.busy && x.clock && x.hash === c0.hash && !x.dlg && !x.asked, JSON.stringify(x));
    // 總覽的「看一次使用導覽」同樣擋（測驗在別頁照樣算進行中）
    await ev(p, () => { location.hash = 'home'; }); await sleep(600);
    await p.clickSelector('[data-tour="all"]'); await sleep(800);
    assert(!(await state(p)) && (await toastTxt(p)).indexOf('做完再看導覽') >= 0 && (await ev(p, () => window.VR.busy())), '總覽入口沒擋住');
    assert((await ev(p, () => window.HubTour.start('auto'))) === false && !(await state(p)), 'auto 也要擋');
  });
  await p.close();
}
{
  const p = await open('bone', 'spot', 'desk', { tourSeen: true });
  await check('[bone] 填圖卷填了一格後從設定按「重看」：不開導覽、不跳 confirm、提示、填的答案還在', async () => {
    await p.selectOption('#spScope', 'paper'); await sleep(400);
    assert(await ev(p, () => !!document.querySelector('[data-pp]')), '沒有填圖卷');
    assert((await ev(p, () => window.VR.busy())) === false, '還沒填就 busy');
    await p.fillInput('[data-pp]', 'atlas'); await sleep(200);
    await ev(p, () => { window.__asked = 0; window.confirm = () => { window.__asked++; return false; }; });
    assert((await ev(p, () => window.VR.busy())) === true, '填了一格應該 busy');
    await p.clickSelector('#setBtn'); await sleep(300); await p.clickSelector('#settings [data-tour="unit"]'); await sleep(800);
    const s = await state(p), t = await toastTxt(p);
    const x = await ev(p, () => ({ v: (document.querySelector('[data-pp]') || {}).value, hash: location.hash, asked: window.__asked, busy: window.VR.busy() }));
    assert(!s && t.indexOf('做完再看導覽') >= 0, JSON.stringify([s && s.step, t]));
    assert(x.v === 'atlas' && x.hash === '#spot' && !x.asked && x.busy, JSON.stringify(x));
  });
  await p.close();
}

// ---------- 畫面被重畫後重新對準 ----------
{
  const p = await open('bone', 'home', 'desk', { tourSeen: true });
  await check('[bone] 導覽停在圖譜那一步時 VR.render() 重畫整頁：框仍在、target=1、框對準新的圖', async () => {
    await ev(p, () => window.HubTour.start('base')); await sleep(800);
    await nextBtn(p); await sleep(1000);
    let s = await state(p); assert(s.step === 'base:atlas' && s.ring && s.tgt === '1', JSON.stringify([s.step, s.ring, s.tgt]));
    await ev(p, () => { window.__old = document.querySelector('#plateWrap'); window.VR.render(); });
    await sleep(400);
    const replaced = await ev(p, () => !window.__old.isConnected && !!document.querySelector('#plateWrap'));
    assert(replaced, 'VR.render() 沒有換掉 #plateWrap（這個測試就測不到東西）');
    s = await state(p);
    const r = await ev(p, () => { const b = document.querySelector('#plateWrap').getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom]; });
    assert(s.step === 'base:atlas' && s.ring && s.tgt === '1' && s.place !== 'center', '框不見了：' + JSON.stringify([s.step, s.ring, s.tgt, s.place]));
    const vw = s.vw, vh = s.vh, near = (a, b) => Math.abs(a - b) <= 6;
    assert(near(s.ring[0], Math.max(2, r[0] - 4)) && near(s.ring[1], Math.max(2, r[1] - 4)) && near(s.ring[2], Math.min(vw - 2, r[2] + 4)) && near(s.ring[3], Math.min(vh - 2, r[3] + 4)), '框沒對準：' + JSON.stringify([s.ring, r]));
    layoutOk(s);
    await nextBtn(p); await sleep(900); s = await state(p);
    assert(s.step === 'base:ins' && s.tgt === '1', '下一步：' + JSON.stringify([s.step, s.tgt]));
    await p.pressKey('Escape'); await sleep(500);
    const e = errs(p); assert(!e.length, e.join(' | '));
  });
  await p.close();
}

await br.close(); srv.close();
for (const r of results) console.log(r.join('  '));
console.log(`\n${results.length - failures}/${results.length} passed`);
process.exit(failures ? 1 : 0);
