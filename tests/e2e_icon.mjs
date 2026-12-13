// 網站 icon 每天換配色（shared/icon.js，2026-12-13）：七個頁面帶 ?iconday=3／?iconday=0 時 <link rel="icon"> 換成 icons/icon-N.*、
// 兩個網址都抓得到、apple-touch-icon 不變；不帶參數時首頁換成瀏覽器當天的 getDay()；沒有 CSP 違規／JS 例外。
// 用法：node tests/e2e_icon.mjs（本機 Chrome；其他路徑用 CHROME_PATH）
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startStaticServer, launchChrome } from './cdp_helper.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PAGES = ['/', '/notes/', '/bone/', '/repro/', '/avian/', '/neuro/', '/muscle/'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = []; let failures = 0;
async function check(name, fn) { try { await fn(); results.push(['PASS', name]); } catch (e) { failures++; results.push(['FAIL', name, String(e.message || e).slice(0, 400)]); } }
const assert = (ok, msg) => { if (!ok) throw new Error(msg); };

// 這個 clone 沒有講義圖（images/*.webp、images.enc）、容器連不到 gstatic／Firebase：這些既有的網路錯誤不算
const NOISE = /\/images\/|images\.enc|gstatic|googleapis|firebase|Failed to load resource|ERR_|net::/i;
const problems = (p) => {
  const t = p.getTelemetry();
  return [
    ...t.exceptions.map((e) => 'exception: ' + e.text),
    ...t.consoleErrors.map((e) => 'console: ' + e.text).filter((x) => !NOISE.test(x) || /Content Security Policy/i.test(x)),
    ...t.localHttpErrors.map((e) => 'http ' + e.status + ' ' + e.url).filter((x) => !NOISE.test(x)),
  ];
};

const readLinks = () => {
  const g = (sel) => { const el = document.querySelector(sel); return el ? { href: el.getAttribute('href'), abs: el.href, sizes: el.getAttribute('sizes') } : null; };
  return {
    svg: g('link[rel="icon"][type="image/svg+xml"]'),
    png: g('link[rel="icon"][type="image/png"]'),
    apple: g('link[rel="apple-touch-icon"]'),
    csp: window.__cspV || [],
    today: new Date().getDay(),
  };
};

const srv = await startStaticServer(ROOT); const br = await launchChrome();
try {
  for (const u of PAGES) {
    const prefix = u === '/' ? '' : '../';
    for (const day of [3, 0]) {
      await check(`${u} ?iconday=${day}`, async () => {
        const p = await br.newPage();
        try {
          // 頁面一載入就記 CSP 違規（icon.js 在 <head> 很早就跑）
          await p.send('Page.addScriptToEvaluateOnNewDocument', { source: "window.__cspV=[];document.addEventListener('securitypolicyviolation',function(e){window.__cspV.push(e.violatedDirective+' '+e.blockedURI)});" });
          await p.goto(`${srv.baseUrl}${u}?iconday=${day}`, { timeoutMs: 60000 }); await sleep(500);
          const r = await p.evalFn(readLinks);
          assert(r.svg && r.svg.href.endsWith(`icons/icon-${day}.svg`), 'svg link：' + JSON.stringify(r.svg));
          assert(r.svg.href === `${prefix}icons/icon-${day}.svg`, '相對前綴不對：' + r.svg.href);
          assert(r.png && r.png.href === `${prefix}icons/icon-${day}.png` && r.png.sizes === '192x192', 'png link：' + JSON.stringify(r.png));
          assert(r.apple && r.apple.href === `${prefix}apple-touch-icon.png`, 'apple-touch-icon 被改了：' + JSON.stringify(r.apple));
          const st = await p.evalFn(async (a, b) => Promise.all([a, b].map((x) => fetch(x, { cache: 'no-store' }).then((res) => res.status, () => 0))), r.svg.abs, r.png.abs);
          assert(st[0] === 200 && st[1] === 200, 'icon 網址抓不到：' + JSON.stringify(st));
          assert(!r.csp.length, 'CSP 違規：' + JSON.stringify(r.csp));
          const bad = problems(p); assert(!bad.length, JSON.stringify(bad.slice(0, 5)));
        } finally { await p.close(); }
      });
    }
  }
  await check('首頁不帶參數：換成瀏覽器當天的 getDay()，重複套用不出錯', async () => {
    const p = await br.newPage();
    try {
      await p.goto(srv.baseUrl + '/', { timeoutMs: 60000 }); await sleep(500);
      const r = await p.evalFn(readLinks);
      assert(r.svg.href === `icons/icon-${r.today}.svg`, `應該是 icons/icon-${r.today}.svg，實際 ${r.svg.href}`);
      assert(r.png.href === `icons/icon-${r.today}.png`, 'png：' + r.png.href);
      assert(r.apple.href === 'apple-touch-icon.png', 'apple：' + r.apple.href);
      // visibilitychange 再觸發一次：日期沒變，href 維持不變
      await p.evalJs("document.dispatchEvent(new Event('visibilitychange'))");
      const r2 = await p.evalFn(readLinks);
      assert(r2.svg.href === r.svg.href && r2.png.href === r.png.href, '重複套用後變了：' + JSON.stringify(r2));
      const bad = problems(p); assert(!bad.length, JSON.stringify(bad.slice(0, 5)));
    } finally { await p.close(); }
  });
} finally { await br.close(); await srv.close(); }
for (const r of results) console.log(r.join('  '));
console.log(`${results.length - failures}/${results.length} passed`);
process.exit(failures ? 1 : 0);
