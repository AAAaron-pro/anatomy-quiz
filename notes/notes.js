/* 筆記區：自己挑的構造捷徑卡（英文名、中文名、標籤），點開可以打字或手寫／畫畫。
   卡片存在本機（shared/notes-store.js），登入後同步到 Firestore（shared/notes-sync.js）。 */
import { createInk } from './ink.js?v=2b59527c';
import { syncNotes, syncState } from '../shared/notes-sync.js?v=5982cd50';
import { signIn } from '../shared/cloud.js?v=0a20cb2e';

const N = window.HubNotes;
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const UNITS = (window.HUB_UNITS || []).filter(u => u.ready);
const MODS = Object.create(null); UNITS.forEach(u => { MODS[u.id] = u.name.replace(/系統$/, ''); }); // 沒有原型：mod 是 constructor／__proto__ 也不會被當成單元
const modName = m => MODS[m] || '自訂';
const modKey = m => MODS[m.mod] ? m.mod : '-'; // 篩選用：不屬於任何單元的卡都算「自訂」
const uc = m => MODS[m] ? 'var(--u-' + m + ')' : 'var(--u-free)';
const enName = s => String(s || '').replace(/(^|\s)\S/g, c => c.toUpperCase()).replace(/ Of /g, ' of ').replace(/ And /g, ' and ');
const hrefOf = m => m.mod && MODS[m.mod] ? '../' + m.mod + '/' + (m.href ? '#' + m.href : '') : '';
const isLocked = id => window.hubLocked && window.hubLocked(id);

let toastT = 0;
// act＝[按鈕文字, 動作]：帶一顆按鈕的提示（刪除後的「復原」），停久一點
function toast(t, act) {
  const el = $('toast'); el.textContent = t;
  if (act) { const b = document.createElement('button'); b.type = 'button'; b.textContent = act[0]; b.addEventListener('click', () => { el.classList.remove('on'); act[1](); }); el.appendChild(b); }
  (document.querySelector('dialog[open]') || document.body).appendChild(el); // 對話框開著時要放進去，不然會被蓋在底下看不到
  el.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), act ? 8000 : Math.max(2800, t.length * 110));
}

// ---------- 篩選與卡片牆 ----------
const F = { q: '', mod: '', tag: '', tiers: ['key', 'note', 'base'] }; // tiers：標示等級多選，三個都選＝不篩（使用者 2026-12-03）
const TIERS = [['key', '醒目標示'], ['note', '重要單字'], ['base', '一般標註']]; // 篩選用的通稱；卡片上顯示各單元自己的稱呼（骨骼是「講義重點／圖上標註」）
const tierTag = m => { const t = TIERS.find(x => x[0] === m.tier); return t ? '<span class="tag tier t-' + t[0] + '"><i></i>' + esc(m.tierLabel || t[1]) + '</span>' : ''; }; // 只認得三種等級，其他值不進 class
try {
  const o = JSON.parse(sessionStorage.getItem('hub_notes_filter') || '{}') || {};
  ['q', 'mod', 'tag'].forEach(k => { if (typeof o[k] === 'string') F[k] = o[k]; });
  if (Array.isArray(o.tiers)) { const a = TIERS.map(t => t[0]).filter(t => o.tiers.indexOf(t) >= 0); if (a.length) F.tiers = a; }
} catch (e) {}
const tierAll = a => TIERS.every(t => a.indexOf(t[0]) >= 0);
const tierPass = (a, t) => tierAll(a) || a.indexOf(t) >= 0;
function tierToggle(a, t) { // 最後一個不能取消，避免整片空白
  const i = a.indexOf(t);
  if (i >= 0 && a.length === 1) { toast('至少要留一個標示等級'); return false; }
  if (i >= 0) a.splice(i, 1); else a.push(t);
  return true;
}
const saveF = () => { try { sessionStorage.setItem('hub_notes_filter', JSON.stringify(F)); } catch (e) {} };
$('q').value = F.q || '';

function match(m) {
  if (F.mod && modKey(m) !== F.mod) return false;
  if (F.tag && (m.tags || []).indexOf(F.tag) < 0) return false;
  if (!tierPass(F.tiers, m.tier)) return false;
  const q = (F.q || '').trim().toLowerCase();
  if (!q) return true;
  return [m.en, m.zh, modName(m.mod), m.tierLabel].concat(m.tags || []).some(x => String(x || '').toLowerCase().indexOf(q) >= 0);
}

let fresh = null;
const els = new Map(); // id → { el, sig }：卡片節點留著重用，搜尋／篩選／關閉編輯器只增減有變的節點，不整面重建
function cardEl(m) {
  const sig = cardHtml(m); // 簽名＝卡片 HTML 本身：卡上顯示的任何欄位變了都會重建（同步合起來的標籤、接過來的內文不改 updatedAt，b10 #4）
  let c = els.get(m.id);
  if (!c || c.sig !== sig) { const t = document.createElement('template'); t.innerHTML = sig; c = { el: t.content.firstChild, sig }; els.set(m.id, c); }
  return c.el;
}
function render() {
  const all = N.list(), list = all.filter(match), grid = $('grid');
  $('count').textContent = all.length ? (list.length === all.length ? all.length + ' 張' : list.length + ' / ' + all.length + ' 張') : '';
  // 單元篩選：只列出有卡片的單元
  const mods = Object.create(null); all.forEach(m => { const k = modKey(m); mods[k] = (mods[k] || 0) + 1; });
  if (F.mod && !mods[F.mod]) F.mod = '';
  const order = UNITS.map(u => u.id).concat(['-']).filter(m => mods[m]);
  $('mods').innerHTML = order.length > 1 ? '<button type="button" class="chip" data-mod="" aria-pressed="' + !F.mod + '">全部</button>' +
    order.map(m => '<button type="button" class="chip" data-mod="' + m + '" style="--uc:' + uc(m) + '" aria-pressed="' + (F.mod === m) + '"><span class="sw"></span>' + modName(m) + '<i>' + mods[m] + '</i></button>').join('') : '';
  const tags = N.tags();
  if (F.tag && !tags.some(t => t[0] === F.tag)) F.tag = '';
  const tiers = {}; all.forEach(m => { if (m.tier) tiers[m.tier] = (tiers[m.tier] || 0) + 1; });
  $('tierf').innerHTML = TIERS.some(t => tiers[t[0]]) ? '<span class="lbl">標示</span>' + TIERS.filter(t => tiers[t[0]]).map(t => '<button type="button" class="chip tier-chip t-' + t[0] + '" data-tier="' + t[0] + '" aria-pressed="' + (F.tiers.indexOf(t[0]) >= 0) + '"><span class="sw"></span>' + t[1] + '<i>' + tiers[t[0]] + '</i></button>').join('') : '';
  $('tagf').innerHTML = tags.length ? '<span class="lbl">標籤</span>' + tags.slice(0, 16).map(t => '<button type="button" class="chip" data-tag="' + esc(t[0]) + '" aria-pressed="' + (F.tag === t[0]) + '">#' + esc(t[0]) + '<i>' + t[1] + '</i></button>').join('') : '';
  saveF();
  renderTools(all.length);

  if (!all.length) {
    els.clear();
    grid.innerHTML = '<div class="empty" data-testid="notes-empty">' + demoCard() + '<strong>還沒有筆記卡</strong><p>把想常回頭看的構造做成一張小卡：卡上只放英文、中文和標籤，點開就能打字或用 iPad 手寫、畫圖，右上角的箭頭直接跳到那個構造。</p><p>可以在這裡按「新增卡片」，也可以在單元頁按「＋ 筆記卡」。</p><button type="button" class="btn primary" data-add>＋ 新增第一張卡片</button></div>';
    return;
  }
  if (!list.length) { grid.innerHTML = '<div class="empty"><strong>沒有符合的卡片</strong><button type="button" class="btn" data-reset>清除篩選</button></div>'; return; }
  const want = list.map(cardEl), keep = new Set(want);
  let ref = grid.firstChild;
  const skip = () => { while (ref && !keep.has(ref)) { const n = ref.nextSibling; ref.remove(); ref = n; } };
  for (const el of want) { skip(); if (el === ref) ref = ref.nextSibling; else grid.insertBefore(el, ref); }
  skip();
  if (els.size > all.length) { const ids = new Set(all.map(m => m.id)); els.forEach((v, id) => { if (!ids.has(id)) els.delete(id); }); }
  if (fresh) { const c = els.get(fresh), el = c && c.el.isConnected && c.el; if (el) { el.classList.add('fresh'); el.addEventListener('animationend', () => el.classList.remove('fresh'), { once: true }); el.scrollIntoView({ block: 'nearest' }); } fresh = null; }
}
function cardHtml(m) {
  const go = hrefOf(m), locked = m.mod && isLocked(m.mod);
  return '<article class="card' + (m.hasText || m.hasInk ? ' has-note' : '') + '" data-id="' + esc(m.id) + '" style="--uc:' + uc(m.mod) + '" data-testid="note-card">' +
    '<button type="button" class="card-open" data-open="' + esc(m.id) + '" aria-label="打開筆記：' + esc((m.en || '') + ' ' + (m.zh || '')) + '">' +
      '<span class="en">' + esc(m.en || '（未命名）') + '</span><span class="zh">' + esc(m.zh || '') + '</span>' +
      '<span class="tags">' + (m.mod ? '<span class="tag mod">' + esc(modName(m.mod)) + '</span>' : '') + tierTag(m) + (m.tags || []).map(t => '<span class="tag">#' + esc(t) + '</span>').join('') + '</span>' +
    '</button>' +
    (go && !locked ? '<a class="card-go" href="' + esc(go) + '" aria-label="前往 ' + esc(m.en || m.zh) + '" title="前往構造"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17L17 7M9 7h8v8"/></svg></a>' : '') +
    '<span class="fold" aria-hidden="true"></span></article>';
}
function demoCard() {
  return '<div class="demo"><article class="card has-note" style="--uc:var(--u-repro);text-align:left"><span class="card-open"><span class="en">Ductus deferens</span><span class="zh">輸精管</span><span class="tags"><span class="tag mod">生殖</span><span class="tag">#考前</span></span></span><span class="fold"></span></article></div>';
}

document.addEventListener('click', e => {
  const t = e.target;
  let el;
  if ((el = t.closest('[data-mod]')) && el.closest('#mods')) { F.mod = el.dataset.mod; render(); return; }
  if ((el = t.closest('[data-tier]')) && el.closest('#tierf')) { if (tierToggle(F.tiers, el.dataset.tier)) render(); return; }
  if ((el = t.closest('[data-tag]')) && el.closest('#tagf')) { F.tag = F.tag === el.dataset.tag ? '' : el.dataset.tag; render(); return; }
  if ((el = t.closest('[data-open]'))) { openEditor(el.dataset.open); return; }
  if (t.closest('[data-add]') || t.closest('#addBtn')) { openPicker(); return; }
  if (t.closest('[data-reset]')) { F.q = ''; F.mod = ''; F.tag = ''; F.tiers = ['key', 'note', 'base']; $('q').value = ''; render(); return; }
  if ((el = t.closest('[data-restore]'))) { restoreCard(el.dataset.restore); return; }
  if (t.closest('[data-export]')) { exportAll(); return; }
  if (t.closest('[data-import]')) { picker.click(); return; }
  if (t.closest('[data-trash-more]')) { trashAll = !trashAll; render(); return; }
});

// ---------- 備份（匯出）與最近刪除 ----------
// 筆記只有這台裝置與雲端兩份，雲端誤刪就救不回來：可以整包下載成 JSON（含手寫）自己留一份（b8 B8-09），也能匯入回來（b16 N4）。
// 刪掉的卡一天內內文還留著（notes-store.js TRASH_MS）：toast 的「復原」只停 8 秒，這裡一直列到真的清掉為止（b10 #11）；
// 只列最近 3 張，其餘收在「還有 n 張」（b16 N3：刪很多張時不可以把卡片牆推到看不到）
const tools = document.createElement('div');
tools.className = 'chips'; tools.id = 'tools'; tools.setAttribute('role', 'group'); tools.setAttribute('aria-label', '備份與復原');
document.querySelector('.filters').appendChild(tools);
let trashAll = false;
function renderTools(n) {
  const tr = N.trash(), more = trashAll ? 0 : Math.max(0, tr.length - 3);
  tools.innerHTML = (n ? '<button type="button" class="chip" data-export data-testid="notes-export">匯出全部筆記</button>' : '') +
    '<button type="button" class="chip" data-import data-testid="notes-import">匯入備份</button>' +
    (tr.length ? '<span class="lbl">最近刪除（一天內可以復原）</span>' + tr.slice(0, tr.length - more).map(x => '<button type="button" class="chip" data-restore="' + esc(x.id) + '" aria-label="復原 ' + esc(x.en || x.zh || '卡片') + '" data-testid="notes-restore">↺ ' + esc(x.en || x.zh || '（未命名）') + '</button>').join('') +
      (tr.length > 3 ? '<button type="button" class="chip" data-trash-more aria-expanded="' + trashAll + '" data-testid="notes-trash-more">' + (more ? '還有 ' + more + ' 張' : '收起') + '</button>' : '') : '');
}
function restoreCard(id) {
  const x = N.trash().find(c => c.id === id), name = (x && (x.en || x.zh)) || '卡片';
  if (N.restore(id)) { fresh = id; render(); toast('已復原：' + name); } else toast('復原不了：這張卡已經重新建立或超過期限');
}
let exporting = false;
async function exportAll() {
  if (exporting) return; exporting = true;
  try {
    const cards = []; let bad = 0;
    for (const m of N.list()) {
      const b = await N.getBody(m.id);
      if (b.failed) bad++;
      cards.push({ id: m.id, mod: m.mod || '', key: m.key || '', en: m.en || '', zh: m.zh || '', href: m.href || '', tags: m.tags || [], createdAt: m.createdAt, updatedAt: m.updatedAt, text: b.failed ? null : b.text, ink: b.failed ? null : b.ink });
    }
    const d = new Date(), day = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify({ kind: 'ntuvm-notes', v: 1, exportedAt: d.toISOString(), cards })], { type: 'application/json' }));
    a.download = '筆記備份-' + day + '.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    toast(bad ? '已匯出 ' + cards.length + ' 張；其中 ' + bad + ' 張讀不到內容（這台裝置的筆記資料庫打不開），檔案裡只有名稱與標籤' : '已匯出 ' + cards.length + ' 張筆記（含手寫）');
  } finally { exporting = false; }
}
// 匯入：只收「匯出全部筆記」的格式；id 要和匯出時一樣（構造卡＝單元~構造、自訂卡＝c~…），不可以含 /（雲端文件路徑）或碰到物件原型的名字
const IMPORT_MAX = 30 * 1024 * 1024;
const picker = Object.assign(document.createElement('input'), { type: 'file', accept: '.json,application/json', hidden: true });
picker.addEventListener('change', () => { const f = picker.files[0]; picker.value = ''; importFile(f); });
document.body.appendChild(picker);
// id 也是雲端的文件 id：≤160 字、不可以是 Firestore 保留的 __…__（b19 NEW-I2）。時間要是有限的數字、不晚於現在＋1 天（1e309 會變 Infinity，b19 I6）
const okTime = (t, now) => Number.isFinite(t) && t > 0 && t <= now + 864e5;
const okCard = c => c && typeof c === 'object' && typeof c.id === 'string' && c.id.length <= 160 && !c.id.includes('/') && !/^__.*__$/.test(c.id) && typeof c.mod === 'string' && typeof c.key === 'string' &&
  (c.key ? c.mod && c.id === c.mod + '~' + c.key : /^c~[\w-]{1,80}$/.test(c.id)) && typeof c.text === 'string' && okTime(+c.updatedAt, Date.now()) && (!c.createdAt || okTime(+c.createdAt, Date.now()));
async function importFile(f) {
  if (!f) return;
  if (f.size > IMPORT_MAX) { toast('檔案超過 30 MB，不是筆記備份，沒有匯入'); return; }
  let j = null; try { j = JSON.parse(await f.text()); } catch (e) {}
  if (!j || j.kind !== 'ntuvm-notes' || j.v !== 1 || !Array.isArray(j.cards)) { toast('這不是筆記備份檔（要用「匯出全部筆記」存下來的 .json），沒有匯入'); return; }
  const docs = [], seen = new Set(); let bad = 0; // text 是 null＝匯出時讀不到內容：不可以拿空白蓋掉這台的
  for (const c of j.cards) {
    if (!okCard(c) || seen.has(c.id)) { bad++; continue; }
    seen.add(c.id);
    docs.push([c.id, { mod: c.mod, key: c.key, en: c.en, zh: c.zh, href: c.href, tags: c.tags, createdAt: +c.createdAt || +c.updatedAt, updatedAt: +c.updatedAt, text: c.text, ink: c.ink && typeof c.ink === 'object' ? JSON.stringify(c.ink) : '' }]);
  }
  const r = await N.importCards(docs);
  render();
  toast([r.ok ? '已匯入 ' + r.n + ' 張筆記' : '有些筆記寫不進這台裝置（儲存空間滿了？），已匯入 ' + r.n + ' 張',
    r.kept.length ? r.kept.length + ' 張這台也改過，原本的另存成「衝突副本」卡' : '', r.old ? r.old + ' 張這台已經是一樣或更新的版本，沒有動' : '',
    bad ? bad + ' 張格式不對或讀不到內容，略過' : ''].filter(Boolean).join('；'));
}
$('q').addEventListener('input', e => { F.q = e.target.value; render(); });
addEventListener('hubnotes-change', e => {
  const d = e.detail || {};
  if (!edId || d.remote) render();
  if (d.remote && edId && (d.ids || []).indexOf(edId) >= 0) reloadEditor(); // 別的分頁或雲端改了正開著的這張卡
});
// 卡片清單寫不進這台裝置（儲存空間滿了）或讀出來是壞的：要講，不可以裝作存好了
function storeNote(why) {
  return why === 'corrupt' ? (N.health().corrupt === 'lost' ? '這台裝置的卡片清單讀不出來，也備份不了（儲存空間滿了）。為了不蓋掉它，現在的修改都不會存；請先清出空間再重新整理。'
    : '這台裝置的卡片清單有讀不出來的地方：原始資料已另存一份備份，讀得出來的卡片照常使用。')
    : '沒存到：這台裝置的儲存空間滿了，卡片清單寫不進去（重新整理後這次的修改會不見）。請先清出空間。';
}
addEventListener('hubnotes-store', e => { if (!e.detail.ok) { toast(storeNote(e.detail.why)); if (edId) setSaved('沒存到：這台裝置的儲存空間滿了'); } });

// ---------- 同步狀態 ----------
// 狀態 → [完整文字, 手機頂列放得下的短字, 補充說明]
const SYNC = {
  local: ['只存在這台裝置・登入同步', '登入', '按這裡用 Google 登入，筆記會在你的裝置之間同步'],
  busy: ['同步中…', '同步中', ''],
  ok: ['已同步', '已同步', ''],
  err: ['同步失敗，會自動重試', '同步失敗', '網路恢復後會自己再試，也可以按這裡馬上重試'],
  rules: ['雲端還沒開放筆記，先存在這台裝置', '雲端未開', 'Firestore 規則還沒加上筆記集合，發布後就會同步'],
  other: ['這台裝置的筆記屬於另一個帳號，沒有同步', '帳號不同', '這台裝置上的筆記是用另一個 Google 帳號同步的，目前登入的帳號不會讀寫它們。要繼續同步：到首頁按顯示你名字的那顆登入鈕登出，再用原本的帳號登入。'],
  big: ['有卡片存不上雲端（太大或被拒收）', '有卡未上雲', '']
};
let syncMore = '';
function showSync(s, err) {
  const t = SYNC[s] || [s, s, ''];
  syncMore = (s === 'err' || s === 'big') && err ? String(err) : t[2];
  $('sync').dataset.s = s;
  $('syncTxt').textContent = t[0]; $('syncShort').textContent = t[1];
  $('sync').setAttribute('aria-label', '同步狀態：' + t[0]);
  $('sync').title = t[0] + (syncMore ? '：' + syncMore : '');
}
addEventListener('hubnotes-sync', e => showSync(e.detail.state, e.detail.error));
addEventListener('hubnotes-conflict', e => { toast(e.detail.text); render(); });
showSync(syncState().state, syncState().error);
$('sync').addEventListener('click', async () => {
  const s = syncState().state;
  if (s === 'local') { try { await signIn(); } catch (err) { toast(err.message || '登入失敗'); } return; }
  if (s === 'busy') return;
  if (s === 'other' || s === 'big') toast(SYNC[s][0] + (syncMore ? '：' + syncMore : '')); // 手機沒有滑鼠提示，按了要看得到原因
  if (s !== 'other') syncNotes();
});

// ---------- 新增卡片 ----------
const DATA = {};
function loadData(mod) {
  if (DATA[mod]) return DATA[mod];
  return (DATA[mod] = new Promise((res, rej) => {
    const prev = window.VR_DATA, s = document.createElement('script');
    s.src = '../' + mod + '/data.js?v=e99fe184';
    s.onload = () => {
      const d = window.VR_DATA; window.VR_DATA = prev; s.remove();
      if (!d || !d.units) { delete DATA[mod]; rej(new Error('資料格式不對')); return; }
      const rank = { key: 0, note: 1, base: 2, ref: 3 }, tt = (d.meta && d.meta.tierText) || {};
      const tl = { key: tt.key ? tt.key[0] : '醒目標示', note: '重要單字', base: tt.base ? tt.base[0] : '一般標註', ref: '背景構造' };
      res(Object.keys(d.units).map(k => d.units[k]).filter(u => !u.generic).map(u => {
        const a = (u.apps || [])[0];
        return { k: u.key, en: enName(u.en), zh: u.zh || '', tier: u.tier, tl: tl[u.tier] || '', r: rank[u.tier] == null ? 4 : rank[u.tier], href: u.content ? 'unit/' + u.key : a ? 'atlas/' + a.fig + '/' + a.view + '/' + u.key : 'unit/' + u.key };
      }).sort((a, b) => a.r - b.r || a.en.localeCompare(b.en)));
    };
    s.onerror = () => { s.remove(); delete DATA[mod]; rej(new Error('載入失敗')); };
    document.head.appendChild(s);
  }));
}
const PK = { mod: '', tiers: ['key', 'note', 'base'] };
function pickMods() { return UNITS.filter(u => !isLocked(u.id)); }
function openPicker() {
  const ms = pickMods();
  if (!PK.mod || !ms.some(u => u.id === PK.mod)) PK.mod = (ms[0] || {}).id || '';
  $('pkMods').innerHTML = ms.map(u => '<button type="button" class="chip" data-pk="' + u.id + '" style="--uc:var(--u-' + u.id + ')" aria-pressed="' + (PK.mod === u.id) + '"><span class="sw"></span>' + esc(modName(u.id)) + '</button>').join('');
  const pkTiers = () => { $('pkTier').innerHTML = '<span class="lbl">標示</span>' + TIERS.map(t => '<button type="button" class="chip tier-chip t-' + t[0] + '" data-pkt="' + t[0] + '" aria-pressed="' + (PK.tiers.indexOf(t[0]) >= 0) + '"><span class="sw"></span>' + t[1] + '</button>').join(''); };
  pkTiers();
  $('pkQ').value = '';
  $('pick').showModal();
  renderPick();
  if (matchMedia('(pointer:fine)').matches) $('pkQ').focus();
}
async function renderPick() {
  const mod = PK.mod, q = $('pkQ').value.trim().toLowerCase(), ul = $('pkList');
  const free = '<li><button type="button" class="pk-row free" data-free><span class="nm"><b>空白卡片</b><span>自己填英文、中文，不連到構造</span></span><span class="st">＋ 新增</span></button></li>';
  if (!mod) { ul.innerHTML = free; return; }
  ul.innerHTML = free + '<li class="pk-note">載入構造清單…</li>';
  let list;
  try { list = await loadData(mod); } catch (e) { if (PK.mod === mod) ul.innerHTML = free + '<li class="pk-note">' + esc(modName(mod)) + '的構造清單載入失敗（' + esc(e.message) + '），請確認網路後再試。</li>'; return; }
  if (PK.mod !== mod) return;
  const hits = list.filter(u => tierPass(PK.tiers, u.tier) && (!q || u.en.toLowerCase().indexOf(q) >= 0 || u.zh.toLowerCase().indexOf(q) >= 0));
  const shown = hits.slice(0, 80);
  ul.innerHTML = free + shown.map(u => {
    const on = N.has(mod, u.k);
    return '<li><button type="button" class="pk-row" data-pick="' + esc(u.k) + '" data-on="' + on + '"><span class="nm"><b>' + esc(u.en) + '</b><span>' + esc(u.zh) + '</span></span>' + tierTag({ tier: u.tier, tierLabel: u.tl }) + '<span class="st">' + (on ? '✓ 已加入' : '＋ 加入') + '</span></button></li>';
  }).join('') + (hits.length > shown.length ? '<li class="pk-note">還有 ' + (hits.length - shown.length) + ' 個，輸入關鍵字縮小範圍。</li>' : !hits.length ? '<li class="pk-note">找不到「' + esc(q) + '」。</li>' : '');
}
$('pkQ').addEventListener('input', renderPick);
$('pick').addEventListener('click', async e => {
  const t = e.target; let el;
  if (t === $('pick') || t.closest('[data-close]')) { $('pick').close(); return; }
  if ((el = t.closest('[data-pkt]'))) { if (tierToggle(PK.tiers, el.dataset.pkt)) { $('pkTier').querySelectorAll('[data-pkt]').forEach(b => b.setAttribute('aria-pressed', String(PK.tiers.indexOf(b.dataset.pkt) >= 0))); renderPick(); } return; }
  if ((el = t.closest('[data-pk]'))) { PK.mod = el.dataset.pk; $('pkMods').querySelectorAll('[data-pk]').forEach(b => b.setAttribute('aria-pressed', String(b === el))); renderPick(); return; }
  if (t.closest('[data-free]')) { const id = N.add({ mod: '', en: '', zh: '' }); $('pick').close(); fresh = id; render(); openEditor(id, true); return; }
  if ((el = t.closest('[data-pick]'))) {
    const mod = PK.mod, k = el.dataset.pick, list = await loadData(mod), u = list.find(x => x.k === k);
    if (!u) return;
    if (N.has(mod, k)) { $('pick').close(); openEditor(N.idFor(mod, k)); return; }
    fresh = N.add({ mod, key: k, en: u.en, zh: u.zh, tier: u.tier, tierLabel: u.tl, href: u.href });
    el.dataset.on = 'true'; el.querySelector('.st').textContent = '✓ 已加入';
    toast('已加入：' + u.en + ' ' + u.zh);
  }
});

// ---------- 編輯卡片 ----------
// gen／savedGen：改了幾次、存到第幾次（不相等＝還有沒存的）；ES＝這次打開的編輯器狀態（N.save 的 ed：內文版本、已提醒過的上限等級）
let edId = null, ink = null, saveT = 0, nameT = 0, delArm = 0, armAt = 0, loading = false, gen = 0, savedGen = 0, ES = { base: undefined, warned: 0 }, giveUp = false;
const unsaved = () => gen !== savedGen;
function setSaved(t) { $('edSaved').textContent = t; }
function scheduleSave() { if (loading) return; gen++; setSaved('編輯中…'); clearTimeout(saveT); saveT = setTimeout(flush, 700); }
async function flush(leaving) {
  clearTimeout(saveT); saveT = 0;
  if (!edId || loading || !unsaved()) return;
  const id = edId, g = gen, body = { text: $('edText').value, ink: ink.get(), bak: ink.cleared() };
  const r = await N.save(id, body, leaving === true, ES); // 和臨時筆記共用（shared/notes-store.js）
  if (edId !== id) return;
  if (r.ok) { savedGen = Math.max(savedGen, g); giveUp = false; }
  if (r.tips.length) toast(r.tips.join('；'));
  if (!unsaved() || r.code !== 'ok') setSaved(r.saved);
}
function renderTags() {
  const m = N.get(edId); if (!m) return;
  const mine = m.tags || [], sug = N.tags().map(t => t[0]).filter(t => mine.indexOf(t) < 0).slice(0, 6);
  $('edTagList').innerHTML = (m.mod ? '<span class="tag mod">' + esc(modName(m.mod)) + '</span>' : '') +
    mine.map(t => '<span class="tag">#' + esc(t) + '<button type="button" data-untag="' + esc(t) + '" aria-label="拿掉標籤 ' + esc(t) + '">×</button></span>').join('');
  $('edSug').innerHTML = sug.map(t => '<button type="button" data-addtag="' + esc(t) + '">#' + esc(t) + '</button>').join('');
}
function addTag(raw) {
  const m = N.get(edId); if (!m) return;
  const add = String(raw).split(/[,，、#\s]+/).map(s => s.trim()).filter(Boolean);
  if (!add.length) return;
  N.update(edId, { tags: (m.tags || []).concat(add) });
  if (N.get(edId).tags.length === (m.tags || []).length && m.tags.length >= 20) toast('一張卡最多 20 個標籤');
  renderTags();
}
// 標籤框是固定的一個 input（不跟著標籤重畫），送出前先清空：失焦時才不會把同一串字再加一次
function commitTag() { const i = $('edTagIn'), v = i.value; i.value = ''; if (v.trim()) addTag(v); }
function flushNames() { // 名稱：停手 600ms、離開欄位、關閉或離開頁面時才寫進清單（不是每敲一個字整包重寫）
  if (!nameT) return;
  clearTimeout(nameT); nameT = 0;
  const m = edId && N.get(edId); if (!m) return;
  const en = $('edEn').value, zh = $('edZh').value;
  if (en !== m.en || zh !== m.zh) N.update(edId, { en, zh });
}
async function openEditor(id, focusName) {
  const m = N.get(id); if (!m) return;
  if (edId && edId !== id) { commitTag(); flushNames(); await flush(); }
  edId = id; loading = true; gen = savedGen = 0; ES = { base: m.bv, warned: 0 }; giveUp = false;
  const go = hrefOf(m), locked = m.mod && isLocked(m.mod);
  $('ed').style.setProperty('--uc', uc(m.mod));
  $('edEn').value = m.en || ''; $('edZh').value = m.zh || ''; $('edTagIn').value = '';
  $('edGo').hidden = !go || locked; if (go) $('edGo').href = go;
  $('edDel').textContent = '刪除'; $('edDel').classList.remove('armed'); clearTimeout(delArm); delArm = 0;
  renderTags();
  $('edText').value = ''; $('edText').readOnly = false; setSaved('');
  if (!$('ed').open) $('ed').showModal();
  if (!ink) ink = createInk($('ink'), { onChange: scheduleSave, onInfo: toast });
  const b = await N.getBody(id);
  if (edId !== id) return;
  if (b.failed) { $('edText').readOnly = true; ink.load(null); setSaved('讀不到這張卡的內容（這台裝置的筆記資料庫打不開），先不要編輯，重新整理再試'); return; } // loading 維持 true：不會把空白存回去
  $('edText').value = b.text; ink.load(b.ink, b.bak);
  $('edBody').scrollTop = 0;
  loading = false;
  const lim = N.limitNote(b); if (lim) { setSaved(lim); ES.warned = /不會同步到雲端/.test(lim) ? 2 : 1; }
  try { history.replaceState(null, '', '#' + encodeURIComponent(id)); } catch (e) {}
  if (focusName) $('edEn').focus();
}
async function reloadEditor() { // 別的分頁或裝置改了這張卡：沒有還沒存的修改才換成新的內容（有的話，存檔時 putBody 會把那一版另存副本）
  const id = edId, m = N.get(id);
  if (!m) { edId = null; closeEditor(); toast('這張卡在別的分頁或裝置被刪除了'); return; }
  if (!nameT) { $('edEn').value = m.en || ''; $('edZh').value = m.zh || ''; }
  renderTags();
  if (m.bv === ES.base || unsaved() || loading) return; // 內文沒變（只是改名、標籤、標示等級）就不動打字框與手寫板
  const b = await N.getBody(id);
  if (edId !== id || unsaved() || b.failed) return;
  loading = true; $('edText').value = b.text; ink.load(b.ink, b.bak); loading = false; ES.base = m.bv;
  setSaved('已換成別的分頁或裝置剛存的內容');
}
const isBlank = m => !m.mod && !m.key && !String(m.en).trim() && !String(m.zh).trim() && !(m.tags || []).length && !m.hasText && !m.hasInk;
async function closeEditor() {
  const id = edId;
  if (id) {
    commitTag(); flushNames(); if (unsaved()) await flush(); if (edId !== id) return;
    // 存不進去就先不關：關了這次寫的就沒了。再按一次才放棄
    if (unsaved() && !giveUp && N.get(id)) { giveUp = true; toast('這次的修改沒存到這台裝置。先把內容複製到別的地方；再按一次關閉會放棄這次的修改'); return; }
  }
  edId = null;
  if ($('ed').open) $('ed').close();
  try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
  const m = id && N.get(id); if (m && isBlank(m)) N.discard(id); // 開了空白卡什麼都沒寫就關掉：不留一張「（未命名）」
  render();
}
$('edClose').addEventListener('click', closeEditor);
$('ed').addEventListener('cancel', e => { e.preventDefault(); closeEditor(); }); // Esc
$('ed').addEventListener('close', () => { if (edId) closeEditor(); });
$('edText').addEventListener('input', scheduleSave);
['edEn', 'edZh'].forEach(f => { $(f).addEventListener('input', () => { if (!edId) return; clearTimeout(nameT); nameT = setTimeout(flushNames, 600); }); $(f).addEventListener('change', flushNames); });
$('edTags').addEventListener('mousedown', e => { if (e.target.closest('button')) e.preventDefault(); }); // 按 × 或建議標籤時焦點留在標籤框：框裡還沒送出的字不會被當成標籤加進去
$('edTags').addEventListener('click', e => {
  let el;
  if ((el = e.target.closest('[data-untag]'))) { const m = N.get(edId); if (m) { N.update(edId, { tags: (m.tags || []).filter(t => t !== el.dataset.untag) }); renderTags(); } }
  else if ((el = e.target.closest('[data-addtag]'))) addTag(el.dataset.addtag);
});
$('edTagIn').addEventListener('keydown', e => {
  if (e.isComposing) return; // 注音選字中的 Enter 不算
  if (e.key === 'Enter' || e.key === ',' || e.key === '，') { e.preventDefault(); commitTag(); }
  else if (e.key === 'Backspace' && !e.target.value) { const m = N.get(edId); if (m && m.tags && m.tags.length) { N.update(edId, { tags: m.tags.slice(0, -1) }); renderTags(); } }
});
$('edTagIn').addEventListener('blur', commitTag);
$('edDel').addEventListener('click', async e => {
  const disarm = () => { clearTimeout(delArm); delArm = 0; $('edDel').textContent = '刪除'; $('edDel').classList.remove('armed'); };
  if (!delArm) { delArm = setTimeout(disarm, 3000); armAt = e.timeStamp; $('edDel').textContent = '再按一次刪除'; $('edDel').classList.add('armed'); return; }
  if (e.timeStamp - armAt < 500) return; // 同一個位置連點兩下不算確認
  disarm();
  const id = edId; if (!id) return;
  flushNames(); if (unsaved()) await flush(); // 先把最後幾個字存好，復原時才是完整的
  if (edId !== id) return;
  const m = N.get(id), name = (m && (m.en || m.zh)) || '卡片';
  edId = null; $('ed').close();
  await N.remove(id);
  render();
  toast('已刪除：' + name + '（一天內可以在上方「最近刪除」復原）', ['復原', () => restoreCard(id)]);
});
// 離開頁面或分頁被切走：還沒存的名稱與內文立刻落地（內文先同步寫進暫存，IndexedDB 來不及也不會丟）
function leave() { if (edId) commitTag(); flushNames(); if (edId && unsaved()) flush(true); }
addEventListener('pagehide', leave);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') leave(); });

// 舊卡片補上標示等級：載入那個單元的構造清單（只做一次、只存本機）
const filled = {};
function backfill() {
  const need = {}; N.list().forEach(m => { if (m.key && !m.tier && MODS[m.mod] && !isLocked(m.mod)) need[m.mod] = 1; });
  Object.keys(need).forEach(mod => {
    if (filled[mod]) return; filled[mod] = 1;
    loadData(mod).then(list => { const by = Object.create(null); list.forEach(u => { by[u.k] = u; }); N.setTiers(N.list().filter(m => m.mod === mod && by[m.key]).map(m => [m.id, by[m.key].tier, by[m.key].tl])); }).catch(() => {});
  });
}
// 從單元頁過來的：頂列多一顆「回到那個單元」（回到剛才的頁面與位置）
(function () {
  let from = null; try { from = JSON.parse(sessionStorage.getItem('hub_notes_from') || 'null'); } catch (e) {}
  if (!from || !from.href || new URL(from.href, location.href).origin !== location.origin) return;
  const a = $('backLink'); a.href = from.href; a.querySelector('span').textContent = '回到' + (from.name || '單元'); a.hidden = false;
})();

// ---------- 開始 ----------
render();
backfill();
if (N.health().corrupt) toast(storeNote('corrupt'));
let start = ''; try { start = decodeURIComponent(location.hash.slice(1)); } catch (e) {}
if (start && N.get(start)) openEditor(start);
