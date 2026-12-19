// 點喇叭聽發音 E2E（runtime/pron.js）：肌肉、神經的說明面板與構造頁標題有喇叭，生殖沒有；點了才查 MW 字典（片語先、再逐字；medical 先、collegiate 後），
// 依序播放；查不到顯示「字典未收錄」、錯誤顯示「現在查不到」且不快取；第二次點不再查（快取）；MW 標誌 50×50、點之前沒有任何 MW 請求；手機版面不溢出。
// 不連 MW：頁面裡的 fetch 換成假回應、HTMLMediaElement 的 src／play 換成只記錄；網路層再用 CDP Fetch 攔下 dictionaryapi.com／merriam-webster.com
// （標誌回一張灰色替代圖，其他一律擋掉並記錄），所以截圖裡的 MW 標誌是替代圖。
// 用法：CHROME_PATH=/usr/bin/google-chrome node tests/e2e_pron.mjs [--shots 目錄]
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { startStaticServer, launchChrome } from './cdp_helper.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const si = process.argv.indexOf('--shots'), SHOTS = si > 0 ? path.resolve(process.argv[si + 1]) : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = []; let failures = 0;
async function check(name, fn) { try { await fn(); results.push(['PASS', name]); } catch (e) { failures++; results.push(['FAIL', name, String(e.stack || e.message || e).slice(0, 900)]); } }
const assert = (ok, msg) => { if (!ok) throw new Error(msg); };
const eq = (a, b, msg) => assert(JSON.stringify(a) === JSON.stringify(b), msg + '\n  實際：' + JSON.stringify(a) + '\n  預期：' + JSON.stringify(b));
// 截圖前藏掉提示列（這個 clone 沒有講義圖，會跳「講義圖需要登入」的提示蓋住面板）
const shot = async (p, name) => { if (!SHOTS) return; await p.evalFn(() => document.querySelectorAll('.toast').forEach((t) => { t.style.display = 'none'; })); await p.captureScreenshot(path.join(SHOTS, name + '.png')); };

// 120×120 灰色 PNG（標誌替代圖）
function grayPng(n = 120) {
  const crc = (b) => { let c, t = []; for (let i = 0; i < 256; i++) { c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[i] = c >>> 0; } let x = 0xffffffff; for (const v of b) x = t[(x ^ v) & 255] ^ (x >>> 8); return (x ^ 0xffffffff) >>> 0; };
  const chunk = (ty, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(ty), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(n, 0); ih.writeUInt32BE(n, 4); ih[8] = 8; ih[9] = 2;
  const raw = Buffer.alloc((n * 3 + 1) * n); for (let y = 0; y < n; y++) { raw[y * (n * 3 + 1)] = 0; raw.fill(0x9a, y * (n * 3 + 1) + 1, (y + 1) * (n * 3 + 1)); }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]).toString('base64');
}
const LOGO_PNG = grayPng();

// 假的 API 回應：'m:詞'／'c:詞' → 回應本文（字串）或 {status, body}；沒列到的回 []
const hit = (id, audio, mw) => JSON.stringify([{ meta: { id, stems: [id] }, hwi: { hw: id, prs: [{ mw, sound: { audio } }] } }]);
const RESP = {
  'm:latissimus dorsi': JSON.stringify([{ meta: { id: 'latissimus dorsi', stems: ['latissimi dorsi', 'latissimus dorsi'] }, hwi: { hw: 'la*tis*si*mus dor*si', prs: [{ mw: 'lə-ˈtis-ə-məs-ˈdȯr-ˌsī', sound: { audio: 'latis02m' } }] }, ins: [{ if: 'la*tis*si*mi dorsi', prs: [{ mw: '-ˌmī-', sound: { audio: 'latis01m' } }] }] }]),
  'm:longissimus': hit('longissimus', 'longis01', 'län-ˈjis-ə-məs'),
  'c:capitis': hit('capitis', 'capit01', 'ˈkap-ət-əs'),
  'm:thoracis': JSON.stringify(['thoracic', 'thorax']),
  'm:lumborum': hit('lumborum', 'lumbor01', 'ləm-ˈbȯr-əm'),
  'c:central': hit('central', 'centra01', 'ˈsen-trəl'),
  'm:nervous': hit('nervous', 'nervou01', 'ˈnər-vəs'),
  'm:tendon': { status: 500, body: 'oops' },
  'm:aponeurosis': 'Key not authorized or daily limit exceeded',
  'm:ligament': JSON.stringify([{ meta: { id: 'ligament', stems: ['ligament', 'ligamentous', 'ligaments'] }, hwi: { hw: 'lig*a*ment', prs: [{ mw: 'ˈlig-ə-mənt', sound: { audio: 'ligame01' } }] } }]),
};
const STUB = `(() => {
  const RESP = ${JSON.stringify(RESP)};
  window.__req = []; window.__played = [];
  const of = window.fetch;
  window.fetch = function (url, o) {
    url = String(url);
    if (!/dictionaryapi\\.com/.test(url)) return of.apply(this, arguments);
    window.__req.push(url);
    const m = url.match(/references\\/(medical|collegiate)\\/json\\/([^?]+)/), r = m && RESP[m[1][0] + ':' + decodeURIComponent(m[2])];
    const st = r && typeof r === 'object' ? r.status : 200, body = r == null ? '[]' : typeof r === 'object' ? r.body : r;
    return new Promise((res) => setTimeout(() => res(new Response(body, { status: st })), 30));
  };
  const P = HTMLMediaElement.prototype;
  Object.defineProperty(P, 'src', { configurable: true, get() { return this.__src || ''; }, set(v) { this.__src = String(v); } }); // 不真的載入音檔
  P.load = function () {};
  P.pause = function () {};
  P.play = function () { window.__played.push(this.src); setTimeout(() => this.dispatchEvent(new Event('ended')), 15); return Promise.resolve(); };
})();`;
const B = 'https://media.merriam-webster.com/audio/prons/en/us/mp3/';
const MED = 'https://dictionaryapi.com/api/v3/references/medical/json/', COL = 'https://dictionaryapi.com/api/v3/references/collegiate/json/';
const MK = '11deff69-a649-4ae2-8108-51076e35a5fa', CK = 'b1a0bd8f-0bbb-4320-a890-cbacbb650873';
const m = (t) => MED + encodeURIComponent(t) + '?key=' + MK, c = (t) => COL + encodeURIComponent(t) + '?key=' + CK;

const srv = await startStaticServer(ROOT);
const br = await launchChrome();
const ev = (p, fn, ...a) => p.evalFn(fn, ...a);
let nav = 0;

async function page(w = 1280, h = 800, touch = false) {
  const p = await br.newPage(); await p.setViewport(w, h, { mobile: touch && w < 1024, hasTouch: touch });
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: STUB });
  p.mwNet = [];
  await p.send('Fetch.enable', { patterns: [{ urlPattern: '*dictionaryapi.com/*' }, { urlPattern: '*merriam-webster.com/*' }] });
  p.client.onSession(p.sessionId, (method, params) => {
    if (method !== 'Fetch.requestPaused') return;
    const u = params.request.url; p.mwNet.push(u);
    if (/\/images\/info\/branding-guidelines\//.test(u)) p.send('Fetch.fulfillRequest', { requestId: params.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'image/png' }], body: LOGO_PNG }).catch(() => {});
    else p.send('Fetch.failRequest', { requestId: params.requestId, errorReason: 'BlockedByClient' }).catch(() => {});
  });
  return p;
}
// 單元的構造 k：atlas（說明面板）或 unit（構造頁）；clear：先清 localStorage
async function open(p, unit, k, where = 'atlas', clear = true) {
  await p.goto(srv.baseUrl + '/' + unit + '/?n=' + (++nav) + '#home'); await sleep(600);
  if (clear) await ev(p, () => localStorage.clear());
  let h = 'unit/' + k;
  if (where === 'atlas') { const a = await ev(p, (key) => (window.VR_DATA.units[key].apps || [])[0], k); h = 'atlas/' + a.fig + '/' + a.view + '/' + k; }
  await ev(p, (x) => { location.hash = x; }, h); await p.reload(); await sleep(1300);
}
const head = (where) => where === 'atlas' ? '#ins .ins-head' : '#work .unit-head';
const state = (p, where) => ev(p, (hs) => {
  const hd = document.querySelector(hs), b = hd && hd.querySelector('.pron-btn'), pn = hd && hd.querySelector('[data-pron-panel]');
  const r = (el) => { if (!el) return null; const x = el.getBoundingClientRect(); return { l: x.left, t: x.top, r: x.right, b: x.bottom, w: x.width, h: x.height }; };
  const img = pn && pn.querySelector('img');
  return {
    btn: r(b), inTitle: !!(b && b.closest('h1,h2')), label: b && b.getAttribute('aria-label'), expanded: b && b.getAttribute('aria-expanded'),
    open: !!(pn && !pn.hidden), wait: !!(pn && pn.querySelector('.pron-wait')),
    rows: pn ? [...pn.querySelectorAll('.pron-rows li')].map((li) => [li.querySelector('.pron-term').textContent, li.querySelector('.pron-row') ? 'btn' : li.querySelector('.pron-note').textContent]) : [],
    img: img && { src: img.getAttribute('src'), alt: img.alt, ...r(img), done: img.complete && img.naturalWidth > 0 },
    src: pn && (pn.querySelector('.pron-src') || {}).textContent,
    req: window.__req.slice(), played: window.__played.slice(),
    cache: JSON.parse(localStorage.getItem('vr_pron_v1') || '{}'),
  };
}, head(where));
const clickSel = async (p, sel, touch) => { const b = await ev(p, (s) => { const e = document.querySelector(s); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const x = e.getBoundingClientRect(); return [x.left + x.width / 2, x.top + x.height / 2]; }, sel); assert(b, '找不到 ' + sel); await p.clickPoint(b[0], b[1], { useTouch: touch }); };
const waitDone = (p) => p.waitFor(() => { const pn = [...document.querySelectorAll('[data-pron-panel]')].find((x) => !x.hidden); return pn && !pn.querySelector('.pron-wait') && window.__played !== undefined; }, 5000).then(() => sleep(250));

try {
  const p = await page();
  await check('肌肉說明面板：喇叭在英文名裡、點之前沒有任何 MW 請求；點了查片語、播放、標誌 50×50', async () => {
    await open(p, 'muscle', 'latissimus-dorsi');
    let s = await state(p, 'atlas');
    assert(s.btn && s.inTitle && s.label === '聽發音', '找不到喇叭或不在 h2 裡 ' + JSON.stringify(s));
    assert(!s.open && !s.img, '還沒點面板就開了');
    eq(p.mwNet, [], '點之前就有 MW 網路請求');
    await clickSel(p, '#ins .pron-btn'); await waitDone(p);
    s = await state(p, 'atlas');
    eq(s.req, [m('latissimus dorsi')], 'API 請求');
    eq(s.played, [B + 'l/latis02m.mp3'], '播放的音檔');
    eq(s.rows, [['latissimus dorsi', 'btn']], '面板列');
    assert(s.expanded === 'true', 'aria-expanded ' + s.expanded);
    assert(s.img && s.img.w === 50 && s.img.h === 50 && s.img.alt === 'Merriam-Webster', '標誌 ' + JSON.stringify(s.img));
    assert(/MWLogo_LightBG_120x120_2x\.png$/.test(s.img.src), '淺色主題標誌 ' + s.img.src);
    assert(/Merriam-Webster's Medical Dictionary／Collegiate® Dictionary/.test(s.src), '來源文字 ' + s.src);
    assert(p.mwNet.length === 1 && /branding-guidelines\/MWLogo_LightBG/.test(p.mwNet[0]), '網路層只該有標誌：' + JSON.stringify(p.mwNet));
    assert(s.cache['latissimus dorsi'] && s.cache['latissimus dorsi'].a === 'latis02m' && s.cache['latissimus dorsi'].s === 'm', '快取 ' + JSON.stringify(s.cache));
  });
  await check('肌肉：重畫（換分頁）面板保留；點列只重播那一個；再點喇叭不再查、整組重播；收起', async () => {
    await ev(p, () => { const t = document.querySelectorAll('#ins [data-facet]')[1]; if (t) t.click(); }); await sleep(200);
    let s = await state(p, 'atlas');
    assert(s.open && s.rows.length === 1, '換分頁後面板不見了 ' + JSON.stringify(s.rows));
    await clickSel(p, '#ins .pron-row'); await sleep(200);
    s = await state(p, 'atlas'); eq(s.played.length, 2, '點列沒播'); eq(s.req.length, 1, '點列不該查');
    await clickSel(p, '#ins .pron-btn'); await sleep(200);
    s = await state(p, 'atlas'); eq(s.req.length, 1, '第二次點喇叭又查了'); eq(s.played.length, 3, '第二次點喇叭沒重播');
    await clickSel(p, '#ins [data-pron-close]'); await sleep(150);
    s = await state(p, 'atlas'); assert(!s.open && s.expanded === 'false', '收起沒關 ' + JSON.stringify([s.open, s.expanded]));
    assert(await ev(p, () => document.activeElement && document.activeElement.classList.contains('pron-btn')), '收起後焦點沒回到喇叭');
  });
  await check('肌肉長名稱：逐字查（medical→collegiate），字典未收錄、順序播放；重新載入後全部用快取、點擊當下就播', async () => {
    await open(p, 'muscle', 'longissimus');
    await clickSel(p, '#ins .pron-btn'); await waitDone(p);
    let s = await state(p, 'atlas');
    eq(s.req, [m('longissimus'), m('capitis'), c('capitis'), m('cervicis'), c('cervicis'), m('thoracis'), c('thoracis'), m('lumborum')], 'API 請求順序');
    eq(s.played, [B + 'l/longis01.mp3', B + 'c/capit01.mp3', B + 'l/lumbor01.mp3'], '播放順序');
    eq(s.rows, [['longissimus', 'btn'], ['capitis', 'btn'], ['cervicis', '字典未收錄'], ['thoracis', '字典未收錄'], ['lumborum', 'btn']], '面板列');
    assert(s.cache.cervicis && s.cache.cervicis.a === null && s.cache.capitis.s === 'c', '查不到也要快取、collegiate 標 c ' + JSON.stringify(s.cache));
    await open(p, 'muscle', 'longissimus', 'atlas', false);
    const r = await ev(p, () => { document.querySelector('#ins .pron-btn').click(); return { req: window.__req.length, played: window.__played.length, wait: !!document.querySelector('#ins .pron-wait') }; });
    eq(r, { req: 0, played: 1, wait: false }, '全部在快取裡：同一個點擊裡就開始播、不查');
  });
  await check('錯誤（HTTP 500、純文字本文）顯示「現在查不到」且不快取，再點會重查錯的那些', async () => {
    await open(p, 'muscle', 'tendon-aponeurosis');
    await clickSel(p, '#ins .pron-btn'); await waitDone(p);
    let s = await state(p, 'atlas');
    eq(s.req, [m('tendon'), m('aponeurosis'), m('ligament')], 'API 請求');
    eq(s.rows, [['tendon', '現在查不到，稍後再試'], ['aponeurosis', '現在查不到，稍後再試'], ['ligament', 'btn']], '面板列');
    assert(!('tendon' in s.cache) && !('aponeurosis' in s.cache) && s.cache.ligament, '錯誤被快取了 ' + JSON.stringify(Object.keys(s.cache)));
    await clickSel(p, '#ins .pron-btn'); await waitDone(p);
    s = await state(p, 'atlas');
    eq(s.req.slice(3), [m('tendon'), m('aponeurosis')], '再點只重查錯的');
  });
  await check('換構造：面板關掉', async () => {
    await open(p, 'muscle', 'latissimus-dorsi', 'atlas', false);
    await clickSel(p, '#ins .pron-btn'); await sleep(300);
    const other = await ev(p, () => { const b = [...document.querySelectorAll('#ins .rel[data-unit]')][0]; if (b) { b.click(); return true; } return false; });
    assert(other, '找不到關聯構造可以點');
    await sleep(400); const s = await state(p, 'atlas'); assert(s.btn && !s.open && s.expanded === 'false', '換構造後面板還開著');
  });
  await check('深色主題用深色標誌', async () => {
    await ev(p, () => document.documentElement.setAttribute('data-theme', 'dark'));
    await open(p, 'muscle', 'latissimus-dorsi', 'atlas', false);
    await ev(p, () => document.documentElement.setAttribute('data-theme', 'dark'));
    await clickSel(p, '#ins .pron-btn'); await sleep(300);
    const s = await state(p, 'atlas'); assert(s.img && /MWLogo_DarkBG/.test(s.img.src), '深色 ' + JSON.stringify(s.img));
  });
  await check('肌肉構造頁：喇叭在 h1、面板在標題列裡', async () => {
    await open(p, 'muscle', 'latissimus-dorsi', 'unit');
    let s = await state(p, 'unit');
    assert(s.btn && s.inTitle, '構造頁沒有喇叭');
    await clickSel(p, '#work .pron-btn'); await waitDone(p);
    s = await state(p, 'unit');
    eq(s.req, [m('latissimus dorsi')], 'API'); eq(s.rows, [['latissimus dorsi', 'btn']], '列');
    assert(s.img && s.img.w === 50, '標誌');
    assert(await ev(p, () => !!document.querySelector('.unit-head > [data-pron-panel]:not([hidden])')), '面板不在 .unit-head 裡');
    assert(await ev(p, () => document.querySelectorAll('#ins [data-pron-panel] img').length === 0), '藏起來的說明面板也填了');
  });
  await check('神經：說明面板片語查不到改逐字，構造頁也有喇叭', async () => {
    await open(p, 'neuro', 'cns');
    let s = await state(p, 'atlas'); assert(s.btn, '神經說明面板沒有喇叭');
    await clickSel(p, '#ins .pron-btn'); await waitDone(p);
    s = await state(p, 'atlas');
    eq(s.req, [m('central nervous system'), m('central'), c('central'), m('nervous'), m('system'), c('system')], 'API 請求順序');
    eq(s.rows, [['central', 'btn'], ['nervous', 'btn'], ['system', '字典未收錄']], '列');
    eq(s.played, [B + 'c/centra01.mp3', B + 'n/nervou01.mp3'], '播放');
    await open(p, 'neuro', 'cns', 'unit', false);
    s = await state(p, 'unit'); assert(s.btn && s.inTitle, '神經構造頁沒有喇叭');
  });
  await check('生殖：說明面板與構造頁都沒有喇叭', async () => {
    const k = 'ductus-deferens';
    await open(p, 'repro', k);
    eq(await ev(p, () => [!!document.querySelector('#ins .ins-head h2'), document.querySelectorAll('.pron-btn,[data-pron-panel]').length, window.VRPron.enabled]), [true, 0, false], '生殖說明面板');
    await open(p, 'repro', k, 'unit');
    eq(await ev(p, () => [!!document.querySelector('.unit-head h1'), document.querySelectorAll('.pron-btn,[data-pron-panel]').length]), [true, 0], '生殖構造頁');
  });
  await p.close();

  // 版面與截圖
  const FIX = (p) => ev(p, () => { const o = [...document.querySelectorAll('#ins .ins-head,#work .unit-head')].filter((x) => x.offsetParent); return { over: o.map((x) => x.scrollWidth - x.clientWidth), doc: document.documentElement.scrollWidth - innerWidth }; });
  for (const [name, w, h, touch] of [['桌機', 1280, 800, false], ['iPad直向', 820, 1180, true], ['手機', 390, 844, true]]) {
    const q = await page(w, h, touch);
    await check(name + '：肌肉長名稱說明面板，喇叭大小、不溢出', async () => {
      await open(q, 'muscle', 'longissimus');
      let s = await state(q, 'atlas');
      const min = touch ? 44 : 36;
      assert(s.btn.w >= min && s.btn.h >= min, name + '：喇叭 ' + s.btn.w + '×' + s.btn.h + ' < ' + min);
      let f = await FIX(q); assert(f.over.every((x) => x <= 1) && f.doc <= 0, name + '：關著時溢出 ' + JSON.stringify(f));
      await clickSel(q, '#ins .pron-btn', touch); await waitDone(q);
      s = await state(q, 'atlas');
      assert(s.rows.some((r) => r[1] === 'btn') && s.rows.some((r) => r[1] === '字典未收錄'), name + '：列 ' + JSON.stringify(s.rows));
      f = await FIX(q); assert(f.over.every((x) => x <= 1) && f.doc <= 0, name + '：打開後溢出 ' + JSON.stringify(f));
      assert(s.img && s.img.w === 50 && s.img.h === 50 && s.img.done, name + '：標誌 ' + JSON.stringify(s.img));
      if (touch) {
        const rb = await ev(q, () => [...document.querySelectorAll('#ins .pron-row')].map((b) => b.getBoundingClientRect().height));
        assert(rb.every((x) => x >= 44), name + '：列按鈕高度 ' + rb);
      }
      await shot(q, '肌肉_說明面板_' + name);
    });
    if (name === '手機') await check('手機：肌肉構造頁長名稱，打開面板不溢出', async () => {
      await open(q, 'muscle', 'longissimus', 'unit', false);
      const s0 = await state(q, 'unit'); assert(s0.btn.w >= 44 && s0.btn.h >= 44, '構造頁喇叭 ' + s0.btn.w + '×' + s0.btn.h);
      await clickSel(q, '#work .pron-btn', true); await sleep(400);
      const s = await state(q, 'unit'); assert(s.open && s.rows.length === 5, '構造頁面板 ' + JSON.stringify(s.rows));
      const f = await FIX(q); assert(f.over.every((x) => x <= 1) && f.doc <= 0, '構造頁溢出 ' + JSON.stringify(f));
      await ev(q, () => scrollTo(0, 0)); await sleep(100);
      await shot(q, '肌肉_構造頁_手機');
    });
    if (name === '桌機') await check('桌機：神經說明面板截圖', async () => {
      await open(q, 'neuro', 'cns');
      await clickSel(q, '#ins .pron-btn'); await waitDone(q);
      const s = await state(q, 'atlas'); assert(s.rows.some((r) => r[1] === '字典未收錄'), '神經列');
      await shot(q, '神經_說明面板_桌機');
    });
    await q.close();
  }
} finally {
  await br.close(); await srv.close();
}
for (const r of results) console.log(r[0], r[1], r[2] ? '\n  ' + r[2] : '');
console.log(results.length - failures + ' passed, ' + failures + ' failed');
process.exit(failures ? 1 : 0);
