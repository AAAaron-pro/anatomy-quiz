// 紅隊第一輪（2026-12-08）擋下的刷題／指認／紀錄缺陷的回歸測試：
//   D-01 選項顯示時洗牌：正解對應、詳解裡的選項代號改寫（b6-W1）、紀錄裡的答案序號對得回原選項
//   D-03 選項數不寫死 4（5 選項題、是非題的鍵盤）   D-07 指認拼字容錯不能把另一個構造判成答對
//   D-08 指認 4 選 1 換範圍／出題／開始測驗後選項含正解   D-09 壞掉的學習紀錄不當機（含 VR.normalize）
//   D-10 同單元兩個分頁各自作答，都留得下來
// 用法：node tests/e2e_quiz_fixes.mjs   （只跑一段：ONLY=D-01 node tests/e2e_quiz_fixes.mjs；段名 D-01、D-03、D-07（含 D-08）、D-09、D-10）
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startStaticServer, launchChrome, PageSession } from './cdp_helper.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = []; let failures = 0;
async function check(name, fn) { if (process.env.DBG) console.log('..', name); try { const note = await fn(); results.push(['PASS', name, note || '']); } catch (e) { failures++; results.push(['FAIL', name, String(e.message || e).slice(0, 600)]); } }
const assert = (ok, msg) => { if (!ok) throw new Error(msg); };
const want = (tag) => !process.env.ONLY || process.env.ONLY.split(',').indexOf(tag) >= 0;

const srv = await startStaticServer(ROOT);
const br = await launchChrome();
const ev = (p, fn, ...a) => p.evalFn(fn, ...a);
const click = (p, sel) => ev(p, (s) => { const el = document.querySelector(s); if (!el) throw new Error('找不到 ' + s); el.click(); }, sel);
const nav = async (p, h) => { await ev(p, (x) => { location.hash = x; }, h); await sleep(250); };
async function ready(p) { for (let i = 0; i < 40; i++) { try { if (await p.evalJs('!!(window.VR && window.VR.Store && window.VR.Store.ready)', { timeoutMs: 4000 })) return; } catch (e) {} await sleep(300); } throw new Error('頁面沒有就緒'); }
// 例外：只看 app.js 自己的（shared/sync.js、cloud.js 連不到 Firebase 的錯不算）
const errs = (p) => { const t = p.getTelemetry(); return [...t.consoleErrors.map((e) => e.text), ...t.exceptions.map((e) => e.text || JSON.stringify(e))].filter((x) => !/firebase|gstatic|googleapis|fonts|ERR_|Failed to load resource|cloud\.js|sync\.js/i.test(x)); };
async function open(unit, hash, w = 1280, h = 900, touch = false) {
  const p = await br.newPage(); await p.setViewport(w, h, { mobile: touch, hasTouch: touch });
  await p.goto(srv.baseUrl + '/' + unit + '/index.html#' + hash, { timeoutMs: 60000 }); await ready(p);
  await ev(p, () => { localStorage.clear(); }); await p.reload({ timeoutMs: 60000 }); await ready(p);
  await ev(p, () => { window.confirm = () => true; });
  return p;
}
// 把一批題目當成某次測驗的錯題種進紀錄，再從錯題本「重做這次的錯題」→ 刷單題清單就是這批題（照順序）
async function redoList(p, ids) {
  await ev(p, (ids) => { const now = Date.now(), m = window.VR.Store.mem; m.sessSince = m.sessSince || now - 10; m.sessions = [{ id: 'seed' + now, k: 'quiz', m: 'drill', sc: '全部', t0: now - 5, t1: now, n: ids.length, ok: 0, it: ids.map((q) => ({ q, a: 0 })) }]; window.VR.Store.save(); }, ids);
  await nav(p, 'home'); await nav(p, 'mistakes'); await click(p, '[data-mkview="sess"]'); await sleep(150);
  await ev(p, () => { const d = document.querySelector('details.sess'); if (!d.open) d.querySelector('summary').click(); }); await sleep(100);
  await click(p, '[data-sredo]'); await sleep(300);
}

// ---------- D-01／b6-W1：洗選項 ----------
if (want('D-01')) {
  // 詳解改寫的整批驗證在頁面裡跑（VR.optFixed＝這題不洗、VR.optText＝把詳解的代號換成顯示位置）。
  // 「詳解說哪個對／哪個錯」用另外寫的判斷式抓，不用 app.js 的那一條。
  const audit = (p) => ev(p, () => {
    const L = 'ABCDE', VR = window.VR, out = { mc: 0, fixed: 0, refQ: 0, refRewritten: 0, refFixed: 0, declared: 0, wrongSaid: 0, bad: [], fixedIds: [], rewrittenIds: [] };
    const perms = (n) => { const r = []; const go = (a, rest) => { if (!rest.length) { r.push(a); return; } rest.forEach((x, i) => go(a.concat(x), rest.slice(0, i).concat(rest.slice(i + 1)))); }; go([], [...Array(n).keys()]); return r; };
    const saysRight = (s) => { const o = []; let m; const re = /(?:[Cc]orrect answer(?: is)?|Answers?(?: is)?|答案(?:是|為|選)?|正解|正確答案(?:是|為)?)\s*[:：]?\s*\(?([A-E])\)?(?![A-Za-z])|(?:[Oo]ption|選項)\s*([A-E])\s*(?:is (?:therefore )?correct|正確)|(?:^|[.。]\s*)([A-E]) (?:is correct|正確)/g; while ((m = re.exec(s))) o.push(m[1] || m[2] || m[3]); return o; };
    const saysWrong = (s) => { const o = []; let m; const re = /(?:^|[^A-Za-z])([A-E]) (?:is (?:wrong|incorrect)|錯)/g; while ((m = re.exec(s))) o.push(m[1]); return o; };
    const mentions = (s) => /(?:[Cc]orrect answer(?: is)?[:：]?\s*|答案(?:是|為|選)?\s*|正解[:：]?\s*|正確答案[:：是為]?\s*)\(?[A-E]\)?(?![a-z])|(?:[Oo]ptions?|選項)\s*\(?[A-E]\)?/.test(s || ''); // 紅隊 b6 letter_ref.js 的判斷式
    for (const q of window.VR_DATA.quiz) {
      if (q.type !== 'mc') continue; out.mc++;
      const ref = mentions(q.explain) || mentions(q.explainZh); if (ref) out.refQ++;
      const acc = q.accept && q.accept.length ? q.accept : [q.ans], n = q.opts.length;
      if (VR.optFixed(q)) { // 不洗：字母照原樣，本來就和資料一致
        out.fixed++; if (n > 2) out.fixedIds.push(q.id); if (ref) out.refFixed++;
        for (const s of [q.explain, q.explainZh]) for (const c of saysRight(s || '')) if (acc.indexOf(L.indexOf(c)) < 0) out.bad.push(q.id + ' 不洗但原文代號就和正解不符：' + c);
        continue;
      }
      let changed = false;
      for (const ord of n <= 4 ? perms(n) : perms(n).filter((_, i) => i % 7 === 0)) {
        const inv = ord.map((_, i) => ord.indexOf(i)), right = acc.map((i) => L[ord.indexOf(i)]);
        for (const f of ['explain', 'explainZh']) {
          const src = q[f] || '', t = VR.optText(src, ord);
          if (t == null) { out.bad.push(q.id + '.' + f + ' 可洗的題卻改寫失敗'); continue; }
          if (t !== src) changed = true;
          if (VR.optText(t, inv) !== src) out.bad.push(q.id + '.' + f + ' 改寫後換不回原文 ' + ord);
          for (const c of saysRight(t)) if (right.indexOf(c) < 0) out.bad.push(q.id + '.' + f + ' 順序 ' + ord + '：詳解說 ' + c + ' 對，畫面上正解在 ' + right);
          // 「X 錯」「X 對」指到的仍是原本那個選項（顯示代號換回題庫序號後要和原文一樣）
          const back = (cs) => cs.map((c) => L[ord[L.indexOf(c)]]).join('');
          if (back(saysWrong(t)) !== saysWrong(src).join('') || back(saysRight(t)) !== saysRight(src).join('')) out.bad.push(q.id + '.' + f + ' 順序 ' + ord + '：詳解點名的選項變了');
        }
      }
      if (changed) { out.rewrittenIds.push(q.id); if (ref) out.refRewritten++; }
      else if (ref) out.bad.push(q.id + ' 詳解提到選項代號卻沒有被改寫');
      if (saysRight(q.explain || '').length || saysRight(q.explainZh || '').length) out.declared++;
      if (saysWrong(q.explain || '').length || saysWrong(q.explainZh || '').length) out.wrongSaid++;
    }
    return out;
  });
  let reproRewritten = [];
  for (const [unit, wantRef] of [['repro', 115], ['avian', 2], ['neuro', 0], ['muscle', 0]]) {
    const p = await open(unit, 'quiz');
    await check(`[D-01／W1][${unit}] 詳解寫死選項代號的 ${wantRef} 題：每一種洗法改寫後「詳解說對的代號＝畫面上正解的位置」`, async () => {
      const a = await audit(p);
      assert(a.refQ === wantRef, `詳解提到選項代號的題數應為 ${wantRef}（紅隊 b6 letter_ref.txt），實際 ${a.refQ}`);
      assert(!a.bad.length, a.bad.length + ' 處不符：' + a.bad.slice(0, 5).join(' ｜ '));
      assert(a.refRewritten + a.refFixed === a.refQ, JSON.stringify(a));
      if (unit === 'repro') reproRewritten = a.rewrittenIds;
      return `選擇題 ${a.mc}；提到代號 ${a.refQ} 題＝改寫並逐一驗證 ${a.refRewritten}＋樣式不規則不洗 ${a.refFixed}；改寫的題共 ${a.rewrittenIds.length}（其中寫明正解代號 ${a.declared}、寫明錯誤代號 ${a.wrongSaid}）；不洗的 3 選項以上題 ${a.fixedIds.length}；不符 0`;
    });
    if (unit === 'repro') {
      await check('[D-01][repro] 畫面：改寫的題逐題作答，「Answer: X」＝正解按鈕的代號＝詳解寫的代號；正解位置不再偏 A', async () => {
        const ids = reproRewritten.slice(0, 100); assert(ids.length >= 90, '改寫的題太少：' + ids.length);
        await redoList(p, ids);
        const r = await ev(p, (ids) => {
          const pos = [0, 0, 0, 0], bad = []; let moved = 0, seen = 0;
          for (let i = 0; i < ids.length; i++) {
            const cur = window.VR.quizQ(); if (!cur) { bad.push('第 ' + i + ' 題沒有題目'); break; }
            const q = window.VR_DATA.quiz.find((x) => x.id === cur.id), acc = q.accept && q.accept.length ? q.accept : [q.ans];
            const btns = [...document.querySelectorAll('.opts .opt')], order = btns.map((b) => +b.dataset.opt);
            if (btns.map((b) => b.querySelector('.k').textContent).join('') !== 'ABCD') bad.push(q.id + ' 代號不是 A–D');
            if (order.slice().sort().join() !== '0,1,2,3') bad.push(q.id + ' 選項不是原本那 4 個');
            if (btns.some((b) => b.children[1].textContent !== q.opts[+b.dataset.opt])) bad.push(q.id + ' 選項文字和序號對不上');
            const letters = acc.map((k) => 'ABCD'[order.indexOf(k)]).sort(); pos[order.indexOf(q.ans)]++; if (order.indexOf(q.ans) !== q.ans) moved++;
            btns[order.indexOf(q.ans)].click(); seen++;
            const v = document.querySelector('.verdict').textContent, ex = document.querySelector('.explain p').textContent;
            if (!/^答對/.test(v)) bad.push(q.id + ' 點正解卻判 ' + v);
            if (v.replace(/^.*正解：\s*/, '') !== letters.join(', ')) bad.push(q.id + ' 判定寫 ' + v + '，正解按鈕在 ' + letters);
            if (!document.querySelectorAll('.opts .opt')[order.indexOf(q.ans)].classList.contains('right')) bad.push(q.id + ' 正解按鈕沒標 right');
            const m = /(?:[Cc]orrect answer(?: is)?|Answer)\s*:?\s*\(?([A-E])\)?(?![A-Za-z])/.exec(ex); if (m && letters.indexOf(m[1]) < 0) bad.push(q.id + ' 詳解寫 ' + m[0] + '，畫面正解在 ' + letters);
            const zh = /(?:正解|答案)\s*[:：為]?\s*\(?([A-E])\)?/.exec(ex); if (zh && letters.indexOf(zh[1]) < 0) bad.push(q.id + ' 中文詳解寫 ' + zh[0] + '，畫面正解在 ' + letters);
            document.querySelector('[data-qnav="1"]').click();
          }
          return { pos, bad, moved, seen };
        }, ids);
        assert(!r.bad.length, r.bad.slice(0, 5).join(' ｜ '));
        assert(r.seen === ids.length && r.moved > ids.length / 2, JSON.stringify(r));
        assert(Math.max(...r.pos) < ids.length * 0.45, '正解位置仍然偏：' + r.pos);
        return `${r.seen} 題全部一致；正解顯示位置 A/B/C/D＝${r.pos.join('/')}`;
      });
      await check('[D-01][repro] 預設範圍刷 120 題一律點第一個選項：答對率不到 45%（修正前 A 佔 67%）', async () => {
        await nav(p, 'quiz'); await ev(p, () => { const s = document.querySelector('#qScope'); s.value = 'all'; s.dispatchEvent(new Event('change', { bubbles: true })); }); await sleep(200);
        const r = await ev(p, () => { let n = 0, ok = 0; for (let i = 0; i < 400 && n < 120; i++) { const b = document.querySelector('.opts .opt'); if (b) { b.click(); n++; if (/^答對/.test(document.querySelector('.verdict').textContent)) ok++; } document.querySelector('[data-qnav="1"]').click(); } return { n, ok }; });
        assert(r.n === 120 && r.ok / r.n < 0.45, JSON.stringify(r));
        return `${r.ok}/${r.n}＝${Math.round(r.ok / r.n * 100)}%`;
      });
      await check('[D-01][repro] 答錯的選項：紀錄存題庫原本的序號，錯題本「你的答案」與計時測驗回顧標在同一個選項文字上；數字鍵照顯示位置', async () => {
        await ev(p, () => { const m = window.VR.Store.mem; m.sessions = []; m.qwrong = {}; m.attempts = []; window.VR.Store.save(); });
        await nav(p, 'quiz'); await click(p, '[data-tmode="t10"]'); await click(p, '[data-tstart]'); await sleep(200);
        // 第一題用數字鍵（顯示位置），之後用點的；都選「顯示順序裡第一個錯的選項」
        const picked = [];
        for (let i = 0; i < 6; i++) {
          const cur = await ev(p, () => { const c = window.VR.quizQ(); const q = c && window.VR_DATA.quiz.find((x) => x.id === c.id); if (!q || q.type !== 'mc') return null; const acc = q.accept && q.accept.length ? q.accept : [q.ans]; const btns = [...document.querySelectorAll('.opts .opt')]; const at = btns.findIndex((b) => acc.indexOf(+b.dataset.opt) < 0); return { id: q.id, at, orig: +btns[at].dataset.opt, text: q.opts[+btns[at].dataset.opt], right: q.opts[q.ans] }; });
          if (!cur) { await click(p, '[data-qnav="1"]'); await sleep(60); continue; }
          if (!picked.length) await p.pressKey(String(cur.at + 1)); else await ev(p, (at) => document.querySelectorAll('.opts .opt')[at].click(), cur.at);
          picked.push(cur); await sleep(80); if (picked.length >= 3) break;
        }
        assert(picked.length === 3, '沒有答到 3 題選擇題');
        await click(p, '[data-tfinish]'); await sleep(250);
        const rec = await ev(p, () => { const s = window.VR.Store.mem.sessions; return s[s.length - 1].it.filter((x) => !x.sk); });
        picked.forEach((c) => { const it = rec.find((x) => x.q === c.id); assert(it && it.a === c.orig, `紀錄 ${JSON.stringify(it)} 應存原序號 ${c.orig}（${c.id}）`); });
        // 成績頁回顧：選錯的選項、正解
        const review = await ev(p, () => [...document.querySelectorAll('.tmiss')].map((d) => ({ wrong: (d.querySelector('.opt.wrong span:nth-child(2)') || {}).textContent, right: (d.querySelector('.opt.right span:nth-child(2)') || {}).textContent, v: (d.querySelector('.verdict') || {}).textContent, k: (d.querySelector('.opt.right .k') || {}).textContent })).filter((x) => x.wrong));
        picked.forEach((c) => assert(review.some((r) => r.wrong === c.text && r.right === c.right && r.v.replace(/^.*正解：\s*/, '').split(', ').indexOf(r.k) >= 0), `成績頁回顧找不到 ${c.id} 的「${c.text}」：${JSON.stringify(review).slice(0, 300)}`));
        // 錯題本「依測驗」展開
        await nav(p, 'mistakes'); await click(p, '[data-mkview="sess"]'); await sleep(150);
        await ev(p, () => { const d = document.querySelector('details.sess'); if (!d.open) d.querySelector('summary').click(); }); await sleep(100);
        const mk = await ev(p, async () => { const out = []; for (const d of document.querySelectorAll('details.sess details.mz')) { d.querySelector('summary').click(); await new Promise((r) => setTimeout(r, 60)); const w = d.querySelector('.opt.wrong span:nth-child(2)'), r = d.querySelector('.opt.right span:nth-child(2)'); if (w) out.push({ wrong: w.textContent, right: r && r.textContent }); } return out; });
        picked.forEach((c) => assert(mk.some((r) => r.wrong === c.text && r.right === c.right), `錯題本找不到 ${c.id} 的「你的答案＝${c.text}」：${JSON.stringify(mk).slice(0, 300)}`));
        return picked.map((c) => `${c.id}：顯示第 ${c.at + 1} 個＝原序號 ${c.orig}`).join('；');
      });
      await check('[D-01][repro] 整份考古題照原卷順序不洗', async () => {
        await nav(p, 'quiz'); await click(p, '[data-tmode="paper"]'); await sleep(100); await click(p, '[data-tstart]'); await sleep(200);
        const r = await ev(p, () => { let n = 0, bad = 0; for (let i = 0; i < 12; i++) { const bs = [...document.querySelectorAll('.opts .opt')]; if (bs.length) { n++; if (bs.map((b) => b.dataset.opt).join() !== bs.map((_, k) => k).join()) bad++; bs[0].click(); } document.querySelector('[data-qnav="1"]').click(); } return { n, bad }; });
        await click(p, '[data-tmode="drill"]'); await sleep(100);
        assert(r.n >= 8 && r.bad === 0, JSON.stringify(r)); return `${r.n} 題選擇題都照原順序`;
      });
    }
    await check(`[${unit}] 無例外`, async () => { const e = errs(p); assert(!e.length, e.slice(0, 3).join(' | ')); });
    await p.close();
  }
}

// ---------- D-03：選項數不寫死 ----------
if (want('D-03')) {
  const p = await open('neuro', 'quiz');
  const gotoQ = async (id) => { await ev(p, (id) => { const m = window.VR.Store.mem; m.qwrong = {}; m.qwrong[id] = { n: 1, ts: Date.now() }; window.VR.Store.save(); }, id); await nav(p, 'home'); await nav(p, 'mistakes'); await click(p, '[data-mkview="qs"]'); await sleep(150); await click(p, `[data-redo="${id}"]`); await sleep(300); const c = await ev(p, () => (window.VR.quizQ() || {}).id); assert(c === id, '跳到 ' + c + ' 而不是 ' + id); };
  await check('[D-03][neuro] 5 選項考古題：代號 A–E、數字鍵 5 選得到第 5 個、判定不出現 undefined', async () => {
    const q5 = await ev(p, () => (window.VR_DATA.quiz.find((q) => q.type === 'mc' && q.opts.length === 5) || {}).id); assert(q5, '題庫裡沒有 5 選項題');
    await gotoQ(q5);
    const before = await ev(p, () => [...document.querySelectorAll('.opts .opt')].map((b) => [b.querySelector('.k').textContent, +b.dataset.opt]));
    assert(before.map((x) => x[0]).join('') === 'ABCDE', '代號：' + JSON.stringify(before));
    await p.pressKey('5'); await sleep(120);
    const r = await ev(p, (id) => { const q = window.VR_DATA.quiz.find((x) => x.id === id), bs = [...document.querySelectorAll('.opts .opt')]; return { v: document.querySelector('.verdict').textContent, rightAt: bs.findIndex((b) => +b.dataset.opt === q.ans), fifth: +bs[4].dataset.opt, ans: q.ans, picked: bs.findIndex((b) => b.classList.contains('wrong')), n: window.VR.Store.mem.sessions.reduce((a, x) => a + x.n, 0) }; }, q5);
    assert(!/undefined/.test(r.v), r.v);
    assert(r.v.replace(/^.*正解：\s*/, '') === 'ABCDE'[r.rightAt], `判定「${r.v}」，正解在第 ${r.rightAt + 1} 個`);
    assert(r.n === 1 && (r.fifth === r.ans ? r.picked < 0 && r.rightAt === 4 : r.picked === 4), '按 5 應該選到顯示的第 5 個：' + JSON.stringify(r)); // 作答流水已不寫（b10 #3）：看畫面上標成選錯的是第幾個
    return `${q5}：按 5 → ${r.v}`;
  });
  await check('[D-03／b6-D3][neuro] 是非題（2 選項）：數字鍵 3、4、9 不作答、不記錯；2 選到第 2 個', async () => {
    const tf = await ev(p, () => (window.VR_DATA.quiz.find((q) => q.type === 'mc' && q.opts.length === 2) || {}).id); assert(tf, '題庫裡沒有是非題');
    await gotoQ(tf);
    const nAns = 'window.VR.Store.mem.sessions.reduce((a, x) => a + x.n, 0)';
    const a0 = await ev(p, (nAns) => ({ att: eval(nAns), order: [...document.querySelectorAll('.opts .opt')].map((b) => +b.dataset.opt) }), nAns);
    assert(a0.order.join() === '0,1', '是非題不洗：' + a0.order);
    for (const k of ['3', '4', '9']) { await p.pressKey(k); await sleep(80); }
    const a1 = await ev(p, (id, nAns) => ({ att: eval(nAns), v: !!document.querySelector('.verdict'), n: window.VR.Store.mem.qwrong[id].n }), tf, nAns);
    assert(a1.att === a0.att && !a1.v && a1.n === 1, '按 3／4／9 不該作答：' + JSON.stringify(a1));
    await p.pressKey('2'); await sleep(120);
    const a2 = await ev(p, (nAns) => ({ att: eval(nAns), wrongAt: [...document.querySelectorAll('.opts .opt')].findIndex((b) => b.classList.contains('wrong')), v: document.querySelector('.verdict').textContent, ans: window.VR_DATA.quiz.find((x) => x.id === window.VR.quizQ().id).ans }), nAns);
    assert(a2.att === a0.att + 1 && /正解：[AB]$/.test(a2.v) && (a2.ans === 1 ? a2.wrongAt < 0 : a2.wrongAt === 1), JSON.stringify(a2));
    return `${tf}：3／4／9 無反應，2 → ${a2.v}`;
  });
  await check('[neuro] 無例外', async () => { const e = errs(p); assert(!e.length, e.slice(0, 3).join(' | ')); });
  await p.close();
}

// ---------- D-07、D-08：看圖指認 ----------
if (want('D-07')) {
  // 只把一個構造設成弱點 → 範圍「只考弱點」就只出它
  const only = async (p, name) => { const k = await ev(p, (name) => { const U = window.VR_DATA.units, k = Object.keys(U).find((k) => U[k].content && U[k].tier !== 'ref' && U[k].en.replace(/\s*\(.*?\)\s*/g, ' ').trim().toLowerCase() === name); if (!k) return null; window.VR.Store.mem.units = {}; window.VR.Store.mem.units[k] = { weak: true, wrong: 1, streak: 0 }; return k; }, name); if (!k) return null; await p.selectOption('#spGrp', 'all'); await sleep(60); await p.selectOption('#spGrp', 'weak'); await sleep(150); return k; };
  const type = async (p, txt) => { await ev(p, (t) => { document.getElementById('spIn').value = t; document.querySelector('[data-sp-send]').click(); }, txt); await sleep(120); return ev(p, () => ({ v: (document.querySelector('.verdict') || {}).textContent || null, close: /Very close/.test(document.querySelector('.work-body').textContent) })); };
  const PAIRS = { bone: [['external acoustic meatus', 'internal acoustic meatus'], ['major palatine foramen', 'minor palatine foramen'], ['occipital bone', 'exoccipital bone'], ['temporal bone', 'temporal line']], neuro: [['mesencephalon', 'metencephalon'], ['telencephalon', 'myelencephalon']], muscle: [['sternohyoideus', 'sternothyroideus'], ['internal carotid artery', 'external carotid artery']], repro: [['mesometrium', 'myometrium']], avian: [['external iliac vein', 'internal iliac vein']] };
  for (const unit of Object.keys(PAIRS)) {
    const p = await open(unit, 'spot');
    await p.selectOption('#spType', 'fill'); await sleep(100);
    await check(`[D-07][${unit}] 填另一個真實構造的名字（只差一兩個字母）要判錯，而且不給「差一點」重試`, async () => {
      const out = [];
      for (const [want, other] of PAIRS[unit]) {
        const k = await only(p, want); assert(k, '找不到構造 ' + want);
        const r = await type(p, other); const st = await ev(p, (k) => window.VR.Store.mem.units[k], k);
        assert(r.v === '答錯' && !r.close && st.streak === 0 && st.weak, `題目 ${want}，填「${other}」→ ${JSON.stringify(r)} ${JSON.stringify(st)}`);
        out.push(`${want} ← ${other}：答錯`);
      }
      return out.join('；');
    });
    if (unit === 'bone') await check('[D-07][bone] 真的只是拼錯（差 1–2 個字母、不像別的構造）仍然算對；大小寫、冠詞、去掉 bone 也算對', async () => {
      const out = [];
      for (const [want, typed] of [['external acoustic meatus', 'externl acoustic meatus'], ['external acoustic meatus', 'External Acoustic Meatuss'], ['occipital bone', 'ocipital bone'], ['occipital bone', 'the occipital'], ['temporal bone', 'TEMPORAL BONE']]) {
        assert(await only(p, want), '找不到構造 ' + want);
        const r = await type(p, typed); assert(r.v === '答對', `題目 ${want}，填「${typed}」→ ${JSON.stringify(r)}`); out.push(`${typed}：答對`);
      }
      return out.join('；');
    });
    await check(`[${unit}] 無例外`, async () => { const e = errs(p); assert(!e.length, e.slice(0, 3).join(' | ')); });
    await p.close();
  }
  for (const [unit, w, h, touch] of [['bone', 1280, 900, false], ['muscle', 390, 844, true]]) {
    const p = await open(unit, 'spot', w, h, touch);
    await p.selectOption('#spType', 'mc4'); await sleep(150);
    // 這題的選項裡有沒有正解：點第一個選項，作答後一定要有一個選項被標成正解
    const hasAnswer = async () => { const r = await ev(p, () => { const os = [...document.querySelectorAll('[data-sp-opt]')]; if (!os.length) return null; os[0].click(); return { n: os.length, right: document.querySelectorAll('.opt.right').length, uniq: new Set(os.map((o) => o.textContent)).size }; }); return r; };
    const acts = [
      ['換範圍', async (i) => { const v = await ev(p, (i) => { const s = document.querySelector('#spGrp'); return s.options[(i % (s.options.length - 2)) + 1].value; }, i); await p.selectOption('#spGrp', 'all'); await sleep(60); await p.selectOption('#spGrp', v); }],
      ['換出題（隨機↔整張圖）', async (i) => { await p.selectOption('#spScope', i % 2 ? 'rand' : 'sheet'); }],
      ['換圖', async (i) => { await p.selectOption('#spScope', 'sheet'); await sleep(60); const v = await ev(p, (i) => { const s = document.querySelector('#spView'); return s.options[(i * 3 + 1) % s.options.length].value; }, i); await p.selectOption('#spView', v); }],
      ['開始 10 分鐘測驗', async () => { await p.selectOption('#spScope', 'rand').catch(() => {}); await sleep(60); await click(p, '[data-tmode="t10"]'); await click(p, '[data-tstart]'); }, async () => { await click(p, '[data-tmode="drill"]'); }],
    ];
    for (const [name, act, undo] of acts) await check(`[D-08][${unit}${touch ? '／手機' : ''}] ${name}後的第一題：4 個選項裡有正解（各做 6 次）`, async () => {
      let n = 0;
      for (let i = 0; i < 6; i++) {
        await act(i); await sleep(200);
        if (name === '開始 10 分鐘測驗') { // 測驗中不顯示對錯：直接比選項和這題的構造
          const r = await ev(p, () => {
            const os = [...document.querySelectorAll('[data-sp-opt]')].map((o) => o.dataset.spOpt); if (os.length !== 4) return { os };
            document.querySelector('[data-sp-opt]').click(); // 答第一個選項，再從這次測驗的紀錄看這題考的是哪個構造
            const ss = window.VR.Store.mem.sessions, c = ss[ss.length - 1], miss = c.it.filter((x) => !x.sk).slice(-1)[0];
            return { os, target: c.ok >= 1 ? os[0] : (miss ? miss.s.split('|')[2] : null) };
          });
          assert(r.os.length === 4 && r.target && r.os.indexOf(r.target) >= 0, `第 ${i + 1} 次：正解 ${r.target} 不在選項 ${r.os} 裡`);
        } else {
          const r = await hasAnswer(); assert(r, '沒有選項'); assert(r.n === 4 && r.uniq === 4 && r.right >= 1, `第 ${i + 1} 次：${JSON.stringify(r)}（沒有任何選項被標成正解＝選項是上一題留下來的）`);
        }
        n++; if (undo) await undo();
      }
      return n + '/6';
    });
    await check(`[${unit}] 無例外`, async () => { const e = errs(p); assert(!e.length, e.slice(0, 3).join(' | ')); });
    await p.close();
  }
}

// ---------- D-09／B5-04：壞掉的學習紀錄 ----------
if (want('D-09')) {
  const p = await open('repro', 'quiz');
  const realQ = await ev(p, () => window.VR_DATA.quiz.filter((q) => q.type === 'mc').slice(0, 2).map((q) => q.id));
  const now = Date.now(), S = (o) => Object.assign({ id: 's' + Math.random(), k: 'quiz', m: 'drill', sc: '全部', t0: now - 60000, t1: now, n: 2, ok: 1, it: [] }, o);
  const cases = [
    ['qwrong 的值是 null', { qwrong: { [realQ[0]]: null } }],
    ['qwrong 的值是字串／n 不是數字', { qwrong: { [realQ[0]]: 'x', [realQ[1]]: { n: 'many' } } }],
    ['qwrong 有 constructor、__proto__ 這類鍵', { qwrong: { constructor: { n: 1, ts: now }, toString: { n: 2, ts: now } } }],
    ['sessions 的 it 裡有 null、數字、字串', { sessions: [S({ it: [null, 5, 'x', { q: realQ[0], a: 1 }] })] }],
    ['it 裡 s 不是字串／格式不對', { sessions: [S({ k: 'spot', it: [{ s: 123 }, { s: 'a|b' }, { s: {} }] })] }],
    ['it 裡 q 是 constructor／toString', { sessions: [S({ it: [{ q: 'constructor' }, { q: 'toString' }, { q: realQ[0], a: 0 }] })] }],
    ['session 的 n／ok／t0 是字串', { sessions: [S({ n: '5', ok: '9', t0: 'yesterday', it: [{ q: realQ[0] }] }), S({ n: '3', ok: '1', t0: String(now - 5000), it: [{ q: realQ[1] }] })] }],
    ['units 的值是字串、陣列、null', { units: { testis: 'weak', ovary: [1, 2], x: null, uterus: { weak: true, wrong: 'many', streak: {}, fsrs: 'bad' } } }],
    ['attempts 含 null、缺 ts、qid 不是字串', { attempts: [null, 5, { qid: realQ[0] }, { qid: realQ[0], ok: false, ts: 'x' }, { qid: {}, ts: now }, { qid: realQ[1], ok: false, ts: now }] }],
    ['5000 筆 sessions（讀檔時裁到 60）', { sessions: Array.from({ length: 5000 }, (_, i) => S({ id: 'big' + i, t0: now - i * 3600000, t1: now - i * 3600000 + 60000, it: [{ q: realQ[i % 2], a: 1 }] })) }],
    ['整份是陣列／qwrong、sessions、units 型別全錯', { qwrong: [1, 2], sessions: 'nope', units: 7, attempts: {}, prefs: 'x' }],
  ];
  for (const [name, patch] of cases) await check('[D-09][repro] 壞紀錄：' + name + ' → 每一頁都畫得出來、沒有例外', async () => {
    await ev(p, (patch) => { localStorage.setItem('VetRepro_v2', JSON.stringify(Object.assign({ v: 2, savedAt: Date.now() + 1e7, units: {}, attempts: [], qwrong: {}, sessions: [], prefs: {} }, patch))); }, patch);
    const t0 = p.getTelemetry().exceptions.length;
    await p.reload({ timeoutMs: 60000 }); await ready(p); await ev(p, () => { window.confirm = () => true; });
    const seen = [];
    for (const h of ['home', 'quiz', 'mistakes']) { await nav(p, h); seen.push(await ev(p, () => (document.querySelector('#work h1') || {}).textContent || null)); }
    for (const v of ['qs', 'units', 'sess']) { await click(p, `[data-mkview="${v}"]`); await sleep(120); }
    await ev(p, () => { const d = document.querySelector('details.sess'); if (d) { if (!d.open) d.querySelector('summary').click(); const z = d.querySelector('details.mz summary'); if (z) z.click(); } }); await sleep(150);
    const st = await ev(p, () => { const m = window.VR.Store.mem; return { ss: m.sessions.length, badIt: m.sessions.some((s) => s.it.some((x) => !x || typeof x !== 'object' || (x.s == null ? typeof x.q !== 'string' : typeof x.s !== 'string'))), nan: m.sessions.some((s) => !isFinite(s.n) || !isFinite(s.ok) || !isFinite(s.t0) || s.ok > s.n), badQw: Object.keys(m.qwrong).some((k) => !m.qwrong[k] || typeof m.qwrong[k].n !== 'number'), badge: document.querySelector('#work').textContent.indexOf('NaN') >= 0 || document.querySelector('#work').textContent.indexOf('undefined') >= 0 }; });
    const ex = p.getTelemetry().exceptions.slice(t0).map((e) => e.text || JSON.stringify(e)).filter((x) => !/cloud\.js|sync\.js|firebase|gstatic/i.test(x));
    assert(!ex.length, '例外：' + ex.slice(0, 2).join(' | ').slice(0, 300));
    assert(seen.every(Boolean), '有頁面沒畫出來：' + JSON.stringify(seen));
    assert(st.ss <= 60 && !st.badIt && !st.nan && !st.badQw && !st.badge, JSON.stringify(st));
    return `sessions=${st.ss}`;
  });
  await check('[B5-04] window.VR.normalize 對壞值安全（同步合併後會呼叫）', async () => {
    const r = await ev(p, (realQ) => { const N = window.VR.normalize, out = []; for (const x of [null, undefined, 5, 'x', [], { qwrong: { a: null, constructor: { n: 1 }, [realQ[0]]: { n: '2' } }, sessions: [{ id: 'x', t0: 1, it: [null, { q: 'toString' }, { q: realQ[0], a: 1 }] }, null, { id: 'y', it: 'no' }], units: { a: null, b: 'x', c: { weak: true } }, attempts: [null, { qid: realQ[0], ts: 5, ok: false }] }]) { const m = N(x); out.push({ units: Object.keys(m.units), qw: Object.keys(m.qwrong), qn: m.qwrong[realQ[0]] && m.qwrong[realQ[0]].n, ss: m.sessions.map((s) => s.it.length), att: m.attempts.length }); } return out; }, realQ);
    const last = r[r.length - 1];
    assert(r.slice(0, 5).every((x) => !x.units.length && !x.qw.length && !x.ss.length && !x.att), JSON.stringify(r.slice(0, 5)));
    assert(last.units.join() === 'c' && last.qw.join() === realQ[0] && last.qn === 2 && last.ss.join() === '1' && last.att === 1, JSON.stringify(last));
    return JSON.stringify(last);
  });
  await p.close();
}

// ---------- D-10：同一個單元開兩個分頁（同一個 browser context，共用 localStorage） ----------
if (want('D-10')) {
  const A = await open('repro', 'quiz');
  const tab2 = async () => { const t = await br.client.send('Target.createTarget', { url: 'about:blank', browserContextId: A.browserContextId }); const a = await br.client.send('Target.attachToTarget', { targetId: t.targetId, flatten: true }); const s = new PageSession(br, br.client, A.browserContextId, t.targetId, a.sessionId); await s.init(); return s; };
  const wrong = async (p, n, skip) => { const out = []; for (let i = 0; i < 60 && out.length < n; i++) { const id = await ev(p, (skip) => { const cur = window.VR.quizQ(), q = cur && window.VR_DATA.quiz.find((x) => x.id === cur.id); if (!q || q.type !== 'mc' || skip.indexOf(q.id) >= 0) return null; const acc = q.accept && q.accept.length ? q.accept : [q.ans]; document.querySelector('[data-opt="' + q.opts.map((_, k) => k).find((k) => acc.indexOf(k) < 0) + '"]').click(); return q.id; }, skip.concat(out)); if (id) out.push(id); await click(p, '[data-qnav="1"]'); await sleep(40); } return out; };
  const mem = (p) => ev(p, () => { const m = window.VR.Store.mem; return { ss: m.sessions.length, qw: Object.keys(m.qwrong).filter((k) => m.qwrong[k].n > 0), weak: Object.keys(m.units).filter((k) => m.units[k].weak).length }; });
  const disk = (p) => ev(p, () => { const l = JSON.parse(localStorage.getItem('VetRepro_v2') || 'null'); return l ? Object.keys(l.qwrong).filter((k) => l.qwrong[k].n > 0).length : 0; }); // 磁碟上的錯題數（作答流水已不寫，b10 #3）
  await check('[D-10][repro] 兩個分頁各自作答（B 較早開、沒重新整理）：後存的不蓋掉先存的，重新整理後兩邊的錯題都在', async () => {
    const B = await tab2(); await B.setViewport(1280, 900); await B.goto(srv.baseUrl + '/repro/index.html#quiz', { timeoutMs: 60000 }); await ready(B);
    const a = await wrong(A, 3, []); await sleep(300); const d1 = await disk(A);
    const b = await wrong(B, 2, a); await sleep(300); const d2 = await disk(B);
    const a2 = await wrong(A, 1, a.concat(b)); await sleep(300); const d3 = await disk(A);
    assert(a.length === 3 && b.length === 2 && a2.length === 1, '作答數不對');
    assert(d1 === 3 && d2 === 5 && d3 === 6, `磁碟上的錯題數應為 3 → 5 → 6，實際 ${d1} → ${d2} → ${d3}`);
    await B.reload({ timeoutMs: 60000 }); await ready(B); await A.reload({ timeoutMs: 60000 }); await ready(A);
    const all = a.concat(b, a2), mA = await mem(A), mB = await mem(B);
    for (const [n, m] of [['A', mA], ['B', mB]]) { const lost = all.filter((id) => m.qw.indexOf(id) < 0); assert(!lost.length && m.qw.length === 6 && m.ss === 2, `${n} 分頁重新整理後少了 ${lost.length} 題：${JSON.stringify(m)}`); }
    return `磁碟錯題數 3 → 5 → 6；重新整理後兩邊都是 sessions=2、錯題 6`;
  });
  await check('[D-10][repro] 無例外', async () => { const e = errs(A); assert(!e.length, e.slice(0, 3).join(' | ')); });
  await A.close();
}

await br.close(); srv.close();
for (const r of results) console.log(r[0] + '  ' + r[1] + (r[2] ? '  →  ' + r[2] : ''));
console.log(`\n${results.length - failures}/${results.length} passed`);
process.exit(failures ? 1 : 0);
