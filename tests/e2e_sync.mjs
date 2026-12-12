// 單元頁雲端同步 E2E（shared/sync.js＋cloud.js）。Firebase 換成本機的假模組（記憶體裡的假 Firestore，transaction 用版本號做樂觀鎖），
// 所以驗的是同步流程本身；真實 Firestore／Google 登入這裡測不到。sync.js 的 20 秒延遲縮成 1 秒。
// 用法：CHROME_PATH=… node tests/e2e_sync.mjs（ONLY=K-S09,S08 只跑名稱開頭符合的幾條）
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
const db = {}, ver = {}, log = [], reqs = [], ctl = { fail: 0, delaySet: 0, delayGet: 0, failList: 0 };
const stamp = (x) => x && typeof x === 'object' ? (x.__ts ? Date.now() : Object.fromEntries(Object.entries(x).map(([k, v]) => [k, stamp(v)]))) : x;
async function fsOp(q) {
  const rec = { dev: q.dev, op: q.op, path: q.path }; log.push(rec);
  if (q.op === 'set' && ctl.delaySet) await sleep(ctl.delaySet);
  if (q.op === 'get' && ctl.delayGet && /progress/.test(q.path)) await sleep(ctl.delayGet);
  if (ctl.fail > 0) { ctl.fail--; rec.res = 'unavailable'; return { error: 'unavailable' }; }
  if (q.op === 'list' && /^corrections\//.test(q.path) && ctl.failList > 0) { ctl.failList--; rec.res = 'unavailable'; return { error: 'unavailable' }; } // 只讓「讀全部校正」失敗（管理員重傳校正前的那次讀取）
  if (!/^corrections\//.test(q.path) && !(q.op === 'get' && q.path === 'admins/' + q.uid) && (!q.uid || !q.path.startsWith('users/' + q.uid))) { rec.res = 'denied'; return { error: 'permission-denied' }; } // 只能讀寫自己的（和查自己是不是管理員）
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
async function check(name, fn) { if (process.env.ONLY && !process.env.ONLY.split(',').some((x) => name.startsWith(x))) return; try { await fn(); results.push(['PASS', name]); } catch (e) { failures++; results.push(['FAIL', name, String(e.message || e)]); } } // ONLY=K-S09,B8-03 只跑這幾條
const assert = (ok, msg) => { if (!ok) throw new Error(msg); };
const A = { uid: 'UID_A', displayName: '甲' }, B = { uid: 'UID_B', displayName: '乙' }, C = { uid: 'UID_C', displayName: '丙（管理員）' };
const PRE = (dev) => `window.__dev=${JSON.stringify(dev)};window.__toasts=[];window.__timers=0;(function(){var st=window.setTimeout;window.setTimeout=function(fn,ms){window.__timers++;var a=[].slice.call(arguments,2);return st.apply(window,[fn,ms>=4000?ms/20:ms].concat(a));};` +
  `new MutationObserver(function(ms){ms.forEach(function(m){[].forEach.call(m.addedNodes,function(n){if(n.nodeType===1&&n.classList&&n.classList.contains('toast'))window.__toasts.push(n.textContent);});});}).observe(document,{subtree:true,childList:true});})();`;
async function device(dev, w = 1280, h = 800, touch = false, extra = '') { const p = await br.newPage(); await p.setViewport(w, h, { mobile: w < 500, hasTouch: touch }); await p.send('Page.addScriptToEvaluateOnNewDocument', { source: PRE(dev) + extra }); return p; }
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
    const q = await device('D6', 1280, 800, false, "window.HUB_FORCE_LOCK = ['muscle'];"); const n = reqs.length; // 清單已空：本機模擬時指定鎖肌肉
    await q.goto(base + '/muscle/?lock=1', { timeoutMs: 60000 }); await sleep(2000);
    assert(await q.evalFn(() => !!document.querySelector('[data-testid="locked-page"]')), '要顯示上鎖畫面');
    const t0 = await q.evalFn(() => window.__timers); await sleep(2000); const t1 = await q.evalFn(() => window.__timers);
    const extra = reqs.slice(n).filter((r) => /__sdk|cloud\.js|imgcrypt|notes-sync|quicknotes/.test(r));
    assert(t1 === t0 && extra.length === 0, `新計時器 ${t1 - t0} 個、多載入 ${JSON.stringify(extra)}`);
    await q.close();
  });
  await p.close();

  // ---- b9 變異測試補的斷言（K-S09、S11、CL2、S05、S10；S08、S12：原本這些變異改了也沒有測試會失敗）＋ b8 B8-03 ----
  const k = await device('D9'); await open(k, 'repro', A); await sleep(800);
  const kk = await k.evalFn(() => window.VR.STUDY_UNITS.slice(10, 14));
  const putUnit = (k, t) => { const c = cloud('UID_A', 'repro'); c.units[k] = { fsrs: { lastReview: t, due: t + 3 * 864e5, stability: 5, difficulty: 5, reps: 1, lapses: 0 }, wrong: 0, streak: 0, weak: false }; const d = db['users/UID_A/progress/repro']; d.state = JSON.stringify(c); d.updatedAt = Date.now(); ver['users/UID_A/progress/repro']++; };
  await check('K-S09 同步失敗後沒有任何新作答：也要自己重試成功', async () => {
    assert((await state(k)).txt === '已同步', '起始狀態 ' + (await state(k)).txt);
    ctl.fail = 1; await review(k, kk[1]); await sleep(1600);
    const e = await state(k); assert(e.txt === '同步失敗', '應先失敗，實際 ' + e.txt);
    await sleep(4500); const s = await state(k);
    assert(s.txt === '已同步' && cloud('UID_A', 'repro').units[kk[1]], '沒有自動重試：' + s.txt);
  });
  await check('K-S11 重新開頁面、雲端和本機一樣：只讀不寫', async () => {
    await sleep(1500); const n = log.length;
    await k.reload({ timeoutMs: 60000 }); await k.waitFor(() => !!(window.VR && window.VR.Store && window.VR.Store.ready), 30000); await sleep(2000);
    assert((await state(k)).txt === '已同步', '狀態 ' + (await state(k)).txt);
    const ops = prog(n); assert(ops.some((o) => o.op === 'get') && !ops.some((o) => o.op === 'set'), JSON.stringify(ops));
  });
  await check('K-CL2 改了每日新單元：雲端那份帶 npdTs', async () => {
    const t = await k.evalFn(() => { const m = window.VR.Store.mem; m.prefs.newPerDay = 30; m.prefs.npdTs = Date.now(); window.VR.Store.save(); return m.prefs.npdTs; });
    await hide(k); await sleep(1500);
    const c = cloud('UID_A', 'repro'); assert(c.prefs && c.prefs.npdTs === t, JSON.stringify(c.prefs));
  });
  await k.close();
  await check('K-S05 雲端紀錄的值型別對但內容壞（qwrong.n 非數字、it 裡 null／constructor）：合併後經 normalize 丟掉', async () => {
    const q = await device('D5b'); const now = Date.now();
    const c = cloud('UID_A', 'repro'); c.qwrong = Object.assign({}, c.qwrong, { q4: { n: 'abc', ts: now } }); c.sessions = [{ id: 's1', k: 'quiz', m: 'drill', sc: '', t0: now - 10, t1: now, n: 2, ok: 0, it: [null, { q: 'constructor' }] }];
    db['users/UID_A/progress/repro'].state = JSON.stringify(c); ver['users/UID_A/progress/repro']++;
    await open(q, 'repro', A); await sleep(800);
    const m = await q.evalFn(() => { const m = window.VR.Store.mem; return { q4: 'q4' in m.qwrong, it: m.sessions.map((s) => s.it.length) }; });
    assert(!m.q4 && m.it.join() === '0', JSON.stringify(m)); await q.close();
  });
  await check('K-S10 舊歸屬是甲、但整台裝置沒有任何學習紀錄：乙登入直接歸給乙並同步', async () => {
    const q = await device('D7');
    await q.goto(base + '/__blank', { timeoutMs: 60000 }); await q.evalFn((u) => { localStorage.setItem('__fb_user', JSON.stringify(u)); localStorage.setItem('hub_owner_uid', JSON.stringify('UID_A')); }, B);
    await q.goto(base + '/avian/', { timeoutMs: 60000 }); await q.waitFor(() => !!(window.VR && window.VR.Store && window.VR.Store.ready), 30000); await sleep(1500);
    const s = await state(q), o = await q.evalFn(() => JSON.parse(localStorage.getItem('hub_owner_uid')));
    assert(s.txt === '已同步' && o === 'UID_B', JSON.stringify([s.txt, o])); await q.close();
  });
  await check('S08 這台時鐘慢 10 分鐘：別台剛寫的正常紀錄不被當成未來的時間（合併的「現在」取雲端寫入時間）', async () => {
    const t = Date.now() - 1000; putUnit(kk[3], t);
    const q = await device('D10', 1280, 800, false, 'Date.now=(function(n){return function(){return n()-600000;};})(Date.now);');
    await open(q, 'repro', A); await sleep(800);
    const lr = await q.evalFn((k) => { const u = window.VR.Store.mem.units[k]; return u && u.fsrs ? u.fsrs.lastReview : null; }, kk[3]);
    assert(lr === t, '別台的複習時間被改成這台的「現在」：' + lr + ' vs ' + t); await q.close();
  });
  await check('S12 同步途中換帳號（transaction 讀雲端時切到乙）：甲的雲端紀錄不併進來、也不寫', async () => {
    const q = await device('D11'); await open(q, 'repro', A); await sleep(800);
    await review(q, kk[0]); await hide(q); await sleep(1500);
    putUnit(kk[2], Date.now() - 2000);
    ctl.delayGet = 1500; const n = log.length;
    await review(q, kk[1]); await hide(q); await sleep(300);
    await q.evalFn((u) => window.__fbAuth.set(u), B); await sleep(3000); ctl.delayGet = 0;
    const merged = await q.evalFn((k) => !!window.VR.Store.mem.units[k], kk[2]);
    const sets = log.slice(n).filter((o) => o.dev === 'D11' && o.op === 'set' && /progress/.test(o.path));
    assert(!merged && sets.length === 0, JSON.stringify({ merged, sets })); await q.close();
  });
  // b8 B8-03＋b15 N15-02（X1 時鐘慢、X2 時鐘快、X3 雲端沒有 updatedAt）：重傳離線校正不看時鐘，看雲端那份是不是還是「這台改之前看到的那一版」
  const ASK = 'window.__ans=[];window.__asks=[];window.confirm=function(m){window.__asks.push(m);return !!window.__ans.shift();};';
  const fixDev = async (dev, clock, user) => {
    db['admins/UID_C'] = { at: 1 };
    const q = await device(dev, 1280, 800, false, ASK + (clock ? `Date.now=(function(n){return function(){return n()+(${clock});};})(Date.now);` : ''));
    await open(q, 'repro', user); await sleep(600);
    const info = await q.evalFn((i) => { const D = window.VR_DATA; let n = 0; for (const f of Object.keys(D.figs)) for (const v of D.figs[f].views) if (v.marks.length && n++ === i) return { key: f + '|' + v.id, u: v.marks[0].u, name: (D.figs[f].short || D.figs[f].title) + '：' + v.label }; return null; }, +dev.slice(1) % 5);
    const at = 'corrections/repro/views/' + info.key.replace(/[\/|]/g, '~'), mk = (x) => [{ u: info.u, box: [x, x, 5, 5] }];
    return { q, info, at, mk, cloudBox: () => (db[at] ? JSON.parse(db[at].marks)[0].box[0] : null), other: (x, extra) => { db[at] = Object.assign({ key: info.key, marks: JSON.stringify(mk(x)), by: 'other' }, extra); },
      save: async (x) => { await q.evalFn((k, m) => window.HubFix.save(k, m), info.key, x === null ? null : mk(x)); await sleep(300); },
      login: async (ans) => { await toasts(q); await q.evalFn((a) => { window.__ans = a; window.__asks = []; }, ans || []); await q.evalFn((u) => window.__fbAuth.set(u), C); await sleep(1500); return { asks: await q.evalFn(() => window.__asks), ts: await toasts(q), pend: await q.evalFn(() => window.HubFix.pending().length), box: await q.evalFn((k) => { const [f, v] = k.split('|'); return window.VR_DATA.figs[f].views.find((x) => x.id === v).marks[0].box[0]; }, info.key) }; },
      logout: async () => { await q.evalFn(() => window.__fbAuth.set(null)); await sleep(300); } };
  };
  await check('B8-03 X1 時鐘慢 3 分鐘的管理員：線上存 v1、離線再改 v2，登入後 v2 要傳上去（不可被當成「別台較新」丟掉），不用問', async () => {
    const d = await fixDev('D12', -180000, C);
    await d.save(11); await sleep(500); assert(d.cloudBox() === 11, '線上存 v1 沒到雲端：' + d.cloudBox());
    await d.logout(); await d.save(33);
    const r = await d.login();
    assert(d.cloudBox() === 33 && r.pend === 0 && r.box === 33 && !r.asks.length, JSON.stringify({ cloud: d.cloudBox(), r }));
    await d.q.close();
  });
  await check('B8-03 X2/X3 時鐘快 3 分鐘、雲端那份沒有 updatedAt：別台改過就不蓋、也不丟這台的，問管理員；三種選擇都照做，提示不列內部 key', async () => {
    const d = await fixDev('D13', 180000, null), n0 = () => log.filter((o) => o.path === d.at && o.op !== 'get').length;
    await d.save(12); d.other(52, { updatedAt: Date.now() + 60000 }); // 別台 1 分鐘後存的（這台時鐘快 3 分鐘：比時間會以為這台較新）
    let w = n0(), r = await d.login([false, false]); // 兩個都取消＝先留著
    assert(d.cloudBox() === 52 && n0() === w, '別台的校正被蓋掉：' + d.cloudBox());
    assert(r.pend === 1 && r.box === 12, '這台離線存的要留著（pending、畫面）：' + JSON.stringify(r));
    assert(r.asks.length === 2 && r.asks.every((x) => x.includes(d.info.name)) && /改用雲端/.test(r.asks[0]) && /蓋過雲端/.test(r.asks[1]), '要問管理員，並講出是哪張圖：' + JSON.stringify(r.asks));
    assert(r.ts.some((x) => /別台也改過的校正 1 筆.*兩邊都留著 1 筆/.test(x)), '要提示：' + JSON.stringify(r.ts));
    assert(!r.asks.concat(r.ts).some((x) => x.includes(d.info.key) || x.includes(d.info.key.split('|')[0])), '提示不可列內部 key：' + JSON.stringify(r.asks.concat(r.ts)));
    await d.logout(); r = await d.login([true]); // 改用雲端的
    assert(d.cloudBox() === 52 && r.pend === 0 && r.box === 52 && r.asks.length === 1 && r.ts.some((x) => /改用雲端的 1 筆/.test(x)), '選雲端：' + JSON.stringify({ cloud: d.cloudBox(), r }));
    await d.logout(); await d.save(13); d.other(53); // X3：別台那份沒有 updatedAt
    r = await d.login([false, true]); // 用這台的蓋過雲端
    assert(d.cloudBox() === 13 && r.pend === 0 && r.box === 13 && r.ts.some((x) => /用這台的蓋過雲端 1 筆/.test(x)), '選這台：' + JSON.stringify({ cloud: d.cloudBox(), r }));
    await d.logout(); await d.save(14); delete db[d.at]; // 別台把這張圖還原了（雲端那份刪掉）：也算別台改過
    r = await d.login([false, false]);
    assert(!(d.at in db) && r.pend === 1 && r.asks.length === 2, '別台還原後不可以直接傳回去：' + JSON.stringify({ has: d.at in db, r }));
    await d.q.close();
  });
  await check('B8-03 雲端沒被別台動過才直接重傳；讀不到雲端這次不傳（b15 B803-noRemote）；雲端已經是這一份就不再寫', async () => {
    const d = await fixDev('D14', 0, C), sets = () => log.filter((o) => o.path === d.at && o.op !== 'get').length;
    await d.save(21); await sleep(500); await d.logout(); await d.save(22);
    ctl.failList = 1; let n = sets(), r = await d.login();
    assert(ctl.failList === 0 && d.cloudBox() === 21 && sets() === n && r.pend === 1 && !r.asks.length, '讀不到雲端時不可以傳：' + JSON.stringify({ cloud: d.cloudBox(), sets: sets() - n, r }));
    await d.logout(); r = await d.login();
    assert(d.cloudBox() === 22 && r.pend === 0 && !r.asks.length && !r.ts.some((x) => /別台/.test(x)), '雲端沒人動過要重傳、不用問：' + JSON.stringify({ cloud: d.cloudBox(), r }));
    await d.logout(); await d.save(23); d.other(23); n = sets(); // 上次其實有傳到（或別台存了一模一樣的）
    r = await d.login();
    assert(r.pend === 0 && sets() === n && !r.asks.length, '雲端已經是這一份：' + JSON.stringify({ sets: sets() - n, r }));
    await d.q.close();
  });
  await check('b19 NEW-S1/S4 線上存檔也比 base：分頁開著期間別台改過同一張圖就不蓋、要問；選「兩邊都留著」後同分頁再存仍要問；連續存兩次後面那次也要傳上去', async () => {
    const d = await fixDev('D15', 0, C), q = d.q, asks = () => q.evalFn(() => window.__asks.splice(0)), ans = (a) => q.evalFn((a) => { window.__ans = a; }, a);
    await toasts(q); await d.save(11); await sleep(500);
    let a = await asks(), ts = await toasts(q);
    assert(d.cloudBox() === 11 && !a.length && ts.includes('校正已存到雲端'), '沒人動過要直接存：' + JSON.stringify({ cloud: d.cloudBox(), a, ts }));
    d.other(52); // 這個分頁開著的期間，別台存了同一張圖
    await ans([false, false]); await d.save(12); await sleep(500);
    a = await asks(); ts = await toasts(q);
    assert(d.cloudBox() === 52, 'S1 別台的校正被線上存檔直接蓋掉：' + d.cloudBox());
    assert(a.length === 2 && a.every((x) => x.includes(d.info.name)) && /改用雲端/.test(a[0]) && /蓋過雲端/.test(a[1]) && ts.some((x) => /兩邊都留著 1 筆/.test(x)) && !ts.includes('校正已存到雲端'), '要問、不可以說存到雲端了：' + JSON.stringify({ a, ts }));
    await ans([false, false]); await d.save(13); await sleep(500);
    a = await asks();
    assert(d.cloudBox() === 52 && a.length === 2 && (await q.evalFn(() => window.HubFix.pending().length)) === 1, 'S4 選「兩邊都留著」後同分頁再存：不可以不問就蓋：' + JSON.stringify({ cloud: d.cloudBox(), a }));
    await ans([false, true]); await d.save(14); await sleep(500);
    assert(d.cloudBox() === 14 && (await asks()).length === 2 && (await q.evalFn(() => window.HubFix.pending().length)) === 0, '選這台的要蓋過：' + d.cloudBox());
    ctl.delaySet = 800; await toasts(q); // 第一次還在寫雲端時又存了一次
    await d.save(15); await d.save(16); await sleep(3000); ctl.delaySet = 0;
    a = await asks(); ts = await toasts(q);
    assert(d.cloudBox() === 16 && !a.length && (await q.evalFn(() => window.HubFix.pending().length)) === 0, '連續存兩次：後面那次要傳上去、不用問：' + JSON.stringify({ cloud: d.cloudBox(), a, ts }));
    await d.logout(); await toasts(q); await d.save(17); ts = await toasts(q);
    assert(d.cloudBox() === 16 && ts.some((x) => /還沒以管理員登入/.test(x)), '沒登入：只存在這台並說明：' + JSON.stringify(ts));
    assert(!errs(q).length, errs(q).join('\n'));
    await q.close();
  });
  await check('b19 NEW-S3 舊版 pending（只記 1、沒有 base）：提示照實說是舊版留下的，不說成別台改過；再存一次升級成 { base }', async () => {
    const d = await fixDev('D16', 0, null), q = d.q;
    await q.evalFn((k, m) => { localStorage.setItem('hub_fix_repro', JSON.stringify({ [k]: m })); localStorage.setItem('hub_fix_pending_repro', JSON.stringify({ [k]: 1 })); }, d.info.key, d.mk(41));
    d.other(42);
    await open(q, 'repro');
    const r = await d.login([false, false]);
    assert(d.cloudBox() === 42 && r.asks.length === 2 && /舊版留下、沒上傳的校正/.test(r.asks[0]) && !/別台裝置/.test(r.asks[0]) && r.ts.some((x) => /舊版留下、沒上傳的校正 1 筆/.test(x)) && !r.ts.some((x) => /別台/.test(x)), JSON.stringify(r));
    await d.logout(); await d.save(43);
    const pend = await q.evalFn(() => JSON.parse(localStorage.getItem('hub_fix_pending_repro')));
    assert(JSON.stringify(Object.values(pend)) === JSON.stringify([{ base: d.mk(41), old: 1 }]), '再存要升級成 { base }：' + JSON.stringify(pend));
    await q.close();
  });
} finally { await br.close(); server.closeAllConnections && server.closeAllConnections(); server.close(); }
for (const r of results) console.log(r.join('  '));
console.log(`\n${results.length - failures}/${results.length} 通過`);
process.exit(failures ? 1 : 0);
