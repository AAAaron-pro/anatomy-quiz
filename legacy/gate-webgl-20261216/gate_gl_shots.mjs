// 石牆開場 WebGL 版（shared/gate-gl.js）的截圖與基本檢查。
// 用法：node tests/gate_gl_shots.mjs [--shots <資料夾>] [--only 桌機|平板|手機] [--no-play]
//   預設截圖存到 /mnt/project-files/home-gate-20261216/gl/
// 檢查：無 console 錯誤／例外（含著色器編譯錯誤）；真的播放時 state idle→playing→white、onWhite 只呼叫一次；skip() 0.6 秒內全白。
// 容器裡的 headless Chrome 要加 --enable-unsafe-swiftshader 才有 WebGL：cdp_helper 不收額外參數，所以用一個暫時的包裝腳本當 CHROME_PATH。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startStaticServer, launchChrome } from './cdp_helper.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const arg = (k, d) => { const i = argv.indexOf(k); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };
const OUT = arg('--shots', '/mnt/project-files/home-gate-20261216/gl/');
const ONLY = arg('--only', '');
const NOPLAY = argv.includes('--no-play');
const DAY = arg('--iconday', '2');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = []; let failures = 0;
async function check(name, fn) { try { await fn(); results.push(['PASS', name]); } catch (e) { failures++; results.push(['FAIL', name, String(e.message || e).slice(0, 500)]); } }
const assert = (ok, msg) => { if (!ok) throw new Error(msg); };

const VIEWS = [
  { name: '桌機', w: 1280, h: 800, dpr: 1, mobile: false },
  { name: '平板', w: 820, h: 1180, dpr: 2, mobile: true },
  { name: '手機', w: 390, h: 844, dpr: 3, mobile: true },
].filter((v) => !ONLY || v.name === ONLY);
const STOPS = [[-1, '待機'], [0.6, '注入顏色'], [1.3, '點火'], [2.3, '火焰'], [3.2, '裂痕'], [4.1, '門打開'], [4.9, '推進']];

function chromeWrapper() {
  const real = process.env.CHROME_PATH || ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium'].find((p) => fs.existsSync(p));
  if (!real) throw new Error('找不到 Chrome');
  if (process.platform === 'win32') return real; // Windows 的 Chrome 有 GPU，不需要 SwiftShader
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'gate_gl_')), 'chrome.sh');
  fs.writeFileSync(f, `#!/bin/sh\nexec "${real}" --enable-unsafe-swiftshader --use-angle=swiftshader --ignore-gpu-blocklist "$@"\n`, { mode: 0o755 });
  return f;
}
const problems = (p) => {
  const t = p.getTelemetry();
  return [...t.exceptions.map((e) => 'exception: ' + e.text), ...t.consoleErrors.map((e) => 'console: ' + e.text), ...t.localHttpErrors.map((e) => 'http ' + e.status + ' ' + e.url)];
};
const frames = (p, n = 2) => p.evalJs(`new Promise(r=>{let k=${n};const f=()=>--k<=0?r(1):requestAnimationFrame(f);requestAnimationFrame(f)})`, { timeoutMs: 60000 });

fs.mkdirSync(OUT, { recursive: true });
const srv = await startStaticServer(ROOT);
const br = await launchChrome({ chromePath: chromeWrapper() });
try {
  for (const v of VIEWS) {
    await check(`${v.name} ${v.w}×${v.h} 截圖`, async () => {
      const p = await br.newPage();
      try {
        await p.setViewport(v.w, v.h, { mobile: v.mobile, hasTouch: v.mobile, deviceScaleFactor: v.dpr });
        await p.goto(`${srv.baseUrl}/tests/fixtures/gate_dev.html?iconday=${DAY}&t=-1`, { timeoutMs: 120000 });
        const ok = await p.evalJs('!!window.__gate');
        assert(ok, 'create() 回傳 null（WebGL 或著色器失敗）：' + JSON.stringify(problems(p)));
        const r = await p.evalJs('JSON.stringify(window.__gate.iconRect())');
        const lay = await p.evalJs(`JSON.stringify((function(){var l=HubPaw.layout(innerWidth,innerHeight);return {x:l.x,y:l.y,w:l.s,h:l.s}})())`);
        assert(r === lay, `iconRect ${r} ≠ layout ${lay}`);
        for (const [t, label] of STOPS) {
          await p.evalJs(`window.__gate.seek(${t})`, { timeoutMs: 60000 });
          await frames(p);
          const st = await p.evalJs('window.__gate.state');
          assert(st === (t <= 0 ? 'idle' : 'playing'), `seek(${t}) state=${st}`);
          await p.captureScreenshot(path.join(OUT, `${v.name}_t${t < 0 ? 0 : t}_${label}.png`));
        }
        const bad = problems(p); assert(!bad.length, JSON.stringify(bad.slice(0, 5)));
      } finally { await p.close(); }
    });
  }
  if (!NOPLAY) {
    await check('真的播放：idle→playing→white、onWhite 一次；skip() < 0.6 秒', async () => {
      const p = await br.newPage();
      try {
        await p.setViewport(480, 320, { deviceScaleFactor: 1 }); // 小視窗：軟體繪圖才跑得動真時間
        await p.goto(`${srv.baseUrl}/tests/fixtures/gate_dev.html?iconday=${DAY}`, { timeoutMs: 120000 });
        assert(await p.evalJs('!!window.__gate'), 'create() 回傳 null');
        await p.evalJs(`(function(){var g=window.__gate;window.__log=[];window.__wt=0;var ow=g.onWhite;g.onWhite=function(){window.__wt=performance.now();ow&&ow();};
          (function poll(){var s=g.state;if(window.__log[window.__log.length-1]!==s)window.__log.push(s);requestAnimationFrame(poll)})();})()`);
        assert((await p.evalJs('window.__gate.state')) === 'idle', '一開始不是 idle');
        await p.clickPoint(240, 150);
        await sleep(300);
        assert((await p.evalJs('window.__gate.state')) === 'playing', '點擊後不是 playing');
        const t0 = Date.now();
        await p.waitFor('window.__gate.state==="white"', 20000);
        const el = (Date.now() - t0 + 300) / 1000;
        await sleep(800);
        const log = await p.evalJs('window.__log.join(">")');
        const wc = await p.evalJs('window.__whiteCount');
        assert(log === 'idle>playing>white', '狀態順序：' + log);
        assert(wc === 1, 'onWhite 次數：' + wc);
        assert(el > 5.0 && el < 8.5, '到全白花了 ' + el + ' 秒');
        // skip
        await p.evalJs('window.__gate.reset();window.__wt=0;window.__whiteCount=0;');
        await frames(p);
        await p.evalJs('window.__gate.play()');
        await sleep(400);
        const ms = await p.evalJs(`new Promise(function(r){var g=window.__gate,s=performance.now();g.skip();(function w(){if(g.state==='white')r(performance.now()-s);else if(performance.now()-s>3000)r(-1);else requestAnimationFrame(w)})()})`, { timeoutMs: 10000 });
        assert(ms > 0 && ms < 600, 'skip 到全白：' + Math.round(ms) + ' ms');
        assert((await p.evalJs('window.__whiteCount')) === 1, 'skip 後 onWhite 次數不對');
        // reset 回到待機、seek(null) 釋放
        await p.evalJs('window.__gate.reset()'); assert((await p.evalJs('window.__gate.state')) === 'idle', 'reset 後不是 idle');
        await p.evalJs('window.__gate.seek(3)'); await p.evalJs('window.__gate.seek(null)');
        assert((await p.evalJs('window.__gate.state')) === 'idle', 'seek(null) 後不是 idle');
        await p.evalJs('window.__gate.destroy()');
        assert((await p.evalJs('document.querySelectorAll("canvas").length')) === 0, 'destroy 後 canvas 還在');
        const bad = problems(p); assert(!bad.length, JSON.stringify(bad.slice(0, 5)));
        results.push(['INFO', `全白 ${el.toFixed(2)} s，skip ${Math.round(ms)} ms`]);
      } finally { await p.close(); }
    });
  }
} finally {
  await br.close(); await srv.close();
}
for (const r of results) console.log(r.join('  '));
console.log(failures ? `\n${failures} 項失敗` : '\n全部通過');
process.exit(failures ? 1 : 0);
