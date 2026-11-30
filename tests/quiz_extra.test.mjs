// 生殖補題的格式合約：node tests/quiz_extra.test.mjs [rNN]  （不給參數就檢查全部）
// 依據 Exam Builder Contract：單選 4 個選項、ans 0–3、不得有巢狀字串；簡答要 keyConcepts；申論要 4 維度 rubric；
// 另查：id 前綴 q_ai_cl_ 且不重複、units 都存在、看圖題的 fig/view 存在且 target 在那張圖上有標籤、不得有簡體字、題幹不得洩漏正解。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'scripts/quiz_extra/repro');
globalThis.window = {};
const src = fs.readFileSync(path.join(ROOT, 'repro/data.js'), 'utf8');
new Function('window', src)(globalThis.window);
const D = globalThis.window.VR_DATA;
const SIMP = /[体阴输肾产发经类图错题练习医兽动鸟猪猫马鸡与这们说时后会对过还没进开关见问记边复颅]/;
const only = process.argv[2];
const files = fs.readdirSync(DIR).filter((f) => /^r\d+\.json$/.test(f) && (!only || f === only + '.json')).sort();
const base = new Set(D.quiz.filter((q) => !q.id.startsWith('q_ai_cl_')).map((q) => q.id));
const seen = new Set(); const errs = []; let n = 0;
const str = (x) => typeof x === 'string' && x.trim().length > 0;
for (const f of files) {
  const list = JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'));
  if (!Array.isArray(list)) { errs.push(f + ': 不是陣列'); continue; }
  for (const q of list) {
    n++;
    const e = (m) => errs.push(`${f} ${q.id || '?'}: ${m}`);
    if (!/^q_ai_cl_\d{3}$/.test(q.id || '')) e('id 必須是 q_ai_cl_三位數');
    if (seen.has(q.id) || base.has(q.id)) e('id 重複'); seen.add(q.id);
    if (!['mc', 'cloze', 'sa', 'essay'].includes(q.type)) e('type 不對');
    if (!str(q.q) || !str(q.explain)) e('缺題幹或詳解');
    if (!['M', 'F'].includes(q.sex)) e('sex 要 M 或 F');
    if (!Array.isArray(q.units) || !q.units.length || !q.units.every((k) => D.units[k])) e('units 不存在：' + JSON.stringify(q.units));
    if (!Array.isArray(q.badges)) e('badges 要是陣列');
    if ('scope' in q && q.scope !== 'next-year') e('scope 只能是 next-year');
    if (q.type === 'mc') {
      if (!Array.isArray(q.opts) || q.opts.length !== 4 || !q.opts.every(str)) e('單選要 4 個非空選項');
      else {
        if (q.opts.some((o) => o.trim().startsWith("['") || o.trim().startsWith('["'))) e('選項有巢狀字串');
        if (new Set(q.opts.map((o) => o.trim().toLowerCase())).size !== 4) e('選項重複');
      }
      if (![0, 1, 2, 3].includes(q.ans)) e('ans 要是 0–3');
      // 硬規則：任何選項的完整字串都不可出現在題幹（洩漏正解或讓干擾項一眼排除）
      (q.opts || []).forEach((o, i) => { const t = o.trim().toLowerCase(); if (t.length > 3 && q.q.toLowerCase().includes(t)) e(`選項 ${'ABCD'[i]} 的字串出現在題幹`); });
    }
    if (q.type === 'cloze') { if (!str(q.clozeAns) || !Array.isArray(q.clozeAccept) || !q.clozeAccept.includes(q.clozeAns)) e('填空要 clozeAns 且包含在 clozeAccept'); }
    if (q.type === 'cloze') (q.clozeAccept || []).forEach((t) => { if (str(t) && t.length > 3 && q.q.toLowerCase().includes(t.toLowerCase())) e('填空答案「' + t + '」出現在題幹'); });
    if (q.type === 'sa' && !(Array.isArray(q.keyConcepts) && q.keyConcepts.length >= 2 && q.keyConcepts.every(str))) e('簡答要 ≥2 個 keyConcepts');
    if (q.type === 'essay' && !(Array.isArray(q.rubric) && q.rubric.length === 4)) e('申論要 4 維度 rubric');
    if (q.showImage) {
      const v = D.figs[q.fig] && D.figs[q.fig].views.find((x) => x.id === q.view);
      if (!v) e('看圖題的 fig/view 不存在');
      else if (!q.target) e('看圖題要有 target');
      else if (!v.marks.some((m) => m.u === q.target)) e('target 不在這張圖的標籤上');
      else if (v.marks.filter((m) => m.u === q.target).every((m) => m.hl === false)) e('target 的標籤打光被關掉了');
    }
    if (SIMP.test(JSON.stringify(q))) e('有簡體字：' + JSON.stringify(q).match(SIMP)[0]);
  }
}
// 單元物種欄稽核（只警告，不擋）：第 i 格的說明開頭若是別的物種，代表順序錯（app 預設順序 牛、羊、豬、馬、犬、貓）
const SPN = ['牛', '羊', '豬', '馬', '犬', '貓'], spWarn = [];
for (const [k, u] of Object.entries(D.units)) {
  const sp = u.content && u.content.sp; if (!Array.isArray(sp) || sp.length !== 6) continue;
  sp.forEach((r, i) => { const m = /^(?:有|無)?[：:]?\s*(?:公|母)?(牛|羊|豬|馬|犬|貓)/.exec(r[1] || ''); if (m && m[1] !== SPN[i]) spWarn.push(`${k} 第 ${i + 1} 格（應為${SPN[i]}）寫的是${m[1]}`); });
}
if (spWarn.length) console.warn('注意：' + spWarn.length + ' 處單元物種欄疑似錯格\n  ' + spWarn.slice(0, 15).join('\n  '));
if (errs.length) { console.error(`FAIL ${errs.length}\n- ` + errs.join('\n- ')); process.exit(1); }
console.log(`OK ${files.length} 個檔、${n} 題`);
