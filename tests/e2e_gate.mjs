// 首頁石牆開場（shared/gate.js）：
// 影片版（2026-12-18 起的預設）：閒置時靜態圖蓋滿畫面、四邊不露空白（五種長寬比）、#gateBtn 對到 HubGate.layout() 的掌印方框且方框符合「蓋滿」的算法、
// 點掌印 → 影片真的出畫面才疊上來 → 播完全白 → 森林、#flash 退到 0、播放中再點＝跳過、play() 被拒或一直沒有畫面也在 2.5 秒內走到森林、
// 轉向（橫↔直）閒置時換成另一支、回首頁靜態圖回來且影片回到 0、影片在頁面 CSP 下載得到、減少動態直接到森林（閒置的牆用靜態圖）。
// 簡易版（?gate=lite，只在本機認）：版面、播放、跳過、鍵盤、導覽取消、#unit-<id>、?gatet=、快捷鈕。全部檢查 console 錯誤與 CSP 違規。
// 用法：node tests/e2e_gate.mjs [--shots 目錄]（截圖：影片版五種尺寸的閒置畫面、1280×800 與 390×844 播到第 2 秒）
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

// 容器連不到 gstatic／Firebase：這些網路錯誤不算
const NOISE = /gstatic|googleapis|firebase|Failed to load resource|ERR_|net::/i;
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

// 版面：掌印按鈕對齊 HubGate.layout()（簡易版＝HubPaw.layout，另外比對）、≥44px；快捷鈕觸控時 ≥44px（滑鼠時寬 ≥900 會整層縮小，同 index.html --tr）；提示字與快捷鈕在畫面裡、不碰掌印與牆門（掌印正下方到地面線）、不碰導覽與工具列；字的對比
const LAYOUT = `(function(){var R=function(e){var r=e.getBoundingClientRect();return [r.left,r.top,r.right,r.bottom]},X=function(a,b){return a[0]<b[2]-0.5&&b[0]<a[2]-0.5&&a[1]<b[3]-0.5&&b[1]<a[3]-0.5},
  IN=function(r){return r[0]>=-0.5&&r[1]>=-0.5&&r[2]<=innerWidth+0.5&&r[3]<=innerHeight+0.5},S=function(r){return '['+r.map(Math.round).join(',')+']'};
  function lum(c){var m=c.match(/[\\d.]+/g).map(Number),f=function(v){v/=255;return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4)};return 0.2126*f(m[0])+0.7152*f(m[1])+0.0722*f(m[2])}
  function ratio(a,b){var x=lum(a),y=lum(b);return (Math.max(x,y)+0.05)/(Math.min(x,y)+0.05)}
  var out=[],L=HubGate.layout(),btn=document.getElementById('gateBtn'),b=R(btn),paw=[L.x,L.y,L.x+L.w,L.y+L.h],door=[L.x,L.y+L.h,L.x+L.w,Math.min(innerHeight,L.floorY)];
  if(Math.abs(b[0]-paw[0])>1.5||Math.abs(b[1]-paw[1])>1.5||Math.abs(b[2]-paw[2])>1.5||Math.abs(b[3]-paw[3])>1.5)out.push('掌印按鈕 '+S(b)+' 不在 HubGate.layout '+S(paw));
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
  var coarse=matchMedia('(any-pointer:coarse)').matches;chips.forEach(function(c){var r=c.getBoundingClientRect();if(r.height<(coarse?43.5:36))out.push('快捷鈕高度 '+r.height.toFixed(1)+(coarse?' < 44（觸控）':' < 36'))});
  var wall='rgb(59, 57, 53)',hc=ratio(getComputedStyle(hint).color,wall);if(hc<4.5)out.push('提示字對比 '+hc.toFixed(2));
  chips.forEach(function(c){var k=ratio(getComputedStyle(c).color,'rgb(26, 25, 24)');if(k<4.5)out.push('快捷鈕字對比 '+k.toFixed(2))});
  var P=HubPaw.layout(innerWidth,innerHeight),lite=Math.abs(P.x-L.x)<0.5&&Math.abs(P.y-L.y)<0.5&&Math.abs(P.s-L.w)<0.5&&Math.abs(P.floorY-L.floorY)<0.5;
  return {problems:out,lite:lite,chips:chips.length,label:btn.getAttribute('aria-label'),testid:btn.dataset.testid,area:+area.toFixed(3),hintShown:getComputedStyle(hint).display!=='none'&&+getComputedStyle(hint.closest('.el')).opacity>0.9}})()`;

for (const [label, w, h, mob] of [['簡易版 桌機 1280x800', 1280, 800, false], ['簡易版 iPad 直 820x1180', 820, 1180, true], ['簡易版 手機 390x844', 390, 844, true]]) {
  let p = null;
  await check(`[${label}] 閒置石牆：簡易版、掌印按鈕對齊 HubGate.layout（＝HubPaw.layout）、≥44px、有 aria-label；提示字與快捷鈕看得到、不壓到掌印／牆門／導覽，≥44px、對比 ≥4.5`, async () => {
    p = await open(w, h, { mob });
    const s = await st(p);
    assert(s.mode === 'lite' && s.state === 'idle' && s.cur === 0 && s.gateShown && s.onGate && s.flash === 0, '初始狀態：' + JSON.stringify(s));
    const r = await p.evalJs(LAYOUT);
    assert(r.label === '點一下掌印，走進森林' && r.testid === 'gate-paw', 'aria-label／testid：' + JSON.stringify(r));
    assert(r.chips === 3 && r.hintShown, '快捷鈕 ' + r.chips + ' 個、提示字 ' + r.hintShown);
    assert(!r.problems.length, r.problems.join('；'));
    assert(r.area > 0.08 && r.area < 0.2, '掌印面積比例 ' + r.area);
    assert(r.lite, '簡易版的 HubGate.layout() 應該等於 HubPaw.layout');
  });
  if (!p) continue;
  await check(`[${label}] 點掌印：播放中（提示字、快捷鈕淡掉且 inert）→ 全白 → 落在森林（白幕退掉、石牆藏起來）`, async () => {
    await p.evalJs('HubGate.seek(1)'); await sleep(100); await p.evalJs('HubGate.reset()');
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

await check('[簡易版] 播放中再點一下（牆上任何地方）＝跳過，馬上全白、到森林', async () => {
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
await check('[簡易版] 鍵盤：焦點在掌印按鈕按 Enter 開始；播放中按 Esc 跳過', async () => {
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
await check('[簡易版] 石牆上直接按導覽「森林」：不播開場、不閃白，照常滑到森林', async () => {
  const p = await open(1280, 800);
  await p.evalJs("window.__fmax=0;(function l(){window.__fmax=Math.max(window.__fmax,+getComputedStyle(document.getElementById('flash')).opacity);requestAnimationFrame(l)})()");
  await nav(p, 2, 2500);
  const s = await st(p);
  assert(inForest(s) && s.state === 'idle' && (await p.evalJs('window.__fmax')) === 0, JSON.stringify(s));
  await p.close();
});
await check('[簡易版] 播放中按導覽「考試排程」：取消開場，不留白幕，以導覽為準', async () => {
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
await check('[簡易版] #unit-repro：直接停在森林（不經過石牆）', async () => {
  const p = await open(1280, 800, { url: '/?gate=lite#unit-repro', wait: 2000 });
  const s = await st(p);
  assert(inForest(s) && s.state === 'idle', JSON.stringify(s));
  await p.close();
});
await check('[簡易版] ?gatet=1：掌印定格在上色、趾墊點亮的樣子（截圖用）', async () => {
  const p = await open(1280, 800, { url: '/?gate=lite&gatet=1' });
  const r = await p.evalJs("({pad:document.querySelector('.gate-lite').classList.contains('pad-on'),toes:document.querySelectorAll('.gp-face .gp-flame.on').length})");
  assert(r.pad && r.toes === 4, JSON.stringify(r));
  await p.close();
});
await check('減少動態（prefers-reduced-motion）：閒置的牆是靜態圖、按鈕對到它；點掌印直接到森林，不閃白、沒有影片', async () => {
  const p = await open(1280, 800, { url: '/', before: (q) => q.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] }) });
  await p.evalJs("window.__fmax=0;(function l(){window.__fmax=Math.max(window.__fmax,+getComputedStyle(document.getElementById('flash')).opacity);requestAnimationFrame(l)})()");
  assert((await st(p)).mode === 'lite', '減少動態應該用簡易版');
  const pv = await p.evalJs("(function(){var i=document.querySelector('#gate .gate-poster'),l=document.querySelector('.gate-lite');return {poster:!!i&&i.naturalWidth>0&&getComputedStyle(i).opacity==='1',lite:l&&getComputedStyle(l).visibility,video:!!document.querySelector('#gate video')}})()");
  assert(pv.poster && pv.lite === 'hidden' && !pv.video, '減少動態的閒置牆應該是靜態圖（沒有影片）：' + JSON.stringify(pv));
  const pr = await p.evalJs(LAYOUT); assert(!pr.problems.length && !pr.lite, '減少動態時按鈕要對到靜態圖：' + pr.problems.join('；'));
  const [x, y] = await pawCenter(p);
  await p.clickPoint(x, y); await sleep(1200);
  const s = await st(p);
  assert(s.cur === 1 && s.sy === s.ih && !s.forestInert && (await p.evalJs('window.__fmax')) === 0 && s.state === 'idle', JSON.stringify(s));
  await p.close();
});
await check('[簡易版] 快捷鈕「繼續上次」（data-go）照常進單元', async () => {
  const p = await open(1280, 800);
  const id = await p.evalJs("document.querySelector('.chip[data-go][data-open=home]').dataset.go");
  await p.clickSelector('.chip[data-go][data-open=home]'); await sleep(1500);
  const s = await p.evalJs('location.pathname');
  assert(s === '/' + id + '/', '沒有進單元：' + s);
  await p.close();
});
// ---------- 影片版（預設） ----------
// 測試自己再算一次「蓋滿」：倍率 max(寬比, 高比)，掌印中心對水平正中、高度 47%，夾住不露邊。數字要和 shared/gate.js 的 SRC、scripts/make_gate_media.sh 一致
const SRCS = { l: { w: 1600, h: 900, cx: 800, cy: 423, box: 450, floor: 756 }, p: { w: 900, h: 1600, cx: 450, cy: 752, box: 450, floor: 1085 } };
function coverFit(W, H) {
  const o = W >= H ? 'l' : 'p', S = SRCS[o], s = Math.max(W / S.w, H / S.h), dw = S.w * s, dh = S.h * s;
  const left = Math.min(0, Math.max(W - dw, W / 2 - S.cx * s)), top = Math.min(0, Math.max(H - dh, H * 0.47 - S.cy * s));
  const b = S.box * s, cx = left + S.cx * s, cy = top + S.cy * s;
  return { o, left, top, w: dw, h: dh, paw: { x: cx - b / 2, y: cy - b / 2, w: b, h: b, floorY: top + S.floor * s } };
}
const VID = `(function(){var v=document.querySelector('#gate video'),i=document.querySelector('#gate .gate-poster'),w=document.querySelector('#gate > .gate-white'),R=function(e){var r=e.getBoundingClientRect();return {x:r.left,y:r.top,w:r.width,h:r.height}};
  return {mode:HubGate.mode,state:HubGate.state,poster:i?{r:R(i),src:i.getAttribute('src'),nw:i.naturalWidth,nh:i.naturalHeight,op:+getComputedStyle(i).opacity}:null,
    video:v?{r:R(v),src:v.currentSrc||v.getAttribute('src')||'',on:v.classList.contains('on'),op:+getComputedStyle(v).opacity,t:v.currentTime,paused:v.paused,rs:v.readyState,err:v.error&&v.error.code,muted:v.muted,controls:v.controls,
      inline:v.hasAttribute('playsinline'),pip:v.hasAttribute('disablepictureinpicture'),hidden:v.getAttribute('aria-hidden'),tab:v.tabIndex}:null,
    white:w?+getComputedStyle(w).opacity:null,L:HubGate.layout(),btn:R(document.getElementById('gateBtn')),W:innerWidth,H:innerHeight}})()`;
const vs = (p) => p.evalJs(VID);
async function waitPoster(p, ms = 8000) { const t0 = Date.now(); let v; while (Date.now() - t0 < ms) { v = await vs(p); if (v.poster && v.poster.nw > 0 && v.poster.op === 1) return v; await sleep(60); } throw new Error('靜態圖沒出來：' + JSON.stringify(v)); }
const near = (a, b, tol = 1.5) => Math.abs(a - b) <= tol;
const covers = (r, W, H) => r.x <= 0.5 && r.y <= 0.5 && r.x + r.w >= W - 0.5 && r.y + r.h >= H - 0.5;
// 播放中每一格記錄：影片疊上來的那一刻 currentTime 多少、全白那一刻白光層與影片的狀態
const REC = `window.__rec={onAt:null,whiteAt:null,maxT:0,t0:performance.now()};(function l(){var v=document.querySelector('#gate video'),w=document.querySelector('#gate > .gate-white'),r=window.__rec;
  if(v){if(r.onAt===null&&v.classList.contains('on'))r.onAt={t:v.currentTime,ms:performance.now()-r.t0};r.maxT=Math.max(r.maxT,v.currentTime)}
  if(r.whiteAt===null&&HubGate.state==='white'){r.whiteAt={ms:performance.now()-r.t0,t:v?v.currentTime:-1,dur:v?v.duration:-1,white:w?+getComputedStyle(w).opacity:-1};return}
  requestAnimationFrame(l)})();
  new MutationObserver(function(){var v=document.querySelector('#gate video'),r=window.__rec;if(r.onAt===null&&v.classList.contains('on'))r.onAt={t:v.currentTime,ms:performance.now()-r.t0,mo:1}}).observe(document.querySelector('#gate video'),{attributes:true,attributeFilter:['class']});`;

const VIEWS = [['桌機 1280x800', 1280, 800, false, 'desktop-1280x800'], ['iPad 直 820x1180', 820, 1180, true, 'ipad-820x1180'], ['手機 390x844', 390, 844, true, 'phone-390x844'],
  ['平板橫 4:3 1024x768', 1024, 768, true, 'tablet-1024x768'], ['超寬 2000x700', 2000, 700, false, 'wide-2000x700']];
for (const [label, w, h, mob, tag] of VIEWS) {
  await check(`[影片版 ${label}] 閒置：靜態圖蓋滿畫面不露邊、影片同位置但透明；HubGate.layout() 符合蓋滿算法、#gateBtn 對齊；提示字與快捷鈕不壓到掌印／牆門／導覽；影片在 CSP 下載得到`, async () => {
    const p = await open(w, h, { mob, url: '/' });
    const v = await waitPoster(p), f = coverFit(w, h);
    assert(v.mode === 'video' && v.state === 'idle', '模式／狀態：' + v.mode + ' ' + v.state);
    assert(v.poster.src.indexOf('media/gate/gate-' + f.o + '.jpg?v=') === 0 && v.poster.nw === SRCS[f.o].w && v.poster.nh === SRCS[f.o].h, '靜態圖選錯：' + JSON.stringify(v.poster));
    assert(covers(v.poster.r, w, h), '靜態圖沒蓋滿：' + JSON.stringify(v.poster.r));
    assert(near(v.poster.r.x, f.left) && near(v.poster.r.y, f.top) && near(v.poster.r.w, f.w) && near(v.poster.r.h, f.h), '靜態圖位置 ' + JSON.stringify(v.poster.r) + ' ≠ 蓋滿 ' + JSON.stringify(f));
    assert(near(v.video.r.x, v.poster.r.x, 0.5) && near(v.video.r.y, v.poster.r.y, 0.5) && near(v.video.r.w, v.poster.r.w, 0.5) && near(v.video.r.h, v.poster.r.h, 0.5), '影片和靜態圖位置不同：' + JSON.stringify(v.video.r));
    assert(!v.video.on && v.video.op === 0 && v.white === 0, '閒置時影片或白光看得到：' + JSON.stringify(v.video));
    assert(v.video.muted && !v.video.controls && v.video.inline && v.video.pip && v.video.hidden === 'true' && v.video.tab === -1, '影片屬性：' + JSON.stringify(v.video));
    const L = v.L, P = f.paw;
    assert(near(L.x, P.x, 0.5) && near(L.y, P.y, 0.5) && near(L.w, P.w, 0.5) && near(L.h, P.h, 0.5) && near(L.floorY, P.floorY, 0.5) && near(L.cx, L.x + L.w / 2, 0.01) && near(L.s, L.w, 0.01), 'HubGate.layout() ' + JSON.stringify(L) + ' ≠ 蓋滿算出的 ' + JSON.stringify(P));
    if (near(f.top, h * 0.47 - SRCS[f.o].cy * (f.w / SRCS[f.o].w), 0.5) && near(f.left, w / 2 - SRCS[f.o].cx * (f.w / SRCS[f.o].w), 0.5)) assert(near(L.x + L.w / 2, w / 2) && near(L.y + L.h / 2, h * 0.47), '沒夾住時掌印中心應在 (50%, 47%)');
    assert(near(v.btn.x, L.x) && near(v.btn.y, L.y) && near(v.btn.w, L.w) && near(v.btn.h, L.h), '#gateBtn ' + JSON.stringify(v.btn) + ' 不在掌印方框 ' + JSON.stringify(L));
    const r = await p.evalJs(LAYOUT);
    assert(!r.problems.length, r.problems.join('；'));
    assert(r.chips === 3 && r.hintShown, '快捷鈕 ' + r.chips + ' 個、提示字 ' + r.hintShown);
    const t0 = Date.now(); let rs = 0; while (Date.now() - t0 < 8000) { rs = (await vs(p)).video.rs; if (rs >= 3) break; await sleep(100); }
    assert(rs >= 3, '影片沒預先載入（readyState ' + rs + '）');
    await shot(p, 'idle-' + tag);
    const e = await problems(p); assert(!e.length, e.join(' | ').slice(0, 400));
    await p.close();
  });
}

for (const [label, w, h, mob, tag] of [VIEWS[0], VIEWS[2]]) {
  await check(`[影片版 ${label}] ?gatet=2：影片定格在第 2 秒（截圖用），位置和靜態圖一樣`, async () => {
    const p = await open(w, h, { mob, url: '/?gatet=2', wait: 2500 });
    let v; const t0 = Date.now(); while (Date.now() - t0 < 8000) { v = await vs(p); if (v.video.on && v.video.op === 1) break; await sleep(80); }
    assert(v.video.on && near(v.video.t, 2, 0.05) && v.video.paused && covers(v.video.r, w, h), '定格：' + JSON.stringify(v.video));
    await sleep(300); await shot(p, 'play-t2-' + tag);
    await p.close();
  });
}

await check('[影片版 1280x800] 點掌印：影片出畫面才疊上來（currentTime>0）、時間往前走、播完全白（不是白光收尾）→ 森林、#flash 退到 0；回首頁靜態圖回來、影片回到 0', async () => {
  const p = await open(1280, 800, { url: '/' });
  await waitPoster(p); await sleep(500);
  await p.evalJs(REC);
  const [x, y] = await pawCenter(p);
  await p.clickPoint(x, y); await sleep(80);
  let s = await st(p);
  assert(s.state === 'playing' && s.playing, '點了沒開始：' + JSON.stringify(s));
  await sleep(700);
  const a = await vs(p); await sleep(400); const b = await vs(p);
  assert(!a.video.paused && a.video.on && b.video.t > a.video.t + 0.2, '影片沒在播：' + a.video.t + ' → ' + b.video.t);
  s = await waitState(p, (q) => q.state === 'white', 9000);
  const rec = await p.evalJs('window.__rec');
  assert(rec.onAt && rec.onAt.t > 0, '影片在出畫面之前就疊上來了：' + JSON.stringify(rec.onAt));
  assert(rec.whiteAt && rec.whiteAt.white === 0 && rec.whiteAt.t >= rec.whiteAt.dur - 0.3, '不是播完才全白：' + JSON.stringify(rec.whiteAt));
  assert(rec.whiteAt.ms > 4500 && rec.whiteAt.ms < 8000, '播放時間不對：' + JSON.stringify(rec.whiteAt));
  s = await waitState(p, inForest, 3000); await sleep(1600); s = await st(p);
  assert(inForest(s) && s.flash === 0 && !s.onGate && !s.playing, '到森林後：' + JSON.stringify(s));
  assert((await vs(p)).video.paused, '到森林後影片還在播');
  await nav(p, 1, 2500);
  s = await st(p); const v = await vs(p);
  assert(s.cur === 0 && s.state === 'idle' && s.gateShown && s.onGate, '回首頁：' + JSON.stringify(s));
  assert(v.poster.op === 1 && !v.video.on && v.video.op === 0 && v.video.t === 0 && v.video.paused && v.white === 0, '回首頁影片沒重設：' + JSON.stringify(v.video));
  const lp = (await p.evalJs(LAYOUT)).problems; assert(!lp.length, '回來後版面跑掉：' + lp.join('；'));
  const e = await problems(p); assert(!e.length, e.join(' | ').slice(0, 400));
  await p.close();
});
await check('[影片版 390x844 觸控] 點掌印播到全白 → 森林', async () => {
  const p = await open(390, 844, { mob: true, url: '/' });
  await waitPoster(p); await sleep(500);
  const [x, y] = await pawCenter(p);
  await p.clickPoint(x, y, { useTouch: true }); await sleep(1000);
  const v = await vs(p);
  assert(v.state === 'playing' && v.video.on && v.video.t > 0 && v.video.src.indexOf('gate-p.mp4') > 0, '沒在播直的那支：' + JSON.stringify(v.video));
  await waitState(p, (q) => q.state === 'white', 9000); const s = await waitState(p, inForest, 3000);
  assert(inForest(s), JSON.stringify(s));
  const e = await problems(p); assert(!e.length, e.join(' | ').slice(0, 400));
  await p.close();
});
await check('[影片版] 播放中再點一下＝跳過：白光 0.25 秒蓋上、影片暫停、到森林；鍵盤 Enter 開始、Esc 跳過', async () => {
  const p = await open(1280, 800, { url: '/' });
  await waitPoster(p); await sleep(500);
  const [x, y] = await pawCenter(p);
  await p.clickPoint(x, y); await sleep(900);
  assert((await st(p)).state === 'playing', '沒開始');
  const t0 = Date.now();
  await p.clickPoint(120, 420);
  await waitState(p, (q) => q.state === 'white', 1500);
  const dt = Date.now() - t0;
  assert(dt < 900, '跳過太慢：' + dt + 'ms');
  await sleep(1600); assert(inForest(await st(p)), '跳過後沒到森林：' + JSON.stringify(await st(p)));
  await nav(p, 1, 2500);
  await p.evalJs("document.getElementById('gateBtn').focus()");
  await p.pressKey('Enter'); await sleep(300);
  assert((await st(p)).state === 'playing', 'Enter 沒開始');
  await p.pressKey('Escape');
  await waitState(p, (q) => q.state === 'white', 1500);
  await sleep(1600); assert(inForest(await st(p)), JSON.stringify(await st(p)));
  const e = await problems(p); assert(!e.length, e.join(' | ').slice(0, 400));
  await p.close();
});
for (const [label, stub] of [
  ['play() 被拒絕', "HTMLMediaElement.prototype.play=function(){return Promise.reject(new DOMException('測試：不准播','NotAllowedError'))}"],
  ['一直沒有畫面（卡住）', "HTMLMediaElement.prototype.play=function(){return Promise.resolve()}"],
]) {
  await check(`[影片版] ${label}：白光收尾，2.5 秒內全白、走到森林`, async () => {
    const p = await open(1280, 800, { url: '/', before: (q) => q.send('Page.addScriptToEvaluateOnNewDocument', { source: stub }) });
    await waitPoster(p);
    const [x, y] = await pawCenter(p);
    const t0 = Date.now();
    await p.clickPoint(x, y); await sleep(60);
    assert((await st(p)).state === 'playing', '沒開始');
    await waitState(p, (q) => q.state === 'white', 2600);
    const dt = Date.now() - t0;
    assert(dt <= 2500, '太慢才全白：' + dt + 'ms');
    const s = await waitState(p, inForest, 3000);
    assert(inForest(s), JSON.stringify(s));
    const v = await vs(p); assert(!v.video.on, '影片不該疊上來');
    await nav(p, 1, 2500);
    const b = await vs(p); assert(b.state === 'idle' && b.white === 0 && b.poster.op === 1, '回首頁：' + JSON.stringify(b));
    const e = await problems(p); assert(!e.length, e.join(' | ').slice(0, 400));
    await p.close();
  });
}
await check('[影片版] 閒置時轉向（1280x800 → 390x844）：換成直的靜態圖與影片，照樣蓋滿、按鈕對齊；播放中轉向則繼續播原本那支', async () => {
  const p = await open(1280, 800, { url: '/' });
  await waitPoster(p);
  await p.setViewport(390, 844, { mobile: true, hasTouch: true }); await sleep(400);
  let v = await waitPoster(p);
  assert(v.poster.src.indexOf('gate-p.jpg') > 0 && v.video.src.indexOf('gate-p.mp4') > 0 && covers(v.poster.r, 390, 844), '沒換成直的：' + JSON.stringify(v));
  const f = coverFit(390, 844); assert(near(v.L.x, f.paw.x, 0.5) && near(v.L.y, f.paw.y, 0.5), 'layout 沒跟著換');
  await sleep(300); v = await vs(p); assert(near(v.btn.x, v.L.x) && near(v.btn.y, v.L.y) && near(v.btn.w, v.L.w), '#gateBtn 沒跟著換：' + JSON.stringify(v.btn));
  await sleep(1500);
  const [x, y] = await pawCenter(p);
  await p.clickPoint(x, y, { useTouch: true }); await sleep(900);
  await p.setViewport(1280, 800); await sleep(400);
  v = await vs(p);
  assert(v.state === 'playing' && v.video.src.indexOf('gate-p.mp4') > 0 && covers(v.video.r, 1280, 800) && !v.video.paused, '播放中轉向：' + JSON.stringify(v.video));
  await p.pressKey('Escape'); await waitState(p, inForest, 4000);
  await nav(p, 1, 2500);
  v = await waitPoster(p);
  assert(v.poster.src.indexOf('gate-l.jpg') > 0 && v.video.src.indexOf('gate-l.mp4') > 0, '回到閒置後應換回橫的：' + JSON.stringify(v.poster.src));
  const e = await problems(p); assert(!e.length, e.join(' | ').slice(0, 400));
  await p.close();
});
await check('[影片版] 靜態圖載不到：改用簡易版，首頁照常、點了到森林', async () => {
  const p = await open(1280, 800, { url: '/', before: async (q) => { await q.send('Network.setBlockedURLs', { urls: ['*gate-l.jpg*', '*gate-p.jpg*'] }); } });
  await sleep(500);
  const s = await st(p);
  assert(s.mode === 'lite' && s.state === 'idle' && !(await p.evalJs("!!document.querySelector('#gate video,#gate .gate-poster')")), JSON.stringify(s));
  const r = await p.evalJs(LAYOUT); assert(!r.problems.length && r.lite, '改用簡易版後版面：' + r.problems.join('；'));
  const [x, y] = await pawCenter(p);
  await p.clickPoint(x, y); await waitState(p, inForest, 4000);
  await p.close();
});
await br.close(); srv.close();
for (const r of results) console.log(r.join('  '));
console.log(failures ? `${failures} FAIL` : 'ALL PASS'); process.exit(failures ? 1 : 0);
