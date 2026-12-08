// 單元頁測驗模式 E2E：刷單題（無限）、10／30 分鐘計時測驗（交卷才看對錯、成績與錯題回顧）、整份考古題（原卷順序）、結果寫回 FSRS；骨骼指認也有計時測驗；手機可用。用法：node tests/e2e_quiz_modes.mjs
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startStaticServer, launchChrome } from './cdp_helper.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = []; let failures = 0;
async function check(name, fn) { if (process.env.DBG) console.log("..", name); try { await fn(); results.push(['PASS', name]); } catch (e) { failures++; results.push(['FAIL', name, String(e.message || e).slice(0, 400)]); } }
const assert = (ok, msg) => { if (!ok) throw new Error(msg); };

const srv = await startStaticServer(ROOT);
const br = await launchChrome();
const ev = (p, fn, ...a) => p.evalFn(fn, ...a);
const click = (p, sel) => ev(p, (s) => { const el = document.querySelector(s); if (!el) throw new Error('找不到 ' + s); el.click(); }, sel);
// 桌機版剛載入時渲染程序偶爾會卡住十幾秒（改動前的版本也一樣），先等到頁面能回應再開始
async function ready(p) { for (let i = 0; i < 20; i++) { try { await p.evalJs('1', { timeoutMs: 4000 }); return; } catch (e) { await sleep(500); } } throw new Error('頁面一直沒有回應'); }
const pick = (p, sel, v) => ev(p, (s, val) => { const el = document.querySelector(s); if (!el) throw new Error('找不到 ' + s); el.value = val; el.dispatchEvent(new Event('change', { bubbles: true })); }, sel, v);
const errs = (p) => { const t = p.getTelemetry(); return [...t.consoleErrors.map((e) => e.text), ...t.exceptions.map((e) => e.text || JSON.stringify(e)), ...t.localHttpErrors.map((e) => e.status + ' ' + e.url)].filter((x) => !/firebase|gstatic|googleapis|fonts/i.test(x)); };
const state = (p) => ev(p, () => ({
  modes: [...document.querySelectorAll('[data-tmode]')].map((b) => b.dataset.tmode + (b.getAttribute('aria-pressed') === 'true' ? '*' : '')),
  start: !!document.querySelector('[data-tstart]'), clock: (document.getElementById('tleft') || {}).textContent || '',
  verdict: !!document.querySelector('#work .verdict'), count: (document.querySelector('.work-head .mono.muted') || {}).textContent || '',
  score: (document.querySelector('.tscore b') || {}).textContent || '', miss: document.querySelectorAll('.tmiss').length,
  meta: (document.querySelector('.qmeta .tag.past') || {}).textContent || '',
}));

for (const [label, w, h, touch] of [['desktop', 1440, 900, false], ['phone', 390, 844, true]]) {
  const p = await br.newPage(); await p.setViewport(w, h, { mobile: touch, hasTouch: touch });
  await p.goto(srv.baseUrl + '/repro/#quiz', { timeoutMs: 60000 }); await sleep(1500); await ready(p);
  await ev(p, () => { window.confirm = () => true; localStorage.clear(); });

  await check(`[${label}] 生殖：四種模式都在；刷單題即時對錯，刷完一輪自動接下一輪`, async () => {
    const s = await state(p);
    assert(s.modes.join() === 'drill*,t10,t30,paper', '模式列：' + s.modes);
    for (let i = 0; i < 20 && !(await ev(p, () => !!document.querySelector('[data-opt]'))); i++) await click(p, '[data-qnav="1"]'); // 第一題可能是簡答／配對，找一題選擇題
    await click(p, '[data-opt="0"]'); await sleep(200);
    assert((await state(p)).verdict, '刷單題沒有即時對錯');
    const [cur, n] = (await state(p)).count.split('/').map(Number);
    for (let i = cur; i <= n; i++) await click(p, '[data-qnav="1"]'); // 最後一題再按下一題＝接回新一輪的第 1 題
    await sleep(200);
    const c = (await state(p)).count; assert(/^\s*1 \/ /.test(c) && !(await state(p)).verdict, '刷完一輪沒有接新一輪：' + c);
  });

  await check(`[${label}] 生殖：10 分鐘測驗＝開始畫面 → 15 題倒數、作答直接下一題不顯示對錯 → 交卷看成績與錯題，並寫回 FSRS`, async () => {
    await click(p, '[data-tmode="t10"]'); await sleep(200);
    let s = await state(p); assert(s.start && !s.clock, '沒有開始畫面：' + JSON.stringify(s));
    await click(p, '[data-tstart]'); await sleep(300);
    s = await state(p); assert(/^1 \/ 15$/.test(s.count.trim()) && /^(10:00|9:5\d)$/.test(s.clock), '開始後：' + JSON.stringify(s));
    const before = await ev(p, () => JSON.stringify(window.VR.Store.mem.units));
    for (let i = 0; i < 3; i++) {
      const has = await ev(p, () => !!document.querySelector('[data-opt]'));
      if (has) await click(p, '[data-opt="1"]'); else await ev(p, () => { const f = document.getElementById('clozeIn') || document.querySelector('[data-pair]'); if (f && f.id) { f.value = 'x'; document.querySelector('[data-cloze]').click(); } else document.querySelector('[data-qnav="1"]').click(); });
      await sleep(150);
      s = await state(p); assert(!s.verdict, '計時測驗中顯示了對錯');
    }
    const after = await ev(p, () => Object.values(window.VR.Store.mem.units).filter((u) => u.fsrs && Date.now() - u.fsrs.lastReview < 60000).length);
    assert(after > 0, 'FSRS 沒有寫入：' + before.length);
    await click(p, '[data-tfinish]'); await sleep(300);
    s = await state(p); assert(/^\d+ \/ 15$/.test(s.score) && s.miss >= 12, '成績頁：' + JSON.stringify(s));
    await ev(p, () => document.querySelector('.tmiss summary').click()); await sleep(100);
    assert(await ev(p, () => !!document.querySelector('.tmiss[open] .explain')), '錯題回顧沒有詳解');
    await ev(p, () => document.dispatchEvent(new KeyboardEvent('keydown', { key: '1', bubbles: true }))); await sleep(100);
    assert((await state(p)).score, '成績頁按數字鍵跑掉了');
  });

  await check(`[${label}] 生殖：30 分鐘測驗時間到自動交卷`, async () => {
    await click(p, '[data-tmode="t30"]'); await click(p, '[data-tstart]'); await sleep(200);
    assert(/^(30:00|29:5\d)$/.test((await state(p)).clock), '倒數不是 30 分鐘');
    await ev(p, () => { const real = window.__now = Date.now; Date.now = () => real.call(Date) + 31 * 60000; });
    await sleep(1600);
    const s = await state(p); await ev(p, () => { Date.now = window.__now; });
    assert(s.score.endsWith('/ 45') && /not answered/.test(await ev(p, () => document.querySelector('.tscore span').textContent)), '時間到沒交卷：' + JSON.stringify(s));
  });

  await check(`[${label}] 生殖：整份考古題依原卷順序、每題即時對錯、最後一題後出成績`, async () => {
    await click(p, '[data-tmode="paper"]'); await sleep(200);
    assert(await ev(p, () => !!document.querySelector('[data-tpaper="2021"][aria-pressed="true"]')), '沒有 2021 卷');
    // 手機不出簡答（和刷題同一個規則，紅隊 D-06）：2021 卷少 4 題，開始畫面要說明
    const nSa = label === 'phone' ? 0 : 4, intro = await ev(p, () => document.querySelector('.tstart').textContent);
    assert(nSa ? !/left out on a phone/.test(intro) : /4 short-answer or essay questions left out on a phone/.test(intro), '開始畫面：' + intro);
    await click(p, '[data-tstart]'); await sleep(300);
    const refs = [];
    for (let i = 0; i < 40; i++) {
      const s = await state(p); if (s.score) break;
      refs.push(s.meta);
      if (i === 0) { await click(p, '[data-opt="0"]'); await sleep(100); assert((await state(p)).verdict, '考古卷沒有即時對錯'); }
      await click(p, '[data-qnav="1"]'); await sleep(60);
    }
    assert(refs.length === 17 + nSa && refs[0] === '2021 Q1' && refs.indexOf('2021 Matching') > refs.indexOf('2021 Q20') && (nSa ? refs.at(-1).startsWith('2021 SA') : refs.at(-1) === '2021 Matching'), '順序：' + refs.join(','));
    assert((await state(p)).score.endsWith('/ ' + (17 + nSa)), '沒有出成績');
    await click(p, '[data-tmode="drill"]'); await sleep(200);
    assert(!(await state(p)).start, '回不到刷單題');
  });

  await check(`[${label}] 生殖：範圍是下拉選單（附題數），換範圍會重出題；題目連到正確的構造單元`, async () => {
    const o = await ev(p, () => [...document.querySelectorAll('#qScope option')].map((x) => x.value + '=' + x.textContent));
    assert(o.length >= 4 && o[0].startsWith('all=') && /（\d+）$/.test(o[0]), '範圍選單：' + o);
    await pick(p, '#qScope', 'past'); await sleep(200);
    const s = await ev(p, () => ({ v: document.querySelector('#qScope').value, n: document.querySelector('.work-head .mono.muted').textContent, past: [...document.querySelectorAll('#qScope option')].find((x) => x.value === 'past').textContent }));
    assert(s.v === 'past' && s.past.endsWith('（' + s.n.split('/')[1].trim() + '）'), '換範圍後：' + JSON.stringify(s));
    await pick(p, '#qScope', 'all'); await sleep(200);
    const u = await ev(p, () => VR_DATA.quiz.find((q) => q.id === 'q11').units.join());
    assert(u === 'ovary', '2021 Q11 的單元：' + u);
  });

  await check(`[${label}] 骨骼：指認也有 10 分鐘測驗（沒有考古卷），作答不顯示對錯，交卷有成績與圖`, async () => {
    await p.goto(srv.baseUrl + '/bone/#spot', { timeoutMs: 60000 }); await sleep(1500); await ready(p);
    await ev(p, () => { window.confirm = () => true; });
    let s = await state(p); assert(s.modes.join() === 'drill*,t10,t30', '骨骼模式列：' + s.modes);
    await pick(p, '#spType', 'mc4'); await click(p, '[data-tmode="t10"]'); await click(p, '[data-tstart]'); await sleep(300);
    s = await state(p); assert(/^1 \/ 20/.test(s.count.trim()) && s.clock, '開始後：' + JSON.stringify(s));
    await click(p, '[data-sp-opt]'); await sleep(200);
    s = await state(p); assert(/^2 \/ 20/.test(s.count.trim()) && !s.verdict, '作答後：' + JSON.stringify(s));
    await click(p, '[data-sp-go]'); await sleep(200); // 再跳過一題：第一題可能剛好答對（選項修好後含正解，紅隊 D-08），回顧至少要列出這題跳過的
    await click(p, '[data-tfinish]'); await sleep(300);
    s = await state(p); assert(s.score.endsWith('/ 20') && s.miss >= 1, '成績頁：' + JSON.stringify(s));
    assert(await ev(p, () => document.querySelectorAll('.tmiss svg .lead, .tmiss svg rect, .tmiss svg *').length > 0), '錯題圖沒有畫出框');
  });

  if (label === 'phone') await check('[phone] 測驗畫面沒有橫向溢出，畫面內按鈕 ≥ 44px', async () => {
    await p.goto(srv.baseUrl + '/repro/#quiz', { timeoutMs: 60000 }); await sleep(1200); await ready(p);
    await click(p, '[data-tmode="t30"]'); await click(p, '[data-tstart]'); await sleep(300);
    const s = await ev(p, () => {
      const small = [], W = innerWidth;
      for (const el of document.querySelectorAll('#work button, #work a[href], #work input')) {
        const r = el.getBoundingClientRect(); if (!r.width || el.closest('.wh-opts') || r.top > innerHeight) continue;
        if (r.width < 43.5 || r.height < 43.5) small.push(el.className + ' ' + el.textContent.trim().slice(0, 10));
      }
      return { small, wide: [...document.querySelectorAll('#work *')].filter((el) => el.getBoundingClientRect().right > W + 1 && !el.closest('.wh-opts,.crop')).length };
    });
    assert(!s.small.length && !s.wide, JSON.stringify(s));
  });

  await check(`[${label}] 沒有 console 錯誤`, async () => { const e = errs(p); assert(!e.length, e.join(' | ')); });
  await p.close();
}

await br.close(); srv.close();
for (const r of results) console.log(r.join('  '));
console.log(`\n${results.length - failures}/${results.length} passed`);
process.exit(failures ? 1 : 0);
