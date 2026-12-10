// 筆記區的資料安全測試（紅隊 b4 的 D1–D6 等）：離開頁面不丟字、兩個分頁、寫入失敗有回報、同步衝突留副本、
// 手寫清除可復原、壞掉的清單先備份、同步失敗自己重試、超過雲端上限的卡不擋其他卡、空白卡不留、標籤框。
// 雲端用假的 shared/cloud.js（容器連不到 Firebase）：遠端狀態放 window.__cloud，測試直接注入。
// 用法：node tests/e2e_notes_safety.mjs（本機 Chrome；其他路徑用 CHROME_PATH 環境變數）
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { startStaticServer, launchChrome, PageSession } from './cdp_helper.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let n = 0; const ok = name => { n++; console.log('PASS', name); };
const jsErrors = p => p.getTelemetry().exceptions.map(e => String(e.text || e.message || JSON.stringify(e)));

// 站台的影子：每個項目都是連回 repo 的符號連結，只有 shared/cloud.js 換成假的
// inc＝照真的 Firestore 增量查詢（cloud.js listNotes(uid, since) 只回 sAt 比 since 晚的卡）；預設 false＝不管 since 一律整包（舊案例直接改 remote、不蓋 sAt）。
// putNote 照 cloud.js 蓋上伺服器時間 sAt（整數微秒）；log＝每次 listNotes 的 [since, 回了幾張]、gets＝getNote 查過的 id
const STUB = `const S = window.__cloud = { user: null, remote: {}, puts: [], tries: [], lists: 0, failPut: false, listeners: new Set(), inc: false, clock: 1.7e15, log: [], gets: [] };
S.setUser = u => { S.user = u; S.listeners.forEach(f => f(u)); };
export function onUser(fn) { S.listeners.add(fn); Promise.resolve().then(() => fn(S.user)); return () => S.listeners.delete(fn); }
export async function signIn() { S.setUser({ uid: 'u1' }); }
export async function signOut() { S.setUser(null); }
export async function listNotes(uid, since) {
  if (!S.user || S.user.uid !== uid) return null; S.lists++;
  const all = JSON.parse(JSON.stringify(S.remote));
  if (S.inc && since != null) for (const k of Object.keys(all)) if (!(all[k].sAt > since)) delete all[k];
  S.log.push([since == null ? null : since, Object.keys(all).length]); return all;
}
export async function getNote(id, uid) { if (!S.user || S.user.uid !== uid) return null; S.gets.push(id); return S.remote[id] ? JSON.parse(JSON.stringify(S.remote[id])) : null; }
export async function putNote(id, d, uid) {
  S.tries.push([id, d.text ? d.text.length : 0]); // 每一次嘗試（含會被拒收的）
  if (!S.user || S.user.uid !== uid) return false;
  if (S.failPut) throw Object.assign(new Error('offline'), { code: 'unavailable' });
  if (/^__.*__$/.test(id)) throw Object.assign(new Error('reserved id'), { code: 'invalid-argument' }); // 同 Firestore：文件 id 不可以是 __…__
  if (d.text && d.text.length >= 100000 || d.ink && d.ink.length >= 900000) throw Object.assign(new Error('denied'), { code: 'permission-denied' }); // 同 firestore.rules
  S.puts.push(id); S.remote[id] = Object.assign(JSON.parse(JSON.stringify(d)), { sAt: S.clock += 1000 }); return true;
}
export function isReady() { return true; } export function takeRedirectError() { return null; }
export async function getProgress() { return null; } export async function syncProgress() { return null; } export function fingerprint() { return ""; } export async function putExamDate() { return false; }
export async function touchUser() {} export async function getCorrections() { return null; } export async function putCorrection() { return false; }
export async function isAdmin() { return false; } export async function getImageKey() { return null; }
`;
function shadowSite() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aq-notes-'));
  for (const f of fs.readdirSync(ROOT)) if (f !== 'shared' && f[0] !== '.') fs.symlinkSync(path.join(ROOT, f), path.join(dir, f));
  fs.mkdirSync(path.join(dir, 'shared'));
  for (const f of fs.readdirSync(path.join(ROOT, 'shared'))) if (f !== 'cloud.js') fs.symlinkSync(path.join(ROOT, 'shared', f), path.join(dir, 'shared', f));
  fs.writeFileSync(path.join(dir, 'shared', 'cloud.js'), STUB);
  return dir;
}
async function sameCtxPage(br, p) { // 同一個瀏覽器環境（共用 localStorage／IndexedDB）的第二個分頁
  const tgt = await br.client.send('Target.createTarget', { url: 'about:blank', browserContextId: p.browserContextId });
  const att = await br.client.send('Target.attachToTarget', { targetId: tgt.targetId, flatten: true });
  const s = new PageSession(br, br.client, p.browserContextId, tgt.targetId, att.sessionId); await s.init();
  s.close = () => br.client.send('Target.closeTarget', { targetId: tgt.targetId }); // 只關這個分頁（原本的 close 會連整個環境一起關）
  return s;
}
const type = (p, text) => p.send('Input.insertText', { text }); // 真的輸入（會觸發 input 事件）
const focusEnd = (p, sel) => p.evalJs(`(() => { const t = document.querySelector(${JSON.stringify(sel)}); t.focus(); t.setSelectionRange(t.value.length, t.value.length); })()`);
const stroke = (sel, id = 1) => `(() => { const c = document.querySelector(${JSON.stringify(sel)}), r = c.getBoundingClientRect();
  const ev = (t, x, y) => c.dispatchEvent(new PointerEvent(t, { pointerId: ${id}, pointerType: 'mouse', pressure: .5, clientX: r.left + x, clientY: r.top + y, bubbles: true, cancelable: true, isPrimary: true, button: 0, buttons: t === 'pointerup' ? 0 : 1 }));
  ev('pointerdown', 40, 40); for (let i = 1; i < 10; i++) ev('pointermove', 40 + i * 10, 40 + i * 4); ev('pointerup', 130, 76); })()`;
const body = (p, id) => p.evalJs(`HubNotes.getBody(${JSON.stringify(id)})`);
const saved = p => p.evalJs(`document.getElementById('edSaved').textContent`);
const toastTxt = p => p.evalJs(`document.querySelector('#toast.on') ? document.getElementById('toast').textContent : ''`);
const openCard = async (p, id) => { await p.evalJs(`document.querySelector('.card[data-id="${id}"] .card-open').click()`); await p.waitFor(`document.getElementById('ed').open && !document.getElementById('edText').readOnly`, 8000); await sleep(400); };
const T = 'repro~testis';

const dir = shadowSite();
const srv = await startStaticServer(dir), br = await launchChrome();
const U = srv.baseUrl;
try {
  // ---------- D1 離開頁面不丟字 ----------
  const p = await br.newPage(); await p.setViewport(1366, 900);
  await p.goto(U + '/notes/', { timeoutMs: 60000 }); await sleep(600);
  await p.evalJs(`HubNotes.add({ mod: 'repro', key: 'testis', en: 'Testis', zh: '睪丸', href: 'unit/testis' })`);
  await p.reload({ timeoutMs: 60000 }); await sleep(600);
  await openCard(p, T); await focusEnd(p, '#edText'); await type(p, '重新整理前 50ms 打的字'); await sleep(50);
  await p.reload({ timeoutMs: 60000 }); await sleep(700);
  assert.equal((await body(p, T)).text, '重新整理前 50ms 打的字');
  assert.equal(await p.evalJs(`HubNotes.get('${T}').hasText`), true);
  await openCard(p, T); await p.evalJs(stroke('#ink .ink-live')); await sleep(40);
  await p.reload({ timeoutMs: 60000 }); await sleep(700);
  const b1 = await body(p, T);
  assert.equal(b1.ink && b1.ink.s.length, 1, '畫一筆 40ms 後重新整理，筆畫還在'); assert.equal(b1.text, '重新整理前 50ms 打的字', '文字沒有被手寫那次存檔洗掉');
  await sleep(300);
  assert.equal(await p.evalJs(`localStorage.getItem('hub_notes_pending_v1')`), null, '暫存補寫回 IndexedDB 後清掉');
  ok('D1 筆記區：打字／手寫後馬上重新整理，內容還在，hasText 與內文一致');

  await p.goto(U + '/repro/#unit/testis', { timeoutMs: 60000 }); await p.waitFor(`!!(window.VR && VR.Store && VR.Store.ready)`, 30000); await sleep(800);
  await p.evalJs(`document.querySelector('.notes-link').click()`); await p.waitFor(`document.querySelector('.qn-text').value !== ''`, 8000);
  await focusEnd(p, '.qn-text'); await type(p, '＋臨時筆記離開前一句'); await sleep(80);
  await p.evalJs(`location.href = '../notes/'`); await p.waitFor(`location.pathname.endsWith('/notes/') && !!window.HubNotes`, 30000); await sleep(600);
  assert.equal((await body(p, T)).text, '重新整理前 50ms 打的字＋臨時筆記離開前一句');
  ok('D1 臨時筆記：打字 80ms 後換頁，最後一句還在');

  // ---------- D2 兩個分頁 ----------
  const q = await sameCtxPage(br, p);
  await q.goto(U + '/notes/', { timeoutMs: 60000 }); await sleep(600);
  await openCard(p, T); await openCard(q, T);
  await p.send('Page.bringToFront'); await focusEnd(p, '#edText'); await type(p, '｜A 分頁加的');
  await p.waitFor(`document.getElementById('edSaved').textContent === '已存在這台裝置'`, 8000);
  await q.send('Page.bringToFront');
  await q.waitFor(`document.getElementById('edText').value.endsWith('｜A 分頁加的')`, 8000);
  assert.equal(await saved(q), '已換成別的分頁或裝置剛存的內容');
  await focusEnd(q, '#edText'); await type(q, '｜B 分頁加的');
  await q.waitFor(`document.getElementById('edSaved').textContent === '已存在這台裝置'`, 8000);
  assert.match((await body(p, T)).text, /｜A 分頁加的｜B 分頁加的$/, '兩邊寫的都在');
  ok('D2 沒在打字的分頁換成另一個分頁剛存的內容，接著寫不會蓋掉對方');
  // 兩邊同時有沒存的字：後存的那邊不可以靜靜蓋掉先存的 → 先存的那一版另存副本
  await p.send('Page.bringToFront'); await p.waitFor(`document.getElementById('edText').value.endsWith('｜B 分頁加的')`, 8000);
  await q.evalJs(`(() => { const t = document.getElementById('edText'); t.value += '｜B 還沒存'; t.dispatchEvent(new Event('input')); })()`);
  await focusEnd(p, '#edText'); await type(p, '｜A 先存'); await p.waitFor(`document.getElementById('edSaved').textContent === '已存在這台裝置'`, 8000);
  await q.waitFor(`/^已存在這台裝置/.test(document.getElementById('edSaved').textContent)`, 8000); await sleep(300);
  const copies = await q.evalJs(`HubNotes.list().filter(m => /^c~conflict-/.test(m.id)).map(m => m.id)`);
  assert.equal(copies.length, 1, '留了一張衝突副本');
  assert.match((await body(q, copies[0])).text, /｜A 先存$/); assert.match((await body(q, T)).text, /｜B 還沒存$/);
  await q.evalJs(`document.getElementById('edClose').click()`); await sleep(300);
  await q.evalJs(`HubNotes.remove(${JSON.stringify(copies[0])})`); await sleep(100);
  ok('D2 兩個分頁都有沒存的字：先存的那一版另存成「衝突副本」卡');
  // 一個分頁刪卡：另一個分頁的編輯器關掉並說明
  await q.evalJs(`HubNotes.remove('${T}')`);
  await p.waitFor(`!document.getElementById('ed').open`, 8000);
  assert.match(await toastTxt(p), /被刪除了/);
  await q.evalJs(`HubNotes.restore('${T}')`); await sleep(300);
  assert.deepEqual(jsErrors(q), []);
  await q.close(); await p.send('Page.bringToFront');
  ok('D2 別的分頁刪了正開著的卡：編輯器關掉並提示');

  // ---------- D3 寫入失敗有回報 ----------
  await p.reload({ timeoutMs: 60000 }); await sleep(600);
  await openCard(p, T);
  await p.evalJs(`IDBObjectStore.prototype.put = function () { throw new DOMException('QuotaExceededError', 'QuotaExceededError'); }`);
  await focusEnd(p, '#edText'); await type(p, '｜資料庫寫不進去時打的'); await sleep(1300);
  assert.match(await saved(p), /^已暫存在這台裝置/, 'IndexedDB 寫不進去：不可以顯示「已存在這台裝置」');
  await p.reload({ timeoutMs: 60000 }); await sleep(800);
  assert.match((await body(p, T)).text, /｜資料庫寫不進去時打的$/, '暫存的內容重新整理後還在');
  await openCard(p, T);
  await p.evalJs(`(() => { const o = Storage.prototype.setItem; Storage.prototype.setItem = function (k) { if (/^hub_notes/.test(k)) throw new DOMException('full', 'QuotaExceededError'); return o.apply(this, arguments); }; window.__unfull = () => { Storage.prototype.setItem = o; }; })()`);
  await focusEnd(p, '#edText'); await type(p, '｜清單寫不進去時打的'); await sleep(1300);
  assert.match(await saved(p), /^沒存到：這台裝置的儲存空間滿了/); assert.match(await toastTxt(p), /沒存到/);
  await p.evalJs(`document.getElementById('edClose').click()`); await sleep(400);
  assert.equal(await p.evalJs(`document.getElementById('ed').open`), true, '存不進去時第一次按關閉先不關');
  assert.match(await toastTxt(p), /沒存到這台裝置/);
  await p.evalJs(`__unfull()`); await type(p, '。'); await p.waitFor(`document.getElementById('edSaved').textContent === '已存在這台裝置'`, 8000);
  await p.evalJs(`document.getElementById('edClose').click()`); await sleep(400);
  assert.equal(await p.evalJs(`document.getElementById('ed').open`), false);
  assert.match((await body(p, T)).text, /｜清單寫不進去時打的。$/);
  assert.equal(await p.evalJs(`HubNotes.list().filter(m => /^c~conflict-/.test(m.id)).length`), 0, '自己前一次存的不會被當成別人改的');
  ok('D3 IndexedDB／localStorage 寫不進去：狀態文字與提示講沒存到，存不進去先不關編輯器');

  // ---------- D5 手寫「清除」可復原（關掉再開也行）----------
  await openCard(p, T);
  assert.equal(await p.evalJs(`document.querySelector('#ink [data-act="clear"]').disabled`), false);
  await p.evalJs(`document.querySelector('#ink [data-act="clear"]').click()`); await sleep(100);
  assert.equal(await p.evalJs(`document.querySelector('#ink [data-act="clear"]').textContent`), '再按一次清除');
  await p.evalJs(`document.querySelector('#ink [data-act="clear"]').click()`); await sleep(1000);
  await p.evalJs(`document.getElementById('edClose').click()`); await sleep(400);
  assert.equal((await body(p, T)).ink, null);
  await p.reload({ timeoutMs: 60000 }); await sleep(600); await openCard(p, T);
  assert.equal(await p.evalJs(`document.querySelector('#ink [data-act="undo"]').disabled`), false, '清除後關掉、重新整理再打開，「復原」還能按');
  await p.evalJs(`document.querySelector('#ink [data-act="undo"]').click()`); await sleep(1000);
  assert.equal((await body(p, T)).ink.s.length, 1);
  await p.evalJs(`document.getElementById('edClose').click()`); await sleep(300);
  ok('D5 手寫清除後關掉再打開，按「復原」筆畫回來');

  // ---------- I5 空白卡不留、I6 標籤框 ----------
  const cards0 = await p.evalJs(`HubNotes.list().length`);
  await p.evalJs(`document.getElementById('addBtn').click()`); await sleep(300);
  await p.evalJs(`document.querySelector('[data-free]').click()`); await sleep(500);
  await p.pressKey('Escape'); await sleep(400);
  assert.equal(await p.evalJs(`HubNotes.list().length`), cards0, '開了空白卡沒寫就關：不留「（未命名）」');
  await openCard(p, T);
  await p.evalJs(`window.__w = 0; (() => { const o = Storage.prototype.setItem; Storage.prototype.setItem = function (k) { if (k === 'hub_notes_v1') window.__w++; return o.apply(this, arguments); }; })()`);
  await p.evalJs(`document.getElementById('edTagIn').focus()`); await type(p, '考前'); await p.pressKey('Enter'); await sleep(200);
  assert.deepEqual(await p.evalJs(`[HubNotes.get('${T}').tags, window.__w, document.activeElement.id, document.getElementById('edTagIn').value]`), [['考前'], 1, 'edTagIn', ''], 'Enter 一次只寫一次、焦點留在標籤框');
  await type(p, '還沒送出'); await p.evalJs(`document.querySelector('[data-untag="考前"]').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true })); document.querySelector('[data-untag="考前"]').click()`); await sleep(200);
  assert.deepEqual(await p.evalJs(`[HubNotes.get('${T}').tags, document.getElementById('edTagIn').value]`), [[], '還沒送出'], '框裡有字時按 ×：標籤拿掉、框裡的字不會被加成標籤');
  await p.evalJs(`document.getElementById('edTagIn').value = ''; document.getElementById('edClose').click()`); await sleep(300);
  ok('I5／I6 空白卡不留；標籤 Enter 只寫一次、× 有效');

  // ---------- D6 壞掉的清單 ----------
  const raw = (await p.evalJs(`localStorage.getItem('hub_notes_v1')`)).slice(0, -1); // 少一個 }
  await p.evalJs(`localStorage.setItem('hub_notes_v1', ${JSON.stringify(raw)})`);
  await p.reload({ timeoutMs: 60000 }); await sleep(700);
  assert.match(await toastTxt(p), /原始資料已另存一份備份/);
  await p.evalJs(`HubNotes.add({ en: 'After corrupt' })`);
  const bk = await p.evalJs(`Object.keys(localStorage).filter(k => /^hub_notes_v1_corrupt_/.test(k)).map(k => localStorage.getItem(k))`);
  assert.deepEqual(bk, [raw], '寫入新卡後，壞掉的原字串原封不動留著');
  assert.equal((await body(p, T)).text.length > 0, true, 'IndexedDB 的內文沒有被動到');
  await p.evalJs(`localStorage.setItem('hub_notes_v1', ${JSON.stringify(raw + '}')}); Object.keys(localStorage).filter(k => /corrupt/.test(k)).forEach(k => localStorage.removeItem(k))`);
  await p.reload({ timeoutMs: 60000 }); await sleep(600);
  assert.ok(await p.evalJs(`!!HubNotes.get('${T}')`), '把備份放回去就救得回來');
  assert.deepEqual(jsErrors(p), []);
  ok('D6 壞 JSON：畫面有講、原字串先備份、之後寫入不蓋掉');

  // ---------- D4 同步：兩邊都改過不靜靜蓋掉（假雲端）----------
  const mine = (await body(p, T)).text;
  await p.evalJs(`__cloud.remote['${T}'] = { mod: 'repro', key: 'testis', en: 'Testis', zh: '睪丸', href: 'unit/testis', tags: ['別台'], text: '另一台後來寫的', ink: '', createdAt: 1, updatedAt: Date.now() + 60000, deleted: false, hasText: true, hasInk: false }`);
  await p.evalJs(`__cloud.setUser({ uid: 'u1' })`);
  await p.waitFor(`document.getElementById('sync').dataset.s === 'ok'`, 15000);
  assert.match(await toastTxt(p), /另存成「衝突副本」卡/);
  assert.equal((await body(p, T)).text, '另一台後來寫的');
  const cc = await p.evalJs(`HubNotes.list().filter(m => /^c~conflict-/.test(m.id)).map(m => [m.id, m.zh, m.tags])`);
  assert.equal(cc.length, 1); assert.match(cc[0][1], /（衝突副本）$/); assert.ok(cc[0][2].includes('衝突副本'));
  const cb = await body(p, cc[0][0]);
  assert.equal(cb.text, mine, '本機沒同步過的打字在副本裡'); assert.equal(cb.ink.s.length, 1, '手寫也在');
  await p.waitFor(`!!__cloud.remote[${JSON.stringify(cc[0][0])}]`, 15000);
  assert.equal(await p.evalJs(`__cloud.remote[${JSON.stringify(cc[0][0])}].text`), mine, '副本也同步上雲端');
  ok('D4 本機未同步的修改遇到較新的雲端版本：本機那版另存衝突副本並提示');
  // 反方向：本機較新要推上去，但雲端那份在上次同步後被別台改過
  await p.waitFor(`HubNotes.dirtyCount() === 0`, 15000);
  await p.evalJs(`__cloud.setUser(null)`); await sleep(100);
  await p.evalJs(`HubNotes.putBody('${T}', { text: '這台離線又改了', ink: null })`); await sleep(200);
  await p.evalJs(`(() => { const d = __cloud.remote['${T}']; d.text = '別台在這之間寫的'; d.updatedAt += 0.5; })()`); // 比上次同步的那版新、比這台剛改的舊
  await p.evalJs(`__cloud.setUser({ uid: 'u1' })`); await p.waitFor(`__cloud.remote['${T}'].text === '這台離線又改了'`, 15000);
  const texts = await p.evalJs(`Promise.all(HubNotes.list().filter(m => /^c~conflict-/.test(m.id)).map(m => HubNotes.getBody(m.id).then(b => b.text)))`);
  assert.ok(texts.includes('別台在這之間寫的'), '會被蓋掉的雲端那版留成副本：' + JSON.stringify(texts));
  // 雲端是刪除、本機有沒同步的內容：留本機
  await p.waitFor(`HubNotes.dirtyCount() === 0`, 15000);
  await p.evalJs(`__cloud.setUser(null)`); await sleep(100);
  await p.evalJs(`HubNotes.putBody('${T}', { text: '離線改的重要內容', ink: null })`); await sleep(200);
  await p.evalJs(`__cloud.remote['${T}'] = { mod: 'repro', key: 'testis', deleted: true, createdAt: 1, updatedAt: Date.now() + 9000000 }`);
  await p.evalJs(`__cloud.setUser({ uid: 'u1' })`); await p.waitFor(`__cloud.remote['${T}'].text === '離線改的重要內容'`, 15000);
  assert.ok(await p.evalJs(`!!HubNotes.get('${T}')`)); assert.match(await toastTxt(p), /在別台被刪除，但這台有還沒同步的內容/);
  ok('D4 反方向（雲端被別台改過／刪除）也不會靜靜不見');

  // ---------- I2 失敗後自己重試、I3 超過上限 ----------
  await p.waitFor(`HubNotes.dirtyCount() === 0 && document.getElementById('sync').dataset.s === 'ok'`, 15000);
  await p.evalJs(`__cloud.failPut = true; HubNotes.update('${T}', { tags: ['重試'] })`);
  await p.waitFor(`document.getElementById('sync').dataset.s === 'err'`, 15000);
  assert.equal(await p.evalJs(`document.getElementById('syncTxt').textContent`), '同步失敗，會自動重試');
  await p.evalJs(`__cloud.failPut = false`);
  await p.waitFor(`document.getElementById('sync').dataset.s === 'ok' && __cloud.remote['${T}'].tags.includes('重試')`, 20000); // 沒有人按，8 秒後自己重試
  ok('I2 同步失敗後不用按就會自己重試');
  // b9 Y06：網路恢復（online 事件）就馬上重試，不用等 8 秒的重試計時
  await p.evalJs(`__cloud.failPut = true; HubNotes.update('${T}', { tags: ['重試', '上線'] })`);
  await p.waitFor(`document.getElementById('sync').dataset.s === 'err'`, 15000);
  await p.evalJs(`__cloud.failPut = false; dispatchEvent(new Event('online'))`);
  await p.waitFor(`document.getElementById('sync').dataset.s === 'ok' && __cloud.remote['${T}'].tags.includes('上線')`, 3000);
  ok('Y06 網路恢復（online）後 1 秒內補同步');
  // b9 Y05：雲端較新的卡寫不進這台（applyRemoteAll 失敗）要報錯，不可以當成同步好了
  await p.evalJs(`(() => { const d = __cloud.remote['${T}']; d.text = 'Y05 雲端較新'; d.updatedAt = HubNotes.items()['${T}'].updatedAt + 1000; window.__ara = HubNotes.applyRemoteAll; HubNotes.applyRemoteAll = async () => false; document.getElementById('sync').click(); })()`);
  await p.waitFor(`document.getElementById('sync').dataset.s === 'err'`, 8000);
  assert.match(await p.evalJs(`document.getElementById('sync').title`), /雲端的筆記寫不進這台裝置/);
  await p.evalJs(`HubNotes.applyRemoteAll = window.__ara; document.getElementById('sync').click()`);
  await p.waitFor(`document.getElementById('sync').dataset.s === 'ok'`, 8000);
  assert.equal((await body(p, T)).text, 'Y05 雲端較新');
  ok('Y05 雲端的卡寫不進這台：狀態是「同步失敗」並說原因，修好後補拉');
  await p.evalJs(`(async () => { await HubNotes.putBody('${T}', { text: '字'.repeat(100001), ink: null }); const o = HubNotes.add({ mod: 'repro', key: 'ovary', en: 'Ovary', zh: '卵巢' }); await HubNotes.putBody(o, { text: '後面的小卡', ink: null }); })()`);
  await p.waitFor(`document.getElementById('sync').dataset.s === 'big'`, 15000);
  assert.equal(await p.evalJs(`document.getElementById('syncTxt').textContent`), '有卡片存不上雲端（太大或被拒收）');
  assert.match(await p.evalJs(`document.getElementById('sync').title`), /「Testis」打字超過 10 萬字/);
  assert.equal(await p.evalJs(`__cloud.remote['repro~ovary'].text`), '後面的小卡', '太大的卡不擋其他卡');
  assert.equal(await p.evalJs(`__cloud.tries.some(x => x[0] === '${T}' && x[1] > 100000)`), false, 'b9 Y02：超過上限的卡先擋下，不送出去讓雲端拒收');
  await openCard(p, T);
  assert.match(await saved(p), /打字超過 10 萬字，這張卡不會同步到雲端（仍存在這台裝置）/, '編輯器裡也講');
  await p.evalJs(`(() => { const t = document.getElementById('edText'); t.value = '字'.repeat(85000); t.dispatchEvent(new Event('input')); })()`);
  await p.waitFor(`/已用雲端上限的 85%/.test(document.getElementById('edSaved').textContent)`, 8000);
  await p.evalJs(`document.getElementById('edClose').click()`);
  await p.waitFor(`document.getElementById('sync').dataset.s === 'ok' && __cloud.remote['${T}'].text.length === 85000`, 20000);
  assert.deepEqual(jsErrors(p), []);
  ok('I3 超過雲端上限：同步狀態與編輯器都講得出是哪張、為什麼；快到上限先提醒；其他卡照常同步');
  // b19 NEW-I2：一張卡寫不上雲端（不是權限、也不是網路，例如舊資料留下 Firestore 保留的 __…__ id）：記下這張、其他卡照常同步，狀態說是哪張
  await p.evalJs(`(async () => { const r = HubNotes.add({ mod: '__r', key: 'x__', en: 'Reserved' }); await HubNotes.putBody(r, { text: '保留 id', ink: null }); const o = HubNotes.add({ mod: 'repro', key: 'uterus', en: 'Uterus', zh: '子宮' }); await HubNotes.putBody(o, { text: '後面的正常卡', ink: null }); })()`);
  await p.waitFor(`document.getElementById('sync').dataset.s === 'big' && !!__cloud.remote['repro~uterus']`, 15000);
  assert.equal(await p.evalJs(`__cloud.remote['repro~uterus'].text`), '後面的正常卡', '寫不上的那張不可以擋住後面的卡');
  assert.match(await p.evalJs(`document.getElementById('sync').title`), /「Reserved」寫不上雲端（invalid-argument）/);
  const tries = await p.evalJs(`__cloud.tries.filter(x => x[0] === '__r~x__').length`);
  await p.evalJs(`dispatchEvent(new Event('online'))`); await sleep(1500);
  assert.equal(await p.evalJs(`__cloud.tries.filter(x => x[0] === '__r~x__').length`), tries, '同一版不重送（stuck）');
  assert.deepEqual(jsErrors(p), []);
  ok('NEW-I2 單張卡寫入失敗（非權限、非網路）：記成 stuck、其他卡照常同步，狀態說是哪張卡');
  await p.close();

  // ---------- 手機：同步狀態看得到字、提示上的「復原」按得到 ----------
  const m = await br.newPage(); await m.setViewport(390, 844, { mobile: true, hasTouch: true });
  await m.goto(U + '/notes/', { timeoutMs: 60000 }); await sleep(600);
  const pill = await m.evalJs(`(() => { const s = document.getElementById('syncShort'), r = document.getElementById('sync').getBoundingClientRect(); return [s.textContent, getComputedStyle(s).display !== 'none', Math.round(r.width) >= 44, Math.round(r.height) >= 44]; })()`);
  assert.deepEqual(pill, ['登入', true, true, true], '手機的同步鈕有字（T3）');
  await m.evalJs(`HubNotes.add({ en: 'Del me', zh: '' })`); await m.reload({ timeoutMs: 60000 }); await sleep(600);
  await m.evalJs(`document.querySelector('.card-open').click()`); await sleep(600);
  await m.evalJs(`document.getElementById('edDel').click()`); await sleep(700); await m.evalJs(`document.getElementById('edDel').click()`); await sleep(500);
  const ub = await m.evalJs(`(() => { const b = document.querySelector('#toast.on button'); if (!b) return null; const r = b.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return [b.textContent, Math.round(r.width) >= 44, Math.round(r.height) >= 44, hit === b, r.right <= innerWidth]; })()`);
  assert.deepEqual(ub, ['復原', true, true, true, true], '「復原」≥44px、點得到、在畫面內');
  assert.equal(await m.evalJs(`document.documentElement.scrollWidth > innerWidth`), false);
  assert.deepEqual(jsErrors(m), []);
  await m.close();
  ok('手機：同步鈕有短字、刪除提示上的「復原」≥44px 且點得到');
  // ---------- 單元頁的臨時筆記：上限提示（b10 #2、b15 QN-noTips／QN-noLimOnOpen）、附加到筆記卡也要講（b15 N15-01）、看得到筆記同步的問題（b10 #2 後半） ----------
  const qp = await br.newPage(); await qp.setViewport(1366, 900);
  await qp.goto(U + '/repro/#unit/testis', { timeoutMs: 60000 }); await qp.waitFor(`!!(window.VR && VR.Store && VR.Store.ready && document.querySelector('.notes-link'))`, 30000); await sleep(800);
  await qp.evalJs(`(() => { window.__t = []; const t0 = VR.toast; VR.toast = (m, ms) => { window.__t.push(m); return t0(m, ms); }; })()`);
  const qToasts = () => qp.evalJs(`window.__t.splice(0)`), qSaved = () => qp.evalJs(`document.querySelector('.qn-saved').textContent`);
  const setText = (v) => qp.evalFn((v) => { const t = document.querySelector('.qn-text'); t.value = v; t.dispatchEvent(new Event('input', { bubbles: true })); }, v);
  await qp.evalJs(`document.querySelector('.notes-link').click()`); await qp.waitFor(`document.querySelector('.qn-cur b') && /Testis/.test(document.querySelector('.qn-cur b').textContent) && !document.querySelector('.qn-text').readOnly`, 8000); await sleep(600);
  await setText('字'.repeat(85000)); await qp.waitFor(`/已用雲端上限的 85%/.test(document.querySelector('.qn-saved').textContent)`, 8000);
  let tt = await qToasts(); assert.equal(tt.filter((x) => /已用雲端上限的 85%/.test(x)).length, 1, '快到上限提醒一次：' + JSON.stringify(tt).slice(0, 200));
  await setText('字'.repeat(100500)); await qp.waitFor(`/不會同步到雲端/.test(document.querySelector('.qn-saved').textContent)`, 8000);
  tt = await qToasts(); assert.equal(tt.filter((x) => /打字超過 10 萬字，這張卡不會同步到雲端/.test(x)).length, 1, '超過上限要跳提示：' + JSON.stringify(tt).slice(0, 200));
  await setText('字'.repeat(100501)); await sleep(1500);
  assert.equal((await qToasts()).filter((x) => /不會同步到雲端/.test(x)).length, 0, '同一級只提醒一次');
  await qp.evalJs(`document.querySelector('.qn-x').click()`); await qp.waitFor(`document.querySelector('.qn').hidden`, 8000);
  await qp.evalJs(`document.querySelector('.qn-saved').textContent = ''`); // b19 QN-noLimOnOpen：清掉上一次留下的字，才驗得到「打開時」有重新講
  await qp.evalJs(`document.querySelector('.notes-link').click()`); await qp.waitFor(`/不會同步到雲端/.test(document.querySelector('.qn-saved').textContent)`, 8000);
  ok('b10 #2 臨時筆記：快到／超過雲端上限各提醒一次，重新打開這張卡狀態列就講');
  // 刷題草稿「加到筆記卡」：加完之後超過上限 → 提示要講是哪張、為什麼；換題自動收進隨手記也一樣
  await qp.evalJs(`(async () => { const N = HubNotes, m = N.get('${T}'); await N.putBody('${T}', { text: 'y'.repeat(99950), ink: null }, { base: m.bv });
    const sid = N.add({ id: 'c~quick-repro', mod: 'repro', en: 'Quick notes', zh: '隨手記', tags: ['臨時'] }); await N.putBody('c~quick-repro', { text: 'z'.repeat(99990), ink: null }, { base: N.get('c~quick-repro').bv });
    window.__qq = { id: 'qA', stem: 'Which structure?', units: ['testis'], mentions: [], answered: true }; VR.quizQ = () => window.__qq; dispatchEvent(new CustomEvent('vr-quizq', { detail: { id: 'qA' } })); })()`);
  await qp.waitFor(`!document.querySelector('.qn-to').hidden && /加到 1 張筆記卡/.test(document.querySelector('.qn-send').textContent)`, 8000); await sleep(300); await qToasts();
  await setText('my long note '.repeat(10)); await sleep(1100);
  await qp.evalJs(`document.querySelector('.qn-send').click()`); await qp.waitFor(`window.__t.some((x) => /已加到 1 張筆記卡/.test(x))`, 8000);
  tt = await qToasts();
  assert.ok(tt.some((x) => /已加到 1 張筆記卡；Testis：打字超過 10 萬字，這張卡不會同步到雲端/.test(x)), '附加後超過上限要講：' + JSON.stringify(tt));
  assert.match(await qp.evalJs(`document.querySelector('.qn-done').textContent`), /Testis：打字超過 10 萬字/, '面板上也留著');
  assert.ok((await body(qp, T)).text.length > 100000, '內容有加進去（本機照存）');
  await setText('second question note'); await sleep(1100);
  await qp.evalJs(`(() => { window.__qq = { id: 'qB', stem: 'Next?', units: [], mentions: [], answered: false }; dispatchEvent(new CustomEvent('vr-quizq', { detail: { id: 'qB' } })); })()`);
  await qp.waitFor(`window.__t.some((x) => /已收進「隨手記」/.test(x))`, 8000);
  tt = await qToasts();
  assert.ok(tt.some((x) => /已收進「隨手記」；隨手記：打字超過 10 萬字，這張卡不會同步到雲端/.test(x)), '自動收進隨手記後超過上限也要講：' + JSON.stringify(tt));
  ok('b15 N15-01 刷題草稿加到筆記卡／換題收進隨手記：加完超過雲端上限會講是哪張、為什麼');
  // 筆記同步的問題在單元頁也看得到：有卡存不上雲端 → 面板上那一行＋提示；同步失敗 → 換成失敗的說法；恢復後那一行消失
  const syncLine = () => qp.evalJs(`(() => { const e = document.querySelector('.qn-sync'); return e.hidden ? '' : e.textContent; })()`);
  assert.equal(await syncLine(), '', '沒登入時不顯示');
  await qp.evalJs(`__cloud.setUser({ uid: 'u1' })`);
  await qp.waitFor(`!document.querySelector('.qn-sync').hidden && /有筆記卡存不上雲端/.test(document.querySelector('.qn-sync').textContent)`, 15000);
  assert.match(await syncLine(), /有筆記卡存不上雲端（太大或被拒收）（.*「Testis」打字超過 10 萬字/);
  assert.ok((await qToasts()).some((x) => /有筆記卡存不上雲端/.test(x)), '面板開著時跳一次提示');
  await qp.evalJs(`__cloud.failPut = true; HubNotes.add({ mod: 'repro', key: 'ovary', en: 'Ovary', zh: '卵巢' }); HubNotes.putBody('repro~ovary', { text: '小卡', ink: null })`);
  await qp.waitFor(`/筆記同步失敗，會自動重試/.test(document.querySelector('.qn-sync').textContent)`, 20000);
  assert.ok((await qToasts()).some((x) => /筆記同步失敗/.test(x)), '同步失敗要提示');
  // b19 QN-busyClears：自動重試中（busy）那一行不先清掉、重試又失敗也不再跳一次提示
  await qp.evalJs(`(() => { window.__qs = []; window.__qhid = 0; addEventListener('hubnotes-sync', e => __qs.push(e.detail.state)); new MutationObserver(() => { if (document.querySelector('.qn-sync').hidden) __qhid++; }).observe(document.querySelector('.qn-sync'), { attributes: true, childList: true, characterData: true, subtree: true }); dispatchEvent(new Event('online')); })()`);
  await qp.waitFor(`__qs.join() === 'busy,err'`, 8000); await sleep(300);
  assert.equal(await qp.evalJs(`__qhid`), 0, '重試中不可以把那一行清掉');
  assert.equal((await qToasts()).filter((x) => /筆記同步失敗/.test(x)).length, 0, '重試又失敗不再跳提示');
  await qp.evalJs(`(async () => { __cloud.failPut = false; const N = HubNotes; for (const id of ['${T}', 'c~quick-repro']) await N.putBody(id, { text: '改短了', ink: null }, { base: N.get(id).bv }); dispatchEvent(new Event('online')); })()`);
  await qp.waitFor(`document.querySelector('.qn-sync').hidden && __cloud.remote['repro~ovary'] && __cloud.remote['${T}'].text === '改短了'`, 25000);
  assert.deepEqual(jsErrors(qp), []);
  ok('b10 #2 後半 單元頁的臨時筆記看得到筆記同步的問題：有卡太大、同步失敗各講一次，恢復後消失');
  await qp.close();
  // b19 QN-noLateState：臨時筆記（quicknotes.js）比筆記同步晚載入時，要補抓目前的同步狀態（載入前就失敗了也看得到那一行）
  const lp = await br.newPage(); await lp.setViewport(1366, 900);
  const held = []; const offHold = br.client.onSession(lp.sessionId, (mth, prm) => { if (mth === 'Fetch.requestPaused') held.push(prm.requestId); });
  await lp.send('Fetch.enable', { patterns: [{ urlPattern: '*quicknotes.js*' }] });
  await lp.goto(U + '/repro/#unit/testis', { timeoutMs: 60000 }); await lp.waitFor(`!!(window.VR && VR.Store && VR.Store.ready && window.__cloud && window.HubNotes)`, 30000);
  await lp.evalJs(`(async () => { window.__qs = []; addEventListener('hubnotes-sync', e => __qs.push(e.detail.state)); __cloud.failPut = true; const id = HubNotes.add({ mod: 'repro', key: 'ovary', en: 'Ovary', zh: '卵巢' }); await HubNotes.putBody(id, { text: '晚載入', ink: null }); __cloud.setUser({ uid: 'u1' }); })()`);
  await lp.waitFor(`__qs.includes('err')`, 15000);
  assert.equal(held.length, 1, 'quicknotes.js 要被攔住：' + held.length); assert.equal(await lp.evalJs(`!!document.querySelector('.qn-sync')`), false, '還沒載入');
  for (const requestId of held) await lp.send('Fetch.continueRequest', { requestId });
  await lp.send('Fetch.disable'); offHold();
  await lp.waitFor(`!!document.querySelector('.qn-sync') && !document.querySelector('.qn-sync').hidden && /筆記同步失敗/.test(document.querySelector('.qn-sync').textContent)`, 2500); // 要在 8 秒後的自動重試（會再發一次狀態）之前就看得到
  assert.deepEqual(jsErrors(lp), []);
  await lp.close();
  ok('b19 QN-noLateState 臨時筆記晚載入：補上載入前就已經是「同步失敗」的那一行');

  // ---------- b4 E2／b5 B5-17 增量同步：平常只下載上次之後別台寫過的卡；舊程式寫的（沒 sAt）靠每天整包補、推卡前也會看一眼 ----------
  const ip = await br.newPage(); await ip.setViewport(1366, 900);
  await ip.goto(U + '/notes/', { timeoutMs: 60000 }); await ip.waitFor(`!!(window.__cloud && window.HubNotes)`, 30000); await sleep(400);
  const syncOnce = async () => { const k = await ip.evalJs(`__cloud.lists`); await ip.evalJs(`document.getElementById('sync').click()`); await ip.waitFor(`__cloud.lists > ${k} && document.getElementById('sync').dataset.s === 'ok'`, 15000); await sleep(150); return ip.evalJs(`__cloud.log[__cloud.log.length - 1]`); };
  await ip.evalJs(`(async () => { __cloud.inc = true; const N = HubNotes;
    for (const [k, en] of [['testis', 'Testis'], ['ovary', 'Ovary']]) { const id = N.add({ mod: 'repro', key: k, en, zh: '' }); await N.putBody(id, { text: en + ' 的筆記', ink: null }); }
    __cloud.remote['repro~uterus'] = { mod: 'repro', key: 'uterus', en: 'Uterus', zh: '', href: '', tags: [], text: '舊程式寫的（沒 sAt）', ink: '', createdAt: 1, updatedAt: 1000, deleted: false, hasText: true, hasInk: false };
    __cloud.setUser({ uid: 'u1' }); })()`);
  await ip.waitFor(`document.getElementById('sync').dataset.s === 'ok' && __cloud.puts.length === 2`, 15000); await sleep(200);
  assert.deepEqual(await ip.evalJs(`__cloud.log[0]`), [null, 1], '第一次整包');
  assert.equal(await ip.evalJs(`HubNotes.get('repro~uterus').en`), 'Uterus', '沒 sAt 的舊卡第一次整包就拉下來');
  const c0 = await ip.evalJs(`HubNotes.cursor()`);
  assert.equal(c0.uid, 'u1'); assert.equal(c0.t, 0, '第一次讀到的卡都沒有 sAt：從 0 開始');
  assert.deepEqual(await syncOnce(), [0, 2], '第二次是增量：只讀到上一輪自己推上去的兩張');
  assert.deepEqual(await syncOnce(), [1.7e15 + 2000, 0], '之後沒有人寫：一張都不下載');
  await ip.evalJs(`__cloud.remote['repro~ovary'] = Object.assign({}, __cloud.remote['repro~ovary'], { text: '別台（新程式）改的', updatedAt: Date.now() + 5000, sAt: __cloud.clock += 1000 })`);
  assert.deepEqual(await syncOnce(), [1.7e15 + 2000, 1], '別台新程式寫的：增量讀到那一張');
  assert.equal((await body(ip, 'repro~ovary')).text, '別台（新程式）改的');
  await ip.evalJs(`(() => { const d = __cloud.remote['repro~testis']; d.text = '別台（舊程式）改的'; d.updatedAt = Date.now() + 9000; delete d.sAt; })()`);
  assert.deepEqual(await syncOnce(), [1.7e15 + 3000, 0], '舊程式寫的沒有 sAt：增量查不到');
  assert.equal((await body(ip, 'repro~testis')).text, 'Testis 的筆記');
  await ip.evalJs(`HubNotes.setCursor(Object.assign({}, HubNotes.cursor(), { full: Date.now() - 864e5 - 1000 }))`);
  assert.deepEqual(await syncOnce(), [null, 3], '距上次整包超過一天：整包一次');
  assert.equal((await body(ip, 'repro~testis')).text, '別台（舊程式）改的', '整包補上舊程式寫的');
  assert.ok(await ip.evalJs(`Date.now() - HubNotes.cursor().full < 60000`), '整包時間更新');
  // 這台改了一張、舊程式在別台也改了同一張（沒 sAt，增量看不到）：推之前 getNote 看一眼，雲端那版另存副本，不靜靜蓋掉
  await ip.evalJs(`(async () => { const d = __cloud.remote['repro~ovary']; d.text = '舊程式又改了'; d.updatedAt = HubNotes.items()['repro~ovary'].updatedAt + 0.5; delete d.sAt;
    await HubNotes.putBody('repro~ovary', { text: '這台也改了', ink: null }, { base: HubNotes.get('repro~ovary').bv }); })()`);
  await ip.waitFor(`__cloud.remote['repro~ovary'].text === '這台也改了'`, 15000); await sleep(300);
  assert.equal(await ip.evalJs(`__cloud.gets.includes('repro~ovary')`), true, '增量模式推卡前要 getNote');
  const incCopies = await ip.evalJs(`Promise.all(HubNotes.list().filter(m => /^c~conflict-/.test(m.id)).map(m => HubNotes.getBody(m.id).then(b => b.text)))`);
  assert.deepEqual(incCopies, ['舊程式又改了'], '舊程式改的那版另存成衝突副本：' + JSON.stringify(incCopies));
  assert.deepEqual(jsErrors(ip), []);
  await ip.close();
  ok('b4 E2 增量同步：第二次起只下載 sAt 較晚的卡、沒人寫就 0 張；舊程式寫的（沒 sAt）每天整包補上，推卡前 getNote 比對不靜靜蓋掉');
  console.log(n + ' passed');
} finally {
  await br.close(); await srv.close();
  fs.rmSync(dir, { recursive: true, force: true });
}
