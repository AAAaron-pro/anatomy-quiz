// shared/fixes.js（管理員校正標籤位置）的單元測試：用法 node tests/fixes.test.mjs
// b8 B8-04：雲端或快取的校正寫了 __proto__／constructor／toString 這類單元 key 或圖 key，不可以污染原型、不可以被當成真的單元；
// b8 B8-03：離線存的校正記下存的時間（sync.js 重傳前拿來和雲端那份比誰比較新）
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const SRC = fs.readFileSync(new URL('../shared/fixes.js', import.meta.url), 'utf8');
function device(store = {}) {
  const ls = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
  const win = { VR_DATA: { meta: { module: 'repro' }, legacy: { unitAlias: { old: 'a' } }, units: { a: { tier: 'key', apps: [] }, b: { tier: 'base', apps: [] } }, figs: { f: { views: [{ id: 'v', marks: [{ u: 'a', box: [0, 0, 1, 1] }] }] } } }, dispatchEvent() {} };
  const ctx = { window: win, localStorage: ls, CustomEvent: function (t, o) { this.type = t; this.detail = o.detail; }, JSON, Object, Array, isFinite, Date, Math };
  vm.createContext(ctx); vm.runInContext(SRC, ctx);
  return { win, store, ctx, H: win.HubFix, marks: () => JSON.parse(JSON.stringify(win.VR_DATA.figs.f.views[0].marks)) };
}
let n = 0; const t = (name, fn) => { fn(); n++; console.log('PASS', name); };

t('B8-04 原型上的名字（__proto__、constructor、toString）不算單元：框丟掉、不污染原型', () => {
  const d = device();
  for (const u of ['__proto__', 'constructor', 'toString', 'hasOwnProperty']) {
    d.H.save('f|v', JSON.parse('[{"u":"' + u + '","box":[1,1,5,5]},{"u":"b","box":[2,2,5,5]}]'));
    assert.deepEqual(d.marks().map((m) => m.u), ['b'], u + ' 的框要丟掉');
  }
  assert.equal(vm.runInContext('({}).apps', d.ctx), undefined, 'Object.prototype 不可以多出 apps');
  assert.equal(vm.runInContext('Object.prototype.hasOwnProperty("apps")', d.ctx), false);
  assert.equal(JSON.stringify(d.win.VR_DATA.units.b.apps), '[{"fig":"f","view":"v"}]', '真的單元照常補上 apps');
});
t('B8-04 快取與雲端的圖 key 也只認資料裡有的（__proto__ 不會拿到 Object.prototype）', () => {
  const store = { hub_fix_repro: '{"__proto__":[{"u":"a","box":[1,1,5,5]}],"f|v":[{"u":"b","box":[3,3,5,5]}]}' };
  const d = device(store);
  assert.deepEqual(d.marks().map((m) => m.u), ['b']);
  d.H.replaceAll(JSON.parse('{"__proto__":[{"u":"a","box":[1,1,5,5]}],"toString":[{"u":"a","box":[1,1,5,5]}]}'));
  assert.equal(vm.runInContext('({}).marks', d.ctx), undefined, 'Object.prototype 不可以多出 marks');
  assert.equal(vm.runInContext('typeof ({}).toString', d.ctx), 'function');
});
t('雲端存的舊單元 key 照舊轉到合併後的單元；別名表上的原型名字不算', () => {
  const d = device();
  d.H.replaceAll(JSON.parse('{"f|v":[{"u":"old","box":[1,1,5,5]},{"u":"valueOf","box":[1,1,5,5]}]}'));
  assert.deepEqual(d.marks().map((m) => m.u), ['a']);
});
t('B8-03 離線存的校正記下存的時間；舊版只記 1 的當成 0（不知道什麼時候存的）', () => {
  const t0 = Date.now(), d = device();
  d.H.save('f|v', [{ u: 'a', box: [10, 10, 5, 5] }]);
  const p = d.H.pending();
  assert.equal(p.length, 1); assert.equal(p[0].key, 'f|v'); assert.ok(p[0].at >= t0 && p[0].at <= Date.now(), 'at＝存的時間');
  assert.deepEqual(JSON.parse(JSON.stringify(p[0].marks)), [{ u: 'a', box: [10, 10, 5, 5] }]);
  const old = device({ hub_fix_repro: '{"f|v":[{"u":"a","box":[1,1,5,5]}]}', hub_fix_pending_repro: '{"f|v":1}' });
  assert.equal(old.H.pending()[0].at, 0);
  // 雲端的版本不會蓋掉還沒傳上去的（重傳前由 sync.js 比時間決定）
  assert.equal(d.H.replaceAll({ 'f|v': [{ u: 'a', box: [50, 50, 5, 5] }] }), false);
  assert.equal(d.marks()[0].box[0], 10);
  d.H.done('f|v'); assert.equal(d.H.pending().length, 0);
});
console.log(`\n${n} passed`);
