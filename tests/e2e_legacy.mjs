// 舊站 legacy/bone-v10 的行為測試：node tests/e2e_legacy.mjs（CHROME_PATH 指向 Chrome）
// 容器連不到 gstatic：用 CDP Fetch 把 Firebase 三個模組換成本機假模組（登入、admins/{uid} 是否存在由測試控制），
// 驗證 b5 B5-03（管理員改讀 admins/{uid}、不看 email）與 b8 B8-01（首屏不載第三方 tesseract；OCR 動態載入鎖版本＋SRI）。
// 真的 Firebase 登入與規則＝環境無法實測。靜態守門另見 tests/legacy_test.py。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startStaticServer, launchChrome } from './cdp_helper.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const STUB = {
  'firebase-app.js': 'export const initializeApp = () => ({});',
  'firebase-auth.js': `const fb = window.__fb = window.__fb || {};
export function getAuth() { return (fb.auth = fb.auth || { currentUser: null }); }
export function onAuthStateChanged(a, cb) { fb.authCb = cb; }
export class GoogleAuthProvider {}
export async function signInWithPopup() {}
export async function signOut() { fb.auth.currentUser = null; await fb.authCb(null); }`,
  'firebase-firestore.js': `const fb = window.__fb = window.__fb || {};
fb.admins = []; fb.getDocCalls = []; fb.delay = 0; fb.fail = false;
export const getFirestore = () => ({});
export const collection = (db, ...p) => ({ path: p.join('/') });
export const collectionGroup = (db, id) => ({ path: '**/' + id });
export const doc = (db, ...p) => ({ path: p.join('/') });
export const query = (c) => c; export const where = () => ({});
export async function getDocs() { return { docs: [], size: 0, empty: true, forEach() {} }; }
export async function getDoc(ref) {
  fb.getDocCalls.push(ref.path);
  if (fb.delay) await new Promise((r) => setTimeout(r, fb.delay));
  if (fb.fail) throw new Error('permission-denied');
  const ex = fb.admins.includes(ref.path);
  return { exists: () => ex, data: () => (ex ? {} : undefined), id: ref.path.split('/').pop() };
}
export async function setDoc() {} export async function deleteDoc() {}
export const writeBatch = () => ({ set() {}, update() {}, delete() {}, commit: async () => {} });`,
};

let pass = 0, fail = 0;
async function check(name, fn) {
  try { const msg = await fn(); pass++; console.log('ok   ' + name + (msg ? '：' + msg : '')); }
  catch (e) { fail++; console.log('FAIL ' + name + '：' + (e && e.message || e)); }
}
const assert = (c, m) => { if (!c) throw new Error(m || 'assert'); };

const srv = await startStaticServer(ROOT), br = await launchChrome();
try {
  // ---- 1. Firebase 換成假模組：首屏、管理員判斷、OCR 載入 ----
  const cdn = []; // 打到 jsDelivr 的請求
  const JS = [{ name: 'Content-Type', value: 'text/javascript' }, { name: 'Access-Control-Allow-Origin', value: '*' }];
  async function openStubbed(htmlPatch) {
    const p = await br.newPage();
    const pats = [{ urlPattern: '*gstatic.com/firebasejs/*' }, { urlPattern: '*cdn.jsdelivr.net/*' }];
    if (htmlPatch) pats.push({ urlPattern: '*/legacy/bone-v10/index.html*' });
    await p.send('Fetch.enable', { patterns: pats });
    p.client.onSession(p.sessionId, (m, a) => {
    if (m !== 'Fetch.requestPaused') return;
    const u = a.request.url, f = u.split('/').pop();
    if (htmlPatch && u.includes('/legacy/bone-v10/index.html')) {
      const html = htmlPatch(fs.readFileSync(path.join(ROOT, 'legacy/bone-v10/index.html'), 'utf8'));
      p.send('Fetch.fulfillRequest', { requestId: a.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'text/html; charset=utf-8' }], body: Buffer.from(html).toString('base64') }).catch(() => {});
    } else if (u.includes('gstatic.com') && STUB[f]) {
      p.send('Fetch.fulfillRequest', { requestId: a.requestId, responseCode: 200, responseHeaders: JS, body: Buffer.from(STUB[f]).toString('base64') }).catch(() => {});
    } else if (u.includes('cdn.jsdelivr.net')) {
      cdn.push(u); // 回一份「被竄改」的內容：有 SRI 就該被擋下
      p.send('Fetch.fulfillRequest', { requestId: a.requestId, responseCode: 200, responseHeaders: JS, body: Buffer.from('window.Tesseract = { tampered: true };').toString('base64') }).catch(() => {});
    } else p.send('Fetch.failRequest', { requestId: a.requestId, errorReason: 'BlockedByClient' }).catch(() => {});
    });
    await p.setViewport(1440, 900);
    await p.goto(srv.baseUrl + '/legacy/bone-v10/index.html', { timeoutMs: 60000 });
    await p.waitFor('!!(window.__fb && window.__fb.authCb && window.checkIsAdmin)', 20000);
    return p;
  }
  let p = await openStubbed();
  let ev = (fn, ...a) => p.evalFn(fn, ...a);
  const login = (uid, email) => ev(async (uid, email) => { const u = { uid, email, displayName: '測試 ' + uid, photoURL: '' }; window.__fb.auth.currentUser = u; window.__fb.authCb(u); return true; }, uid, email);
  const state = () => ev(() => ({
    editorBtn: document.getElementById('nav-editor').style.display,
    otherBtns: [...document.querySelectorAll('.nav-btns button')].filter((b) => b.id !== 'nav-editor').map((b) => b.style.display),
    isAdmin: window.checkIsAdmin(window.__fb.auth.currentUser || { uid: 'x' }),
    calls: window.__fb.getDocCalls.slice(),
  }));

  await check('[首屏] 沒有載入任何 jsDelivr 腳本（tesseract 只在管理員開編輯器時才載）', async () => {
    await sleep(800); assert(cdn.length === 0, cdn.join(',')); return '請求 0 筆';
  });
  await check('[一般使用者] 不在 admins：編輯器入口隱藏、其他分頁照常顯示、查的是 admins/{自己的 uid}', async () => {
    await login('u-student', 'student@example.com'); await sleep(600);
    const s = await state();
    assert(s.editorBtn === 'none' && !s.isAdmin && s.otherBtns.length && s.otherBtns.every((d) => d === 'inline-block'), JSON.stringify(s));
    assert(s.calls.includes('admins/u-student') && s.calls.every((c) => !c.includes('@')), JSON.stringify(s.calls));
    return JSON.stringify(s);
  });
  await check('[一般使用者] 直接呼叫 switchMode("editor") 被擋（跳提示、回到測驗）', async () => {
    p.clearTelemetry();
    const active = await ev(() => { window.switchMode('editor'); return document.getElementById('mode-editor').classList.contains('active'); });
    const d = p.getTelemetry().dialogs;
    assert(!active && d.length === 1 && /僅限授權管理員/.test(d[0].message), JSON.stringify({ active, d }));
    return d[0].message.slice(0, 20) + '…';
  });
  await check('[管理員] admins/{uid} 存在（email 任意）：編輯器入口出現、checkIsAdmin 為真', async () => {
    await ev(() => { window.__fb.auth.currentUser = null; return window.__fb.authCb(null); });
    await ev(() => { window.__fb.admins = ['admins/u-admin']; });
    await login('u-admin', 'not-on-any-list@example.com'); await sleep(600);
    const s = await state();
    assert(s.editorBtn === 'inline-block' && s.isAdmin, JSON.stringify(s));
    return JSON.stringify({ editorBtn: s.editorBtn, isAdmin: s.isAdmin });
  });
  await check('[管理員] 開編輯器：OCR 不載浮動版本；沒填 SRI 就不載第三方腳本，有填則網址鎖版本且竄改內容被 SRI 擋下', async () => {
    p.clearTelemetry(); cdn.length = 0;
    const active = await ev(() => { window.switchMode('editor'); return document.getElementById('mode-editor').classList.contains('active'); });
    await sleep(2500);
    const r = await ev(() => ({ T: typeof window.Tesseract, badge: document.getElementById('ocr-status-badge').innerText, tags: [...document.querySelectorAll('script[src*="jsdelivr"]')].map((s) => ({ src: s.src, integrity: s.integrity, co: s.crossOrigin })) }));
    assert(active && p.getTelemetry().dialogs.length === 0, '編輯器沒打開');
    assert(cdn.every((u) => !/@\d+(\.\d+)?\//.test(u)), '浮動版本：' + cdn.join(','));
    assert(r.T === 'undefined' && /OCR/.test(r.badge), JSON.stringify(r));
    if (cdn.length) assert(r.tags.length === 1 && /^sha384-/.test(r.tags[0].integrity) && r.tags[0].co === 'anonymous' && /tesseract\.js@\d+\.\d+\.\d+\/dist\//.test(r.tags[0].src), JSON.stringify(r.tags));
    return cdn.length ? `載 ${cdn[0]}，竄改內容被擋，badge「${r.badge}」` : `TESS_SRI 未填：沒有請求 jsDelivr，badge「${r.badge}」`;
  });
  await check('[查詢中登出] admins 查詢還沒回來就登出：回來後不套用管理員', async () => {
    await ev(() => { window.switchMode('quiz'); window.__fb.auth.currentUser = null; return window.__fb.authCb(null); });
    await ev(() => { window.__fb.admins = ['admins/u-admin2']; window.__fb.delay = 700; });
    await login('u-admin2', 'a2@example.com'); await sleep(50);
    await ev(() => { window.__fb.auth.currentUser = null; return window.__fb.authCb(null); });
    await sleep(1200);
    const r = await ev(() => ({ isAdmin: window.checkIsAdmin({ uid: 'u-admin2' }), editorBtn: document.getElementById('nav-editor').style.display }));
    assert(!r.isAdmin && r.editorBtn !== 'inline-block', JSON.stringify(r));
    return JSON.stringify(r);
  });
  await check('[查詢中換帳號] 管理員查詢還沒回來就換成一般帳號：一般帳號看不到編輯器', async () => {
    await ev(() => { window.__fb.admins = ['admins/u-admin3']; window.__fb.delay = 700; });
    await login('u-admin3', 'a3@example.com'); await sleep(50);
    await ev(() => { window.__fb.delay = 0; });
    await login('u-student2', 's2@example.com');
    await sleep(1300);
    const s = await state();
    assert(!s.isAdmin && s.editorBtn === 'none', JSON.stringify(s));
    return JSON.stringify({ editorBtn: s.editorBtn, isAdmin: s.isAdmin });
  });
  await check('[查詢失敗] admins 讀取失敗（離線／權限）：當一般使用者，不丟例外', async () => {
    p.clearTelemetry();
    await ev(() => { window.__fb.auth.currentUser = null; window.__fb.authCb(null); window.__fb.admins = ['admins/u-admin4']; window.__fb.fail = true; });
    await login('u-admin4', 'a4@example.com'); await sleep(600);
    const s = await state(), ex = p.getTelemetry().exceptions;
    await ev(() => { window.__fb.fail = false; });
    assert(!s.isAdmin && s.editorBtn === 'none' && !ex.length, JSON.stringify({ s, ex }));
    return 'editorBtn=none';
  });
  await check('[整段] 假 Firebase 下沒有未捕捉例外', async () => {
    const ex = p.getTelemetry().exceptions; assert(!ex.length, JSON.stringify(ex.slice(0, 3))); return '0 個';
  });
  await p.close();

  // ---- 1b. 把 TESS_SRI 換成一個（不相符的）sha384 再開：驗證載入路徑本身——網址鎖確切版本、帶 integrity／crossorigin、被竄改的內容不執行 ----
  p = await openStubbed((h) => h.replace("const TESS_SRI = '';", "const TESS_SRI = 'sha384-" + 'A'.repeat(64) + "';"));
  ev = (fn, ...a) => p.evalFn(fn, ...a);
  await check('[SRI 路徑] 有 SRI 時：請求 tesseract.js@x.y.z、帶 integrity＋crossorigin，雜湊不符的內容不執行（window.Tesseract 不存在）', async () => {
    cdn.length = 0; p.clearTelemetry();
    await ev(() => { window.__fb.admins = ['admins/u-admin']; });
    await login('u-admin', 'x@example.com'); await sleep(600);
    await ev(() => { window.switchMode('editor'); });
    await sleep(2500);
    const r = await ev(() => ({ T: typeof window.Tesseract, badge: document.getElementById('ocr-status-badge').innerText, tags: [...document.querySelectorAll('script[src*="jsdelivr"]')].map((s) => ({ src: s.src, integrity: s.integrity, co: s.crossOrigin })) }));
    const sriErr = p.getTelemetry().consoleErrors.some((e) => /integrity/i.test(e.text));
    assert(cdn.length === 1 && /tesseract\.js@\d+\.\d+\.\d+\/dist\/tesseract\.min\.js$/.test(cdn[0]), 'cdn=' + cdn.join(','));
    assert(r.tags.length === 1 && /^sha384-/.test(r.tags[0].integrity) && r.tags[0].co === 'anonymous', JSON.stringify(r.tags));
    assert(r.T === 'undefined' && /OCR/.test(r.badge), JSON.stringify(r));
    return `${cdn[0].replace(/^https:\/\/cdn\.jsdelivr\.net\/npm\//, '')} 被 SRI 擋下${sriErr ? '（console 有 integrity 錯誤）' : ''}，badge「${r.badge}」`;
  });
  await p.close();

  // ---- 2. 真實環境：gstatic 連不到（容器 403），頁面本身不該丟例外 ----
  const q = await br.newPage();
  await q.setViewport(1440, 900);
  await q.goto(srv.baseUrl + '/legacy/bone-v10/index.html', { timeoutMs: 60000 });
  await sleep(3000);
  await check('[連不到 Firebase] 開舊站沒有未捕捉例外（Firebase 模組載入失敗屬環境）', async () => {
    const t = q.getTelemetry();
    assert(!t.exceptions.length && !t.localHttpErrors.length, JSON.stringify({ ex: t.exceptions.slice(0, 3), http: t.localHttpErrors.slice(0, 3) }));
    assert(!t.networkRequests.some((r) => r.url.includes('jsdelivr')), '首屏不該請求 jsDelivr');
    return `例外 0、本機 HTTP 錯誤 0、console 錯誤 ${t.consoleErrors.length} 筆（外部資源）`;
  });
  await q.close();
} finally {
  await br.close(); srv.close();
}
console.log(`\n${pass}/${pass + fail} 通過`);
process.exit(fail ? 1 : 0);
