// 整合站 E2E：首頁（桌機、iPad 直向觸控）＋每個已組裝的單元頁。用法：node tests/e2e_hub.mjs [--shots]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startStaticServer, launchChrome } from './cdp_helper.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = process.argv.includes('--shots');
const shotDir = path.join(ROOT, 'tests', 'screenshots'); fs.mkdirSync(shotDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = []; let failures = 0;
async function check(name, fn) { try { await fn(); results.push(['PASS', name]); } catch (e) { failures++; results.push(['FAIL', name, String(e.message || e).slice(0, 300)]); } }
const assert = (ok, msg) => { if (!ok) throw new Error(msg); };
const SIMPLIFIED = /[体阴输肾产发经类图错题练习医兽动鸟猪猫马鸡与这们说时后会对过还没进开关见问记边复颅]/;
const REG = JSON.parse(fs.readFileSync(path.join(ROOT, 'shared', 'units.js'), 'utf8').split('=', 2)[1].trim().replace(/;$/, ''));
const READY = REG.filter((u) => u.ready);

const srv = await startStaticServer(ROOT);
const br = await launchChrome();
async function page(w, h, touch) { const p = await br.newPage(); await p.setViewport(w, h, { mobile: touch && w < 1024, hasTouch: touch }); return p; }
const ev = (p, fn, ...a) => p.evalFn(fn, ...a);
const errs = (p) => { const t = p.getTelemetry(); return [...t.consoleErrors.map((e) => e.text), ...t.exceptions.map((e) => e.text || JSON.stringify(e)), ...t.localHttpErrors.map((e) => e.status + ' ' + e.url)].filter((x) => !/firebase|gstatic|googleapis|fonts/i.test(x)); };
const smallTargets = () => {
  const out = [];
  for (const el of document.querySelectorAll('button, a[href], input, select')) {
    const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
    if (!r.width || !r.height || cs.visibility === 'hidden' || +cs.opacity === 0 || el.closest('[hidden],dialog:not([open])')) continue;
    if (r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) continue;
    if (cs.pointerEvents === 'none' || el.closest('.el') && getComputedStyle(el.closest('.el')).pointerEvents === 'none') continue;
    if (r.width < 43.5 || r.height < 43.5) out.push((el.id || el.className || el.tagName) + ' ' + (el.textContent || '').trim().slice(0, 14) + ` ${r.width.toFixed(0)}x${r.height.toFixed(0)}`);
  }
  return out;
};

for (const [label, w, h, touch] of [['desktop', 1440, 900, false], ['ipad-portrait', 820, 1180, true]]) {
  const p = await page(w, h, touch);
  await check(`[${label}] 首頁載入、果凍字畫好、沒有錯誤`, async () => {
    await p.goto(srv.baseUrl + '/'); await sleep(1500);
    const s = await ev(p, () => ({ cv: [...document.querySelectorAll('.jwrap canvas')].map((c) => c.width), layers: document.querySelectorAll('#depth button').length, text: document.body.innerText }));
    assert(s.cv.length === 5 && s.cv.every((x) => x > 40), '果凍字 canvas 沒畫出來（每個字母一張）：' + s.cv);
    const sp = await ev(p, () => { const c = document.getElementById('splash'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 400) if (d[i] > 20) n++; return [c.width, n]; });
    assert(sp[0] > 100 && sp[1] > 50, '背景潑漆沒畫出來：' + sp);
    assert(s.layers === 3, '深度導覽層數不對：' + s.layers); // 首頁＋森林＋進度與考試日期
    assert(!SIMPLIFIED.test(s.text), '首頁出現簡體字');
    const e = errs(p); assert(!e.length, e.join(' | '));
    if (SHOTS) await p.captureScreenshot(path.join(shotDir, `hub-${label}-0.png`));
  });
  await check(`[${label}] 首頁可點元件都 ≥ 44px、沒有橫向捲動`, async () => {
    // 開場鏡頭由遠拉近時按鈕會先小一點；機器忙時拉近較慢，等它停下來再量（最多 6 秒）
    let s = await ev(p, smallTargets);
    for (let i = 0; i < 12 && s.length; i++) { await sleep(500); s = await ev(p, smallTargets); }
    assert(!s.length, s.join('; '));
    const ox = await ev(p, () => document.documentElement.scrollWidth - innerWidth); assert(ox <= 0, '橫向溢出 ' + ox);
  });
  for (let i = 0; i < REG.length; i++) {
    await check(`[${label}] 森林裡用選單找「${REG[i].name}」：聚焦後圖標出現且在畫面內`, async () => {
      await ev(p, () => scrollTo(0, innerHeight)); await sleep(1300);
      await ev(p, () => { const m = document.querySelector('#forest .f-menu'); if (m.hidden) document.querySelector('#forest .f-menu-btn').click(); });
      await sleep(200);
      await ev(p, (id) => document.querySelector('#forest [data-find="' + id + '"]').click(), REG[i].id); await sleep(3400);
      const s = await ev(p, (id) => ({ cur: [...document.querySelectorAll('#depth button')].findIndex((b) => b.getAttribute('aria-current') === 'true'),
        open: document.querySelector('[data-spot="' + id + '"]').classList.contains('open'),
        box: (() => { const r = document.querySelector('[data-spot="' + id + '"] .ico').getBoundingClientRect(); return [r.left, r.right, r.top, r.bottom]; })() }), REG[i].id);
      assert(s.cur === 1, '導覽停在 ' + s.cur);
      assert(s.open, '圖標沒有出現');
      assert(s.box[0] > -5 && s.box[1] < w + 5 && s.box[2] > -5 && s.box[3] < h + 5, '圖標不在畫面內：' + JSON.stringify(s.box));
      const st = await ev(p, smallTargets); assert(!st.length, st.join('; '));
      if (SHOTS) await p.captureScreenshot(path.join(shotDir, `hub-${label}-${i + 1}.png`));
      await ev(p, () => { const r = document.querySelector('#forest .f-reset'); if (!r.hidden) r.click(); }); await sleep(1200);
    });
  }
  await p.close();
}

// 首頁互動：分頁式捲動、靠近冒出（含聚焦縮回後）、夜晚單元色螢光、平板先聚焦再進入
{
  const p = await page(1440, 900, false);
  const mouse = (x, y) => p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  const spotC = (id) => ev(p, (i) => { const r = document.querySelector('[data-spot="' + i + '"]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, id);
  const isOpen = (id) => ev(p, (i) => document.querySelector('[data-spot="' + i + '"]').classList.contains('open'), id);
  await check('[desktop] 滾輪一次只跳一頁：觸控板慣性的一串 wheel 不會連跳兩頁', async () => {
    await p.goto(srv.baseUrl + '/?at=2026-11-30T23:00:00%2B08:00'); await sleep(1500);
    for (let i = 0; i < 40; i++) { await p.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 700, y: 450, deltaX: 0, deltaY: 60 - i }); await sleep(25); }
    await sleep(1400);
    const pg = await ev(p, () => Math.round(scrollY / innerHeight)); assert(pg === 1, '停在第 ' + pg + ' 頁');
    await sleep(700); // 慣性停了之後的下一次滑動（由小變大）要能換頁；滑鼠滾輪單格也要能換頁
    for (const dy of [3, 12, 30, 55, 60, 50, 35, 20, 10]) { await p.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 700, y: 450, deltaX: 0, deltaY: dy }); await sleep(16); }
    await sleep(1400);
    let pg2 = await ev(p, () => Math.round(scrollY / innerHeight)); assert(pg2 === 2, '第二次滑動停在第 ' + pg2 + ' 頁');
    // 機器忙時，第二次滑動的慣性尾巴可能晚到、把進度面板捲下去一點（那是合理行為）；這裡測的是「面板在頂端時」滾輪一格往上
    await ev(p, () => { document.querySelector('.sched').scrollTop = 0; }); await sleep(1200);
    await p.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 700, y: 450, deltaX: 0, deltaY: -100 }); await sleep(1400);
    pg2 = await ev(p, () => Math.round(scrollY / innerHeight)); assert(pg2 === 1, '滾輪一格往上停在第 ' + pg2 + ' 頁');
  });
  await check('[desktop] 禽類、骨骼：滑鼠靠近會冒出、離開會躲回（聚焦再縮回之後也一樣）', async () => {
    await ev(p, () => scrollTo(0, innerHeight)); await sleep(1500);
    for (const round of [0, 1]) {
      if (round) { await ev(p, () => HubForest.find('neuro')); await sleep(2400); await ev(p, () => document.querySelector('#forest .f-reset').click()); await sleep(1500); }
      for (const id of ['avian', 'bone']) {
        await mouse(700, 120); await sleep(300);
        // 像真人一樣持續移動：每次重量位置再靠近（機器忙時縮回動畫可能還沒結束），最多等 3 秒
        let ok = false;
        for (let k = 0; k < 15 && !ok; k++) { const c = await spotC(id); await mouse(c[0] - 20 + (k % 2) * 40, c[1]); await sleep(200); ok = await isOpen(id); }
        assert(ok, `第 ${round + 1} 次 ${id} 靠近沒有冒出`);
        await mouse(700, 120);
        let gone = false; for (let k = 0; k < 15 && !gone; k++) { await sleep(200); gone = !(await isOpen(id)); }
        assert(gone, `第 ${round + 1} 次 ${id} 離開沒有躲回`);
      }
    }
  });
  await check('[desktop] 進度面板往上甩到頂，剩下的慣性不會把整頁跳回森林', async () => {
    await ev(p, () => scrollTo(0, innerHeight * 2)); await sleep(1500);
    const c = await ev(p, () => { const sc = document.querySelector('.sched'); sc.scrollTop = 300; const r = sc.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, sc.scrollHeight > sc.clientHeight]; });
    assert(c[2], '進度面板在 1440×900 不能捲，這項測不到');
    for (let i = 0; i < 50; i++) { await p.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: c[0], y: c[1], deltaX: 0, deltaY: -(40 - i * 0.7) }); await sleep(25); }
    await sleep(1200);
    const s = await ev(p, () => [Math.round(scrollY / innerHeight), document.querySelector('.sched').scrollTop]);
    assert(s[0] === 2 && s[1] === 0, '頁 ' + s[0] + '、面板 scrollTop ' + s[1]);
  });
  await check('[desktop] 第一頁點一下：漣漪、字母彈開、視角滑到森林；點按鈕不會觸發', async () => {
    await p.goto(srv.baseUrl + '/'); await sleep(1500);
    await ev(p, () => { document.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', (e) => e.stopImmediatePropagation(), true)); }); // 只測「按鈕不觸發漣漪」，不要真的進單元
    const chip = await ev(p, () => { const r = document.querySelector('.chip').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    await p.clickPoint(chip[0], chip[1]); await sleep(300);
    assert(!(await ev(p, () => document.querySelectorAll('.ripple').length)), '點按鈕也出現漣漪');
    await p.clickPoint(600, 320); await sleep(250);
    const s = await ev(p, () => ({ rip: document.querySelectorAll('.ripple').length, moved: [...document.querySelectorAll('.jwrap')].some((e) => /deg\) translate\(/.test(e.style.transform)) }));
    assert(s.rip === 1 && s.moved, '沒有漣漪或字母沒彈開：' + JSON.stringify(s));
    await sleep(2800);
    const pg = await ev(p, () => [Math.round(scrollY / innerHeight), document.querySelectorAll('.ripple').length]);
    assert(pg[0] === 1 && pg[1] === 0, '沒有滑到森林或漣漪沒清掉：' + pg);
    // 點擊後、視角還在滑的時候用觸控板滑一下：慣性尾巴拖到滑完之後也不能把頁面衝到第三頁；連點只算一次
    await p.goto(srv.baseUrl + '/'); await sleep(1500);
    await p.clickPoint(600, 320); await sleep(80); await p.clickPoint(620, 330); await sleep(300);
    assert(await ev(p, () => document.querySelectorAll('.ripple').length) === 1, '連點出現兩圈漣漪');
    for (let i = 0; i < 60; i++) { await p.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 700, y: 450, deltaX: 0, deltaY: Math.max(1, 60 - i) }); await sleep(40); }
    await sleep(1500);
    assert(await ev(p, () => Math.round(scrollY / innerHeight)) === 1, '滑行中的慣性把頁面衝過頭了');
    await p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await p.goto(srv.baseUrl + '/'); await sleep(1200); await p.clickPoint(600, 320); await sleep(600);
    const rm = await ev(p, () => [Math.round(scrollY / innerHeight), document.querySelectorAll('.ripple').length]);
    await p.send('Emulation.setEmulatedMedia', { features: [] });
    assert(rm[0] === 1 && rm[1] === 0, '減少動態時應直接換頁、不出漣漪：' + rm);
  });
  await check('[desktop] 鏡頭還在進森林的途中就按選單找單元，也會聚焦並冒出', async () => {
    await p.goto(srv.baseUrl + '/?at=2026-11-30T23:00:00%2B08:00'); await sleep(900);
    await ev(p, () => { scrollTo(0, innerHeight); HubForest.find('bone'); }); await sleep(3000);
    const s = await ev(p, () => ({ f: document.getElementById('forest').classList.contains('focused'), open: document.querySelector('[data-spot="bone"]').classList.contains('open') }));
    assert(s.f && s.open, JSON.stringify(s));
    await ev(p, () => document.querySelector('#forest .f-reset').click()); await sleep(1300);
  });
  await check('[desktop] 夜晚：圖標用單元色柔光、不是金光；管狀線稿內襯跟著夜色；星星在閃', async () => {
    const s = await ev(p, () => {
      HubForest.open('repro', true);
      const f = document.getElementById('forest'), beam = getComputedStyle(document.querySelector('[data-spot="repro"] .beam')).backgroundImage;
      return { night: f.classList.contains('is-night'), beam, inner: getComputedStyle(document.querySelector('[data-spot="repro"] .ico svg .in')).stroke,
        star: getComputedStyle(document.querySelector('#forest .stars i')).animationName, html: document.documentElement.className };
    });
    assert(s.night, '?at=23:00 沒有變成夜晚');
    assert(!/255, 206, 96/.test(s.beam), '夜晚還是金色光束：' + s.beam);
    assert(!/230, 235, 234|248, 250, 249/.test(s.inner), '管狀內襯是淺色：' + s.inner);
    assert(s.star === 'twinkle', '星星沒有閃爍動畫：' + s.star);
    assert(/sky-night/.test(s.html) && /in-forest/.test(s.html), '頂端按鈕沒有切夜色：' + s.html);
  });
  await check('[desktop] 夜裡藤蔓節點不是金色；減少動態時 ✦ 與提示圈也不動', async () => {
    const vine = await ev(p, () => getComputedStyle(document.querySelector('#forest .vine circle')).fill);
    assert(!/255, 211, 107/.test(vine), '藤蔓節點還是金色：' + vine);
    await p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    const a = await ev(p, () => [...document.querySelectorAll('#forest .spot')].map((sp) => getComputedStyle(sp, '::after').animationName + '/' + getComputedStyle(sp, '::before').animationName));
    await p.send('Emulation.setEmulatedMedia', { features: [] });
    assert(a.every((x) => x === 'none/none'), a.join(' '));
  });
  await check('[desktop] 提示泡泡只佔一行', async () => {
    await sleep(5200);
    const s = await ev(p, () => [...document.querySelectorAll('#forest .hint-txt, #forest .f-guide')].filter((e) => e.textContent).map((e) => [e.textContent, e.getBoundingClientRect().height, parseFloat(getComputedStyle(e).lineHeight) || 18]));
    const bad = s.filter(([, h, lh]) => h > lh * 1.6 + 18); assert(!bad.length, JSON.stringify(bad));
  });
  await p.close();
  const t = await page(820, 1180, true);
  await check('[ipad] 點藏身處先聚焦、不進入；「縮回全景」收回；聚焦後再點圖標才進入', async () => {
    await t.goto(srv.baseUrl + '/'); await sleep(1200); await ev(t, () => scrollTo(0, innerHeight)); await sleep(1800);
    const b = await ev(t, () => { const r = document.querySelector('[data-spot="bone"] .ico').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    await t.clickPoint(b[0], b[1], { useTouch: true }); await sleep(2600);
    let s = await ev(t, () => ({ href: location.pathname, focused: document.getElementById('forest').classList.contains('focused'), open: document.querySelector('[data-spot="bone"]').classList.contains('open'), reset: !document.querySelector('#forest .f-reset').hidden }));
    assert(s.href === '/' && s.focused && s.open && s.reset, '聚焦狀態不對：' + JSON.stringify(s));
    await sleep(6000); // 聚焦期間不自己躲回去
    assert(await ev(t, () => document.querySelector('[data-spot="bone"]').classList.contains('open')), '聚焦中圖標自己躲回去了');
    await t.clickSelector('#forest .f-reset', { useTouch: true }); await sleep(1400);
    s = await ev(t, () => ({ focused: document.getElementById('forest').classList.contains('focused'), open: document.querySelector('[data-spot="bone"]').classList.contains('open') }));
    assert(!s.focused && !s.open, '縮回後沒有收：' + JSON.stringify(s));
    await t.clickPoint(b[0], b[1], { useTouch: true }); await sleep(2600);
    const c = await ev(t, () => { const r = document.querySelector('[data-spot="bone"] .ico').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    await t.clickPoint(c[0], c[1], { useTouch: true }); await sleep(1500);
    const href = await ev(t, () => location.pathname); assert(/\/bone\//.test(href), '聚焦後點圖標沒有進入：' + href);
  });
  await t.close();
}

// 考試日期 → 計畫；資料要存進本機
const p = await page(1440, 900, false);
await p.goto(srv.baseUrl + '/'); await sleep(800);
const first = READY[0];
if (first) {
  await check(`填 ${first.name} 的考試日期會出現到 100% 的計畫，且存進本機`, async () => {
    await ev(p, (k) => scrollTo(0, k * innerHeight), 2); await sleep(1200);
    await ev(p, (id) => { const d = new Date(Date.now() + 20 * 864e5); const v = d.toISOString().slice(0, 10); const el = document.getElementById('d-' + id); el.focus(); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); }, first.id);
    await sleep(600);
    const s = await ev(p, (id) => ({ plan: document.querySelector('#d-' + id).closest('.exam').innerText, saved: localStorage.getItem('hub_unit_exams_v1'), focus: document.activeElement && document.activeElement.id }), first.id);
    assert(s.focus === 'd-' + first.id, '改日期後輸入框失去焦點（鍵盤逐位輸入會中斷）：' + s.focus);
    assert(/每天新學/.test(s.plan), '沒有出現計畫：' + s.plan.slice(0, 120));
    assert(s.saved && s.saved.includes(first.id), '沒有存進本機');
    await ev(p, (id) => document.querySelector('[data-clear="' + id + '"]').click(), first.id); await sleep(400);
    const after = await ev(p, () => localStorage.getItem('hub_unit_exams_v1'));
    assert(!after.includes(first.id), '清除後仍有日期');
  });
}
// 本機進度會反映在首頁
if (first) {
  await check('本機學習紀錄會算進首頁的已學與到期數', async () => {
    await ev(p, (ls) => {
      const now = Date.now(), units = {};
      for (let i = 0; i < 5; i++) units['fake-' + i] = { fsrs: { lastReview: now, due: i < 2 ? now - 1000 : now + 864e5 * 5, stability: 10, difficulty: 5 } };
      localStorage.setItem(ls, JSON.stringify({ v: 2, units, attempts: [], qwrong: {}, prefs: {}, savedAt: now }));
    }, first.ls);
    await p.reload(); await sleep(900);
    await ev(p, (k) => scrollTo(0, k * innerHeight), 2); await sleep(1200);
    const txt = await ev(p, () => document.querySelector('.sched').innerText);
    assert(/已學 5/.test(txt) && /今天到期 2/.test(txt), '首頁沒有反映本機紀錄：' + txt.slice(0, 200));
    await ev(p, (ls) => localStorage.removeItem(ls), first.ls);
  });
}
await p.close();

// 每個單元頁
// 上鎖單元（shared/release.js）：模擬正式版，所有進入路徑都要擋下；沒鎖的骨骼照常進得去
lockTests: {
  const REL = fs.readFileSync(path.join(ROOT, 'shared', 'release.js'), 'utf8'); // 跟著 release.js 走：模擬的是正式版，LOCKED 與 LOCKED_PROD 都算
  const REL_LOCKED = ['LOCKED', 'LOCKED_PROD'].flatMap((v) => ((REL.match(new RegExp('var ' + v + ' = \\[([^\\]]*)\\]')) || [])[1] || '').match(/[a-z0-9_-]+/g) || []);
  const LOCKED = REL_LOCKED.length ? REL_LOCKED : ['muscle', 'neuro']; // 清單空了（目前全部開放）就在本機額外鎖這兩個當樣本，照樣驗上鎖機制
  const LOCKED_PAGES = LOCKED.filter((id) => fs.existsSync(path.join(ROOT, id, 'index.html'))); // 有單元頁的上鎖單元（肌肉還沒有）
  if (!LOCKED_PAGES.length) { console.log('SKIP  release.js 沒有上鎖的單元頁，略過上鎖測試'); break lockTests; }
  const lockPage = async (w, h, touch) => { const p = await page(w, h, touch); await p.send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.HUB_FORCE_LOCK = ' + JSON.stringify(LOCKED) + ';' }); return p; };
  const p = await lockPage(1440, 900, false);
  const mouse = (x, y) => p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  const center = (sel) => ev(p, (s) => { const r = document.querySelector(s).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, sel);
  await check('[鎖定] 首頁：上鎖單元灰色＋鎖鍊、靠近不打光、滑鼠點／鍵盤 Enter／選單都進不去', async () => {
    await p.goto(srv.baseUrl + '/'); await sleep(1000); await ev(p, () => scrollTo(0, innerHeight)); await sleep(2000);
    const s = await ev(p, (L) => L.map((id) => { const sp = document.querySelector('[data-spot="' + id + '"]'); return sp ? [id, sp.classList.contains('locked'), !!sp.querySelector('.chain'), !sp.querySelector('.ff')] : [id, 'none']; }), LOCKED);
    assert(s.every((x) => x[1] === true && x[2] && x[3]), '上鎖樣式不對：' + JSON.stringify(s));
    assert(!(await ev(p, () => document.querySelector('[data-spot="bone"]').classList.contains('locked'))), '骨骼不該上鎖');
    for (const id of LOCKED_PAGES.slice(0, 2)) {
      let c = await center('[data-spot="' + id + '"]'); await mouse(c[0] - 20, c[1]); await sleep(150); await mouse(c[0], c[1]); await sleep(900);
      const beam = await ev(p, (i) => getComputedStyle(document.querySelector('[data-spot="' + i + '"] .beam')).display, id);
      assert(beam === 'none', id + ' 靠近還在打光');
      c = await center('[data-spot="' + id + '"] .ico'); await p.clickPoint(c[0], c[1]); await sleep(700); await p.clickPoint(c[0], c[1]); await sleep(900);
      assert(await ev(p, () => location.pathname) === '/', id + ' 滑鼠點進去了');
      const say = await ev(p, (i) => document.querySelector('[data-spot="' + i + '"] .hint-txt').textContent, id);
      assert(/校正中|講義待補/.test(say), '沒有說校正中：' + say);
      await mouse(700, 120); await sleep(600);
    }
    await ev(p, (id) => document.querySelector('[data-spot="' + id + '"] .ico').focus(), LOCKED_PAGES[1] || LOCKED_PAGES[0]); await p.pressKey('Enter'); await sleep(500); await p.pressKey('Enter'); await sleep(900);
    assert(await ev(p, () => location.pathname) === '/', '鍵盤 Enter 進去了');
    assert(await ev(p, () => !document.activeElement.closest('.ico')), '焦點跑到上鎖圖示上');
    await ev(p, (id) => { document.querySelector('#forest .f-menu-btn').click(); document.querySelector('#forest [data-find="' + id + '"]').click(); }, LOCKED_PAGES[0]); await sleep(2200);
    assert(!(await ev(p, () => document.getElementById('forest').classList.contains('focused'))), '選單點上鎖單元還是聚焦了');
    assert(await ev(p, () => location.pathname) === '/', '選單進去了');
    const chips = await ev(p, (L) => [...document.querySelectorAll('[data-go]')].map((b) => b.dataset.go).filter((id) => L.includes(id)), LOCKED);
    assert(!chips.length, '首頁快捷按鈕指向上鎖單元：' + chips);
    const e = errs(p); assert(!e.length, e.join(' | '));
  });
  await p.close();
  const t = await lockPage(820, 1180, true);
  await check('[鎖定] 平板：點上鎖藏身處兩次、點圖示都不聚焦不進入，只冒「校正中」', async () => {
    await t.goto(srv.baseUrl + '/'); await sleep(1000); await ev(t, () => scrollTo(0, innerHeight)); await sleep(2000);
    const b = await ev(t, () => { const r = document.querySelector('[data-spot="avian"] .ico').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    await t.clickPoint(b[0], b[1], { useTouch: true }); await sleep(900);
    const c = await ev(t, () => { const r = document.querySelector('[data-spot="avian"] .ico').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    await t.clickPoint(c[0], c[1], { useTouch: true }); await sleep(400); await t.clickPoint(c[0], c[1], { useTouch: true }); await sleep(1500);
    const s = await ev(t, () => ({ href: location.pathname, f: document.getElementById('forest').classList.contains('focused'), say: document.querySelector('[data-spot="avian"]').classList.contains('say') }));
    assert(s.href === '/' && !s.f, '平板進去或聚焦了：' + JSON.stringify(s));
  });
  await t.close();
  for (const id of LOCKED_PAGES) {
    const q = await lockPage(1440, 900, false);
    await check(`[鎖定] 直接開 /${id}/ 與 /${id}/#atlas、#quiz：只顯示校正中，沒有內容`, async () => {
      for (const hash of ['', '#atlas', '#quiz', '#unit/x']) {
        await q.goto(srv.baseUrl + '/' + id + '/' + hash); await sleep(700);
        const s = await ev(q, () => ({ locked: !!document.querySelector('[data-testid="locked-page"]'), stage: !!document.getElementById('stage'), plate: !!document.querySelector('#plateImg,.plate') }));
        assert(s.locked && !s.stage && !s.plate, hash + ' 沒擋住：' + JSON.stringify(s));
      }
      await ev(q, () => { location.hash = '#atlas'; }); await sleep(500);
      assert(await ev(q, () => !!document.querySelector('[data-testid="locked-page"]') && !document.querySelector('.plate')), '改 hash 後出現內容');
    });
    await q.close();
  }
  const ok = await lockPage(1440, 900, false);
  await check('[鎖定] 沒上鎖的骨骼照常進得去', async () => {
    await ok.goto(srv.baseUrl + '/bone/#atlas'); await sleep(1200);
    assert(await ev(ok, () => !document.querySelector('[data-testid="locked-page"]') && !!document.querySelector('.plate')), '骨骼被擋了');
  });
  await ok.close();
}

// 前景（band 較大）的道具、動物不能蓋住後排單元的字和圖示（使用者回報：牛擋住神經的字）。動物會動，取 4 個時間點
for (const [label, w, h] of [['desktop', 1440, 900], ['laptop', 1280, 720], ['ipad-portrait', 820, 1180], ['ipad-landscape', 1180, 820]]) {
  const p = await page(w, h, false);
  await check(`[${label}] 森林：前景的動物和植物不蓋住單元的字與圖示`, async () => {
    await p.goto(srv.baseUrl + '/?at=2026-11-30T23:00:00%2B08:00'); await sleep(800);
    await ev(p, () => scrollTo(0, innerHeight)); await sleep(2200);
    await ev(p, () => ['bone', 'repro', 'avian', 'neuro', 'muscle'].forEach((id) => HubForest.open(id, true))); await sleep(1500);
    const bad = new Set();
    for (let t = 0; t < 4; t++) {
      (await ev(p, () => {
        const out = [], box = (e) => e.getBoundingClientRect();
        for (const sp of document.querySelectorAll('#forest .spot')) {
          const band = +sp.closest('.band').dataset.band;
          for (const part of [sp.querySelector('.ico-cap b'), sp.querySelector('.ico-cap i'), sp.querySelector('.ico')]) {
            const a = box(part);
            for (const b of document.querySelectorAll('#forest .band')) {
              if (+b.dataset.band <= band) continue;
              for (const el of b.querySelectorAll('.prop,.runner,.bfly,.flyby')) {
                const c = box(el.querySelector('svg') || el); // 線稿四周有留白：方框左右縮 15%、上縮 25%、下縮 10%
                const ix = Math.min(a.right, c.right - c.width * .15) - Math.max(a.left, c.left + c.width * .15), iy = Math.min(a.bottom, c.bottom - c.height * .1) - Math.max(a.top, c.top + c.height * .25);
                if (ix > 4 && iy > 4) out.push(sp.dataset.spot + ' ← ' + el.className.replace(/\s+/g, ' '));
              }
            }
          }
        }
        return out;
      })).forEach((x) => bad.add(x));
      await sleep(2000);
    }
    assert(!bad.size, [...bad].join('; '));
  });
  await p.close();
}

// 圖版目錄：每個大分類與分組都有中文介紹（說明這幾張圖為什麼同一組），分組介紹收在展開後
for (const u of READY) {
  const q = await page(1440, 900, false);
  await check(`${u.name} 圖版目錄每個分類與分組都有中文介紹`, async () => {
    await q.goto(srv.baseUrl + '/' + u.id + '/#atlas'); await sleep(1200);
    const s = await ev(q, () => {
      const T = window.VR_DATA.tree;
      document.querySelectorAll('#rail details.br').forEach((d) => { d.open = true; });
      const intros = [...document.querySelectorAll('#rail .tree-intro, #rail .br-intro')];
      return { want: T.length + T.reduce((n, sx) => n + sx.branches.length, 0), got: intros.length, hidden: intros.filter((e) => !e.offsetHeight).length, text: intros.map((e) => e.textContent).join('') };
    });
    assert(s.got === s.want, `介紹 ${s.got} 段，應為 ${s.want} 段`);
    assert(!s.hidden, s.hidden + ' 段展開後仍看不到');
    assert(!SIMPLIFIED.test(s.text), '介紹含簡體字：' + s.text.match(SIMPLIFIED));
  });
  await q.close();
}

// 圖譜頁鍵盤：J/K 換目錄、←/→ 換頁（到底接下一個目錄）、↑/↓ 換單元；輸入框裡不觸發
for (const u of READY) {
  const q = await page(1440, 900, false);
  await check(`${u.name} 圖譜鍵盤：J/K 換目錄、←→ 換頁並跨目錄、↑↓ 換單元、輸入框不觸發`, async () => {
    await q.goto(srv.baseUrl + '/' + u.id + '/#atlas'); await sleep(1200);
    const at = () => ev(q, () => location.hash.replace(/^#/, '').split('/'));
    const key = async (k) => { await q.pressKey(k); await sleep(450); };
    await key('j'); await key('k'); // 只開 #atlas 時網址沒有目錄名，先走一步讓網址完整
    let h = await at(); const f0 = h[1]; assert(f0, '沒有目錄：' + h.join('/'));
    await key('j'); h = await at(); assert(h[1] !== f0, 'J 沒有換目錄：' + h.join('/'));
    const f1 = h[1], v1 = h[2];
    await key('k'); h = await at(); assert(h[1] === f0, 'K 沒有回上一個目錄：' + h.join('/'));
    // 走到 f0 的最後一頁，再按 → 要到 f1 的第一頁；再按 ← 回 f0 最後一頁
    let guard = 0; while ((await at())[1] === f0 && guard++ < 60) { const before = (await at()).join('/'); await key('ArrowRight'); if ((await at()).join('/') === before) break; }
    h = await at(); assert(h[1] === f1 && h[2] === v1, '最後一頁按 → 沒接到下一個目錄第一頁：' + h.join('/'));
    await key('ArrowLeft'); h = await at(); assert(h[1] === f0, '第一頁按 ← 沒回上一個目錄：' + h.join('/'));
    const last = await ev(q, () => [...document.querySelectorAll('.strip .thumb')].pop().getAttribute('href').split('/').pop());
    assert(h[2] === last, '← 應該回到上一個目錄的最後一頁：' + h.join('/') + ' vs ' + last);
    await key('ArrowDown'); h = await at();
    const first = await ev(q, () => (document.querySelector('#rail [data-unit]') || {}).dataset?.unit || null);
    if (first) {
      assert(h[3], '↓ 沒有選到單元：' + h.join('/'));
      const railFirst = await ev(q, () => { document.querySelector('[data-rt="units"]').click(); return document.querySelector('#rail [data-unit]').dataset.unit; });
      assert(h[3] === railFirst, '↓ 應該選側欄清單第一個：' + h[3] + ' vs ' + railFirst);
      await key('ArrowDown'); const h2 = await at(); assert(h2[3] && h2[3] !== h[3], '再按 ↓ 沒換單元');
      await key('ArrowUp'); const h3 = await at(); assert(h3[3] === h[3], '↑ 沒回上一個單元');
    }
    const before = (await at()).join('/');
    await ev(q, () => { const i = document.createElement('input'); i.id = '__t'; document.body.appendChild(i); i.focus(); });
    await key('j'); await key('ArrowRight');
    assert((await at()).join('/') === before, '輸入框裡按鍵也換頁了');
    const e = errs(q); assert(!e.length, e.join(' | '));
  });
  await q.close();
}

// 縮圖列：點縮圖後整列重繪，不能捲回開頭、不能帶著整頁跳；→ 換到看不到的那張要捲到看得見
for (const [label, w, h, touch] of [['desktop', 1440, 900, false], ['ipad-portrait', 820, 1180, true]]) {
  if (!READY.some((u) => u.id === 'repro')) break;
  const q = await page(w, h, touch);
  await check(`[${label}] 縮圖列點選後維持捲動位置、鍵盤換頁時選中縮圖可見`, async () => {
    await q.goto(srv.baseUrl + '/repro/#atlas/m_dog_ospenis'); await sleep(1500);
    const st = () => ev(q, () => { const s = document.querySelector('#stage .strip'), c = s.querySelector('[aria-current="true"]'), a = s.getBoundingClientRect(), b = c.getBoundingClientRect(); return { x: Math.round(s.scrollLeft), i: [...s.children].indexOf(c), n: s.children.length, vis: b.left >= a.left - 1 && b.right <= a.right + 1, y: scrollY }; });
    const pt = await ev(q, () => {
      const s = document.querySelector('#stage .strip'); s.scrollLeft = Math.round((s.scrollWidth - s.clientWidth) / 2);
      const a = s.getBoundingClientRect(), ts = [...s.children], t = ts.filter((x) => { const r = x.getBoundingClientRect(); return r.left >= a.left && r.right <= a.right; }).pop(), r = t.getBoundingClientRect();
      return [r.left + 20, r.top + r.height / 2, s.scrollLeft, ts.indexOf(t), scrollY];
    });
    assert(pt[2] > 0, '這個目錄的縮圖列沒有溢出，測不到');
    await sleep(150); await q.clickPoint(pt[0], pt[1], { useTouch: touch }); await sleep(1000);
    let s = await st(); assert(s.i === pt[3] && s.x === pt[2] && s.y === pt[4], `點第 ${pt[3]} 張後縮圖列從 ${pt[2]} 跳到 ${s.x}（頁面 y ${pt[4]}→${s.y}）`);
    await ev(q, () => document.querySelector('#stage .strip .thumb').click()); await sleep(700);
    for (let i = 1; i < s.n; i++) { await q.pressKey('ArrowRight'); await sleep(450); }
    s = await st(); assert(s.i === s.n - 1 && s.vis && s.x > 0, '→ 走到最後一張，選中縮圖不在可視範圍：' + JSON.stringify(s));
  });
  await q.close();
}

for (const u of READY) {
  for (const [label, w, h, touch] of [['desktop', 1440, 900, false], ['ipad-portrait', 820, 1180, true]]) {
    const q = await page(w, h, touch);
    await check(`[${label}] ${u.name} 單元頁：載入、單元色、回首頁連結、圖片、沒有錯誤`, async () => {
      await q.goto(srv.baseUrl + '/' + u.id + '/#atlas'); await sleep(1500);
      const s = await ev(q, () => ({
        title: document.title, unit: document.documentElement.dataset.unit, teal: getComputedStyle(document.documentElement).getPropertyValue('--teal').trim(),
        hub: !!document.querySelector('.hub-link[href^="../"]'), imgs: [...document.querySelectorAll('#stage img')].map((i) => [i.complete, i.naturalWidth]), text: document.body.innerText
      }));
      assert(s.unit === u.id, 'data-unit=' + s.unit);
      assert(s.hub, '沒有回首頁連結');
      assert(s.imgs.length && s.imgs.every((x) => x[0] && x[1] > 0), '圖版圖片沒載入：' + JSON.stringify(s.imgs.slice(0, 3)));
      assert(!SIMPLIFIED.test(s.text), '單元頁出現簡體字');
      const e = errs(q); assert(!e.length, e.join(' | '));
      if (SHOTS) await q.captureScreenshot(path.join(shotDir, `unit-${u.id}-${label}.png`));
    });
    // 圖上的標記框（.mk）跟著講義文字的大小與位置，屬於 WCAG 2.5.8 的「位置由內容決定」例外；其他按鈕都要 ≥ 44px
    await check(`[${label}] ${u.name} 單元頁：可點元件 ≥ 44px（圖上標記除外）`, async () => { const s = (await ev(q, smallTargets)).filter((x) => !/^mk\b/.test(x)); assert(!s.length, s.slice(0, 8).join('; ')); });
    await q.close();
  }
}

// 管理員校正模式：平板上點框、改分級（醒目／重要／一般），存檔後圖上框色與單元分級跟著變，再點回 AI 判斷就取消手動
if (READY.some((u) => u.id === 'repro')) {
  const q = await page(820, 1180, true);
  await check('[ipad-portrait] 生殖 校正模式：分級按鈕 ≥ 44px，改成一般單字後單元分級跟著改，點回 AI 判斷就還原', async () => {
    await q.goto(srv.baseUrl + '/repro/#atlas'); await sleep(3500); // 載入後主執行緒還在解碼圖片，負載高時第一個 evaluate 會等很久
    await ev(q, () => { localStorage.removeItem('hub_fix_repro'); localStorage.removeItem('hub_fix_pending_repro'); window.HUB_ADMIN = true; VR.render(); });
    await sleep(300); assert(await ev(q, () => { const b = document.querySelector('[data-mode="edit"]'); if (b) b.click(); return !!b; }), '管理員看不到「校正」模式按鈕'); await sleep(500);
    // 找一個 AI 判成醒目或重要的框，點它的中心
    const pt = await ev(q, () => { const b = [...document.querySelectorAll('.ed-box')].find((x) => /tv-(key|note)/.test(x.className)); b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, +b.dataset.ei]; });
    await sleep(300);
    const pt2 = await ev(q, (i) => { const r = document.querySelector('[data-ei="' + i + '"]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, pt[2]);
    assert(pt2, '找不到框');
    await q.clickPoint(pt2[0], pt2[1], { useTouch: true }); await sleep(400);
    const s0 = await ev(q, () => ({ btn: [...document.querySelectorAll('.ed-tier button')].map((b) => { const r = b.getBoundingClientRect(); return [b.dataset.ed, b.getAttribute('aria-pressed'), r.width, r.height]; }) }));
    assert(s0.btn.length === 3 && s0.btn.every((b) => b[2] >= 44 && b[3] >= 44), '分級按鈕不是 3 個或小於 44px：' + JSON.stringify(s0.btn));
    const ai = s0.btn.find((b) => b[1] === 'true')[0].slice(2); // data-ed="t:note" → note
    assert(await ev(q, () => { const b = document.querySelector('[data-ed="t:base"]'); if (b) b.click(); return !!b; }), '點框後沒有出現分級按鈕'); await sleep(200);
    assert(await ev(q, () => { const b = document.querySelector('[data-ed="save"]'); if (b && !b.disabled) b.click(); return !!(b && !b.disabled); }), '改分級後「儲存」沒有亮'); await sleep(600);
    const s1 = await ev(q, (i) => { const k = Object.keys(window.VR_DATA.figs).length && JSON.parse(localStorage.getItem('hub_fix_repro') || '{}'); const key = Object.keys(k)[0]; const m = k[key][i]; return { t: m.t, u: m.u, unitTier: window.VR_DATA.units[m.u].tier, marks: Object.values(window.VR_DATA.figs).flatMap((f) => f.views).flatMap((v) => v.marks).filter((x) => x.u === m.u).map((x) => HubFix.markTier(x)) }; }, pt[2]);
    assert(s1.t === 'base', '存檔後框沒有記下手動分級：' + JSON.stringify(s1));
    assert(s1.unitTier === s1.marks.reduce((a, t) => ({ key: 0, note: 1, base: 2 }[t] < { key: 0, note: 1, base: 2 }[a] ? t : a), 'base'), '單元分級沒有取所有框的最高級：' + JSON.stringify(s1));
    const pt3 = await ev(q, (i) => { const b = document.querySelector('[data-ei="' + i + '"]'); if (!b) return null; b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, pt[2]);
    assert(pt3, '存檔後沒有停在校正模式');
    await sleep(300); await q.clickPoint(pt3[0], pt3[1], { useTouch: true }); await sleep(400);
    assert(await ev(q, (t) => { const b = document.querySelector('[data-ed="t:' + t + '"]'); if (b) b.click(); return !!b; }, ai), '再點框沒有出現分級按鈕'); await sleep(200);
    assert(await ev(q, () => { const b = document.querySelector('[data-ed="save"]'); if (b && !b.disabled) b.click(); return !!(b && !b.disabled); }), '改回後「儲存」沒有亮'); await sleep(600);
    const s2 = await ev(q, (i) => { const k = JSON.parse(localStorage.getItem('hub_fix_repro') || '{}'); return k[Object.keys(k)[0]][i]; }, pt[2]);
    assert(!('t' in s2), '點回 AI 判斷的分級後應該取消手動：' + JSON.stringify(s2));
    await ev(q, () => { localStorage.removeItem('hub_fix_repro'); localStorage.removeItem('hub_fix_pending_repro'); });
    const e = errs(q).filter((x) => !/firestore|permission|auth/i.test(x)); assert(!e.length, e.join(' | '));
  });
  await q.close();
}

// 從單元頁點 NTUVM 回首頁，要回到同一個單元那一層
for (const u of READY.slice(0, 2)) {
  const q = await page(1440, 900, false);
  await check(`從 ${u.name} 點 NTUVM 回首頁會停在森林，而且那個單元是打開的`, async () => {
    await q.goto(srv.baseUrl + '/' + u.id + '/'); await sleep(800);
    const href = await ev(q, () => document.querySelector('.hub-link').getAttribute('href'));
    await q.goto(srv.baseUrl + '/' + u.id + '/' + href); await sleep(1500);
    const cur = await ev(q, () => [...document.querySelectorAll('#depth button')].findIndex((b) => b.getAttribute('aria-current') === 'true'));
    const open = await ev(q, (id) => document.querySelector('[data-spot="' + id + '"]').classList.contains('open'), u.id);
    assert(cur === 1 && open, '停在第 ' + cur + ' 層，單元打開：' + open);
  });
  await q.close();
}
// 跨物種表格的圖例只能有一條（使用者回報上下各一條、措辭不同）：每個單元挑一個有物種差異的構造檢查
{
  const q = await page(1440, 900, false);
  for (const u of READY) {
    await check(`${u.name} 跨物種表：圖例只有一條`, async () => {
      await q.goto(srv.baseUrl + '/' + u.id + '/#home'); await sleep(800);
      const k = await ev(q, () => Object.keys(VR_DATA.units).find((k) => { const c = VR_DATA.units[k].content; return c && c.sp && new Set(c.sp.map((s) => s.join('|'))).size > 1; }));
      if (!k) return; // 沒有物種差異的單元（全部收成一行）就沒有表格
      await q.goto(srv.baseUrl + '/' + u.id + '/#unit/' + k); await sleep(500);
      const [n, table] = await ev(q, () => [[...document.querySelectorAll('#work p')].filter((p) => /●.*○/.test(p.textContent)).length, !!document.querySelector('#work table.sp')]);
      assert(table && n === 1, k + ' 的圖例有 ' + n + ' 條（有表格：' + table + '）');
    });
  }
  await q.close();
}
// 總覽學習進度：預設顯示學習進度；點開構造就記為看過；目錄展開看三類進度，點一類跳到該目錄該類第一個構造；可切回複習進度
{
  const q = await page(1440, 900, false);
  for (const u of READY) {
    await check(`${u.name} 總覽學習進度：看過會記錄、三類可跳轉、可切換複習進度`, async () => {
      await q.goto(srv.baseUrl + '/' + u.id + '/#home'); await sleep(800);
      await ev(q, () => { indexedDB.deleteDatabase((VR_DATA.meta.store || {}).db || 'VetRepro_DB_v1'); localStorage.clear(); });
      await q.goto(srv.baseUrl + '/' + u.id + '/#home'); await sleep(1000);
      const s0 = await ev(q, () => ({ pressed: document.querySelector('[data-hmode][aria-pressed="true"]')?.dataset.hmode, n: document.querySelectorAll('details.lp').length, sum: document.querySelector('[data-testid="home-progress-sum"]').innerText }));
      assert(s0.pressed === 'learn' && s0.n > 0, '預設不是學習進度或沒有目錄：' + JSON.stringify(s0));
      assert(/已看過 0\//.test(s0.sum), '清空紀錄後看過數不是 0：' + s0.sum);
      await ev(q, () => document.querySelector('details.lp > summary').click()); await sleep(200);
      const cat = await ev(q, () => { const a = document.querySelector('details.lp[open] .lp-cat'); return a && { href: a.getAttribute('href'), segs: document.querySelectorAll('details.lp[open] .lpbar > span').length }; });
      assert(cat && /^#atlas\/[^/]+\/[^/]+\/[^/]+$/.test(cat.href) && cat.segs >= 1, '展開後沒有分類或連結格式錯：' + JSON.stringify(cat));
      await ev(q, () => document.querySelector('details.lp[open] .lp-cat').click()); await sleep(1200);
      const k = cat.href.split('/')[3];
      const at = await ev(q, () => location.hash); assert(at.startsWith('#atlas/') && at.endsWith('/' + k), '沒有跳到該構造：' + at);
      const seen = await ev(q, (k) => !!(VR.Store.mem.units[k] && VR.Store.mem.units[k].seen), k); assert(seen, '圖譜點開後沒有記為看過');
      await q.goto(srv.baseUrl + '/' + u.id + '/#home'); await sleep(600);
      const s1 = await ev(q, () => ({ sum: document.querySelector('[data-testid="home-progress-sum"]').innerText, open: !!document.querySelector('details.lp[open]'), fill: [...document.querySelectorAll('details.lp .lpbar i')].some((i) => parseFloat(i.style.width) > 0) }));
      assert(/已看過 1\//.test(s1.sum) && s1.fill, '看過數沒更新：' + JSON.stringify(s1));
      const mix = await ev(q, () => { const D = VR_DATA, bad = []; for (const f in D.figs) for (const v of D.figs[f].views) for (const m of v.marks) { const u = D.units[m.u]; if (!u) continue; const exp = D.meta.tierText && u.tier === 'key' ? 'note' : u.tier; if (HubFix.markTier(m) !== exp) bad.push(m.u + '@' + v.id); } return bad; });
      assert(!mix.length, '同一個單字的框分級不一致（應以單字為準）：' + mix.slice(0, 5).join(', '));
      await ev(q, () => document.querySelector('[data-hmode="review"]').click()); await sleep(200);
      const s2 = await ev(q, () => ({ lp: document.querySelectorAll('details.lp').length, old: document.querySelectorAll('a.item .progress').length }));
      assert(s2.lp === 0 && s2.old > 0, '切到複習進度後畫面不對：' + JSON.stringify(s2));
    });
  }
  await q.close();
}
// 神經的對照表：遮一欄後出現可點的格子，點開會顯示原文
if (READY.some((u) => u.id === 'neuro')) {
  const q = await page(1440, 900, false);
  await check('神經對照表：遮欄自測可用', async () => {
    await q.goto(srv.baseUrl + '/neuro/#tables'); await sleep(1200);
    const n0 = await ev(q, () => document.querySelectorAll('.tb tbody tr').length); assert(n0 > 2, '表格沒有列：' + n0);
    await ev(q, () => document.querySelector('[data-tbhide="1"]').click()); await sleep(200);
    const hidden = await ev(q, () => document.querySelectorAll('.tb-cell').length); assert(hidden === n0, '遮欄後格子數 ' + hidden + ' ≠ 列數 ' + n0);
    await ev(q, () => document.querySelector('.tb-cell').click()); await sleep(200);
    const after = await ev(q, () => document.querySelectorAll('.tb-cell').length); assert(after === n0 - 1, '點開後沒有顯示原文');
  });
  await q.close();
}
// 首頁設的考試日期會帶進單元的複習頁；複習卡正面的圖版標題不洩漏答案
if (first) {
  const q = await page(1440, 900, false);
  await check(`${first.name} 複習頁：依考試計畫排新學量、正面不洩漏答案`, async () => {
    await q.goto(srv.baseUrl + '/' + first.id + '/'); await sleep(600);
    await ev(q, (id) => { const d = new Date(Date.now() + 10 * 864e5), v = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); localStorage.setItem('hub_unit_exams_v1', JSON.stringify({ [id]: v })); }, first.id);
    await q.goto(srv.baseUrl + '/' + first.id + '/#review'); await sleep(1200);
    const s = await ev(q, () => ({ head: document.querySelector('.work-head').innerText, front: document.querySelector('.answer').innerText, ans: null }));
    assert(/依考試計畫/.test(s.head), '複習頁沒有採用考試計畫：' + s.head.slice(0, 120));
    await ev(q, () => document.querySelector('[data-flip]').click()); await sleep(300);
    const name = await ev(q, () => [document.querySelector('.answer h2').innerText.trim(), document.querySelector('.answer .zh').innerText.trim()]);
    assert(name[0] && !s.front.toLowerCase().includes(name[0].toLowerCase()), '翻面前的提示就含英文答案「' + name[0] + '」'); // 單元頁英文為主：h2 英文、.zh 中文
    assert(!name[1] || name[1].length < 2 || !s.front.includes(name[1]), '翻面前的提示就含中文答案「' + name[1] + '」');
    await ev(q, () => localStorage.removeItem('hub_unit_exams_v1'));
  });
  await check(`${first.name} 複習：按「忘了」的卡不會立刻重出`, async () => {
    await q.goto(srv.baseUrl + '/' + first.id + '/#review'); await q.reload(); await sleep(1000); // 同網址只換 hash 不會重新載入
    const seen = [];
    for (let i = 0; i < 3; i++) {
      const name = await ev(q, () => { document.querySelector('[data-flip]').click(); return document.querySelector('.answer h2').innerText.trim(); });
      seen.push(name);
      await ev(q, (r) => document.querySelector('[data-rate="' + r + '"]').click(), i === 0 ? 1 : 3); await sleep(250);
    }
    assert(seen[1] !== seen[0] && seen[2] !== seen[0], '忘了之後馬上又出現：' + seen.join(' → '));
  });
  await q.close();
}

// 公開網站的講義圖是加密檔：模擬明文 404、cloud.js 換成直接給金鑰的假模組。重繪（換視角）時不能再先打明文網址拿 404
const KEYF = path.resolve(ROOT, '..', '_private_backups', 'hub_image_key.txt');
if (fs.existsSync(KEYF)) {
  const KEY = fs.readFileSync(KEYF, 'utf8').trim();
  const stub = 'export function onUser(f){setTimeout(()=>f({uid:"t"}),300);return()=>{}}export async function getImageKey(){return ' + JSON.stringify(KEY) + '}' +
    ['isReady', 'takeRedirectError', 'signIn', 'signOut', 'getProgress', 'syncProgress', 'fingerprint', 'putExamDate', 'touchUser', 'getCorrections', 'putCorrection', 'isAdmin'].map((n) => 'export async function ' + n + '(){return null}').join('');
  const p = await page(1440, 900, false); let plain = 0;
  p.client.onSession(p.sessionId, (m, a) => {
    if (m !== 'Fetch.requestPaused') return;
    if (/\/shared\/cloud\.js/.test(a.request.url)) p.send('Fetch.fulfillRequest', { requestId: a.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'application/javascript' }], body: Buffer.from(stub).toString('base64') });
    else { plain++; p.send('Fetch.fulfillRequest', { requestId: a.requestId, responseCode: 404, body: '' }); }
  });
  await check('加密講義圖：重繪時直接用解密好的圖，不再先拿明文 404', async () => {
    await p.send('Fetch.enable', { patterns: [{ urlPattern: '*/shared/cloud.js*' }, { urlPattern: '*/repro/images/*' }] });
    await p.goto(srv.baseUrl + '/repro/#atlas'); await sleep(3500);
    const n0 = plain;
    for (let i = 0; i < 4; i++) { await p.pressKey(i % 2 ? 'ArrowLeft' : 'ArrowRight'); await sleep(1200); }
    const s = await ev(p, () => ({ src: document.getElementById('plateImg').src.slice(0, 5), w: document.getElementById('plateImg').naturalWidth }));
    assert(s.src === 'blob:' && s.w > 10, '圖沒有解密顯示：' + JSON.stringify(s));
    assert(plain === n0, '重繪時又打了 ' + (plain - n0) + ' 次明文網址');
  });
  await p.close();
  const o = await page(1440, 900, false), nokey = stub.replace('return ' + JSON.stringify(KEY), 'return null');
  o.client.onSession(o.sessionId, (m, a) => {
    if (m !== 'Fetch.requestPaused') return;
    if (/\/shared\/cloud\.js/.test(a.request.url)) o.send('Fetch.fulfillRequest', { requestId: a.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'application/javascript' }], body: Buffer.from(nokey).toString('base64') });
    else o.send('Fetch.fulfillRequest', { requestId: a.requestId, responseCode: 404, body: '' });
  });
  await check('加密講義圖：沒登入時題目圖占位照圖的比例，不會縮成一個點', async () => {
    await o.send('Fetch.enable', { patterns: [{ urlPattern: '*/shared/cloud.js*' }, { urlPattern: '*/repro/images/*' }] });
    await o.goto(srv.baseUrl + '/repro/#atlas'); await sleep(1800);
    await o.goto(srv.baseUrl + '/repro/#review'); await sleep(1500);
    const r = await ev(o, () => { const i = document.querySelector('#qimg img'); if (!i) return null; const b = i.getBoundingClientRect(); return [b.width, b.height, i.className]; });
    assert(!r || (r[0] > 200 && r[1] > 100), '占位圖太小：' + JSON.stringify(r));
  });
  await o.close();
} else console.log('SKIP  沒有講義圖金鑰，略過加密圖重繪檢查');

await br.close(); srv.close();
for (const r of results) console.log(r.join('  '));
console.log(`\n${results.length - failures}/${results.length} passed`);
process.exit(failures ? 1 : 0);
