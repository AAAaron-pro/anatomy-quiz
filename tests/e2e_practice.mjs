// 「路徑・支配」練習頁（#path，data.js 的 practice）E2E：桌機、iPad 直向、手機。題目從 data.js 讀，不寫死內容。
// 排序（上下鈕排成正解、打散後檢查有錯、真的用 Pointer 事件拖曳）、填空（全對滿分、錯一格標正解、交叉題對錯、未填完提醒、寫到一半換分頁先問）、
// 配對（連線數、改接、全對與有錯、視窗改變後線重畫）、十二對腦神經（全對與有錯）、可點元素 ≥44px、沒有 practice 的單元沒有入口。
// 用法：node tests/e2e_practice.mjs [--shots]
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
const load = (id) => { const w = {}; new Function('window', fs.readFileSync(path.join(ROOT, id, 'data.js'), 'utf8'))(w); return w.VR_DATA; };
const UNITS = ['bone', 'repro', 'avian', 'neuro', 'muscle'].filter((u) => fs.existsSync(path.join(ROOT, u, 'data.js')));
const WITH = UNITS.filter((u) => load(u).practice), WITHOUT = UNITS.filter((u) => !load(u).practice);
assert(WITH.length, '沒有任何單元有 practice');

const srv = await startStaticServer(ROOT);
const br = await launchChrome();
const ev = (p, fn, ...a) => p.evalFn(fn, ...a);
const click = (p, sel) => ev(p, (s) => { const el = document.querySelector(s); if (!el) throw new Error('找不到 ' + s); el.click(); }, sel);
const errs = (p) => { const t = p.getTelemetry(); return [...t.consoleErrors.map((e) => e.text), ...t.exceptions.map((e) => e.text || JSON.stringify(e)), ...t.localHttpErrors.map((e) => e.status + ' ' + e.url)].filter((x) => !/\/images\/.*\.webp|Failed to load resource|firebase|gstatic|googleapis|fonts/i.test(x)); };
const shot = async (p, name) => { if (SHOTS) await p.captureScreenshot(path.join(shotDir, name + '.png')); };
// 可點元素都要 ≥44px（看得到的才量）
const small = (p) => ev(p, () => [...document.querySelectorAll('#work button, #work a, #work input, #work select, #work [data-grip]')].filter((el) => el.offsetParent).map((el) => { const r = el.getBoundingClientRect(); return [el, r]; }).filter(([, r]) => r.width < 43.5 || r.height < 43.5).map(([el, r]) => (el.dataset ? Object.keys(el.dataset).join(',') : '') + ' ' + el.textContent.trim().slice(0, 14) + ` ${r.width.toFixed(0)}x${r.height.toFixed(0)}`));
const overflow = (p) => ev(p, () => document.documentElement.scrollWidth > innerWidth + 1);
const order = (p) => ev(p, () => [...document.querySelectorAll('#prOrd .pr-t > span[lang="en"]')].map((s) => s.textContent));
const tab = async (p, t) => { await click(p, `[data-prtab="${t}"]`); await sleep(150); };
// 題組 ≤6 個是按鈕、>6 個是選單（#prGsel）：兩種都照使用者操作切換
const group = async (p, id) => { await ev(p, (g) => { const s = document.querySelector('#prGsel'); if (s) { s.value = g; s.dispatchEvent(new Event('change', { bubbles: true })); } else document.querySelector(`[data-prg="${g}"]`).click(); }, id); await sleep(150); };
const curGroup = (p) => ev(p, () => { const s = document.querySelector('#prGsel'); return s ? s.value : (document.querySelector('[data-prg][aria-pressed="true"]') || {}).dataset?.prg; });
const groupList = (p) => ev(p, () => { const s = document.querySelector('#prGsel'); return s ? [...s.options].map((o) => o.value + ':' + o.textContent.startsWith('考古・')) : [...document.querySelectorAll('[data-prg]')].map((b) => b.dataset.prg + ':' + !!b.querySelector('.tag.past')); });

async function drag(p, touch, fromRow, toRow) { // 真的送滑鼠／觸控事件：瀏覽器自己轉成 Pointer Events
  const pt = await ev(p, (a, b) => { const g = document.querySelectorAll('#prOrd [data-grip]')[a]; g.scrollIntoView({ block: 'center' }); const r = g.getBoundingClientRect(), t = document.querySelectorAll('#prOrd > li')[b].getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, t.top + t.height * 0.8]; }, fromRow, toRow);
  const [x, y0, y1] = pt, steps = 8;
  if (touch) {
    await p.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: y0, id: 1 }] });
    for (let i = 1; i <= steps; i++) { await p.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y0 + (y1 - y0) * i / steps, id: 1 }] }); await sleep(16); }
    await p.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y: y0 });
    await p.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y: y0, button: 'left', buttons: 1, clickCount: 1 });
    for (let i = 1; i <= steps; i++) { await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y: y0 + (y1 - y0) * i / steps, button: 'left', buttons: 1 }); await sleep(16); }
    await p.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y: y1, button: 'left', buttons: 0, clickCount: 1 });
  }
  await sleep(250);
}

for (const id of WITH) {
  const P = load(id).practice;
  const paths = P.paths || [], matches = P.matches || [];
  const fillG = paths.find((g) => g.stations.some((s) => s.cross)) || paths[0];
  for (const [label, w, h, touch] of [['desktop', 1440, 900, false], ['ipad', 820, 1180, true], ['phone', 390, 844, true]]) {
    const p = await br.newPage(); await p.setViewport(w, h, { mobile: touch && w < 1024, hasTouch: touch });
    const tag = `[${id} ${label}]`;
    await p.goto(srv.baseUrl + '/' + id + '/#home', { timeoutMs: 60000 }); await sleep(1200);
    await ev(p, () => { window.confirm = () => true; });

    await check(`${tag} 入口：${w > 640 ? '頂列「路徑・支配」' : '刷題分頁的切換列'}，進得去、三個分頁`, async () => {
      if (w > 640) {
        const nav = await ev(p, () => [...document.querySelectorAll('nav.pages a')].map((a) => a.getAttribute('href') + ':' + a.textContent.trim()));
        assert(nav.includes('#path:路徑・支配'), '頂列沒有路徑・支配：' + nav);
        assert(!(await ev(p, () => { const n = document.querySelector('nav.pages').getBoundingClientRect(); return n.right > innerWidth + 1; })), '頂列撐破畫面');
      } else {
        await ev(p, () => { location.hash = 'quiz'; }); await sleep(500);
        const seg = await ev(p, () => [...document.querySelectorAll('#work .dseg a')].map((a) => a.getAttribute('href')));
        assert(seg.includes('#path'), '刷題切換列沒有路徑・支配：' + seg);
        assert(await ev(p, () => document.querySelectorAll('.mtabs a').length) === 5, '底部分頁不是 5 格');
      }
      await ev(p, () => { location.hash = 'path'; }); await sleep(500);
      const s = await ev(p, () => ({ tabs: [...document.querySelectorAll('[data-prtab]')].map((b) => b.textContent), text: document.querySelector('#work').innerText, drill: (document.querySelector('.mtabs a[data-m="drill"]') || {}).getAttribute?.('aria-current') }));
      assert(s.tabs.join() === '路徑排序,路徑填空,配對', '分頁：' + s.tabs);
      assert(!/undefined|\[object/.test(s.text), '出現 undefined');
      if (w <= 640) assert(s.drill === 'page', '手機底部「刷題」沒有標成目前頁');
      assert(!(await overflow(p)), '橫向溢出');
    });

    await check(`${tag} 題組：考古排前面並標「考古」`, async () => {
      const ids = await groupList(p);
      const want = paths.filter((g) => g.past.length).concat(paths.filter((g) => !g.past.length)).map((g) => g.id + ':' + !!g.past.length);
      assert(ids.join() === want.join(), '題組順序或考古標記不對：' + ids + ' ≠ ' + want);
    });

    if (paths.length) await check(`${tag} 路徑排序：一開始不是正解、拖曳會換位置、上下鈕排成正解全對、打散後有錯`, async () => {
      await tab(p, 'order'); await group(p, paths[0].id);
      const g = paths[0], want = g.stations.map((s) => s.en);
      let cur = await order(p);
      assert(cur.length === want.length && cur.join('|') !== want.join('|'), '一開始就是正解或站數不對');
      const first = cur[0];
      await drag(p, touch, 0, 2);
      cur = await order(p);
      assert(cur.indexOf(first) >= 1 && cur.length === want.length, '拖曳沒有改變順序：' + cur);
      for (let i = 0; i < want.length; i++) {
        let j = (await order(p)).indexOf(want[i]);
        while (j > i) { await click(p, `[data-prmv="${j}:-1"]`); await sleep(30); j--; }
      }
      assert((await order(p)).join('|') === want.join('|'), '上下鈕沒排成正解');
      assert(!(await ev(p, () => document.querySelector('#work').innerText.includes('crosses to the opposite side'))), '檢查前就出現交叉提示');
      if (!touch) { const sm = await small(p); assert(!sm.length, '太小：' + sm.slice(0, 4)); }
      await click(p, '[data-prcheck]'); await sleep(200);
      const r = await ev(p, () => ({ ok: document.querySelectorAll('.pr-row.ok').length, no: document.querySelectorAll('.pr-row.no').length, key: document.querySelectorAll('.pr-key li').length, ex: !!document.querySelector('.explain'), cite: (document.querySelector('.pr-cite') || {}).textContent || '', text: document.querySelector('#work').innerText }));
      assert(r.ok === want.length && !r.no, `全對應該 ${want.length} 列 ✓：${r.ok}/${r.no}`);
      assert(r.key === want.length && r.ex, '沒有正確順序或詳解');
      if (g.cite.length) assert(/講義/.test(r.cite), '沒有講義頁');
      if (g.stations.some((s) => s.cross)) assert(r.text.includes('crosses to the opposite side'), '正確順序沒標交叉站');
      if (g.stations[0].zh) assert(r.text.includes(g.stations[0].zh), '檢查後沒顯示中文名');
      await shot(p, `${id}_${label}_path_order`);
      await click(p, '[data-pragain]'); await sleep(150);
      assert((await order(p)).join('|') !== want.join('|'), '再排一次沒有打散');
      await click(p, '[data-prcheck]'); await sleep(150);
      assert(await ev(p, () => document.querySelectorAll('.pr-row.no').length) >= 2, '排錯沒有標錯');
    });

    if (fillG) await check(`${tag} 路徑填空：未填完提醒、全填正解滿分、錯一格標正解、交叉題對錯`, async () => {
      await tab(p, 'fill'); await group(p, fillG.id);
      const n = fillG.stations.length, xi = fillG.stations.findIndex((s) => s.cross);
      const s0 = await ev(p, () => ({ inputs: document.querySelectorAll('[data-pf]').length, arrows: document.querySelectorAll('.pr-flow .pr-arrow').length, sel: !!document.querySelector('#prCross'), flow: document.querySelector('.pr-flow').innerText }));
      assert(s0.inputs === n && s0.arrows === n - 1, `格數或箭頭不對：${s0.inputs}/${s0.arrows}`);
      assert(s0.sel === xi >= 0, '交叉題有無不對');
      assert(!fillG.stations.some((s) => s.zh && s0.flow.includes(s.zh)), '交卷前就顯示中文名');
      const fill = (vals) => ev(p, (v) => v.forEach((x, i) => { const el = document.querySelector(`[data-pf="${i}"]`); el.value = x; el.dispatchEvent(new Event('input', { bubbles: true })); }), vals);
      // 寫一格就換分頁：先問，取消就留下
      await fill(['x']);
      await ev(p, () => { window.confirm = () => false; });
      await click(p, '[data-prtab="order"]'); await sleep(150);
      assert(await ev(p, () => !!document.querySelector('[data-pf="0"]') && document.querySelector('[data-pf="0"]').value === 'x'), '寫到一半換分頁沒有先問或答案不見了');
      await click(p, '[data-prsubmit]'); await sleep(200);
      assert(await ev(p, () => !document.querySelector('.pr-box.ok,.pr-box.no')), '未填完、取消提醒卻交卷了');
      await ev(p, () => { window.confirm = () => true; });
      await fill(fillG.stations.map((s) => s.en.toUpperCase() + '  '));
      if (xi >= 0) await ev(p, (v) => { const s = document.querySelector('#prCross'); s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); }, String(xi + 1));
      await click(p, '[data-prsubmit]'); await sleep(900);
      const tot = n + (xi >= 0 ? 1 : 0);
      let r = await ev(p, () => ({ ok: document.querySelectorAll('.pr-box.ok').length, score: (document.querySelector('.pp-score b') || {}).textContent, xq: (document.querySelector('.pr-xq') || {}).className || '', ex: !!document.querySelector('.explain'), t: (document.querySelector('.pp-score .muted') || {}).textContent || '' }));
      assert(r.ok === n && r.score === `${tot} / ${tot}`, `全對沒有滿分：${r.ok} ${r.score}`);
      if (xi >= 0) assert(/ok/.test(r.xq), '交叉題選對沒算對');
      assert(r.ex && /用時/.test(r.t), '沒有詳解或用時');
      await shot(p, `${id}_${label}_path_fill`);
      await click(p, '[data-pragain]'); await sleep(150);
      await fill(fillG.stations.map((s, i) => i === 0 ? 'zzzz' : s.en));
      if (xi >= 0) await ev(p, (v) => { const s = document.querySelector('#prCross'); s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); }, String(xi === 0 ? 2 : 1));
      await click(p, '[data-prsubmit]'); await sleep(900);
      r = await ev(p, () => ({ no: document.querySelectorAll('.pr-box.no').length, key: (document.querySelector('.pr-box.no .pp-key') || {}).textContent, xq: (document.querySelector('.pr-xq') || {}).className || '', text: document.querySelector('#work').innerText }));
      assert(r.no === 1 && r.key === fillG.stations[0].en, '錯一格沒標出正解：' + r.no + ' ' + r.key);
      if (xi >= 0) assert(/no/.test(r.xq) && r.text.includes('正解：第 ' + (xi + 1) + ' 站'), '交叉題選錯沒標錯或沒寫正解');
      if (fillG.stations[0].zh) assert(r.text.includes(fillG.stations[0].zh), '交卷後沒顯示中文名');
      if (fillG.stations[0].u) { // 答錯照填圖卷寫進構造紀錄（弱點＋錯題來源），存進本機
        const m = await ev(p, (u) => { const s = VR.Store.mem.units[u] || {}; return { weak: s.weak, src: s.src, ls: Object.keys(localStorage).some((k) => (localStorage.getItem(k) || '').includes('路徑練習：')) }; }, fillG.stations[0].u);
        assert(m.weak && /^路徑練習：/.test(m.src || '') && m.ls, '答錯沒有寫進構造紀錄：' + JSON.stringify(m));
      }
    });

    if (matches.length) await check(`${tag} 配對：連線數等於左項數、改接、全對與有錯、視窗改變後線重畫`, async () => {
      await tab(p, 'match'); const g = matches[0]; await group(p, g.id);
      const link = async (ai, b) => { await click(p, `[data-ml="${ai}"]`); await sleep(40); const j = await ev(p, (t) => [...document.querySelectorAll('[data-mr]')].find((x) => x.textContent === t).dataset.mr, b); await click(p, `[data-mr="${j}"]`); await sleep(40); };
      const other = (b) => g.options.find((o) => o !== b);
      assert(await ev(p, () => document.querySelector('[data-prcheck]').disabled), '還沒連完就能檢查');
      assert(!(await ev(p, () => document.querySelector('#prMatch').innerText.includes('正解'))), '檢查前就有正解');
      await link(0, other(g.pairs[0].b)); await link(0, g.pairs[0].b);
      let s = await ev(p, () => ({ lines: document.querySelectorAll('#prLines line').length, to: document.querySelector('[data-ml="0"] .pr-to').textContent }));
      assert(s.lines === 1 && s.to.includes(g.pairs[0].b), '改接後線數或文字不對：' + JSON.stringify(s));
      for (let i = 1; i < g.pairs.length; i++) await link(i, g.pairs[i].b);
      s = await ev(p, () => ({ lines: document.querySelectorAll('#prLines line').length, dis: document.querySelector('[data-prcheck]').disabled, side: document.querySelectorAll('#prMatch .pr-col').length, x: [...document.querySelectorAll('#prMatch .pr-col')].map((c) => c.getBoundingClientRect().left) }));
      assert(s.lines === g.pairs.length && !s.dis, `連線數 ${s.lines} ≠ ${g.pairs.length}`);
      assert(s.x[1] > s.x[0] + 20, '兩欄沒有並排');
      if (!touch) { const sm = await small(p); assert(!sm.length, '太小：' + sm.slice(0, 4)); }
      if (label === 'desktop') { // 視窗變窄：線的端點要跟著左項的右緣
        await p.setViewport(1000, 900); await sleep(400);
        const d = await ev(p, () => { const l = document.querySelector('#prLines line'), box = document.querySelector('#prMatch').getBoundingClientRect(), a = document.querySelector('[data-ml="0"]').getBoundingClientRect(); return Math.abs(+l.getAttribute('x1') - (a.right - box.left)) + Math.abs(+l.getAttribute('y1') - (a.top + a.height / 2 - box.top)); });
        assert(d < 2, '視窗改變後線沒有重畫：差 ' + d);
        await p.setViewport(w, h); await sleep(300);
      }
      await click(p, '[data-prcheck]'); await sleep(200);
      s = await ev(p, () => ({ ok: document.querySelectorAll('.pr-item.ok').length, lok: document.querySelectorAll('#prLines line.ok').length, ex: !!document.querySelector('.explain') }));
      assert(s.ok === g.pairs.length && s.lok === g.pairs.length && s.ex, '全對沒有全標 ✓：' + JSON.stringify(s));
      await shot(p, `${id}_${label}_path_match`);
      await click(p, '[data-pragain]'); await sleep(150);
      for (let i = 0; i < g.pairs.length; i++) await link(i, i === 0 ? other(g.pairs[0].b) : g.pairs[i].b);
      await click(p, '[data-prcheck]'); await sleep(200);
      s = await ev(p, () => ({ no: document.querySelectorAll('.pr-item.no').length, lno: document.querySelectorAll('#prLines line.no').length, txt: (document.querySelector('.pr-item.no') || {}).textContent || '' }));
      assert(s.no === 1 && s.lno === 1 && s.txt.includes('正解') && s.txt.includes(g.pairs[0].b), '有錯沒標出來：' + JSON.stringify(s));
    });

    const longG = matches.find((g) => g.pairs.length >= 6);
    if (!longG) console.log(`${tag} 略過「右欄固定」：沒有左項 ≥6 的配對題`);
    else await check(`${tag} 配對：左欄捲到底，右欄第一個選項仍看得到、點得到，線的右端點在選項框上（捲動後重畫）`, async () => {
      await p.setViewport(w, Math.min(h, 600), { mobile: touch && w < 1024, hasTouch: touch }); await sleep(300);
      await tab(p, 'order'); await tab(p, 'match'); await group(p, longG.id);
      const last = longG.pairs.length - 1;
      const pi = await ev(p, (n) => { const b = document.querySelectorAll('[data-ml]')[n]; b.scrollIntoView({ block: 'center' }); return b.dataset.ml; }, last);
      await sleep(250);
      const opt = await ev(p, () => { const b = document.querySelector('[data-mr="0"]'), r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, hit = document.elementFromPoint(x, y); return { x, y, top: r.top, bottom: r.bottom, ih: innerHeight, ok: !!hit && b.contains(hit), hit: hit && (hit.className || hit.tagName) }; });
      assert(opt.top >= 0 && opt.bottom <= opt.ih && opt.ok, '右欄第一個選項捲出畫面或被蓋住：' + JSON.stringify(opt));
      await click(p, `[data-ml="${pi}"]`); await sleep(100);
      await p.clickPoint(opt.x, opt.y, { useTouch: touch }); await sleep(250);
      const end = () => ev(p, () => { const l = document.querySelectorAll('#prLines line'), box = document.querySelector('#prMatch').getBoundingClientRect(), r = document.querySelector('[data-mr="0"]').getBoundingClientRect(); if (l.length !== 1) return { n: l.length }; const x = box.left + +l[0].getAttribute('x2'), y = box.top + +l[0].getAttribute('y2'); return { n: 1, in: x >= r.left - 1 && x <= r.right + 1 && y >= r.top - 1 && y <= r.bottom + 1 }; });
      let e = await end();
      assert(e.n === 1 && e.in, '連線的右端點不在選項框上：' + JSON.stringify(e));
      await ev(p, () => { const b = document.querySelector('[data-ml]'); b.scrollIntoView({ block: 'start' }); }); await sleep(250);
      e = await end();
      assert(e.n === 1 && e.in, '捲動後線沒有重畫：' + JSON.stringify(e));
      await p.setViewport(w, h, { mobile: touch && w < 1024, hasTouch: touch }); await sleep(300);
    });

    if (P.cn) await check(`${tag} 十二對腦神經（Motor／Sensory／Parasympathetic 可複選）：每列至少按一個才能檢查、全對與有錯、寫出正解`, async () => {
      await tab(p, 'match'); await group(p, '__cn');
      const it = P.cn.items, K = [['m', 'Motor'], ['s', 'Sensory'], ['p', 'Parasympathetic']];
      const flip = (c) => (c.m || c.s ? 'p' : 'm'); // 第一列故意錯一個鈕（仍至少按一個）
      assert(await ev(p, () => document.querySelectorAll('.pr-cn').length) === it.length, '列數不對');
      assert(await ev(p, () => document.querySelector('[data-prcheck]').disabled), '還沒選完就能檢查');
      const answer = async (wrong0, from = 0, upto = it.length) => { for (let i = from; i < upto; i++) { for (const [k] of K) if (it[i][k] !== (wrong0 && i === 0 && k === flip(it[0]))) await click(p, `[data-cnf="${i}:${k}"]`); await sleep(20); } };
      const btns = await ev(p, () => [...document.querySelectorAll('.pr-cn')][0].querySelectorAll('[data-cnf]').length + ':' + [...document.querySelectorAll('.pr-cn [data-cnf]')].slice(0, 3).map((b) => b.textContent + '=' + b.getAttribute('aria-pressed')).join(','));
      assert(btns === '3:Motor=false,Sensory=false,Parasympathetic=false', '每列應有三個切換鈕（Motor、Sensory、Parasympathetic）：' + btns);
      await answer(false, 0, it.length - 1);
      assert(await ev(p, () => document.querySelector('[data-prcheck]').disabled), '還有一列沒按就能檢查');
      await answer(false, it.length - 1);
      if (!touch) { const sm = await small(p); assert(!sm.length, '太小：' + sm.slice(0, 4)); }
      assert(!(await overflow(p)), '腦神經題橫向溢出');
      await click(p, '[data-prcheck]'); await sleep(200);
      assert(await ev(p, () => document.querySelectorAll('.pr-cn.ok').length) === it.length, '全對沒有全標 ✓');
      await shot(p, `${id}_${label}_path_cn`);
      await click(p, '[data-pragain]'); await sleep(150);
      await answer(true);
      await click(p, '[data-prcheck]'); await sleep(200);
      const r = await ev(p, () => ({ no: document.querySelectorAll('.pr-cn.no').length, txt: (document.querySelector('.pr-cn.no') || {}).textContent || '' }));
      const want = K.filter(([k]) => it[0][k]).map(([, l]) => l).join(' + ');
      assert(r.no === 1 && r.txt.includes('正解：' + want), '有錯沒標出來或正解不對：' + JSON.stringify(r) + ' 應為 ' + want);
      assert(await ev(p, () => /考點講義 p\.\d+/.test(document.querySelector('.pr-cite')?.textContent || '')) || !P.cn.cite.some((c) => /^T/.test(c)), '考點講義頁碼沒有顯示成「考點講義 p.N」');
    });

    await check(`${tag} 每一組都點得到、畫得出來：路徑在排序與填空站數完整、交叉題有無正確；配對長選項換行不撐破版面、每項 ≥44px`, async () => {
      const open = async (t, gid) => { // 題組按鈕或選單要真的點得到（沒被蓋住、在畫面內、≥44px）
        await tab(p, t);
        const hit = await ev(p, (id) => { const b = document.querySelector('#prGsel') || document.querySelector(`[data-prg="${id}"]`); b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(), e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return r.right <= innerWidth + 1 && r.height >= 43.5 && !!e && b.contains(e); }, gid);
        assert(hit, `${t} 題組 ${gid} 的按鈕／選單點不到或太小`);
        await group(p, gid);
        assert(await curGroup(p) === gid, `${gid} 沒有切過去`);
      };
      for (const g of paths) {
        await open('order', g.id);
        assert(await ev(p, () => document.querySelectorAll('#prOrd > li').length) === g.stations.length, `${g.id} 排序站數不對`);
        assert(!(await overflow(p)), `${g.id} 排序橫向溢出`);
        await open('fill', g.id);
        const s = await ev(p, () => ({ n: document.querySelectorAll('[data-pf]').length, opts: document.querySelectorAll('#prCross option').length }));
        const cross = g.stations.some((x) => x.cross);
        assert(s.n === g.stations.length && s.opts === (cross ? g.stations.length + 1 : 0), `${g.id} 填空格數或交叉題不對：` + JSON.stringify(s));
        assert(!(await overflow(p)), `${g.id} 填空橫向溢出`);
      }
      for (const g of matches) {
        await open('match', g.id);
        const s = await ev(p, () => ({ l: document.querySelectorAll('[data-ml]').length, r: document.querySelectorAll('[data-mr]').length, bad: [...document.querySelectorAll('.pr-item')].filter((b) => { const r = b.getBoundingClientRect(); return r.height < 43.5 || b.scrollWidth > b.clientWidth + 1; }).map((b) => b.textContent.slice(0, 30)) }));
        assert(s.l === g.pairs.length && s.r === g.options.length, `${g.id} 左右項數不對：` + JSON.stringify(s));
        assert(!s.bad.length, `${g.id} 有選項太小或文字被截：` + s.bad);
        assert(!(await overflow(p)), `${g.id} 配對橫向溢出（scrollWidth > innerWidth）`);
      }
      if (matches.length) { // 截圖：選項字最長的那一組
        const lo = matches.reduce((a, g) => (Math.max(...g.options.map((o) => o.length)) > Math.max(...a.options.map((o) => o.length)) ? g : a));
        await open('match', lo.id);
        await ev(p, () => { const b = [...document.querySelectorAll('[data-mr]')].sort((x, y) => y.textContent.length - x.textContent.length)[0]; b.scrollIntoView({ block: 'center' }); });
        await shot(p, `${id}_${label}_path_longest`);
      }
    });

    await check(`${tag} 題組選單：超過 6 組用 select（≥44px、考古・英文｜中文），≤6 組用按鈕；切到最後一組與中間一組都畫得出來、題目下有中文名、沒有橫向捲軸`, async () => {
      for (const [t, gs] of [['order', paths], ['match', matches.concat(P.cn ? [{ id: '__cn', zh: P.cn.zh, title: P.cn.title, past: P.cn.past }] : [])]]) {
        if (!gs.length) continue;
        await tab(p, t);
        const s = await ev(p, () => { const x = document.querySelector('#prGsel'); return { sel: !!x, btn: document.querySelectorAll('[data-prg]').length, h: x ? x.getBoundingClientRect().height : 0, label: x && x.getAttribute('aria-label'), opts: x ? [...x.options].map((o) => o.textContent) : [] }; });
        if (gs.length > 6) {
          assert(s.sel && !s.btn && s.h >= 43.5 && s.label === '選擇題組', `${t} 應該是 ≥44px 的選單：` + JSON.stringify(s).slice(0, 200));
          const g0 = gs.find((g) => (g.past || []).length) || gs[0];
          assert(s.opts.includes(((g0.past || []).length ? '考古・' : '') + g0.title + (g0.zh ? '｜' + g0.zh : '')), `${t} 選項文字格式不對：` + s.opts.slice(0, 3));
        } else assert(!s.sel && s.btn === gs.length, `${t} ≤6 組應該是按鈕`);
        for (const g of [gs[gs.length - 1], gs[Math.floor(gs.length / 2)]]) {
          await group(p, g.id);
          const r = await ev(p, () => ({ items: document.querySelectorAll('#prOrd > li, .pr-item, .pr-cn').length, zh: (document.querySelector('.pr-zh') || {}).textContent || '', over: document.documentElement.scrollWidth > innerWidth }));
          assert(await curGroup(p) === g.id && r.items > 0, `${t} 切到 ${g.id} 沒畫出來`);
          if (g.zh) assert(r.zh === g.zh, `${g.id} 題目下沒有中文名：` + r.zh);
          assert(!r.over, `${t} ${g.id} 有橫向捲軸`);
        }
      }
      // 作答中換題組：選單取消要回到原本的題組（與按鈕共用 prPick／prLeave）
      if (paths.length > 6) {
        await tab(p, 'fill'); await group(p, paths[0].id);
        await ev(p, () => { const el = document.querySelector('[data-pf="0"]'); el.value = 'x'; el.dispatchEvent(new Event('input', { bubbles: true })); window.confirm = () => false; });
        await group(p, paths[1].id);
        assert(await curGroup(p) === paths[0].id && await ev(p, () => document.querySelector('[data-pf="0"]').value === 'x'), '作答中用選單換題組、取消後沒有留在原本的題組');
        await ev(p, () => { window.confirm = () => true; });
        await group(p, paths[1].id);
      }
      await tab(p, 'match'); await shot(p, `${id}_${label}_path_select`);
    });

    if (touch) await check(`${tag} 觸控：各分頁可點元素 ≥44px、沒有橫向溢出`, async () => {
      for (const [t, g] of [['order', paths[0]], ['fill', fillG], ['match', matches[0]], ['match', P.cn && { id: '__cn' }]]) {
        if (!g) continue;
        await tab(p, t); await group(p, g.id); await sleep(100);
        const sm = await small(p); assert(!sm.length, t + ' 太小：' + sm.slice(0, 4));
        assert(!(await overflow(p)), t + ' 橫向溢出');
      }
    });

    await check(`${tag} 全程沒有 console 錯誤`, async () => { const e = errs(p); assert(!e.length, e.slice(0, 4).join(' | ')); });
    await p.close();
  }
}

for (const id of WITHOUT) {
  const p = await br.newPage(); await p.setViewport(390, 844, { mobile: true, hasTouch: true });
  await check(`[${id}] 沒有 practice：沒有路徑・支配入口，#path 回總覽`, async () => {
    await p.goto(srv.baseUrl + '/' + id + '/#path', { timeoutMs: 60000 }); await sleep(1200);
    const s = await ev(p, () => ({ nav: document.querySelector('nav.pages').innerHTML, prtab: !!document.querySelector('[data-prtab]') }));
    assert(!/#path|路徑・支配/.test(s.nav) && !s.prtab, '出現路徑・支配');
    await ev(p, () => { location.hash = 'quiz'; }); await sleep(500);
    assert(!(await ev(p, () => !!document.querySelector('.dseg a[href="#path"]'))), '刷題切換列出現路徑・支配');
    const e = errs(p); assert(!e.length, e.slice(0, 4).join(' | '));
  });
  await p.close();
}
await br.close(); await srv.close();
for (const r of results) console.log(r.join('  '));
console.log(`\n${results.length - failures}/${results.length} 通過`);
process.exit(failures ? 1 : 0);
