// 收藏圖譜 E2E：圖上方的「收藏」鈕、F 鍵、縮圖星號、側欄第三個分頁「收藏圖譜」（依收藏時間排）、重新整理後還在、
// normalize 丟掉壞的收藏項、取消收藏留 on:false；手機與 iPad 直向的抽屜。用法：node tests/e2e_favs.mjs [--shots 目錄]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startStaticServer, launchChrome } from './cdp_helper.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const si = process.argv.indexOf('--shots'), SHOTS = si > 0 ? path.resolve(process.argv[si + 1] || path.join(ROOT, 'tests', 'screenshots')) : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = []; let failures = 0;
async function check(name, fn) { try { await fn(); results.push(['PASS', name]); } catch (e) { failures++; results.push(['FAIL', name, String(e.message || e).slice(0, 400)]); } }
const assert = (ok, msg) => { if (!ok) throw new Error(msg); };

const srv = await startStaticServer(ROOT);
const br = await launchChrome();
const ev = (p, fn, ...a) => p.evalFn(fn, ...a);
const errs = (p) => { const t = p.getTelemetry(); return [...t.consoleErrors.map((e) => e.text), ...t.exceptions.map((e) => e.text || JSON.stringify(e)), ...t.localHttpErrors.map((e) => e.status + ' ' + e.url)].filter((x) => !/firebase|gstatic|googleapis|fonts|images|\.webp|\.enc/i.test(x)); };
const go = async (p, h) => { await ev(p, (x) => { location.hash = x; }, h); await sleep(500); };
// 圖版目錄（D.tree）順序的所有視角：A 取後面的、B 取前面的，證明清單是照收藏時間不是照目錄
const treeViews = () => { const D = window.VR_DATA, out = []; D.tree.forEach((sx) => sx.branches.forEach((b) => b.figs.forEach((f) => D.figs[f].views.forEach((v) => out.push(f + '/' + v.id))))); return out; };
const favState = () => {
  const b = document.getElementById('favBtn'), tabs = [...document.querySelectorAll('.rail-tabs [role=tab]')];
  return {
    pressed: b && b.getAttribute('aria-pressed'), text: b && b.textContent.trim(), hash: location.hash,
    tab: (tabs.find((x) => x.getAttribute('aria-selected') === 'true') || {}).dataset?.rt, tabs: tabs.map((x) => x.textContent.trim()),
    rows: [...document.querySelectorAll('#railBody a.fav-row')].map((a) => a.getAttribute('href') + (a.getAttribute('aria-current') === 'true' ? '*' : '')),
    head: (document.querySelector('#railBody h3') || {}).textContent || '', empty: !!document.querySelector('#railBody p.muted'),
    thumbStar: !!document.querySelector('#stage .thumb[aria-current="true"] .fav-mk'), thumbName: (document.querySelector('#stage .thumb[aria-current="true"]') || {}).textContent || '',
  };
};
// 英文圖名（去掉頁碼）最長的視角：收藏清單的列高要壓得住
const longestView = (skip) => { const D = window.VR_DATA, all = []; Object.keys(D.figs).forEach((f) => D.figs[f].views.forEach((v) => all.push([f + '/' + v.id, (v.en || v.label).replace(/\s*\((C |L |S\d )?p\.[^)]*\)\s*$/, '').length]))); return all.filter((x) => !skip.includes(x[0])).sort((a, b) => b[1] - a[1])[0][0]; };
// 收藏清單每一列：高度、頁碼（有的話要在列裡面，和 VR_DATA 的出處對得上）、title 有完整圖名
const favRows = () => [...document.querySelectorAll('#railBody a.fav-row')].map((a) => { const [f, id] = a.getAttribute('href').slice(7).split('/'), v = window.VR_DATA.figs[f].views.find((x) => x.id === id), c = a.querySelector('.cnt'); return { href: a.getAttribute('href'), h: a.getBoundingClientRect().height, cite: v.cite || '', cnt: c ? c.textContent : null, cntIn: !!c && a.contains(c), title: a.title, en: a.querySelector('.nm span').textContent }; });
const LS = () => { const k = (window.VR_DATA.meta.store || {}).ls || 'VetRepro_v2'; return JSON.parse(localStorage.getItem(k) || 'null'); };

let A, B, C;
{
  const p = await br.newPage(); await p.setViewport(1440, 900);
  await p.goto(srv.baseUrl + '/repro/#atlas'); await sleep(1500);
  const tv = await ev(p, treeViews); A = tv[tv.length - 3]; B = tv[1]; C = await ev(p, longestView, [A, B]);
  await check('[desktop] 收藏鈕：按了變「已收藏」、aria-pressed=true，縮圖出現星號；側欄有第三個分頁', async () => {
    await go(p, 'atlas/' + A);
    let s = await ev(p, favState);
    assert(s.pressed === 'false' && s.text === '收藏' && !s.thumbStar, '一開始就是收藏狀態：' + JSON.stringify(s));
    assert(JSON.stringify(s.tabs) === JSON.stringify(['圖版目錄', '本圖構造', '收藏圖譜']), '側欄分頁：' + s.tabs);
    await p.clickSelector('#favBtn'); await sleep(300);
    s = await ev(p, favState);
    assert(s.pressed === 'true' && s.text === '已收藏' && s.thumbStar && /已收藏/.test(s.thumbName), '按了沒變：' + JSON.stringify(s));
    assert(await ev(p, () => (document.querySelector('.toast') || {}).textContent === '已收藏這張圖'), '沒有提示');
  });
  await check('[desktop] 收藏 B（目錄順序在 A 前面）後，收藏圖譜分頁依收藏時間列出 A、B', async () => {
    await go(p, 'atlas/' + B); await p.clickSelector('#favBtn'); await sleep(300);
    await p.clickSelector('.rail-tabs [data-rt="favs"]'); await sleep(300);
    const s = await ev(p, favState);
    assert(s.tab === 'favs' && JSON.stringify(s.rows) === JSON.stringify(['#atlas/' + A, '#atlas/' + B + '*']), '清單：' + JSON.stringify(s));
    assert(/^2 張/.test(s.head), '標題：' + s.head);
    const row = await ev(p, () => { const a = document.querySelector('#railBody a.fav-row'), r = a.getBoundingClientRect(), im = a.querySelector('img'); return { h: r.height, img: !!im, alt: im && im.getAttribute('alt'), en: a.querySelector('.nm span').textContent, zh: a.querySelector('.nm i.zh').textContent, cnt: (a.querySelector('.cnt') || {}).textContent }; });
    assert(row.h >= 44 && row.img && row.alt === '' && row.en && !/\(p\./.test(row.en) && row.zh && /^p\.\d/.test(row.cnt || ''), '列的內容：' + JSON.stringify(row));
  });
  await check('[desktop] 重新整理後收藏還在；點 A 那一列跳到 A、那列標成目前、側欄留在收藏圖譜', async () => {
    await p.reload(); await sleep(1500);
    let s = await ev(p, favState);
    assert(s.pressed === 'true' && s.hash === '#atlas/' + B, '重新整理後：' + JSON.stringify(s));
    await p.clickSelector('.rail-tabs [data-rt="favs"]'); await sleep(300);
    await p.clickSelector(`#railBody a.fav-row[href="#atlas/${A}"]`); await sleep(600);
    s = await ev(p, favState);
    assert(s.hash === '#atlas/' + A && s.tab === 'favs' && JSON.stringify(s.rows) === JSON.stringify(['#atlas/' + A + '*', '#atlas/' + B]) && s.pressed === 'true', '點列之後：' + JSON.stringify(s));
  });
  await check('[desktop] 取消 A → 只剩 B；再收藏 A → 排到最後（B、A）；F 鍵切換；不重畫整張圖', async () => {
    await ev(p, () => { document.getElementById('plate').dataset.keep = '1'; });
    await p.clickSelector('#favBtn'); await sleep(300);
    let s = await ev(p, favState);
    assert(s.pressed === 'false' && s.text === '收藏' && !s.thumbStar && JSON.stringify(s.rows) === JSON.stringify(['#atlas/' + B]), '取消後：' + JSON.stringify(s));
    assert(await ev(p, () => document.getElementById('plate').dataset.keep === '1'), '按收藏重畫了整張圖');
    await p.clickSelector('#favBtn'); await sleep(300);
    s = await ev(p, favState);
    assert(JSON.stringify(s.rows) === JSON.stringify(['#atlas/' + B, '#atlas/' + A + '*']), '再收藏後順序：' + JSON.stringify(s.rows));
    await go(p, 'atlas/' + C); await ev(p, () => document.activeElement && document.activeElement.blur());
    await p.pressKey('f'); await sleep(300);
    s = await ev(p, favState);
    assert(s.pressed === 'true' && JSON.stringify(s.rows) === JSON.stringify(['#atlas/' + B, '#atlas/' + A, '#atlas/' + C + '*']), 'F 收藏：' + JSON.stringify(s));
    assert(await ev(p, () => /<kbd>F<\/kbd>/.test(document.getElementById('ins').innerHTML)), '鍵盤提示沒有 F');
    // C 是英文圖名最長的視角：列高 44–110px（英文 3 行、中文 2 行截掉），頁碼在列裡面，全文在 title
    const rs = await ev(p, favRows);
    assert(rs.length === 3 && rs.every((r) => r.h >= 44 && r.h <= 110), '列高：' + JSON.stringify(rs.map((r) => [r.href, Math.round(r.h)])));
    assert(rs.every((r) => (/p\./.test(r.cite) ? r.cntIn && r.cnt && r.cite.includes(r.cnt.replace(/^.* (?=p\.)/, '')) : true) && r.title.startsWith(r.en) && r.title.includes('\n')), '頁碼／title：' + JSON.stringify(rs));
    assert(rs.filter((r) => r.cntIn).length >= 2, '頁碼沒顯示：' + JSON.stringify(rs));
    if (SHOTS) await p.captureScreenshot(path.join(SHOTS, 'desktop-atlas-favs.png'));
    await p.pressKey('f'); await sleep(300);
    s = await ev(p, favState);
    assert(s.pressed === 'false' && s.rows.length === 2, 'F 取消：' + JSON.stringify(s));
    await p.pressKey('f'); await sleep(300);
  });
  await check('[desktop] localStorage 裡的 favs：取消過的留 on:false；normalize 丟掉壞的收藏項', async () => {
    const st = await ev(p, LS);
    const fv = st && st.favs || {}, k = (x) => x.replace('/', '|');
    assert(fv[k(A)] && fv[k(A)].on === true && fv[k(B)].on === true && fv[k(C)].on === true && fv[k(A)].t > fv[k(B)].t, 'favs：' + JSON.stringify(fv));
    await go(p, 'atlas/' + B); await p.clickSelector('#favBtn'); await sleep(300);
    const fv2 = (await ev(p, LS)).favs;
    assert(fv2[k(B)].on === false && fv2[k(B)].t > 0, '取消後沒留 tombstone：' + JSON.stringify(fv2));
    const n = await ev(p, () => VR.normalize({ favs: { 'f|v': { t: 5, on: 1, x: 'junk' }, 'g|w': { t: 6, on: false }, nobar: { t: 5, on: true }, 'z|0': { t: 0, on: true }, 'z|1': { t: 'x', on: true }, 'z|2': 'str', 'z|3': null, '': { t: 5, on: true }, constructor: { t: 5, on: true }, ['z|' + 'x'.repeat(300)]: { t: 5, on: true } } }).favs);
    assert(JSON.stringify(n) === JSON.stringify({ 'f|v': { t: 5, on: true }, 'g|w': { t: 6, on: false } }), 'normalize：' + JSON.stringify(n));
    assert(JSON.stringify(await ev(p, () => VR.normalize({ units: {} }).favs)) === '{}', '舊紀錄沒有 favs 要補成 {}');
    const many = await ev(p, () => { const o = {}; for (let i = 1; i <= 1200; i++) o['f|v' + i] = { t: i, on: true }; const m = VR.normalize({ favs: o }).favs; return [Object.keys(m).length, !!m['f|v1200'], !!m['f|v200'], !!m['f|v201']]; });
    assert(JSON.stringify(many) === '[1000,true,false,true]', '上限 1000、留最近按的：' + many);
  });
  await check('[desktop] 單元頁側欄也有收藏圖譜，點一列進圖譜、側欄留在收藏', async () => {
    await go(p, 'unit');
    await p.clickSelector('.rail-tabs [data-rt="favs"]'); await sleep(300);
    let s = await ev(p, favState);
    assert(s.tabs.length === 3 && s.tabs[2] === '收藏圖譜' && s.tab === 'favs' && s.rows.length === 2 && !s.rows.some((r) => r.endsWith('*')), '單元頁：' + JSON.stringify(s));
    await p.clickSelector('#railBody a.fav-row'); await sleep(700);
    s = await ev(p, favState);
    assert(s.hash === s.rows.find((r) => r.endsWith('*'))?.slice(0, -1) && /^#atlas\//.test(s.hash) && s.tab === 'favs', '點了之後：' + JSON.stringify(s));
    const e = errs(p); assert(!e.length, e.join(' | '));
  });
  await check('[desktop] 別台時鐘快 30 秒留下的收藏：這台按一下，時間要比它新（合併時才不會被蓋回去）；10 分鐘後的未來時間不往後推', async () => {
    const D = (await ev(p, treeViews))[2], k = D.replace('/', '|');
    for (const [ahead, far] of [[30000, false], [10 * 60000, true]]) {
      await go(p, 'atlas/' + D);
      const seeded = await ev(p, (key, ms) => { const n = (window.VR_DATA.meta.store || {}).ls || 'VetRepro_v2', st = JSON.parse(localStorage.getItem(n) || '{}'), t = Date.now() + ms; st.favs = st.favs || {}; st.favs[key] = { t, on: true }; localStorage.setItem(n, JSON.stringify(st)); return t; }, k, ahead);
      await p.reload(); await sleep(1500);
      const pre = await ev(p, favState); assert(pre.pressed === 'true', '種下的收藏沒讀到：' + JSON.stringify(pre));
      const t0 = Date.now();
      await p.clickSelector('#favBtn'); await sleep(300);
      const e2 = (await ev(p, LS)).favs[k];
      assert(e2 && e2.on === false, `[+${ahead}ms] 沒取消：` + JSON.stringify(e2));
      if (far) assert(e2.t < seeded && Math.abs(e2.t - t0) < 5000, `[+${ahead}ms] 未來時間應該用現在：t=${e2.t} seeded=${seeded} now≈${t0}`);
      else assert(e2.t > seeded, `[+${ahead}ms] 時間沒比種下的新：t=${e2.t} seeded=${seeded}`);
    }
  });
  await p.close();
}

// 手機與 iPad 直向：目錄是抽屜；收藏鈕夠大、三個分頁各一行、點收藏的列會換圖並關抽屜
for (const [label, w, h] of [['phone', 390, 844], ['ipad-portrait', 820, 1180]]) {
  const p = await br.newPage(); await p.setViewport(w, h, { mobile: true, hasTouch: true });
  await check(`[${label}] 收藏鈕 ≥44px；抽屜三個分頁各一行；點收藏的列換圖並關抽屜；單元頁也一樣`, async () => {
    await p.goto(srv.baseUrl + '/repro/#atlas/' + A); await sleep(1500);
    const bb = await ev(p, () => { const r = document.getElementById('favBtn').getBoundingClientRect(); return [r.width, r.height, r.right <= innerWidth]; });
    assert(bb[0] >= 44 && bb[1] >= 44 && bb[2], '收藏鈕：' + bb);
    await p.clickSelector('#favBtn', { useTouch: true }); await sleep(300);
    await go(p, 'atlas/' + B); await p.clickSelector('#favBtn', { useTouch: true }); await sleep(300);
    await p.clickSelector('#railBtn', { useTouch: true }); await sleep(500);
    const t = await ev(p, () => { const l = document.querySelector('.rail-tabs'); return { open: document.body.classList.contains('rail-open'), sw: l.scrollWidth, cw: l.clientWidth, btn: [...l.children].map((b) => [b.textContent, b.scrollWidth <= b.clientWidth, Math.round(b.getBoundingClientRect().height), parseFloat(getComputedStyle(b).lineHeight) || 20]) }; });
    assert(t.open && t.sw <= t.cw && t.btn.length === 3 && t.btn.every((b) => b[1] && b[2] >= 44 && b[2] < 60), '分頁：' + JSON.stringify(t));
    await p.clickSelector('.rail-tabs [data-rt="favs"]', { useTouch: true }); await sleep(400);
    if (SHOTS) await p.captureScreenshot(path.join(SHOTS, label + '-drawer-favs.png'));
    let s = await ev(p, favState);
    assert(JSON.stringify(s.rows) === JSON.stringify(['#atlas/' + A, '#atlas/' + B + '*']), '清單：' + JSON.stringify(s.rows));
    await p.clickSelector(`#railBody a.fav-row[href="#atlas/${A}"]`, { useTouch: true }); await sleep(700);
    s = await ev(p, favState);
    assert(s.hash === '#atlas/' + A && await ev(p, () => !document.body.classList.contains('rail-open')), '點列後：' + JSON.stringify(s));
    await go(p, 'unit');
    await p.clickSelector('#railBtn', { useTouch: true }); await sleep(500);
    await p.clickSelector('.rail-tabs [data-rt="favs"]', { useTouch: true }); await sleep(400);
    await p.clickSelector(`#railBody a.fav-row[href="#atlas/${B}"]`, { useTouch: true }); await sleep(700);
    s = await ev(p, favState);
    assert(s.hash === '#atlas/' + B && await ev(p, () => !document.body.classList.contains('rail-open')), '單元頁點列後：' + JSON.stringify(s));
    const e = errs(p); assert(!e.length, e.join(' | '));
  });
  await p.close();
}

await br.close(); srv.close();
for (const r of results) console.log(r.join('  '));
console.log(`\n${results.length - failures}/${results.length} passed`);
process.exit(failures ? 1 : 0);
