// shared/notes-store.js 的單元測試：卡片增刪改、墓碑、同步比對（新的贏）。用法：node tests/notes_store.test.mjs
// Node 沒有 IndexedDB：內文讀寫會安靜失敗、回空白，這裡只測卡片清單與同步規則。
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

function load(pathname = '/anatomy-quiz/notes/') {
  const store = {}, events = [];
  const win = {
    location: { pathname },
    localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } },
    addEventListener() {}, dispatchEvent: e => events.push(e),
    CustomEvent: class { constructor(type, o) { this.type = type; this.detail = o && o.detail; } }
  };
  win.window = win;
  vm.runInNewContext(fs.readFileSync(new URL('../shared/notes-store.js', import.meta.url), 'utf8'), win);
  return { N: win.HubNotes, store, events };
}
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
  await N.applyRemote('repro~testis', { mod: 'repro', key: 'testis', en: 'Testis', zh: '睪丸', href: 'unit/testis', tags: ['考前'], text: 'hi', ink: JSON.stringify({ w: 1000, h: 700, s: [{ c: '#000', z: 6, t: 'p', p: [1, 2, 50] }] }), updatedAt: 10, createdAt: 9 });
  const m = N.get('repro~testis');
  assert.equal(m.zh, '睪丸'); assert.equal(m.hasInk, true); assert.equal(m.hasText, true); assert.equal(m.dirty, undefined, '從雲端拿來的不用再推回去');
  await N.applyRemote('repro~testis', { mod: 'repro', key: 'testis', deleted: true, updatedAt: 11 });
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
console.log(n + ' passed');
