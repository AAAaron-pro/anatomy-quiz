// 考古整理頁（#exam）E2E：頂列、總覽、速查都有入口；條數＝META.examSummary.items.length；有講義大段的單元（神經、肌肉）依大段分組、
// #exam/<id> 標示並捲到畫面中；「刷這條」進刷題且只出那一條的題；相關構造連到 #unit；神經↔肌肉互連；骨骼沒有入口、#exam 落回總覽；
// 生殖、禽類（沒有大段，照對話框的分法）能開；手機總覽第一個畫面就點得到入口；桌機 1024～1440 頂列不溢出；全程沒有 console 錯誤。
// 用法：node tests/e2e_exam.mjs [--shots 目錄]（本機 Chrome；其他路徑用 CHROME_PATH 環境變數）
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
const noErr = (p) => { const e = errs(p); assert(!e.length, e.join(' | ')); };
const shot = async (p, name) => { if (SHOTS) await p.captureScreenshot(path.join(SHOTS, name + '.png')); };

let nav = 0;
const VP = { desk: [1280, 800, false], ipadP: [820, 1180, true], phone: [390, 844, true] };
async function open(unit, hash, vp, size) {
  const [w, h, touch] = size || VP[vp];
  const p = await br.newPage(); await p.setViewport(w, h, { mobile: touch && w < 1024, hasTouch: touch });
  await p.goto(srv.baseUrl + '/' + unit + '/?n=' + (++nav) + '#' + hash); await sleep(600);
  await p.waitForSelector('#work:not([hidden]) .work-head, #stage:not([hidden])', 6000);
  return p;
}
const waitHash = (p, re) => p.waitFor(`new RegExp(${JSON.stringify(re)}).test(location.hash)`, 4000);

// 1. 頂列有「考古整理」（在對照表後面），點了到 #exam、aria-current 正確；條數＝資料筆數
for (const unit of ['neuro', 'muscle']) {
  await check(`[desk ${unit}] 頂列「考古整理」在對照表後面，點了到 #exam、aria-current=page；條數＝examSummary.items.length`, async () => {
    const p = await open(unit, 'home', 'desk');
    const n0 = await ev(p, () => { const a = [...document.querySelectorAll('nav.pages a')]; const i = a.findIndex((x) => x.dataset.p === 'exam'); return { i, prev: i > 0 ? a[i - 1].dataset.p : null, txt: i >= 0 ? a[i].textContent : '', vis: i >= 0 && a[i].getBoundingClientRect().width > 0 }; });
    assert(n0.i >= 0 && n0.txt === '考古整理' && n0.vis, '頂列沒有看得到的「考古整理」：' + JSON.stringify(n0));
    assert(n0.prev === 'tables', '不在對照表後面：' + n0.prev);
    await p.clickSelector('nav.pages a[data-p="exam"]'); await waitHash(p, '^#exam$'); await sleep(200);
    const m = await ev(p, () => ({ cur: document.querySelector('nav.pages a[data-p="exam"]').getAttribute('aria-current'), others: [...document.querySelectorAll('nav.pages a[aria-current="page"]')].length, li: document.querySelectorAll('#work .xp-it').length, want: window.VR_DATA.meta.examSummary.items.length, h1: document.querySelector('#work h1').textContent, title: window.VR_DATA.meta.examSummary.title, n: document.querySelector('.xp-n').textContent, tags: [...document.querySelectorAll('#work .xp-it')].filter((li) => li.querySelector('.tag.past') && li.querySelector('.xp-t')).length }));
    assert(m.cur === 'page' && m.others === 1, 'aria-current 不對：' + JSON.stringify(m));
    assert(m.li === m.want && m.want > 0, `條數 ${m.li} ≠ 資料 ${m.want}`);
    assert(m.tags === m.want, '有條目缺來源標籤或文字：' + m.tags);
    assert(m.h1 === m.title, '標題不是 examSummary.title：' + m.h1);
    assert(m.n === '共 ' + m.want + ' 條', '小字：' + m.n);
    const txt = await ev(p, () => window.VR_DATA.meta.examSummary.items.every((it) => { const li = document.getElementById('xp-' + it.id); return li && li.querySelector('.xp-t').textContent.endsWith(it.t); }));
    assert(txt, '條目文字跟資料原文不同');
    if (unit === 'neuro') await shot(p, '神經_考古整理_桌機'); else await shot(p, '肌肉_考古整理_桌機');
    noErr(p); await p.close();
  });
}
// 2. 大段分組
for (const unit of ['neuro', 'muscle']) {
  await check(`[desk ${unit}] 依講義大段分組（段名、順序＝META.groups）、組內照資料順序${unit === 'neuro' ? '；h1 在 C、n2 在 N' : ''}`, async () => {
    const p = await open(unit, 'exam', 'desk');
    const m = await ev(p, () => {
      const secs = [...document.querySelectorAll('#work .xp-sec')].map((s) => ({ id: s.id, h: s.querySelector('h2').textContent, ids: [...s.querySelectorAll('.xp-it')].map((li) => li.id.slice(3)) }));
      return { secs, groups: window.VR_DATA.meta.groups, order: window.VR_DATA.meta.examSummary.items.map((it) => it.id), toc: [...document.querySelectorAll('.xp-toc [data-xpgo]')].map((b) => b.dataset.xpgo) };
    });
    assert(m.secs.length === m.groups.length && m.secs.length === 3, '段數 ' + m.secs.length);
    m.groups.forEach((g, i) => { assert(m.secs[i].id === 'xpg-' + g[0] && m.secs[i].h === g[1], `第 ${i + 1} 段 ${JSON.stringify(m.secs[i].h)} ≠ ${g[1]}`); });
    assert(m.toc.join() === m.groups.map((g) => g[0]).join(), '段落導覽：' + m.toc.join());
    m.secs.forEach((s) => { const pos = s.ids.map((id) => m.order.indexOf(id)); assert(pos.every((x, i) => !i || x > pos[i - 1]), s.h + ' 組內沒照資料順序'); });
    if (unit === 'neuro') {
      const sec = (id) => m.secs.find((s) => s.ids.includes(id)).id;
      assert(sec('h1') === 'xpg-C', 'h1 在 ' + sec('h1'));
      assert(sec('n2') === 'xpg-N', 'n2 在 ' + sec('n2'));
      assert(sec('c2') === 'xpg-C' && sec('s1') === 'xpg-S', 'c2／s1 分組錯');
    } else {
      const sec = (id) => m.secs.find((s) => s.ids.includes(id)).id;
      assert(sec('g7') === 'xpg-G' && sec('t1') === 'xpg-T' && sec('h20') === 'xpg-H', '肌肉分組錯');
    }
    // 段落導覽：點「感覺器官」／最後一段 → 捲到那段、焦點在段標題
    const last = m.groups[m.groups.length - 1][0];
    await p.clickSelector(`.xp-toc [data-xpgo="${last}"]`); await sleep(400);
    const g = await ev(p, (last) => { const s = document.getElementById('xpg-' + last), wb = document.querySelector('#work .work-body'); return { top: s.getBoundingClientRect().top - wb.getBoundingClientRect().top, st: wb.scrollTop, focus: document.activeElement === s.querySelector('h2') }; }, last);
    assert(g.st > 100 && Math.abs(g.top) < 40 && g.focus, '段落導覽沒捲到或焦點不在段標題：' + JSON.stringify(g));
    noErr(p); await p.close();
  });
}
// 3. #exam/c2 標示＋在畫面中
await check('[desk neuro] #exam/c2：那一條有 .on 而且在畫面中（只有一條 .on）', async () => {
  const p = await open('neuro', 'exam/c2', 'desk'); await sleep(200);
  const m = await ev(p, () => { const li = document.getElementById('xp-c2'), r = li.getBoundingClientRect(), wb = document.querySelector('#work .work-body').getBoundingClientRect(); return { on: li.classList.contains('on'), n: document.querySelectorAll('.xp-it.on').length, inView: r.top >= wb.top - 1 && r.bottom <= wb.bottom + 1 }; });
  assert(m.on && m.n === 1 && m.inView, JSON.stringify(m));
  noErr(p); await p.close();
});
await check('[desk neuro] #exam/s12（靠後的一條）：捲到畫面中', async () => {
  const p = await open('neuro', 'exam/s12', 'desk'); await sleep(200);
  const m = await ev(p, () => { const li = document.getElementById('xp-s12'), r = li.getBoundingClientRect(), wb = document.querySelector('#work .work-body'); const b = wb.getBoundingClientRect(); return { on: li.classList.contains('on'), st: wb.scrollTop, inView: r.top >= b.top - 1 && r.bottom <= b.bottom + 1 }; });
  assert(m.on && m.st > 100 && m.inView, JSON.stringify(m));
  noErr(p); await p.close();
});
// 4. 刷這條
for (const [unit, id] of [['neuro', 'c2'], ['muscle', 't2']]) {
  await check(`[desk ${unit}] 「刷這條」(${id}) 進刷題、範圍＝這一條、題數跟按鈕上的一樣、沒有錯誤`, async () => {
    const p = await open(unit, 'exam', 'desk');
    const want = await ev(p, (id) => { const b = document.querySelector(`#xp-${id} [data-xsdrill]`); return b ? +/（(\d+) 題）/.exec(b.textContent)[1] : 0; }, id);
    assert(want > 0, '沒有「刷這條」');
    await p.clickSelector(`#xp-${id} [data-xsdrill]`); await waitHash(p, '^#quiz'); await sleep(300);
    const m = await ev(p, () => ({ scope: document.querySelector('#qScope') && document.querySelector('#qScope').value, cnt: (document.querySelector('.wh-count .mono') || {}).textContent || '' }));
    assert(m.scope === 'xs:' + id, '範圍：' + m.scope);
    assert(new RegExp('^1 / ' + want + '$').test(m.cnt.trim()), `題數 ${m.cnt} ≠ ${want}`);
    noErr(p); await p.close();
  });
}
// 5. 相關構造連結
await check('[desk neuro] 相關構造連結（.rel，中文預設遮住）點了到 #unit/<k>', async () => {
  const p = await open('neuro', 'exam', 'desk');
  const m = await ev(p, () => { const a = document.querySelector('#xp-c1 a.rel'); return { href: a.getAttribute('href'), zh: !!a.querySelector('.zhv:not(.on)'), units: window.VR_DATA.meta.examSummary.items[0].units.filter((k) => window.VR_DATA.units[k]), n: document.querySelectorAll('#xp-c1 a.rel').length }; });
  assert(m.n === m.units.length && m.href === '#unit/' + m.units[0], JSON.stringify(m));
  assert(m.zh, '中文沒有預設遮住');
  await p.clickSelector('#xp-c1 a.rel'); await waitHash(p, '^#unit/'); await sleep(200);
  const h = await ev(p, () => location.hash);
  assert(h === m.href, h);
  noErr(p); await p.close();
});
// 6. 神經↔肌肉互連
await check('[desk] 神經頁連 ../muscle/#exam、肌肉頁連 ../neuro/#exam，點了打開對方的考古整理；其他單元沒有', async () => {
  const p = await open('neuro', 'exam', 'desk');
  const a = await ev(p, () => { const x = document.querySelector('.xp-peer'); return x && [x.getAttribute('href'), x.textContent]; });
  assert(a && a[0] === '../muscle/#exam' && a[1] === '肌肉的考古整理 →', JSON.stringify(a));
  await p.clickSelector('.xp-peer'); await p.waitFor(() => /\/muscle\//.test(location.pathname) && document.querySelector('.xp-it'), 6000);
  const b = await ev(p, () => { const x = document.querySelector('.xp-peer'); return x && [x.getAttribute('href'), x.textContent, location.hash]; });
  assert(b && b[0] === '../neuro/#exam' && b[1] === '神經的考古整理 →' && b[2] === '#exam', JSON.stringify(b));
  noErr(p); await p.close();
  const q = await open('repro', 'exam', 'desk');
  assert(!(await ev(q, () => !!document.querySelector('.xp-peer'))), '生殖不該有互連');
  await q.close();
});
// 7. 骨骼：沒有入口、#exam 落回總覽
await check('[desk bone] 沒有「考古整理」入口，#exam 落回總覽', async () => {
  const p = await open('bone', 'exam', 'desk');
  const m = await ev(p, () => ({ nav: !!document.querySelector('nav.pages a[data-p="exam"]'), h1: (document.querySelector('#work h1') || {}).textContent, entry: !!document.querySelector('.xp-entry'), xp: !!document.querySelector('.xp-it'), home: document.querySelector('nav.pages a[data-p="home"]').getAttribute('aria-current') }));
  assert(!m.nav && !m.entry && !m.xp && m.h1 === '總覽' && m.home === 'page', JSON.stringify(m));
  noErr(p); await p.close();
});
// 8. 生殖、禽類：自己單元在前、「單元・sec」小標，別的單元淡化
for (const unit of ['repro', 'avian']) {
  await check(`[desk ${unit}] 考古整理頁能開、條數對、自己單元的段在前、小標是「單元・sec」、沒有錯誤`, async () => {
    const p = await open(unit, 'exam', 'desk');
    const m = await ev(p, () => {
      const D = window.VR_DATA.meta, own = D.module;
      return { li: document.querySelectorAll('.xp-it').length, want: D.examSummary.items.length, first: document.querySelector('.xp-sec').id, own, h3: [...document.querySelectorAll('.xp-sec h3')].map((x) => x.textContent), other: document.querySelectorAll('.xp-it.other').length, nav: !!document.querySelector('nav.pages a[data-p="exam"]') };
    });
    assert(m.nav, '頂列沒有入口');
    assert(m.li === m.want, `條數 ${m.li} ≠ ${m.want}`);
    assert(m.first === 'xpg-' + m.own, '第一段不是自己單元：' + m.first);
    assert(m.h3.length > 3 && m.h3.every((t) => /^(生殖|禽類)・/.test(t) || t === '補充投影片（不在整理內）'), '小標：' + m.h3.join('／'));
    assert(m.other > 0, '別的單元的條目沒有淡化');
    noErr(p); await p.close();
  });
}
// 9. 手機：總覽第一個畫面就看得到、點得到；速查頁有入口；底部分頁「總覽」亮著
await check('[phone neuro] 總覽第一個畫面看得到「考古重點整理」（≥44px、不被底部分頁蓋住），點了到 #exam、底部「總覽」亮著', async () => {
  const p = await open('neuro', 'home', 'phone');
  const m = await ev(p, () => { const a = document.querySelector('.xp-entry'), r = a.getBoundingClientRect(), tab = document.querySelector('.mtabs').getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { top: r.top, bottom: r.bottom, h: r.height, tabTop: tab.top, hit: !!(hit && hit.closest('.xp-entry')), txt: a.textContent }; });
  assert(m.top >= 0 && m.bottom <= m.tabTop && m.h >= 44 && m.hit, JSON.stringify(m));
  assert(/考古重點整理/.test(m.txt) && /\d+ 條/.test(m.txt), m.txt);
  await shot(p, '神經_總覽_手機第一畫面');
  await p.clickSelector('.xp-entry', { useTouch: true }); await waitHash(p, '^#exam$'); await sleep(200);
  const t = await ev(p, () => ({ cur: document.querySelector('.mtabs a[data-m="home"]').getAttribute('aria-current'), li: document.querySelectorAll('.xp-it').length, sw: document.documentElement.scrollWidth, iw: innerWidth }));
  assert(t.cur === 'page' && t.li > 0, JSON.stringify(t));
  assert(t.sw <= t.iw, '手機頁面橫捲：' + t.sw);
  await shot(p, '神經_考古整理_手機');
  noErr(p); await p.close();
});
await check('[phone muscle] 考古整理頁不橫捲、觸控目標（刷這條、構造、段落導覽、互連）≥44px', async () => {
  const p = await open('muscle', 'exam', 'phone');
  const m = await ev(p, () => ({ sw: document.documentElement.scrollWidth, iw: innerWidth, small: [...document.querySelectorAll('.xp-drill,.xp-it a.rel,.xp-toc button,.xp-peer')].filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height < 44; }).map((el) => el.className + ' ' + Math.round(el.getBoundingClientRect().height)) }));
  assert(m.sw <= m.iw, '橫捲 ' + m.sw);
  assert(!m.small.length, '小於 44px：' + m.small.slice(0, 5).join('；'));
  await shot(p, '肌肉_考古整理_手機');
  noErr(p); await p.close();
});
await check('[phone neuro] 速查頁頁首有「考古整理」（對照表旁），點了到 #exam', async () => {
  const p = await open('neuro', 'peek', 'phone');
  const m = await ev(p, () => [...document.querySelectorAll('#work .work-head a.spx-go')].map((a) => a.getAttribute('href')));
  assert(m.join() === '#tables,#exam', JSON.stringify(m));
  await p.clickSelector('#work .work-head a.spx-go[href="#exam"]', { useTouch: true }); await waitHash(p, '^#exam$');
  noErr(p); await p.close();
});
await check('[ipadP neuro] 820×1180 考古整理頁不橫捲、內容行長 ≤ 46em', async () => {
  const p = await open('neuro', 'exam', 'ipadP');
  const m = await ev(p, () => { const d = document.querySelector('.xp-doc'); return { sw: document.documentElement.scrollWidth, iw: innerWidth, w: d.getBoundingClientRect().width, em: parseFloat(getComputedStyle(d).fontSize) }; });
  assert(m.sw <= m.iw && m.w <= m.em * 46, JSON.stringify(m));
  await shot(p, '神經_考古整理_iPad直向');
  noErr(p); await p.close();
});
// 10. 桌機頂列不溢出、不擠到搜尋框與同步按鈕
for (const unit of ['neuro', 'muscle']) {
  for (const w of [1024, 1180, 1280, 1440]) {
    await check(`[${w} ${unit}] 頂列不溢出：nav.pages 不用捲、頁面不橫捲、分頁和搜尋框／同步／設定不重疊、全部在視窗內；≥1180 維持一列`, async () => {
      const p = await open(unit, 'exam', null, [w, 800, false]);
      const m = await ev(p, () => {
        const r = (s) => { const e = document.querySelector(s); const b = e.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom }; };
        const nav = document.querySelector('nav.pages'), boxes = ['.search', '#syncBtn', '#setBtn', '.brand'].map((s) => [s, r(s)]), links = [...nav.querySelectorAll('a')].map((a) => { const b = a.getBoundingClientRect(); return { p: a.dataset.p, l: b.left, r: b.right, t: b.top, b: b.bottom }; });
        const ov = (a, b) => a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1;
        return { navSW: nav.scrollWidth, navCW: nav.clientWidth, docSW: document.documentElement.scrollWidth, iw: innerWidth, hit: links.flatMap((a) => boxes.filter((x) => ov(a, x[1])).map((x) => a.p + '×' + x[0])), out: links.filter((a) => a.r > innerWidth || a.l < 0).map((a) => a.p).concat(boxes.filter((x) => x[1].r > innerWidth + 0.5).map((x) => x[0])), exam: links.some((a) => a.p === 'exam' && a.r > a.l), rows: boxes.map((x) => [x[0], Math.round(x[1].t)]).concat([['nav', Math.round(nav.getBoundingClientRect().top)]]), oneRow: [nav].concat(['.search', '#syncBtn', '#setBtn'].map((s) => document.querySelector(s))).every((e, i, all) => Math.abs(e.getBoundingClientRect().top + e.getBoundingClientRect().height / 2 - (all[0].getBoundingClientRect().top + all[0].getBoundingClientRect().height / 2)) < 6) };
      });
      assert(m.exam, '看不到「考古整理」');
      assert(m.navSW <= m.navCW, `nav 溢出 ${m.navSW}>${m.navCW}`);
      assert(m.docSW <= m.iw, '頁面橫捲 ' + m.docSW);
      assert(!m.hit.length, '重疊：' + m.hit.join('、'));
      assert(!m.out.length, '超出視窗：' + m.out.join('、'));
      if (w >= 1180) assert(m.oneRow, '頂列換行了（改動前 1180 以上一列放得下）：' + JSON.stringify(m.rows));
      if (w === 1024 && unit === 'neuro') await shot(p, '神經_導覽列_1024寬');
      noErr(p); await p.close();
    });
  }
}
// 11. 鍵盤：Tab 走得到段落導覽與「刷這條」，焦點框看得到
await check('[desk neuro] 鍵盤：段落導覽按鈕可聚焦、Enter 捲到該段', async () => {
  const p = await open('neuro', 'exam', 'desk');
  await ev(p, () => document.querySelector('.xp-toc [data-xpgo="N"]').focus());
  await p.pressKey('Enter'); await sleep(400);
  const m = await ev(p, () => ({ focus: document.activeElement === document.querySelector('#xpg-N h2'), top: document.getElementById('xpg-N').getBoundingClientRect().top - document.querySelector('#work .work-body').getBoundingClientRect().top }));
  assert(m.focus && Math.abs(m.top) < 40, JSON.stringify(m));
  noErr(p); await p.close();
});

await br.close(); srv.close();
for (const r of results) console.log(r.join('  '));
console.log(`\n${results.length - failures}/${results.length} passed`);
process.exit(failures ? 1 : 0);
