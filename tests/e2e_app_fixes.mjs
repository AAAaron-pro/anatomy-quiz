// 紅隊第一輪（2026-12-09）擋下的 runtime/app.js 缺陷的回歸測試：
//   B1-01 備份檔標單元：別單元的備份（有標記、或舊檔沒標記但構造不屬於這裡）一律拒絕；自己的備份照常匯入
//   B1-04 點在字框正中央一律選這個字框（別的構造的指向點就在旁邊也不能搶）
//   B1-05 觸控時「中文」標籤命中區 ≥44px 且不跨到下一列   B1-10 頂列 1024 寬設定鈕在畫面內、不橫向溢出
//   B3-01 localStorage 與 IndexedDB 都寫不進去時要提示（一分鐘最多一次）
//   B3-02 IndexedDB open 不回應時頁面照樣起來（逾時後用 localStorage 的紀錄）
//   B3-04 排程欄位是字串／ISO 時間／缺 due 時正規化成數字，不讓 NaN 進到排程
//   B3-05 別名→小部位→主單元的連鎖一次搬到位，兩邊都有紀錄時逐欄合併
// 用法：node tests/e2e_app_fixes.mjs   （只跑一段：ONLY=B1-01 node tests/e2e_app_fixes.mjs）
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startStaticServer, launchChrome } from './cdp_helper.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = []; let failures = 0;
async function check(name, fn) { if (process.env.DBG) console.log('..', name); try { const note = await fn(); results.push(['PASS', name, note || '']); } catch (e) { failures++; results.push(['FAIL', name, String(e.message || e).slice(0, 300)]); } }
const assert = (ok, msg) => { if (!ok) throw new Error(msg); };
const want = (tag) => !process.env.ONLY || process.env.ONLY.split(',').indexOf(tag) >= 0;

const srv = await startStaticServer(ROOT);
const br = await launchChrome();
const ev = (p, fn, ...a) => p.evalFn(fn, ...a);
const click = (p, sel) => ev(p, (s) => { const el = document.querySelector(s); if (!el) throw new Error('找不到 ' + s); el.click(); }, sel);
async function ready(p, n = 40) { for (let i = 0; i < n; i++) { try { if (await p.evalJs('!!(window.VR && window.VR.Store && window.VR.Store.ready)', { timeoutMs: 4000 })) return; } catch (e) {} await sleep(300); } throw new Error('頁面沒有載入完成'); }
const errs = (p) => { const t = p.getTelemetry(); return [...t.consoleErrors.map((e) => e.text), ...t.exceptions.map((e) => e.text || JSON.stringify(e))].filter((x) => !/firebase|gstatic|googleapis|fonts|ERR_|Failed to load/i.test(x)); };
const VP = { desktop: [1280, 900, false], ipad: [820, 1180, true], phone: [390, 844, true] };
async function open(unit, hash, vp = 'desktop', { clear = true, initScript = null } = {}) {
  const [w, h, touch] = VP[vp] || vp;
  const p = await br.newPage(); await p.setViewport(w, h, { mobile: touch, hasTouch: touch });
  if (touch) await p.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  if (initScript) await p.send('Page.addScriptToEvaluateOnNewDocument', { source: initScript });
  await p.goto(srv.baseUrl + '/' + unit + '/index.html#' + hash, { timeoutMs: 60000 }); await ready(p);
  if (clear) { await ev(p, () => { localStorage.clear(); }); await p.reload({ timeoutMs: 60000 }); await ready(p); }
  await ev(p, () => { window.confirm = () => true; });
  return p;
}
const toastText = (p) => ev(p, () => [...document.querySelectorAll('.toast')].map((t) => t.textContent).join(' | '));

// ---------- B1-01：備份檔只屬於一個單元 ----------
if (want('B1-01')) {
  const B = await open('bone', 'home');
  // 種一些骨骼的紀錄，再用「複製紀錄文字」拿到匯出內容
  const boneTxt = await ev(B, () => new Promise((res) => {
    const S = window.VR.Store, ks = window.VR.STUDY_UNITS.slice(0, 12), now = Date.now();
    ks.forEach((k, i) => { S.mem.units[k] = { wrong: 0, streak: 0, weak: i % 3 === 0, seen: now - i * 1000 }; }); S.save();
    navigator.clipboard.writeText = (t) => { res(t); return Promise.resolve(); };
    document.querySelector('#setBtn').click(); document.querySelector('#copyBtn').click();
  }));
  const paste = async (p, txt) => {
    await ev(p, () => { document.querySelectorAll('.toast').forEach((t) => t.remove()); const d = document.querySelector('#settings'); if (!d.open) document.querySelector('#setBtn').click(); });
    await click(p, '#pasteBtn'); await ev(p, (t) => { document.querySelector('#pasteIn').value = t; }, txt); await click(p, '#pasteOk'); await sleep(150);
    return ev(p, () => ({ ok: !!document.querySelector('#importOk'), toast: [...document.querySelectorAll('.toast')].map((t) => t.textContent).join(' | '), note: (document.querySelector('.settings') || {}).textContent || '' }));
  };
  await check('[B1-01] 匯出帶單元標記', async () => { const o = JSON.parse(boneTxt); assert(o.unit === 'bone' && o.v === 2 && Object.keys(o.units).length === 12, 'unit=' + o.unit + ' 構造 ' + Object.keys(o.units || {}).length); return 'unit=' + o.unit + '（' + o.unitTitle + '）'; });
  await check('[B1-01] 設定頁說明備份只含這個單元', async () => { const r = await ev(B, () => document.querySelector('.settings').textContent); assert(/備份檔與紀錄文字只含「[^」]+」的紀錄/.test(r), r.slice(0, 200)); });
  await check('[B1-01] 自己的備份照常匯入（出現確認取代）', async () => { const r = await paste(B, boneTxt); assert(r.ok && !/沒有匯入/.test(r.toast), JSON.stringify(r).slice(0, 200)); });
  await check('[B1-01] 沒標記的舊骨骼備份在骨骼頁照常匯入', async () => { const o = JSON.parse(boneTxt); delete o.unit; delete o.unitTitle; const r = await paste(B, JSON.stringify(o)); assert(r.ok, r.toast); });
  await check('[B1-01] 空殼備份被拒絕', async () => { const r = await paste(B, JSON.stringify({ v: 2, units: {} })); assert(!r.ok && /沒有匯入：檔案裡沒有任何學習紀錄/.test(r.toast), r.toast); });
  await check('[B1-01][repro] 無例外', async () => { const e = errs(B); assert(!e.length, e.slice(0, 3).join(' | ')); });
  await B.close();
  const M = await open('muscle', 'home');
  await check('[B1-01] 有標記的骨骼備份在肌肉頁被拒絕', async () => { const r = await paste(M, boneTxt); assert(!r.ok && /沒有匯入：這是「[^」]+」的備份/.test(r.toast), r.toast); return r.toast; });
  await check('[B1-01] 沒標記的骨骼舊備份在肌肉頁被拒絕（看構造重疊率）', async () => { const o = JSON.parse(boneTxt); delete o.unit; delete o.unitTitle; const r = await paste(M, JSON.stringify(o)); assert(!r.ok && /沒有匯入：.*屬於這個單元/.test(r.toast), r.toast); return r.toast; });
  await check('[B1-01] 被拒絕後肌肉的紀錄沒被動到', async () => { const n = await ev(M, () => Object.keys(window.VR.Store.mem.units).length); assert(n === 0, '肌肉頁有 ' + n + ' 個構造紀錄'); });
  await M.close();
}

// ---------- B1-04：字框正中央真點擊 ----------
if (want('B1-04')) {
  for (const [u, vp, fv, i] of [['bone', 'phone', 'b_skull_bones/head_lateral', 2], ['repro', 'desktop', 'm_shared_thermo/descent_4_stages_p15', 32], ['neuro', 'desktop', 'c_matter/c011', 1], ['avian', 'ipad', 'a_feathers/p16', 3]]) {
    const p = await open(u, 'atlas/' + fv, vp); await sleep(600);
    const pt = await ev(p, (fv, i) => {
      const [f, vid] = fv.split('/'), v = window.VR_DATA.figs[f].views.find((x) => x.id === vid), m = v.marks[i], pl = document.querySelector('#plate');
      let r = pl.getBoundingClientRect(); const cy = r.top + (m.box[1] + m.box[3] / 2) / 100 * r.height;
      if (cy < 60 || cy > innerHeight - 80) { window.scrollBy(0, cy - innerHeight / 3); r = pl.getBoundingClientRect(); }
      return { want: m.u, x: r.left + (m.box[0] + m.box[2] / 2) / 100 * r.width, y: r.top + (m.box[1] + m.box[3] / 2) / 100 * r.height };
    }, fv, i);
    await p.clickPoint(pt.x, pt.y, { useTouch: vp !== 'desktop' }); await sleep(400);
    const got = await ev(p, () => decodeURIComponent(location.hash).split('/')[3] || null);
    await check(`[B1-04] ${u} ${vp} ${fv} 第 ${i} 個字框正中央 → ${pt.want}`, async () => { assert(got === pt.want, '選到 ' + got); });
    await p.close();
  }
}

// ---------- B1-05：觸控「中文」標籤命中區 ----------
if (want('B1-05')) {
  const p = await open('repro', 'atlas/m_dog_ospenis/artery', 'ipad'); await sleep(500);
  await p.clickSelector('#railBtn', { useTouch: true }); await sleep(400);
  await ev(p, () => document.querySelector('[data-rt="units"]').click()); await sleep(200);
  await check('[B1-05] iPad 側欄「中文」命中高度 ≥44 且不跨到下一列', async () => {
    const r = await ev(p, () => {
      if (!matchMedia('(pointer:coarse)').matches) return { skip: true };
      const body = document.querySelector('#rail .rail-body'), bb = body.getBoundingClientRect(), out = [];
      for (const row of body.querySelectorAll('.row')) {
        const el = row.querySelector('.zhv:not(.on)'), nx = row.nextElementSibling; if (!el || !nx) continue;
        const b = el.getBoundingClientRect(), nr = nx.getBoundingClientRect(), cx = b.left + b.width / 2;
        if (b.top - 20 < bb.top || nr.bottom > Math.min(bb.bottom, innerHeight)) continue;
        let lo = null, hi = null, leak = 0;
        for (let y = Math.floor(b.top) - 20; y <= b.bottom + 20; y++) { const h = document.elementFromPoint(cx, y); if (h && h.closest('.zhv') === el) { if (lo === null) lo = y; hi = y; if (y >= nr.top) leak++; } }
        out.push({ h: hi - lo + 1, leak }); if (out.length >= 6) break;
      }
      return { out };
    });
    if (r.skip) return '此 Chrome 沒有模擬 pointer:coarse，略過';
    assert(r.out.length, '找不到隱藏的中文標籤');
    const bad = r.out.filter((x) => x.h < 44 || x.leak); assert(!bad.length, JSON.stringify(r.out));
    return r.out.map((x) => x.h).join(',') + 'px';
  });
  await p.close();
}

// ---------- B1-10：頂列 1024 寬 ----------
if (want('B1-10')) {
  for (const u of ['neuro', 'repro']) {
    const p = await open(u, 'home', [1024, 768, false]);
    await check(`[B1-10] ${u} 1024 寬設定鈕在畫面內、沒有橫向溢出`, async () => {
      const r = await ev(p, () => { const b = document.querySelector('#setBtn').getBoundingClientRect(); return { right: b.right, w: innerWidth, sw: document.documentElement.scrollWidth }; });
      assert(r.right <= r.w && r.sw <= r.w, JSON.stringify(r));
    });
    await p.close();
  }
}

// ---------- B3-01：兩邊都寫不進去 ----------
if (want('B3-01')) {
  const p = await open('bone', 'home');
  await check('[B3-01] localStorage 與 IndexedDB 都失敗 → 提示「沒存到」', async () => {
    const t = await ev(p, () => new Promise((res) => {
      document.querySelectorAll('.toast').forEach((x) => x.remove());
      Storage.prototype.setItem = function () { throw new DOMException('full', 'QuotaExceededError'); };
      indexedDB.open = function () { throw new Error('blocked'); };
      window.VR.Store.u(window.VR.STUDY_UNITS[0]).seen = Date.now(); window.VR.Store.save();
      setTimeout(() => res([...document.querySelectorAll('.toast')].map((x) => x.textContent).join(' | ')), 300);
    }));
    assert(/沒存到/.test(t), '提示：' + t); return t.slice(0, 40) + '…';
  });
  await check('[B3-01] 持續失敗時一分鐘內不重複提示', async () => {
    const t = await ev(p, () => new Promise((res) => { document.querySelectorAll('.toast').forEach((x) => x.remove()); window.VR.Store.save(); setTimeout(() => res(document.querySelectorAll('.toast').length), 300); }));
    assert(t === 0, '又出現 ' + t + ' 個提示');
  });
  await p.close();
  const q = await open('bone', 'home');
  await check('[B3-01] 只有 IndexedDB 失敗（localStorage 寫得進去）不提示', async () => {
    const t = await ev(q, () => new Promise((res) => { document.querySelectorAll('.toast').forEach((x) => x.remove()); indexedDB.open = function () { throw new Error('blocked'); }; window.VR.Store.save(); setTimeout(() => res(document.querySelectorAll('.toast').length), 300); }));
    assert(t === 0, '出現 ' + t + ' 個提示');
  });
  await q.close();
}

// ---------- B3-02：IndexedDB open 不回應 ----------
if (want('B3-02')) {
  // 每個 newPage 是獨立的瀏覽器環境（localStorage 不共用），所以同一頁先存好紀錄、再讓 IndexedDB 卡住後重新載入
  const p = await open('bone', 'home');
  const k = await ev(p, () => { const k = window.VR.STUDY_UNITS[3]; window.VR.Store.u(k).seen = 1700000012345; window.VR.Store.save(); return k; });
  await sleep(300);
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: 'indexedDB.open = function () { return {}; };' });
  const t0 = Date.now(); await p.reload({ timeoutMs: 60000 }); await ready(p); await sleep(500);
  const dt = Date.now() - t0;
  await check('[B3-02] IndexedDB 卡住時頁面照樣載入，紀錄取自 localStorage', async () => {
    const r = await ev(p, (k) => ({ stub: !indexedDB.open().onsuccess && typeof indexedDB.open().result === 'undefined', seen: (window.VR.Store.mem.units[k] || {}).seen, main: (document.querySelector('#main') || document.body).textContent.length }), k);
    assert(r.stub && r.seen === 1700000012345 && r.main > 50, JSON.stringify(r)); return Math.round(dt / 100) / 10 + ' 秒內就緒';
  });
  await check('[B3-02] 卡住時存檔不當機、localStorage 照寫', async () => {
    const ok = await ev(p, (k) => new Promise((res) => { window.VR.Store.u(k).seen = 1700000023456; window.VR.Store.save(); setTimeout(() => res(localStorage.getItem(Object.keys(localStorage).find((x) => /_v2$/.test(x) || x === 'VetRepro_v2') || '').indexOf('1700000023456') >= 0), 200); }), k);
    assert(ok, 'localStorage 沒寫進去');
  });
  await check('[B3-02][repro] 無例外', async () => { const e = errs(p); assert(!e.length, e.slice(0, 3).join(' | ')); });
  await p.close();
}

// ---------- B3-04、B3-05：紀錄正規化與別名搬移 ----------
if (want('B3-04') || want('B3-05')) {
  const p = await open('repro', 'home');
  if (want('B3-04')) {
    await check('[B3-04] 字串／ISO 時間的排程欄位轉成數字、缺 due 用 lastReview＋stability 補', async () => {
      const r = await ev(p, () => {
        const ks = window.VR.STUDY_UNITS, lr = '2026-12-01T00:00:00Z';
        const m = window.VR.normalize({ v: 2, units: {
          [ks[0]]: { fsrs: { lastReview: lr, stability: '3', difficulty: '5', reps: '2', lapses: 'x' } },
          [ks[1]]: { fsrs: { stability: 4 } },
          [ks[2]]: { fsrs: [1, 2] },
          [ks[3]]: { fsrs: { lastReview: Date.parse(lr), due: '2026-12-05T00:00:00Z', stability: 2, difficulty: 6, reps: 1 } },
        } });
        const f = (k) => (m.units[k] || {}).fsrs;
        return { a: f(ks[0]), b: f(ks[1]), c: f(ks[2]) === undefined, d: f(ks[3]), want: Date.parse(lr) + 3 * 86400000, wantD: Date.parse('2026-12-05T00:00:00Z') };
      });
      assert(r.a.due === r.want && r.a.stability === 3 && r.a.reps === 2 && r.a.lapses === 0 && typeof r.a.lastReview === 'number', 'a=' + JSON.stringify(r.a));
      assert(r.b.due === 0, '缺 lastReview 與 due 應當成現在到期：' + JSON.stringify(r.b));
      assert(r.c, '陣列 fsrs 應丟掉'); assert(r.d.due === r.wantD, 'ISO due：' + JSON.stringify(r.d));
    });
    await check('[B3-04] 正規化後的卡排得進複習、標頭沒有 NaN', async () => {
      const r = await ev(p, () => new Promise((res) => {
        const S = window.VR.Store, ks = window.VR.STUDY_UNITS;
        const m = window.VR.normalize({ v: 2, units: { [ks[0]]: { fsrs: { lastReview: '2026-01-01T00:00:00Z', stability: '2', difficulty: '5', reps: '1' } }, [ks[1]]: { fsrs: { stability: 1 } } } });
        S.mem = m; S.save(); location.hash = 'review';
        setTimeout(() => { const t = document.body.textContent; const nf = window.VR.fsrs(m.units[ks[0]].fsrs, 3, Date.now()); res({ nan: /NaN|undefined/.test((document.querySelector('#main') || document.body).textContent), due: isFinite(nf.due) && nf.due > Date.now(), t: t.length }); }, 500);
      }));
      assert(!r.nan && r.due, JSON.stringify(r));
    });
  }
  if (want('B3-05')) {
    await check('[B3-05] 別名→小部位→主單元一次搬到位，兩邊紀錄逐欄合併', async () => {
      const r = await ev(p, () => {
        const D = window.VR_DATA, U = D.units, sub = Object.keys(U).find((k) => U[k].partOf && U[U[k].partOf] && U[U[k].partOf].content);
        if (!sub) return { skip: true };
        const main = U[sub].partOf; D.legacy = D.legacy || {}; D.legacy.unitAlias = D.legacy.unitAlias || {}; D.legacy.unitAlias.zz_old_name = sub;
        const now = Date.now();
        const m = window.VR.normalize({ v: 2, units: { zz_old_name: { wrong: 2, streak: 0, weak: true, wTs: now, seen: now - 5000 }, [main]: { wrong: 0, streak: 1, weak: false, wTs: now - 9000, seen: now - 1000 } } });
        const out = window.VR.moveAliases(m); delete D.legacy.unitAlias.zz_old_name;
        return { sub, main, keys: Object.keys(out.units), u: out.units[main], left: out.units[sub], moved: out.aliasMoved, seenWant: now - 5000 };
      });
      if (r.skip) return '這個單元沒有小部位，略過';
      // 小部位那筆留一筆歸零的紀錄（b14 F8：錯次相加要跨裝置只做一次），舊名 zz_old_name 不留
      assert(r.keys.sort().join() === [r.main, r.sub].sort().join() && r.left && !r.left.weak && !(+r.left.wrong > 0) && !r.left.fsrs, '搬完剩下 ' + r.keys.join(',') + ' ' + JSON.stringify(r.left));
      assert(r.u.weak === true && r.u.seen === r.seenWant, '合併結果：' + JSON.stringify(r.u));
      assert(r.moved && r.moved.zz_old_name && r.moved[r.sub] === r.main, 'aliasMoved：' + JSON.stringify(r.moved));
      return r.sub + ' → ' + r.main;
    });
  }
  await check('[B3-04/05][repro] 無例外', async () => { const e = errs(p); assert(!e.length, e.slice(0, 3).join(' | ')); });
  await p.close();
}

await br.close(); srv.close();
for (const r of results) console.log(r[0] + '  ' + r[1] + (r[2] ? '  →  ' + r[2] : ''));
console.log(`\n${results.length - failures}/${results.length} passed`);
process.exit(failures ? 1 : 0);
