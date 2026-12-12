// 筆記區的瀏覽器測試（桌機、iPad 直向、手機）：從單元頁加卡、筆記區新增／標籤／打字／手寫、重新整理後還在、
// 觸控筆畫過後手指改成捲動、觸控目標至少 44px、沒有橫向捲動、沒有 JS 錯誤。
// 用法：node tests/e2e_notes.mjs（本機 Chrome；其他路徑用 CHROME_PATH 環境變數）
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { startStaticServer, launchChrome } from './cdp_helper.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const srv = await startStaticServer(ROOT), br = await launchChrome();
let n = 0; const ok = (name) => { n++; console.log('PASS', name); };
const jsErrors = p => p.getTelemetry().exceptions.map(e => String(e.text || e.message || JSON.stringify(e)));

try {
  // ---- 桌機：單元頁加卡 → 筆記區 ----
  const p = await br.newPage(); await p.setViewport(1366, 900);
  await p.goto(srv.baseUrl + '/repro/#unit/ductus-deferens'); await sleep(1500);
  assert.ok(await p.evalJs(`!!document.querySelector('.unit-head [data-note-add]')`), '單元頁有「＋ 筆記卡」');
  assert.ok(await p.evalJs(`!!document.querySelector('.notes-link[href="../notes/"]')`), '單元頁頂列有筆記區入口');
  await p.evalJs(`document.querySelector('.unit-head [data-note-add]').click()`); await sleep(300);
  assert.equal(await p.evalJs(`document.querySelector('.unit-head .note-on') && document.querySelector('.unit-head .note-on').getAttribute('href')`), '../notes/#repro~ductus-deferens');
  ok('單元頁加入筆記卡後變成「✓ 筆記卡」連結');

  await p.goto(srv.baseUrl + '/notes/'); await sleep(800);
  assert.equal(await p.evalJs(`document.querySelectorAll('[data-testid="note-card"]').length`), 1);
  assert.deepEqual(await p.evalJs(`[...document.querySelector('.card').querySelectorAll('.en,.zh')].map(e => e.textContent)`), ['Ductus Deferens', '輸精管']);
  assert.equal(await p.evalJs(`document.querySelector('.card-go').getAttribute('href')`), '../repro/#unit/ductus-deferens');
  ok('筆記區顯示卡片（英文、中文、單元標籤）與捷徑');

  // 新增：骨骼挑一個、空白卡
  await p.evalJs(`document.getElementById('addBtn').click()`); await sleep(200);
  await p.evalJs(`document.querySelector('[data-pk="bone"]').click()`);
  await p.waitFor(`!!document.querySelector('.pk-row[data-pick]')`, 8000);
  await p.evalJs(`(() => { const i = document.getElementById('pkQ'); i.value = 'acromion'; i.dispatchEvent(new Event('input')); })()`); await sleep(200);
  await p.evalJs(`document.querySelector('.pk-row[data-pick="acromion"]').click()`); await sleep(200);
  assert.equal(await p.evalJs(`document.querySelector('.pk-row[data-pick="acromion"]').dataset.on`), 'true');
  await p.evalJs(`document.querySelector('#pick [data-close]').click()`); await sleep(200);
  assert.equal(await p.evalJs(`document.querySelectorAll('.card').length`), 2);
  ok('從清單加入骨骼構造');

  // 編輯：標籤、打字、手寫（滑鼠＋觸控筆）
  await p.evalJs(`document.querySelector('.card[data-id="bone~acromion"] .card-open').click()`); await sleep(500);
  await p.evalJs(`(() => { const i = document.getElementById('edTagIn'); i.value = '考前'; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); })()`);
  await p.evalJs(`(() => { const t = document.getElementById('edText'); t.value = '肩胛棘末端'; t.dispatchEvent(new Event('input')); })()`);
  await p.evalJs(`(() => {
    const c = document.querySelector('.ink-live'), r = c.getBoundingClientRect();
    const ev = (t, id, type, x, y, pr) => c.dispatchEvent(new PointerEvent(t, { pointerId: id, pointerType: type, pressure: pr, clientX: r.left + x, clientY: r.top + y, bubbles: true, cancelable: true, isPrimary: true, button: 0, buttons: t === 'pointerup' ? 0 : 1 }));
    ev('pointerdown', 1, 'mouse', 50, 60, .5); for (let i = 0; i < 20; i++) ev('pointermove', 1, 'mouse', 50 + i * 10, 60 + i * 2, .5); ev('pointerup', 1, 'mouse', 250, 100, 0);
    ev('pointerdown', 2, 'pen', 60, 160, .3); for (let i = 0; i < 30; i++) ev('pointermove', 2, 'pen', 60 + i * 8, 160 + Math.sin(i / 3) * 20, .2 + i / 40); ev('pointerup', 2, 'pen', 300, 160, 0);
  })()`);
  await sleep(1200);
  assert.equal(await p.evalJs(`document.getElementById('edSaved').textContent`), '已存在這台裝置');
  assert.equal(await p.evalJs(`getComputedStyle(document.querySelector('.ink-live')).touchAction`), 'pan-x pan-y', '用過觸控筆後，手指改成捲動');
  // 復原／重做
  await p.evalJs(`document.querySelector('[data-act="undo"]').click()`);
  assert.equal(await p.evalJs(`document.querySelector('[data-act="redo"]').disabled`), false);
  await p.evalJs(`document.querySelector('[data-act="redo"]').click()`);
  await p.evalJs(`document.getElementById('edClose').click()`); await sleep(400);
  assert.ok(await p.evalJs(`document.querySelector('.card[data-id="bone~acromion"]').classList.contains('has-note')`), '有內容的卡片折一角');
  assert.ok(await p.evalJs(`[...document.querySelectorAll('#tagf .chip')].some(b => b.textContent.includes('考前'))`), '標籤篩選出現');
  ok('標籤、打字、手寫、復原重做、自動存檔');

  await p.reload(); await sleep(800);
  await p.evalJs(`document.querySelector('.card[data-id="bone~acromion"] .card-open').click()`); await sleep(800);
  assert.equal(await p.evalJs(`document.getElementById('edText').value`), '肩胛棘末端');
  assert.equal(await p.evalJs(`HubNotes.getBody('bone~acromion').then(b => b.ink && b.ink.s.length)`), 2);
  ok('重新整理後打字與手寫都還在');

  // 刪除要按兩次；同一個位置連點兩下（間隔不到半秒）不算確認；刪掉後提示上有「復原」
  await p.evalJs(`document.getElementById('edDel').click()`); await sleep(100);
  assert.equal(await p.evalJs(`HubNotes.list().length`), 2, '按一次不會刪');
  await p.evalJs(`document.getElementById('edDel').click()`); await sleep(500);
  assert.equal(await p.evalJs(`HubNotes.list().length`), 2, '連點兩下不算確認');
  await p.evalJs(`document.getElementById('edDel').click()`); await sleep(400);
  assert.equal(await p.evalJs(`HubNotes.list().length`), 1);
  ok('刪除要按兩次');
  assert.equal(await p.evalJs(`(document.querySelector('#toast.on button') || {}).textContent`), '復原');
  await p.evalJs(`document.querySelector('#toast button').click()`); await sleep(400);
  assert.equal(await p.evalJs(`HubNotes.list().length`), 2);
  assert.deepEqual(await p.evalJs(`HubNotes.getBody('bone~acromion').then(b => [b.text, b.ink && b.ink.s.length])`), ['肩胛棘末端', 2]);
  assert.deepEqual(await p.evalJs(`HubNotes.get('bone~acromion').tags`), ['考前']);
  ok('刪除後按「復原」：卡片、標籤、打字、手寫都回來');
  // b10 #11：toast 的「復原」只停 8 秒；之後還能在上方「最近刪除」復原（一天內）
  await p.evalJs(`document.querySelector('.card[data-id="bone~acromion"] .card-open').click()`); await sleep(800);
  await p.evalJs(`document.getElementById('edDel').click()`); await sleep(600);
  await p.evalJs(`document.getElementById('edDel').click()`); await sleep(400);
  await p.evalJs(`document.getElementById('toast').classList.remove('on')`); // 等同 8 秒後提示消失
  assert.equal(await p.evalJs(`document.querySelector('[data-testid="notes-restore"]').getBoundingClientRect().height >= 44`), true, '最近刪除的按鈕看得到、至少 44px');
  await p.evalJs(`document.querySelector('[data-testid="notes-restore"]').click()`); await sleep(400);
  assert.equal(await p.evalJs(`HubNotes.list().length`), 2);
  assert.deepEqual(await p.evalJs(`HubNotes.getBody('bone~acromion').then(b => [b.text, b.ink && b.ink.s.length])`), ['肩胛棘末端', 2]);
  assert.equal(await p.evalJs(`document.querySelectorAll('[data-testid="notes-restore"]').length`), 0, '復原後就不再列');
  ok('提示消失後還能從「最近刪除」復原');
  // b8 B8-09：匯出全部筆記（JSON，含手寫）
  const ex = await p.evalFn(async () => {
    let got = null, blob = null; const orig = HTMLAnchorElement.prototype.click, mk = URL.createObjectURL;
    URL.createObjectURL = (b) => { blob = b; return mk.call(URL, b); };
    HTMLAnchorElement.prototype.click = function () { got = { name: this.download }; };
    document.querySelector('[data-testid="notes-export"]').click();
    for (let i = 0; i < 50 && !got; i++) await new Promise(r => setTimeout(r, 100));
    HTMLAnchorElement.prototype.click = orig; URL.createObjectURL = mk;
    const j = JSON.parse(window.__bk = await blob.text());
    const c = j.cards.find(x => x.id === 'bone~acromion');
    return { name: got.name, kind: j.kind, n: j.cards.length, text: c.text, ink: c.ink && c.ink.s.length, tags: c.tags, toast: document.getElementById('toast').textContent };
  });
  assert.match(ex.name, /^筆記備份-\d{4}-\d\d-\d\d\.json$/);
  assert.deepEqual([ex.kind, ex.n, ex.text, ex.ink, ex.tags], ['ntuvm-notes', 2, '肩胛棘末端', 2, ['考前']]);
  assert.match(ex.toast, /已匯出 2 張筆記（含手寫）/);
  ok('匯出全部筆記：下載 JSON，內含打字、手寫與標籤');
  // b15 EXPORT-failBlank：內文讀不到的卡，檔案裡 text／ink 是 null（不是空白），匯入時才分得出來、不會拿空白蓋掉
  const exBad = await p.evalFn(async () => {
    let blob = null, got = false; const orig = HTMLAnchorElement.prototype.click, mk = URL.createObjectURL, gb = HubNotes.getBody;
    URL.createObjectURL = (b) => { blob = b; return mk.call(URL, b); };
    HTMLAnchorElement.prototype.click = function () { got = true; };
    HubNotes.getBody = id => id === 'bone~acromion' ? Promise.resolve({ text: '', ink: null, failed: true }) : gb(id);
    document.querySelector('[data-testid="notes-export"]').click();
    for (let i = 0; i < 50 && !got; i++) await new Promise(r => setTimeout(r, 100));
    HTMLAnchorElement.prototype.click = orig; URL.createObjectURL = mk; HubNotes.getBody = gb;
    const c = JSON.parse(window.__bad = await blob.text()).cards.find(x => x.id === 'bone~acromion');
    return [c.text, c.ink, document.getElementById('toast').textContent];
  });
  assert.deepEqual(exBad.slice(0, 2), [null, null]); assert.match(exBad[2], /其中 1 張讀不到內容/);
  ok('匯出時讀不到內文的卡：檔案裡是 null、提示講清楚（b15 EXPORT-failBlank）');
  // b16 N4 匯入筆記備份：格式、大小、id 檢查；讀不到內文的那張不蓋掉這台；刪掉的卡從備份救回來（含手寫）
  const imp = (text, size) => p.evalFn(async (text, size) => {
    const inp = document.querySelector('input[type="file"]'), dt = new DataTransfer(), toast = document.getElementById('toast');
    dt.items.add(new File([size ? new Uint8Array(size) : text], 'b.json', { type: 'application/json' }));
    toast.textContent = ''; inp.files = dt.files; inp.dispatchEvent(new Event('change'));
    for (let i = 0; i < 50 && !/匯入/.test(toast.textContent); i++) await new Promise(r => setTimeout(r, 100));
    return toast.textContent;
  }, text, size);
  assert.equal(await p.evalJs(`document.querySelector('[data-testid="notes-import"]').getBoundingClientRect().height >= 44`), true);
  assert.match(await imp('{"kind":"other","v":1,"cards":[]}'), /不是筆記備份檔.*沒有匯入/);
  assert.match(await imp('not json'), /不是筆記備份檔/);
  assert.match(await imp('', 31 * 1024 * 1024), /超過 30 MB.*沒有匯入/);
  const evil = JSON.stringify({ kind: 'ntuvm-notes', v: 1, cards: [
    { id: '__proto__', mod: '', key: '', text: 'x', updatedAt: 9e12 }, { id: 'constructor', mod: '', key: '', text: 'x', updatedAt: 9e12 },
    { id: 'bone~a/b', mod: 'bone', key: 'a/b', text: 'x', updatedAt: 9e12 }, { id: 'repro~femur', mod: 'bone', key: 'femur', text: 'x', updatedAt: 9e12 },
    { id: 'c~ok1', mod: '', key: '', en: 'Imported', text: '匯入的', updatedAt: 1e12, polluted: 1 }, JSON.parse(await p.evalJs('window.__bad')).cards.find(x => x.id === 'bone~acromion'),
    // b19 IMP-noDupCheck：同一個 id 第二張（就算比較新）略過；NEW-I2：Firestore 保留 id（__…__）、id 超過 160 字；I6：時間是 Infinity（1e309）、晚於現在＋1 天、createdAt 壞掉
    { id: 'c~ok1', mod: '', key: '', en: 'Dup', text: '重複的', updatedAt: 1.5e12 }, { id: '__a~b__', mod: '__a', key: 'b__', text: 'x', updatedAt: 1e12 },
    { id: 'repro~' + 'k'.repeat(155), mod: 'repro', key: 'k'.repeat(155), text: 'x', updatedAt: 1e12 }, { id: 'c~inf', mod: '', key: '', text: 'x', updatedAt: 'INF' },
    { id: 'c~far', mod: '', key: '', text: 'x', updatedAt: Date.now() + 2 * 864e5 }, { id: 'c~cinf', mod: '', key: '', text: 'x', updatedAt: 1e12, createdAt: 'INF' }] })
    .replace('"polluted":1', '"__proto__":{"polluted":1}').replace(/"INF"/g, '1e309');
  assert.match(await imp(evil), /已匯入 1 張筆記.*11 張格式不對或讀不到內容，略過/);
  assert.deepEqual(await p.evalJs(`[({}).polluted === undefined, Object.keys(HubNotes.items()).filter(k => !k.includes('~')), HubNotes.get('c~ok1').en]`), [true, [], 'Imported']);
  assert.equal(await p.evalJs(`HubNotes.getBody('bone~acromion').then(b => b.text)`), '肩胛棘末端', '讀不到內文的那張沒有拿空白蓋掉');
  // 這張刪掉、過了最近刪除的期限（等同雲端誤刪），用備份救回來
  const bk = await p.evalJs('window.__bk');
  await p.evalJs(`HubNotes.remove('bone~acromion')`);
  await p.evalJs(`(() => { const o = JSON.parse(localStorage.hub_notes_v1); o.items['bone~acromion'].delAt -= 25 * 3600e3; localStorage.hub_notes_v1 = JSON.stringify(o); })()`);
  await p.reload(); await sleep(1200);
  assert.equal(await p.evalJs(`HubNotes.get('bone~acromion')`), null);
  assert.match(await imp(bk), /^已匯入 1 張筆記；1 張這台已經是一樣或更新的版本，沒有動$/);
  assert.deepEqual(await p.evalJs(`HubNotes.getBody('bone~acromion').then(b => [b.text, b.ink && b.ink.s.length, HubNotes.get('bone~acromion').dirty, HubNotes.get('bone~acromion').tags])`), ['肩胛棘末端', 2, true, ['考前']]);
  assert.equal(await p.evalJs(`!!document.querySelector('.card[data-id="bone~acromion"]')`), true, '卡片牆上看得到');
  ok('匯入筆記備份：格式／大小／id 檢查、不拿空白蓋掉、刪掉的卡救回來並待同步（b16 N4）');
  // b16 N3：刪很多張時「最近刪除」只列 3 張＋「還有 n 張」，保留一天的說明直接看得到
  // b19 TRASH-cap4：剛好 3 張全列、沒有「還有」鈕；剛好 4 張時第 4 張收起來，一定要有「還有 1 張」可以展開
  const trashUi = () => p.evalJs(`[document.querySelectorAll('#tools [data-restore]').length, (document.querySelector('[data-testid="notes-trash-more"]') || {}).textContent || null]`);
  assert.equal(await p.evalJs(`HubNotes.trash().length`), 0);
  await p.evalJs(`(async () => { for (let i = 0; i < 3; i++) await HubNotes.remove(HubNotes.add({ mod: 'repro', key: 't' + i, en: 'Trash ' + i })); })()`); await sleep(300);
  assert.deepEqual(await trashUi(), [3, null]);
  await p.evalJs(`HubNotes.remove(HubNotes.add({ mod: 'repro', key: 't3', en: 'Trash 3' }))`); await sleep(300);
  assert.deepEqual(await trashUi(), [3, '還有 1 張']);
  await p.evalJs(`document.querySelector('[data-testid="notes-trash-more"]').click()`); await sleep(200);
  assert.deepEqual(await trashUi(), [4, '收起']);
  await p.evalJs(`document.querySelector('[data-testid="notes-trash-more"]').click()`); await sleep(200);
  await p.evalJs(`(async () => { for (let i = 0; i < 26; i++) await HubNotes.remove(HubNotes.add({ mod: 'repro', key: 'k' + i, en: 'Structure ' + i })); })()`); await sleep(300);
  const tr = await p.evalJs(`(() => { const T = document.getElementById('tools'), m = document.querySelector('[data-testid="notes-trash-more"]'); return [T.querySelectorAll('[data-restore]').length, m.textContent, m.getAttribute('aria-expanded'), T.querySelector('.lbl').textContent, m.getBoundingClientRect().height >= 44]; })()`);
  assert.deepEqual(tr, [3, '還有 27 張', 'false', '最近刪除（一天內可以復原）', true]);
  await p.evalJs(`document.querySelector('[data-testid="notes-trash-more"]').click()`); await sleep(200);
  assert.deepEqual(await p.evalJs(`[document.querySelectorAll('#tools [data-restore]').length, document.querySelector('[data-testid="notes-trash-more"]').textContent]`), [30, '收起']);
  await p.evalJs(`document.querySelector('[data-testid="notes-trash-more"]').click()`); await sleep(200);
  assert.equal(await p.evalJs(`document.querySelectorAll('#tools [data-restore]').length`), 3);
  ok('最近刪除只列 3 張、其餘收起來（剛好 3／4 張的邊界也對），一天內可復原的說明看得到（b16 N3、b19 TRASH-cap4）');
  assert.deepEqual(jsErrors(p), []);
  await p.close();

  // ---- 臨時筆記區：✎ 按一下打開、跟著選取的構造、寫了才建卡（帶標示等級）、再按一下到完整筆記區且能回來 ----
  const r = await br.newPage(); await r.setViewport(1366, 900);
  await r.goto(srv.baseUrl + '/repro/#atlas'); await sleep(1500);
  await r.evalJs(`document.querySelector('[data-rt="units"]').click()`); await sleep(200);
  await r.evalJs(`document.querySelector('#rail .row[data-unit]').click()`); await sleep(300);
  const k1 = await r.evalJs(`VR.selected()`);
  await r.evalJs(`document.querySelector('.notes-link').click()`); await sleep(800);
  assert.equal(await r.evalJs(`document.querySelector('.qn').hidden`), false, '按一下打開臨時筆記');
  assert.equal(await r.evalJs(`HubNotes.list().length`), 0, '只打開不會建卡');
  await r.evalJs(`(() => { const t = document.querySelector('.qn-text'); t.value = '邊看圖邊記'; t.dispatchEvent(new Event('input')); })()`); await sleep(1100);
  const c1 = await r.evalJs(`HubNotes.get('repro~${k1}')`);
  assert.ok(c1 && c1.hasText && c1.tier, '寫了之後建卡，並記下標示等級');
  const two = await r.evalJs(`getComputedStyle(document.querySelector('.qn-grid')).gridTemplateColumns.split(' ').length`);
  assert.equal(two, 2, '卡片兩個一排');
  await r.evalJs(`document.querySelectorAll('#rail .row[data-unit]')[2].click()`); await sleep(500);
  assert.equal(await r.evalJs(`document.querySelector('.qn-text').value`), '', '換構造後換成那個構造的卡');
  assert.ok(await r.evalJs(`[...document.querySelectorAll('#qlist, .search')].length > 0`));
  await r.evalJs(`(() => { const i = document.getElementById('q'); i.value = 'tunic'; i.dispatchEvent(new Event('input')); })()`); await sleep(200);
  assert.ok(await r.evalJs(`document.querySelectorAll('#qlist .s-tier').length > 0`), '搜尋結果顯示標示等級');
  await r.evalJs(`document.querySelector('.notes-link').click()`); await sleep(1500);
  assert.match(await r.evalJs(`location.pathname`), /\/notes\/$/, '再按一下到完整筆記區');
  assert.equal(await r.evalJs(`document.getElementById('backLink').hidden`), false, '完整筆記區有「回到單元」');
  assert.match(await r.evalJs(`document.getElementById('backLink').getAttribute('href')`), /\/repro\/#atlas\//);
  assert.ok(await r.evalJs(`document.querySelectorAll('.card .tag.tier').length > 0`), '卡片顯示標示等級');
  assert.ok(await r.evalJs(`document.querySelectorAll('#tierf [data-tier]').length > 0`), '可以依標示等級篩選');
  assert.deepEqual(jsErrors(r), []);
  ok('臨時筆記區、標示等級、回到單元');
  await r.close();

  // ---- iPad 直向與手機：44px、沒有橫向捲動 ----
  for (const [w, h, name] of [[834, 1194, 'iPad 直向'], [390, 844, '手機']]) {
    const q = await br.newPage(); await q.setViewport(w, h, { mobile: true, hasTouch: true });
    await q.goto(srv.baseUrl + '/notes/'); await sleep(500);
    await q.evalJs(`HubNotes.add({ mod: 'repro', key: 'testis', en: 'Testis', zh: '睪丸', href: 'unit/testis', tags: ['考前'] })`);
    await q.reload(); await sleep(600);
    assert.equal(await q.evalJs(`document.documentElement.scrollWidth > innerWidth`), false, name + '沒有橫向捲動');
    await q.evalJs(`document.querySelector('.card-open').click()`); await sleep(600);
    const small = await q.evalJs(`[...document.querySelectorAll('.top button, .top a, .card-go, #ed button, #ed a, #ed input')].filter(e => e.offsetParent && getComputedStyle(e).visibility !== 'hidden').map(e => { const r = e.getBoundingClientRect(); return [e.className || e.id, Math.round(r.width), Math.round(r.height)]; }).filter(x => x[1] < 44 || x[2] < 44)`);
    assert.deepEqual(small, [], name + '觸控目標至少 44px');
    assert.equal(await q.evalJs(`getComputedStyle(document.querySelector('.ink-live')).touchAction`), 'none', name + '沒碰過觸控筆時手指可以畫');
    assert.deepEqual(jsErrors(q), []);
    ok(name + '：版面與觸控目標');
    await q.close();
  }
  console.log(n + ' passed');
} finally {
  await br.close(); srv.close();
}
