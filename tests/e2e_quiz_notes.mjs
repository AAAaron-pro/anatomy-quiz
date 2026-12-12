// 刷題頁的筆記（使用者 2026-12-03）：寫這題的筆記 → 選要加到哪些單元（預填這題單元、題目提到的構造、搜尋）→ 附加到那些構造卡；
// 作答前不帶入 q.units（免得洩題）；沒加就換題的草稿收進隨手記；桌機、iPad 直向、手機 44px、沒有橫向捲動、沒有 JS 錯誤。
// 用法：node tests/e2e_quiz_notes.mjs（本機 Chrome；其他路徑用 CHROME_PATH 環境變數；SHOT_DIR 給了就存截圖）
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { startStaticServer, launchChrome } from './cdp_helper.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const srv = await startStaticServer(ROOT), br = await launchChrome();
let n = 0; const ok = (name) => { n++; console.log('PASS', name); };
const jsErrors = p => p.getTelemetry().exceptions.map(e => String(e.text || e.message || JSON.stringify(e)));
const SHOT = process.env.SHOT_DIR;
const STEM = 'Which ovarian part is NOT endocrine?';

// 範圍切到「延伸題」再往下翻，找到指定題目
async function findQ(p, stem) {
  await p.evalJs(`(() => { const s = document.getElementById('qScope'); s.value = 'ext'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`); await sleep(200);
  for (let i = 0; i < 400; i++) {
    if (await p.evalJs(`(document.querySelector('.qstem') || {}).textContent === ${JSON.stringify(stem)}`)) return true;
    await p.evalJs(`document.querySelector('[data-qnav="1"]').click()`); await sleep(15);
  }
  return false;
}

try {
  const p = await br.newPage(); await p.setViewport(1366, 900);
  await p.goto(srv.baseUrl + '/repro/#quiz'); await sleep(1500);
  assert.ok(await findQ(p, STEM), '找到題目');

  // 作答前：✎ 打開是「這題的筆記」，選項提到的構造可選，q.units（正解單元）還不帶入
  await p.evalJs(`document.querySelector('.notes-link').click()`); await p.waitFor(`!!document.querySelector('.qn-chip')`, 8000);
  assert.equal(await p.evalJs(`document.querySelector('.qn-to').hidden`), false, '刷題頁顯示「加到這些單元」');
  assert.match(await p.evalJs(`document.querySelector('.qn-cur').textContent`), /這題的筆記/);
  const before = await p.evalJs(`[...document.querySelectorAll('.qn-chip')].map(b => b.dataset.qk)`);
  assert.ok(before.includes('corpus-luteum') && before.includes('granulosa-cells') && before.includes('zona-pellucida'), '選項提到的構造：' + before);
  assert.ok(!before.includes('ovary'), '作答前不帶入這題的單元（免得洩題）');
  assert.equal(await p.evalJs(`document.querySelectorAll('.qn-chip.on').length`), 0, '作答前沒有預選');
  ok('作答前：選項提到的構造可選、不洩題');

  // 作答後：預選這題的單元
  await p.evalJs(`document.querySelector('[data-opt="2"]').click()`); await sleep(400);
  assert.deepEqual(await p.evalJs(`[...document.querySelectorAll('.qn-chip.on')].map(b => b.dataset.qk)`), ['ovary'], '作答後預選這題的單元');
  assert.ok(await p.evalJs(`!!document.querySelector('.explain ~ .qnote-row [data-qnote], .qnote-row [data-qnote]')`), '詳解下有「這題寫筆記」');
  ok('作答後帶入這題的單元');

  // 改選：取消 ovary、加 corpus luteum、搜尋 granulosa
  await p.evalJs(`document.querySelector('.qn-chip[data-qk="ovary"]').click()`); await sleep(50);
  await p.evalJs(`document.querySelector('.qn-chip[data-qk="corpus-luteum"]').click()`); await sleep(50);
  await p.evalJs(`(() => { const i = document.querySelector('.qn-q'); i.value = '顆粒'; i.dispatchEvent(new Event('input')); })()`); await sleep(100);
  assert.ok(await p.evalJs(`!!document.querySelector('.qn-r[data-qadd="granulosa-cells"]')`), '中文搜尋得到構造');
  await p.evalJs(`document.querySelector('.qn-r[data-qadd="granulosa-cells"]').click()`); await sleep(50);
  assert.deepEqual(await p.evalJs(`[...document.querySelectorAll('.qn-chip.on')].map(b => b.dataset.qk).sort()`), ['corpus-luteum', 'granulosa-cells']);
  assert.equal(await p.evalJs(`document.querySelector('.qn-send').textContent`), '加到 2 張筆記卡');
  ok('取消預選、點選提到的構造、搜尋加入');

  // 寫字＋手寫 → 加到兩張卡
  await p.evalJs(`(() => { const t = document.querySelector('.qn-text'); t.value = 'CL 分泌 progesterone；顆粒細胞分泌 estradiol'; t.dispatchEvent(new Event('input')); })()`);
  await p.evalJs(`(() => {
    const c = document.querySelector('.qn .ink-live'), r = c.getBoundingClientRect();
    const ev = (t, x, y) => c.dispatchEvent(new PointerEvent(t, { pointerId: 1, pointerType: 'mouse', pressure: .5, clientX: r.left + x, clientY: r.top + y, bubbles: true, cancelable: true, isPrimary: true, button: 0, buttons: t === 'pointerup' ? 0 : 1 }));
    ev('pointerdown', 40, 40); for (let i = 0; i < 15; i++) ev('pointermove', 40 + i * 10, 40 + i * 3); ev('pointerup', 190, 85);
  })()`);
  await sleep(900);
  assert.equal(await p.evalJs(`HubNotes.list().length`), 0, '草稿不建卡');
  // 先在 CL 卡放一段舊內容，確認是附加不是覆蓋
  await p.evalJs(`(async () => { HubNotes.add({ mod: 'repro', key: 'corpus-luteum', en: 'Corpus Luteum', zh: '黃體' }); await HubNotes.putBody('repro~corpus-luteum', { text: '舊筆記', ink: { w: 1000, h: 700, s: [{ c: '#1d2322', z: 6, t: 'p', p: [10, 500, 50, 20, 520, 50, 30, 540, 50] }] } }); })()`); await sleep(200);
  if (SHOT) await p.captureScreenshot(path.join(SHOT, 'quiznote_desk.png'));
  await p.evalJs(`document.querySelector('.qn-send').click()`); await p.waitFor(`document.querySelectorAll('.qn-done [data-qn]').length === 2`, 8000);
  const cl = await p.evalJs(`HubNotes.getBody('repro~corpus-luteum')`), gr = await p.evalJs(`HubNotes.getBody('repro~granulosa-cells')`);
  assert.match(cl.text, /^舊筆記\n\n▸ Which ovarian part is NOT endocrine\?\nCL 分泌 progesterone/, '附加在舊內容後面，題目當標頭');
  assert.equal(cl.ink.s.length, 2, '手寫接在原本筆畫下面');
  assert.ok(cl.ink.s[1].p[1] > 540, '新筆畫往下移');
  assert.match(gr.text, /^▸ Which ovarian part/);
  assert.equal(gr.ink.s.length, 1);
  const g = await p.evalJs(`HubNotes.get('repro~granulosa-cells')`);
  assert.ok(g && g.en && g.zh === '顆粒細胞' && g.tier && g.href, '新建的構造卡有名稱、等級、捷徑');
  assert.equal(await p.evalJs(`document.querySelector('.qn-text').value`), '', '加完清空草稿');
  assert.equal(await p.evalJs(`document.querySelectorAll('.qn-done [data-qn]').length`), 2, '顯示加到哪些卡');
  ok('加到兩張構造卡（附加、帶題目、手寫接下面）');

  // 點「已加到」的卡 → 直接編那張；「回到這題」回草稿
  await p.evalJs(`document.querySelector('.qn-done [data-qn="repro~granulosa-cells"]').click()`); await sleep(600);
  assert.match(await p.evalJs(`document.querySelector('.qn-text').value`), /estradiol/);
  assert.equal(await p.evalJs(`document.querySelector('.qn-to').hidden`), true);
  await p.evalJs(`document.querySelector('.qn-follow').click()`); await sleep(600);
  assert.equal(await p.evalJs(`document.querySelector('.qn-to').hidden`), false, '回到這題的草稿');
  ok('打開加好的卡、回到這題');

  // 寫了沒加就換題 → 收進隨手記
  await p.evalJs(`(() => { const t = document.querySelector('.qn-text'); t.value = '還沒決定放哪'; t.dispatchEvent(new Event('input')); })()`); await sleep(100);
  await p.evalJs(`document.querySelector('[data-qnav="1"]').click()`);
  await p.waitFor(`HubNotes.get('c~quick-repro') && HubNotes.get('c~quick-repro').hasText`, 8000); await sleep(300);
  const sc = await p.evalJs(`HubNotes.getBody('c~quick-repro')`);
  assert.match(sc.text, /▸ Which ovarian part is NOT endocrine\?\n還沒決定放哪/, '草稿收進隨手記');
  assert.equal(await p.evalJs(`document.querySelector('.qn-text').value`), '', '新題目是新的草稿');
  assert.notEqual(await p.evalJs(`VR.quizQ().stem`), STEM);
  ok('沒加到單元的草稿換題時收進隨手記');

  // 詳解下的按鈕也能打開
  await p.evalJs(`document.querySelector('.qn-x').click()`); await sleep(300);
  for (let i = 0; i < 30 && !(await p.evalJs(`!!document.querySelector('[data-opt="0"]:not([disabled])')`)); i++) { await p.evalJs(`document.querySelector('[data-qnav="1"]').click()`); await sleep(30); } // 找一題選擇題
  await p.evalJs(`document.querySelector('[data-opt="0"]').click()`); await sleep(300);
  await p.evalJs(`document.querySelector('[data-qnote]').click()`); await sleep(600);
  assert.equal(await p.evalJs(`document.querySelector('.qn').hidden`), false, '詳解下按鈕打開筆記');
  // 離開刷題頁：回到原本的臨時筆記
  await p.evalJs(`location.hash = '#unit/ovary'`); await sleep(800);
  assert.equal(await p.evalJs(`document.querySelector('.qn-to').hidden`), true, '單元頁不顯示「加到單元」');
  assert.deepEqual(jsErrors(p), []);
  ok('詳解按鈕、離開刷題頁恢復原本行為');
  await p.close();

  // ---- 免洩題（紅隊 b4 I1）：答過並動過選取的題目，之後還沒作答又遇到，不可以先把這題的單元勾出來 ----
  const z = await br.newPage(); await z.setViewport(1366, 900);
  await z.goto(srv.baseUrl + '/repro/#quiz'); await sleep(1500);
  assert.ok(await findQ(z, STEM));
  await z.evalJs(`document.querySelector('.notes-link').click()`); await z.waitFor(`!!document.querySelector('.qn-chip')`, 8000);
  await z.evalJs(`document.querySelector('[data-opt="2"]').click()`); await sleep(400);
  await z.evalJs(`document.querySelector('.qn-chip[data-qk="corpus-luteum"]').click()`); await sleep(50);
  await z.evalJs(`document.querySelector('.qn-chip[data-qk="corpus-luteum"]').click()`); await sleep(50); // 動過選取（加了又拿掉），剩下這題的單元
  assert.deepEqual(await z.evalJs(`[...document.querySelectorAll('.qn-chip.on')].map(b => b.dataset.qk)`), ['ovary']);
  await z.evalJs(`document.querySelector('.qn-x').click()`); await sleep(300);
  await z.reload(); await sleep(1500);
  assert.ok(await findQ(z, STEM)); assert.equal(await z.evalJs(`VR.quizQ().answered`), false, '重新整理後這題還沒作答');
  await z.evalJs(`document.querySelector('.notes-link').click()`); await z.waitFor(`!!document.querySelector('.qn-chip')`, 8000);
  const again = await z.evalJs(`[...document.querySelectorAll('.qn-chip')].map(b => (b.classList.contains('on') ? '✓' : '') + b.dataset.qk)`);
  assert.ok(!again.some(k => /^✓/.test(k)) && !again.includes('ovary'), '作答前不可以露出這題的單元：' + again);
  await z.evalJs(`document.querySelector('[data-opt="2"]').click()`); await sleep(400);
  assert.deepEqual(await z.evalJs(`[...document.querySelectorAll('.qn-chip.on')].map(b => b.dataset.qk)`), ['ovary'], '作答後照常帶入');
  assert.deepEqual(jsErrors(z), []);
  ok('答過並動過選取的題目，還沒作答又遇到時不洩題');
  await z.close();

  // ---- iPad 直向與手機 ----
  for (const [w, h, name] of [[834, 1194, 'iPad 直向'], [390, 844, '手機']]) {
    const q = await br.newPage(); await q.setViewport(w, h, { mobile: true, hasTouch: true });
    await q.goto(srv.baseUrl + '/repro/#quiz'); await sleep(1500);
    assert.ok(await findQ(q, STEM));
    await q.evalJs(`document.querySelector('[data-opt="0"]').click()`); await sleep(300);
    await q.evalJs(`document.querySelector('[data-qnote]').click()`); await sleep(900);
    assert.equal(await q.evalJs(`document.querySelector('.qn').hidden`), false);
    await q.evalJs(`(() => { const i = document.querySelector('.qn-q'); i.value = 'corpus'; i.dispatchEvent(new Event('input')); })()`); await sleep(100);
    const small = await q.evalJs(`[...document.querySelectorAll('.qn-to button, .qn-to input, .qn-head button, .qn-head a, .qnote-row button')].filter(e => e.offsetParent).map(e => { const r = e.getBoundingClientRect(); return [e.className || e.tagName, Math.round(r.width), Math.round(r.height)]; }).filter(x => x[1] < 44 || x[2] < 44)`);
    assert.deepEqual(small, [], name + ' 觸控目標至少 44px');
    assert.equal(await q.evalJs(`document.documentElement.scrollWidth <= innerWidth + 1`), true, name + ' 沒有橫向捲動');
    const r = await q.evalJs(`(() => { const r = document.querySelector('.qn').getBoundingClientRect(); return [r.left >= 0, r.right <= innerWidth + 1, r.bottom <= innerHeight + 1]; })()`);
    assert.deepEqual(r, [true, true, true], name + ' 面板在畫面內');
    if (SHOT) await q.captureScreenshot(path.join(SHOT, 'quiznote_' + w + '.png'));
    assert.deepEqual(jsErrors(q), []);
    ok(name + '：版面與觸控目標');
    await q.close();
  }
  console.log(n + ' passed');
} finally {
  await br.close(); await srv.close();
}
