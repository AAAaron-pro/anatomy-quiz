// 紅隊第 4 輪（b14、b15、b16）擋下的 runtime/app.js 缺陷的回歸測試：
//   F4／F4b 登入狀態匯入合併、IndexedDB 晚到合併：本機的「較早的練習」（attempts）、legacyV1、migrated 兩邊都保住
//   F5 匯入的 attempts／legacyV1 有大小上限並明講；只有 localStorage 寫不進去時要提示
//   F8 小部位併進主單元的錯次相加跨裝置冪等（來源那筆留下「已併」標記並隨進度上雲）
//   F9 填圖卷換圖／換出題方式只問一次   F6／F7 清除這台裝置上的紀錄清乾淨、筆記模組不寫回
//   F3 0.4 秒防連點涵蓋鍵盤、Enter 長按不連跳   F1 names.js 載入失敗重試、沒載到先等、逾時註明
//   N5／N7／N8／N1 「中文」遮罩的讀屏名稱、Tab 停點、作答後仍可翻開、觸控高度   D10 textarea touch-action   N2 肌肉頂列
//   N15-06 window.VR.rvUnits（校正補框後重算）
//   b18（第 5 輪）：F4 兩邊 sessSince 不同、legacyV1 留本機；F5 這個版本沒有的構造不匯入；F8 歸零紀錄 merged 標記（時鐘快）；
//   F6 首頁分頁跟著重新載入；F7 關面板／攔 pagehide 各自必要；F2 隱藏期間睡掉的時間；B18 段＝新1 j/k 不過防連點、新2 填圖卷等名單、
//   K-M15、K-M19、M14、M30；PLAN＝b19 APP-todoTextNpd；B20＝問答題標籤
// 用法：node tests/e2e_round4_app.mjs   （只跑一段：ONLY=F4,F8 node tests/e2e_round4_app.mjs）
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
async function open(unit, hash, vp = 'desktop', pre = null) {
  const [w, h, touch] = VP[vp];
  const p = await br.newPage(); await p.setViewport(w, h, { mobile: touch, hasTouch: touch });
  if (touch) await p.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await p.goto(srv.baseUrl + '/' + unit + '/index.html#' + hash, { timeoutMs: 60000 }); await ready(p);
  await ev(p, () => { localStorage.clear(); sessionStorage.clear(); });
  if (pre) await pre(p);
  await p.reload({ timeoutMs: 60000 }); await ready(p);
  await ev(p, () => { window.__confirms = []; window.confirm = (t) => { window.__confirms.push(String(t)); return true; }; });
  return p;
}
const nav = async (p, h) => { await ev(p, (x) => { location.hash = x; }, h); await sleep(250); };
const toasts = (p) => ev(p, () => [...document.querySelectorAll('.toast')].map((t) => t.textContent).join(' | '));
const paste = async (p, txt, dot) => {
  await ev(p, () => { document.querySelectorAll('.toast').forEach((t) => t.remove()); const d = document.querySelector('#settings'); if (!d.open) document.querySelector('#setBtn').click(); });
  await click(p, '#pasteBtn');
  // 同步圓點（shared/sync.js 連不上雲端時會改回 local）在按「讀取」的同一刻設定，確認列才照指定的登入狀態算
  await ev(p, (t, dot) => { document.querySelector('#syncDot').dataset.s = dot; document.querySelector('#pasteIn').value = t; document.querySelector('#pasteOk').click(); }, txt, dot); await sleep(150);
  return ev(p, () => ({ ok: (document.querySelector('#importOk') || {}).textContent || '', box: (document.querySelector('#importConfirm') || {}).textContent || '' }));
};

// ---------- F4：登入狀態匯入「合併」不可丟本機的較早練習、legacyV1、migrated ----------
if (want('F4')) {
  const p = await open('repro', 'home');
  await check('[F4] 登入狀態匯入合併：本機 6 筆較早的練習、legacyV1、migrated 都還在；檔案裡的 2 筆也併進來（重複的 1 筆不重複算）', async () => {
    const seed = await ev(p, () => { const S = window.VR.Store, q = window.VR_DATA.quiz.filter((x) => x.type === 'mc').slice(0, 8).map((x) => x.id), ks = window.VR.STUDY_UNITS; S.mem.attempts = q.slice(0, 6).map((id, i) => ({ qid: id, ts: 1700000000000 + i * 1000, ok: i % 2 })); S.mem.sessSince = 1750000000000; S.mem.legacyV1 = { fsrs: { old: 1 }, note: '舊版原始資料' }; S.mem.migrated = { cards: 3, concepts: 2, units: 5 }; S.u(ks[0]).seen = 1700000000000; S.save(); return { q, k1: ks[1] }; });
    // 檔案：1 筆和本機同一筆（題號＋時間相同）、1 筆新的較早練習、1 筆在 sessSince 之後（不該留）
    const file = { unit: 'repro', v: 2, units: { [seed.k1]: { seen: 1700000001000, wrong: 0, streak: 0, weak: false } }, qwrong: {}, sessions: [], prefs: {}, sessSince: 1750000000000, attempts: [{ qid: seed.q[0], ts: 1700000000000, ok: 0 }, { qid: seed.q[6], ts: 1700000100000, ok: 1 }, { qid: seed.q[7], ts: 1760000000000, ok: 1 }] };
    const r = await paste(p, JSON.stringify(file), 'ok');
    assert(/合併/.test(r.ok), '確認鈕應是合併：' + r.ok);
    await click(p, '#importOk'); await sleep(400); await nav(p, 'mistakes'); await sleep(300);
    const a = await ev(p, () => { const m = window.VR.Store.mem, d = JSON.parse(localStorage.getItem('VetRepro_v2')); return { old: (document.querySelector('#work').textContent.match(/較早的練習/g) || []).length, att: m.attempts.length, legacy: !!m.legacyV1, mig: (m.migrated || {}).cards, units: Object.keys(m.units).length, disk: d.attempts.length, diskLegacy: !!d.legacyV1 }; });
    assert(a.att === 7 && a.disk === 7 && a.legacy && a.diskLegacy && a.mig === 3 && a.units === 2 && a.old >= 1, JSON.stringify(a));
    return JSON.stringify(a);
  });
  await check('[F4] 沒登入的匯入照舊是取代（本機的較早練習換成檔案的）', async () => {
    const q = await ev(p, () => window.VR_DATA.quiz[0].id);
    const r = await paste(p, JSON.stringify({ unit: 'repro', v: 2, units: { x: { seen: 1 } }, sessSince: 1750000000000, attempts: [{ qid: q, ts: 1690000000000, ok: 1 }] }), 'local');
    assert(/取代/.test(r.ok), r.ok); await click(p, '#importOk'); await sleep(300);
    const a = await ev(p, () => ({ att: window.VR.Store.mem.attempts.length, legacy: !!window.VR.Store.mem.legacyV1 }));
    assert(a.att === 1 && !a.legacy, JSON.stringify(a));
  });
  await check('[F4] 清除刷題紀錄（qz）之前的較早練習不會被另一份帶回來', async () => {
    const n = await ev(p, () => { const S = window.VR.Store, q = window.VR_DATA.quiz[0].id; const disk = JSON.parse(JSON.stringify(S.mem)); disk.attempts = [{ qid: q, ts: 1690000000000, ok: 1 }, { qid: q, ts: 1690000005000, ok: 0 }]; S.mem.attempts = []; S.mem.qz = 1695000000000; localStorage.setItem('VetRepro_v2', JSON.stringify(disk)); S.save(); return S.mem.attempts.length; });
    assert(n === 0, '清除後又出現 ' + n + ' 筆');
  });
  // b18 F4：兩台裝置的 sessSince 不同（各自哪天開始有測驗紀錄）。本機在 [檔案 sessSince, 本機 sessSince) 之間的較早練習不可被丟；
  // 兩邊都有 legacyV1／migrated 時留本機那份（本機舊版原始資料不可被別台的換掉）
  for (const [name, memSS] of [['本機 sessSince 較晚', 1750e9], ['本機還沒有 sessSince', 0]]) {
    await check(`[F4] 登入匯入合併、檔案 sessSince 較早（${name}）：本機 3 筆較早練習都還在＋檔案 1 筆；legacyV1／migrated 留本機的`, async () => {
      const q = await ev(p, (memSS) => { const S = window.VR.Store, q = window.VR_DATA.quiz.slice(0, 5).map((x) => x.id); S.mem.units = {}; S.mem.qz = 0; S.mem.sessions = [];
        S.mem.attempts = [{ qid: q[0], ts: 1745e9, ok: 0 }, { qid: q[1], ts: 1746e9, ok: 1 }, { qid: q[2], ts: 1747e9, ok: 0 }]; S.mem.sessSince = memSS;
        S.mem.legacyV1 = { from: 'LOCAL' }; S.mem.migrated = { cards: 111, concepts: 1, units: 1 }; S.u(window.VR.STUDY_UNITS[0]).seen = 1700000000000; S.save(); return q; }, memSS);
      const k1 = await ev(p, () => window.VR.STUDY_UNITS[1]);
      const r = await paste(p, JSON.stringify({ unit: 'repro', v: 2, units: { [k1]: { seen: 1700000001000 } }, sessSince: 1740e9, attempts: [{ qid: q[3], ts: 1730e9, ok: 1 }, { qid: q[4], ts: 1748e9, ok: 0 }], legacyV1: { from: 'FILE' }, migrated: { cards: 7, concepts: 1, units: 1 } }), 'ok');
      assert(/合併/.test(r.ok), r.ok); await click(p, '#importOk'); await sleep(400);
      const a = await ev(p, () => { const m = window.VR.Store.mem, d = JSON.parse(localStorage.getItem('VetRepro_v2')); return { att: m.attempts.map((x) => x.ts / 1e9), disk: d.attempts.length, legacy: (m.legacyV1 || {}).from, mig: (m.migrated || {}).cards }; });
      assert(JSON.stringify(a.att) === '[1730,1745,1746,1747]' && a.disk === 4, '較早的練習：' + JSON.stringify(a));
      assert(a.legacy === 'LOCAL' && a.mig === 111, 'legacyV1／migrated 被檔案的換掉：' + JSON.stringify(a));
      return JSON.stringify(a);
    });
  }
  await check('[F4] 無例外', async () => { const e = errs(p); assert(!e.length, e.slice(0, 3).join(' | ')); });
  await p.close();
}

// ---------- F4b：IndexedDB 晚到那份的較早練習、legacyV1、migrated ----------
if (want('F4b')) {
  const LSK = 'VetRepro_v2', DB = 'VetRepro_DB_v1';
  const DELAY = (ms) => `(() => { const realOpen = IDBFactory.prototype.open; const T = performance.now() + ${ms};
    IDBFactory.prototype.open = function (name, ver) { const real = realOpen.call(this, name, ver);
      const fake = { result: undefined, error: null, onsuccess: null, onerror: null, onupgradeneeded: null, onblocked: null };
      real.onupgradeneeded = (e) => { fake.result = real.result; fake.onupgradeneeded && fake.onupgradeneeded(e); };
      real.onsuccess = (e) => { setTimeout(() => { fake.result = real.result; fake.onsuccess && fake.onsuccess(e); }, Math.max(0, T - performance.now())); };
      real.onerror = (e) => { fake.onerror && fake.onerror(e); }; return fake; }; })();`;
  const snap = (p) => ev(p, () => { const m = window.VR.Store.mem; return { fsrs: Object.values(m.units).filter((x) => x.fsrs).length, att: m.attempts.length, legacy: !!m.legacyV1, mig: !!m.migrated }; });
  await check('[F4b] localStorage 是較舊的一份、IndexedDB（6 筆較早練習＋legacyV1＋migrated）晚 5 秒回應 → 併入後與重新載入後都還在', async () => {
    const p = await br.newPage(); await p.setViewport(1280, 900);
    try {
      await p.goto(srv.baseUrl + '/repro/index.html#home', { timeoutMs: 60000 }); await ready(p);
      await p.evalJs(`(async () => { localStorage.clear(); await new Promise((ok) => { const d = indexedDB.deleteDatabase('${DB}'); d.onsuccess = d.onerror = d.onblocked = ok; }); })()`);
      await p.reload({ timeoutMs: 60000 }); await ready(p);
      await ev(p, () => { const S = window.VR.Store, ks = window.VR.STUDY_UNITS.slice(0, 12), now = Date.now(), q = window.VR_DATA.quiz.filter((x) => x.type === 'mc').slice(0, 6).map((x) => x.id);
        ks.forEach((k, i) => { S.u(k).fsrs = window.VR.fsrs(null, 3, now - 864e5 * 2); S.u(k).seen = now - 1e6; if (i === 3) window.__ls4 = JSON.stringify(S.mem); });
        S.mem.attempts = q.map((id, i) => ({ qid: id, ts: 1700000000000 + i * 1000, ok: i % 2 })); S.mem.sessSince = 1750000000000; S.mem.legacyV1 = { fsrs: { old: 1 } }; S.mem.migrated = { cards: 3, concepts: 2, units: 5 }; S.save(); });
      await sleep(800);
      await p.evalJs(`localStorage.setItem('${LSK}', window.__ls4)`);
      const sid = (await p.send('Page.addScriptToEvaluateOnNewDocument', { source: DELAY(5000) })).identifier;
      await p.reload({ timeoutMs: 60000 }); await ready(p);
      const start = await snap(p); await sleep(6500); const mid = await snap(p);
      await p.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: sid });
      await p.reload({ timeoutMs: 60000 }); await ready(p); await sleep(300);
      const fin = await snap(p), e = errs(p);
      const good = (s) => s.fsrs === 12 && s.att === 6 && s.legacy && s.mig;
      assert(start.att === 0 && good(mid) && good(fin) && !e.length, JSON.stringify({ start, mid, fin, e: e.slice(0, 2) }));
      return JSON.stringify({ start, mid, fin });
    } finally { await p.close(); }
  });
}

// ---------- F5：大小上限與 localStorage 寫入失敗提示 ----------
if (want('F5')) {
  const p = await open('repro', 'home');
  await check('[F5] 檔案帶 2 萬筆 attempts＋2MB legacyV1 → 確認列明講被裁；匯入後只留最近 5000 筆、legacyV1 不留、localStorage 寫得進去', async () => {
    const qid = await ev(p, () => window.VR_DATA.quiz[0].id);
    const att = []; for (let i = 0; i < 20000; i++) att.push({ qid, ts: 1600000000000 + i * 1000, ok: i % 2 });
    const r = await paste(p, JSON.stringify({ v: 2, unit: 'repro', units: {}, attempts: att, legacyV1: { blob: 'x'.repeat(2e6) } }), 'local');
    assert(/較早的練習.*20000.*只留最近 5000 筆/.test(r.box) && /舊版原始資料超過大小上限/.test(r.box), '確認列沒講：' + r.box.slice(0, 160));
    await click(p, '#importOk'); await sleep(600);
    const s = await ev(p, () => { const m = window.VR.Store.mem; return { att: m.attempts.length, last: m.attempts[m.attempts.length - 1].ts, legacy: !!m.legacyV1, ls: (localStorage.getItem('VetRepro_v2') || '').length }; });
    assert(s.att === 5000 && s.last === 1600000000000 + 19999 * 1000 && !s.legacy && s.ls > 1000 && s.ls < 600000, JSON.stringify(s));
    return JSON.stringify(s);
  });
  // b18 F5：構造數沒有上限，標了單元的 20 萬個（這個版本沒有的）構造檔整包收、每次存檔都寫。b18 新3：確認列的構造數不算小部位的歸零紀錄
  await check('[F5] 檔案帶 20 萬個這個版本沒有的構造（＋2 個真的、1 筆小部位歸零紀錄）→ 確認列講「不匯入」、構造數 2；匯入後記憶體與 localStorage 都沒有那些鍵', async () => {
    const k = await ev(p, () => { const U = window.VR_DATA.units; return { a: window.VR.STUDY_UNITS[0], b: window.VR.STUDY_UNITS[1], sub: Object.keys(U).find((x) => U[x].partOf && U[U[x].partOf].content) }; });
    const units = { [k.a]: { seen: 1700000000000 }, [k.b]: { wrong: 1, streak: 0, weak: true, wTs: 1700000000000 }, [k.sub]: { wrong: 0, streak: 0, weak: false, wTs: 1700000000000, merged: 1 } };
    for (let i = 0; i < 200000; i++) units['zz-fake-' + i] = { seen: 1700000000000 };
    const r = await paste(p, JSON.stringify({ v: 2, unit: 'repro', units }), 'local');
    assert(/200000 個構造這個版本沒有，不匯入/.test(r.box), '確認列沒講：' + r.box.slice(0, 160));
    assert(/檔案有 2 個構造的紀錄/.test(r.box), '構造數應是 2（不含 20 萬個沒有的、不含歸零紀錄）：' + r.box.slice(0, 200));
    await click(p, '#importOk'); await sleep(600);
    const s = await ev(p, () => ({ n: Object.keys(window.VR.Store.mem.units).length, fake: Object.keys(window.VR.Store.mem.units).filter((x) => /^zz-fake/.test(x)).length, ls: (localStorage.getItem('VetRepro_v2') || '').length }));
    assert(s.fake === 0 && s.n <= 3 && s.ls < 20000, JSON.stringify(s));
    return JSON.stringify(s);
  });
  await check('[F5] legacyV1 不是物件（字串）不收；小的物件照收', async () => {
    const a = await ev(p, () => [!!window.VR.normalize({ v: 2, legacyV1: 'x'.repeat(50) }).legacyV1, !!window.VR.normalize({ v: 2, legacyV1: { fsrs: { a: 1 } } }).legacyV1]);
    assert(a[0] === false && a[1] === true, JSON.stringify(a));
  });
  await check('[F5] 只有 localStorage 寫不進去（IndexedDB 有存到）→ 提示首頁與其他分頁看不到；兩邊都好就不提示', async () => {
    await ev(p, () => { document.querySelectorAll('.toast').forEach((t) => t.remove()); window.VR.Store.save(); }); await sleep(500);
    const quiet = await toasts(p);
    await ev(p, () => { const os = Storage.prototype.setItem; window.__os = os; Storage.prototype.setItem = function (k, v) { if (k === 'VetRepro_v2') { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; } return os.call(this, k, v); }; window.VR.Store.save(); });
    await sleep(700);
    const t = await toasts(p);
    await ev(p, () => { Storage.prototype.setItem = window.__os; });
    assert(!quiet && /備用資料庫/.test(t) && /首頁/.test(t), '正常時「' + quiet + '」；寫不進去時「' + t + '」');
    return t.slice(0, 30) + '…';
  });
  await check('[F5] 無例外', async () => { const e = errs(p); assert(!e.length, e.slice(0, 3).join(' | ')); });
  await p.close();
}

// ---------- F8：小部位併進主單元的錯次相加，跨裝置只加一次 ----------
if (want('F8')) {
  const p = await open('repro', 'home');
  // 三台裝置改版前都是：主單元錯 3、小部位錯 2。雲端＝上一台同步後的紀錄（shared/cloud.js slim：units 上雲、aliasMoved 不上雲）
  const run = (viaHub) => ev(p, (viaHub) => {
    const U = window.VR_DATA.units, M = window.HubMerge, VR = window.VR, sub = Object.keys(U).find((k) => U[k].partOf && U[U[k].partOf] && U[U[k].partOf].content), main = U[sub].partOf, t = Date.now() - 864e5;
    const stale = () => ({ v: 2, units: { [main]: { wrong: 3, streak: 0, weak: true, wTs: t - 5e6 }, [sub]: { wrong: 2, streak: 0, weak: true, wTs: t, fsrs: VR.fsrs(null, 3, t), seen: t } }, qwrong: {}, sessions: [], prefs: {} });
    const slim = (m) => JSON.parse(JSON.stringify({ v: 2, units: m.units, qwrong: m.qwrong, qz: m.qz || 0, sessions: m.sessions, prefs: m.prefs }));
    let cloud = null; const out = [];
    for (let i = 0; i < 3; i++) {
      let local = stale();
      if (viaHub && cloud) local = M.mergeState(local, cloud).state; // 首頁 pullAll：只合併、不搬（shared/hub.js）
      local = VR.moveAliases(VR.normalize(local)); // 開單元頁：讀檔後搬一次
      if (cloud) local = VR.moveAliases(VR.normalize(M.mergeState(local, cloud).state)); // 單元頁同步（shared/sync.js）
      cloud = slim(local); out.push(local.units[main].wrong);
    }
    const again = VR.moveAliases(VR.normalize(JSON.parse(JSON.stringify(cloud)))); // 之後每次讀檔都再跑一次
    return { sub, main, out, fin: again.units[main].wrong, fsrs: !!again.units[main].fsrs, seen: again.units[main].seen === t, left: again.units[sub], aliasInCloud: 'aliasMoved' in cloud };
  }, viaHub);
  for (const viaHub of [true, false]) {
    await check(`[F8] 三台裝置依序${viaHub ? '先開首頁（合併雲端）再' : '直接'}開單元頁：主單元錯次都是 5（不是 7、9）；排程與看過也搬到主單元`, async () => {
      const r = await run(viaHub);
      assert(r.out.join() === '5,5,5' && r.fin === 5 && r.fsrs && r.seen && r.left && r.left.wrong === 0 && !r.left.weak && !r.left.fsrs && !r.left.seen && !r.aliasInCloud, JSON.stringify(r));
      return `${r.sub} → ${r.main}：${r.out.join('、')}，再讀一次 ${r.fin}`;
    });
  }
  await check('[F8] 併過之後在主單元再錯一次：6，別台同步後也是 6（留下的歸零紀錄不會再被加、也不蓋掉主單元）', async () => {
    const r = await ev(p, () => {
      const U = window.VR_DATA.units, M = window.HubMerge, VR = window.VR, sub = Object.keys(U).find((k) => U[k].partOf && U[U[k].partOf] && U[U[k].partOf].content), main = U[sub].partOf, t = Date.now() - 864e5;
      const A = VR.moveAliases(VR.normalize({ v: 2, units: { [main]: { wrong: 3, streak: 0, weak: true, wTs: t - 5e6 }, [sub]: { wrong: 2, streak: 0, weak: true, wTs: t } } }));
      A.units[main].wrong++; A.units[main].wTs = Date.now();
      const B = VR.moveAliases(VR.normalize(M.mergeState({ v: 2, units: { [main]: { wrong: 3, streak: 0, weak: true, wTs: t - 5e6 }, [sub]: { wrong: 2, streak: 0, weak: true, wTs: t } } }, JSON.parse(JSON.stringify(A))).state));
      return [A.units[main].wrong, B.units[main].wrong];
    });
    assert(r.join() === '6,6', JSON.stringify(r));
  });
  // b18 F8：第一台（搬的那台）時鐘快 5 分鐘／1 小時，歸零紀錄的 wTs 在別台是「未來」（shared/merge.js 規則 2）。
  // 別台先開首頁（只合併）再開單元頁也不可再加一次：歸零紀錄帶 merged 標記，合併一律贏，不比時間
  for (const off of [5 * 60000, 60 * 60000]) {
    await check(`[F8] 第一台時鐘快 ${off / 60000} 分鐘：其他兩台先開首頁再開單元頁，主單元仍是 5（不是 7）；歸零紀錄帶 merged 標記`, async () => {
      const r = await ev(p, (off) => {
        const U = window.VR_DATA.units, M = window.HubMerge, VR = window.VR, sub = Object.keys(U).find((k) => U[k].partOf && U[U[k].partOf] && U[U[k].partOf].content), main = U[sub].partOf;
        const realNow = Date.now, t = realNow() - 864e5, at = (o, fn) => { Date.now = () => realNow() + o; try { return fn(); } finally { Date.now = realNow; } };
        const stale = () => ({ v: 2, units: { [main]: { wrong: 3, streak: 0, weak: true, wTs: t - 5e6 }, [sub]: { wrong: 2, streak: 0, weak: true, wTs: t, fsrs: VR.fsrs(null, 3, t), seen: t } }, qwrong: {}, sessions: [], prefs: {} });
        const slim = (m) => JSON.parse(JSON.stringify({ v: 2, units: m.units, qwrong: m.qwrong, qz: m.qz || 0, sessions: m.sessions, prefs: m.prefs }));
        let cloud = null; const out = [];
        [off, 0, 0].forEach((o) => at(o, () => {
          let local = stale();
          if (cloud) local = M.mergeState(local, cloud).state; // 首頁 pullAll
          local = VR.moveAliases(VR.normalize(local));
          if (cloud) local = VR.moveAliases(VR.normalize(M.mergeState(local, cloud).state));
          cloud = slim(local); out.push(local.units[main].wrong);
        }));
        return { out, left: cloud.units[sub] };
      }, off);
      assert(r.out.join() === '5,5,5' && r.left.merged === 1 && r.left.wrong === 0, JSON.stringify(r));
      return r.out.join('、');
    });
  }
  await p.close();
}

// ---------- F9：填圖卷寫到一半換圖／換出題方式只問一次 ----------
if (want('F9')) {
  const p = await open('repro', 'spot');
  const toPaper = async () => { await nav(p, 'spot'); await ev(p, () => { window.confirm = () => true; const s = document.querySelector('#spScope'); if (s.value !== 'paper') { s.value = 'paper'; s.dispatchEvent(new Event('change', { bubbles: true })); } }); await sleep(200); await ev(p, () => { const i = document.querySelector('[data-pp="1"]'); i.value = 'testis'; i.dispatchEvent(new Event('input', { bubbles: true })); }); };
  const change = (id, answer) => ev(p, (id, answer) => { const asked = []; window.confirm = (t) => { asked.push(t); return answer; }; const s = document.querySelector('#' + id), v0 = s.value; s.value = [...s.options].map((o) => o.value).find((v) => v !== v0 && v !== '__only'); s.dispatchEvent(new Event('change', { bubbles: true })); const s2 = document.querySelector('#' + id); return { asked, changed: !s2 || s2.value !== v0, val: (document.querySelector('[data-pp="1"]') || {}).value || '' }; }, id, answer);
  for (const [id, name] of [['spView', '換圖'], ['spScope', '換出題方式']]) {
    await check(`[F9] 填圖卷寫到一半${name}：確認框只出現 1 次，按確定就換、答案清掉`, async () => {
      await toPaper(); const r = await change(id, true);
      assert(r.asked.length === 1 && /還沒交卷/.test(r.asked[0]) && r.changed && r.val !== 'testis', JSON.stringify(r)); return r.asked[0];
    });
    await check(`[F9] ${name}按取消：只問 1 次、選單回原值、答案還在`, async () => {
      await toPaper(); const r = await change(id, false);
      assert(r.asked.length === 1 && !r.changed && r.val === 'testis', JSON.stringify(r));
    });
  }
  await check('[F9] 無例外', async () => { const e = errs(p); assert(!e.length, e.slice(0, 3).join(' | ')); });
  await p.close();
}

// ---------- F6、F7：清除這台裝置上的紀錄要清乾淨，筆記模組不寫回 ----------
if (want('F6')) {
  const left = (p) => ev(p, () => new Promise((ok) => (indexedDB.databases ? indexedDB.databases() : Promise.resolve([])).then((ds) => ok({ ls: Object.keys(localStorage).sort(), ss: Object.keys(sessionStorage).sort(), dbs: ds.map((d) => d.name).sort(), last: localStorage.getItem('hub_last_unit'), notes: window.HubNotes ? window.HubNotes.list().length : -1 }))));
  const wipe = async (p) => { await ev(p, () => { window.__confirms = []; window.confirm = (t) => { window.__confirms.push(String(t)); return true; }; const d = document.querySelector('#settings'); if (!d.open) document.querySelector('#setBtn').click(); window.__desc = document.querySelector('#wipeBtn').parentNode.textContent; sessionStorage.setItem('__asked', ''); const c0 = window.confirm; window.confirm = (t) => { sessionStorage.setItem('__asked', sessionStorage.getItem('__asked') + '\n----\n' + t); return c0(t); }; document.querySelector('#wipeBtn').click(); }); await sleep(3200); await ready(p); await sleep(600); };
  const p = await open('repro', 'home');
  await check('[F6] 清除後只剩主題：考試日期、帳號記號、未上傳校正、手寫筆設定、繼續上次、預覽版的鍵、sessionStorage 的筆記來源都清掉；別的網站的鍵不動', async () => {
    await ev(p, () => {
      const S = window.VR.Store; S.u(window.VR.STUDY_UNITS[0]).seen = 1700000000000; S.save();
      const L = { hub_unit_exams_v1: '{"repro":"2027-01-10"}', hub_owner_uid: '"UID_PREV"', hub_fix_pending_repro: '{"f|v":{"at":1,"marks":[]}}', hub_fix_repro: '{}', hub_ink_prefs: '{"w":3}', hub_last_unit: '"bone"', hub_notes_v1: '{"items":{}}', hub_qdraft_repro: '{}',
        Preview_hub_notes_v1: '{"items":{"c~x":{"en":"preview note"}}}', Preview_hub_qdraft_repro: '{}', Preview_VetRepro_v2: '{"v":2,"units":{"x":{"seen":1}}}', Preview_VetBone2_v2_atlas: 'a/b', VetBone2_v2: '{"v":2,"units":{"x":{"seen":1}}}', hub_theme: '"dark"', other_site_key: 'keep' };
      Object.keys(L).forEach((k) => localStorage.setItem(k, L[k]));
      sessionStorage.setItem('hub_notes_from', '{"href":"x","name":"y"}'); sessionStorage.setItem('hub_notes_filter', '{}');
      return Promise.all(['HubNotes_DB_v1', 'Preview_HubNotes_DB_v1', 'Preview_VetBone2_DB_v1'].map((n) => new Promise((ok) => { const r = indexedDB.open(n, 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => { r.result.close(); ok(); }; })));
    });
    await wipe(p);
    const r = await left(p), asked = await ev(p, () => sessionStorage.getItem('__asked') || '');
    const ls = r.ls.filter((k) => k !== 'hub_last_unit'), ss = r.ss.filter((k) => k !== '__asked'), dbs = r.dbs.filter((d) => /HubNotes|Preview_/.test(d));
    // hub_last_unit：重新載入時 shared/plan.js 會記下現在這個單元，不能還是清除前的值
    assert(ls.join() === 'hub_theme,other_site_key' && r.last !== '"bone"' && !ss.length && !dbs.length, JSON.stringify({ ls: r.ls, last: r.last, ss, dbs: r.dbs }));
    assert(/考試日期/.test(asked) && /預覽版/.test(asked) && /只保留：主題/.test(asked) && /筆記/.test(asked) && /雲端/.test(asked) && asked.split('----').length === 3, '確認文字：' + asked.slice(0, 300));
    return '剩 ' + r.ls.join(',');
  });
  await check('[F6] 設定裡的說明也寫到考試日期、只留主題', async () => {
    await click(p, '#setBtn'); const t = await ev(p, () => document.querySelector('#wipeBtn').parentNode.textContent);
    assert(/考試日期/.test(t) && /只留主題設定/.test(t), t);
  });
  await check('[F7] 臨時筆記打完字 0.1 秒內按清除：重新載入後卡片清單、暫存、筆記資料庫都沒有被寫回來', async () => {
    await ev(p, () => { const d = document.querySelector('#settings'); if (d.open) d.close(); document.querySelector('.notes-link').click(); }); await sleep(600);
    await ev(p, () => document.querySelector('.qn-text').focus()); await p.send('Input.insertText', { text: 'first saved note' }); await sleep(1500);
    const before = await left(p);
    await ev(p, () => document.querySelector('.qn-text').focus()); await p.send('Input.insertText', { text: ' UNSAVED-TAIL' }); await sleep(100);
    await wipe(p);
    const r = await left(p), bad = r.ls.filter((k) => /hub_notes|hub_qdraft/.test(k)), dbs = r.dbs.filter((d) => /HubNotes/.test(d));
    assert(before.notes === 1 && !bad.length && !dbs.length && r.notes === 0, JSON.stringify({ before: before.notes, ls: r.ls, dbs: r.dbs, notes: r.notes }));
    return '清除前 1 張卡 → 清除後 localStorage ' + r.ls.join(',') + '；筆記 ' + r.notes + ' 張';
  });
  // b18 F7：上面那條只靠 notesQuiet 最多 2 秒的等待就會過（關面板、攔 pagehide 各自拿掉都還過）。這兩條各自缺一個就會寫回：
  //   [慢] 裝置忙（筆記 0.7 秒的自動存檔被延到 2.6 秒）＋重新載入慢（網路慢，舊頁面多活 3 秒）：不先關面板（存完才關、取消自動存檔），
  //        等 2 秒後清掉，延後的自動存檔在舊頁面還活著時把卡片寫回
  //   [關不掉] 關面板超過 2 秒（等到逾時就照清），還沒存的字留在面板：重新載入時的 pagehide 沒攔，筆記模組離開前的 flush 寫回
  for (const [name, delay, swallow] of [['慢', 2600, false], ['關不掉', 10000, true]]) {
    await check(`[F7][${name}] 臨時筆記還有沒存的字時清除：重新載入後卡片清單、暫存、筆記資料庫都沒有被寫回`, async () => {
      const q = await open('repro', 'home');
      try {
        await ev(q, () => document.querySelector('.notes-link').click()); await sleep(600);
        await ev(q, () => document.querySelector('.qn-text').focus()); await q.send('Input.insertText', { text: 'first saved note' }); await sleep(1500);
        await ev(q, (delay, swallow) => {
          const st = window.setTimeout; window.setTimeout = (f, ms, ...a) => st(f, ms === 700 ? delay : ms, ...a);
          if (swallow) document.querySelector('.qn').addEventListener('click', (e) => { if (e.target.closest('.qn-x')) e.stopPropagation(); }, true);
        }, delay, swallow);
        await ev(q, () => document.querySelector('.qn-text').focus()); await q.send('Input.insertText', { text: ' UNSAVED-TAIL' }); await sleep(100);
        await q.send('Fetch.enable', { patterns: [{ urlPattern: '*/repro/index.html*', requestStage: 'Request' }] });
        const off = q.client.onSession(q.sessionId, (m, a) => { if (m === 'Fetch.requestPaused') setTimeout(() => q.send('Fetch.continueRequest', { requestId: a.requestId }).catch(() => {}), 3000); });
        await ev(q, () => { window.confirm = () => true; const d = document.querySelector('#settings'); if (!d.open) document.querySelector('#setBtn').click(); document.querySelector('#wipeBtn').click(); });
        await sleep(6500); off(); await q.send('Fetch.disable').catch(() => {}); await ready(q); await sleep(600);
        const r = await left(q), bad = r.ls.filter((k) => /hub_notes|hub_qdraft/.test(k)), dbs = r.dbs.filter((d) => /HubNotes/.test(d));
        assert(!bad.length && !dbs.length && r.notes === 0, JSON.stringify({ ls: r.ls, dbs: r.dbs, notes: r.notes }));
        return 'localStorage ' + r.ls.join(',') + '；筆記 ' + r.notes + ' 張';
      } finally { await q.close(); }
    });
  }
  // b18 F6：首頁分頁開著時在單元頁清除。首頁記憶體裡還有考試日期，之後在首頁改任一單元的日期會把整份（含已刪的）寫回
  await check('[F6] 首頁分頁開著時在單元頁清除：首頁跟著重新載入，之後在首頁改鳥類日期不會把骨骼、生殖的舊日期寫回', async () => {
    const t = await br.client.send('Target.createTarget', { url: 'about:blank', browserContextId: p.browserContextId }), at = await br.client.send('Target.attachToTarget', { targetId: t.targetId, flatten: true });
    const H = new PageSession(br, br.client, p.browserContextId, t.targetId, at.sessionId); await H.init(); await H.setViewport(1280, 900);
    try {
      await H.goto(srv.baseUrl + '/index.html', { timeoutMs: 60000 });
      const setDate = (id, d) => ev(H, (id, d) => { const i = document.getElementById('d-' + id); if (!i) return false; i.value = d; i.dispatchEvent(new Event('change', { bubbles: true })); return true; }, id, d);
      let ok = false; for (let i = 0; i < 40 && !ok; i++) { await sleep(250); ok = await setDate('bone', '2027-01-10').catch(() => false); }
      await setDate('repro', '2027-01-20'); await ev(H, () => { window.__before = 1; });
      await wipe(p);
      let reloaded = false; for (let i = 0; i < 40 && !reloaded; i++) { await sleep(250); reloaded = await ev(H, () => !window.__before && !!document.getElementById('d-avian')).catch(() => false); }
      await setDate('avian', '2027-02-01');
      const ex = await ev(H, () => localStorage.getItem('hub_unit_exams_v1'));
      assert(reloaded && ex === '{"avian":"2027-02-01"}', JSON.stringify({ reloaded, ex }));
      return ex;
    } finally { await H.close(); }
  });
  await check('[F6/F7] 無例外', async () => { const e = errs(p); assert(!e.length, e.slice(0, 3).join(' | ')); });
  await p.close();
}

// ---------- F3：0.4 秒防連點涵蓋鍵盤；長按（autoRepeat）不連答、不一路跳到交卷 ----------
if (want('F3')) {
  // 真的鍵盤事件（isTrusted）；repeat＝按住不放時系統自動重複的那種
  const key = async (p, k, { repeat = false, up = true } = {}) => { const code = /^[0-9]$/.test(k) ? 'Digit' + k : k, vk = k === 'Enter' ? 13 : k.toUpperCase().charCodeAt(0); const base = { key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk }; await p.send('Input.dispatchKeyEvent', { ...base, type: 'rawKeyDown', autoRepeat: repeat }); if (up) await p.send('Input.dispatchKeyEvent', { ...base, type: 'keyUp' }); };
  const blur = (p) => ev(p, () => { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); });
  {
    const p = await open('repro', 'quiz');
    await click(p, '[data-tmode="t10"]'); await sleep(150); await click(p, '[data-tstart]'); await sleep(500);
    // 計時刷題畫面上目前這題的題號（Q 不外露，用 quizQ）；已作答數看頂列進度
    const cur = () => ev(p, () => { const q = window.VR.quizQ(); return { id: q && q.id, mc: !!document.querySelector('.opts [data-opt]'), done: !!document.querySelector('.tscore') }; });
    const toMc = async () => { for (let i = 0; i < 40; i++) { const c = await cur(); if (c.mc) return c; await sleep(450); await blur(p); await key(p, 'j'); await sleep(120); } throw new Error('找不到選擇題'); };
    await check('[F3] 計時刷題：數字鍵 60ms 內連按兩下只答 1 題（第二下不算）；0.5 秒後再按才答下一題', async () => {
      const a = await toMc(); await sleep(500); await blur(p);
      await key(p, '1'); await sleep(60); const b = await cur(); await key(p, '1'); await sleep(250); const c = await cur();
      assert(b.id !== a.id && c.id === b.id, `第一下 ${a.id}→${b.id}；60ms 後第二下 → ${c.id}（應該還在 ${b.id}）`);
      if (c.mc) { await sleep(450); await key(p, '1'); await sleep(200); const d = await cur(); assert(d.id !== c.id, '0.5 秒後的按鍵應該要算'); }
      return `${a.id} → ${b.id}，第二下被擋`;
    });
    await check('[F3] 計時刷題：按住數字鍵（8 次自動重複）只答 1 題', async () => {
      const a = await toMc(); await sleep(500); await blur(p);
      await key(p, '1', { up: false }); const b = await cur();
      for (let i = 0; i < 8; i++) { await key(p, '1', { repeat: true, up: false }); await sleep(70); }
      const c = await cur(); await p.send('Input.dispatchKeyEvent', { type: 'keyUp', key: '1', code: 'Digit1', windowsVirtualKeyCode: 49, nativeVirtualKeyCode: 49 });
      assert(b.id !== a.id && c.id === b.id && !c.done, `${a.id}→${b.id}→${c.id}`);
    });
    await check('[F3][quiz] 無例外', async () => { const e = errs(p); assert(!e.length, e.slice(0, 3).join(' | ')); });
    await p.close();
  }
  {
    const p = await open('repro', 'spot');
    await p.selectOption('#spType', 'fill'); await sleep(200); // 題型在開始前選；計時中沒有這個選單
    await click(p, '[data-tmode="t10"]'); await sleep(150); await click(p, '[data-tstart]'); await sleep(600);
    const st = () => ev(p, () => ({ done: !!document.querySelector('.tscore'), prog: (document.querySelector('.work-head') || document.body).textContent.replace(/\s+/g, ' ').match(/\d+\s*\/\s*\d+/g) }));
    await check('[F3] 計時指認：按住 Enter 一秒（30 次自動重複）不會一路跳題交卷（只有第一下算）', async () => {
      await blur(p); const a = await st();
      await key(p, 'Enter', { up: false }); for (let i = 0; i < 30; i++) { await key(p, 'Enter', { repeat: true, up: false }); await sleep(30); }
      await p.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 }); await sleep(300);
      const b = await st();
      assert(!a.done && !b.done, '按住 Enter 後交卷了：' + JSON.stringify(b));
      const i0 = await ev(p, () => document.querySelector('#work').innerHTML.length);
      return '按住後仍在作答中 ' + JSON.stringify(b.prog) + '（畫面 ' + i0 + ' 字）';
    });
    await check('[F3] 指認填空：在輸入框按住 Enter 不會連送空白答案', async () => {
      await sleep(450); await ev(p, () => document.querySelector('#spIn').focus());
      const n0 = await ev(p, () => window.VR.Store.mem.sessions.slice(-1)[0].n);
      for (let i = 0; i < 10; i++) { await key(p, 'Enter', { repeat: true, up: false }); await sleep(30); }
      await p.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 }); await sleep(200);
      const r = await ev(p, () => ({ n: window.VR.Store.mem.sessions.slice(-1)[0].n, done: !!document.querySelector('.tscore') }));
      assert(r.n === n0 && !r.done, `作答數 ${n0} → ${r.n}`);
    });
    await check('[F3][spot] 無例外', async () => { const e = errs(p); assert(!e.length, e.slice(0, 3).join(' | ')); });
    await p.close();
  }
}

// ---------- F1：names.js 載入失敗／還沒載到時不可默默判對 ----------
if (want('F1')) {
  const only = (p, name) => ev(p, (name) => { const U = window.VR_DATA.units, k = Object.keys(U).find((k) => U[k].content && U[k].tier !== 'ref' && U[k].en.replace(/\s*\(.*?\)\s*/g, ' ').trim().toLowerCase() === name); if (!k) return null; window.VR.Store.mem.units = {}; window.VR.Store.mem.units[k] = { weak: true, wrong: 1, streak: 0 }; return k; }, name);
  const send = async (p, name, typed) => { assert(await only(p, name), '找不到 ' + name); await p.selectOption('#spGrp', 'all'); await sleep(60); await p.selectOption('#spGrp', 'weak'); await sleep(150); await ev(p, (t) => { document.getElementById('spIn').value = t; document.querySelector('[data-sp-send]').click(); }, typed); };
  const verdict = (p) => ev(p, () => ({ v: (document.querySelector('.verdict') || {}).textContent || '', note: (document.querySelector('.names-off') || {}).textContent || '', busy: !!(document.querySelector('[data-sp-send]') || {}).disabled }));
  const waitVerdict = async (p, ms) => { const t0 = Date.now(); for (;;) { const r = await verdict(p); if (r.v || Date.now() - t0 > ms) return Object.assign(r, { ms: Date.now() - t0 }); await sleep(100); } };
  {
    const p = await open('bone', 'home', 'desktop', async (p) => { await p.send('Network.enable', {}); await p.send('Network.setBlockedURLs', { urls: ['*runtime/names.js*'] }); });
    await nav(p, 'spot'); await p.selectOption('#spType', 'fill'); await sleep(600);
    await check('[F1] names.js 被擋（載入失敗）：題目 ilium 填 ileum → 只能比本單元，回饋註明「跨單元名稱比對暫時無法使用」', async () => {
      await send(p, 'ilium', 'ileum'); const r = await waitVerdict(p, 6000);
      assert(r.v === '答對' && /跨單元名稱比對暫時無法使用/.test(r.note), JSON.stringify(r));
      return `「${r.v}」＋${r.note.slice(0, 16)}…`;
    });
    await check('[F1] names.js 被擋：完全拼對（ilium）不用等、沒有註明；差很多的照樣判錯', async () => {
      await send(p, 'ilium', 'ilium'); await sleep(300); const a = await verdict(p);
      await send(p, 'ilium', 'femur'); await sleep(300); const b = await verdict(p);
      assert(a.v === '答對' && !a.note && b.v === '答錯' && !b.note, JSON.stringify({ a, b }));
    });
    await check('[F1] names.js 被擋：填圖卷有一格是差一個字母的容錯命中 → 成績列註明；全部拼對就沒有註明', async () => {
      await p.selectOption('#spScope', 'paper'); await sleep(250);
      const submit = async () => { await click(p, '[data-pp-submit]'); for (let i = 0; i < 40; i++) { if (await ev(p, () => !!document.querySelector('.pp-score'))) break; await sleep(100); } return ev(p, () => ({ note: (document.querySelector('.names-off') || {}).textContent || '', rows: [...document.querySelectorAll('.pp-row')].map((r) => [r.classList.contains('ok'), (r.querySelector('.pp-key') || {}).textContent || ''] ) })); };
      const blank = await submit(); // 先交白卷看每格的答案
      const i = blank.rows.findIndex((r) => r[1].length > 9 && !/[()]/.test(r[1])); assert(i >= 0, '找不到夠長的名稱');
      const name = blank.rows[i][1];
      const again = async (typed) => { await click(p, '[data-pp-again]'); await sleep(200); await ev(p, (n, t) => { const x = document.querySelector('[data-pp="' + n + '"]'); x.value = t; x.dispatchEvent(new Event('input', { bubbles: true })); }, i + 1, typed); return submit(); };
      const typo = await again(name.slice(0, -1) + (name.slice(-1) === 'x' ? 'z' : 'x')), exact = await again(name);
      assert(typo.rows[i][0] && /跨單元名稱比對暫時無法使用/.test(typo.note) && exact.rows[i][0] && !exact.note && !blank.note, JSON.stringify({ name, typo: [typo.rows[i], typo.note.slice(0, 12)], exact: [exact.rows[i], exact.note] }));
      await p.selectOption('#spScope', 'rand'); await sleep(200);
      return `第 ${i + 1} 格 ${name}`;
    });
    await check('[F1] 載入失敗後不留壞掉的標籤；解除封鎖、離開再回到看圖指認就重試載到，ileum 判錯、沒有註明', async () => {
      const tags = await ev(p, () => document.querySelectorAll('#vrNames').length);
      await p.send('Network.setBlockedURLs', { urls: [] });
      await nav(p, 'home'); await nav(p, 'spot'); await p.waitFor('!!window.VR_NAMES', 10000);
      await send(p, 'ilium', 'ileum'); const r = await waitVerdict(p, 3000);
      assert(tags === 0 && r.v === '答錯' && !r.note, JSON.stringify({ tags, r }));
    });
    await check('[F1][blocked] 無例外', async () => { const e = errs(p); assert(!e.length, e.slice(0, 3).join(' | ')); });
    await p.close();
  }
  for (const [delay, want2] of [[1800, '答錯'], [5000, '答對']]) {
    const p = await open('bone', 'home');
    await p.send('Fetch.enable', { patterns: [{ urlPattern: '*runtime/names.js*' }] });
    br.client.onSession(p.sessionId, (method, params) => { if (method === 'Fetch.requestPaused') setTimeout(() => p.send('Fetch.continueRequest', { requestId: params.requestId }).catch(() => {}), delay); });
    await nav(p, 'spot'); await p.selectOption('#spType', 'fill'); await sleep(150);
    await check(delay < 3000 ? '[F1] names.js 慢 1.8 秒才到：這段時間填 ileum 會等名單到了才判 → 答錯（不是先判對）' : '[F1] names.js 慢 5 秒：等到逾時（約 3 秒）才只比本單元 → 答對＋註明；名單到了之後同一題填 ileum → 答錯、沒有註明', async () => {
      const had = await ev(p, () => typeof window.VR_NAMES);
      await send(p, 'ilium', 'ileum'); await sleep(300); const early = await verdict(p); const r = await waitVerdict(p, 6000);
      assert(had === 'undefined' && !early.v && early.busy && r.v === want2 && !!r.note === (delay > 3000), JSON.stringify({ had, early, r }));
      if (delay > 3000) {
        assert(r.ms > 2000, '應該等到逾時：' + r.ms);
        await p.waitFor('!!window.VR_NAMES', 10000); await send(p, 'ilium', 'ileum'); const r2 = await waitVerdict(p, 3000);
        assert(r2.v === '答錯' && !r2.note, JSON.stringify(r2));
      }
      return `送出時名單還沒到、送出鈕暫停；${r.ms + 300}ms 後判「${r.v}」${r.note ? '＋註明' : ''}`;
    });
    await check('[F1][slow ' + delay + '] 無例外', async () => { const e = errs(p); assert(!e.length, e.slice(0, 3).join(' | ')); });
    await p.close();
  }
}

// ---------- b16 N5／N7／N8／N1：「中文」遮罩；D10 textarea；N2 肌肉頂列 ----------
if (want('ZH')) {
  // 讀屏實際會念的名稱與角色（Chrome 的無障礙樹）
  const ax = async (p, sel) => { const doc = await p.send('DOM.getDocument', { depth: 0 }); const q = await p.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: sel }); assert(q && q.nodeId, '找不到 ' + sel); const t = await p.send('Accessibility.getPartialAXTree', { nodeId: q.nodeId, fetchRelatives: false }); const n = t.nodes[0]; return { role: n.role && n.role.value, name: (n.name && n.name.value) || '', ignored: !!n.ignored }; };
  {
    const p = await open('repro', 'unit');
    await sleep(600);
    await check('[N5] 主內容的「中文」（單元標題）：遮住時是按鈕「顯示中文」、不含中文名；翻開後名稱才是中文本身', async () => {
      const zh = await ev(p, () => document.querySelector('.unit-head .zhv').textContent);
      const a0 = await ax(p, '.unit-head .zhv'), s0 = await ev(p, () => { const z = document.querySelector('.unit-head .zhv'); return { ti: z.tabIndex, pressed: z.getAttribute('aria-pressed'), solo: z.classList.contains('zhs') }; });
      await click(p, '.unit-head .zhv'); await sleep(150);
      const a1 = await ax(p, '.unit-head .zhv'), s1 = await ev(p, () => { const z = document.querySelector('.unit-head .zhv'); return { pressed: z.getAttribute('aria-pressed'), label: z.getAttribute('aria-label') }; });
      assert(a0.role === 'button' && a0.name === '顯示中文' && a0.name.indexOf(zh) < 0 && s0.ti === 0 && s0.pressed === 'false' && s0.solo, '遮住：' + JSON.stringify({ a0, s0, zh }));
      assert(a1.name === zh && s1.pressed === 'true' && s1.label === null, '翻開：' + JSON.stringify({ a1, s1, zh }));
      return `遮住「${a0.name}」→ 翻開「${a1.name}」`;
    });
    await check('[N5][N7] 目錄列裡的「中文」：遮住時讀屏只念英文名（列的名稱不含中文）、不是按鈕包在連結裡；同一構造翻開後才念得到', async () => {
      const r = await ev(p, () => { const row = document.querySelector('#rail a.row[aria-current="true"]'), z = row.querySelector('.zhv'); return { on: z.classList.contains('on'), role: z.getAttribute('role'), hidden: z.getAttribute('aria-hidden'), zh: z.textContent }; });
      const open1 = await ax(p, '#rail a.row[aria-current="true"]'); // 上一條已把這個構造翻開（同構造一起切換）
      await click(p, '.unit-head .zhv'); await sleep(150);
      const r2 = await ev(p, () => { const z = document.querySelector('#rail a.row[aria-current="true"] .zhv'); return { on: z.classList.contains('on'), role: z.getAttribute('role'), hidden: z.getAttribute('aria-hidden') }; });
      const masked = await ax(p, '#rail a.row[aria-current="true"]');
      assert(r.on && r.role === null && r.hidden === null && open1.name.indexOf(r.zh) >= 0, '翻開時：' + JSON.stringify({ r, open1 }));
      assert(!r2.on && r2.role === null && r2.hidden === 'true' && masked.role === 'link' && masked.name.indexOf(r.zh) < 0 && !/中文/.test(masked.name), '遮住時：' + JSON.stringify({ r2, masked }));
      return `遮住時列名「${masked.name}」`;
    });
    await check('[N7] Tab 停點：目錄、關聯小卡、表格列裡的「中文」都不在 Tab 順序；主內容區的才是', async () => {
      const r = await ev(p, () => { const zs = [...document.querySelectorAll('.zhv')]; const inList = zs.filter((z) => z.closest('#rail, a, button, summary, table')), main = zs.filter((z) => !z.closest('#rail, a, button, summary, table')); return { list: inList.length, listTab: inList.filter((z) => z.tabIndex >= 0).length, nestedBtn: zs.filter((z) => z.getAttribute('role') === 'button' && z.parentElement.closest('a, button, summary')).length, main: main.length, mainTab: main.filter((z) => z.tabIndex === 0 && z.getAttribute('role') === 'button').length }; });
      assert(r.list > 50 && r.listTab === 0 && r.nestedBtn === 0 && r.main >= 1 && r.mainTab === r.main, JSON.stringify(r));
      return `清單內 ${r.list} 個都不可 Tab；主內容 ${r.main} 個可 Tab`;
    });
    await check('[N7] 清單列裡的「中文」滑鼠點、鍵盤（焦點在上面按 Enter）仍可翻開，不會導頁', async () => {
      const h0 = await ev(p, () => location.hash);
      const k = await ev(p, () => { const z = document.querySelectorAll('#rail a.row .zhv')[3]; z.scrollIntoView({ block: 'center' }); z.click(); return z.dataset.zk; });
      const a = await ev(p, (k) => document.querySelector('#rail a.row .zhv[data-zk="' + k + '"]').classList.contains('on'), k);
      await ev(p, (k) => document.querySelector('#rail a.row .zhv[data-zk="' + k + '"]').focus(), k); await p.pressKey('Enter'); await sleep(200);
      const b = await ev(p, (k) => ({ on: document.querySelector('#rail a.row .zhv[data-zk="' + k + '"]').classList.contains('on'), hash: location.hash }), k);
      assert(a && !b.on && b.hash === h0, JSON.stringify({ a, b, h0 }));
    });
    await check('[ZH][repro] 無例外', async () => { const e = errs(p); assert(!e.length, e.slice(0, 3).join(' | ')); });
    await p.close();
  }
  for (const vp of ['phone', 'desktop']) {
    const p = await open('bone', 'spot', vp);
    await sleep(500);
    await check(`[N8][${vp}] 看圖指認作答後：選項不是 disabled（aria-disabled、不可再選），裡面的「中文」用${vp === 'phone' ? '觸控' : '滑鼠'}點得開；沒有按鈕包按鈕`, async () => {
      if (!(await ev(p, () => !!document.querySelector('button.opt')))) { await p.selectOption('#spType', 'mc4'); await sleep(250); } // 桌機預設是填空
      await click(p, 'button.opt'); await sleep(500);
      const n0 = await ev(p, () => window.VR.Store.mem.sessions.slice(-1)[0].n);
      const st = await ev(p, () => { const os = [...document.querySelectorAll('button.opt')]; const z = document.querySelector('button.opt .zhv'); z.id = '__z'; z.scrollIntoView({ block: 'center' }); const b = z.getBoundingClientRect(); return { n: os.length, disabled: os.filter((o) => o.disabled).length, aria: os.filter((o) => o.getAttribute('aria-disabled') === 'true' && o.tabIndex === -1).length, role: z.getAttribute('role'), x: b.left + b.width / 2, y: b.top + b.height / 2 }; });
      if (vp === 'phone') { await p.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: st.x, y: st.y }] }); await p.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); } else await p.clickPoint(st.x, st.y);
      await sleep(400);
      const after = await ev(p, () => ({ on: document.getElementById('__z').classList.contains('on'), n: window.VR.Store.mem.sessions.slice(-1)[0].n, verdicts: document.querySelectorAll('.verdict').length }));
      // 再點另一個選項（真的點擊）：不可以再作答
      const pt = await ev(p, () => { const o = [...document.querySelectorAll('button.opt')].find((o) => !o.classList.contains('right') && !o.classList.contains('wrong')); const b = o.querySelector('.k').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; });
      await p.clickPoint(pt.x, pt.y); await sleep(300);
      const n2 = await ev(p, () => window.VR.Store.mem.sessions.slice(-1)[0].n);
      assert(st.n >= 4 && st.disabled === 0 && st.aria === st.n && st.role === null && after.on && after.n === n0 && n2 === n0 && after.verdicts === 1, JSON.stringify({ st, after, n0, n2 }));
      return `${st.n} 個選項 aria-disabled；中文翻開；作答數維持 ${n2}`;
    });
    if (vp === 'phone') await check('[N1] 觸控：主內容區單獨出現的「中文」（指認回饋、單元標題）元素高度 ≥44px', async () => {
      const a = await ev(p, () => [...document.querySelectorAll('.zhv.zhs')].map((z) => Math.round(z.getBoundingClientRect().height)));
      await nav(p, 'unit'); await sleep(500);
      const b = await ev(p, () => [...document.querySelectorAll('#work .zhv.zhs')].filter((z) => z.getBoundingClientRect().width).map((z) => Math.round(z.getBoundingClientRect().height)));
      await ev(p, () => document.querySelector('.unit-head .zhv').click()); await sleep(250);
      const c = await ev(p, () => Math.round(document.querySelector('.unit-head .zhv').getBoundingClientRect().height));
      assert(a.length >= 1 && b.length >= 1 && a.concat(b, [c]).every((h) => h >= 44), JSON.stringify({ a, b, c }));
      return `指認回饋 ${a.join('/')}px、單元頁 ${b.slice(0, 4).join('/')}px、翻開後 ${c}px`;
    });
    await check(`[ZH][bone ${vp}] 無例外`, async () => { const e = errs(p); assert(!e.length, e.slice(0, 3).join(' | ')); });
    await p.close();
  }
  await check('[D10] 問答題作答框、貼上紀錄的 textarea.field：touch-action 是 manipulation', async () => {
    const p = await open('repro', 'home', 'ipad');
    try {
      await click(p, '#setBtn'); await click(p, '#pasteBtn');
      const t = await ev(p, () => getComputedStyle(document.querySelector('textarea.field')).touchAction);
      assert(t === 'manipulation', t); return t;
    } finally { await p.close(); }
  });
  await check('[N2] 肌肉 1181–1260：頂列維持一列，設定鈕在最右、不掉到第二列', async () => {
    const p = await br.newPage(); const out = [];
    try {
      for (const w of [1181, 1200, 1220, 1240, 1261]) {
        await p.setViewport(w, 800); if (w === 1181) { await p.goto(srv.baseUrl + '/muscle/index.html#atlas', { timeoutMs: 60000 }); await ready(p); await sleep(800); } else await sleep(300);
        const r = await ev(p, () => { const t = document.querySelector('.top').getBoundingClientRect(), s = document.querySelector('#setBtn').getBoundingClientRect(), b = document.querySelector('.brand').getBoundingClientRect(); return { h: Math.round(t.height), sameRow: Math.abs((s.top + s.height / 2) - (b.top + b.height / 2)) < 12, right: Math.round(s.right), cw: document.documentElement.clientWidth, sw: document.documentElement.scrollWidth }; });
        assert(r.sameRow && r.h < 70 && r.right <= r.cw && r.sw <= r.cw && r.right > r.cw - 40, w + 'px：' + JSON.stringify(r)); out.push(w + ':' + r.h);
      }
      return out.join(' ');
    } finally { await p.close(); }
  });
}

// ---------- b20 README (b)：問答題的題型標籤和範圍鈕同名（不是「簡答題」） ----------
if (want('B20')) {
  await check('[b20] 範圍選「問答題」：範圍選項與題目上的題型標籤都叫「問答題」，沒有「簡答題」', async () => {
    const p = await open('repro', 'quiz');
    try {
      await p.selectOption('#qScope', 'sa'); await sleep(300);
      const r = await ev(p, () => ({ opt: [...document.querySelectorAll('#qScope option')].map((o) => o.textContent).filter((t) => /答題/.test(t)), meta: (document.querySelector('.qmeta') || {}).textContent || '', work: document.querySelector('#work').textContent }));
      assert(r.opt.some((t) => /^問答題/.test(t)) && /問答題/.test(r.meta) && !/簡答題/.test(r.work), JSON.stringify({ opt: r.opt, meta: r.meta }));
      return r.meta;
    } finally { await p.close(); }
  });
}

// ---------- b19 APP-todoTextNpd（b19/killers/plan_todo_head.mjs 併入）：單元頁「今天還要新學 N 個」的 N＝今天還剩的（todo），不是當天配額 ----------
if (want('PLAN')) {
  await check('[b19 todo] 有考試日期、今天在複習頁學了 5 個之後：單元頁標頭「今天還要新學 N 個」與「今日新單元」都是還剩的 todo（< 配額 newPerDay）', async () => {
    const p = await open('muscle', 'home', 'desktop', async (p) => { await ev(p, () => { const d = new Date(Date.now() + 3 * 864e5), ymd = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); localStorage.setItem('hub_unit_exams_v1', JSON.stringify({ muscle: ymd })); }); });
    try {
      await nav(p, 'review'); await sleep(300);
      for (let i = 0; i < 5; i++) { await click(p, '[data-flip]'); await sleep(60); await click(p, '[data-rate="3"]'); await sleep(100); }
      const r = await ev(p, () => ({ pl: window.HUB_PLAN(), head: document.querySelector('.work-head .muted').textContent, fresh: document.querySelectorAll('.work-head .stat')[1].textContent }));
      assert(r.pl && r.pl.todo > 0 && r.pl.todo < r.pl.newPerDay, '計畫：' + JSON.stringify(r.pl));
      assert(new RegExp('今天還要新學 ' + r.pl.todo + ' 個').test(r.head), `標頭「${r.head}」應是還剩的 ${r.pl.todo}（配額 ${r.pl.newPerDay}）`);
      assert(r.fresh === r.pl.todo + '今日新單元', r.fresh);
      return r.head;
    } finally { await p.close(); }
  });
}

// ---------- b15 N15-06：window.VR.rvUnits（shared/plan.js 用同一份「排得進複習」規則） ----------
if (want('RV')) {
  await check('[N15-06] window.VR.rvUnits() 匯出排得進複習的構造 key：等於「可學而且圖上有自己的框」，神經有排不進來的（比 STUDY_UNITS 少）', async () => {
    const p = await open('neuro', 'home');
    try {
      const r = await ev(p, () => {
        const VR = window.VR, D = window.VR_DATA, V = {}; if (typeof VR.rvUnits !== 'function') return { missing: true };
        Object.keys(D.figs).forEach((f) => D.figs[f].views.forEach((v) => { V[f + '|' + v.id] = v; }));
        const expect = VR.STUDY_UNITS.filter((k) => (D.units[k].apps || []).some((a) => { const v = V[a.fig + '|' + a.view]; return v && v.marks.some((m) => m.u === k); }));
        const got = VR.rvUnits();
        return { isArr: Array.isArray(got), got: got.length, expect: expect.length, same: got.slice().sort().join() === expect.slice().sort().join(), study: VR.STUDY_UNITS.length };
      });
      assert(!r.missing && r.isArr && r.same && r.got > 0 && r.got < r.study, JSON.stringify(r));
      return `${r.got}／可學 ${r.study}`;
    } finally { await p.close(); }
  });
  // b19 觀察：RVU 快取在拉到補框校正（shared/fixes.js 套用、sync.js replaceAll）後不重算 → 單元頁計畫分母、複習清單少算補了框的構造
  await check('[N15-06] 雲端校正替沒有框的構造補了框之後：VR.rvUnits() 重算、包含它（不沿用舊快取）', async () => {
    const p = await open('neuro', 'home');
    try {
      const r = await ev(p, () => {
        const VR = window.VR, D = window.VR_DATA, before = VR.rvUnits().slice(), k = VR.STUDY_UNITS.find((x) => before.indexOf(x) < 0);
        if (!k || !window.HubFix) return { k, fix: !!window.HubFix };
        const f = Object.keys(D.figs)[0], v = D.figs[f].views[0], key = f + '|' + v.id;
        const changed = window.HubFix.replaceAll({ [key]: v.marks.concat([{ u: k, box: [1, 1, 6, 4] }]) });
        const after = VR.rvUnits();
        window.HubFix.replaceAll({}); // 還原
        return { k, changed, before: before.length, after: after.length, has: after.indexOf(k) >= 0, back: VR.rvUnits().indexOf(k) >= 0 };
      });
      assert(r.k && r.changed && r.has && r.after === r.before + 1 && !r.back, JSON.stringify(r));
      return `${r.k}：${r.before} → ${r.after}，還原後不含`;
    } finally { await p.close(); }
  });
}

// ---------- b18 F2：時鐘往回之後裝置睡著（分頁隱藏到再顯示）：睡掉的時間照算 ----------
if (want('F2')) {
  const p = await open('repro', 'quiz');
  await ev(p, () => { const real = Date.now.bind(Date); window.__off = 0; Date.now = () => real() + window.__off; });
  // 睡眠＝分頁隱藏期間牆上時鐘照走、performance.now 停住：用 __off 加上睡掉的時間模擬
  const vis = (st) => ev(p, (st) => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => st }); document.dispatchEvent(new Event('visibilitychange')); }, st);
  const state = () => ev(p, () => ({ left: (document.querySelector('#tleft') || {}).textContent || null, done: !!document.querySelector('.tscore') }));
  const secs = (t) => { const m = /^(\d+):(\d\d)$/.exec(t || ''); return m ? +m[1] * 60 + +m[2] : NaN; };
  const start = async () => { await click(p, '[data-tmode="t10"]'); await sleep(150); await click(p, '[data-tstart]'); await sleep(300); };
  await start();
  await check('[F2] 隱藏 1.5 秒再顯示（沒睡著）：倒數照實際經過，不多扣', async () => {
    await vis('hidden'); await sleep(1500); await vis('visible'); await sleep(1100);
    const s = await state(); assert(!s.done && secs(s.left) >= 595 && secs(s.left) <= 598, JSON.stringify(s)); return s.left;
  });
  await check('[F2] 時鐘往回 1 小時後睡 11 分鐘（分頁隱藏→顯示）：10 分鐘測驗時間到交卷', async () => {
    await ev(p, () => { window.__off = -3600e3; }); await sleep(1200);
    const s1 = await state(); assert(!s1.done && secs(s1.left) >= 590, '往回後：' + JSON.stringify(s1));
    await vis('hidden'); await ev(p, () => { window.__off = -3600e3 + 11 * 60e3; }); await vis('visible'); await sleep(1600);
    const s2 = await state(); assert(s2.done, '睡醒後：' + JSON.stringify(s2)); return `往回後 ${s1.left} → 睡醒交卷`;
  });
  await check('[F2][N-02] 往回 1 小時、隱藏再顯示（沒睡著）、再撥回正確時間：不會自動交卷', async () => {
    await ev(p, () => { window.__off = 0; }); await click(p, '[data-tmode="t10"]'); await sleep(150); await click(p, '[data-tstart]'); await sleep(300);
    await ev(p, () => { window.__off = -3600e3; }); await sleep(800); await vis('hidden'); await sleep(500); await vis('visible'); await sleep(500);
    await ev(p, () => { window.__off = 0; }); await sleep(1600);
    const s = await state(); assert(!s.done && secs(s.left) >= 590, JSON.stringify(s)); return s.left;
  });
  await check('[F2] 無例外', async () => { const e = errs(p); assert(!e.length, e.slice(0, 3).join(' | ')); });
  await p.close();
}

// ---------- b18 新1、新2、新4（b18/killers/b18_killers.mjs 併入＋M14、M30）：防連點只擋作答鍵、等名單時的回饋與同一場檢查 ----------
if (want('B18')) {
  const key = async (p, k, { repeat = false, up = true } = {}) => { const code = /^[0-9]$/.test(k) ? 'Digit' + k : k.length === 1 ? 'Key' + k.toUpperCase() : k, vk = k === 'Enter' ? 13 : k.toUpperCase().charCodeAt(0); const b = { key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk }; await p.send('Input.dispatchKeyEvent', { ...b, type: 'rawKeyDown', autoRepeat: repeat }); await p.send('Input.dispatchKeyEvent', { ...b, type: 'char', text: k.length === 1 ? k : '\r', autoRepeat: repeat }); if (up) await p.send('Input.dispatchKeyEvent', { ...b, type: 'keyUp' }); };
  const keyUp = (p, k) => p.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: k === 'Enter' ? 'Enter' : 'Key' + k.toUpperCase(), windowsVirtualKeyCode: k === 'Enter' ? 13 : k.toUpperCase().charCodeAt(0) });
  const blur = (p) => ev(p, () => { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); });
  // names.js 先擋住（Fetch 暫停），回傳放行的函式
  const holdNames = async (p) => { let held = null; await p.send('Fetch.enable', { patterns: [{ urlPattern: '*runtime/names.js*' }] }); const off = p.client.onSession(p.sessionId, (m, a) => { if (m === 'Fetch.requestPaused') held = a.requestId; }); return { held: () => !!held, go: async () => { off(); if (held) await p.send('Fetch.continueRequest', { requestId: held }); await p.send('Fetch.disable').catch(() => {}); } }; };
  {
    const p = await open('repro', 'quiz');
    await check('[新1] 非計時刷題：按住 j（1 下＋6 次自動重複）連翻 7 題；按住 k 翻回去（翻題不是作答，不過防連點）', async () => {
      await blur(p); const qi = () => ev(p, () => { const q = window.VR.quizQ(); return q && q.id; });
      const ids = [await qi()]; await key(p, 'j', { up: false }); ids.push(await qi());
      for (let i = 0; i < 6; i++) { await key(p, 'j', { repeat: true, up: false }); await sleep(40); ids.push(await qi()); }
      await keyUp(p, 'j'); const fwd = new Set(ids).size - 1;
      await key(p, 'k', { up: false }); for (let i = 0; i < 2; i++) { await key(p, 'k', { repeat: true, up: false }); await sleep(40); } await keyUp(p, 'k');
      const back = await qi();
      assert(fwd === 7 && back === ids[4], JSON.stringify({ fwd, back, want: ids[4] }));
      return `j 連翻 ${fwd} 題、k 翻回 3 題`;
    });
    await check('[新1] 數字鍵仍過防連點：按住 1（自動重複）只答 1 題', async () => {
      const toMc = async () => { for (let i = 0; i < 60; i++) { const t = await ev(p, () => { const q = window.VR.quizQ(); return !!(q && !q.answered && document.querySelector('.opts [data-opt]')); }); if (t) return; await blur(p); await key(p, 'j'); await sleep(60); } throw new Error('找不到沒答過的選擇題'); };
      await toMc(); await blur(p); const n0 = await ev(p, () => window.VR.Store.mem.sessions.reduce((a, s) => a + s.n, 0));
      await key(p, '1', { up: false }); for (let i = 0; i < 6; i++) { await key(p, '1', { repeat: true, up: false }); await sleep(40); } await keyUp(p, '1');
      const n1 = await ev(p, () => window.VR.Store.mem.sessions.reduce((a, s) => a + s.n, 0));
      assert(n1 - n0 === 1, `作答數 ${n0} → ${n1}`);
    });
    // M14：填空題輸入框的 Enter 也要過防連點（按住不放的自動重複不算作答）
    await check('[M14] 填空題：輸入框裡自動重複的 Enter 不送出；放開再按一次才送出', async () => {
      for (let i = 0; i < 80; i++) { const t = await ev(p, () => { const q = window.VR.quizQ(); return !!(q && !q.answered && document.querySelector('#clozeIn')); }); if (t) break; await blur(p); await key(p, 'j'); await sleep(60); }
      const ok = await ev(p, () => { const i = document.querySelector('#clozeIn'); if (!i || i.readOnly) return false; i.value = 'zzzz wrong'; i.focus(); return true; });
      assert(ok, '找不到沒答過的填空題');
      for (let i = 0; i < 5; i++) { await key(p, 'Enter', { repeat: true, up: false }); await sleep(40); } await keyUp(p, 'Enter'); await sleep(150);
      const mid = await ev(p, () => !!document.querySelector('.verdict'));
      await ev(p, () => document.querySelector('#clozeIn').focus()); await key(p, 'Enter'); await sleep(200);
      const end = await ev(p, () => !!document.querySelector('.verdict'));
      assert(!mid && end, JSON.stringify({ 自動重複後已作答: mid, 再按一次後已作答: end }));
    });
    await check('[新1][M14] 無例外', async () => { const e = errs(p); assert(!e.length, e.slice(0, 3).join(' | ')); });
    await p.close();
  }
  // b18 K-M15：非計時指認填空，差兩個字母（很接近、給一次重試）後按住 Enter：自動重複不能把同一個答案再送一次而判錯
  {
    const p = await open('bone', 'spot');
    await check('[K-M15] 指認填空「很接近」後按住 Enter：仍是「很接近」、沒有被自動重複判錯', async () => {
      await p.selectOption('#spType', 'fill'); await sleep(300);
      const k = await ev(p, () => { const U = window.VR_DATA.units, k = Object.keys(U).find((k) => U[k].content && U[k].tier !== 'ref' && U[k].en.toLowerCase() === 'ilium'); window.VR.Store.mem.units = {}; if (k) window.VR.Store.mem.units[k] = { weak: true, wrong: 1, streak: 0 }; return k; });
      assert(k, '找不到 ilium');
      await p.selectOption('#spGrp', 'all'); await sleep(60); await p.selectOption('#spGrp', 'weak'); await sleep(200);
      await ev(p, () => { const i = document.getElementById('spIn'); i.value = 'ilixy'; i.focus(); });
      await key(p, 'Enter', { up: false }); await sleep(150);
      const mid = await ev(p, () => ({ v: (document.querySelector('.verdict') || {}).textContent || '', close: /很接近/.test(document.querySelector('#work').textContent), focus: document.activeElement && document.activeElement.id }));
      for (let i = 0; i < 5; i++) { await key(p, 'Enter', { repeat: true, up: false }); await sleep(40); } await keyUp(p, 'Enter'); await sleep(200);
      const end = await ev(p, () => ({ v: (document.querySelector('.verdict') || {}).textContent || '', close: /很接近/.test(document.querySelector('#work').textContent) }));
      assert(mid.close && !mid.v && mid.focus === 'spIn' && !end.v && end.close, JSON.stringify({ mid, end }));
    });
    await p.close();
  }
  // b18 K-M19＋新2：名單沒到時填圖卷有容錯格 → 先等（交卷鈕停用、標「比對中」，再按不會怎樣），到了才出成績、不註明；用時不含等名單的 2.5 秒
  {
    const p = await open('bone', 'home'); const N = await holdNames(p);
    await check('[新2][K-M19] 填圖卷容錯格等名單：交卷鈕停用並標「比對中」、到了才出成績且不註明、用時不算等待', async () => {
      await nav(p, 'spot'); await ev(p, () => { const s = document.querySelector('#spScope'); s.value = 'paper'; s.dispatchEvent(new Event('change', { bubbles: true })); }); await sleep(300);
      await click(p, '[data-pp-submit]'); await sleep(200); // 白卷交一次，看正解
      const li = await ev(p, () => [...document.querySelectorAll('.pp-list li')].map((x) => x.innerText.replace(/\s+/g, ' ').trim()));
      await click(p, '[data-pp-again]'); await sleep(200);
      const i = li.findIndex((n) => /[A-Za-z]{6,} [A-Za-z]{4,}/.test(n) && !/[()]/.test(n)), nm = (li[i].match(/[A-Z][A-Za-z ]+[a-z]/g) || []).sort((a, b) => b.length - a.length)[0];
      await ev(p, (n, t) => { document.querySelector('[data-pp="' + n + '"]').value = t; }, i + 1, nm.slice(0, -1) + (nm.slice(-1) === 'x' ? 'z' : 'x'));
      const btn = () => ev(p, () => { const b = document.querySelector('[data-pp-submit]'); return { score: !!document.querySelector('.pp-score'), dis: b ? b.disabled : null, txt: b ? b.textContent : '' }; });
      await click(p, '[data-pp-submit]'); await sleep(300); const w1 = await btn();
      await ev(p, () => document.querySelector('[data-pp-submit]').click()); await sleep(100); const w2 = await btn();
      await sleep(2100); await N.go();
      let s = null; for (let k = 0; k < 60 && !s; k++) { s = await ev(p, () => document.querySelector('.pp-score') ? { note: !!document.querySelector('.names-off'), t: (document.querySelector('.pp-score').textContent.match(/用時 (\d+):(\d+)/) || []).slice(1).map(Number) } : null); if (!s) await sleep(100); }
      assert(N.held() && !w1.score && w1.dis === true && /比對中/.test(w1.txt) && !w2.score && w2.dis === true, '等待中：' + JSON.stringify({ w1, w2 }));
      assert(s && !s.note && s.t[0] * 60 + s.t[1] <= 1, '成績：' + JSON.stringify(s));
      return JSON.stringify({ w1, s });
    });
    await check('[新2] 無例外', async () => { const e = errs(p); assert(!e.length, e.slice(0, 3).join(' | ')); });
    await p.close();
  }
  // M30：計時指認填空，容錯答案等名單時交卷了 → 名單到了之後不可以再把那一題記進已經結束的測驗
  {
    const p = await open('repro', 'home'); const N = await holdNames(p);
    await check('[M30] 計時指認等名單期間交卷：名單到了不再作答（測驗紀錄的作答數、成績不變）', async () => {
      await nav(p, 'spot'); await p.selectOption('#spType', 'fill'); await sleep(200);
      await click(p, '[data-tmode="t10"]'); await sleep(150); await click(p, '[data-tstart]'); await sleep(600);
      // 目前這題：圖上被標成深色的那一格 → 對回資料裡的標籤（框四周加了固定留白）
      const cur = () => ev(p, () => {
        const r = [...document.querySelectorAll('#spov rect')].find((e) => e.getAttribute('fill') === '#17201f'); if (!r) return null;
        const [x, y, w, h] = ['x', 'y', 'width', 'height'].map((a) => +r.getAttribute(a)), D = window.VR_DATA;
        const hit = new Set();
        for (const f in D.figs) for (const v of D.figs[f].views) for (const m of v.marks) { const px = (w - m.box[2]) / 2, py = (h - m.box[3]) / 2; if (px >= 0 && Math.abs(m.box[0] - px - x) < 1e-6 && Math.abs(m.box[1] - py - y) < 1e-6) hit.add(D.units[m.u].en); }
        return hit.size === 1 ? [...hit][0] : null; // 別張圖剛好有同一個框的：認不出來，換下一題
      });
      // 打錯最後一個字母送出：容錯命中、名單還沒到 → 送出鈕停用等名單。認錯題（直接判了、換下一題）就再試下一題
      let waiting = false, s0 = 0;
      for (let i = 0; i < 12 && !waiting; i++) {
        const nm = await cur();
        await ev(p, (t) => { document.querySelector('#spIn').value = t; }, nm && /^[A-Za-z ]{8,}$/.test(nm) ? nm.slice(0, -1) + (nm.slice(-1) === 'x' ? 'z' : 'x') : 'qqqq');
        s0 = await ev(p, () => window.VR.Store.mem.sessions.reduce((a, x) => a + x.n, 0));
        await click(p, '[data-sp-send]'); await sleep(200);
        waiting = await ev(p, () => { const b = document.querySelector('[data-sp-send]'); return !!(b && b.disabled); });
        if (!waiting) await sleep(400);
      }
      await click(p, '[data-tfinish]'); await sleep(300);
      const fin = await ev(p, () => ({ n: window.VR.Store.mem.sessions.reduce((a, x) => a + x.n, 0), score: (document.querySelector('.tscore') || {}).textContent || '' }));
      await N.go(); await sleep(1200);
      const after = await ev(p, () => ({ n: window.VR.Store.mem.sessions.reduce((a, x) => a + x.n, 0), score: (document.querySelector('.tscore') || {}).textContent || '' }));
      assert(N.held() && waiting && fin.score && after.n === fin.n && after.n === s0 && after.score === fin.score, JSON.stringify({ held: N.held(), waiting, s0, fin, after }));
      return `作答數 ${s0} → 交卷 ${fin.n} → 名單到了 ${after.n}`;
    });
    await check('[M30] 無例外', async () => { const e = errs(p); assert(!e.length, e.slice(0, 3).join(' | ')); });
    await p.close();
  }
}

await br.close(); srv.close();
for (const r of results) console.log(r[0] + '  ' + r[1] + (r[2] ? '  →  ' + r[2] : ''));
console.log(`\n${results.length - failures}/${results.length} passed`);
process.exit(failures ? 1 : 0);
