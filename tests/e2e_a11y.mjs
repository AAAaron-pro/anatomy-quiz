// 無障礙與安全標頭 E2E（b13、B12-05、B8-07）：CSP 0 違規、「中文」遮罩可用鍵盤切換、英文內容標 lang="en"、頂列任何寬度不溢出。
// 用法：node tests/e2e_a11y.mjs。容器連不到 gstatic／Firebase：真正的 Google 登入流程（彈窗、iframe）這裡測不到，要在正式網址驗。
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startStaticServer, launchChrome } from './cdp_helper.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = []; let failures = 0;
async function check(name, fn) { try { await fn(); results.push(['PASS', name]); } catch (e) { failures++; results.push(['FAIL', name, String(e.message || e).slice(0, 300)]); } }
const assert = (ok, msg) => { if (!ok) throw new Error(msg); };
const UNITS = ['bone', 'repro', 'avian', 'neuro', 'muscle'];
// 每份文件一建立就開始記 CSP 違規（含 head 裡的 inline script）
const REC = `window.__csp = []; document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(e.violatedDirective + ' ' + (e.blockedURI || 'inline') + ' ' + (e.sourceFile || '') + ':' + e.lineNumber));`;

const srv = await startStaticServer(ROOT);
const br = await launchChrome();
const ev = (p, fn, ...a) => p.evalFn(fn, ...a);
const go = async (p, hash, ms = 900) => { await p.evalJs(`location.hash = ${JSON.stringify(hash)}`); await sleep(ms); };
const click = (p, sel) => p.evalJs(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (el) el.click(); return !!el; })()`);
const cspMsgs = (p) => p.getTelemetry().consoleErrors.map((e) => e.text).filter((t) => /Content Security Policy/i.test(t));

try {
  for (const u of UNITS) {
    const p = await br.newPage(); await p.setViewport(1280, 800);
    await p.send('Page.addScriptToEvaluateOnNewDocument', { source: REC });
    await check(`[${u}] CSP：meta 存在、各頁與對話框操作 0 違規`, async () => {
      await p.goto(srv.baseUrl + '/' + u + '/#home', { timeoutMs: 60000 }); await sleep(1500);
      assert(await ev(p, () => /script-src 'self'/.test(document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.content || '')), '沒有 CSP meta');
      for (const h of ['#atlas', '#unit', '#sp', '#tables', '#spot', '#quiz', '#review', '#mistakes']) {
        await go(p, h);
        await click(p, { '#atlas': '#plate .mk', '#unit': '#rail a.row', '#spot': '.opt', '#quiz': '.opt', '#review': '[data-flip]' }[h] || '#none'); await sleep(500);
      }
      await click(p, '#setBtn'); await sleep(400); await p.pressKey('Escape'); await sleep(200);
      await click(p, '.notes-link'); await sleep(600); // 第一下開臨時筆記（載入 quick.css、手寫板）
      const v = await ev(p, () => window.__csp);
      const m = cspMsgs(p);
      assert(!v.length && !m.length, JSON.stringify(v.concat(m)).slice(0, 280));
    });
    await p.close();
  }
  {
    const p = await br.newPage(); await p.setViewport(1280, 800);
    await p.send('Page.addScriptToEvaluateOnNewDocument', { source: REC });
    await check('[notes] CSP：meta 存在、開新增卡片 0 違規', async () => {
      await p.goto(srv.baseUrl + '/notes/', { timeoutMs: 60000 }); await sleep(2000);
      assert(await ev(p, () => !!document.querySelector('meta[http-equiv="Content-Security-Policy"]')), '沒有 CSP meta');
      await click(p, '#addBtn, .top .btn.primary'); await sleep(800);
      const v = await ev(p, () => window.__csp), m = cspMsgs(p);
      assert(!v.length && !m.length, JSON.stringify(v.concat(m)).slice(0, 280));
    });
    await p.close();
  }
  {
    const p = await br.newPage(); await p.setViewport(1280, 800);
    await p.send('Page.addScriptToEvaluateOnNewDocument', { source: REC });
    await check('[repro?lock=1] CSP：上鎖模式（加密圖 fetch）0 違規', async () => {
      await p.goto(srv.baseUrl + '/repro/?lock=1#atlas', { timeoutMs: 60000 }); await sleep(2500);
      const v = await ev(p, () => window.__csp), m = cspMsgs(p);
      assert(!v.length && !m.length, JSON.stringify(v.concat(m)).slice(0, 280));
    });
    await p.close();
  }

  const p = await br.newPage(); await p.setViewport(1280, 800);
  await check('[repro] 「中文」遮罩：目錄列裡的不佔 Tab 停點但可聚焦，Enter／空白鍵切換、遮住時 aria-hidden、不觸發外層列；主內容那一顆是可 Tab 的按鈕（b13 D1、b16 N5／N7）', async () => {
    await p.goto(srv.baseUrl + '/repro/#unit', { timeoutMs: 60000 }); await sleep(1800);
    const h0 = await ev(p, () => location.hash);
    const s0 = await ev(p, () => { const z = document.querySelector('#rail .row .zhv'); z.focus(); return { ti: z.tabIndex, role: z.getAttribute('role'), lang: z.lang, focused: document.activeElement === z, k: z.dataset.zk }; });
    assert(s0.ti === -1 && s0.role === null && s0.lang === 'zh-Hant-TW' && s0.focused, JSON.stringify(s0));
    const m0 = await ev(p, () => { const z = document.querySelector('.unit-head .zhv'); return { ti: z.tabIndex, role: z.getAttribute('role'), label: z.getAttribute('aria-label'), ap: z.getAttribute('aria-pressed') }; });
    assert(m0.ti === 0 && m0.role === 'button' && m0.label === '顯示中文' && m0.ap === 'false', '主內容：' + JSON.stringify(m0));
    await p.pressKey('Enter'); await sleep(300);
    const s1 = await ev(p, (k) => { const z = document.querySelector('#rail .row .zhv[data-zk="' + k + '"]'); return { on: z.classList.contains('on'), ap: String(z.getAttribute('aria-hidden') !== 'true'), hash: location.hash }; }, s0.k);
    assert(s1.on && s1.ap === 'true' && s1.hash === h0, '按 Enter 後 ' + JSON.stringify(s1) + ' 原 hash ' + h0);
    await ev(p, (k) => document.querySelector('#rail .row .zhv[data-zk="' + k + '"]').focus(), s0.k);
    await p.pressKey(' '); await sleep(300);
    const s2 = await ev(p, (k) => { const z = document.querySelector('#rail .row .zhv[data-zk="' + k + '"]'); return { on: z.classList.contains('on'), ap: String(z.getAttribute('aria-hidden') !== 'true'), hash: location.hash }; }, s0.k);
    assert(!s2.on && s2.ap === 'false' && s2.hash === h0, '按空白鍵後 ' + JSON.stringify(s2));
  });
  await check('[repro] 目錄的標示等級不只靠顏色：醒目／重要單字／一般的色塊形狀不同（b13 D14）', async () => {
    const s = await ev(p, () => { const out = {}; for (const t of ['key', 'note', 'base']) { const el = document.querySelector('#rail .row .sw.t-' + t); if (!el) continue; const cs = getComputedStyle(el); out[t] = cs.borderRadius + '|' + (cs.backgroundColor === 'rgba(0, 0, 0, 0)' ? 'hollow' : 'filled'); } return out; });
    assert(Object.keys(s).length === 3 && new Set(Object.values(s)).size === 3, JSON.stringify(s));
  });
  await check('[repro] 英文內容標 lang="en"：目錄英文名、題幹、選項、詳解（b13 D3）', async () => {
    const r = await ev(p, () => document.querySelectorAll('#rail .row .nm>[lang="en"]').length);
    assert(r > 10, '目錄英文名 lang=en 只有 ' + r);
    await go(p, '#quiz', 1200);
    for (let i = 0; i < 12 && !(await ev(p, () => !!document.querySelector('.opt'))); i++) { await click(p, '[data-qnav="1"]'); await sleep(500); } // 題目隨機：找一題選擇題（填空、問答沒有 .opt）
    await click(p, '.opt'); await sleep(600);
    const q = await ev(p, () => ({ stem: document.querySelector('.qstem')?.lang, opts: [...document.querySelectorAll('.opt>span:not(.k)')].filter((s) => s.lang === 'en').length, ex: !!document.querySelector('.explain [lang="en"]') }));
    assert(q.stem === 'en' && q.opts >= 2 && q.ex, JSON.stringify(q));
  });
  await p.close();

  const t = await br.newPage();
  await check('[muscle] 頂列在 1024–1366 任何寬度都不溢出（B12-05）', async () => {
    const bad = [];
    for (const w of [1024, 1100, 1180, 1181, 1194, 1200, 1210, 1219, 1240, 1280, 1366]) {
      await t.setViewport(w, 800);
      if (w === 1024) { await t.goto(srv.baseUrl + '/muscle/#atlas', { timeoutMs: 60000 }); await sleep(2000); } else await sleep(300);
      const r = await ev(t, () => { const cw = document.documentElement.clientWidth; const rs = [...document.querySelectorAll('.top button, .top a, .top input')].filter((x) => x.getBoundingClientRect().width).map((x) => x.getBoundingClientRect().right); return { cw, maxR: Math.round(Math.max(...rs)), sw: document.documentElement.scrollWidth }; });
      if (r.maxR > r.cw || r.sw > r.cw) bad.push(w + ':' + JSON.stringify(r));
    }
    assert(!bad.length, bad.join(' '));
  });
  await t.close();
} finally {
  await br.close(); srv.close();
}
for (const r of results) console.log(r.join('  '));
console.log(`\n${results.length - failures}/${results.length} passed`);
process.exit(failures ? 1 : 0);
