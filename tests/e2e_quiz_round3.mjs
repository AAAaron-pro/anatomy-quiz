// 紅隊第 3 輪（b9 mutation、b10、b11、b12、b8）擋下的 runtime/app.js 刷題／計時／匯入／Store 缺陷的回歸測試：
//   K-A*  b9/killers/app_killers.mjs 併進來（K-A16 改成「作答流水只留 sessSince 之前」）
//   N-01 看圖指認寫成別單元的構造要判錯（runtime/names.js 與各單元 data.js 一致、載入成本）
//   N-02／N-03／A30（D-19）計時：時鐘往回再撥回不自動交卷、往回期間照樣能作答；睡眠（牆上時鐘多走）照樣時間到交卷
//   N-04／A14（D-11）計時測驗作答後 0.4 秒內的真實點擊一律不算（第二下選項、圖片放大）
//   N-05 介面字中文   N-06 填圖卷寫到一半換模式／換圖要確認   N-07 壞檔的錯題清單裁長度、模式欄白名單
//   N-08（b10 #3、D-17）作答不再寫 attempts、讀檔只留 sessSince 之前的、sessions 裁到 60
//   N-09（b10 #1）匯入照確認列上寫的合併／取代做   N-10 匯入說明用語
//   B12-01 IndexedDB 晚到的紀錄併進記憶體（idb_late V1、V2）   B12-02 無標記舊備份的單元判斷
//   B12-06 小部位併進主單元：弱點 OR、錯次相加；純改名取較新；搬過又出現的不重複相加
//   A23 存檔前併入別的分頁存的紀錄   A24 storage 事件併入   D-20 弱點兩次答對相隔 30 分鐘才移除
//   B8-05 設定「清除這台裝置上的紀錄」：兩段確認、清全部單元進度與筆記
// 用法：node tests/e2e_quiz_round3.mjs   （只跑一段：ONLY=N-01,B12-01 node tests/e2e_quiz_round3.mjs；段名見下面各 want(...)）
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startStaticServer, launchChrome, PageSession } from './cdp_helper.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = []; let failures = 0;
async function check(name, fn) { if (process.env.DBG) console.log('..', name); try { const note = await fn(); results.push(['PASS', name, note || '']); } catch (e) { failures++; results.push(['FAIL', name, String(e.message || e).slice(0, 400)]); } }
const assert = (ok, msg) => { if (!ok) throw new Error(msg); };
const want = (tag) => !process.env.ONLY || process.env.ONLY.split(',').indexOf(tag) >= 0;

const srv = await startStaticServer(ROOT);
const br = await launchChrome();
const ev = (p, fn, ...a) => p.evalFn(fn, ...a);
const click = (p, sel) => ev(p, (s) => { const el = document.querySelector(s); if (!el) throw new Error('找不到 ' + s); el.click(); }, sel);
async function ready(p, n = 60) { for (let i = 0; i < n; i++) { try { if (await p.evalJs('!!(window.VR && window.VR.Store && window.VR.Store.ready)', { timeoutMs: 4000 })) return; } catch (e) {} await sleep(250); } throw new Error('頁面沒有載入完成'); }
const errs = (p) => { const t = p.getTelemetry(); return [...t.consoleErrors.map((e) => e.text), ...t.exceptions.map((e) => e.text || JSON.stringify(e))].filter((x) => !/firebase|gstatic|googleapis|fonts|ERR_|Failed to load/i.test(x)); };
const VP = { desktop: [1280, 900, false], ipad: [820, 1180, true], phone: [390, 844, true] };
async function open(unit, hash, vp = 'desktop') {
  const [w, h, touch] = VP[vp];
  const p = await br.newPage(); await p.setViewport(w, h, { mobile: touch, hasTouch: touch });
  if (touch) await p.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await p.goto(srv.baseUrl + '/' + unit + '/index.html#' + hash, { timeoutMs: 60000 }); await ready(p);
  await ev(p, () => { localStorage.clear(); }); await p.reload({ timeoutMs: 60000 }); await ready(p);
  await ev(p, () => { window.confirm = () => true; });
  return p;
}
const nav = async (p, h) => { await ev(p, (x) => { location.hash = x; }, h); await sleep(250); };
// 同一個 browser context 的第二個分頁（共用 localStorage，storage 事件會互通）
const tab2 = async (A) => { const t = await br.client.send('Target.createTarget', { url: 'about:blank', browserContextId: A.browserContextId }); const a = await br.client.send('Target.attachToTarget', { targetId: t.targetId, flatten: true }); const s = new PageSession(br, br.client, A.browserContextId, t.targetId, a.sessionId); await s.init(); await s.setViewport(1280, 900); return s; };

// ---------- K：b9 app_killers（存活變異補的斷言） ----------
if (want('K')) {
  const only = async (p, name) => { const k = await ev(p, (name) => { const U = window.VR_DATA.units, k = Object.keys(U).find((k) => U[k].content && U[k].tier !== 'ref' && U[k].en.replace(/\s*\(.*?\)\s*/g, ' ').trim().toLowerCase() === name); if (!k) return null; window.VR.Store.mem.units = {}; window.VR.Store.mem.units[k] = { weak: true, wrong: 1, streak: 0 }; return k; }, name); if (!k) return null; await p.selectOption('#spGrp', 'all'); await sleep(60); await p.selectOption('#spGrp', 'weak'); await sleep(150); return k; };
  const type = async (p, txt) => { await ev(p, (t) => { document.getElementById('spIn').value = t; document.querySelector('[data-sp-send]').click(); }, txt); await sleep(120); return ev(p, () => (document.querySelector('.verdict') || {}).textContent || null); };
  for (const [id, unit, wantName, typed] of [['K-A03', 'neuro', 'mesencephalon', 'mezencephalon'], ['K-A04', 'muscle', 'sternohyoideus', 'sternothyoideus']]) {
    const p = await open(unit, 'spot'); await p.selectOption('#spType', 'fill'); await sleep(100);
    await check(`[${id}][${unit}] 拼法和正解、另一個構造一樣近（${typed}）要判錯`, async () => { assert(await only(p, wantName), '找不到 ' + wantName); const v = await type(p, typed); assert(v === '答錯', `題目 ${wantName} 填 ${typed} → ${v}`); return v; });
    await p.close();
  }
  const p = await open('repro', 'home');
  await check('[K-A19] VR.normalize：qwrong 的 n 不是數字就丟掉', async () => { const r = await ev(p, () => Object.keys(window.VR.normalize({ qwrong: { a: { n: 'abc', ts: 1 }, b: { n: 2, ts: 1 } } }).qwrong)); assert(r.join() === 'b', JSON.stringify(r)); });
  await check('[K-A16][N-08] VR.normalize：作答流水只留 sessSince 之前的（之後的不再寫、也不留）', async () => {
    const r = await ev(p, () => { const at = Array.from({ length: 2500 }, (_, i) => ({ qid: 'q' + i, ts: 1000 + i, ok: 1 })); const m = window.VR.normalize({ sessSince: 1500, attempts: at }); const z = window.VR.normalize({ attempts: at.slice(0, 3) }); return [m.attempts.length, m.attempts[0].ts, m.attempts[m.attempts.length - 1].ts, z.attempts.length]; });
    assert(r[0] === 500 && r[1] === 1000 && r[2] === 1499 && r[3] === 3, JSON.stringify(r)); return '2500 筆 sessSince=1500 → 留 ' + r[0] + ' 筆；沒有 sessSince 全留';
  });
  await check('[K-A26] VR.normalize：保留 prefs.npdTs', async () => { const r = await ev(p, () => window.VR.normalize({ prefs: { newPerDay: 30, npdTs: 123 } }).prefs.npdTs); assert(r === 123, String(r)); });
  await check('[K-A29] markRight：弱點兩次答對相隔不到 30 分鐘不算第二次', async () => {
    const r = await ev(p, () => { const k = window.VR.STUDY_UNITS[0]; window.VR.Store.mem.units[k] = { weak: true, streak: 1, wrong: 1, lastOkSession: Date.now() - 60000 }; window.VR.markRight(k); const u = window.VR.Store.mem.units[k]; return [u.weak, u.streak]; });
    assert(r[0] === true && r[1] === 1, JSON.stringify(r)); });
  await check('[D-20] markRight：相隔 30 分鐘以上的第二次答對就移除弱點', async () => {
    const r = await ev(p, () => { const k = window.VR.STUDY_UNITS[1]; window.VR.Store.mem.units[k] = { weak: true, streak: 1, wrong: 1, lastOkSession: Date.now() - 31 * 60000 }; window.VR.markRight(k); const u = window.VR.Store.mem.units[k]; return [u.weak, u.streak]; });
    assert(r[0] === false && r[1] === 2, JSON.stringify(r)); });
  await check('[K-A15][D-13] 重新整理後，沒交卷的計時測驗紀錄標成中途離開（quit=1），錯題本照樣列出', async () => {
    await ev(p, () => { const now = Date.now(), m = window.VR.Store.mem; m.sessSince = now - 10; m.sessions = [{ id: 's1', k: 'quiz', m: 't10', sc: '全部', t0: now - 5, t1: now, n: 3, ok: 1, it: [{ q: window.VR_DATA.quiz[0].id }] }]; window.VR.Store.save(); });
    await p.reload({ timeoutMs: 60000 }); await ready(p);
    const q = await ev(p, () => window.VR.Store.mem.sessions.map((s) => s.quit)); assert(q.length === 1 && q[0] === 1, JSON.stringify(q));
    await nav(p, 'mistakes'); const t = await ev(p, () => document.querySelector('#work').textContent); assert(/中途離開/.test(t), '錯題本沒寫中途離開');
  });
  await check('[K-A27] 改「每日新單元」要記下 npdTs', async () => {
    await nav(p, 'review');
    const has = await ev(p, () => !!document.getElementById('npd')); assert(has, '找不到 #npd');
    const r = await ev(p, () => { const s = document.getElementById('npd'), v = [...s.options].map((o) => o.value).find((v) => v !== s.value); s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); return window.VR.Store.mem.prefs.npdTs; });
    assert(r > Date.now() - 60000, String(r)); });
  await check('[K-A08] optFixed：選項或詳解提到選項位置（All of the above、The reverse、first option）的題不洗', async () => {
    const r = await ev(p, () => [
      { q: 'Which is true?', opts: ['Alpha', 'Beta', 'Gamma', 'All of the above'], explain: 'x', explainZh: '' },
      { q: 'Which is true?', opts: ['Alpha', 'Beta', 'Gamma', 'Delta'], explain: 'The first option is wrong.', explainZh: '' },
      { q: 'Which is true?', opts: ['Alpha goes up', 'The reverse', 'Gamma', 'Delta'], explain: 'x', explainZh: '' }].map((q) => window.VR.optFixed(q)));
    assert(r.every(Boolean), JSON.stringify(r));
    const real = await ev(p, () => window.VR_DATA.quiz.filter((q) => q.type === 'mc' && (q.opts || []).some((o) => /^(The )?[Rr]everse\.?$/.test(o))).map((q) => [q.id, window.VR.optFixed(q)]));
    assert(real.length && real.every((x) => x[1]), '生殖題庫裡選項是「The reverse」的題：' + JSON.stringify(real));
    return '題庫實例 ' + JSON.stringify(real);
  });
  await check('[K-A28] 清除刷題紀錄：本機錯題的時間比時鐘略超前（1 分鐘內）也要清掉', async () => {
    const r = await ev(p, () => { const m = window.VR.Store.mem, now = Date.now(); m.qwrong = { qa: { n: 1, ts: now + 60000 } }; window.VR.Store.save();
      const b = document.createElement('button'); b.id = 'clearQuizBtn'; document.body.appendChild(b); b.click(); b.click(); b.remove(); return Object.keys(window.VR.Store.mem.qwrong); });
    assert(r.length === 0, '還留著 ' + JSON.stringify(r));
  });
  await check('[K][repro] 無例外', async () => { const e = errs(p); assert(!e.length, e.slice(0, 3).join(' | ')); });
  await p.close();
}

// ---------- N-01：看圖指認寫成別單元的構造 ----------
if (want('N-01')) {
  await check('[N-01] runtime/names.js 和各單元 data.js 的構造英文名一致（不一致就跑 python3 scripts/spot_names.py）', async () => {
    const reg = vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'shared/units.js'), 'utf8') + ';window.HUB_UNITS', { window: {} });
    const set = new Set();
    for (const u of reg) { const f = path.join(ROOT, u.id, 'data.js'); if (!fs.existsSync(f)) continue; const s = fs.readFileSync(f, 'utf8'), d = JSON.parse(s.slice(s.indexOf('{'), s.lastIndexOf('}') + 1)); Object.values(d.units).forEach((x) => { if (typeof x.en === 'string' && x.en.trim()) set.add(x.en); }); }
    const got = vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'runtime/names.js'), 'utf8') + ';window.VR_NAMES', { window: {} });
    const wantL = [...set].sort(), miss = wantL.filter((x) => got.indexOf(x) < 0), extra = got.filter((x) => !set.has(x));
    assert(!miss.length && !extra.length, `缺 ${miss.length}（例 ${miss.slice(0, 3)}）、多 ${extra.length}（例 ${extra.slice(0, 3)}）`);
    return got.length + ' 個名稱、' + fs.statSync(path.join(ROOT, 'runtime/names.js')).size + ' bytes';
  });
  const p = await open('bone', 'spot'); await p.selectOption('#spType', 'fill'); await sleep(100);
  await check('[N-01] 進看圖指認才載入 names.js，載入成本小', async () => {
    await p.waitFor('!!window.VR_NAMES', 10000);
    const r = await ev(p, () => { const e = performance.getEntriesByType('resource').find((x) => /runtime\/names\.js/.test(x.name)); return e ? { ms: Math.round(e.duration), size: e.transferSize || e.encodedBodySize } : null; });
    assert(r && r.ms < 1000, JSON.stringify(r)); return `載入 ${r.ms}ms、${r.size} bytes`;
  });
  const only = async (name) => ev(p, (name) => { const U = window.VR_DATA.units, k = Object.keys(U).find((k) => U[k].content && U[k].tier !== 'ref' && U[k].en.replace(/\s*\(.*?\)\s*/g, ' ').trim().toLowerCase() === name); if (!k) return null; window.VR.Store.mem.units = {}; window.VR.Store.mem.units[k] = { weak: true, wrong: 1, streak: 0 }; return k; }, name);
  const typeIn = async (name, typed) => { assert(await only(name), '找不到 ' + name); await p.selectOption('#spGrp', 'all'); await sleep(60); await p.selectOption('#spGrp', 'weak'); await sleep(150); await ev(p, (t) => { document.getElementById('spIn').value = t; document.querySelector('[data-sp-send]').click(); }, typed); await sleep(120); return ev(p, () => (document.querySelector('.verdict') || {}).textContent || (document.querySelector('.work-body') || {}).textContent.match(/很接近[^再]*/)); };
  for (const [name, typed, ok] of [['ilium', 'ileum', false], ['frontal bone', 'frontal lobe', false], ['occipital bone', 'occipital lobe', false], ['ilium', 'ilium', true], ['frontal bone', 'frontl bone', true]]) {
    await check(`[N-01][bone] 題目 ${name} 填「${typed}」→ ${ok ? '答對' : '答錯（別單元的構造）'}`, async () => { const v = await typeIn(name, typed); assert(v === (ok ? '答對' : '答錯'), String(v)); return String(v); });
  }
  await check('[N-01][bone] 無例外', async () => { const e = errs(p); assert(!e.length, e.slice(0, 3).join(' | ')); });
  await p.close();
  // 別單元對同一個構造的寫法（單複數、英美拼法、ischiadic／ischiatic）不能因為跨單元比對變成答錯
  for (const [unit, name, typed] of [['avian', 'lingual papilla', 'lingual papillae'], ['avian', 'coeliac artery', 'celiac artery'], ['bone', 'ischiatic arch', 'ischiadic arch']]) {
    const q = await open(unit, 'spot'); await q.selectOption('#spType', 'fill'); await q.waitFor('!!window.VR_NAMES', 10000);
    await check(`[N-01][${unit}] 題目 ${name} 填別單元的同構造寫法「${typed}」→ 答對`, async () => {
      const k = await ev(q, (name) => { const U = window.VR_DATA.units, k = Object.keys(U).find((k) => U[k].content && U[k].tier !== 'ref' && U[k].en.replace(/\s*\(.*?\)\s*/g, ' ').trim().toLowerCase() === name); if (k) { window.VR.Store.mem.units = {}; window.VR.Store.mem.units[k] = { weak: true, wrong: 1, streak: 0 }; } return k; }, name);
      assert(k, '找不到 ' + name); await q.selectOption('#spGrp', 'all'); await sleep(60); await q.selectOption('#spGrp', 'weak'); await sleep(150);
      await ev(q, (t) => { document.getElementById('spIn').value = t; document.querySelector('[data-sp-send]').click(); }, typed); await sleep(120);
      const v = await ev(q, () => (document.querySelector('.verdict') || {}).textContent || null); assert(v === '答對', String(v)); return v;
    });
    await q.close();
  }
}

// ---------- N-02、N-03、A30（D-19）：計時測驗的時鐘 ----------
if (want('N-02')) {
  const p = await open('repro', 'quiz');
  await ev(p, () => { const real = Date.now.bind(Date); window.__off = 0; Date.now = () => real() + window.__off; });
  await click(p, '[data-tmode="t10"]'); await sleep(150); await click(p, '[data-tstart]'); await sleep(300);
  const state = () => ev(p, () => ({ left: (document.querySelector('#tleft') || {}).textContent || null, done: !!document.querySelector('.tscore'), answered: (window.VR.Store.mem.sessions.slice(-1)[0] || {}).n }));
  const secs = (t) => { const m = /^(\d+):(\d\d)$/.exec(t || ''); return m ? +m[1] * 60 + +m[2] : NaN; };
  const tapMc = async () => { // 真的點（isTrusted），不是 el.click()
    for (let i = 0; i < 20; i++) {
      const pt = await ev(p, () => { const b = document.querySelector('.opts [data-opt]'); if (!b) { const n = document.querySelector('[data-qnav="1"]'); if (n) n.click(); return null; } b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
      if (pt) { await p.clickPoint(pt.x, pt.y); return true; } await sleep(80);
    }
    return false;
  };
  await check('[N-03][A30] 系統時間往回 1 小時：倒數不跳、還是能作答（tapGuard 不會一直擋）', async () => {
    assert(await tapMc(), '點不到選項'); await sleep(300); // 先在正常時間答一題（T.lock 記下作答時間）
    const a0 = (await state()).answered || 0;
    await ev(p, () => { window.__off = -3600e3; }); await sleep(600);
    assert(await tapMc(), '點不到選項'); await sleep(700);
    assert(await tapMc(), '點不到選項'); await sleep(300);
    const s = await state();
    assert(a0 === 1 && s.answered === a0 + 2, `往回 1 小時後真點兩題（間隔 0.7 秒），作答數 ${a0} → ${s.answered}`);
    assert(secs(s.left) <= 600 && secs(s.left) >= 590 && !s.done, JSON.stringify(s));
    return `往回後倒數 ${s.left}、作答 ${a0} → ${s.answered}`;
  });
  await check('[N-02] 時鐘撥回正確時間：不會一下過了 1 小時而自動交卷', async () => {
    await ev(p, () => { window.__off = 0; }); await sleep(2500);
    const s = await state();
    assert(!s.done && secs(s.left) >= 585 && secs(s.left) <= 600, '撥回 2.5 秒後：' + JSON.stringify(s));
    return '撥回後倒數 ' + s.left;
  });
  await check('[N-02] 裝置睡著（牆上時鐘多走 11 分鐘、performance.now 沒走）：時間到照樣交卷', async () => {
    await ev(p, () => { window.__off = 11 * 60e3; }); await sleep(1600);
    const s = await state(); assert(s.done, JSON.stringify(s));
    const used = await ev(p, () => (document.querySelector('.tscore') || {}).textContent); return used.replace(/\s+/g, ' ').slice(0, 60);
  });
  await check('[N-02][repro] 無例外', async () => { const e = errs(p); assert(!e.length, e.slice(0, 3).join(' | ')); });
  await p.close();
}

// ---------- N-04、A14（D-11）：作答後 0.4 秒內的真實點擊 ----------
if (want('N-04')) {
  const p = await open('muscle', 'spot', 'ipad');
  await p.selectOption('#spType', 'mc4'); await sleep(150); await click(p, '[data-tmode="t10"]'); await sleep(200); await click(p, '[data-tstart]'); await sleep(400);
  const cnt = () => ev(p, () => (window.VR.Store.mem.sessions.slice(-1)[0] || {}).n || 0);
  const center = (sel) => ev(p, (sel) => { const b = document.querySelector(sel); if (!b) return null; b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, sel);
  await check('[N-04][A14][iPad] 選項點兩下（間隔 80ms）只算一題', async () => {
    const out = [];
    for (let k = 0; k < 4; k++) {
      const before = await cnt(), pt = await center('[data-sp-opt]'); assert(pt, '找不到選項');
      await p.clickPoint(pt.x, pt.y, { useTouch: true }); await sleep(80); await p.clickPoint(pt.x, pt.y, { useTouch: true }); await sleep(600);
      out.push((await cnt()) - before);
    }
    assert(out.every((d) => d === 1), '每次點兩下的作答數增加：' + out.join(','));
    return '+' + out.join(' +');
  });
  await check('[N-04][iPad] 作答後 0.4 秒內點圖不開放大圖；過了 0.4 秒點才開', async () => {
    const pt = await center('[data-sp-opt]'); await p.clickPoint(pt.x, pt.y, { useTouch: true }); await sleep(60);
    const im = await center('#qimg'); assert(im, '找不到 #qimg');
    await p.clickPoint(im.x, im.y, { useTouch: true }); await sleep(250);
    const z1 = await ev(p, () => !!document.querySelector('#zoom').open);
    await sleep(400); const im2 = await center('#qimg'); await p.clickPoint(im2.x, im2.y, { useTouch: true }); await sleep(250);
    const z2 = await ev(p, () => !!document.querySelector('#zoom').open);
    await ev(p, () => document.querySelector('#zoom').close());
    assert(!z1 && z2, `0.4 秒內：${z1 ? '開了' : '沒開'}；之後：${z2 ? '開了' : '沒開'}`);
  });
  await check('[N-04][muscle] 無例外', async () => { const e = errs(p); assert(!e.length, e.slice(0, 3).join(' | ')); });
  await p.close();
}

// ---------- N-05、N-06：介面字、填圖卷 ----------
if (want('N-05') || want('N-06')) {
  const p = await open('repro', 'spot');
  if (want('N-05')) await check('[N-05] 指認填空、配合題、填圖卷沒有英文介面字（Submit、Choose、(blank)）', async () => {
    await p.selectOption('#spType', 'fill'); await sleep(150);
    const a = await ev(p, () => (document.querySelector('[data-sp-send]') || {}).textContent);
    await p.selectOption('#spScope', 'paper'); await sleep(200);
    await ev(p, () => { window.confirm = () => true; document.querySelector('[data-pp-submit]').click(); }); await sleep(200);
    const b = await ev(p, () => document.querySelector('.pp-list').textContent);
    await nav(p, 'quiz');
    const mq = await ev(p, () => (window.VR_DATA.quiz.find((q) => q.type === 'matching') || {}).id);
    let c = '（沒有配合題）';
    if (mq) { await ev(p, (id) => { window.VR.Store.mem.qwrong = { [id]: { n: 1, ts: Date.now() } }; window.VR.Store.save(); location.hash = 'mistakes'; }, mq); await sleep(300); await click(p, '[data-mkview="qs"]'); await sleep(150); await click(p, `[data-redo="${mq}"]`); await sleep(300); c = await ev(p, () => document.querySelector('.work-body').innerHTML); }
    const bad = [a, b, c].join('\n').match(/>\s*(Submit|Choose|\(blank\))\s*</g);
    assert(a === '送出' && /（空白）/.test(b) && !bad, JSON.stringify({ a, bad, blank: /（空白）/.test(b) }));
    return '指認送出鈕「' + a + '」、空格「（空白）」、配合題 ' + (mq ? '「選擇／送出」' : c);
  });
  if (want('N-06')) {
    await nav(p, 'spot'); await ev(p, () => { const s = document.querySelector('#spScope'); if (s && s.value !== 'paper') { s.value = 'paper'; s.dispatchEvent(new Event('change', { bubbles: true })); } }); await sleep(200);
    await ev(p, () => { const b = document.querySelector('[data-pp-again]'); if (b) b.click(); }); await sleep(150);
    const fill = () => ev(p, () => { const i = document.querySelector('[data-pp="1"]'); i.value = 'testis'; i.dispatchEvent(new Event('input', { bubbles: true })); });
    await check('[N-06] 填圖卷寫到一半按模式列：取消就留在原卷、答案還在', async () => {
      await fill();
      const r = await ev(p, () => { let asked = ''; window.confirm = (t) => { asked = t; return false; }; document.querySelector('[data-tmode="t10"]').click(); return { asked, val: (document.querySelector('[data-pp="1"]') || {}).value, drill: document.querySelector('[data-tmode="drill"]').getAttribute('aria-pressed') }; });
      assert(/還沒交卷/.test(r.asked) && r.val === 'testis' && r.drill === 'true', JSON.stringify(r)); return r.asked;
    });
    await check('[N-06] 換圖（下拉）取消：選單回到原圖、答案還在', async () => {
      const r = await ev(p, () => { window.confirm = () => false; const s = document.querySelector('#spView'), v0 = s.value; s.value = [...s.options].map((o) => o.value).find((v) => v !== v0); s.dispatchEvent(new Event('change', { bubbles: true })); return { same: document.querySelector('#spView').value === v0, val: (document.querySelector('[data-pp="1"]') || {}).value }; });
      assert(r.same && r.val === 'testis', JSON.stringify(r));
    });
    await check('[N-06] 確定才換；沒填任何格時不問', async () => {
      const r = await ev(p, () => { let n = 0; window.confirm = () => { n++; return true; }; document.querySelector('[data-tmode="t10"]').click(); const a = { n, t10: document.querySelector('[data-tmode="t10"]').getAttribute('aria-pressed') }; document.querySelector('[data-tmode="drill"]').click(); a.n2 = n; return a; });
      assert(r.n === 1 && r.t10 === 'true' && r.n2 === 1, JSON.stringify(r));
    });
  }
  await check('[N-05/06][repro] 無例外', async () => { const e = errs(p); assert(!e.length, e.slice(0, 3).join(' | ')); });
  await p.close();
}

// ---------- N-07、N-08、D-17：讀檔正規化與紀錄大小 ----------
if (want('N-07') || want('N-08')) {
  const p = await open('repro', 'quiz');
  if (want('N-07')) await check('[N-07] 壞檔：一次測驗 5 萬項錯題裁到 100、模式欄 constructor／亂字串改成刷題，錯題本秒開不出現 function', async () => {
    const q = await ev(p, () => window.VR_DATA.quiz[0].id);
    const r = await ev(p, (q) => {
      const now = Date.now(), it = Array.from({ length: 50000 }, () => ({ q }));
      const m = window.VR.normalize({ sessions: [{ id: 'a', t0: now - 9e3, t1: now - 8e3, n: 1, ok: 0, m: 'constructor', sc: 'toString', it }, { id: 'b', t0: now - 5e3, n: 1, m: 'zzz', it: [{ q }] }, { id: 'c', t0: now - 4e3, n: 1, m: 'old', it: [{ q }] }, { id: 'd', t0: now - 3e3, n: 1, m: 't30', it: [{ q }] }] });
      window.VR.Store.mem = m; window.VR.Store.save(); const t0 = performance.now(); location.hash = 'mistakes';
      return new Promise((res) => setTimeout(() => res({ len: m.sessions[0].it.length, modes: m.sessions.map((x) => x.m).join(), ms: Math.round(performance.now() - t0), fn: /function|native code/.test(document.querySelector('#work').textContent) }), 300));
    }, q);
    assert(r.len === 100 && r.modes === 'drill,drill,drill,t30' && !r.fn, JSON.stringify(r)); return JSON.stringify(r);
  });
  if (want('N-08')) {
    await check('[N-08][D-17] 作答不再寫 attempts（存檔大小不隨作答筆數長）', async () => {
      await nav(p, 'quiz');
      const r = await ev(p, () => { const S = window.VR.Store; S.mem.sessSince = 0; S.mem.attempts = [{ qid: window.VR_DATA.quiz[0].id, ok: true, ts: 5 }]; S.save(); return S.mem.attempts.length; });
      for (let i = 0; i < 5; i++) { await ev(p, () => { const b = document.querySelector('.opts [data-opt]'); if (b) b.click(); }); await sleep(60); await click(p, '[data-qnav="1"]'); await sleep(60); }
      await p.reload({ timeoutMs: 60000 }); await ready(p);
      const a = await ev(p, () => ({ att: window.VR.Store.mem.attempts.length, n: window.VR.Store.mem.sessions.reduce((x, s) => x + s.n, 0), disk: JSON.parse(localStorage.getItem('VetRepro_v2')).attempts.length, since: window.VR.Store.mem.sessSince }));
      assert(r === 1 && a.att === 1 && a.disk === 1 && a.n >= 3 && a.since > 5, JSON.stringify(a)); return `答 ${a.n} 題後 attempts 仍是 1 筆（上線前的舊紀錄保留）`;
    });
    await check('[D-17] 讀檔時 sessions 裁到 60 次', async () => {
      const n = await ev(p, () => { const now = Date.now(); return window.VR.normalize({ sessions: Array.from({ length: 300 }, (_, i) => ({ id: 's' + i, t0: now - 1e6 + i, n: 1, it: [] })) }).sessions.length; });
      assert(n === 60, String(n));
    });
  }
  await check('[N-07/08][repro] 無例外', async () => { const e = errs(p); assert(!e.length, e.slice(0, 3).join(' | ')); });
  await p.close();
}

// ---------- N-09、N-10、B12-02：匯入 ----------
if (want('N-09') || want('B12-02')) {
  const paste = async (p, txt, dot) => {
    await ev(p, (dot) => { document.querySelectorAll('.toast').forEach((t) => t.remove()); document.querySelector('#syncDot').dataset.s = dot; const d = document.querySelector('#settings'); if (!d.open) document.querySelector('#setBtn').click(); }, dot);
    await click(p, '#pasteBtn'); await ev(p, (t) => { document.querySelector('#pasteIn').value = t; }, txt); await click(p, '#pasteOk'); await sleep(150);
    return ev(p, () => ({ ok: (document.querySelector('#importOk') || {}).textContent || '', toast: [...document.querySelectorAll('.toast')].map((t) => t.textContent).join(' | '), box: (document.querySelector('#importConfirm') || {}).textContent || '' }));
  };
  if (want('N-09')) {
    const p = await open('repro', 'home');
    const seed = (p) => ev(p, () => { const S = window.VR.Store, ks = window.VR.STUDY_UNITS; S.mem.units = {}; S.mem.units[ks[0]] = { seen: 1700000000000, wrong: 0, streak: 0, weak: false }; S.save(); return ks; });
    const ks = await seed(p);
    const file = JSON.stringify({ unit: 'repro', v: 2, units: { [ks[1]]: { seen: 1700000001000, wrong: 0, streak: 0, weak: false } }, qwrong: {}, sessions: [], prefs: {} });
    await check('[N-09] 載入時沒同步（寫「取代」）、按確認前同步狀態變成已同步：照寫的取代', async () => {
      const r = await paste(p, file, 'local'); assert(r.ok === '確認取代', JSON.stringify(r));
      await ev(p, () => { document.querySelector('#syncDot').dataset.s = 'ok'; }); await click(p, '#importOk'); await sleep(200);
      const u = await ev(p, () => Object.keys(window.VR.Store.mem.units)); assert(u.join() === ks[1], '取代後應只剩檔案的 1 個構造：' + u);
    });
    await seed(p);
    await check('[N-09][N-10] 載入時已同步（寫「合併」）、按確認前同步斷了：照寫的合併；說明用「構造」不混用「單元」', async () => {
      const r = await paste(p, file, 'ok'); assert(r.ok === '確認合併' && /兩邊都有的構造各取較新的/.test(r.box) && !/兩邊都有的單元/.test(r.box), JSON.stringify(r));
      await ev(p, () => { document.querySelector('#syncDot').dataset.s = 'local'; }); await click(p, '#importOk'); await sleep(200);
      const u = await ev(p, () => Object.keys(window.VR.Store.mem.units).sort()); assert(u.length === 2, '合併後應有 2 個構造：' + u);
    });
    await check('[N-09][repro] 無例外', async () => { const e = errs(p); assert(!e.length, e.slice(0, 3).join(' | ')); });
    await p.close();
  }
  if (want('B12-02')) {
    const p = await open('neuro', 'home');
    const data = await ev(p, () => { const d = window.VR_DATA, ks = window.VR.STUDY_UNITS.slice(0, 8), fig = Object.keys(d.figs)[0]; return { ks, q: d.quiz[0].id, fig, view: d.figs[fig].views[0].id }; });
    const units = Object.fromEntries(data.ks.map((k, i) => [k, { seen: 1700000000000 + i, wrong: 0, streak: 0, weak: false }]));
    await check('[B12-02] 沒標記、只有構造名的舊備份：不擋，但明說「無法確認單元」、按鈕是「仍要取代」', async () => {
      const r = await paste(p, JSON.stringify({ v: 2, units }), 'local');
      assert(r.ok === '仍要取代' && /無法確認單元/.test(r.box), JSON.stringify(r)); return r.box.slice(0, 60);
    });
    await check('[B12-02] 沒標記、只有改版前舊題號（不在現在題庫）的備份：不誤擋，同樣要再確認', async () => {
      const r = await paste(p, JSON.stringify({ v: 2, qwrong: { qn1: { n: 1, ts: 1700000000000 }, qn2: { n: 2, ts: 1700000000000 } } }), 'local');
      assert(r.ok === '仍要取代' && /無法確認單元/.test(r.box) && !/沒有匯入/.test(r.toast), JSON.stringify(r));
    });
    await check('[B12-02] 沒標記，但有這個單元的題號或圖 id：確定是本單元（照常「確認取代」）', async () => {
      const a = await paste(p, JSON.stringify({ v: 2, units, qwrong: { [data.q]: { n: 1, ts: 1700000000000 } } }), 'local');
      const b = await paste(p, JSON.stringify({ v: 2, units, sessions: [{ id: 'x', k: 'spot', m: 'drill', t0: 1700000000000, n: 1, ok: 0, it: [{ s: data.fig + '|' + data.view + '|' + data.ks[0] }] }] }), 'local');
      assert(a.ok === '確認取代' && !/無法確認/.test(a.box) && b.ok === '確認取代' && !/無法確認/.test(b.box), JSON.stringify({ a, b }));
    });
    await check('[B12-02] 沒標記、構造多半不屬於這個單元：照舊拒絕', async () => {
      const r = await paste(p, JSON.stringify({ v: 2, units: { zz1: {}, zz2: {}, zz3: {}, [data.ks[0]]: {} } }), 'local');
      assert(!r.ok && /沒有匯入：檔案裡的構造只有 1／4 個屬於這個單元/.test(r.toast), JSON.stringify(r));
    });
    await check('[B12-02][neuro] 無例外', async () => { const e = errs(p); assert(!e.length, e.slice(0, 3).join(' | ')); });
    await p.close();
  }
}

// ---------- B12-01：IndexedDB 晚到（b12 idb/idb_late.mjs 的 V1、V2） ----------
if (want('B12-01')) {
  const LSK = 'VetRepro_v2', DB = 'VetRepro_DB_v1';
  const DELAY = (ms) => `(() => { const realOpen = IDBFactory.prototype.open; const T = performance.now() + ${ms};
    IDBFactory.prototype.open = function (name, ver) { const real = realOpen.call(this, name, ver);
      const fake = { result: undefined, error: null, onsuccess: null, onerror: null, onupgradeneeded: null, onblocked: null };
      real.onupgradeneeded = (e) => { fake.result = real.result; fake.onupgradeneeded && fake.onupgradeneeded(e); };
      real.onsuccess = (e) => { setTimeout(() => { fake.result = real.result; fake.onsuccess && fake.onsuccess(e); }, Math.max(0, T - performance.now())); };
      real.onerror = (e) => { fake.onerror && fake.onerror(e); }; return fake; }; })();`;
  const LSFAIL = `(() => { const os = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === '${LSK}') { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; } return os.call(this, k, v); }; })();`;
  const fsrsN = (p) => ev(p, () => Object.values(window.VR.Store.mem.units).filter((x) => x.fsrs).length);
  for (const v of ['V1', 'V2']) {
    await check(`[B12-01] ${v === 'V1' ? 'V1：localStorage 沒有這份（寫不進去）' : 'V2：localStorage 是較舊的一份（10 張）'}＋IndexedDB 有 30 張、晚 6 秒才回應；這段時間新學 3 張 → 之後是 33 張`, async () => {
      const p = await br.newPage(); await p.setViewport(1280, 900);
      try {
        await p.goto(srv.baseUrl + '/repro/index.html#home', { timeoutMs: 60000 }); await ready(p);
        await p.evalJs(`(async () => { localStorage.clear(); await new Promise((ok) => { const d = indexedDB.deleteDatabase('${DB}'); d.onsuccess = d.onerror = d.onblocked = ok; }); })()`);
        await p.reload({ timeoutMs: 60000 }); await ready(p);
        await ev(p, () => { const S = window.VR.Store, ks = window.VR.STUDY_UNITS.slice(0, 30), now = Date.now(); ks.forEach((k, i) => { S.u(k).fsrs = window.VR.fsrs(null, 3, now - 864e5 * 2); S.u(k).seen = now - 1e6; if (i === 9) window.__ls10 = JSON.stringify(S.mem); }); S.save(); });
        await sleep(800);
        const ls10 = await p.evalJs('window.__ls10');
        if (v === 'V1') await p.evalJs(`localStorage.removeItem('${LSK}')`); else await p.evalJs(`localStorage.setItem('${LSK}', ${JSON.stringify(ls10)})`);
        const sid = (await p.send('Page.addScriptToEvaluateOnNewDocument', { source: DELAY(6000) + (v === 'V1' ? LSFAIL : '') })).identifier;
        await p.reload({ timeoutMs: 60000 }); await ready(p);
        const start = await fsrsN(p);
        await ev(p, () => { const S = window.VR.Store, now = Date.now(); window.VR.STUDY_UNITS.slice(100, 103).forEach((k) => { S.u(k).fsrs = window.VR.fsrs(null, 3, now); }); S.save(); });
        await sleep(8000);
        const mid = await fsrsN(p);
        await p.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: sid });
        await p.reload({ timeoutMs: 60000 }); await ready(p); await sleep(300);
        const fin = await fsrsN(p), e = errs(p);
        assert(mid === 33 && fin === 33 && !e.length, `啟動時 ${start} 張 → IndexedDB 回應後記憶體 ${mid} 張 → 重新載入 ${fin} 張（應為 33）${e.length ? '；例外 ' + e[0] : ''}`);
        return `啟動時 ${start} 張 → 晚到後 ${mid} → 重新載入 ${fin}`;
      } finally { await p.close(); }
    });
  }
}

// ---------- B12-06：小部位併進主單元 ----------
if (want('B12-06')) {
  const p = await open('repro', 'home');
  await check('[B12-06] 小部位第一次併進主單元：弱點任一邊是就算、錯次相加；同一份再出現（舊版裝置、雲端）不重複相加', async () => {
    const r = await ev(p, () => {
      const U = window.VR_DATA.units, sub = Object.keys(U).find((k) => U[k].partOf && U[U[k].partOf] && U[U[k].partOf].content), main = U[sub].partOf, now = Date.now();
      const a = { wrong: 3, streak: 0, weak: true, wTs: now - 5e6 }, b = { wrong: 2, streak: 2, weak: false, wTs: now - 1e6 };
      const m = window.VR.moveAliases(window.VR.normalize({ v: 2, units: { [sub]: a, [main]: b } }));
      const first = Object.assign({}, m.units[main]);
      m.units[sub] = a; const again = window.VR.moveAliases(m).units[main]; // 雲端還留著舊 key 的同一份
      return { sub, main, first, again, keys: Object.keys(m.units).sort(), left: m.units[sub] };
    });
    assert(r.first.weak === true && r.first.wrong === 5, '第一次：' + JSON.stringify(r.first));
    // 小部位那筆不刪、留一筆歸零的紀錄（b14 F8：跟著上雲，別台才不會再加一次；tests/e2e_round4_app.mjs [F8]）
    assert(r.again.wrong === 5 && r.keys.join() === [r.sub, r.main].sort().join() && r.left.wrong === 0 && r.left.weak === false && !r.left.fsrs, '再出現：' + JSON.stringify([r.again, r.keys, r.left]));
    return `${r.sub} → ${r.main}：弱點 ${r.first.weak}、錯 3＋2＝${r.first.wrong}；再出現後仍 ${r.again.wrong}`;
  });
  await check('[B12-06] 純改名（舊名不是現在的構造）：同一個構造，取較新的那份、不相加', async () => {
    const r = await ev(p, () => {
      const al = (window.VR_DATA.legacy || {}).unitAlias || {}, old = Object.keys(al).find((k) => !window.VR_DATA.units[k] && window.VR_DATA.units[al[k]] && !window.VR_DATA.units[al[k]].partOf), to = al[old], now = Date.now();
      const m = window.VR.moveAliases(window.VR.normalize({ v: 2, units: { [old]: { wrong: 4, streak: 0, weak: true, wTs: now - 1e6 }, [to]: { wrong: 1, streak: 2, weak: false, wTs: now - 9e6 } } }));
      return { old, to, u: m.units[to] };
    });
    assert(r.u.wrong === 4 && r.u.weak === true, JSON.stringify(r)); return `${r.old} → ${r.to}：取較新（錯 4）`;
  });
  await p.close();
}

// ---------- A23、A24：別的分頁存的紀錄 ----------
if (want('A23')) {
  const A = await open('repro', 'home');
  await check('[A23] 存檔前先併入別的分頁剛寫進 localStorage 的紀錄（不整份蓋掉）', async () => {
    const r = await ev(A, () => {
      const S = window.VR.Store, ks = window.VR.STUDY_UNITS, other = JSON.parse(localStorage.getItem('VetRepro_v2')) || { v: 2, units: {} };
      other.units[ks[5]] = { seen: 1700000005000, wrong: 0, streak: 0, weak: false }; other.savedAt = Date.now(); localStorage.setItem('VetRepro_v2', JSON.stringify(other)); // 模擬別的分頁存檔
      S.u(ks[6]).seen = 1700000006000; S.save();
      const disk = JSON.parse(localStorage.getItem('VetRepro_v2')).units; return [!!disk[ks[5]], !!disk[ks[6]], !!S.mem.units[ks[5]]];
    });
    assert(r.every(Boolean), JSON.stringify(r));
  });
  await check('[A24] 另一個分頁存檔：這個分頁收到 storage 事件就併進記憶體（不用重新整理）', async () => {
    const B = await tab2(A); await B.goto(srv.baseUrl + '/repro/index.html#home', { timeoutMs: 60000 }); await ready(B);
    const k = await ev(B, () => { const k = window.VR.STUDY_UNITS[7]; window.VR.Store.u(k).seen = 1700000007000; window.VR.Store.save(); return k; });
    await sleep(400);
    const got = await ev(A, (k) => (window.VR.Store.mem.units[k] || {}).seen, k);
    await B.close();
    assert(got === 1700000007000, String(got));
  });
  await A.close();
}

// ---------- B8-05：清除這台裝置上的紀錄 ----------
if (want('B8-05')) {
  const p = await open('repro', 'home');
  const seed = () => ev(p, () => {
    const S = window.VR.Store; S.u(window.VR.STUDY_UNITS[0]).seen = 1700000000000; S.save();
    localStorage.setItem('VetBone2_v2', JSON.stringify({ v: 2, units: { x: { seen: 1 } } })); localStorage.setItem('hub_notes_v1', '{"c1":{}}'); localStorage.setItem('hub_qdraft_repro', '{}'); localStorage.setItem('hub_theme', '"dark"');
    return new Promise((ok) => { const r = indexedDB.open('HubNotes_DB_v1', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => { r.result.close(); ok(); }; });
  });
  // 單元頁一載入就會重新開（建立）自己的 IndexedDB，所以看裡面還有沒有紀錄；筆記的 IndexedDB 看還在不在
  const idbState = `new Promise((ok) => { const r = indexedDB.open('VetRepro_DB_v1', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => { const g = r.result.transaction('kv').objectStore('kv').get('state_v2'); g.onsuccess = () => { r.result.close(); ok(g.result ? Object.keys(g.result.units || {}).length : 0); }; }; })`;
  const left = async () => Object.assign(await ev(p, () => new Promise((ok) => (indexedDB.databases ? indexedDB.databases() : Promise.resolve([])).then((ds) => ok({ ls: Object.keys(localStorage).filter((k) => !/^hub_theme$|^hub_last_unit$/.test(k)).sort(), dbs: ds.map((d) => d.name).sort(), mem: Object.keys(window.VR.Store.mem.units).length })))), { idb: await p.evalJs(idbState) });
  await seed(); await sleep(300);
  await check('[B8-05] 設定有「清除這台裝置上的紀錄」，說明寫雲端不會被刪、要先登出', async () => {
    await click(p, '#setBtn'); const t = await ev(p, () => document.querySelector('.settings').textContent);
    assert(/清除這台裝置上的紀錄/.test(t) && /雲端的紀錄不會被刪/.test(t) && /登出/.test(t), t.slice(-200));
  });
  await check('[B8-05] 兩段確認：第一段或第二段按取消都不刪', async () => {
    for (const ans of [[false], [true, false]]) { await ev(p, (ans) => { const a = ans.slice(); window.__asked = []; window.confirm = (t) => { window.__asked.push(t); return a.shift(); }; document.querySelector('#wipeBtn').click(); }, ans); await sleep(300); }
    const r = await left(), asked = await ev(p, () => window.__asked);
    assert(r.ls.indexOf('VetRepro_v2') >= 0 && r.ls.indexOf('hub_notes_v1') >= 0 && r.mem === 1 && r.idb === 1 && r.dbs.indexOf('HubNotes_DB_v1') >= 0, JSON.stringify(r));
    assert(asked.length === 2 && /雲端/.test(asked[0]) && /無法復原/.test(asked[1]), JSON.stringify(asked));
  });
  await check('[B8-05] 兩段都確定：全部單元的進度、筆記（含 IndexedDB）清掉，主題設定留著；重新載入後是空的', async () => {
    await ev(p, () => { window.confirm = () => true; document.querySelector('#wipeBtn').click(); });
    await sleep(1500); await ready(p); await sleep(300);
    const r = await left(), theme = await ev(p, () => localStorage.getItem('hub_theme'));
    const leftover = r.ls.filter((k) => /Vet|hub_notes|hub_qdraft/.test(k)), dbs = r.dbs.filter((d) => /HubNotes/.test(d));
    assert(!leftover.length && !dbs.length && r.idb === 0 && r.mem === 0 && theme === '"dark"', JSON.stringify({ r, theme }));
    return '剩下的鍵：' + (r.ls.join(',') || '（無）');
  });
  await check('[B8-05][repro] 無例外', async () => { const e = errs(p); assert(!e.length, e.slice(0, 3).join(' | ')); });
  await p.close();
}

await br.close(); srv.close();
for (const r of results) console.log(r[0] + '  ' + r[1] + (r[2] ? '  →  ' + r[2] : ''));
console.log(`\n${results.length - failures}/${results.length} passed`);
process.exit(failures ? 1 : 0);
