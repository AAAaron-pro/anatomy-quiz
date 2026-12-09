// 單元頁雲端同步 E2E（shared/sync.js＋cloud.js）。Firebase 換成本機的假模組（記憶體裡的假 Firestore，transaction 用版本號做樂觀鎖），
// 所以驗的是同步流程本身；真實 Firestore／Google 登入這裡測不到。sync.js 的 20 秒延遲縮成 1 秒。
// 用法：CHROME_PATH=… node tests/e2e_sync.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchChrome } from './cdp_helper.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp' };
const SDK = {
  'firebase-app.js': 'export function initializeApp(c){ return { c }; }',
  'firebase-auth.js': `
    const KEY = '__fb_user', subs = new Set(); let cur = null; try { cur = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) {}
    function set(u){ cur = u; if (u) localStorage.setItem(KEY, JSON.stringify(u)); else localStorage.removeItem(KEY); subs.forEach(fn => fn(cur)); }
    window.__fbAuth = { set, get: () => cur };
    export function getAuth(){ return {}; }
    export function onAuthStateChanged(a, fn){ subs.add(fn); setTimeout(() => fn(cur), 30); }
    export async function getRedirectResult(){ return null; }
    export class GoogleAuthProvider {}
    export async function signInWithPopup(){} export async function signInWithRedirect(){} export async function signOut(){ set(null); }`,
  'firebase-firestore.js': `
    async function rpc(body){ const u = window.__fbAuth.get(); const r = await fetch('/__fs', { method: 'POST', body: JSON.stringify(Object.assign({ uid: u && u.uid, dev: window.__dev }, body)) });
      const j = await r.json(); if (j.error) throw Object.assign(new Error(j.error), { code: j.error }); return j; }
    const snap = (ref, j) => ({ exists: () => j.exists, data: () => j.data, id: ref.id });
    export function getFirestore(){ return {}; }
    export function doc(D, ...s){ return { path: s.join('/'), id: s[s.length - 1] }; }
    export function collection(D, ...s){ return { path: s.join('/') }; }
    export function serverTimestamp(){ return { __ts: 1 }; }
    export async function getDoc(ref){ return snap(ref, await rpc({ op: 'get', path: ref.path })); }
    export async function getDocs(col){ const j = await rpc({ op: 'list', path: col.path }); return { forEach(fn){ j.docs.forEach(d => fn({ id: d.id, data: () => d.data })); } }; }
    export async function setDoc(ref, data, opt){ await rpc({ op: 'set', path: ref.path, data, merge: !!(opt && opt.merge) }); }
    export async function deleteDoc(ref){ await rpc({ op: 'del', path: ref.path }); }
    export async function runTransaction(D, fn){ // 讀的時候記版本；寫的時候版本變了＝被別台改過，整段重跑（真的 SDK 也是這樣）
      for (let i = 0; ; i++) {
        const ver = {}; let w = null;
        const r = await fn({ async get(ref){ const j = await rpc({ op: 'get', path: ref.path }); ver[ref.path] = j.ver; return snap(ref, j); }, set(ref, data, opt){ w = { path: ref.path, data, merge: !!(opt && opt.merge) }; } });
        if (!w) return r;
        try { await rpc(Object.assign({ op: 'set', ifVer: ver[w.path] }, w)); return r; } catch (e) { if (e.code !== 'aborted' || i >= 4) throw e; }
      }
    }`
};
const db = {}, ver = {}, log = [], reqs = [], ctl = { fail: 0, delaySet: 0 };
const stamp = (x) => x && typeof x === 'object' ? (x.__ts ? Date.now() : Object.fromEntries(Object.entries(x).map(([k, v]) => [k, stamp(v)]))) : x;
async function fsOp(q) {
  const rec = { dev: q.dev, op: q.op, path: q.path }; log.push(rec);
  if (q.op === 'set' && ctl.delaySet) await sleep(ctl.delaySet);
  if (ctl.fail > 0) { ctl.fail--; rec.res = 'unavailable'; return { error: 'unavailable' }; }
  if (!/^corrections\//.test(q.path) && (!q.uid || !q.path.startsWith('users/' + q.uid))) { rec.res = 'denied'; return { error: 'permission-denied' }; } // 只能讀寫自己的
  if (q.op === 'get') return { exists: q.path in db, data: db[q.path], ver: ver[q.path] || 0 };
  if (q.op === 'list') return { docs: Object.keys(db).filter((p) => p.startsWith(q.path + '/')).map((p) => ({ id: p.split('/').pop(), data: db[p] })) };
  if (q.op === 'set') {
    if ('ifVer' in q && (ver[q.path] || 0) !== q.ifVer) { rec.res = 'aborted'; return { error: 'aborted' }; }
    db[q.path] = stamp(q.merge ? Object.assign({}, db[q.path], q.data) : q.data); ver[q.path] = (ver[q.path] || 0) + 1;
  }
  if (q.op === 'del') delete db[q.path];
  rec.res = 'ok'; return { ok: true };
}
const server = http.createServer(async (req, res) => {
  try {
    let rel = decodeURIComponent(new URL(req.url, 'http://x').pathname); reqs.push(rel);
    if (rel === '/__fs') { let b = ''; for await (const c of req) b += c; res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(await fsOp(JSON.parse(b)))); return; }
    if (rel === '/__blank') { res.writeHead(200, { 'content-type': MIME['.html'] }); res.end('<!doctype html><title>blank</title>'); return; }
    if (rel.startsWith('/__sdk/')) { res.writeHead(200, { 'content-type': MIME['.js'] }); res.end(SDK[rel.slice(7)] || ''); return; }
    if (rel.endsWith('/')) rel += 'index.html';
    const full = path.resolve(ROOT, rel.replace(/^\/+/, ''));
    if (!full.startsWith(ROOT + path.sep) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) { res.writeHead(404); res.end(); return; }
    let body = fs.readFileSync(full);
    if (rel === '/shared/cloud.js') { const s = String(body), t = s.replace("'https://www.gstatic.com/firebasejs/10.4.0/'", "'/__sdk/'"); if (s === t) throw new Error('cloud.js 的 SDK 網址找不到'); body = t; }
    res.writeHead(200, { 'content-type': MIME[path.extname(full)] || 'application/octet-stream', 'cache-control': 'no-store' }); res.end(body);
  } catch (e) { res.writeHead(500); res.end(String(e.message)); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + server.address().port;
const br = await launchChrome();

const results = []; let failures = 0;
async function check(name, fn) { try { await fn(); results.push(['PASS', name]); } catch (e) { failures++; results.push(['FAIL', name, String(e.message || e)]); } }
const assert = (ok, msg) => { if (!ok) throw new Error(msg); };
const A = { uid: 'UID_A', displayName: '甲' }, B = { uid: 'UID_B', displayName: '乙' };
const PRE = (dev) => `window.__dev=${JSON.stringify(dev)};window.__toasts=[];window.__timers=0;(function(){var st=window.setTimeout;window.setTimeout=function(fn,ms){window.__timers++;var a=[].slice.call(arguments,2);return st.apply(window,[fn,ms>=4000?ms/20:ms].concat(a));};` +
  `new MutationObserver(function(ms){ms.forEach(function(m){[].forEach.call(m.addedNodes,function(n){if(n.nodeType===1&&n.classList&&n.classList.contains('toast'))window.__toasts.push(n.textContent);});});}).observe(document,{subtree:true,childList:true});})();`;
async function device(dev, w = 1280, h = 800, touch = false) { const p = await br.newPage(); await p.setViewport(w, h, { mobile: w < 500, hasTouch: touch }); await p.send('Page.addScriptToEvaluateOnNewDocument', { source: PRE(dev) }); return p; }
async function open(p, unit, user, hash = '') {
  if (user !== undefined) { await p.goto(base + '/__blank', { timeoutMs: 60000 }); await p.evalFn((u) => { if (u) localStorage.setItem('__fb_user', JSON.stringify(u)); else localStorage.removeItem('__fb_user'); }, user); }
  await p.goto(base + '/' + unit + '/' + hash, { timeoutMs: 60000 });
  await p.waitFor(() => !!(window.VR && window.VR.Store && window.VR.Store.ready), 30000); await sleep(1200);
}
const state = (p) => p.evalFn(() => { const d = document.getElementById('syncDot'), b = document.getElementById('syncBtn'); return { txt: document.getElementById('syncTxt').textContent, s: d.dataset.s, h: Math.round(b.getBoundingClientRect().height), look: getComputedStyle(d).backgroundColor + getComputedStyle(d).borderTopColor }; });
const toasts = (p) => p.evalFn(() => window.__toasts.splice(0));
const review = (p, k) => p.evalFn((k) => { const VR = window.VR, s = VR.Store.u(k), now = Date.now(); s.fsrs = { lastReview: now, due: now + 3 * 864e5, stability: 5, difficulty: 5, reps: (s.fsrs ? s.fsrs.reps : 0) + 1, lapses: 0 }; VR.Store.save(); }, k);
const hide = (p) => p.evalFn(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' }); });
const cloud = (uid, mod) => { const d = db[`users/${uid}/progress/${mod}`]; return d && d.state ? JSON.parse(d.state) : null; };
const prog = (from) => log.slice(from).filter((o) => /progress/.test(o.path));
const errs = (p) => { const t = p.getTelemetry(); return [...t.consoleErrors.map((e) => e.text), ...t.exceptions.map((e) => e.text || JSON.stringify(e))].filter((x) => !/fonts\.g|favicon|Failed to load resource/i.test(x)); };

try {
  const p = await device('D1', 390, 844, true);
  await open(p, 'repro', null);
  const ks = await p.evalFn(() => window.VR.STUDY_UNITS.slice(0, 8));
  const seen = {};

  await check('同步狀態：未登入 → 已同步 → 尚未上傳 → 已同步，按鈕高度 ≥ 44、點一下有說明', async () => {
    seen.local = await state(p);
    await p.evalFn(() => document.getElementById('syncBtn').click()); await sleep(100);
    assert((await toasts(p)).some((x) => /只存在這台裝置/.test(x)), '未登入時點一下要有說明');
    await p.evalFn((u) => window.__fbAuth.set(u), A); await sleep(1200);
    seen.ok = await state(p);
    await review(p, ks[0]); await sleep(100); seen.pend = await state(p);
    await sleep(2200); const back = await state(p);
    assert(seen.local.txt === '未登入' && seen.ok.txt === '已同步' && seen.pend.txt === '尚未上傳' && back.txt === '已同步', JSON.stringify([seen.local.txt, seen.ok.txt, seen.pend.txt, back.txt]));
    assert(seen.pend.s === 'ok', 'data-s 在「尚未上傳」時要維持 ok（runtime/app.js 用它判斷是否已登入同步）');
    assert(seen.local.h >= 44, '按鈕高度 ' + seen.local.h);
    assert(cloud('UID_A', 'repro').units[ks[0]], '作答要傳到雲端');
  });
  await check('B5-16 只存了不會上雲的東西（圖譜看到哪一張）：不讀也不寫雲端', async () => {
    const n = log.length;
    await p.evalFn(() => { window.VR.Store.mem.prefs.lastAtlas = 'x/y'; window.VR.Store.save(); }); await sleep(2200);
    assert(prog(n).length === 0, '雲端操作 ' + JSON.stringify(prog(n))); assert((await state(p)).txt === '已同步', '狀態不該變');
  });
  await check('同步失敗：狀態變「同步失敗」、提示一次（連續失敗不重複），恢復後自動補傳', async () => {
    ctl.fail = 99; await toasts(p);
    await review(p, ks[1]); await hide(p); await sleep(600);
    seen.err = await state(p); const t1 = await toasts(p);
    await review(p, ks[1]); await hide(p); await sleep(600); const t2 = await toasts(p);
    assert(seen.err.txt === '同步失敗' && t1.some((x) => /雲端同步失敗/.test(x)) && !t2.some((x) => /雲端同步失敗/.test(x)), JSON.stringify([seen.err.txt, t1, t2]));
    ctl.fail = 0; await sleep(4000);
    assert((await state(p)).txt === '已同步' && cloud('UID_A', 'repro').units[ks[1]], '恢復後要補傳');
  });
  await check('b7 N2 雲端內容和本機一樣、只有單元的鍵順序不同（另一台建立單元的先後不同）：重開頁不寫雲端', async () => {
    const d = db['users/UID_A/progress/repro'], c = JSON.parse(d.state), ks0 = Object.keys(c.units);
    assert(ks0.length >= 2, '雲端要有 2 個以上的單元才看得出順序：' + ks0.length);
    c.units = Object.fromEntries(Object.entries(c.units).reverse()); d.state = JSON.stringify(c); ver['users/UID_A/progress/repro']++;
    const n = log.length;
    await open(p, 'repro'); await sleep(800);
    assert(prog(n).some((o) => o.op === 'get') && !prog(n).some((o) => o.op === 'set'), '雲端操作 ' + JSON.stringify(prog(n).map((o) => o.op)));
    assert((await state(p)).txt === '已同步', '狀態 ' + (await state(p)).txt);
  });
  await check('B5-01 換帳號：甲在生殖有紀錄，乙先開沒有紀錄的禽類也不能把整台裝置歸給乙', async () => {
    const n = log.length;
    await open(p, 'avian', B);
    seen.other = await state(p);
    assert(seen.other.txt === '另一帳號', '禽類頁狀態 ' + seen.other.txt);
    assert(await p.evalFn(() => JSON.parse(localStorage.getItem('hub_owner_uid'))) === 'UID_A', '歸屬不能被改成乙');
    await open(p, 'repro');
    assert((await state(p)).txt === '另一帳號' && !cloud('UID_B', 'repro') && !prog(n).some((o) => o.op === 'set'), '甲的紀錄不能寫進乙的雲端：' + JSON.stringify(prog(n)));
    assert(new Set([seen.local, seen.ok, seen.pend, seen.err, seen.other].map((x) => x.look)).size === 5, '五種狀態的圓點外觀要互不相同');
  });
  await check('B5-13 兩台同時同步（都讀到舊的雲端再各自寫回）：雲端兩邊的新紀錄都在', async () => {
    const q = await device('D2'), r = await device('D3');
    await open(q, 'repro', A); await open(r, 'repro', A);
    ctl.delaySet = 800; const n = log.length;
    await review(q, ks[2]); await review(r, ks[3]);
    await Promise.all([hide(q), hide(r)]); await sleep(3500); ctl.delaySet = 0;
    const c = cloud('UID_A', 'repro');
    assert(c.units[ks[2]] && c.units[ks[3]], '雲端少了一邊：' + prog(n).map((o) => o.dev + ':' + o.op + ':' + o.res).join(' → '));
    assert(prog(n).some((o) => o.res === 'aborted'), '這個情境應該有一次寫入因版本不同被退回重做');
    await q.close(); await r.close();
  });
  await check('B5-09 打字到一半時併進別台的紀錄：輸入框內容與焦點保留，紀錄有併進來', async () => {
    const q = await device('D4');
    await open(q, 'repro', A, '#quiz');
    let found = false; // 找一題填空題（作答區的輸入框，整頁重畫會被清掉）
    for (let i = 0; i < 120 && !found; i++) { found = await q.evalFn(() => !!document.getElementById('clozeIn')); if (!found) { await q.evalFn(() => { const b = document.querySelector('[data-qnav="1"]'); b && b.click(); }); await sleep(40); } }
    assert(found, '找不到填空題');
    await q.evalFn(() => { const i = document.getElementById('clozeIn'); i.focus(); i.value = 'ductus def'; i.dispatchEvent(new Event('input', { bubbles: true })); });
    const c = cloud('UID_A', 'repro'); c.units[ks[5]] = { fsrs: { lastReview: Date.now(), due: Date.now() + 864e5, stability: 3, difficulty: 5, reps: 1, lapses: 0 }, wrong: 0, streak: 0, weak: false };
    db['users/UID_A/progress/repro'].state = JSON.stringify(c); ver['users/UID_A/progress/repro']++;
    await review(q, ks[4]); await hide(q); await sleep(1500);
    const s = await q.evalFn((k) => ({ val: (document.getElementById('clozeIn') || {}).value, focus: document.activeElement && document.activeElement.id, merged: !!window.VR.Store.mem.units[k] }), ks[5]);
    assert(s.merged && s.val === 'ductus def' && s.focus === 'clozeIn', JSON.stringify(s));
    // 沒在打字時照常整頁重畫（合併進來的紀錄馬上看得到）
    await q.evalFn(() => { document.activeElement.blur(); window.__renders = 0; const r = window.VR.render; window.VR.render = function () { window.__renders++; return r.apply(this, arguments); }; });
    const c2 = cloud('UID_A', 'repro'); c2.units[ks[7]] = c2.units[ks[5]]; db['users/UID_A/progress/repro'].state = JSON.stringify(c2); ver['users/UID_A/progress/repro']++;
    await review(q, ks[4]); await hide(q); await sleep(1500);
    assert(await q.evalFn((k) => !!window.VR.Store.mem.units[k] && window.__renders > 0, ks[7]), '沒在打字時要重畫');
    await q.close();
  });
  await check('B5-04 雲端紀錄有壞值：不卡住、壞值不進本機、頁面沒有錯誤', async () => {
    const q = await device('D5');
    const c = cloud('UID_A', 'repro'); c.units.bad1 = 5; c.units[ks[6]] = null; c.qwrong = { q1: null, q2: 'x', q3: { n: 1, ts: Date.now() } }; c.sessions = [null, { id: 'x' }]; c.prefs = 'p';
    db['users/UID_A/progress/repro'].state = JSON.stringify(c); ver['users/UID_A/progress/repro']++;
    const n = log.length;
    await open(q, 'repro', A); await sleep(800);
    const m = await q.evalFn(() => { const m = window.VR.Store.mem; return { bad: 'bad1' in m.units, qw: Object.keys(m.qwrong), sess: m.sessions.length, npd: m.prefs.newPerDay }; });
    assert(!m.bad && m.qw.join() === 'q3' && m.sess === 0 && m.npd > 0, JSON.stringify(m));
    assert((await state(q)).txt === '已同步' && prog(n).some((o) => o.op === 'set' && o.res === 'ok'), '同步要完成並把乾淨的結果寫回');
    assert(!('bad1' in cloud('UID_A', 'repro').units), '寫回雲端的也不能有壞值');
    await q.evalFn(() => { location.hash = '#mistakes'; }); await sleep(500);
    assert(errs(q).length === 0, '頁面錯誤：' + errs(q).slice(0, 2).join(' | '));
    await q.close();
  });
  await check('B5-19 上鎖的單元頁：不載入雲端／解密／筆記模組，也不輪詢', async () => {
    const q = await device('D6'); const n = reqs.length;
    await q.goto(base + '/muscle/?lock=1', { timeoutMs: 60000 }); await sleep(2000);
    assert(await q.evalFn(() => !!document.querySelector('[data-testid="locked-page"]')), '要顯示上鎖畫面');
    const t0 = await q.evalFn(() => window.__timers); await sleep(2000); const t1 = await q.evalFn(() => window.__timers);
    const extra = reqs.slice(n).filter((r) => /__sdk|cloud\.js|imgcrypt|notes-sync|quicknotes/.test(r));
    assert(t1 === t0 && extra.length === 0, `新計時器 ${t1 - t0} 個、多載入 ${JSON.stringify(extra)}`);
    await q.close();
  });
  await p.close();
} finally { await br.close(); server.closeAllConnections && server.closeAllConnections(); server.close(); }
for (const r of results) console.log(r.join('  '));
console.log(`\n${results.length - failures}/${results.length} 通過`);
process.exit(failures ? 1 : 0);
