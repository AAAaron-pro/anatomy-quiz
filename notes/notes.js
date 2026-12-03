/* 筆記區：自己挑的構造捷徑卡（英文名、中文名、標籤），點開可以打字或手寫／畫畫。
   卡片存在本機（shared/notes-store.js），登入後同步到 Firestore（shared/notes-sync.js）。 */
import { createInk } from './ink.js';
import { syncNotes, syncState } from '../shared/notes-sync.js';
import { signIn } from '../shared/cloud.js';

const N = window.HubNotes;
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const UNITS = (window.HUB_UNITS || []).filter(u => u.ready);
const MODS = {}; UNITS.forEach(u => { MODS[u.id] = u.name.replace(/系統$/, ''); });
const modName = m => MODS[m] || '自訂';
const uc = m => MODS[m] ? 'var(--u-' + m + ')' : 'var(--u-free)';
const enName = s => String(s || '').replace(/(^|\s)\S/g, c => c.toUpperCase()).replace(/ Of /g, ' of ').replace(/ And /g, ' and ');
const hrefOf = m => m.mod && MODS[m.mod] ? '../' + m.mod + '/' + (m.href ? '#' + m.href : '') : '';
const isLocked = id => window.hubLocked && window.hubLocked(id);

let toastT = 0;
function toast(t) { const el = $('toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), 2800); }

// ---------- 篩選與卡片牆 ----------
const F = { q: '', mod: '', tag: '', tiers: ['key', 'note', 'base'] }; // tiers：標示等級多選，三個都選＝不篩（使用者 2026-12-03）
const TIERS = [['key', '醒目標示'], ['note', '重要單字'], ['base', '一般標註']]; // 篩選用的通稱；卡片上顯示各單元自己的稱呼（骨骼是「講義重點／圖上標註」）
const tierTag = m => m.tier && m.tier !== 'ref' ? '<span class="tag tier t-' + m.tier + '"><i></i>' + esc(m.tierLabel || (TIERS.find(t => t[0] === m.tier) || [])[1] || '') + '</span>' : '';
try { Object.assign(F, JSON.parse(sessionStorage.getItem('hub_notes_filter') || '{}')); delete F.tier; if (!Array.isArray(F.tiers) || !F.tiers.length) F.tiers = ['key', 'note', 'base']; } catch (e) {}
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
  if (F.mod && (m.mod || '') !== F.mod) return false;
  if (F.tag && (m.tags || []).indexOf(F.tag) < 0) return false;
  if (!tierPass(F.tiers, m.tier)) return false;
  const q = (F.q || '').trim().toLowerCase();
  if (!q) return true;
  return [m.en, m.zh, modName(m.mod), m.tierLabel].concat(m.tags || []).some(x => String(x || '').toLowerCase().indexOf(q) >= 0);
}

let fresh = null;
function render() {
  const all = N.list(), list = all.filter(match);
  $('count').textContent = all.length ? (list.length === all.length ? all.length + ' 張' : list.length + ' / ' + all.length + ' 張') : '';
  // 單元篩選：只列出有卡片的單元
  const mods = {}; all.forEach(m => { mods[m.mod || ''] = (mods[m.mod || ''] || 0) + 1; });
  if (F.mod && !mods[F.mod]) F.mod = '';
  const order = UNITS.map(u => u.id).concat(['']).filter(m => mods[m]);
  $('mods').innerHTML = order.length > 1 ? '<button type="button" class="chip" data-mod="" aria-pressed="' + !F.mod + '">全部</button>' +
    order.map(m => '<button type="button" class="chip" data-mod="' + m + '" style="--uc:' + uc(m) + '" aria-pressed="' + (F.mod === m) + '"><span class="sw"></span>' + modName(m) + '<i>' + mods[m] + '</i></button>').join('') : '';
  const tags = N.tags();
  if (F.tag && !tags.some(t => t[0] === F.tag)) F.tag = '';
  const tiers = {}; all.forEach(m => { if (m.tier) tiers[m.tier] = (tiers[m.tier] || 0) + 1; });
  $('tierf').innerHTML = Object.keys(tiers).some(t => t !== 'ref') ? '<span class="lbl">標示</span>' + TIERS.filter(t => tiers[t[0]]).map(t => '<button type="button" class="chip tier-chip t-' + t[0] + '" data-tier="' + t[0] + '" aria-pressed="' + (F.tiers.indexOf(t[0]) >= 0) + '"><span class="sw"></span>' + t[1] + '<i>' + tiers[t[0]] + '</i></button>').join('') : '';
  $('tagf').innerHTML = tags.length ? '<span class="lbl">標籤</span>' + tags.slice(0, 16).map(t => '<button type="button" class="chip" data-tag="' + esc(t[0]) + '" aria-pressed="' + (F.tag === t[0]) + '">#' + esc(t[0]) + '<i>' + t[1] + '</i></button>').join('') : '';
  saveF();

  if (!all.length) {
    $('grid').innerHTML = '<div class="empty" data-testid="notes-empty">' + demoCard() + '<strong>還沒有筆記卡</strong><p>把想常回頭看的構造做成一張小卡：卡上只放英文、中文和標籤，點開就能打字或用 iPad 手寫、畫圖，右上角的箭頭直接跳到那個構造。</p><p>可以在這裡按「新增卡片」，也可以在單元頁按「＋ 筆記卡」。</p><button type="button" class="btn primary" data-add>＋ 新增第一張卡片</button></div>';
    return;
  }
  if (!list.length) { $('grid').innerHTML = '<div class="empty"><strong>沒有符合的卡片</strong><button type="button" class="btn" data-reset>清除篩選</button></div>'; return; }
  $('grid').innerHTML = list.map(cardHtml).join('');
  if (fresh) { const el = document.querySelector('.card[data-id="' + CSS.escape(fresh) + '"]'); if (el) { el.classList.add('fresh'); el.scrollIntoView({ block: 'nearest' }); } fresh = null; }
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
});
$('q').addEventListener('input', e => { F.q = e.target.value; render(); });
addEventListener('hubnotes-change', e => { if (!edId || (e.detail && e.detail.remote)) render(); if (e.detail && e.detail.remote && edId && e.detail.id === edId) reloadEditor(); });

// ---------- 同步狀態 ----------
const SYNC_TXT = { local: '只存在這台裝置・登入同步', busy: '同步中…', ok: '已同步', err: '同步失敗，稍後重試', rules: '雲端還沒開放筆記，先存在這台裝置', other: '這台裝置的筆記屬於另一個帳號' };
function showSync(s, err) {
  $('sync').dataset.s = s;
  $('syncTxt').textContent = SYNC_TXT[s] || s;
  $('sync').setAttribute('aria-label', '同步狀態：' + (SYNC_TXT[s] || s));
  $('sync').title = (SYNC_TXT[s] || s) + (s === 'err' && err ? '（' + err + '）' : s === 'rules' ? '：Firestore 規則還沒加上筆記集合，發布後就會同步' : s === 'local' ? '：按這裡用 Google 登入，筆記會在你的裝置之間同步' : '');
}
addEventListener('hubnotes-sync', e => showSync(e.detail.state, e.detail.error));
showSync(syncState().state);
$('sync').addEventListener('click', async () => {
  const s = syncState().state;
  if (s === 'local') { try { await signIn(); } catch (err) { toast(err.message || '登入失敗'); } }
  else if (s !== 'busy') { syncNotes(); }
});

// ---------- 新增卡片 ----------
const DATA = {};
function loadData(mod) {
  if (DATA[mod]) return DATA[mod];
  return (DATA[mod] = new Promise((res, rej) => {
    const prev = window.VR_DATA, s = document.createElement('script');
    s.src = '../' + mod + '/data.js';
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
let edId = null, ink = null, saveT = 0, delArm = 0, loading = false;
function setSaved(t) { $('edSaved').textContent = t; }
function scheduleSave() { if (loading) return; setSaved('編輯中…'); clearTimeout(saveT); saveT = setTimeout(flush, 700); }
async function flush() {
  clearTimeout(saveT); saveT = 0;
  if (!edId || loading) return;
  const id = edId;
  const ok = await N.putBody(id, { text: $('edText').value, ink: ink.get() });
  if (edId === id) setSaved(ok === false ? '這台裝置存不下（儲存空間不足？）' : '已存在這台裝置');
}
function tagsHtml(m) {
  const mine = m.tags || [], sug = N.tags().map(t => t[0]).filter(t => mine.indexOf(t) < 0).slice(0, 6);
  return (m.mod ? '<span class="tag mod">' + esc(modName(m.mod)) + '</span>' : '') +
    mine.map(t => '<span class="tag">#' + esc(t) + '<button type="button" data-untag="' + esc(t) + '" aria-label="拿掉標籤 ' + esc(t) + '">×</button></span>').join('') +
    '<input id="edTagIn" placeholder="＋ 加標籤（Enter）" aria-label="加標籤" autocomplete="off" enterkeyhint="done">' +
    (sug.length ? '<span class="ed-sug">' + sug.map(t => '<button type="button" data-addtag="' + esc(t) + '">#' + esc(t) + '</button>').join('') + '</span>' : '');
}
function renderTags() { const m = N.get(edId); if (m) $('edTags').innerHTML = tagsHtml(m); }
function addTag(raw) {
  const m = N.get(edId); if (!m) return;
  const add = String(raw).split(/[,，、#\s]+/).map(s => s.trim()).filter(Boolean);
  if (!add.length) return;
  N.update(edId, { tags: (m.tags || []).concat(add) });
  renderTags(); const inp = $('edTagIn'); if (inp) inp.focus();
}
async function openEditor(id, focusName) {
  const m = N.get(id); if (!m) return;
  if (edId && edId !== id) await flush();
  edId = id; loading = true;
  const go = hrefOf(m), locked = m.mod && isLocked(m.mod);
  $('ed').style.setProperty('--uc', uc(m.mod));
  $('edEn').value = m.en || ''; $('edZh').value = m.zh || '';
  $('edGo').hidden = !go || locked; if (go) $('edGo').href = go;
  $('edDel').textContent = '刪除'; $('edDel').classList.remove('armed'); delArm = 0;
  renderTags();
  $('edText').value = ''; setSaved('');
  if (!$('ed').open) $('ed').showModal();
  if (!ink) ink = createInk($('ink'), { onChange: scheduleSave, onInfo: toast });
  const b = await N.getBody(id);
  if (edId !== id) return;
  $('edText').value = b.text; ink.load(b.ink);
  $('edBody').scrollTop = 0;
  loading = false;
  try { history.replaceState(null, '', '#' + encodeURIComponent(id)); } catch (e) {}
  if (focusName) $('edEn').focus();
}
async function reloadEditor() { // 別台裝置改了這張卡：沒有正在打字才換成新的內容
  if (saveT) return;
  const id = edId, m = N.get(id);
  if (!m) { closeEditor(); toast('這張卡在別的裝置被刪除了'); return; }
  const b = await N.getBody(id);
  if (edId !== id || saveT) return;
  loading = true; $('edEn').value = m.en || ''; $('edZh').value = m.zh || ''; renderTags(); $('edText').value = b.text; ink.load(b.ink); loading = false;
}
async function closeEditor() {
  if (saveT) await flush();
  edId = null;
  if ($('ed').open) $('ed').close();
  try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
  render();
}
$('edClose').addEventListener('click', closeEditor);
$('ed').addEventListener('cancel', e => { e.preventDefault(); closeEditor(); }); // Esc
$('ed').addEventListener('close', () => { if (edId) closeEditor(); });
$('edText').addEventListener('input', scheduleSave);
['edEn', 'edZh'].forEach(f => $(f).addEventListener('input', () => { if (!loading && edId) N.update(edId, f === 'edEn' ? { en: $(f).value } : { zh: $(f).value }); }));
$('edTags').addEventListener('click', e => {
  let el;
  if ((el = e.target.closest('[data-untag]'))) { const m = N.get(edId); N.update(edId, { tags: (m.tags || []).filter(t => t !== el.dataset.untag) }); renderTags(); }
  else if ((el = e.target.closest('[data-addtag]'))) addTag(el.dataset.addtag);
});
$('edTags').addEventListener('keydown', e => {
  if (e.target.id !== 'edTagIn' || e.isComposing) return; // 注音選字中的 Enter 不算
  if (e.key === 'Enter' || e.key === ',' || e.key === '，') { e.preventDefault(); addTag(e.target.value); }
  else if (e.key === 'Backspace' && !e.target.value) { const m = N.get(edId); if (m && m.tags && m.tags.length) { N.update(edId, { tags: m.tags.slice(0, -1) }); renderTags(); } }
});
$('edTags').addEventListener('focusout', e => { if (e.target.id === 'edTagIn' && e.target.value.trim()) addTag(e.target.value); });
$('edDel').addEventListener('click', async () => {
  if (!delArm) { delArm = setTimeout(() => { delArm = 0; $('edDel').textContent = '刪除'; $('edDel').classList.remove('armed'); }, 3000); $('edDel').textContent = '再按一次刪除'; $('edDel').classList.add('armed'); return; }
  clearTimeout(delArm); delArm = 0;
  const id = edId, m = N.get(id);
  clearTimeout(saveT); saveT = 0; edId = null; $('ed').close();
  await N.remove(id);
  toast('已刪除：' + ((m && (m.en || m.zh)) || '卡片'));
  render();
});
addEventListener('pagehide', () => { if (saveT) flush(); });

// 舊卡片補上標示等級：載入那個單元的構造清單（只做一次、只存本機）
const filled = {};
function backfill() {
  const need = {}; N.list().forEach(m => { if (m.key && !m.tier && MODS[m.mod] && !isLocked(m.mod)) need[m.mod] = 1; });
  Object.keys(need).forEach(mod => {
    if (filled[mod]) return; filled[mod] = 1;
    loadData(mod).then(list => { const by = {}; list.forEach(u => { by[u.k] = u; }); N.list().forEach(m => { const u = m.mod === mod && by[m.key]; if (u) N.setTier(m.id, u.tier, u.tl); }); }).catch(() => {});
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
const start = decodeURIComponent(location.hash.slice(1));
if (start && N.get(start)) openEditor(start);
