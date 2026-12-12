// 肌肉、神經（meta.noSp）資料合約：題庫與單元內容不重蹈生殖單元踩過的坑。用法：node tests/noSp_quiz.test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REG = JSON.parse(fs.readFileSync(path.join(ROOT, 'shared', 'units.js'), 'utf8').split('=', 2)[1].trim().replace(/;$/, ''));
const load = (id) => { const w = {}; new Function('window', fs.readFileSync(path.join(ROOT, id, 'data.js'), 'utf8'))(w); return w.VR_DATA; };
const CJK = /[㐀-鿿]/, SIMPLIFIED = /[体阴输肾产发经类图错题练习医兽动鸟猪猫马鸡与这们说时后会对过还没进开关见问记边复颅]/;
let fail = 0, n = 0;
const bad = (id, msg) => { fail++; console.log(`FAIL  [${id}] ${msg}`); };
for (const reg of REG.filter((u) => u.ready && fs.existsSync(path.join(ROOT, u.id, 'data.js')))) {
  const D = load(reg.id); if (!D.meta.noSp) continue;
  n++;
  const id = reg.id, U = D.units, ids = new Set(), KP = new Map(((D.meta.examSummary || {}).items || []).map((x) => [x.id, 0]));
  // ---- 單元 ----
  for (const u of Object.values(U)) {
    const c = u.content;
    if (!['key', 'note', 'base', 'ref'].includes(u.tier)) bad(id, `${u.key} 分級不合法：${u.tier}`);
    if (CJK.test(u.en)) bad(id, `${u.key} 英文名含中文`);
    if (!c) continue;
    if (c.sp) bad(id, `${u.key} 不該有跨物種資料`);
    if (!c.fnMainEn || CJK.test(c.fnMainEn)) bad(id, `${u.key} 功能要有英文主句`);
    if (!c.fnMain || !CJK.test(c.fnMain)) bad(id, `${u.key} 功能要有中文輔助句`);
    if (!c.intro.length || !c.intro[0]) bad(id, `${u.key} 沒有介紹`);
    for (const f of c.facts || []) if (!f[0] || !f[1] || CJK.test(f[0] + f[1])) bad(id, `${u.key} 整理表要是英文的 [標題, 內容]：${f}`);
    c.exam.forEach((x, i) => { if (!['past', 'mix', 'clin', 'extra'].includes(x[0])) bad(id, `${u.key} 考點標籤不合法：${x[0]}`); if (x[0] !== 'extra' && !(c.examEn || [])[i]) bad(id, `${u.key} 考點缺英文`); });
    for (const r of c.rel) if (!U[r[0]] || !U[r[0]].content) bad(id, `${u.key} 關聯到不存在或沒內容的單元 ${r[0]}`);
    for (const x of c.parts || []) if (!U[x[0]] || U[x[0]].content) bad(id, `${u.key} 的部位 ${x[0]} 不存在，或自己又是完整單元`);
  }
  // ---- 圖版 ----
  for (const f of Object.values(D.figs)) for (const v of f.views) {
    if (!v.marks.length) bad(id, `${f.id}/${v.id} 沒有標籤`);
    for (const m of v.marks) {
      if (!U[m.u]) bad(id, `${f.id}/${v.id} 標到不存在的單元 ${m.u}`);
      const [x, y, w, h] = m.box; if (!(x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= 101 && y + h <= 101)) bad(id, `${f.id}/${v.id} ${m.u} 框超出圖：${m.box}`);
      if ((w > 45 && y >= 20 && h > 10) || h > 22) bad(id, `${f.id}/${v.id} ${m.u} 框太大（可能兩個標籤併成一框；單行的大字標題不算）：${m.box}`);
    }
  }
  for (const g of D.tree) for (const b of g.branches) { if (!b.intro || !b.en) bad(id, `目錄 ${b.id} 缺中文介紹或英文名`); for (const fid of b.figs) if (!D.figs[fid]) bad(id, `目錄 ${b.id} 指到不存在的圖 ${fid}`); }
  // ---- 題庫 ----
  for (const q of D.quiz) {
    const t = `${q.id}`;
    if (ids.has(q.id)) bad(id, `${t} id 重複`); ids.add(q.id);
    const stem = q.q.replace(/^\[[^\]]+\]\s*/, '');
    const isPast = (q.badges || []).includes('past_exam'); // 考古原題照原卷文字與選項，題幹放寬到 130、選項可以 5 個
    if (stem.length > (isPast ? 130 : 110)) bad(id, `${t} 題幹超過 ${isPast ? 130 : 110} 字元（${stem.length}）`);
    const texts = [q.q, q.explain, ...(q.opts || []), q.clozeAns || '', ...(q.clozeAccept || []), ...(q.keyConcepts || []), ...(q.options || []), ...(q.pairs || []).flatMap((p) => [p.label, p.ans])];
    if (texts.some((x) => CJK.test(x))) bad(id, `${t} 題目、選項、詳解要全英文`);
    if (!q.explain || !q.explainZh || !CJK.test(q.explainZh)) bad(id, `${t} 要有英文詳解與中文詳解`);
    if (!q.units || !q.units.length) bad(id, `${t} 沒有連到單元`);
    for (const k of q.units || []) if (!U[k] || !U[k].content) bad(id, `${t} 連到不存在或沒內容的單元 ${k}`);
    if (q.showImage && !(D.figs[q.fig] && D.figs[q.fig].views.some((v) => v.id === q.view))) bad(id, `${t} 要顯示的圖不存在`);
    if (!q.showImage && /\b(figure|shown|picture|image|labell?ed [A-Z]\b|p\.\s?\d)/i.test(stem)) bad(id, `${t} 沒附圖卻要看圖才能答`);
    if (/lesion|damage to|injur|paraly/i.test(stem)) bad(id, `${t} 不出病灶定位／損傷題`);
    if (q.type === 'mc') {
      const tf = q.opts.length === 2 && q.opts[0] === 'True' && q.opts[1] === 'False';
      if (!tf && q.opts.length !== 4 && !(isPast && q.opts.length === 5)) bad(id, `${t} 選擇題要 4 個選項（是非題 True/False；考古原題可 5 個）`);
      if (new Set(q.opts.map((o) => o.toLowerCase())).size !== q.opts.length) bad(id, `${t} 選項重複`);
      if (!(q.ans >= 0 && q.ans < q.opts.length)) bad(id, `${t} 答案索引不合法`);
      if (!tf) { const s = stem.toLowerCase(); for (const o of q.opts) if (o.length >= 4 && s.includes(o.toLowerCase())) bad(id, `${t} 題幹出現選項文字「${o}」`); if (q.opts.some((o) => o.length > 60)) bad(id, `${t} 選項太長`); }
    } else if (q.type === 'cloze') {
      if (!/_{3,}/.test(q.q)) bad(id, `${t} 填空題沒有空格`);
      if (!q.clozeAns || !q.clozeAccept.includes(q.clozeAns)) bad(id, `${t} 填空答案要在接受清單裡`);
      if (stem.toLowerCase().includes(q.clozeAns.toLowerCase())) bad(id, `${t} 題幹出現答案`);
    } else if (q.type === 'matching') {
      if (q.pairs.length < 3) bad(id, `${t} 配對題至少 3 組`);
      for (const p of q.pairs) if (!q.options.includes(p.ans)) bad(id, `${t} 配對答案不在選項裡：${p.ans}`);
    } else if (q.type === 'sa') {
      if (!(q.keyConcepts || []).length) bad(id, `${t} 簡答題要有 keyConcepts`);
    } else bad(id, `${t} 題型不支援：${q.type}`);
    const past = (q.badges || []).includes('past_exam');
    if (past !== !!q.examRef) bad(id, `${t} 考古題要同時有 past_exam 與 examRef`);
    if (past && q.w !== 3) bad(id, `${t} 考古原題權重要 3`);
    for (const p of q.pts || []) { if (!KP.has(p)) bad(id, `${t} 對到不存在的考古重點 ${p}`); else KP.set(p, KP.get(p) + 1); }
    if (!past && (q.pts || []).length && q.w !== 2) bad(id, `${t} 考古重點變化題權重要 2`);
    if (!past && !(q.pts || []).length && !q.ext) bad(id, `${t} 對不到考古重點的題要標延伸題`);
    if (q.ext && ((q.pts || []).length || past)) bad(id, `${t} 延伸題不能同時掛考古重點`);
  }
  for (const [k, c] of KP) if (c < 3) bad(id, `考古重點 ${k} 只有 ${c} 題（至少 3 題）`);
  for (const it of (D.meta.examSummary || {}).items || []) for (const k of it.units || []) if (!U[k]) bad(id, `考古重點 ${it.id} 連到不存在的單元 ${k}`);
  // 平台照存的順序顯示選項：正解不能都擠在同一個位置（肌肉第一版 168/173 題答案都是第一個）
  const pos = [0, 0, 0, 0, 0]; let n4 = 0;
  for (const q of D.quiz) if (q.type === 'mc' && q.opts.length >= 4 && !(q.badges || []).includes('past_exam')) { pos[q.ans]++; n4++; }
  if (n4 >= 20 && Math.max(...pos) / n4 > 0.4) bad(id, `選擇題正解位置太集中：${pos.slice(0, 4).join('／')}`);
  const ext = D.quiz.filter((q) => q.ext).length;
  if (D.quiz.length && ext / D.quiz.length > 0.2) bad(id, `延伸題比例過高：${ext}/${D.quiz.length}`);
  const all = JSON.stringify(D); if (SIMPLIFIED.test(all)) bad(id, '資料含簡體字');
  console.log(`      [${id}] 單元 ${Object.keys(U).length}、題目 ${D.quiz.length}（延伸 ${ext}）、考古重點 ${KP.size}`);
}
if (!n) { console.log('沒有 meta.noSp 的單元，略過'); process.exit(0); }
console.log(fail ? `\n${fail} 項不合格` : '\n全部合格');
process.exit(fail ? 1 : 0);
