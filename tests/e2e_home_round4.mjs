// 首頁第 4 輪回歸（b17 F1～F16）：每一項都是「修正拿掉就會失敗」的檢查。用法：node tests/e2e_home_round4.mjs
// HOME_ROOT=<另一份 repo> 可以拿同一支測試去跑別的版本（例如修正前的快照，確認每一項真的會失敗）；ONLY=F9,F7 只跑指定項目
import { startStaticServer, launchChrome } from './cdp_helper.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = process.env.HOME_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = []; let failures = 0;
async function check(tag, name, fn) {
  if (ONLY && !ONLY.includes(tag)) return;
  try { await fn(); results.push(['PASS', tag, name]); } catch (e) { failures++; results.push(['FAIL', tag, name, String(e.message || e).slice(0, 400)]); }
}
const assert = (ok, msg) => { if (!ok) throw new Error(msg); };
const srv = await startStaticServer(ROOT); const br = await launchChrome();
const touch = (p, type, pts) => p.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], i) => ({ x, y, id: i })) });
async function open(w, h, { mob = false, url = '/', dsf = 1, before = null, wait = 2500 } = {}) {
  const p = await br.newPage(); await p.setViewport(w, h, { mobile: mob, hasTouch: mob, deviceScaleFactor: dsf });
  if (before) await before(p);
  await p.goto(srv.baseUrl + url, { timeoutMs: 60000 }); await sleep(wait);
  return p;
}
const nav = async (p, i, ms = 3000) => { await p.evalJs(`document.querySelector('#depth button:nth-child(${i})').click()`); await sleep(ms); };
const STATE = `(function(){var f=document.getElementById('forest'),s=document.querySelector('.sched');return {sy:Math.round(scrollY),ih:innerHeight,cur:[...document.querySelectorAll('#depth button')].map(function(b){return b.getAttribute('aria-current')}).indexOf('true'),forestOp:+f.style.opacity,schedOp:s&&!s.hidden?+s.style.opacity:0,path:location.pathname,curtain:document.getElementById('curtain').classList.contains('on')}})()`;
// 共用的幾何工具（頁面內）
const GEO = `var R=function(e){var r=e.getBoundingClientRect();return [r.left,r.top,r.right,r.bottom]},X=function(a,b){return a[0]<b[2]-0.5&&b[0]<a[2]-0.5&&a[1]<b[3]-0.5&&b[1]<a[3]-0.5},IN=function(r){return r[0]>=-0.5&&r[1]>=-0.5&&r[2]<=innerWidth+0.5&&r[3]<=innerHeight+0.5},S=function(r){return '['+r.map(Math.round).join(',')+']'},shown=function(e){return e&&getComputedStyle(e).display!=='none'&&e.getClientRects().length>0};`;

// ---------- F9：森林不是目前這一層時，單元不能點 ----------
for (const [label, w, h, mob] of [['桌機 1440x900', 1440, 900, false], ['iPad 橫', 1180, 820, true], ['iPad 直', 820, 1180, true]]) {
  await check('F9', `[${label}] 首頁、考試排程：單元地標點不到，點了不會進單元`, async () => {
    for (const layer of [1, 3]) {
      const p = await open(w, h, { mob });
      if (layer === 3) await nav(p, 3, 2500);
      const st = await p.evalJs(`(function(){var f=document.getElementById('forest');return {inert:f.hasAttribute('inert'),spots:[...f.querySelectorAll('.spot .ico')].map(function(i){var r=i.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2,e=document.elementFromPoint(x,y);return {id:i.dataset.enter,x:x,y:y,inView:x>2&&y>2&&x<innerWidth-2&&y<innerHeight-2,forest:!!(e&&e.closest('#forest')),ui:!!(e&&e.closest('button,a,input,.sched,.hud'))}})}})()`);
      assert(st.inert, `第 ${layer} 層：#forest 沒有 inert`);
      const hit = st.spots.filter((s) => s.inView && s.forest);
      assert(!hit.length, `第 ${layer} 層：看不到森林時仍點得到單元 ` + hit.map((s) => s.id).join(','));
      const free = st.spots.filter((s) => s.inView && !s.ui); // 單元所在、上面沒有別的按鈕的位置：真的點下去
      assert(free.length, '沒有可測的位置');
      for (const s of layer === 1 ? free.slice(0, 1) : free) { await p.clickPoint(s.x, s.y, { useTouch: mob }); await sleep(250); }
      await sleep(1200);
      const a = await p.evalJs(STATE);
      assert(a.path === '/' && !a.curtain, `第 ${layer} 層：點了看不見的單元後 ` + JSON.stringify(a));
      await p.close();
    }
  });
}

// ---------- F7：Tab 不落在看不見的元素；三層都能用鍵盤到達與操作 ----------
const FOC = `(function(){var e=document.activeElement;if(!e||e===document.body)return null;var o=1,n;for(n=e;n&&n.nodeType===1;n=n.parentElement)o*=+getComputedStyle(n).opacity;var r=e.getBoundingClientRect();
  return {t:(e.getAttribute('aria-label')||e.innerText||e.id||e.className||e.tagName).replace(/\\s+/g,' ').slice(0,14),key:e.id||e.dataset.enter||e.dataset.find||(e.dataset.l?'nav'+e.dataset.l:'')||e.className,op:+o.toFixed(2),inView:r.width>0&&r.right>0&&r.bottom>0&&r.left<innerWidth&&r.top<innerHeight,inert:!!e.closest('[inert]')}})()`;
async function tabWalk(p) {
  const seq = [], bad = [];
  for (let i = 0, nul = 0; i < 80; i++) {
    await p.pressKey('Tab'); await sleep(50);
    const f = await p.evalJs(FOC); if (!f) { if (++nul > 1) break; continue; } // 走到文件尾端焦點會先回到 body 一次，再從頭繞（森林在 DOM 最前面）
    if (seq.length && f.key === seq[seq.length - 1].key) continue; // 日期欄裡年／月／日各停一次，算同一站
    if (seq.length > 2 && f.key === seq[0].key) break;
    seq.push(f); if (f.op < 0.5 || !f.inView || f.inert) bad.push(f.t + '(op' + f.op + ')');
  }
  return { keys: seq.map((f) => f.key), bad };
}
await check('F7', '鍵盤 Tab：三層都只停在看得到的元素，而且到得了該層的操作項', async () => {
  const p = await open(1440, 900);
  let r = await tabWalk(p);
  assert(!r.bad.length, '首頁有看不見的焦點：' + r.bad.join('、'));
  assert(r.keys.some((k) => /chip/.test(k)) && r.keys.includes('nav1') && r.keys.includes('login'), '首頁鍵盤到不了快捷鈕／導覽／登入：' + r.keys.join(','));
  // 用鍵盤換層：焦點在導覽「森林」上按 Enter
  await p.evalJs("document.querySelector('#depth button:nth-child(2)').focus()"); await p.pressKey('Enter'); await sleep(3000);
  assert((await p.evalJs(STATE)).cur === 1, '鍵盤按導覽沒有到森林');
  await p.evalJs('document.activeElement.blur()');
  r = await tabWalk(p);
  assert(!r.bad.length, '森林有看不見的焦點：' + r.bad.join('、'));
  for (const id of ['bone', 'repro', 'avian', 'neuro', 'muscle']) assert(r.keys.includes(id), '森林鍵盤到不了單元 ' + id + '：' + r.keys.join(','));
  await p.evalJs("document.querySelector('#depth button:nth-child(3)').focus()"); await p.pressKey('Enter'); await sleep(3000);
  await p.evalJs('document.activeElement.blur()');
  r = await tabWalk(p);
  assert(!r.bad.length, '考試排程有看不見的焦點：' + r.bad.join('、'));
  assert(r.keys.includes('d-bone') && r.keys.includes('d-avian'), '考試排程鍵盤到不了日期欄：' + r.keys.join(','));
  assert(!r.keys.some((k) => ['bone', 'repro', 'avian', 'neuro', 'muscle'].includes(k)), '考試排程還 Tab 得到森林裡的單元');
  // 森林：鍵盤聚焦單元按 Enter 進入
  await nav(p, 2);
  await p.evalJs("document.querySelector('#forest .ico[data-enter=repro]').focus()"); await p.pressKey('Enter'); await sleep(1500);
  assert(/\/repro\/$/.test(await p.evalJs('location.pathname')), '森林裡鍵盤 Enter 進不了單元');
  await p.close();
});
await check('F7', '首頁的快捷鈕「設定考試日期」：到了考試排程，焦點落在看得到的日期欄', async () => {
  const p = await open(1440, 900);
  await p.evalJs("document.querySelector('.chip[data-focus]').click()"); await sleep(3500);
  const f = await p.evalJs(FOC), s = await p.evalJs(STATE);
  assert(s.cur === 2 && f && /^d-/.test(f.key) && f.op > 0.9 && !f.inert, '焦點：' + JSON.stringify(f) + ' 狀態：' + JSON.stringify(s));
  await p.close();
});

// ---------- F1、F5、F6：導覽 ----------
await check('F1', '#l1 網址載入後，導覽按鈕照常換層', async () => {
  const p = await open(1440, 900, { url: '/#l1' });
  let s = await p.evalJs(STATE); assert(s.cur === 1 && s.forestOp === 1, '#l1 沒有開在森林：' + JSON.stringify(s));
  await nav(p, 3, 2500); s = await p.evalJs(STATE); assert(s.cur === 2 && s.schedOp === 1, '點考試排程沒反應：' + JSON.stringify(s));
  await nav(p, 1, 2500); s = await p.evalJs(STATE); assert(s.cur === 0 && s.forestOp === 0, '點首頁沒反應：' + JSON.stringify(s));
  await p.close();
  const q = await open(1440, 900, { url: '/#l0.5' }); // 小數：定格在兩層中間，按導覽後離開
  await nav(q, 3, 2500); s = await q.evalJs(STATE); assert(s.cur === 2 && s.schedOp === 1, '#l0.5 之後點考試排程沒反應：' + JSON.stringify(s));
  await q.close();
});
await check('F5', '第一頁點擊後（延遲中、滑行中）按導覽「考試排程」：以導覽為準', async () => {
  for (const wait of [150, 900]) {
    const p = await open(1440, 900);
    await p.clickPoint(300, 650); await sleep(wait);
    await nav(p, 3, 4000);
    const s = await p.evalJs(STATE);
    assert(s.cur === 2 && s.sy === 1800 && s.schedOp === 1, `點擊後 ${wait}ms 按導覽：` + JSON.stringify(s));
    await p.close();
  }
});
await check('F6', '旋轉／改視窗高度後仍停在原本那一層（不卡在兩層中間）', async () => {
  for (const [label, a, b, layer, mob] of [['iPad 直→橫（森林）', [820, 1180], [1180, 820], 2, true], ['iPad 橫→直（森林）', [1180, 820], [820, 1180], 2, true], ['桌機 900→600 高（考試排程）', [1440, 900], [1440, 600], 3, false], ['桌機 600→900 高（森林）', [1440, 600], [1440, 900], 2, false]]) {
    const p = await open(a[0], a[1], { mob });
    await nav(p, layer);
    await p.setViewport(b[0], b[1], { mobile: mob, hasTouch: mob }); await sleep(2000);
    const s = await p.evalJs(STATE);
    assert(s.cur === layer - 1 && s.sy === (layer - 1) * b[1] && (layer === 2 ? s.forestOp === 1 : s.schedOp === 1), label + '：' + JSON.stringify(s));
    if (layer === 2) assert(!(await p.evalJs("document.getElementById('forest').hasAttribute('inert')")), label + '：森林停好後還是 inert');
    await p.close();
  }
});

// ---------- F2、F3：考試日期壞值 ----------
await check('F2', 'hub_unit_exams_v1 不是物件（字串、數字、陣列）：當成沒填、自我修復，改日期不丟例外', async () => {
  const p = await open(1440, 900, { wait: 500 });
  for (const raw of ['"x"', '5', '[1,2]', 'true']) {
    await p.evalJs(`localStorage.setItem('hub_unit_exams_v1', ${JSON.stringify(raw)})`); p.clearTelemetry();
    await p.reload({ timeoutMs: 60000 }); await sleep(1200);
    const r = await p.evalJs(`(function(){var i=document.getElementById('d-repro');i.value='2031-01-20';i.dispatchEvent(new Event('change',{bubbles:true}));return {ls:localStorage.getItem('hub_unit_exams_v1'),out:document.getElementById('x-repro').textContent}})()`);
    const exc = p.getTelemetry().exceptions.map((e) => (e.text || '').split('\n')[0]);
    assert(!exc.length, raw + ' → 例外：' + exc.join(' | '));
    assert(r.ls === '{"repro":"2031-01-20"}' && /還有/.test(r.out), raw + ' → 沒存到日期：' + JSON.stringify(r));
  }
  await p.close();
});
await check('F3', '非法日期（亂寫、13 月、2 月 30 日、物件、注入字串）：當成沒填並從本機清掉；合法的過去／未來日期照舊', async () => {
  const p = await open(1440, 900, { wait: 500 });
  for (const bad of ['"abc"', '"2026-13-45"', '"2026-02-30"', '{"a":1}', '"\\"><img src=x onerror=window.__x=1>"', '20270101']) {
    await p.evalJs(`localStorage.setItem('hub_unit_exams_v1', ${JSON.stringify('{"bone":' + bad + ',"avian":"2031-03-04"}')})`);
    await p.reload({ timeoutMs: 60000 }); await sleep(1200);
    const r = await p.evalJs(`({val:document.getElementById('d-bone').value,out:document.getElementById('x-bone').textContent,ls:localStorage.getItem('hub_unit_exams_v1'),avian:document.getElementById('d-avian').value,xss:!!window.__x})`);
    assert(r.val === '' && !/已經過了|清除考試日期/.test(r.out) && /沒填也沒關係/.test(r.out), bad + ' → 畫面：' + JSON.stringify(r));
    assert(r.ls === '{"avian":"2031-03-04"}' && r.avian === '2031-03-04' && !r.xss, bad + ' → 沒有自我修復或誤刪合法的：' + JSON.stringify(r));
  }
  await p.evalJs(`localStorage.setItem('hub_unit_exams_v1', '{"bone":"2001-01-01"}')`); await p.reload({ timeoutMs: 60000 }); await sleep(1200);
  const past = await p.evalJs(`({val:document.getElementById('d-bone').value,out:document.getElementById('x-bone').textContent})`);
  assert(past.val === '2001-01-01' && /已經過了/.test(past.out), '合法的過去日期應該照實顯示：' + JSON.stringify(past));
  await p.close();
});

// ---------- F4：雲端服務載不到 ----------
const STUB = {
  'firebase-app.js': 'export function initializeApp(c){return {c:c}}',
  'firebase-auth.js': 'export function getAuth(){return {}}\nexport function onAuthStateChanged(a,cb){setTimeout(function(){cb(null)},0)}\nexport async function getRedirectResult(){return null}\nexport class GoogleAuthProvider{}\nexport async function signInWithPopup(){window.__signIn=(window.__signIn||0)+1}\nexport async function signInWithRedirect(){}\nexport async function signOut(){}',
  'firebase-firestore.js': 'export function getFirestore(){return {}}'
};
await check('F4', '雲端服務載不到：登入鈕明講連不到、進度只存本機；網路恢復後按一下（或 online 事件）就接上', async () => {
  const LOGIN = "({txt:document.getElementById('loginTxt').textContent,toast:document.getElementById('toast').textContent})";
  for (const how of ['click', 'online']) {
    let serve = false;
    const p = await open(1440, 900, { wait: 3000, before: async (q) => {
      await q.send('Fetch.enable', { patterns: [{ urlPattern: 'https://www.gstatic.com/firebasejs/*' }] });
      q.client.onSession(q.sessionId, (method, ev) => {
        if (method !== 'Fetch.requestPaused') return;
        const body = STUB[ev.request.url.split('/').pop().split('?')[0]];
        if (!serve || !body) q.send('Fetch.failRequest', { requestId: ev.requestId, errorReason: 'InternetDisconnected' }).catch(() => {});
        else q.send('Fetch.fulfillRequest', { requestId: ev.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'application/javascript' }, { name: 'Access-Control-Allow-Origin', value: '*' }], body: Buffer.from(body).toString('base64') }).catch(() => {});
      });
    } });
    let s = await p.evalJs(LOGIN);
    assert(/連不到雲端/.test(s.txt) && /目前連不到雲端服務，進度只存在這台裝置/.test(s.toast), '載不到時沒有明講：' + JSON.stringify(s));
    await p.evalJs("document.getElementById('login').click()"); await sleep(1500); s = await p.evalJs(LOGIN);
    assert(/連不到雲端/.test(s.txt) && /目前連不到雲端服務/.test(s.toast) && !/載入中/.test(s.toast), '還是連不到時按一下：' + JSON.stringify(s));
    serve = true; // 網路恢復
    if (how === 'click') await p.evalJs("document.getElementById('login').click()"); else await p.evalJs("window.dispatchEvent(new Event('online'))");
    await sleep(2000); s = await p.evalJs(LOGIN);
    assert(s.txt === '以 Google 登入' && /已連上雲端服務/.test(s.toast), `恢復後（${how}）沒有接上：` + JSON.stringify(s));
    await p.evalJs("document.getElementById('login').click()"); await sleep(500);
    assert((await p.evalJs('window.__signIn')) === 1, '接上後按登入沒有叫出登入');
    assert(!p.getTelemetry().exceptions.length, '例外：' + JSON.stringify(p.getTelemetry().exceptions).slice(0, 200));
    await p.close();
  }
});

// ---------- F11、F13、F13b、F12：各尺寸不重疊、不裁切 ----------
const SEED = `localStorage.setItem('VetBone2_v2', JSON.stringify({units:{a:{fsrs:{lastReview:Date.now()-3*864e5,due:Date.now()-1000,stability:1,difficulty:5,reps:1,lapses:0}}},savedAt:Date.now()}));localStorage.setItem('hub_last_unit','"bone"')`;
const HOME = `(function(){${GEO}var out=[],depth=R(document.getElementById('depth')),tools=R(document.getElementById('tools'));
  var items=[...document.querySelectorAll('.hello h1,.hello .chip,.hello .down')];
  items.forEach(function(c){var r=R(c),t=(c.innerText||'').replace(/\\s+/g,' ').slice(0,8);if(!IN(r))out.push(t+' 超出畫面 '+S(r));if(X(r,depth))out.push(t+' 被頁面導覽蓋住 '+S(r)+' vs '+S(depth));if(X(r,tools))out.push(t+' 疊到工具列')});
  [...document.querySelectorAll('.hello .chip')].forEach(function(c){var r=c.getBoundingClientRect();if(r.height<43.5)out.push('快捷鈕高度 '+r.height.toFixed(1)+' < 44')});
  // 果凍字實際有顏色的範圍（不是 canvas 的外框：外框下面有一段透明）
  var jb=null;[...document.querySelectorAll('.jwrap canvas')].forEach(function(cv){if(!cv.width)return;var d=cv.getContext('2d').getImageData(0,0,cv.width,cv.height).data,w=cv.width,h=cv.height,x0=w,x1=-1,y0=h,y1=-1;
    for(var y=0;y<h;y+=2)for(var x=0;x<w;x+=2)if(d[(y*w+x)*4+3]>40){if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y}
    if(x1<0)return;var r=cv.getBoundingClientRect(),b=[r.left+x0/w*r.width,r.top+y0/h*r.height,r.left+(x1+2)/w*r.width,r.top+(y1+2)/h*r.height];jb=jb?[Math.min(jb[0],b[0]),Math.min(jb[1],b[1]),Math.max(jb[2],b[2]),Math.max(jb[3],b[3])]:b});
  if(!jb)out.push('果凍字沒畫出來');else{if(!IN(jb))out.push('果凍字超出畫面 '+S(jb));if(X(jb,tools))out.push('果凍字疊到工具列 '+S(jb)+' vs '+S(tools));items.forEach(function(c){if(X(jb,R(c)))out.push('果凍字壓到「'+(c.innerText||'').slice(0,6)+'」 '+S(jb)+' vs '+S(R(c)))})}
  return {chips:document.querySelectorAll('.hello .chip').length,jellyH:jb?Math.round(jb[3]-jb[1]):0,problems:out}})()`;
const FOREST = `(function(){${GEO}var out=[],f=document.getElementById('forest'),hud=[['頁面導覽',document.getElementById('depth')],['工具列',document.getElementById('tools')],['站名',document.getElementById('brand')],['單元選單鈕',f.querySelector('.f-menu-btn')]].filter(function(h){return shown(h[1])});
  var b=document.getElementById('brand');if(shown(b)&&+getComputedStyle(b).opacity>0&&X(R(b),R(document.getElementById('tools'))))out.push('站名和工具列重疊 '+S(R(b))+' vs '+S(R(document.getElementById('tools'))));
  var spots=[...f.querySelectorAll('.spot')].map(function(s){var parts=[['圖示',s.querySelector('.ico')],['名稱',s.querySelector('.ico-cap b')]];var i=s.querySelector('.ico-cap i');if(shown(i)){var sp=[...i.querySelectorAll('span')].filter(shown);(sp.length?sp:[i]).forEach(function(e){parts.push(['副標',e])})}
    return {id:s.dataset.spot,parts:parts.map(function(q){return [q[0],R(q[1])]}),sub:shown(i)}});
  spots.forEach(function(s){s.parts.forEach(function(q){if(!IN(q[1]))out.push(s.id+' '+q[0]+'被畫面切掉 '+S(q[1]));hud.forEach(function(h){if(X(q[1],R(h[1])))out.push(s.id+' '+q[0]+'疊到'+h[0]+' '+S(q[1])+' vs '+S(R(h[1])))})});
    var ic=s.parts[0][1];if(ic[2]-ic[0]<44||ic[3]-ic[1]<44)out.push(s.id+' 圖示小於 44px')});
  for(var i=0;i<spots.length;i++)for(var j=i+1;j<spots.length;j++){if(X(spots[i].parts[0][1],spots[j].parts[0][1]))out.push(spots[i].id+' 和 '+spots[j].id+' 的圖示重疊');
    var a=spots[i].parts[0][1],c=spots[j].parts[0][1],gp=Math.max(Math.max(a[0],c[0])-Math.min(a[2],c[2]),Math.max(a[1],c[1])-Math.min(a[3],c[3]));if(gp<7.5)out.push(spots[i].id+'↔'+spots[j].id+' 圖示間距 '+gp.toFixed(1)+'px < 8'); // b20 N2
    spots[i].parts.slice(1).forEach(function(a){spots[j].parts.slice(1).forEach(function(c){if(X(a[1],c[1]))out.push(spots[i].id+' 和 '+spots[j].id+' 的文字重疊')})})}
  return {subs:spots.filter(function(s){return s.sub}).map(function(s){return s.id}),problems:out}})()`;
const GAPS = `(function(){${GEO}var out=[];[['#depth button','頁面導覽'],['#forest .f-menu button','單元選單']].forEach(function(q){var b=[...document.querySelectorAll(q[0])].filter(shown).map(R);for(var i=1;i<b.length;i++){var g=Math.max(b[i][0]-b[i-1][2],b[i][1]-b[i-1][3]);if(g<7.5)out.push(q[1]+'按鈕間距 '+g.toFixed(1)+'px')}});
  [...document.querySelectorAll('a,button,input')].filter(shown).forEach(function(e){if(getComputedStyle(e).touchAction!=='manipulation')out.push((e.id||e.className||e.tagName)+' touch-action:'+getComputedStyle(e).touchAction)});return out})()`;
for (const [label, w, h, mob] of [['320x480', 320, 480, true], ['360x640', 360, 640, true], ['390x844', 390, 844, true], ['844x390 手機橫放', 844, 390, true], ['820x1180 iPad 直', 820, 1180, true], ['720x450（桌機放大 200%）', 720, 450, false], ['1180x820 iPad 橫', 1180, 820, true], ['1024x1366 iPad Pro 12.9 直', 1024, 1366, true], ['1024x768 iPad 橫', 1024, 768, true], ['1440x900', 1440, 900, false]]) { // 1024 寬：b20 N4
  await check('F11', `[${label}] 首頁：快捷鈕、提示、果凍字互不重疊，不被導覽蓋住、不超出畫面`, async () => {
    const p = await open(w, h, { mob, wait: 300 });
    await p.evalJs(SEED); await p.reload({ timeoutMs: 60000 }); await sleep(2800);
    const r = await p.evalJs(HOME);
    assert(r.chips === 3, '應該有 3 個快捷鈕（最擠的情況），實際 ' + r.chips);
    assert(!r.problems.length, r.problems.join('；'));
    assert(r.jellyH >= 40, '果凍字太小：高 ' + r.jellyH + 'px');
    await p.close();
  });
  await check('F13', `[${label}] 森林：站名／工具列不重疊，五個單元的圖示、名稱、副標完整在畫面裡、互不重疊、不被導覽蓋住；考試排程面板不被蓋住；按鈕間距 ≥8px`, async () => {
    const p = await open(w, h, { mob });
    await nav(p, 2, 3500);
    const r = await p.evalJs(FOREST);
    assert(!r.problems.length, r.problems.join('；'));
    if (h >= 640) assert(r.subs.length === 5, '副標應該都顯示：' + r.subs.join(','));
    await p.evalJs("document.querySelector('#forest .f-menu-btn').click()"); await sleep(300);
    let g = await p.evalJs(GAPS); assert(!g.length, '森林：' + g.join('；'));
    await p.evalJs("document.querySelector('#forest .f-menu-btn').click()");
    await nav(p, 3, 2800);
    const s = await p.evalJs(`(function(){${GEO}var r=R(document.querySelector('.sched')),o=[];if(!IN(r))o.push('面板超出畫面 '+S(r));[['工具列','tools'],['頁面導覽','depth'],['站名','brand']].forEach(function(q){var e=document.getElementById(q[1]);if(shown(e)&&X(r,R(e)))o.push('面板和'+q[0]+'重疊 '+S(r)+' vs '+S(R(e)))});return o})()`);
    assert(!s.length, '考試排程：' + s.join('；'));
    g = await p.evalJs(GAPS); assert(!g.length, '考試排程：' + g.join('；'));
    await p.close();
  });
}

// ---------- F8：深色主題焦點框對比 ----------
await check('F8', '深色主題：三層的焦點框顏色對底色對比 ≥ 3:1', async () => {
  const p = await open(1440, 900, { before: (q) => q.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] }) });
  const CON = `(function(){function lum(c){var m=c.match(/[\\d.]+/g).map(Number),f=function(v){v/=255;return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4)};return 0.2126*f(m[0])+0.7152*f(m[1])+0.0722*f(m[2])}
    var b=document.querySelector('#depth button');b.focus();var oc=getComputedStyle(b).outlineColor;var d=document.createElement('div');d.style.cssText='color:var(--tint);background:var(--ground)';document.body.appendChild(d);var cs=getComputedStyle(d),bg=cs.backgroundColor,g=lum(bg),t=lum(cs.color),o=lum(oc);d.remove(); // 計算後樣式是活的：移除前先把底色字串存起來
    var k=function(a){return +((Math.max(a,g)+0.05)/(Math.min(a,g)+0.05)).toFixed(2)};return {tint:k(t),outline:k(o),ground:bg}})()`;
  for (const i of [1, 2, 3]) {
    await nav(p, i, 2300);
    const c = await p.evalJs(CON);
    assert(c.ground === 'rgb(15, 21, 20)' && c.tint >= 3 && c.outline >= 3, `第 ${i} 層對比不足：` + JSON.stringify(c));
  }
  await p.close();
});

// ---------- F10、F14：觸控 ----------
await check('F10', '兩指縮放被 touchcancel 打斷：圖層提示（will-change）馬上收掉', async () => {
  const p = await open(820, 1180, { mob: true }); await nav(p, 2, 3500);
  await touch(p, 'touchStart', [[370, 700], [450, 700]]); await touch(p, 'touchMove', [[330, 700], [490, 700]]);
  assert((await p.evalJs("document.querySelector('#forest .world').style.willChange")) === 'transform', '前提不成立：縮放中應該有 will-change');
  await touch(p, 'touchCancel', []); await sleep(300);
  assert((await p.evalJs("document.querySelector('#forest .world').style.willChange")) === '', 'touchcancel 後 will-change 還留著');
  await p.close();
});
await check('F14', '點兩下放大：兩下要在同一個位置；相距很遠的兩下（連點兩隻動物）不放大', async () => {
  const p = await open(820, 1180, { mob: true }); await nav(p, 2, 3500);
  const T = "document.querySelector('#forest .world').style.transform";
  const pts = await p.evalJs("(function(){var ok=function(x,y){var e=document.elementFromPoint(x,y);return e&&e.closest('#forest')&&!e.closest('.spot,.f-menu,.f-menu-btn,.f-reset')};var a=null,b=null;for(var y=250;y<1000&&!(a&&b);y+=40){if(!a&&ok(150,y))a=[150,y];if(!b&&ok(743,y))b=[743,y]}return [a,b]})()");
  assert(pts[0] && pts[1], '找不到兩個空位');
  await touch(p, 'touchStart', [pts[0]]); await touch(p, 'touchEnd', []); await sleep(60);
  await touch(p, 'touchStart', [pts[1]]); await touch(p, 'touchEnd', []); await sleep(1200);
  assert((await p.evalJs(T)) === '', '相距 ' + Math.round(Math.hypot(pts[0][0] - pts[1][0], pts[0][1] - pts[1][1])) + 'px 的兩下被當成點兩下：' + (await p.evalJs(T)));
  await sleep(400);
  await touch(p, 'touchStart', [pts[0]]); await touch(p, 'touchEnd', []); await sleep(60);
  await touch(p, 'touchStart', [[pts[0][0] + 6, pts[0][1] + 4]]); await touch(p, 'touchEnd', []); await sleep(1200);
  assert(/scale\(2/.test(await p.evalJs(T)), '同一個位置點兩下沒有放大：' + (await p.evalJs(T)));
  await p.close();
});

// ---------- F15、F16：效能（次數，不看時間；容器是軟體算圖） ----------
const HOOK = `(function(){window.__ft=[];window.__fb=[];var f=CanvasRenderingContext2D.prototype.fillText;CanvasRenderingContext2D.prototype.fillText=function(){var n=performance.now(),t=window.__ft;if(!t.length||n-t[t.length-1]>120)window.__fb.push({t:Math.round(n),font:document.fonts.check('700 100px Fredoka')});t.push(n);return f.apply(this,arguments)};window.__raf=0;(function l(){window.__raf++;requestAnimationFrame(l)})()})()`;
await check('F15', '果凍字每次載入只畫一遍；尺寸沒變的 resize 不重畫', async () => {
  const p = await open(1180, 820, { mob: true, dsf: 2, wait: 4000, before: (q) => q.send('Page.addScriptToEvaluateOnNewDocument', { source: HOOK }) });
  const r = await p.evalJs("({n:window.__ft.length,b:window.__fb})");
  // 只畫一批；唯一允許的第二批：字型過了 1.2 秒（hub.js FONT_WAIT）還沒到，先用替代字型畫、字型到了再畫正式的（容器 4 核同時跑多個 Chrome 時偶爾發生）
  const late = r.b.length === 2 && !r.b[0].font && r.b[0].t >= 1200 && r.b[1].font;
  assert((r.b.length === 1 || late) && r.n > 100, '果凍字畫了 ' + r.b.length + ' 批（fillText ' + r.n + ' 次）：' + JSON.stringify(r.b));
  console.log('  F15 量測：' + r.b.length + ' 批 ' + JSON.stringify(r.b) + '，fillText ' + r.n + ' 次');
  await p.evalJs("window.dispatchEvent(new Event('resize'))"); await sleep(600);
  assert((await p.evalJs('window.__ft.length')) === r.n, '尺寸沒變卻重畫了');
  assert((await p.evalJs("[...document.querySelectorAll('.jwrap canvas')].every(function(c){return c.width>50})")), '有字母沒畫出來');
  await p.close();
});
await check('F16', '滑鼠在森林移動：每一格的樣式重算次數接近 1（不因為「先寫再讀」多算一次）', async () => {
  const p = await open(1440, 900, { before: async (q) => { await q.send('Performance.enable'); await q.send('Page.addScriptToEvaluateOnNewDocument', { source: HOOK }); } });
  await nav(p, 2, 4000);
  const m = async () => { const o = {}; (await p.send('Performance.getMetrics')).metrics.forEach((x) => { o[x.name] = x.value; }); return o; };
  const m0 = await m(), f0 = await p.evalJs('window.__raf');
  for (let i = 0; i < 150; i++) { await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 720 + 500 * Math.cos(i / 15), y: 500 + 250 * Math.sin(i / 9) }); await sleep(16); }
  const m1 = await m(), f1 = await p.evalJs('window.__raf'), per = (m1.RecalcStyleCount - m0.RecalcStyleCount) / (f1 - f0);
  console.log('  F16 量測（軟體算圖）：每格樣式重算 ' + per.toFixed(2) + ' 次（' + (m1.RecalcStyleCount - m0.RecalcStyleCount) + ' 次／' + (f1 - f0) + ' 格）');
  assert(f1 - f0 > 30 && per < 1.35, '每格樣式重算 ' + per.toFixed(2) + ' 次（' + (m1.RecalcStyleCount - m0.RecalcStyleCount) + ' 次／' + (f1 - f0) + ' 格）');
  assert((await p.evalJs("document.querySelectorAll('#forest .critter.react').length + [...document.querySelectorAll('#forest .critter')].filter(function(e){return e.style.getPropertyValue('--face')}).length")) > 0, '動物沒有對游標反應');
  await p.close();
});

// ---------- CSP ----------
await check('CSP', '首頁有 CSP：三層走一遍、換主題、按登入 0 個違規；inline script 會被擋', async () => {
  const p = await open(1440, 900, { before: (q) => q.send('Page.addScriptToEvaluateOnNewDocument', { source: "window.__csp=[];document.addEventListener('securitypolicyviolation',function(e){window.__csp.push(e.violatedDirective+' '+e.blockedURI)})" }) });
  const meta = await p.evalJs("(document.querySelector('meta[http-equiv=Content-Security-Policy]')||{content:''}).content");
  assert(/default-src 'self'/.test(meta) && /script-src 'self' https:\/\/www\.gstatic\.com\/firebasejs\//.test(meta) && !/script-src[^;]*unsafe-inline/.test(meta) && /object-src 'none'/.test(meta), 'CSP meta 不對：' + meta.slice(0, 160));
  await nav(p, 2); await nav(p, 3, 2500); await p.evalJs("document.getElementById('theme').click();document.getElementById('login').click()"); await nav(p, 1, 2500);
  const v = await p.evalJs('window.__csp'); assert(!v.length, 'CSP 違規：' + v.join(' | '));
  assert(await p.evalJs("getComputedStyle(document.body).fontFamily.length>0&&document.querySelectorAll('#forest .spot').length===5"), '頁面沒有正常畫出來');
  assert(!(await p.evalJs("[...document.scripts].some(function(s){return !s.src})")), '首頁有 inline script，CSP 要加它的雜湊');
  await p.evalJs("(function(){var s=document.createElement('script');s.textContent='window.__inl=1';document.head.appendChild(s)})()"); await sleep(200);
  const a = await p.evalJs('({inl:!!window.__inl,n:window.__csp.length})'); assert(!a.inl && a.n === 1, 'inline script 沒被擋：' + JSON.stringify(a));
  // 和單元頁（a_sync4 定的最終字串）一字不差，只差首頁沒有 inline script、不需要那一個 sha256
  const unit = (fs.readFileSync(path.join(ROOT, 'bone/index.html'), 'utf8').match(/http-equiv="Content-Security-Policy" content="([^"]*)"/) || [])[1] || '';
  assert(unit && meta === unit.replace(/'sha256-[^']*' /, ''), '首頁 CSP 和單元頁不一致：\n首頁 ' + meta + '\n單元 ' + unit);
  await p.close();
});
await check('CSP', '離線（網路整個斷掉）時按登入：明講連不到雲端，0 個 CSP 違規、0 個例外；online 事件重試也不出錯（接回成功見 F4，用替身 SDK）', async () => {
  const p = await open(1440, 900, { wait: 9500, before: (q) => q.send('Page.addScriptToEvaluateOnNewDocument', { source: "window.__csp=[];document.addEventListener('securitypolicyviolation',function(e){window.__csp.push(e.violatedDirective+' '+e.blockedURI)})" }) });
  const LOGIN = "({txt:document.getElementById('loginTxt').textContent,toast:document.getElementById('toast').textContent,csp:window.__csp})";
  let s = await p.evalJs(LOGIN);
  assert(/連不到雲端/.test(s.txt), '容器連不到 gstatic，8 秒後應該顯示連不到：' + JSON.stringify(s));
  await p.send('Network.enable'); await p.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  for (let i = 0; i < 2; i++) { await p.evalJs("document.getElementById('login').click()"); await sleep(1500); }
  s = await p.evalJs(LOGIN);
  assert(/連不到雲端/.test(s.txt) && /目前連不到雲端服務，進度只存在這台裝置/.test(s.toast) && !s.csp.length, '離線按登入：' + JSON.stringify(s));
  await p.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await p.evalJs("window.dispatchEvent(new Event('online'))"); await sleep(1500);
  s = await p.evalJs(LOGIN);
  assert(!s.csp.length, 'CSP 違規：' + s.csp.join(' | '));
  const exc = p.getTelemetry().exceptions.map((e) => (e.text || '').split('\n')[0]);
  assert(!exc.length, '例外：' + exc.join(' | '));
  await p.close();
});

// ---------- 卡片的已學／到期與計畫同一個範圍（a_sync4 給 a_home：hub.js 26、29 行改用 M.scope；b15 N15-03、N15-04）＋量詞「個」（b17 F17） ----------
await check('SCOPE', '圖上沒有框的構造（neuro lentiform-nucleus）不算已學／到期；管理員校正補框後算回來；快捷鈕量詞「個」', async () => {
  const card = `(function(){var r=document.getElementById('d-neuro').closest('.srow');return {facts:r.querySelector('.facts').textContent.replace(/\\s+/g,' '),chip:(document.querySelector('.chip[data-open=review]')||{}).textContent||''}})()`;
  const f = (k) => `${k}:{fsrs:{lastReview:Date.now()-3*864e5,due:Date.now()-1000,stability:1,difficulty:5,reps:1,lapses:0}}`;
  const p = await open(1440, 900, { wait: 500 });
  await p.evalJs(`localStorage.clear();localStorage.setItem('VetNeuro3_v1', JSON.stringify({units:{${f("'lentiform-nucleus'")},${f("'cerebellum'")}},savedAt:Date.now()}))`);
  await p.reload({ timeoutMs: 60000 }); await sleep(1500);
  const T = await p.evalJs(`HUB_UNITS.filter(function(u){return u.id==='neuro'})[0].total`); // 神經資料改版時 total 會變，不寫死
  let r = await p.evalJs(card);
  assert(new RegExp('已學 1 / ' + T + '(?!\\d)').test(r.facts) && /今天到期 1/.test(r.facts), '沒有框的構造被算成已學／到期：' + JSON.stringify(r));
  assert(/今天到期 1 個，從/.test(r.chip), '快捷鈕量詞：' + JSON.stringify(r.chip));
  await p.evalJs(`localStorage.setItem('hub_fix_neuro', JSON.stringify({'n1.png':[{u:'lentiform-nucleus',x:1,y:1,w:2,h:2}]}))`);
  await p.reload({ timeoutMs: 60000 }); await sleep(1500);
  r = await p.evalJs(card);
  assert(new RegExp('已學 2 / ' + (T + 1) + '(?!\\d)').test(r.facts) && /今天到期 2/.test(r.facts), '補框後沒有算回來：' + JSON.stringify(r));
  await p.evalJs('localStorage.clear()'); await p.close();
});

// ---------- 死碼（b17 ponytail 清單）----------
await check('DEAD', '死碼已拿掉：forest.js 的 hide/tip/measure、hub.js 的 PAL/page()/空殼 keydown、index.html 的 #glow／scroll-snap／藏身處樣式', async () => {
  const src = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
  const forest = src('shared/forest.js'), hub = src('shared/hub.js'), html = src('index.html');
  for (const w of ['hideNow', 'function hide(', 'function tip(', 'setInterval(tip', 'function measure(', 'centers', 'hovered', 'timers[', 'cool[']) assert(!forest.includes(w), 'forest.js 還有 ' + w);
  for (const w of ['var PAL', 'function page(', 'pageLock', 'panelLock', 'lastT', 'lastD', 'Math.round(offsetX) + 11']) assert(!hub.includes(w), 'hub.js 還有 ' + w);
  assert(!/addEventListener\('keydown'/.test(hub), 'hub.js 還有 keydown 監聽'); const bld = hub.slice(hub.indexOf('function build()'), hub.indexOf("layers.push({ name: '首頁'")); assert(bld && (bld.match(/hero = \[\]/g) || []).length === 1, 'build() 裡的 hero = [] 不只一處');
  for (const w of ['glow', 'scroll-snap', ':not(.open)', '.near', '.tip', 'glint', 'ping', 'guiding', '.away']) assert(!html.includes(w), 'index.html 還有 ' + w);
  // b20：藏身按鈕（spot 一律 open，永遠 display:none）、[data-spot-open] 分支、內嵌 --px／--gd、hint[1]、神經 how-draw 的 transition（從不播）
  for (const w of ['hide-btn', 'data-spot-open', 'spotOpen', 'lastPtr', '--px:', '--gd', 'hint[']) assert(!forest.includes(w), 'forest.js 還有 ' + w);
  for (const w of ['hide-btn', 'transition:stroke-dashoffset']) assert(!html.includes(w), 'index.html 還有 ' + w);
});

// ---------- b20 第 5 輪 ----------
// N1：寬 ≥900 時首頁與考試排程整層乘 ref 縮小；觸控時按鈕、日期欄、清除、舊版連結縮完仍 ≥44px
const TOUCH44 = `(function(){return [...document.querySelectorAll('.el:not([hidden]) .chip,.el:not([hidden]) .exam input,.el:not([hidden]) .exam .clear,.el:not([hidden]) .ghost')].filter(function(e){return e.getClientRects().length&&+e.closest('.el').style.opacity>0.9}).map(function(e){var r=e.getBoundingClientRect();return {t:(e.id||e.innerText||'').replace(/\\s+/g,'').slice(0,8),w:+r.width.toFixed(1),h:+r.height.toFixed(1)}})})()`;
// 鏡頭停好（該層 opacity 1、transform 連兩次一樣）才量：機器忙的時候鏡頭還在滑，量到的是縮放途中的大小
async function settled(p, sel) {
  let last = '';
  for (let i = 0; i < 40; i++) {
    const t = await p.evalJs(`(function(){var e=document.querySelector(${JSON.stringify(sel)}),o=e&&e.closest('.el');return o&&o.style.opacity==='1'?o.style.transform:''})()`);
    if (t && t === last) break; last = t; await sleep(250);
  }
  return p.evalJs(TOUCH44);
}
for (const [label, w, h] of [['iPad 橫 1180x820', 1180, 820], ['iPad Pro 12.9 直 1024x1366', 1024, 1366], ['iPad 橫 1024x768', 1024, 768], ['iPad mini 橫 1133x744', 1133, 744]]) {
  await check('N1', `[${label}] 觸控：首頁快捷鈕、考試排程日期欄／清除／舊版連結縮小後仍 ≥44px`, async () => {
    const p = await open(w, h, { mob: true, wait: 300 });
    await p.evalJs(SEED + `;localStorage.setItem('hub_unit_exams_v1','{"bone":"2031-01-20"}')`); await p.reload({ timeoutMs: 60000 }); await sleep(2800);
    const home = await settled(p, '.chip');
    await nav(p, 3, 1500);
    const sched = await settled(p, '#d-bone'), all = home.concat(sched);
    assert(home.length >= 3 && sched.some((e) => e.t === 'd-bone') && sched.some((e) => /清除/.test(e.t)) && sched.some((e) => /舊版/.test(e.t)), '沒量到該量的元素：' + JSON.stringify(all));
    const small = all.filter((e) => e.w < 44 || e.h < 44);
    assert(!small.length, '小於 44px：' + JSON.stringify(small));
    await p.close();
  });
}
// N3：單元選單用鍵盤選單元，選單收起來後焦點落在那個單元的圖示上（不是 body）
await check('N3', '鍵盤：單元選單選單元按 Enter，焦點移到該單元圖示；上鎖的單元也一樣', async () => {
  for (const [url, id] of [['/', 'bone'], ['/?lock=1', 'neuro']]) {
    const p = await open(1440, 900, { url, before: url === '/' ? null : (q) => q.send('Page.addScriptToEvaluateOnNewDocument', { source: "window.HUB_FORCE_LOCK = ['neuro'];" }) }); await nav(p, 2, 3500); // 清單已空：本機模擬時指定鎖神經
    if (url !== '/') assert(await p.evalJs("window.hubLocked('neuro') && document.querySelector('[data-spot=neuro]').classList.contains('locked')"), '神經沒有上鎖，這一項沒驗到上鎖單元');
    await p.evalJs("document.querySelector('#forest .f-menu-btn').focus()"); await p.pressKey('Enter'); await sleep(300);
    await p.evalJs(`document.querySelector('#forest [data-find=${id}]').focus()`); await p.pressKey('Enter'); await sleep(600);
    const a = await p.evalJs("(function(){var e=document.activeElement;return {tag:e.tagName,enter:e.dataset&&e.dataset.enter||'',menu:document.getElementById('fMenu').hidden}})()");
    assert(a.menu && a.enter === id, url + ' 選 ' + id + ' 後焦點：' + JSON.stringify(a));
    await p.pressKey('Tab'); await sleep(100);
    assert((await p.evalJs("!!document.activeElement.closest('#forest .spot,#forest .f-menu-btn,#depth,#tools,#login')")), url + ' 下一個 Tab 沒有從森林接著走');
    await p.close();
  }
});
// N5：重新 mount（hub.js rebuildKeepScroll：登入後雲端同步有變動）後動物照常反應、放大狀態不殘留
const REMOUNT = `HubForest.mount(HUB_UNITS.map(function(u){return Object.assign({},u,{sum:{learned:0,total:u.total||1,due:0,mastered:0,last:0}})}),function(){});0`;
await check('N5', '森林重新 mount 後：游標掃過動物照樣反應；放大中重 mount 後縮放狀態歸零，下一次兩指不會跳回原本的倍率', async () => {
  const p = await open(1440, 900); await nav(p, 2, 4000);
  const sweep = async () => { // 游標掃過畫面中段一排，數有幾隻在反應
    for (let i = 0; i <= 36; i++) { await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 40 + i * 38, y: 520 + 120 * Math.sin(i / 3) }); await sleep(25); }
    await sleep(80); return p.evalJs("document.querySelectorAll('#forest .critter.react').length");
  };
  const n0 = await sweep(); assert(n0 > 0, '前提不成立：重新 mount 前動物就沒有反應'); // 先掃一次：動物位置已經量好、存起來了
  await sleep(2600); await p.evalJs(REMOUNT); await sleep(500);
  const n = await sweep();
  assert(n > 0, '重新 mount 後動物沒有反應（' + n + ' 隻；mount 前 ' + n0 + ' 隻）');
  await p.close();
  const q = await open(1180, 820, { mob: true }); await nav(q, 2, 4000);
  await touch(q, 'touchStart', [[500, 400], [600, 400]]); for (let i = 1; i <= 10; i++) { await touch(q, 'touchMove', [[500 - i * 15, 400], [600 + i * 15, 400]]); await sleep(16); } await touch(q, 'touchEnd', []); await sleep(400);
  const Z = "({t:document.querySelector('#forest .world').style.transform,zoomed:document.getElementById('forest').classList.contains('zoomed'),reset:!document.querySelector('#forest .f-reset').hidden})";
  assert(/scale\(3/.test((await q.evalJs(Z)).t), '前提不成立：兩指沒有放大');
  await q.evalJs(REMOUNT); await sleep(400);
  const z1 = await q.evalJs(Z);
  assert(!z1.zoomed && !z1.reset && z1.t === '', '重 mount 後縮放狀態殘留：' + JSON.stringify(z1));
  await touch(q, 'touchStart', [[500, 400], [600, 400]]); await touch(q, 'touchMove', [[499, 400], [601, 400]]); await touch(q, 'touchEnd', []); await sleep(300);
  const z2 = await q.evalJs(Z);
  assert(!/scale\((2|3)/.test(z2.t), '幾乎沒動的兩指跳回舊倍率：' + z2.t);
  await q.close();
});
// DEAD（b20）：神經的「畫出來」進場動畫真的會播（原本用 transition，spot 一建立就是 .open，從來不播）
await check('DEAD', '進森林時五個單元的進場動畫都會播，神經是線條畫出來（draw）', async () => {
  const p = await open(1440, 900); await nav(p, 2, 1500);
  const names = await p.evalJs("[...new Set(document.getAnimations().filter(function(a){var t=a.effect&&a.effect.target;return t&&t.closest&&t.closest('#forest .spot')&&a.playState==='running'}).map(function(a){return a.effect.target.closest('.spot').dataset.spot+':'+a.animationName}))]");
  for (const k of ['neuro:draw', 'repro:grow', 'avian:flutter', 'muscle:gallop']) assert(names.includes(k), '沒有播 ' + k + '：' + names.join(','));
  await p.close();
});

// ---------- N6（b20 變異 M10、M19、M20 存活：補測試） ----------
const SDK_OUT = { ...STUB };
const SDK_IN = {
  'firebase-app.js': STUB['firebase-app.js'],
  'firebase-auth.js': 'export function getAuth(){return {}}\nexport function onAuthStateChanged(a,cb){setTimeout(function(){cb({uid:"U1",displayName:"甲"})},0)}\nexport async function getRedirectResult(){return null}\nexport class GoogleAuthProvider{}\nexport async function signInWithPopup(){}\nexport async function signInWithRedirect(){}\nexport async function signOut(){}',
  'firebase-firestore.js': 'export function getFirestore(){return {}}\nexport function doc(D){return {path:[].slice.call(arguments,1).join("/")}}\nexport function serverTimestamp(){return 0}\nexport async function getDoc(r){var d=(window.__cloud||{})[r.path];return {exists:function(){return !!d},data:function(){return d}}}\nexport async function setDoc(r,data){(window.__puts=window.__puts||[]).push([r.path,data.examDate])}'
};
// 替身 SDK：hold＝請求先卡住不回（存進 q.__held），之後 release() 才用 body 回應
async function fakeSdk(q, sdk, hold = false) {
  q.__held = [];
  await q.send('Fetch.enable', { patterns: [{ urlPattern: 'https://www.gstatic.com/firebasejs/*' }] });
  const reply = (ev) => q.send('Fetch.fulfillRequest', { requestId: ev.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'application/javascript' }, { name: 'Access-Control-Allow-Origin', value: '*' }], body: Buffer.from(sdk[ev.request.url.split('/').pop().split('?')[0]] || '').toString('base64') }).catch(() => {});
  q.client.onSession(q.sessionId, (method, ev) => { if (method === 'Fetch.requestPaused') { if (hold) q.__held.push(ev); else reply(ev); } });
  q.release = () => { hold = false; q.__held.splice(0).forEach(reply); };
}
await check('N6', 'SDK 請求卡住不回應：載入中按登入說「載入中」；8 秒後明講連不到；之後終於載到了自動接上', async () => {
  const LOGIN = "({txt:document.getElementById('loginTxt').textContent,toast:document.getElementById('toast').textContent})";
  const p = await open(1440, 900, { wait: 3000, before: (q) => fakeSdk(q, SDK_OUT, true) });
  await p.evalJs("document.getElementById('login').click()"); await sleep(300);
  let s = await p.evalJs(LOGIN);
  assert(p.__held.length > 0 && /載入中/.test(s.toast) && !/連不到/.test(s.txt), '卡住 3 秒時：' + JSON.stringify(s) + ' 卡住的請求 ' + p.__held.length);
  await sleep(6200); s = await p.evalJs(LOGIN);
  assert(/連不到雲端/.test(s.txt) && /目前連不到雲端服務/.test(s.toast), '卡住超過 8 秒還沒明講連不到：' + JSON.stringify(s));
  p.release(); await sleep(1500); s = await p.evalJs(LOGIN);
  assert(s.txt === '以 Google 登入', '晚到的 SDK 沒有接上：' + JSON.stringify(s));
  assert(!p.getTelemetry().exceptions.length, '例外：' + JSON.stringify(p.getTelemetry().exceptions).slice(0, 200));
  await p.close();
});
await check('N6', '?at= 夜晚的森林：焦點框改亮色，對夜空每一段底色對比 ≥ 3:1（淺色、深色主題）', async () => {
  for (const theme of ['light', 'dark']) {
    const p = await open(1440, 900, { url: '/?at=2026-12-09T23:00:00%2B08:00', before: (q) => q.send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('hub_theme','"${theme}"')` }) });
    await nav(p, 2, 3500);
    const r = await p.evalJs(`(function(){var lum=function(c){var m=c.match(/[\\d.]+/g).map(Number),f=function(v){v/=255;return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4)};return 0.2126*f(m[0])+0.7152*f(m[1])+0.0722*f(m[2])};
      var sky=getComputedStyle(document.querySelector('#forest .sky.night')).backgroundImage.match(/rgb\\([^)]*\\)/g),out=[];
      [document.querySelector('#forest .ico[data-enter=bone]'),document.querySelector('#forest .f-menu-btn'),document.querySelector('#depth button')].forEach(function(e){e.focus();var oc=getComputedStyle(e).outlineColor,o=lum(oc);
        sky.forEach(function(b){var g=lum(b),k=(Math.max(o,g)+0.05)/(Math.min(o,g)+0.05);if(k<3)out.push((e.dataset.enter||e.className||e.innerText).slice(0,10)+' '+oc+' 對 '+b+' '+k.toFixed(2))})});
      return {night:document.getElementById('forest').classList.contains('is-night'),fv:document.activeElement.matches(':focus-visible'),stops:sky.length,out:out}})()`);
    assert(r.night && r.fv && r.stops >= 4, theme + ' 前提不成立：' + JSON.stringify(r));
    assert(!r.out.length, theme + ' 焦點框對比不足：' + r.out.join('；'));
    await p.close();
  }
});
await check('N6', '雲端回傳壞的考試日期（2 月 30 日、注入字串）：不覆蓋本機、把本機的補回雲端；合法的日期照常同步', async () => {
  const cloud = { 'users/U1/progress/bone': { examDate: '2026-02-30' }, 'users/U1/progress/repro': { examDate: '"><img src=x onerror=window.__x=1>' }, 'users/U1/progress/avian': { examDate: '2031-05-06' } };
  const p = await open(1440, 900, { wait: 3000, before: async (q) => {
    await q.send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__cloud=${JSON.stringify(cloud)};if(!sessionStorage.getItem('seeded')){sessionStorage.setItem('seeded','1');localStorage.setItem('hub_owner_uid','"U1"');localStorage.setItem('hub_unit_exams_v1','{"bone":"2031-01-20","repro":"2031-02-02"}')}` });
    await fakeSdk(q, SDK_IN);
  } });
  const r = await p.evalJs("({ls:JSON.parse(localStorage.getItem('hub_unit_exams_v1')),bone:document.getElementById('d-bone').value,repro:document.getElementById('d-repro').value,avian:document.getElementById('d-avian').value,puts:(window.__puts||[]).filter(function(x){return /progress/.test(x[0])}),xss:!!window.__x,login:document.getElementById('loginTxt').textContent})");
  assert(/甲/.test(r.login), '前提不成立：替身帳號沒有登入：' + JSON.stringify(r));
  assert(r.ls.bone === '2031-01-20' && r.ls.repro === '2031-02-02' && r.bone === '2031-01-20' && r.repro === '2031-02-02' && !r.xss, '壞日期蓋掉了本機：' + JSON.stringify(r));
  assert(r.ls.avian === '2031-05-06' && r.avian === '2031-05-06', '合法的雲端日期沒有同步下來：' + JSON.stringify(r));
  const put = Object.fromEntries(r.puts.map((x) => [x[0].split('/').pop(), x[1]]));
  assert(put.bone === '2031-01-20' && put.repro === '2031-02-02', '沒有把本機的日期補回雲端：' + JSON.stringify(r.puts));
  assert(!p.getTelemetry().exceptions.length, '例外：' + JSON.stringify(p.getTelemetry().exceptions).slice(0, 200));
  await p.close();
});

await br.close(); srv.close();
for (const r of results) console.log(r.join('  '));
console.log(failures ? `${failures} FAIL / ${results.length}` : `ALL PASS (${results.length})`); process.exit(failures ? 1 : 0);
