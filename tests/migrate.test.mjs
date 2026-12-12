// runtime/migrate.js（舊版 v1 紀錄 → v2）的單元測試。用法：node tests/migrate.test.mjs
import fs from 'node:fs';
import assert from 'node:assert/strict';
const g = {};
new Function('window', fs.readFileSync(new URL('../runtime/migrate.js', import.meta.url), 'utf8'))(g);
const mig = g.VR_migrateV1;
let n = 0; const t = (name, fn) => { fn(); n++; console.log('PASS', name); };
const L = { cardUnits: { c1: ['u1', 'u2'], c2: ['u2'] }, cidCard: { k9: 'c2' } };

t('一張卡拆成多個單元：排程複製到每個單元，同一單元取較早到期的那份', () => {
  const m = mig({ fsrs: { c1: { due: 9, stability: 2 }, c2: { due: 5, stability: 7 } } }, L, 1);
  assert.deepEqual([m.units.u1.fsrs.due, m.units.u2.fsrs.due, m.units.u2.fsrs.stability], [9, 5, 7]);
  assert.deepEqual(m.migrated, { at: 1, fromKeys: 1, cards: 2, concepts: 0, units: 2 });
});
t('弱點、錯幾次、錯題轉入；原始紀錄原樣保留', () => {
  const old = { concepts: { k9: { wrong: 3, weak: true }, x: { cardId: 'c1', wrong: 1 } }, attempts: [{ qid: 'q1', ok: false, ts: 1 }, { qid: 'q1', ok: false, ts: 2 }, { qid: 'q2', ok: false, ts: 3 }, { qid: 'q2', ok: true, ts: 4 }] };
  const m = mig(old, L, 1);
  assert.deepEqual([m.units.u2.wrong, m.units.u2.weak, m.units.u2.src, m.units.u1.wrong, m.units.u1.weak], [3, true, '舊版：k9', 1, false]);
  assert.deepEqual(m.qwrong, { q1: { n: 2, ts: 2 } }, '最後一次答對的題不算錯題');
  assert.equal(m.attempts.length, 4); assert.equal(m.legacyV1, old);
});
t('壞掉的舊紀錄不拋例外：壞的那一筆略過，其餘照轉', () => {
  const junk = [null, undefined, 0, 1, '', 'x', [], {}, true, [null], { a: null }, 1e308];
  for (const a of junk) for (const b of junk) for (const lg of [L, undefined, null, 5, { cardUnits: 'x', cidCard: 3 }]) {
    const m = mig({ fsrs: { c1: a, c2: { due: 5 } }, concepts: { k9: b, x: { cardId: 'c1', wrong: a, weak: b } }, attempts: [a, { qid: 'q1', ok: false, ts: 1 }, b] }, lg, 1);
    JSON.stringify(m);
    assert.equal(m.attempts.length, 1); assert.deepEqual(m.qwrong, { q1: { n: 1, ts: 1 } });
    for (const u of Object.values(m.units)) { assert.ok(Number.isFinite(u.wrong)); assert.ok(u.fsrs === undefined || (u.fsrs && typeof u.fsrs === 'object')); }
    mig({ fsrs: a, concepts: b, attempts: a }, lg, 1); mig(a, lg, 1);
  }
  assert.equal(mig({ fsrs: { c2: { due: 5 }, c1: 7 } }, L, 1).units.u2.fsrs.due, 5);
});
console.log(`\n${n} passed`);
