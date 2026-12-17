// 對照表頁（#tables）版面 E2E：表格不再是被壓扁的小捲動框，>640 跟著內容區（≥1024）或整頁（≤1023）捲、表頭黏在上緣；
// 第一欄可換行且不超過表格寬 30%、任何寬度都不橫向溢出；手機 3 欄以上改直排；點表頭遮欄（再點取消）；重畫保留捲動位置；
// 大段分頁、上一張／下一張在標題列、手機下拉可切表；觸控尺寸 ≥44px；沒有非預期的 console 錯誤。
// 用法：node tests/e2e_tables.mjs [--shots 目錄]（本機 Chrome；其他路徑用 CHROME_PATH 環境變數）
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

// 每次網址帶不同的 ?n=，只換 hash 會等不到 load
let nav = 0;
const VP = { desk: [1366, 768, false], ipadL: [1180, 820, true], ipadP: [820, 1180, true], phone: [390, 844, true] };
async function open(unit, vp) {
  const [w, h, touch] = VP[vp];
  const p = await br.newPage(); await p.setViewport(w, h, { mobile: touch && w < 1024, hasTouch: touch });
  await p.goto(srv.baseUrl + '/' + unit + '/?n=' + (++nav) + '#tables'); await sleep(700);
  await p.waitForSelector('table.tb', 5000);
  return p;
}
// 用下拉選單切表（>640 時它是隱藏的，但 change 事件照樣有效）
const pick = async (p, i) => { await ev(p, (i) => { const s = document.querySelector('.tb-pick'); s.value = String(i); s.dispatchEvent(new Event('change', { bubbles: true })); }, i); await sleep(150); };
const count = (p) => ev(p, () => window.VR_DATA.tables.length);

// 目前這張表的版面量測
const M = () => {
  const r = (e) => { const b = e.getBoundingClientRect(); return { top: b.top, bottom: b.bottom, left: b.left, right: b.right, w: b.width, h: b.height }; };
  const wb = document.querySelector('.work-body'), tw = document.querySelector('.tb-wrap'), tb = document.querySelector('table.tb'), th0 = tb.querySelector('thead th');
  const twcs = getComputedStyle(tw);
  return {
    table: r(tb), wrap: r(tw), wb: r(wb), th0: r(th0), wbCH: wb.clientHeight, wbSH: wb.scrollHeight, wbCW: wb.clientWidth, wbST: wb.scrollTop,
    twOverflowY: twcs.overflowY, twCH: tw.clientHeight, twSH: tw.scrollHeight, docSW: document.documentElement.scrollWidth, iw: innerWidth, ih: innerHeight,
    cols: tb.rows[0].cells.length, rows: tb.tBodies[0].rows.length, sel: document.querySelector('.tb-pick') && document.querySelector('.tb-pick').value,
  };
};
// 肌肉（2026-12-14 起）：#2＝淺層肌肉起止點（5 欄、最長的表）；#12＝顏面表情肌（只剩支配・作用 3 欄）
const CASES = [['muscle', 2, 'ext'], ['muscle', 12, 'face'], ['neuro', 19, 'cn']];

// 1. 桌機、iPad 橫向：表格頂端夠高、表格不自己捲、內容區可捲且夠高、表頭黏在內容區上緣
for (const vp of ['desk', 'ipadL']) {
  for (const [unit, i, nm] of CASES) {
    await check(`[${vp} ${unit} #${i}] 表格頂端 ≤320、.tb-wrap 不自己捲、.work-body 可捲且 ≥75% 視窗高、捲到中段表頭黏住`, async () => {
      const p = await open(unit, vp); await pick(p, i);
      const m = await ev(p, M);
      assert(m.table.top <= 320, '表格頂端 y=' + Math.round(m.table.top));
      assert(m.twSH <= m.twCH + 1 && !/auto|scroll/.test(m.twOverflowY), '.tb-wrap 自己會捲：' + JSON.stringify([m.twOverflowY, m.twCH, m.twSH]));
      assert(m.wbSH > m.wbCH + 50, '.work-body 不能捲：' + m.wbCH + '/' + m.wbSH);
      assert(m.wbCH >= m.ih * 0.75, '.work-body 高 ' + m.wbCH + ' < 75% 視窗 ' + m.ih);
      await shot(p, `${vp}_${unit}_${nm}`);
      const st = await ev(p, () => { const wb = document.querySelector('.work-body'), tb = document.querySelector('table.tb'); wb.scrollTop = tb.offsetTop + tb.offsetHeight / 2 - wb.clientHeight / 2; return wb.scrollTop; });
      await sleep(100);
      const m2 = await ev(p, M);
      assert(st > 100, '捲不動：' + st);
      assert(Math.abs(m2.th0.top - m2.wb.top) <= 2, '表頭沒黏住：th top ' + Math.round(m2.th0.top) + '，內容區頂 ' + Math.round(m2.wb.top));
      const hit = await ev(p, () => { const b = document.querySelector('thead .tb-th').getBoundingClientRect(); const el = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return !!(el && el.closest('.tb-th')); });
      assert(hit, '黏住的表頭被格子蓋住');
      if (i === 3) await shot(p, `${vp}_${unit}_${nm}_scrolled`);
      const e = errs(p); assert(!e.length, e.join(' | '));
      await p.close();
    });
  }
}

// 2. 1366／1180／820：全部表格逐張檢查第一欄 ≤30%、不超出容器、沒有橫向捲動
for (const vp of ['desk', 'ipadL', 'ipadP']) {
  for (const unit of ['muscle', 'neuro']) {
    await check(`[${vp} ${unit}] 每張表第一欄 ≤ 表格寬 30%、表格不超出容器、頁面不橫捲`, async () => {
      const p = await open(unit, vp), n = await count(p), bad = [];
      for (let i = 0; i < n; i++) {
        await pick(p, i);
        const m = await ev(p, M);
        if (m.th0.w > m.table.w * 0.3 + 1) bad.push(`#${i} 第一欄 ${Math.round(m.th0.w)}/${Math.round(m.table.w)}`);
        if (m.table.right > m.wrap.right + 1 || m.table.w > m.wbCW + 1) bad.push(`#${i} 表格 ${Math.round(m.table.w)} 超出容器 ${m.wbCW}`);
        if (m.docSW > m.iw) bad.push(`#${i} 頁面橫捲 ${m.docSW}>${m.iw}`);
      }
      assert(n >= 17, '表格數 ' + n);
      assert(!bad.length, bad.join('；'));
      const e = errs(p); assert(!e.length, e.join(' | '));
      await p.close();
    });
  }
}

// 3. iPad 直向：整頁捲，表頭黏在視窗頂端
// 神經的表在 820×1180 幾乎一屏放得下（最長的第 19 張〔十二對腦神經；2026-12-14 前面加了 5 張老師重點名詞〕整頁只能捲 ~280px，表格頂端到不了視窗頂），神經改用 820×700 驗同一套 sticky
// 肌肉 #12 顏面表情肌（2026-12-14 起只留支配・作用 3 欄）同理：表變短，820×1180 一屏幾乎放得下、表格頂端捲不到視窗頂，也改用 820×700
VP.ipadPshort = [820, 700, true];
for (const [unit, i, nm, vp] of [['muscle', 2, 'ext', 'ipadP'], ['muscle', 12, 'face', 'ipadPshort'], ['neuro', 19, 'cn', 'ipadPshort']]) {
  await check(`[${vp} ${unit} #${i}] 整頁捲到表格中段時表頭黏在視窗頂端`, async () => {
    const p = await open(unit, vp); await pick(p, i);
    if (vp === 'ipadP') await shot(p, `ipadP_${unit}_${nm}`);
    await ev(p, () => { const tb = document.querySelector('table.tb').getBoundingClientRect(); scrollTo(0, scrollY + tb.top + tb.height / 2 - innerHeight / 2); });
    await sleep(150);
    const m = await ev(p, () => ({ y: scrollY, th: document.querySelector('thead th').getBoundingClientRect().top, wbOv: getComputedStyle(document.querySelector('.work-body')).overflowY }));
    assert(m.y > 100, '頁面沒捲：' + m.y);
    assert(m.th >= -1 && m.th <= 2, '表頭沒黏在視窗頂端：' + JSON.stringify(m));
    const e = errs(p); assert(!e.length, e.join(' | '));
    await p.close();
  });
}

// 4. 手機：全部表格不橫向溢出；3 欄以上直排、2 欄仍是表格
for (const unit of ['muscle', 'neuro']) {
  await check(`[phone ${unit}] 全部表格不橫向溢出、≥3 欄直排（表頭隱藏、格子左邊欄名）、2 欄仍是表格`, async () => {
    const p = await open(unit, 'phone'), n = await count(p), bad = [];
    let two = 0, stk = 0;
    for (let i = 0; i < n; i++) {
      await pick(p, i);
      const m = await ev(p, () => {
        const tb = document.querySelector('table.tb'), tw = document.querySelector('.tb-wrap'), td = tb.tBodies[0].rows[0].cells[1];
        return {
          cols: tb.rows[0].cells.length, docSW: document.documentElement.scrollWidth, iw: innerWidth, tw: tb.getBoundingClientRect().width, ww: tw.getBoundingClientRect().width,
          tbDisp: getComputedStyle(tb).display, theadDisp: getComputedStyle(tb.tHead).display, stackCls: tb.classList.contains('tb-stack'), dataTh: td.dataset.th, before: getComputedStyle(td, '::before').content,
        };
      });
      if (m.docSW > m.iw) bad.push(`#${i} 頁面橫捲 ${m.docSW}>${m.iw}`);
      if (m.tw > m.ww + 1) bad.push(`#${i} 表格 ${Math.round(m.tw)} > 容器 ${Math.round(m.ww)}`);
      if (m.cols >= 3) {
        stk++;
        if (!m.stackCls || m.theadDisp !== 'none' || !m.dataTh || !m.before || m.before === 'none' || m.before === 'normal' || m.before === '""') bad.push(`#${i} 沒有直排 ${JSON.stringify(m)}`);
      } else {
        two++;
        if (m.stackCls || m.tbDisp !== 'table' || m.theadDisp === 'none') bad.push(`#${i} 2 欄表不是表格 ${JSON.stringify(m)}`);
      }
    }
    assert(stk > 0, '沒有 3 欄以上的表');
    if (unit === 'muscle') assert(two > 0, '肌肉應該有 2 欄的表');
    assert(!bad.length, bad.join('；'));
    const e = errs(p); assert(!e.length, e.join(' | '));
    await p.close();
  });
}

// 5. 遮欄：點第 2 欄表頭遮住、再點取消；chip 也是再點一次取消；手機直排的「？」格可點開
for (const vp of ['desk', 'ipadL']) {
  await check(`[${vp}] 點第 2 欄表頭遮欄（格子數＝列數、aria-pressed），再點一次取消；chip 再點也取消；第 1 欄表頭不可點`, async () => {
    const p = await open('muscle', vp), touch = VP[vp][2]; await pick(p, 2);
    const n0 = await ev(p, () => document.querySelectorAll('.tb tbody tr').length);
    assert(await ev(p, () => !document.querySelector('thead th:first-child button,thead th:first-child [data-tbhide]')), '第 1 欄表頭不該可點');
    await p.clickSelector('thead [data-tbhide="1"]', { useTouch: touch }); await sleep(200);
    let s = await ev(p, () => ({ cells: document.querySelectorAll('.tb-cell').length, pressed: document.querySelector('thead [data-tbhide="1"]').getAttribute('aria-pressed'), chip: document.querySelector('.tb-hides [data-tbhide="1"]').getAttribute('aria-pressed') }));
    assert(s.cells === n0 && s.pressed === 'true' && s.chip === 'true', '遮欄後 ' + JSON.stringify(s) + ' 列數 ' + n0);
    await p.clickSelector('thead [data-tbhide="1"]', { useTouch: touch }); await sleep(200);
    s = await ev(p, () => ({ cells: document.querySelectorAll('.tb-cell').length, pressed: document.querySelector('thead [data-tbhide="1"]').getAttribute('aria-pressed'), none: document.querySelector('.tb-hides [data-tbhide=""]').getAttribute('aria-pressed') }));
    assert(s.cells === 0 && s.pressed === 'false' && s.none === 'true', '再點一次沒取消：' + JSON.stringify(s));
    // e2e_hub 的寫法：第一個 [data-tbhide="1"]（chip）遮欄、點一格少一格
    await ev(p, () => document.querySelector('[data-tbhide="1"]').click()); await sleep(150);
    assert(await ev(p, () => document.querySelectorAll('.tb-cell').length) === n0, 'chip 遮欄格子數不對');
    await ev(p, () => document.querySelector('.tb-cell').click()); await sleep(150);
    assert(await ev(p, () => document.querySelectorAll('.tb-cell').length) === n0 - 1, '點開後沒有顯示原文');
    await ev(p, () => document.querySelector('.tb-hides [data-tbhide="1"]').click()); await sleep(150);
    assert(await ev(p, () => document.querySelectorAll('.tb-cell').length) === 0, 'chip 再點一次沒取消');
    const e = errs(p); assert(!e.length, e.join(' | '));
    await p.close();
  });
}
await check('[phone] chip 遮住 Origin 後直排格子出現「？」且可點開', async () => {
  const p = await open('muscle', 'phone'); await pick(p, 2);
  const n0 = await ev(p, () => document.querySelectorAll('.tb tbody tr').length);
  await p.clickSelector('.tb-hides [data-tbhide="1"]', { useTouch: true }); await sleep(200);
  const s = await ev(p, () => { const b = document.querySelector('.tb-cell'), r = b.getBoundingClientRect(); return { n: document.querySelectorAll('.tb-cell').length, txt: b.textContent, w: r.width, h: r.height, th: b.closest('td').dataset.th }; });
  assert(s.n === n0 && s.txt === '？' && s.w > 100 && s.h >= 44 && /Origin/.test(s.th), '直排的「？」格不對：' + JSON.stringify(s));
  await ev(p, () => scrollTo(0, 0)); await sleep(100);
  await shot(p, 'phone_muscle_ext_hidden');
  await p.clickSelector('.tb-cell', { useTouch: true }); await sleep(200);
  assert(await ev(p, () => document.querySelectorAll('.tb-cell').length) === n0 - 1, '點開「？」沒顯示原文');
  const e = errs(p); assert(!e.length, e.join(' | '));
  await p.close();
});

// 6. 重畫保留捲動位置；換表回到頂端
// 捲動位置用 200：淺層肌肉表只有 9 列，遮住一欄後內容變矮、.work-body 最大可捲距離不到 400（瀏覽器會把 scrollTop 夾到上限，不是重畫跳動）；200 在遮欄前後都捲得到
await check('[desk] .work-body 捲到 200 後遮欄、點開一格都不跳；按下一張回到頂端', async () => {
  const p = await open('muscle', 'desk'); await pick(p, 2);
  await ev(p, () => { document.querySelector('.work-body').scrollTop = 200; }); await sleep(100);
  const st = () => ev(p, () => document.querySelector('.work-body').scrollTop);
  assert(Math.abs(await st() - 200) <= 1, '捲不到 200');
  // 用黏住的表頭按鈕遮欄（真的滑鼠點，不先捲到元素）
  const pt = await ev(p, () => { const b = document.querySelector('thead [data-tbhide="2"]').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; });
  await p.clickPoint(pt[0], pt[1]); await sleep(200);
  const a = await st(); assert(await ev(p, () => document.querySelectorAll('.tb-cell').length) > 0, '沒遮住');
  assert(Math.abs(a - 200) <= 2, '遮欄後 scrollTop ' + a);
  const cp = await ev(p, () => { const wb = document.querySelector('.work-body').getBoundingClientRect(); for (const b of document.querySelectorAll('.tb-cell')) { const r = b.getBoundingClientRect(); if (r.top > wb.top + 60 && r.bottom < wb.bottom - 10) return [r.left + r.width / 2, r.top + r.height / 2]; } return null; });
  assert(cp, '畫面內沒有「？」格');
  await p.clickPoint(cp[0], cp[1]); await sleep(200);
  const b = await st(); assert(Math.abs(b - 200) <= 2, '點開一格後 scrollTop ' + b);
  await ev(p, () => document.querySelector('.work-head .tb-step[aria-label="下一張"]').click()); await sleep(200);
  assert(await st() === 0, '換表後沒有回到頂端：' + await st());
  const e = errs(p); assert(!e.length, e.join(' | '));
  await p.close();
});
await check('[desk] 從別頁進來不沿用別頁的捲動位置', async () => {
  const p = await open('muscle', 'desk');
  await ev(p, () => { location.hash = '#mistakes'; }); await sleep(500);
  await ev(p, () => { const wb = document.querySelector('.work-body'); if (wb) wb.scrollTop = 300; });
  await ev(p, () => { location.hash = '#tables'; }); await sleep(500);
  assert(await ev(p, () => document.querySelector('.work-body.tb-body').scrollTop) === 0, '沿用了別頁的捲動值');
  await p.close();
});
await check('[phone] 捲到中段點開一格後 window.scrollY 不跳', async () => {
  const p = await open('muscle', 'phone'); await pick(p, 2);
  await ev(p, () => document.querySelector('.tb-hides [data-tbhide="3"]').click()); await sleep(200);
  await ev(p, () => scrollTo(0, 1200)); await sleep(150);
  const y0 = await ev(p, () => scrollY);
  const cp = await ev(p, () => { for (const b of document.querySelectorAll('.tb-cell')) { const r = b.getBoundingClientRect(); if (r.top > 80 && r.bottom < innerHeight - 100) return [r.left + r.width / 2, r.top + r.height / 2]; } return null; });
  assert(y0 > 1000 && cp, '準備失敗 ' + y0);
  const n = await ev(p, () => document.querySelectorAll('.tb-cell').length);
  await p.clickPoint(cp[0], cp[1], { useTouch: true }); await sleep(250);
  const s = await ev(p, () => ({ y: scrollY, n: document.querySelectorAll('.tb-cell').length }));
  assert(s.n === n - 1, '沒點開：' + JSON.stringify(s));
  assert(Math.abs(s.y - y0) <= 2, 'scrollY ' + y0 + ' → ' + s.y);
  const e = errs(p); assert(!e.length, e.join(' | '));
  await p.close();
});

// 7. 大段分頁、上一張／下一張在標題列且可用；手機下拉可切表
for (const vp of ['desk', 'ipadL']) {
  await check(`[${vp}] 大段分頁與上一張／下一張在 .work-head 裡，按下一張 +1、按大段跳到該段第一張`, async () => {
    const p = await open('neuro', vp), touch = VP[vp][2];
    const inHead = await ev(p, () => !!document.querySelector('.work-head .tb-groups') && !!document.querySelector('.work-head .tb-pager') && !document.querySelector('.work-body .tb-groups,.work-body .tb-pager'));
    assert(inHead, '分頁或 pager 不在 .work-head');
    assert(await ev(p, () => !/選一欄遮起來/.test(document.querySelector('.work-head').textContent)), '舊提示字沒拿掉');
    await pick(p, 5);
    await p.clickSelector('.work-head .tb-step[aria-label="下一張"]', { useTouch: touch }); await sleep(200);
    let s = await ev(p, () => ({ sel: document.querySelector('.tb-pick').value, pg: document.querySelector('.tb-pager .mono').textContent }));
    assert(s.sel === '6' && /^7 \//.test(s.pg), '下一張：' + JSON.stringify(s));
    await p.clickSelector('.work-head .tb-step[aria-label="上一張"]', { useTouch: touch }); await sleep(200);
    assert(await ev(p, () => document.querySelector('.tb-pick').value) === '5', '上一張');
    const segs = await ev(p, () => [...document.querySelectorAll('.work-head .tb-groups button')].map((b) => b.textContent));
    assert(segs.length >= 2, '大段分頁 ' + segs);
    await p.clickSelector('.work-head .tb-groups button:last-child', { useTouch: touch }); await sleep(200);
    s = await ev(p, () => { const T = window.VR_DATA.tables, b = document.querySelector('.work-head .tb-groups button:last-child'), g = T[T.length - 1].group; return { sel: +document.querySelector('.tb-pick').value, first: T.findIndex((t) => t.group === g), pressed: b.getAttribute('aria-pressed') }; });
    assert(s.sel === s.first && s.pressed === 'true', '大段：' + JSON.stringify(s));
    const sub = await ev(p, () => ({ sg: document.querySelectorAll('.tb-subs .tb-sg').length, box: getComputedStyle(document.querySelector('.tb-subs')).borderTopWidth }));
    assert(sub.sg >= 1 && sub.box === '0px', '小分組：' + JSON.stringify(sub));
    const e = errs(p); assert(!e.length, e.join(' | '));
    await p.close();
  });
}
await check('[phone] 標題列一列放下 h1＋下拉＋上一張／下一張，下拉可切表', async () => {
  const p = await open('neuro', 'phone');
  const lay = await ev(p, () => {
    const h = document.querySelector('.work-head'), r = (s) => h.querySelector(s).getBoundingClientRect(), sel = r('.tb-pick'), h1 = r('h1'), nx = r('.tb-step[aria-label="下一張"]');
    return { one: Math.abs(sel.top + sel.height / 2 - (h1.top + h1.height / 2)) < 4 && Math.abs(nx.top + nx.height / 2 - (h1.top + h1.height / 2)) < 4, selH: sel.height, fs: getComputedStyle(h.querySelector('.tb-pick')).fontSize, segs: getComputedStyle(h.querySelector('.tb-groups')).display, subs: getComputedStyle(document.querySelector('.tb-subs')).display, right: nx.right, iw: innerWidth };
  });
  assert(lay.one && lay.selH >= 44 && lay.fs === '16px' && lay.segs === 'none' && lay.subs === 'none' && lay.right <= lay.iw, '手機標題列：' + JSON.stringify(lay));
  const t0 = await ev(p, () => document.querySelector('thead th').textContent);
  await pick(p, 14);
  const s = await ev(p, () => ({ sel: document.querySelector('.tb-pick').value, th: document.querySelector('thead th').textContent }));
  assert(s.sel === '14' && s.th !== t0, '下拉切表：' + JSON.stringify(s));
  await p.clickSelector('.tb-step[aria-label="下一張"]', { useTouch: true }); await sleep(200);
  assert(await ev(p, () => document.querySelector('.tb-pick').value) === '15', '手機下一張');
  const e = errs(p); assert(!e.length, e.join(' | '));
  await p.close();
});

// 8. 觸控尺寸 ≥44px
for (const vp of ['ipadL', 'ipadP', 'phone']) {
  await check(`[${vp}] 觸控：表頭按鈕、chip、pager、大段分頁、「？」格高度 ≥44px`, async () => {
    const p = await open('muscle', vp); await pick(p, 2);
    await ev(p, () => document.querySelector('.tb-hides [data-tbhide="1"]').click()); await sleep(150);
    const small = await ev(p, () => [...document.querySelectorAll('thead .tb-th,.tb-hides .chip,.tb-subs .chip,.tb-step,.work-head .tb-groups button,.tb-cell,.tb-pick')].filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.height < 44; }).map((el) => el.className + ' ' + el.textContent.slice(0, 20) + ' ' + el.getBoundingClientRect().height));
    const n = await ev(p, () => document.querySelectorAll('.tb-cell').length);
    assert(n > 0, '沒有「？」格');
    assert(!small.length, '小於 44px：' + small.join('；'));
    await p.close();
  });
}
await check('[desk] 滑鼠：標題列收矮（按鈕 36px）', async () => {
  const p = await open('muscle', 'desk');
  const s = await ev(p, () => ({ head: document.querySelector('.work-head').getBoundingClientRect().height, seg: document.querySelector('.work-head .tb-groups button').getBoundingClientRect().height, step: document.querySelector('.tb-step').getBoundingClientRect().height }));
  assert(s.head <= 60 && s.seg <= 40 && s.step <= 40, JSON.stringify(s));
  await p.close();
});

// 截圖：手機三張、iPad 直向的神經第 19 張（十二對腦神經）
if (SHOTS) {
  for (const [unit, i, nm] of CASES) { const p = await open(unit, 'phone'); await pick(p, i); await shot(p, `phone_${unit}_${nm}`); await p.close(); }
  const p = await open('neuro', 'ipadP'); await pick(p, 19); await shot(p, 'ipadP_neuro_cn'); await p.close();
}

await br.close(); srv.close();
for (const r of results) console.log(r.join('  '));
console.log(`\n${results.length - failures}/${results.length} passed`);
process.exit(failures ? 1 : 0);
