// 收藏圖譜（state.favs）的合併與上雲：shared/merge.js mergeState、shared/cloud.js fingerprint。用法：node tests/favs.test.mjs
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const require = createRequire(import.meta.url);
const M = require('../shared/merge.js');
const warn = console.warn; console.warn = () => {}; // cloud.js 一載入就試著下載 Firebase SDK（node 裡載不到，只會警告）
const C = await import('../shared/cloud.js');
const DAY = 864e5, now = Date.UTC(2026, 11, 10);
let n = 0; const t = (name, fn) => { fn(); n++; console.log('PASS', name); };
const clone = (x) => JSON.parse(JSON.stringify(x));
const mg = (a, b, at = now) => M.mergeState(clone(a), clone(b), at);
const st = (favs) => ({ v: 2, units: {}, qwrong: {}, sessions: [], prefs: { newPerDay: 20, introduced: {} }, favs });

t('兩台裝置各自收藏的圖：合併後都在', () => {
  const r = mg(st({ 'f1|a': { t: now - DAY, on: true } }), st({ 'f2|b': { t: now - 2 * DAY, on: true } }));
  assert.equal(r.changed, true);
  assert.deepEqual(r.state.favs, { 'f1|a': { t: now - DAY, on: true }, 'f2|b': { t: now - 2 * DAY, on: true } });
});
t('較新的一次按贏：收藏→取消、取消→收藏，兩個方向、兩種合併順序', () => {
  const on = { t: now - 2 * DAY, on: true }, off = { t: now - DAY, on: false };
  for (const [x, y] of [[on, off], [off, on]]) assert.deepEqual(mg(st({ k: x }), st({ k: y })).state.favs.k, off, '較新的取消（tombstone）贏過較舊的收藏');
  const off2 = { t: now - 3 * DAY, on: false };
  for (const [x, y] of [[on, off2], [off2, on]]) assert.deepEqual(mg(st({ k: x }), st({ k: y })).state.favs.k, on, '較新的再收藏贏過較舊的取消');
});
t('同一毫秒：收藏贏', () => {
  const a = { t: now - DAY, on: true }, b = { t: now - DAY, on: false };
  assert.deepEqual(mg(st({ k: a }), st({ k: b })).state.favs.k, a);
  assert.deepEqual(mg(st({ k: b }), st({ k: a })).state.favs.k, a);
});
t('未來的時間戳輸給正常的；只有一份時留下、時間改成現在', () => {
  const fut = { t: now + M.TOL + DAY, on: true }, ok = { t: now - DAY, on: false };
  for (const [x, y] of [[fut, ok], [ok, fut]]) assert.deepEqual(mg(st({ k: x }), st({ k: y })).state.favs.k, ok);
  const r = mg(st({ k: fut }), st({}));
  assert.deepEqual(r.state.favs.k, { t: now, on: true }); assert.equal(r.changed, true);
});
t('別台時鐘快 30 秒（還在 TOL 內）的收藏：這台取消時往後推 1 毫秒（app.js favToggle），合併後取消贏', () => {
  const remote = { t: now + 30000, on: true }, local = { t: now + 30000 + 1, on: false };
  for (const [x, y] of [[local, remote], [remote, local]]) assert.deepEqual(mg(st({ k: x }), st({ k: y }), now).state.favs.k, local);
});
t('交換、冪等、吸收', () => {
  const a = st({ x: { t: 5, on: true }, y: { t: 9, on: false }, z: { t: 3, on: true } }), b = st({ x: { t: 6, on: false }, y: { t: 9, on: true }, w: { t: 1, on: true } });
  const ab = mg(a, b).state, ba = mg(b, a).state;
  assert.deepEqual(ab.favs, ba.favs);
  assert.deepEqual(ab.favs, { x: { t: 6, on: false }, y: { t: 9, on: true }, z: { t: 3, on: true }, w: { t: 1, on: true } });
  assert.equal(mg(ab, ab).changed, false); assert.equal(mg(ab, a).changed, false); assert.equal(mg(ab, b).changed, false);
});
t('兩邊都沒有收藏：changed=false、不多出 favs 欄位', () => {
  const a = { v: 2, units: { u: { wrong: 0 } }, qwrong: {} };
  const r = mg(a, { v: 2, units: { u: { wrong: 0 } }, qwrong: {} });
  assert.equal(r.changed, false); assert.equal('favs' in r.state, false);
  assert.equal(mg(st({}), { v: 2, units: {}, qwrong: {} }).changed, false, '本機空收藏、雲端舊紀錄沒有這欄');
});
t('壞的收藏項（不是物件）略過，不會留在結果', () => {
  const r = mg(st({ a: 5, b: { t: 1, on: true } }), st({ c: null, d: 'x', b: [1] })).state;
  assert.deepEqual(r.favs, { b: { t: 1, on: true } });
});
t('清除刷題紀錄（clearNow／clearQuiz）不動收藏', () => {
  const s = st({ k: { t: now - DAY, on: true }, j: { t: now - DAY, on: false } }); s.qwrong = { q: { n: 1, ts: now - DAY } };
  const before = clone(s.favs);
  const qz = M.clearNow(s, now); assert.ok(qz > 0); assert.deepEqual(s.qwrong, {}); assert.deepEqual(s.favs, before);
  M.clearQuiz(s, now + 5); assert.deepEqual(s.favs, before);
  const r = mg(s, st({ k: { t: now - 2 * DAY, on: false } })).state; assert.deepEqual(r.favs, before, '帶著清除時間合併也不影響收藏');
});
t('上雲：收藏改了指紋就變；本機空收藏和沒有這欄的舊雲端紀錄指紋相同（不會重傳）', () => {
  const local = st({}), old = { v: 2, units: {}, qwrong: {}, sessions: [], prefs: { newPerDay: 20, introduced: {} } };
  assert.equal(C.fingerprint(local), C.fingerprint(old));
  const starred = st({ 'f|v': { t: now, on: true } });
  assert.notEqual(C.fingerprint(starred), C.fingerprint(local));
  assert.notEqual(C.fingerprint(st({ 'f|v': { t: now + 1, on: false } })), C.fingerprint(starred), '取消收藏（tombstone）也要上雲');
  assert.match(C.fingerprint(starred), /"favs":\{"f\|v":\{"on":true,"t":\d+\}\}/);
});
console.log(`\n${n} passed`);
setTimeout(() => { console.warn = warn; }, 100);
