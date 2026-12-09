// CSP 白名單收到路徑／主機層級（b15）：整個 www.gstatic.com、整個 apis.google.com、*.googleapis.com 萬用都會被拿來繞過 script-src／connect-src
// （gstatic 上的舊版 Angular、apis.google.com 的 JSONP callback、任何人開的 <專案>.googleapis.com）。
// 靜態：六個頁面＋首頁＋assemble.py 樣板的 CSP 都沒有這三種寫法、也沒有 unsafe-inline／unsafe-eval／data: 等整類來源，object-src none（b19 #10），單元頁與樣板一字不差；瀏覽器：三個繞過網址都觸發 CSP 違規（不是只有網路錯誤）。
// 用法：node tests/e2e_csp.mjs（本機 Chrome；其他路徑用 CHROME_PATH）
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { startStaticServer, launchChrome } from './cdp_helper.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PAGES = ['index.html', 'bone/index.html', 'repro/index.html', 'avian/index.html', 'neuro/index.html', 'muscle/index.html', 'notes/index.html'];
const csp = f => (fs.readFileSync(path.join(ROOT, f), 'utf8').match(/<meta http-equiv="Content-Security-Policy" content="([^"]*)">/) || [])[1];
let n = 0; const ok = (name) => { n++; console.log('PASS', name); };

const tpl = csp('scripts/assemble.py');
for (const f of PAGES.concat('scripts/assemble.py')) {
  const c = csp(f); assert.ok(c, f + ' 沒有 CSP');
  const dir = Object.fromEntries(c.split(';').map(s => s.trim().split(/\s+/)).map(([k, ...v]) => [k, v]));
  for (const k of ['script-src', 'connect-src']) {
    for (const src of dir[k] || []) {
      assert.ok(!/^https:\/\/(www\.gstatic\.com|apis\.google\.com)\/?$/.test(src), `${f} ${k} 整個主機：${src}`);
      assert.ok(!/\*/.test(src), `${f} ${k} 萬用字元：${src}`);
    }
  }
  // b19 #10（killers/csp_strict.mjs）：也不能加 'unsafe-inline'／'unsafe-eval'／data:／https: 這類整類來源；object-src 一定是 'none'、base-uri 'self'
  for (const k of ['script-src', 'default-src', 'connect-src']) for (const src of dir[k] || [])
    assert.ok(!/^('unsafe-inline'|'unsafe-eval'|'unsafe-hashes'|'wasm-unsafe-eval'|'strict-dynamic'|data:|blob:|https:|http:|\*)$/.test(src), `${f} ${k} 放寬：${src}`);
  assert.deepEqual(dir['object-src'], ["'none'"], f + ' object-src 要是 none');
  assert.deepEqual(dir['base-uri'], ["'self'"], f + ' base-uri 要是 self');
  if (f !== 'index.html' && f !== 'notes/index.html') assert.equal(c, tpl, f + ' 與 scripts/assemble.py 樣板不同（重新組裝會蓋掉）');
}
ok('七個頁面＋組裝樣板：script-src／connect-src 沒有整個 gstatic／apis.google.com、沒有萬用字元、沒有 unsafe-inline／unsafe-eval／data:／https:；object-src none、base-uri self；單元頁與樣板一致');

const srv = await startStaticServer(ROOT), br = await launchChrome();
try {
  for (const u of ['/index.html', '/repro/', '/notes/']) {
    const p = await br.newPage(); await p.setViewport(1280, 800);
    await p.goto(srv.baseUrl + u, { timeoutMs: 60000 }); await new Promise(r => setTimeout(r, 1000));
    const v = await p.evalFn(async () => {
      const v = []; document.addEventListener('securitypolicyviolation', (e) => v.push(e.violatedDirective + ' ' + e.blockedURI));
      const add = (src) => new Promise((res) => { const s = document.createElement('script'); s.src = src; s.onerror = s.onload = res; document.head.appendChild(s); });
      await add('https://www.gstatic.com/fsn/angular_js-bundle1.js');
      await add('https://apis.google.com/complete/search?client=chrome&q=x&callback=alert');
      try { await fetch('https://evil-proj.googleapis.com/x'); } catch (e) {}
      await new Promise((r) => setTimeout(r, 300));
      return v;
    });
    for (const re of [/^script-src(-elem)? https:\/\/www\.gstatic\.com\/fsn\//, /^script-src(-elem)? https:\/\/apis\.google\.com\/complete\//, /^connect-src https:\/\/evil-proj\.googleapis\.com\//])
      assert.ok(v.some(x => re.test(x)), u + ' 沒有被 CSP 擋下：' + re + ' ' + JSON.stringify(v));
    await p.close();
  }
  ok('首頁、單元頁、筆記區：gstatic 其他路徑、apis.google.com JSONP、任意 *.googleapis.com 都被 CSP 擋下（b15 csp_probe）');
} finally { await br.close(); await srv.close(); }
console.log(n + ' passed');
