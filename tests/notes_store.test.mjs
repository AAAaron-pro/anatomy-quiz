// shared/notes-store.js 的單元測試：卡片增刪改、墓碑、同步比對（新的贏），以及資料安全：
// 離開頁面的暫存、寫入失敗回報、壞 JSON 備份、刪除復原、兩邊都改過留衝突副本、別的分頁改動的通知、整批拉取只寫一次清單。
// 用法：node tests/notes_store.test.mjs（Node 沒有 IndexedDB，這裡用記憶體版代替；ctl.fail＝true 模擬寫不進去）
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

function fakeIDB(ctl) {
  const data = ctl.data || (ctl.data = new Map());
  const db = {
    objectStoreNames: { contains: () => true }, createObjectStore() {}, close() {},
    transaction() {
      const t = {}, ops = [];
      const st = {
        put: (v, k) => ops.push(() => data.set(k, JSON.parse(JSON.stringify(v)))),
        delete: k => ops.push(() => data.delete(k)),
        get: k => { const g = {}; ops.push(() => { g.result = data.has(k) ? JSON.parse(JSON.stringify(data.get(k))) : undefined; if (g.onsuccess) g.onsuccess(); }); return g; }
      };
      t.objectStore = () => st;
      setTimeout(() => { if (ctl.fail) { if (t.onabort) t.onabort(); return; } ops.forEach(f => f()); ctl.tx = (ctl.tx || 0) + 1; if (t.oncomplete) t.oncomplete(); }, 0);
      return t;
    }
  };
  return { open() { const req = { result: db }; setTimeout(() => req.onsuccess && req.onsuccess(), 0); return req; } };
}
// opt.store／opt.ctl 給了就沿用（模擬同一台裝置重新開頁面）；opt.quota＝這個鍵寫入時丟 QuotaExceededError
function load(pathname = '/anatomy-quiz/notes/', opt = {}) {
  const store = opt.store || {}, events = [], ctl = opt.ctl || {}, listeners = {}, writes = {};
  const win = {
    location: { pathname },
    localStorage: new Proxy({
      getItem: k => (k in store ? store[k] : null),
      setItem: (k, v) => { if (ctl.quota && ctl.quota(k, String(v))) throw new Error('QuotaExceededError'); store[k] = String(v); writes[k] = (writes[k] || 0) + 1; },
      removeItem: k => { delete store[k]; }
    }, { ownKeys: () => Object.keys(store), getOwnPropertyDescriptor: (t, k) => (k in store ? { enumerable: true, configurable: true, value: store[k] } : undefined) }),
    indexedDB: fakeIDB(ctl),
    addEventListener: (type, fn) => { (listeners[type] = listeners[type] || []).push(fn); }, dispatchEvent: e => events.push(e),
    CustomEvent: class { constructor(type, o) { this.type = type; this.detail = o && o.detail; } },
    setTimeout, clearTimeout, TextEncoder
  };
  win.window = win;
  vm.runInNewContext(fs.readFileSync(new URL('../shared/notes-store.js', import.meta.url), 'utf8'), win);
  return { N: win.HubNotes, store, events, ctl, writes, fire: (type, e) => (listeners[type] || []).forEach(fn => fn(e)) };
}
const tick = (ms = 5) => new Promise(r => setTimeout(r, ms));
const eq = (a, b) => assert.deepEqual(JSON.parse(JSON.stringify(a)), b); // vm 裡的陣列和這裡不是同一個 realm
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('PASS', name); };

await t('構造卡同一個構造只有一張；has／get／list', () => {
  const { N } = load();
  const a = N.add({ mod: 'repro', key: 'ductus-deferens', en: 'Ductus Deferens', zh: '輸精管', href: 'unit/ductus-deferens' });
  const b = N.add({ mod: 'repro', key: 'ductus-deferens', en: 'x', zh: 'y' });
  assert.equal(a, 'repro~ductus-deferens'); assert.equal(a, b);
  assert.equal(N.has('repro', 'ductus-deferens'), true);
  assert.equal(N.has('repro', 'nope'), false, 'has 一律回 true/false');
  assert.equal(N.list().length, 1); assert.equal(N.get(a).zh, '輸精管');
});
await t('自訂卡給亂數 id，不會互撞', () => {
  const { N } = load();
  const a = N.add({ en: 'A' }), b = N.add({ en: 'B' });
  assert.match(a, /^c~/); assert.notEqual(a, b); assert.equal(N.list().length, 2);
});
await t('標籤去掉 #、空白與重複，最多 20 個', () => {
  const { N } = load();
  const id = N.add({ mod: 'bone', key: 'acromion', en: 'Acromion', zh: '肩峰' });
  N.update(id, { tags: ['#考前', ' 考前 ', '', '易混'].concat(Array.from({ length: 30 }, (_, i) => 't' + i)) });
  const tags = N.get(id).tags;
  eq(tags.slice(0, 2), ['考前', '易混']); assert.equal(tags.length, 20);
  assert.ok(N.tags().some(x => x[0] === '考前' && x[1] === 1));
});
await t('每次修改 updatedAt 都會變大，並標記待同步', () => {
  const { N } = load();
  const id = N.add({ mod: 'bone', key: 'acromion', en: 'Acromion', zh: '肩峰' });
  const t0 = N.get(id).updatedAt;
  N.update(id, { zh: '肩峰突' }); N.update(id, { zh: '肩峰' });
  assert.ok(N.get(id).updatedAt > t0);
  assert.equal(N.dirtyCount(), 1);
});
await t('刪除留墓碑：清單看不到，但同步時會推上去讓別台也刪', async () => {
  const { N } = load();
  const id = N.add({ mod: 'bone', key: 'acromion', en: 'Acromion', zh: '肩峰' });
  await N.remove(id);
  assert.equal(N.list().length, 0); assert.equal(N.has('bone', 'acromion'), false);
  const d = await N.toDoc(id);
  assert.equal(d.deleted, true); assert.ok(d.updatedAt);
  eq(N.plan(N.items(), {}).push, [id]);
  // 墓碑之後再加回來，是新的一張（比墓碑新）
  N.add({ mod: 'bone', key: 'acromion', en: 'Acromion', zh: '肩峰' });
  assert.ok(N.get(id).updatedAt > d.updatedAt);
});
await t('同步比對：新的贏、一樣新不動', () => {
  const { N } = load();
  const p = N.plan({ a: { updatedAt: 5 }, b: { updatedAt: 9 }, c: { updatedAt: 3 }, d: { updatedAt: 4 } }, { a: { updatedAt: 7 }, b: { updatedAt: 2 }, c: { updatedAt: 3 }, e: { updatedAt: 1 } });
  eq(p.pull.sort(), ['a', 'e']);
  eq(p.push.sort(), ['b', 'd']);
});
await t('雲端文件寫進本機：一般卡與墓碑', async () => {
  const { N } = load();
  await N.applyRemoteAll([['repro~testis', { mod: 'repro', key: 'testis', en: 'Testis', zh: '睪丸', href: 'unit/testis', tags: ['考前'], text: 'hi', ink: JSON.stringify({ w: 1000, h: 700, s: [{ c: '#000', z: 6, t: 'p', p: [1, 2, 50] }] }), updatedAt: 10, createdAt: 9 }]]);
  const m = N.get('repro~testis');
  assert.equal(m.zh, '睪丸'); assert.equal(m.hasInk, true); assert.equal(m.hasText, true); assert.equal(m.dirty, undefined, '從雲端拿來的不用再推回去');
  await N.applyRemoteAll([['repro~testis', { mod: 'repro', key: 'testis', deleted: true, updatedAt: 11 }]]);
  assert.equal(N.get('repro~testis'), null);
});
await t('同步完成才算乾淨；上傳中又被改過就維持待同步', () => {
  const { N } = load();
  const id = N.add({ mod: 'bone', key: 'atlas', en: 'Atlas', zh: '寰椎' });
  const sent = N.get(id).updatedAt;
  N.update(id, { zh: '寰椎（C1）' });
  N.markClean(id, sent); assert.equal(N.dirtyCount(), 1);
  N.markClean(id, N.get(id).updatedAt); assert.equal(N.dirtyCount(), 0);
});
await t('預覽版的本機紀錄和正式版分開', () => {
  const a = load('/anatomy-quiz/preview/notes/'); a.N.add({ mod: 'bone', key: 'atlas', en: 'Atlas', zh: '寰椎' });
  assert.ok('Preview_hub_notes_v1' in a.store); assert.ok(!('hub_notes_v1' in a.store));
});
await t('壞掉的本機資料不會讓頁面當掉', () => {
  const s = load(); s.store.hub_notes_v1 = '{oops';
  const again = load(); assert.equal(again.N.list().length, 0);
});

// ---------- 資料安全（紅隊 b4：D1–D6、E1、I3）----------
const INK = { w: 1000, h: 700, s: [{ c: '#000', z: 6, t: 'p', p: [1, 2, 50, 30, 40, 50] }] };
await t('D1 離開頁面：內文同步寫進暫存，IndexedDB 沒寫到也讀得回來，下次開啟補寫；hasText 與內文一致', async () => {
  const a = load(); const id = a.N.add({ mod: 'repro', key: 'testis', en: 'Testis', zh: '睪丸' });
  a.ctl.fail = true; // 模擬頁面在 IndexedDB 寫入前就被關掉
  a.N.putBody(id, { text: '離開前最後一句', ink: INK }, { leaving: true });
  assert.match(a.store.hub_notes_pending_v1, /離開前最後一句/, '呼叫當下（同步）就在 localStorage');
  assert.equal(JSON.parse(a.store.hub_notes_v1).items[id].hasText, true);
  const b = load(undefined, { store: a.store, ctl: { data: a.ctl.data } }); // 重新開頁面
  const body = await b.N.getBody(id);
  assert.equal(body.text, '離開前最後一句'); assert.equal(body.ink.s.length, 1);
  await tick(20);
  assert.equal(b.ctl.data.get(id).text, '離開前最後一句', '補寫回 IndexedDB');
  assert.ok(!('hub_notes_pending_v1' in b.store), '補寫成功後清掉暫存');
  // 還沒存到就離開、連暫存都沒有的舊情況：hasText 不會先變 true
  const c = load(); const id2 = c.N.add({ en: 'X' }); c.ctl.fail = true;
  c.ctl.quota = k => /pending/.test(k);
  const r = await c.N.putBody(id2, { text: '存不進去', ink: null });
  assert.equal(r.code, 'fail'); assert.equal(c.N.get(id2).hasText, false, '內文沒存到，卡片不可以標成有筆記');
});
await t('D2 別的分頁改了：通知帶得出是哪幾張卡', async () => {
  const a = load(); const id = a.N.add({ mod: 'repro', key: 'testis', en: 'Testis', zh: '睪丸' }); const other = a.N.add({ en: 'Other' });
  const b = load(undefined, { store: a.store, ctl: a.ctl }); // 第二個分頁（共用 localStorage／IndexedDB）
  await a.N.putBody(id, { text: 'A 分頁寫的', ink: null });
  b.events.length = 0; b.fire('storage', { key: 'hub_notes_v1' });
  const ev = b.events.filter(e => e.type === 'hubnotes-change').pop();
  assert.ok(ev && ev.detail.remote, '是別處改的'); eq(ev.detail.ids, [id]); assert.equal(ev.detail.id, id);
  assert.ok(ev.detail.ids.indexOf(other) < 0, '沒變的卡不在裡面');
  assert.equal((await b.N.getBody(id)).text, 'A 分頁寫的', '收到通知時讀得到新內容');
  // 開著舊內容的分頁再存：被蓋掉的那一版另存成衝突副本
  const base0 = undefined, r = await b.N.putBody(id, { text: 'B 分頁沒看到 A 就寫的', ink: null }, { base: base0 });
  assert.match(r.copy, /^c~conflict-/);
  assert.equal((await b.N.getBody(r.copy)).text, 'A 分頁寫的'); assert.ok(b.N.get(r.copy).tags.includes('衝突副本'));
});
await t('D3 寫入失敗有回報：IndexedDB 寫不進去→暫存；清單寫不進去→list＋hubnotes-store；都不行→fail', async () => {
  const a = load(); const id = a.N.add({ en: 'A' });
  a.ctl.fail = true;
  let r = await a.N.putBody(id, { text: '資料庫壞了', ink: null });
  assert.equal(r.code, 'stashed'); assert.equal((await a.N.getBody(id)).text, '資料庫壞了', '暫存裡讀得到');
  a.ctl.fail = false; a.ctl.quota = k => k === 'hub_notes_v1'; a.events.length = 0;
  r = await a.N.putBody(id, { text: '清單寫不進去', ink: null });
  assert.equal(r.code, 'list');
  assert.ok(a.events.some(e => e.type === 'hubnotes-store' && e.detail.ok === false && e.detail.why === 'quota'));
  assert.equal(a.N.update(id, { zh: 'x' }), false, 'update 回報沒寫進去');
  assert.equal(a.N.health().ok, false);
  a.ctl.quota = null; assert.equal(a.N.update(id, { zh: 'y' }), true); assert.equal(a.N.health().ok, true, '恢復後狀態也恢復');
  // 讀不到不等於空白：不可以拿空白去推雲端
  a.ctl.fail = true; const b = await a.N.getBody(a.N.add({ en: 'B' }));
  assert.equal(b.failed, true); assert.equal(await a.N.toDoc(id), null);
});
await t('D5 刪除可復原：內文先留著，過了期限才真的清掉', async () => {
  const a = load(); const id = a.N.add({ mod: 'bone', key: 'atlas', en: 'Atlas', zh: '寰椎', tags: ['考前'] });
  await a.N.putBody(id, { text: '很重要', ink: INK });
  await a.N.remove(id);
  assert.equal(a.N.get(id), null); assert.equal(a.ctl.data.get(id).text, '很重要', '內文還在');
  assert.equal(a.N.restore(id), true);
  assert.equal(a.N.get(id).zh, '寰椎'); eq(a.N.get(id).tags, ['考前']); assert.equal((await a.N.getBody(id)).ink.s.length, 1);
  assert.equal(a.N.restore(id), false, '沒有可復原的就回 false');
  await a.N.remove(id);
  let o = JSON.parse(a.store.hub_notes_v1); o.items[id].delAt -= 11 * 60000; a.store.hub_notes_v1 = JSON.stringify(o);
  load(undefined, { store: a.store, ctl: a.ctl }); await tick(20);
  assert.ok(a.ctl.data.has(id), '刪除 11 分鐘後重新開頁面：還在一天的保留期內，內文不清（b10 #11）');
  o = JSON.parse(a.store.hub_notes_v1); o.items[id].delAt -= 25 * 3600e3; a.store.hub_notes_v1 = JSON.stringify(o);
  const b = load(undefined, { store: a.store, ctl: a.ctl }); await tick(20);
  assert.ok(!b.ctl.data.has(id), '過期後內文清掉'); assert.equal(b.N.restore(id), false);
  assert.equal((await b.N.toDoc(id)).deleted, true, '墓碑還在，會推上雲端');
  // 手寫「清除」的那一份（bak）跟著內文存、讀得回來
  const id2 = b.N.add({ en: 'Ink' }); await b.N.putBody(id2, { text: '', ink: null, bak: INK });
  assert.equal((await b.N.getBody(id2)).bak.s.length, 1);
  assert.equal((await b.N.toDoc(id2)).ink, '', '清除前的那一份不上雲端');
});
await t('D6 壞掉的清單：原字串先備份、之後的寫入不會蓋掉它；欄位型別不對會修正', () => {
  const s = { hub_notes_v1: '{"v":1,"items":{"a~b":{"mod":"repro","en":"Testis","zh":"睪丸","tags":"oops","updatedAt":5},"bad":7}' }; // 少一個 }
  const raw = s.hub_notes_v1, a = load(undefined, { store: s });
  const bk = Object.keys(s).filter(k => /^hub_notes_v1_corrupt_/.test(k));
  assert.equal(bk.length, 1); assert.equal(s[bk[0]], raw, '備份和原字串一模一樣');
  assert.ok(a.events.some(e => e.type === 'hubnotes-store' && e.detail.why === 'corrupt')); assert.equal(a.N.health().corrupt, bk[0]);
  a.N.add({ en: 'New' }); assert.equal(s[bk[0]], raw, '寫入後備份還在');
  const s2 = { hub_notes_v1: '{"v":1,"items":{"a~b":{"mod":"repro","en":"Testis","zh":"睪丸","tags":"oops","updatedAt":"5"},"bad":7,"arr":[]}}' };
  const b = load(undefined, { store: s2 });
  eq(b.N.list().map(m => [m.id, m.tags, m.updatedAt]), [['a~b', [], 5]]); assert.doesNotThrow(() => b.N.tags());
  // 備份不了（儲存空間滿）：不准寫入，免得蓋掉
  const s3 = { hub_notes_v1: '{oops' }, c = load(undefined, { store: s3, ctl: { quota: k => /corrupt/.test(k) } });
  c.N.add({ en: 'New' }); assert.equal(s3.hub_notes_v1, '{oops'); assert.equal(c.N.health().corrupt, 'lost');
});
await t('D4 兩邊都改過：本機未同步的修改遇到較新的雲端版本，先另存衝突副本；雲端是刪除就留本機', async () => {
  const a = load(); const id = a.N.add({ id: 'c~quick-repro', mod: 'repro', en: 'Quick notes', zh: '隨手記', tags: ['臨時'] });
  await a.N.putBody(id, { text: 'iPad 上課記的（沒同步過）', ink: INK });
  const remote = { mod: 'repro', key: '', en: 'Quick notes', zh: '隨手記', tags: ['臨時'], text: '手機後來記的一行', ink: '', updatedAt: Date.now() + 60000 };
  eq(a.N.plan(a.N.items(), { [id]: remote }).pull, [id]);
  const k = await a.N.keepLocal(id, remote);
  assert.equal(k.act, 'pull'); assert.match(k.id, /^c~conflict-/);
  await a.N.applyRemoteAll([[id, remote]]);
  assert.equal((await a.N.getBody(id)).text, '手機後來記的一行');
  const copy = await a.N.getBody(k.id);
  assert.equal(copy.text, 'iPad 上課記的（沒同步過）'); assert.equal(copy.ink.s.length, 1); assert.equal(a.N.get(k.id).dirty, true, '副本也會同步上去');
  // 本機內容雲端都有（沒有東西會不見）：不留副本
  const id2 = a.N.add({ mod: 'repro', key: 'ovary', en: 'Ovary', zh: '卵巢' }); await a.N.putBody(id2, { text: '一樣的', ink: null });
  eq(await a.N.keepLocal(id2, { mod: 'repro', key: 'ovary', en: 'Ovary', zh: '卵巢', tags: ['別台加的'], text: '一樣的', ink: '', updatedAt: Date.now() + 9e5 }), { act: 'pull' });
  // 雲端墓碑較新、本機有沒同步的內容：不刪，改成推上去
  const k3 = await a.N.keepLocal(id2, { mod: 'repro', key: 'ovary', deleted: true, updatedAt: Date.now() + 9e6 });
  assert.equal(k3.act, 'push'); assert.equal(k3.why, 'deleted'); assert.ok(a.N.get(id2).updatedAt > Date.now() + 8e6, '比墓碑新');
  // 沒有未同步修改的卡：照常換成雲端版
  a.N.markClean(id2, a.N.get(id2).updatedAt);
  eq(await a.N.keepLocal(id2, { text: 'x', updatedAt: Date.now() + 9e7 }), { act: 'pull' });
  // 反方向：本機較新要推上去，但雲端那份在上次同步後被別台改過 → 雲端那份另存副本
  await a.N.putBody(id2, { text: '這台又改了', ink: null });
  const c = await a.N.keepRemote(id2, { mod: 'repro', key: 'ovary', en: 'Ovary', zh: '卵巢', text: '別台在這之間寫的', ink: '', updatedAt: a.N.get(id2).sv + 1 });
  assert.match(c, /^c~conflict-/); assert.equal((await a.N.getBody(c)).text, '別台在這之間寫的');
  assert.equal(await a.N.keepRemote(id2, { text: '上次同步的那一版', ink: '', updatedAt: a.N.get(id2).sv }), '', '雲端沒被別台動過：直接推');
});
await t('D4 同一張構造卡兩台各建一次（一邊有內文、一邊空白）：不留副本，內文留著、標籤合起來', async () => {
  // 這台剛建（空白、較新），雲端那張有內文 → 把雲端內文接過來再推
  const a = load(); const id = a.N.add({ mod: 'repro', key: 'testis', en: 'Testis', zh: '睪丸', tags: ['這台'] });
  const R = { mod: 'repro', key: 'testis', en: 'Testis', zh: '睪丸', tags: ['別台'], text: '別台寫的', ink: JSON.stringify(INK), updatedAt: a.N.get(id).updatedAt - 5000 };
  eq(a.N.plan(a.N.items(), { [id]: R }).push, [id]);
  a.events.length = 0;
  assert.equal(await a.N.keepRemote(id, R), '');
  assert.ok(a.events.some(e => e.type === 'hubnotes-change' && e.detail.id === id), '接過雲端內文後要通知（開著的編輯器、卡片牆才會換上；b15 TAGS-adoptNoEmit）');
  const d = await a.N.toDoc(id);
  assert.equal(d.text, '別台寫的'); assert.equal(d.ink, R.ink); eq(d.tags, ['這台', '別台']); assert.equal(a.N.list().length, 1, '沒有多出副本卡');
  // 這台有內文（沒同步過），雲端那張較新但空白 → 留這台的內文，推上去
  const b = load(); const id2 = b.N.add({ mod: 'repro', key: 'testis', en: 'Testis', zh: '睪丸' }); await b.N.putBody(id2, { text: '這台寫的', ink: null });
  const k = await b.N.keepLocal(id2, { mod: 'repro', key: 'testis', en: 'Testis', zh: '睪丸', tags: ['別台'], text: '', ink: '', updatedAt: Date.now() + 60000 });
  assert.equal(k.act, 'push'); assert.equal(k.why, 'blank'); assert.ok(b.N.get(id2).updatedAt > Date.now() + 50000);
  eq(b.N.get(id2).tags, ['別台']); assert.equal((await b.N.toDoc(id2)).text, '這台寫的'); assert.equal(b.N.list().length, 1);
});
await t('E1 從雲端拉一批卡：清單只寫一次、只通知一次', async () => {
  const a = load(); const docs = Array.from({ length: 100 }, (_, i) => ['c~r' + i, { mod: '', en: 'R' + i, zh: '', tags: [], text: 't' + i, ink: '', updatedAt: 10 + i }]);
  a.events.length = 0; a.writes.hub_notes_v1 = 0; a.ctl.tx = 0;
  assert.equal(await a.N.applyRemoteAll(docs), true);
  assert.equal(a.N.list().length, 100); assert.equal(a.writes.hub_notes_v1, 1, '清單寫入次數');
  assert.equal(a.events.filter(e => e.type === 'hubnotes-change').length, 1); assert.ok(a.ctl.tx <= 3, 'IndexedDB 交易數 ' + a.ctl.tx);
  assert.equal((await a.N.getBody('c~r99')).text, 't99');
  // 內文寫不進去：清單不可以先改（不然卡片在、內文空）
  a.ctl.fail = true;
  assert.equal(await a.N.applyRemoteAll([['c~zz', { en: 'Z', text: 'z', updatedAt: 999 }]]), false); assert.equal(a.N.get('c~zz'), null);
});
await t('I3 雲端上限：快到先提醒，超過講清楚不會同步', () => {
  const { N } = load();
  assert.equal(N.limitNote({ text: 'a'.repeat(1000), ink: null }), '');
  assert.match(N.limitNote({ text: 'a'.repeat(85000), ink: null }), /已用雲端上限的 85%/);
  assert.match(N.limitNote({ text: 'a'.repeat(100000), ink: null }), /超過 10 萬字.*不會同步到雲端/);
  assert.equal(N.tooBig('字'.repeat(99999), 0), ''); assert.equal(N.tooBig('字'.repeat(100000), 0), '打字超過 10 萬字');
  assert.equal(N.tooBig('', 890000), '手寫太多'); assert.equal(N.tooBig('字'.repeat(90000), 800000), '打字加手寫太大', '各自沒超過但合起來超過一份文件');
});
await t('b7 N4 同一台的兩個分頁同時同步同一個衝突：兩邊算出同一個副本 id，只有一張副本、沒有孤兒內文', async () => {
  const a = load(); const id = a.N.add({ mod: 'repro', key: 'ovary', en: 'Ovary', zh: '卵巢' }); await a.N.putBody(id, { text: '這台離線寫的', ink: null });
  const b = load(undefined, { store: a.store, ctl: a.ctl }); // 同一台裝置（共用 localStorage 與 IndexedDB）的另一個分頁
  const R = { mod: 'repro', key: 'ovary', en: 'Ovary', zh: '卵巢', tags: [], text: '別台寫的', ink: '', updatedAt: Date.now() + 60000 };
  const [ka, kb] = await Promise.all([a.N.keepLocal(id, R), b.N.keepLocal(id, R)]);
  assert.equal(ka.act, 'pull'); assert.equal(ka.id, kb.id);
  const ids = Object.keys(JSON.parse(a.store.hub_notes_v1).items).filter(k => /^c~conflict-/.test(k));
  eq(ids, [ka.id]); eq([...a.ctl.data.keys()].filter(k => /^c~conflict-/.test(k)), [ka.id]);
  assert.equal((await b.N.getBody(ka.id)).text, '這台離線寫的');
  // 反方向（keepRemote）也一樣：同一份雲端內容只留一張
  const c = load(); const id2 = c.N.add({ mod: 'repro', key: 'testis', en: 'Testis', zh: '睪丸' }); await c.N.putBody(id2, { text: '上次同步的', ink: null });
  c.N.markClean(id2, c.N.get(id2).updatedAt); await c.N.putBody(id2, { text: '這台又改了', ink: null });
  const R2 = { mod: 'repro', key: 'testis', en: 'Testis', zh: '睪丸', text: '別台在這之間寫的', ink: '', updatedAt: c.N.get(id2).sv + 1 };
  const r1 = await c.N.keepRemote(id2, R2), r2 = await c.N.keepRemote(id2, R2);
  assert.match(r1, /^c~conflict-/); assert.equal(r1, r2); assert.equal(c.N.list().filter(m => /^c~conflict-/.test(m.id)).length, 1);
});
await t('b7 N5 雲端版本寫不進這台（applyRemoteAll 失敗）後重試：副本不會每次多一張；使用者刪掉副本後也不再生', async () => {
  const a = load(); const id = a.N.add({ mod: 'repro', key: 'uterus', en: 'Uterus', zh: '子宮' }); await a.N.putBody(id, { text: '這台離線寫的', ink: null });
  const R = { mod: 'repro', key: 'uterus', en: 'Uterus', zh: '子宮', tags: [], text: '別台寫的很大一張', ink: '', updatedAt: Date.now() + 60000 };
  const got = [];
  for (let i = 0; i < 4; i++) {
    const k = await a.N.keepLocal(id, R); got.push(k.id);
    a.ctl.fail = true; assert.equal(await a.N.applyRemoteAll([[id, R]]), false); a.ctl.fail = false;
  }
  assert.equal(new Set(got).size, 1); assert.equal(a.N.list().filter(m => /^c~conflict-/.test(m.id)).length, 1);
  assert.equal((await a.N.getBody(id)).text, '這台離線寫的', '寫不進去時原卡不動');
  a.N.remove(got[0]);
  assert.equal((await a.N.keepLocal(id, R)).id, got[0]); assert.equal(a.N.list().filter(m => /^c~conflict-/.test(m.id)).length, 0, '刪掉的副本不會被重建');
});
await t('b7 N3 sv 欄位出現前就同步過的卡（沒有 sv）只在這台補了字：推上去不留副本；本機少了雲端的內容才留副本', async () => {
  const a = load(); const id = a.N.add({ mod: 'repro', key: 'testis', en: 'Testis', zh: '睪丸', tags: ['這台'] });
  await a.N.putBody(id, { text: '上星期寫的＋今天補一句', ink: INK });
  const m = a.N.items()[id]; delete m.isNew; delete m.sv; // 模擬舊版留下的卡：同步過、沒有 sv
  const R = { mod: 'repro', key: 'testis', en: 'Testis', zh: '睪丸', tags: ['別台'], text: '上星期寫的', ink: JSON.stringify(INK), updatedAt: m.updatedAt - 5000 };
  assert.equal(await a.N.keepRemote(id, R), ''); assert.equal(a.N.list().length, 1); eq(a.N.get(id).tags, ['這台', '別台']);
  // 雲端有本機沒有的字：照舊另存副本（不知道是不是別台改的，寧可多留一份）
  const c = await a.N.keepRemote(id, Object.assign({}, R, { text: '別台寫了不一樣的' }));
  assert.match(c, /^c~conflict-/); assert.equal((await a.N.getBody(c)).text, '別台寫了不一樣的');
});

await t('b10 #2／#5 N.save（筆記區與臨時筆記共用）：狀態文字、上限提醒只講一次、衝突副本提示、存不進去要講', async () => {
  const a = load(); const id = a.N.add({ en: 'S' }), ed = { base: a.N.get(id).bv, warned: 0 };
  let r = await a.N.save(id, { text: '短', ink: null }, false, ed);
  assert.deepEqual([r.code, r.ok, r.saved, r.tips.length], ['ok', true, '已存在這台裝置', 0]); assert.equal(ed.base, a.N.get(id).bv, 'base 跟上這次存的版本');
  r = await a.N.save(id, { text: 'x'.repeat(100500), ink: null }, false, ed);
  assert.match(r.saved, /^已存在這台裝置・打字超過 10 萬字，這張卡不會同步到雲端/); assert.equal(r.tips.length, 1); assert.equal(ed.warned, 2);
  r = await a.N.save(id, { text: 'x'.repeat(100600), ink: null }, false, ed);
  assert.equal(r.tips.length, 0, '同一級的上限只提醒一次');
  ed.base = 'stale'; r = await a.N.save(id, { text: '別的', ink: null }, false, ed);
  assert.ok(r.tips.some(x => /衝突副本/.test(x)), '別的分頁改過：提示另存副本');
  a.ctl.fail = true; a.ctl.quota = () => true;
  r = await a.N.save(id, { text: '存不進去', ink: null }, false, ed);
  assert.deepEqual([r.code, r.ok], ['fail', false]); assert.ok(r.tips.indexOf(a.N.SAVED.fail) >= 0);
  r = await a.N.save(id, { text: '存不進去', ink: null }, true, ed);
  assert.equal(r.tips.length, 0, '離開頁面時不跳提示');
});
await t('b10 #11 最近刪除：列出內文還在的墓碑（最近刪的在前），復原後消失', async () => {
  const a = load(); const x = a.N.add({ en: 'X' }), y = a.N.add({ en: 'Y', zh: '乙' });
  await a.N.remove(x); await tick(2); await a.N.remove(y);
  eq(a.N.trash().map(c => [c.id, c.en]), [[y, 'Y'], [x, 'X']]);
  a.N.restore(x); eq(a.N.trash().map(c => c.id), [y]);
});
await t('b10 #4 同步時合起來的標籤（不改 updatedAt）：要通知畫面重畫，別的分頁也要知道', async () => {
  const a = load(); const id = a.N.add({ mod: 'repro', key: 'testis', en: 'Testis', zh: '睪丸', tags: ['這台'] });
  await a.N.putBody(id, { text: '上星期寫的＋補一句', ink: null });
  const m = a.N.items()[id]; delete m.isNew; delete m.sv;
  const b = load(undefined, { store: a.store, ctl: a.ctl });
  a.events.length = 0;
  assert.equal(await a.N.keepRemote(id, { mod: 'repro', key: 'testis', en: 'Testis', zh: '睪丸', tags: ['別台'], text: '上星期寫的', ink: '', updatedAt: m.updatedAt - 5000 }), '');
  assert.ok(a.events.some(e => e.type === 'hubnotes-change' && e.detail.id === id), '這個分頁收到通知');
  b.events.length = 0; b.fire('storage', { key: 'hub_notes_v1' });
  assert.ok(b.events.some(e => e.type === 'hubnotes-change' && e.detail.ids.indexOf(id) >= 0), '別的分頁收到通知');
});
await t('b10 #10 雲端大小用 UTF-8 位元組算（emoji 4 個位元組，不高估）', () => {
  const { N } = load();
  assert.equal(N.tooBig('中'.repeat(99000), 0), '', '中文 99000 字＝29.7 萬位元組，收得下');
  assert.equal(N.tooBig('😀'.repeat(49000), 890000 - 1), '打字加手寫太大');
  assert.equal(N.tooBig('😀'.repeat(40000), 830000), '', '16 萬＋83 萬＋4000＝99.4 萬：收得下（舊算法 24 萬＋83 萬＝107 萬會誤判太大）');
});
// ---- b9 變異測試補的斷言（K-N08、N10、N13、N14、N19、N21、N26：原本這些變異改了也沒有測試會失敗） ----
await t('K-N08 衝突時被蓋掉的那一版是空白：不留空白的衝突副本', async () => {
  const a = load(); const id = a.N.add({ mod: 'repro', key: 'testis', en: 'Testis', zh: '睪丸' });
  const r = await a.N.putBody(id, { text: '新內容', ink: null }, { base: 'stale-version' });
  assert.equal(r.copy, ''); assert.equal(a.N.list().filter(m => /conflict/.test(m.id)).length, 0);
});
await t('K-N10 刪除後保留期內另一個分頁打開（跑 purge）：原分頁按復原，內文還在', async () => {
  const a = load(); const id = a.N.add({ en: 'Keep' }); await a.N.putBody(id, { text: '還要', ink: null });
  await a.N.remove(id); await tick(10);
  load(undefined, { store: a.store, ctl: a.ctl }); await tick(20); // 第二個分頁載入
  assert.equal(a.N.restore(id), true); assert.equal((await a.N.getBody(id)).text, '還要');
});
await t('K-N13 清單 JSON 解析得出來、但有欄位型別不對：原字串也要先備份並通知', () => {
  const s = { hub_notes_v1: '{"v":1,"items":{"a~b":{"mod":"repro","en":"Testis","zh":"睪丸","tags":"oops","updatedAt":"5"}}}' };
  const a = load(undefined, { store: s });
  assert.equal(Object.keys(s).filter(k => /_corrupt_/.test(k)).length, 1);
  assert.ok(a.events.some(e => e.type === 'hubnotes-store' && e.detail.why === 'corrupt'));
});
await t('K-N14 別的分頁只換了內文版本（bv）、updatedAt 沒變：也要通知開著的編輯器', async () => {
  const a = load(); const id = a.N.add({ en: 'X' }); await a.N.putBody(id, { text: '1', ink: null });
  const b = load(undefined, { store: a.store, ctl: a.ctl });
  const o = JSON.parse(a.store.hub_notes_v1); o.items[id].bv = 'zzz'; a.store.hub_notes_v1 = JSON.stringify(o);
  b.events.length = 0; b.fire('storage', { key: 'hub_notes_v1' });
  const ev = b.events.filter(e => e.type === 'hubnotes-change').pop();
  assert.ok(ev, '有通知'); eq(ev.detail.ids, [id]);
});
await t('K-N19 時鐘落後（上一版在未來）：兩台各改一次不會得到同一個 updatedAt', () => {
  const fut = Date.now() + 3600e3, seen = new Set();
  for (let i = 0; i < 5; i++) {
    const s = { hub_notes_v1: JSON.stringify({ v: 1, items: { 'c~x': { mod: '', key: '', en: 'X', zh: '', tags: [], updatedAt: fut, createdAt: 1 } } }) };
    const d = load(undefined, { store: s }); d.N.update('c~x', { zh: 'dev' + i }); seen.add(d.N.get('c~x').updatedAt);
  }
  assert.ok(seen.size >= 2, '五台都得到 ' + [...seen]);
});
await t('K-N21 刪掉構造卡後保留期內重新加同一張：舊內文不會跑進新卡', async () => {
  const a = load(); const id = a.N.add({ mod: 'bone', key: 'atlas', en: 'Atlas', zh: '寰椎' });
  await a.N.putBody(id, { text: '舊的', ink: null }); await a.N.remove(id);
  assert.equal(a.N.add({ mod: 'bone', key: 'atlas', en: 'Atlas', zh: '寰椎' }), id); await tick(20);
  assert.equal((await a.N.getBody(id)).text, '');
});
await t('K-N26 復原後 updatedAt 比墓碑新（同步時才會蓋過雲端上的刪除）', async () => {
  const a = load(); const id = a.N.add({ en: 'R' }); await a.N.putBody(id, { text: 'x', ink: null });
  await a.N.remove(id); const tomb = a.N.items()[id].updatedAt;
  a.N.restore(id); assert.ok(a.N.get(id).updatedAt > tomb);
});
await t('b15 T7 過了保留期限的墓碑：開頁面瞬間（purge 還沒做完）不列在最近刪除、也不能復原（內文正在被清掉）', async () => {
  const a = load(); const id = a.N.add({ en: 'Old' }); await a.N.putBody(id, { text: '過期的', ink: null }); await a.N.remove(id);
  const o = JSON.parse(a.store.hub_notes_v1); o.items[id].delAt -= 25 * 3600e3; a.store.hub_notes_v1 = JSON.stringify(o);
  const b = load(undefined, { store: a.store, ctl: a.ctl });
  eq(b.N.trash(), []); assert.equal(b.N.restore(id), false); assert.equal(b.N.get(id), null);
});
await t('b16 N4 匯入筆記備份：與雲端合併同一套（新的贏、這台改過的留衝突副本）；刪掉的卡補回來；接過來的卡待同步', async () => {
  const a = load(); const T = Date.now();
  const doc = (en, text, at) => ({ mod: 'bone', key: en.toLowerCase(), en, zh: '', tags: ['備份'], createdAt: at, updatedAt: at, text, ink: JSON.stringify(INK) });
  // 這台：atlas 較新（不動）、axis 較舊且有沒同步的修改（留副本）、femur 刪掉了（補回來）、tibia 沒有（新增）
  const atlas = a.N.add({ mod: 'bone', key: 'atlas', en: 'Atlas' }); await a.N.putBody(atlas, { text: '這台較新', ink: null });
  const axis = a.N.add({ mod: 'bone', key: 'axis', en: 'Axis' }); await a.N.putBody(axis, { text: '這台舊的', ink: null });
  const femur = a.N.add({ mod: 'bone', key: 'femur', en: 'Femur' }); await a.N.putBody(femur, { text: '刪掉前', ink: null }); a.N.markClean(femur, a.N.get(femur).updatedAt);
  await a.N.remove(femur); const tomb = a.N.items()[femur]; delete tomb.was; delete tomb.delAt; // 已經過了最近刪除的期限
  const r = await a.N.importCards([[atlas, doc('Atlas', '備份的', T - 9e5)], [axis, doc('Axis', '備份較新', a.N.get(axis).updatedAt + 1)],
    [femur, doc('Femur', '備份的股骨', T - 9e5)], ['bone~tibia', doc('Tibia', '新的一張', T - 9e5)]]);
  eq([r.ok, r.n, r.kept.length, r.old], [true, 3, 1, 1]);
  assert.equal((await a.N.getBody(atlas)).text, '這台較新');
  assert.equal((await a.N.getBody(axis)).text, '備份較新'); assert.equal((await a.N.getBody(r.kept[0])).text, '這台舊的', '這台被換掉的那份另存副本');
  assert.equal((await a.N.getBody(femur)).text, '備份的股骨'); assert.ok(a.N.get(femur).updatedAt > tomb.updatedAt, '比這台的刪除新，同步時不會又被刪掉');
  assert.equal((await a.N.getBody('bone~tibia')).ink.s.length, 1);
  for (const id of [axis, femur, 'bone~tibia']) { assert.equal(a.N.get(id).dirty, true, id + ' 待同步'); assert.equal(a.N.get(id).sv, undefined); }
  assert.ok(a.events.some(e => e.type === 'hubnotes-change' && !e.detail.remote && e.detail.ids && e.detail.ids.indexOf('bone~tibia') >= 0), '本機修改的通知（會排同步）');
  // 還在最近刪除、刪除前那版比備份新：不動，留給最近刪除
  const x = a.N.add({ mod: 'bone', key: 'ulna', en: 'Ulna' }); await a.N.putBody(x, { text: '刪掉前較新', ink: null }); await a.N.remove(x);
  eq((await a.N.importCards([[x, doc('Ulna', '備份舊的', T - 9e5)]])).old, 1); eq(a.N.trash().map(c => c.id), [x]);
  // 還在最近刪除、備份比較新：用備份，刪除前那版（內容不同）留成副本，不靜靜丟掉
  const r2 = await a.N.importCards([[x, doc('Ulna', '備份新的', Date.now() + 5000)]]);
  eq([r2.n, r2.kept.length], [1, 1]); assert.equal((await a.N.getBody(x)).text, '備份新的'); assert.equal((await a.N.getBody(r2.kept[0])).text, '刪掉前較新');
});
await t('增量同步的進度 cur 跟著清單：重開頁面還在；換帳號（claim）、清單壞過被修補就丟掉，下次整包同步（b4 E2）', () => {
  const a = load(); a.N.add({ mod: 'bone', key: 'acromion', en: 'Acromion', zh: '肩峰' }); a.N.claim('u1');
  assert.equal(a.N.cursor(), null, '還沒同步過');
  a.N.setCursor({ uid: 'u1', t: 1733800000000123, full: 1733800000000 });
  const b = load('/anatomy-quiz/notes/', { store: a.store });
  eq(b.N.cursor(), { uid: 'u1', t: 1733800000000123, full: 1733800000000 });
  b.N.claim('u2'); assert.equal(b.N.cursor(), null, '換帳號要重新整包');
  b.N.setCursor({ uid: 'u2', t: 5, full: 6 });
  const raw = JSON.parse(b.store.hub_notes_v1); raw.items['bone~acromion'].updatedAt = 'oops'; b.store.hub_notes_v1 = JSON.stringify(raw);
  assert.equal(load('/anatomy-quiz/notes/', { store: b.store }).N.cursor(), null, '清單被修補過（可能少了卡）：不沿用 cur');
  assert.equal(load('/anatomy-quiz/notes/').N.cursor(), null, '清掉本機＝沒有 cur');
});
console.log(n + ' passed');
