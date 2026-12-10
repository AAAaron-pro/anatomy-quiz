// 錯題本 E2E（2026-12-03）：每次測驗分開記錄（刷單題、計時測驗）、依測驗／答錯的題目／弱點單元三個分頁、
// 公母與標示等級篩選、「重做」直接跳到那一題（含延伸題）、弱點單元按鈕叫「複習」、手機版不溢出且按鈕 ≥ 44px。
// 用法：node tests/e2e_mistakes.mjs
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startStaticServer, launchChrome } from './cdp_helper.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = []; let failures = 0;
async function check(name, fn) { if (process.env.DBG) console.log("..", name); try { await fn(); results.push(['PASS', name]); } catch (e) { failures++; results.push(['FAIL', name, String(e.message || e).slice(0, 400)]); } }
const assert = (ok, msg) => { if (!ok) throw new Error(msg); };

const srv = await startStaticServer(ROOT);
const br = await launchChrome();
const ev = (p, fn, ...a) => p.evalFn(fn, ...a);
const click = (p, sel) => ev(p, (s) => { const el = document.querySelector(s); if (!el) throw new Error('找不到 ' + s); el.click(); }, sel);
async function ready(p) { for (let i = 0; i < 20; i++) { try { await p.evalJs('1', { timeoutMs: 4000 }); return; } catch (e) { await sleep(500); } } throw new Error('頁面一直沒有回應'); }
const errs = (p) => { const t = p.getTelemetry(); return [...t.consoleErrors.map((e) => e.text), ...t.exceptions.map((e) => e.text || JSON.stringify(e))].filter((x) => !/firebase|gstatic|googleapis|fonts/i.test(x)); };
// 故意答錯目前這題（選擇題選錯的選項、填空寫錯字）；回傳題號，不能答的題回傳 null
const answerWrong = (p) => ev(p, () => {
  const cur = window.VR.quizQ(); if (!cur) return null;
  const q = window.VR_DATA.quiz.find((x) => x.id === cur.id);
  if (q.type === 'mc') { const acc = q.accept && q.accept.length ? q.accept : [q.ans]; const i = [0, 1, 2, 3].find((k) => acc.indexOf(k) < 0); document.querySelector('[data-opt="' + i + '"]').click(); return q.id; }
  if (q.type === 'cloze') { document.getElementById('clozeIn').value = 'zzzz'; document.querySelector('[data-cloze]').click(); return q.id; }
  return null;
});
const nav = (p, h) => ev(p, (x) => { location.hash = x; }, h);
const curId = (p) => ev(p, () => (window.VR.quizQ() || {}).id || null);

for (const [label, w, h, touch] of [['desktop', 1440, 900, false], ['phone', 390, 844, true]]) {
  const p = await br.newPage(); await p.setViewport(w, h, { mobile: touch, hasTouch: touch });
  await p.goto(srv.baseUrl + '/repro/#quiz', { timeoutMs: 60000 }); await sleep(1500); await ready(p);
  await ev(p, () => { window.confirm = () => true; localStorage.clear(); });
  const wrongDrill = [], wrongTest = [];

  await check(`[${label}] 刷單題與 10 分鐘測驗各記成一次，錯題分開存`, async () => {
    for (let i = 0; i < 30 && wrongDrill.length < 3; i++) { const id = await answerWrong(p); if (id) wrongDrill.push(id); await click(p, '[data-qnav="1"]'); }
    await click(p, '[data-tmode="t10"]'); await click(p, '[data-tstart]'); await sleep(200);
    for (let i = 0; i < 6 && wrongTest.length < 2; i++) { const id = await answerWrong(p); if (id) wrongTest.push(id); else await click(p, '[data-qnav="1"]'); await sleep(80); }
    await click(p, '[data-tfinish]'); await sleep(200);
    const ss = await ev(p, () => window.VR.Store.mem.sessions.map((s) => ({ m: s.m, n: s.n, w: s.it.filter((x) => !x.sk).map((x) => x.q), sk: s.it.filter((x) => x.sk).length, done: !!s.done })));
    assert(ss.length === 2, '應有 2 次：' + JSON.stringify(ss));
    assert(ss[0].m === 'drill' && ss[0].w.join() === wrongDrill.join(), '刷單題錯題：' + JSON.stringify(ss[0]) + ' 期望 ' + wrongDrill);
    assert(ss[1].m === 't10' && ss[1].done && ss[1].w.join() === wrongTest.join() && ss[1].sk === 15 - ss[1].n, '測驗錯題／未作答：' + JSON.stringify(ss[1]));
  });

  await check(`[${label}] 錯題頁預設「依測驗」：最近一次展開、按日期分組、展開錯題才載入詳解`, async () => {
    await nav(p, '#mistakes'); await sleep(600);
    const s = await ev(p, () => ({
      tabs: [...document.querySelectorAll('[data-mkview]')].map((b) => b.textContent.replace(/\s+/g, ' ').trim() + (b.getAttribute('aria-pressed') === 'true' ? '*' : '')),
      sess: [...document.querySelectorAll('details.sess')].map((d) => ({ t: d.querySelector('.ss-t b').textContent, w: d.querySelector('.ss-w').textContent, open: d.open, rows: d.querySelectorAll('.mz').length })),
      day: (document.querySelector('.mk-day') || {}).textContent || '',
    }));
    assert(/^依測驗\*$/.test(s.tabs[0]) && /^答錯的題目 \d+$/.test(s.tabs[1]) && /^弱點構造 \d+$/.test(s.tabs[2]), '分頁：' + s.tabs);
    assert(s.sess.length === 2 && s.sess[0].t === '10 分鐘測驗' && s.sess[0].open && !s.sess[1].open, '測驗清單：' + JSON.stringify(s.sess));
    assert(s.sess[0].w === '錯 ' + wrongTest.length, '測驗錯題數（不含未作答）：' + s.sess[0].w);
    assert(s.sess[1].t === '刷題' && s.sess[1].w === '錯 ' + wrongDrill.length, '刷單題錯題數：' + JSON.stringify(s.sess[1]));
    assert(/^今天 /.test(s.day), '日期分組：' + s.day);
    await ev(p, () => document.querySelectorAll('details.sess')[1].querySelector('summary').click()); await sleep(100);
    await ev(p, () => document.querySelectorAll('details.sess')[1].querySelector('.mz summary').click()); await sleep(150);
    const b = await ev(p, () => { const d = document.querySelectorAll('details.sess')[1].querySelector('.mz'); return { v: !!d.querySelector('.verdict.no'), ex: !!d.querySelector('.explain'), wrongOpt: !!d.querySelector('.opt.wrong') || !!d.querySelector('#clozeIn[readonly]'), note: !!d.querySelector('[data-qnote]') }; });
    assert(b.v && b.ex && b.wrongOpt && !b.note, '展開錯題：' + JSON.stringify(b));
    const one = await ev(p, () => { const d = document.querySelectorAll('details.sess')[1].querySelector('.mz [data-redo1]'); d.click(); return d.dataset.redo1; }); await sleep(400);
    assert((await curId(p)) === one, '「重做這題」沒有跳到那題');
    const cnt = await ev(p, () => ({ n: document.querySelector('.wh-count .mono').textContent.trim(), sel: (document.querySelector('#qScope option:checked') || {}).textContent || '' }));
    assert(cnt.n === '1 / 1' && /^重做這一題（1）$/.test(cnt.sel), '「重做這題」應該只有這一題（D-14a）：' + JSON.stringify(cnt));
    await nav(p, '#mistakes'); await sleep(300);
  });

  await check(`[${label}] 公母、標示等級篩選：數字對得上、列出的都符合`, async () => {
    const r = await ev(p, () => {
      const n = (sel) => +document.querySelector(sel + ' .mono').textContent;
      return { all: n('[data-mksex="all"]'), M: n('[data-mksex="M"]'), F: n('[data-mksex="F"]'), tiers: ['key', 'note', 'base'].map((t) => n('[data-mktier="' + t + '"]')) };
    });
    assert(r.all > 0 && r.M + r.F === r.all, '公母數字：' + JSON.stringify(r));
    const sex = r.M ? 'M' : 'F', lab = sex === 'M' ? '公畜' : '母畜';
    await click(p, '[data-mksex="' + sex + '"]'); await sleep(100);
    const s = await ev(p, (lab) => { document.querySelectorAll('details.sess').forEach((d) => { d.open = true; }); const rows = [...document.querySelectorAll('.mz')]; return { n: rows.length, bad: rows.filter((x) => !x.querySelector('.mk-tags').textContent.includes(lab)).length, pressed: document.querySelector('[data-mksex][aria-pressed="true"]').dataset.mksex }; }, lab);
    assert(s.n === r[sex] && !s.bad && s.pressed === sex, '篩選後：' + JSON.stringify(s));
    await click(p, '[data-mksex="all"]');
  });

  await check(`[${label}] 「重做這次的錯題」跳到測驗、只出這次錯的題`, async () => {
    await ev(p, () => { const d = document.querySelectorAll('details.sess')[1]; d.open = true; d.querySelector('[data-sredo]').click(); }); await sleep(400);
    const s = await ev(p, () => ({ hash: location.hash, sel: (document.querySelector('#qScope option:checked') || {}).textContent || '', count: document.querySelector('.wh-count .mono').textContent.trim() }));
    const id = await curId(p);
    assert(s.hash === '#quiz' && /^重做 .* 的錯題（\d+）$/.test(s.sel) && wrongDrill.includes(id) && s.count === '1 / ' + wrongDrill.length, JSON.stringify(s) + ' ' + id);
  });

  await check(`[${label}] 答錯的題目：按哪題的「重做」就跳到那一題（延伸題也是）`, async () => {
    const ext = await ev(p, () => { const q = window.VR_DATA.quiz.find((x) => x.ext && (x.type === 'mc' || x.type === 'cloze')); window.VR.Store.mem.qwrong[q.id] = { n: 1, ts: Date.now() + 5000 }; return q.id; });
    await nav(p, '#mistakes'); await sleep(300);
    await click(p, '[data-mkview="qs"]'); await sleep(150);
    for (const target of [ext, wrongTest[1] || wrongDrill[1]]) {
      await ev(p, (t) => document.querySelector('[data-redo="' + t + '"]').click(), target); await sleep(400);
      const id = await curId(p);
      assert(id === target, '跳到 ' + id + '，應該是 ' + target);
      await nav(p, '#mistakes'); await sleep(300);
    }
  });

  await check(`[${label}] 弱點單元分頁：按鈕叫「複習」，按了到複習頁`, async () => {
    await click(p, '[data-mkview="units"]'); await sleep(150);
    const t = await ev(p, () => [...document.querySelectorAll('.item [data-drill]')].map((b) => b.textContent));
    assert(t.length && t.every((x) => x === '複習'), '按鈕：' + t.slice(0, 3));
    await click(p, '.item [data-drill]'); await sleep(300);
    assert(await ev(p, () => location.hash === '#review'), '沒到複習頁');
    await nav(p, '#mistakes'); await sleep(300);
    assert(await ev(p, () => document.querySelector('[data-mkview="units"]').getAttribute('aria-pressed') === 'true'), '分頁沒記住');
    await click(p, '[data-mkview="sess"]');
  });

  if (label === 'desktop') await check('[desktop] 這個功能上線前的作答（attempts）依時間自動分段，列成「較早的練習」', async () => {
    const qid = await ev(p, () => { const m = window.VR.Store.mem, q = window.VR_DATA.quiz[0], t = m.sessSince - 3 * 864e5; m.attempts.push({ qid: q.id, ok: false, ts: t }, { qid: q.id, ok: true, ts: t + 60000 }); return q.id; });
    await nav(p, '#home'); await sleep(100); await nav(p, '#mistakes'); await sleep(300);
    const s = await ev(p, () => [...document.querySelectorAll('details.sess')].map((d) => d.querySelector('.ss-t b').textContent + '|' + d.querySelector('.ss-m').textContent));
    assert(s.length === 3 && /^較早的練習\|.*答對 1\/2/.test(s[2]), JSON.stringify(s) + qid);
  });

  // 12-10 第 7 項（b11 觀察：錯題本展開時選項代號與作答當時不同）：作答時記下顯示順序 it.o，錯題本與重做照它顯示
  if (label === 'desktop') await check('[desktop] 錯題本展開與「重做這題」照作答當時的選項順序與代號；壞的 o 被 normalize 丟掉', async () => {
    const newRound = () => ev(p, () => { const s = document.getElementById('qScope'); s.value = 'all'; s.dispatchEvent(new Event('change', { bubbles: true })); });
    await nav(p, '#quiz'); await sleep(300); await newRound(); await sleep(150);
    const got = [];
    for (let i = 0; i < 60 && got.length < 3; i++) {
      const r = await ev(p, () => {
        const cur = window.VR.quizQ(), q = cur && window.VR_DATA.quiz.find((x) => x.id === cur.id);
        if (!q || q.type !== 'mc' || window.VR.optFixed(q)) return null;
        return { id: q.id, shown: [...document.querySelectorAll('button.opt')].map((b) => +b.dataset.opt) };
      });
      if (r && r.shown.join() !== r.shown.slice().sort().join()) { if ((await answerWrong(p)) === r.id) got.push(r); }
      await click(p, '[data-qnav="1"]'); await sleep(40);
    }
    assert(got.length === 3, '找不到 3 題有洗牌的選擇題：' + got.length);
    const rec = await ev(p, (ids) => ids.map((id) => { let o = null; window.VR.Store.mem.sessions.forEach((s) => s.it.forEach((x) => { if (x.q === id && x.o) o = x.o; })); return o && o.join(); }), got.map((g) => g.id));
    assert(rec.every((o, i) => o === got[i].shown.join()), '紀錄的 o 和作答時的順序不同：' + JSON.stringify(rec) + ' 期望 ' + JSON.stringify(got.map((g) => g.shown.join())));
    await newRound(); await sleep(150); // 換一輪：目前的洗牌表換新，沒有 o 就會重洗
    await nav(p, '#mistakes'); await sleep(400); await click(p, '[data-mkview="sess"]'); await sleep(150);
    const shownMz = await ev(p, (ids) => {
      document.querySelectorAll('details.sess').forEach((d) => { d.open = true; });
      const out = {};
      for (const d of document.querySelectorAll('details.mz')) {
        const [sid, i] = d.dataset.mz.split('~'), s = window.VR.Store.mem.sessions.find((x) => x.id === sid), x = s && s.it[+i];
        if (!x || ids.indexOf(x.q) < 0 || out[x.q]) continue; // 依測驗是新的在前：同一題在較早的測驗也錯過（各自記了當時的順序），只看最近這次
        d.open = true; d.dispatchEvent(new Event('toggle'));
        const q = window.VR_DATA.quiz.find((y) => y.id === x.q), opts = [...d.querySelectorAll('button.opt')];
        out[x.q] = { ord: opts.map((b) => +b.dataset.opt).join(), keys: opts.map((b) => b.querySelector('.k').textContent).join(''), right: (d.querySelector('.verdict.no').textContent.match(/正解：(\S+)/) || [])[1], ans: q.accept && q.accept.length > 1 ? null : q.ans };
      }
      return out;
    }, got.map((g) => g.id));
    for (const g of got) {
      const m = shownMz[g.id];
      assert(m && m.ord === g.shown.join(), g.id + ' 錯題本順序 ' + (m && m.ord) + '，作答時 ' + g.shown.join());
      assert(m.keys === 'ABCDEFGH'.slice(0, g.shown.length), '代號：' + m.keys);
      if (m.ans != null) assert(m.right === 'ABCDEFGH'[g.shown.indexOf(m.ans)], g.id + ' 正解代號 ' + m.right);
    }
    await ev(p, (id) => { const d = [...document.querySelectorAll('details.mz')].find((x) => x.open && x.querySelector('[data-redo1="' + id + '"]')); d.querySelector('[data-redo1]').click(); }, got[0].id); await sleep(400);
    const redo = await ev(p, () => ({ id: (window.VR.quizQ() || {}).id, ord: [...document.querySelectorAll('button.opt')].map((b) => +b.dataset.opt).join() }));
    assert(redo.id === got[0].id && redo.ord === got[0].shown.join(), '重做這題的順序：' + JSON.stringify(redo) + ' 期望 ' + got[0].shown.join());
    const n = await ev(p, (id) => window.VR.normalize({ sessions: [{ id: 'x', t0: 1, it: [[0, 0, 1], [1, 0], Array.from({ length: 9 }, (_, i) => i), ['1', '0'], [2, 0, 1], 'abc', [0.5, 1]].map((o) => ({ q: id, o })) }] }).sessions[0].it.map((x) => x.o ? x.o.join() : '-').join('|'), got[0].id);
    assert(n === '-|1,0|-|-|2,0,1|-|-', 'normalize 對 o 的白名單：' + n);
    await nav(p, '#mistakes'); await sleep(300);
  });

  if (label === 'phone') await check('[phone] 錯題頁沒有橫向溢出，按鈕 ≥ 44px', async () => {
    await ev(p, () => document.querySelectorAll('details.sess').forEach((d) => { d.open = true; })); await sleep(100);
    const s = await ev(p, () => {
      const small = [], W = innerWidth;
      for (const el of document.querySelectorAll('#work button, #work a[href], #work summary')) {
        const r = el.getBoundingClientRect(); if (!r.width || r.top > innerHeight || el.closest('.zhv')) continue;
        if (r.height < 43.5 || (el.tagName !== 'SUMMARY' && r.width < 43.5)) small.push(el.className + ' ' + el.textContent.trim().slice(0, 10) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height));
      }
      return { small, wide: [...document.querySelectorAll('#work *')].filter((el) => el.getBoundingClientRect().right > W + 1 && !el.closest('.filter,.crop')).map((el) => el.className).slice(0, 5) };
    });
    assert(!s.small.length && !s.wide.length, JSON.stringify(s));
  });

  await check(`[${label}] 沒有 console 錯誤`, async () => { const e = errs(p).filter((x) => !/^404 |\.webp/.test(x)); assert(!e.length, e.join(' | ')); });
  await p.close();
}

await br.close(); srv.close();
for (const r of results) console.log(r.join('  '));
console.log(`\n${results.length - failures}/${results.length} passed`);
process.exit(failures ? 1 : 0);
