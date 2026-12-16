// 首頁石牆開場（shared/gate.js，2026-12-16）：掌印按鈕的位置與大小、提示字與快捷鈕不壓到掌印和牆門、點掌印 → 播放 → 全白 → 落在森林、
// 播放中再點＝跳過、鍵盤 Enter、回首頁變回閒置、導覽直接去森林不播、#unit-<id> 照樣停在森林、減少動態不閃白、快捷鈕照常、
// WebGL 版中途掉了 context 也走得到森林、沒有 console 錯誤與 CSP 違規。
// 一律用簡易版（?gate=lite，只在本機認）：結果固定、不依賴 shared/gate-gl.js；WebGL 掉線那一項用假的 HubGateGL。
// 用法：node tests/e2e_gate.mjs [--shots 目錄]（截圖：每種尺寸的閒置石牆、掌印上色、到了森林）
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { startStaticServer, launchChrome } from './cdp_helper.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const si = process.argv.indexOf('--shots'), SHOTS = si > 0 ? path.resolve(process.argv[si + 1] || path.join(ROOT, 'tests', 'screenshots')) : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = []; let failures = 0;
async function check(name, fn) { try { await fn(); results.push(['PASS', name]); } catch (e) { failures++; results.push(['FAIL', name, String(e.message || e).slice(0, 400)]); } }
const assert = (ok, msg) => { if (!ok) throw new Error(msg); };

// 容器連不到 gstatic／Firebase；shared/gate-gl.js 另一邊還在寫、可能還不存在：這些網路錯誤不算
const NOISE = /gstatic|googleapis|firebase|Failed to load resource|ERR_|net::|\/shared\/gate-gl\.js/i;
const CSP_HOOK = "window.__csp=[];document.addEventListener('securitypolicyviolation',function(e){window.__csp.push(e.violatedDirective+' '+e.blockedURI)})";
const problems = async (p) => {
  const t = p.getTelemetry(), csp = await p.evalJs('window.__csp||[]').catch(() => []);
  return [
    ...t.exceptions.map((e) => 'exception: ' + e.text),
    ...t.consoleErrors.map((e) => 'console: ' + e.text).filter((x) => !NOISE.test(x) || /Content Security Policy/i.test(x)),
    ...t.localHttpErrors.map((e) => 'http ' + e.status + ' ' + e.url).filter((x) => !NOISE.test(x)),
    ...csp.map((c) => 'csp: ' + c),
  ];
};
const SEED = `localStorage.setItem('VetBone2_v2', JSON.stringify({units:{a:{fsrs:{lastReview:Date.now()-3*864e5,due:Date.now()-1000,stability:1,difficulty:5,reps:1,lapses:0}}},savedAt:Date.now()}));localStorage.setItem('hub_last_unit','"bone"')`;
const srv = await startStaticServer(ROOT); const br = await launchChrome();
async function open(w, h, { mob = false, url = '/?gate=lite', before = null, seed = true, wait = 1500 } = {}) {
  const p = await br.newPage(); await p.setViewport(w, h, { mobile: mob, hasTouch: mob });
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: CSP_HOOK + (seed ? ';try{if(!localStorage.getItem("VetBone2_v2")){' + SEED + '}}catch(e){}' : '') });
  if (before) await before(p);
  await p.goto(srv.baseUrl + url, { timeoutMs: 60000 }); await sleep(wait);
  return p;
}
const STATE = `(function(){var f=document.getElementById('forest'),g=document.getElementById('gate'),fl=document.getElementById('flash');return {mode:HubGate.mode,state:HubGate.state,
  cur:[...document.querySelectorAll('#depth button')].map(function(b){return b.getAttribute('aria-current')}).indexOf('true'),sy:Math.round(scrollY),ih:innerHeight,
  forestInert:f.hasAttribute('inert'),forestOp:+f.style.opacity,flash:+getComputedStyle(fl).opacity,gateShown:getComputedStyle(g).display!=='none',playing:document.documentElement.classList.contains('gate-playing'),
  onGate:document.documentElement.classList.contains('on-gate'),path:location.pathname,
  layer0:[...document.querySelectorAll('#gateBtn,.ghint,.gchips')].filter(function(e){return e.getClientRects().length>0}).length}})()`;
const st = (p) => p.evalJs(STATE);
const nav = async (p, i, ms = 2500) => { await p.evalJs(`document.querySelector('#depth button:nth-child(${i})').click()`); await sleep(ms); };
const pawCenter = (p) => p.evalJs("(function(){var r=document.getElementById('gateBtn').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()");
async function waitState(p, want, ms = 4000) { const t0 = Date.now(); let s; while (Date.now() - t0 < ms) { s = await st(p); if (want(s)) return s; await sleep(40); } throw new Error('等不到：' + JSON.stringify(s)); }
const inForest = (s) => s.cur === 1 && s.sy === s.ih && !s.forestInert && s.forestOp === 1 && s.flash === 0 && !s.gateShown && !s.layer0; // 第一層的按鈕與文字也要收掉
const shot = async (p, name) => { if (SHOTS) { await p.evalJs("document.getElementById('toast').classList.remove('on')"); await sleep(350); await p.captureScreenshot(path.join(SHOTS, name + '.png')); } }; // 容器連不到雲端會跳提示，截圖前先收掉

// 版面：掌印按鈕對齊 HubPaw.layout、≥44px；提示字與快捷鈕在畫面裡、不碰掌印與牆門（掌印正下方到地面線）、不碰導覽與工具列；字的對比
const LAYOUT = `(function(){var R=function(e){var r=e.getBoundingClientRect();return [r.left,r.top,r.right,r.bottom]},X=function(a,b){return a[0]<b[2]-0.5&&b[0]<a[2]-0.5&&a[1]<b[3]-0.5&&b[1]<a[3]-0.5},
  IN=function(r){return r[0]>=-0.5&&r[1]>=-0.5&&r[2]<=innerWidth+0.5&&r[3]<=innerHeight+0.5},S=function(r){return '['+r.map(Math.round).join(',')+']'};
  function lum(c){var m=c.match(/[\\d.]+/g).map(Number),f=function(v){v/=255;return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4)};return 0.2126*f(m[0])+0.7152*f(m[1])+0.0722*f(m[2])}
  function ratio(a,b){var x=lum(a),y=lum(b);return (Math.max(x,y)+0.05)/(Math.min(x,y)+0.05)}
  var out=[],L=HubPaw.layout(innerWidth,innerHeight),btn=document.getElementById('gateBtn'),b=R(btn),paw=[L.x,L.y,L.x+L.s,L.y+L.s],door=[L.x,L.y+L.s,L.x+L.s,L.floorY];
  if(Math.abs(b[0]-paw[0])>1.5||Math.abs(b[1]-paw[1])>1.5||Math.abs(b[2]-paw[2])>1.5||Math.abs(b[3]-paw[3])>1.5)out.push('掌印按鈕 '+S(b)+' 不在 HubPaw.layout '+S(paw));
  if(b[2]-b[0]<44||b[3]-b[1]<44)out.push('掌印按鈕小於 44px');
  var area=(b[2]-b[0])*(b[3]-b[1])/(innerWidth*innerHeight);
  var hud=[['頁面導覽',document.getElementById('depth')],['工具列',document.getElementById('tools')]];
  var hint=document.querySelector('.ghint'),chips=[...document.querySelectorAll('.gchips .chip')],items=[['提示字',hint]].concat(chips.map(function(c){return ['快捷鈕「'+c.innerText.slice(0,6)+'」',c]}));
  var row=R(document.querySelector('.gchips'));
  items.forEach(function(q){var r=R(q[1]);if(getComputedStyle(q[1]).display==='none')return;if(!IN(r))out.push(q[0]+' 超出畫面 '+S(r));
    hud.forEach(function(h){if(X(r,R(h[1])))out.push(q[0]+' 疊到'+h[0]+' '+S(r))});
    if(q[1]!==hint&&X(r,paw))out.push(q[0]+' 壓到掌印');if(q[1]!==hint&&X(r,door))out.push(q[0]+' 壓到牆門 '+S(r)+' vs '+S(door));
    if(q[1]!==hint&&(r[0]<row[0]-0.5||r[2]>row[2]+0.5)&&getComputedStyle(document.querySelector('.gchips')).overflowX==='visible')out.push(q[0]+' 超出那一排')});
  if(X(R(hint),paw))out.push('提示字壓到掌印');
  chips.forEach(function(c){var r=c.getBoundingClientRect();if(r.height<43.5)out.push('快捷鈕高度 '+r.height.toFixed(1)+' < 44')});
  var wall='rgb(59, 57, 53)',hc=ratio(getComputedStyle(hint).color,wall);if(hc<4.5)out.push('提示字對比 '+hc.toFixed(2));
  chips.forEach(function(c){var k=ratio(getComputedStyle(c).color,'rgb(26, 25, 24)');if(k<4.5)out.push('快捷鈕字對比 '+k.toFixed(2))});
  return {problems:out,chips:chips.length,label:btn.getAttribute('aria-label'),testid:btn.dataset.testid,area:+area.toFixed(3),hintShown:getComputedStyle(hint).display!=='none'&&+getComputedStyle(hint.closest('.el')).opacity>0.9}})()`;

for (const [label, w, h, mob, tag] of [['桌機 1280x800', 1280, 800, false, 'desktop-1280x800'], ['iPad 直 820x1180', 820, 1180, true, 'ipad-820x1180'], ['手機 390x844', 390, 844, true, 'phone-390x844']]) {
  let p = null;
  await check(`[${label}] 閒置石牆：簡易版、掌印按鈕對齊 HubPaw.layout、≥44px、有 aria-label；提示字與快捷鈕看得到、不壓到掌印／牆門／導覽，≥44px、對比 ≥4.5`, async () => {
    p = await open(w, h, { mob });
    const s = await st(p);
    assert(s.mode === 'lite' && s.state === 'idle' && s.cur === 0 && s.gateShown && s.onGate && s.flash === 0, '初始狀態：' + JSON.stringify(s));
    const r = await p.evalJs(LAYOUT);
    assert(r.label === '點一下掌印，走進森林' && r.testid === 'gate-paw', 'aria-label／testid：' + JSON.stringify(r));
    assert(r.chips === 3 && r.hintShown, '快捷鈕 ' + r.chips + ' 個、提示字 ' + r.hintShown);
    assert(!r.problems.length, r.problems.join('；'));
    assert(r.area > 0.08 && r.area < 0.2, '掌印面積比例 ' + r.area);
    await shot(p, tag + '-1-idle');
  });
  if (!p) continue;
  await check(`[${label}] 點掌印：播放中（提示字、快捷鈕淡掉且 inert）→ 全白 → 落在森林（白幕退掉、石牆藏起來）；掌印上色截圖`, async () => {
    await p.evalJs('HubGate.seek(1)'); await sleep(100); await shot(p, tag + '-2-coloured'); await p.evalJs('HubGate.reset()');
    const [x, y] = await pawCenter(p);
    await p.clickPoint(x, y, { useTouch: mob }); await sleep(60);
    let s = await st(p);
    assert(s.state === 'playing' && s.playing, '點了沒開始：' + JSON.stringify(s));
    assert(await p.evalJs("document.querySelector('.ghint').closest('.el').inert&&document.querySelector('.gchips').inert"), '播放中快捷鈕還能操作');
    s = await waitState(p, (q) => q.state === 'white', 3000);
    s = await waitState(p, inForest, 3000);
    await sleep(1600); s = await st(p);
    assert(inForest(s) && !s.onGate && !s.playing, '到森林後：' + JSON.stringify(s));
    assert(!(await p.evalJs("document.getElementById('forest').classList.contains('push')")), '推進動畫的 class 沒清掉');
    await shot(p, tag + '-3-forest');
  });
  await check(`[${label}] 頁面導覽「首頁」：回到閒置的石牆，可以再點一次`, async () => {
    await nav(p, 1, 2500);
    const s = await st(p);
    assert(s.cur === 0 && s.state === 'idle' && s.gateShown && s.sy === 0 && s.onGate, JSON.stringify(s));
    const pawLit = await p.evalJs("document.querySelector('.gate-lite').classList.contains('pad-on')");
    assert(!pawLit, '掌印還是點亮的');
    const lp = (await p.evalJs(LAYOUT)).problems; assert(!lp.length, '回來後版面跑掉：' + lp.join('；'));
  });
  await check(`[${label}] 沒有 console 錯誤、例外、CSP 違規`, async () => { const e = await problems(p); assert(!e.length, e.join(' | ').slice(0, 400)); });
  await p.close();
}

await check('播放中再點一下（牆上任何地方）＝跳過，馬上全白、到森林', async () => {
  const p = await open(1280, 800);
  const [x, y] = await pawCenter(p);
  await p.clickPoint(x, y); await sleep(150);
  assert((await st(p)).state === 'playing', '沒開始');
  await p.clickPoint(120, 420); await sleep(40);
  const s = await st(p);
  assert(s.state === 'white', '第二下沒有跳過：' + JSON.stringify(s));
  await sleep(1500); assert(inForest(await st(p)), '跳過後沒到森林：' + JSON.stringify(await st(p)));
  await p.close();
});
await check('鍵盤：焦點在掌印按鈕按 Enter 開始；播放中按 Esc 跳過', async () => {
  const p = await open(1280, 800);
  await p.evalJs("document.getElementById('gateBtn').focus()");
  assert(await p.evalJs("document.activeElement.id==='gateBtn'&&getComputedStyle(document.activeElement).outlineStyle!=='none'"), '掌印按鈕聚焦後沒有焦點框');
  await p.pressKey('Enter'); await sleep(60);
  assert((await st(p)).state === 'playing', 'Enter 沒開始');
  await p.pressKey('Escape'); await sleep(40);
  assert((await st(p)).state === 'white', 'Esc 沒跳過');
  await sleep(1500); assert(inForest(await st(p)), JSON.stringify(await st(p)));
  await p.close();
});
await check('石牆上直接按導覽「森林」：不播開場、不閃白，照常滑到森林', async () => {
  const p = await open(1280, 800);
  await p.evalJs("window.__fmax=0;(function l(){window.__fmax=Math.max(window.__fmax,+getComputedStyle(document.getElementById('flash')).opacity);requestAnimationFrame(l)})()");
  await nav(p, 2, 2500);
  const s = await st(p);
  assert(inForest(s) && s.state === 'idle' && (await p.evalJs('window.__fmax')) === 0, JSON.stringify(s));
  await p.close();
});
await check('播放中按導覽「考試排程」：取消開場，不留白幕，以導覽為準', async () => {
  const p = await open(1280, 800);
  const [x, y] = await pawCenter(p);
  await p.clickPoint(x, y); await sleep(950); // 簡易版 0.85 秒起轉白：這時白光正在蓋上
  await nav(p, 3, 3000);
  const s = await st(p);
  assert(s.cur === 2 && s.sy === 1600 && s.flash === 0 && !s.playing && s.state === 'idle', JSON.stringify(s));
  await nav(p, 1, 2500);
  const b = await st(p);
  assert(b.cur === 0 && b.state === 'idle' && b.gateShown && !(await p.evalJs("+getComputedStyle(document.querySelector('.gate-white')).opacity")), '回首頁：' + JSON.stringify(b));
  await p.close();
});
await check('#unit-repro：直接停在森林（不經過石牆）', async () => {
  const p = await open(1280, 800, { url: '/?gate=lite#unit-repro', wait: 2000 });
  const s = await st(p);
  assert(inForest(s) && s.state === 'idle', JSON.stringify(s));
  await p.close();
});
await check('?gatet=1：掌印定格在上色、趾墊點亮的樣子（截圖用）', async () => {
  const p = await open(1280, 800, { url: '/?gate=lite&gatet=1' });
  const r = await p.evalJs("({pad:document.querySelector('.gate-lite').classList.contains('pad-on'),toes:document.querySelectorAll('.gp-face .gp-flame.on').length})");
  assert(r.pad && r.toes === 4, JSON.stringify(r));
  await p.close();
});
await check('減少動態（prefers-reduced-motion）：點掌印直接到森林，不閃白', async () => {
  const p = await open(1280, 800, { url: '/', before: (q) => q.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] }) });
  await p.evalJs("window.__fmax=0;(function l(){window.__fmax=Math.max(window.__fmax,+getComputedStyle(document.getElementById('flash')).opacity);requestAnimationFrame(l)})()");
  assert((await st(p)).mode === 'lite', '減少動態應該用簡易版');
  const [x, y] = await pawCenter(p);
  await p.clickPoint(x, y); await sleep(1200);
  const s = await st(p);
  assert(s.cur === 1 && s.sy === s.ih && !s.forestInert && (await p.evalJs('window.__fmax')) === 0 && s.state === 'idle', JSON.stringify(s));
  await p.close();
});
await check('快捷鈕「繼續上次」（data-go）照常進單元', async () => {
  const p = await open(1280, 800);
  const id = await p.evalJs("document.querySelector('.chip[data-go][data-open=home]').dataset.go");
  await p.clickSelector('.chip[data-go][data-open=home]'); await sleep(1500);
  const s = await p.evalJs('location.pathname');
  assert(s === '/' + id + '/', '沒有進單元：' + s);
  await p.close();
});
// 假的 WebGL 版：建得起來、開始播 0.3 秒後掉 context（onLost）。用 getter 鎖住，真的 gate-gl.js 載入後也蓋不掉
const FAKE_GL = `(function(){var stub={DUR:5.4,create:function(host,opts){var c=document.createElement('canvas');c.className='fake-gl';host.appendChild(c);window.__glOpts=opts;
  var i={canvas:c,state:'idle',start:function(){},stop:function(){},play:function(){setTimeout(function(){if(i.onLost)i.onLost()},300)},skip:function(){},reset:function(){},seek:function(){},resize:function(){},
    iconRect:function(){var L=HubPaw.layout(innerWidth,innerHeight);return {x:L.x,y:L.y,w:L.s,h:L.s}},destroy:function(){window.__glDestroyed=1},onWhite:null,onLost:null};return i}};
  Object.defineProperty(window,'HubGateGL',{configurable:false,get:function(){return stub},set:function(){}})})()`;
await check('WebGL 版播到一半掉了（onLost）：當場換簡易版，照樣全白、到森林', async () => {
  const p = await open(1280, 800, { url: '/', before: (q) => q.send('Page.addScriptToEvaluateOnNewDocument', { source: FAKE_GL }) });
  let s = await st(p);
  assert(s.mode === 'gl', '假的 WebGL 版沒被採用：' + JSON.stringify(s));
  assert(await p.evalJs('window.__glOpts.allowSoftware===true&&typeof window.__glOpts.palette.legs==="string"'), 'create() 的參數不對');
  const [x, y] = await pawCenter(p);
  await p.clickPoint(x, y); await sleep(100);
  assert((await st(p)).state === 'playing', '沒開始');
  s = await waitState(p, inForest, 4000);
  assert(s.mode === 'lite' && (await p.evalJs('window.__glDestroyed===1&&!document.querySelector("#gate canvas.fake-gl")')), '沒換成簡易版：' + JSON.stringify(s));
  await nav(p, 1, 2500);
  s = await st(p); assert(s.state === 'idle' && s.gateShown, '回首頁：' + JSON.stringify(s));
  const e = await problems(p); assert(!e.length, e.join(' | '));
  await p.close();
});
await check('WebGL 版 create() 丟錯：用簡易版，首頁照常', async () => {
  const p = await open(1280, 800, { url: '/', before: (q) => q.send('Page.addScriptToEvaluateOnNewDocument', { source: "Object.defineProperty(window,'HubGateGL',{configurable:false,get:function(){return {DUR:5.4,create:function(){throw new Error('boom')}}},set:function(){}})" }) });
  const s = await st(p);
  assert(s.mode === 'lite' && s.state === 'idle', JSON.stringify(s));
  await p.close();
});

await br.close(); srv.close();
for (const r of results) console.log(r.join('  '));
console.log(failures ? `${failures} FAIL` : 'ALL PASS'); process.exit(failures ? 1 : 0);
