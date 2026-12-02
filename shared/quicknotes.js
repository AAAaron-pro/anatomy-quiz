/* 單元頁的臨時筆記區：頂列 ✎ 按一下打開（蓋在右側的單字介紹上），再按一下到完整筆記區。
   和筆記區共用同一份儲存（shared/notes-store.js），所以寫在這裡的就是筆記區裡的那張卡。
   預設跟著目前看的構造（圖譜選取、單元頁、複習卡）；沒選構造時寫在這個單元的「隨手記」。
   從下面的卡片牆（兩個一排）點一張就固定寫那張，按「跟著圖譜」再回到跟著選取。 */
const N = window.HubNotes;
const $ = (s, r) => (r || document).querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const FROM = 'hub_notes_from';

function whenReady() { return new Promise(res => { (function t() { const VR = window.VR; if (VR && VR.Store && VR.Store.ready) res(VR); else setTimeout(t, 150); })(); }); }

whenReady().then(VR => {
  const MOD = VR.module;
  if (!N || !MOD || !VR.unitInfo) return;
  const link = $('.notes-link'); if (!link) return;
  const css = h => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL(h, import.meta.url).href; document.head.appendChild(l); };
  css('../notes/ink.css'); css('../notes/quick.css');
  const unitName = (document.title || '').replace(/^獸醫|解剖圖譜$/g, '') || MOD;
  const SCRATCH = 'c~quick-' + MOD;

  // 這個單元的卡片補上標示等級（只存本機）
  const backfill = () => N.list().forEach(m => { if (m.mod === MOD && m.key) { const u = VR.unitInfo(m.key); if (u) N.setTier(m.id, u.tier, u.tierLabel); } });
  backfill();

  // 離開到筆記區之前記住從哪裡來，筆記區才有「回到這個單元」
  const remember = () => { try { sessionStorage.setItem(FROM, JSON.stringify({ href: location.href, name: unitName })); } catch (e) {} };
  document.addEventListener('click', e => { const a = e.target.closest('a[href^="../notes/"]'); if (a && !a.classList.contains('notes-link')) remember(); }, true);

  const panel = document.createElement('aside');
  panel.className = 'qn'; panel.hidden = true; panel.setAttribute('aria-label', '臨時筆記'); panel.dataset.testid = 'quick-notes';
  panel.innerHTML =
    '<div class="qn-head"><strong>臨時筆記</strong><span class="qn-saved" aria-live="polite"></span>' +
      '<a class="qn-full" href="../notes/">完整筆記區 ↗</a><button type="button" class="qn-x" aria-label="關閉臨時筆記">✕</button></div>' +
    '<div class="qn-scroll">' +
      '<div class="qn-cur"></div>' +
      '<textarea class="qn-text" placeholder="打字記下來…（iPad 可以直接用 Apple Pencil 在框裡寫）" aria-label="打字筆記"></textarea>' +
      '<div class="qn-ink"></div>' +
      '<div class="qn-list"><div class="qn-lh"><span>這個單元的筆記卡</span></div><div class="qn-grid"></div></div>' +
    '</div>';
  document.body.appendChild(panel);
  const T = $('.qn-text', panel);

  let cur = null, pinned = false, ink = null, saveT = 0, loading = false;
  function target() { // 現在要寫哪一張：{ id, meta（要新增時用） }
    if (pinned && cur && (N.get(cur.id) || cur.id === SCRATCH)) return cur;
    const k = VR.selected && VR.selected(), u = k && VR.unitInfo(k);
    if (u) return { id: N.idFor(MOD, k), meta: { mod: MOD, key: k, en: u.en, zh: u.zh, tier: u.tier, tierLabel: u.tierLabel, href: u.href } };
    return scratch();
  }
  function scratch() { return { id: SCRATCH, meta: { id: SCRATCH, mod: MOD, en: 'Quick notes', zh: '隨手記（' + unitName + '）', tags: ['臨時'] } }; }
  const ensure = () => { if (!N.get(cur.id)) N.add(cur.meta); };

  function tierTag(m) { return m && m.tier && m.tier !== 'ref' ? '<span class="qn-tier t-' + m.tier + '"><i></i>' + esc(m.tierLabel || '') + '</span>' : ''; }
  function curHtml() {
    const m = N.get(cur.id) || cur.meta;
    return '<div class="qn-card"><div class="qn-nm"><b>' + esc(m.en || '（未命名）') + '</b><span>' + esc(m.zh || '') + '</span></div>' + tierTag(m) +
      (pinned ? '<button type="button" class="qn-follow" title="改回寫目前看的構造">跟著圖譜</button>' : '<span class="qn-auto" title="切換構造時，筆記會跟著換到那張卡">跟著目前構造</span>') + '</div>';
  }
  function gridHtml() {
    const mine = N.list().filter(m => m.mod === MOD);
    const ids = mine.map(m => m.id);
    const cards = (ids.indexOf(SCRATCH) < 0 ? [Object.assign({}, scratch().meta)] : []).concat(mine);
    return cards.map(m => '<button type="button" class="qn-c' + (m.id === cur.id ? ' on' : '') + (m.hasText || m.hasInk ? ' has' : '') + '" data-qn="' + esc(m.id) + '"><b>' + esc(m.en || '（未命名）') + '</b><span>' + esc(m.zh || '') + '</span>' + tierTag(m) + '</button>').join('');
  }
  function paintMeta() { $('.qn-cur', panel).innerHTML = curHtml(); $('.qn-grid', panel).innerHTML = gridHtml(); $('.qn-full', panel).href = '../notes/' + (N.get(cur.id) ? '#' + encodeURIComponent(cur.id) : ''); }

  async function load(t) {
    if (saveT) await flush();
    cur = t; loading = true;
    paintMeta();
    if (!ink) { const m = await import('../notes/ink.js'); ink = m.createInk($('.qn-ink', panel), { onChange: dirty, onInfo: VR.toast }); }
    const b = N.get(cur.id) ? await N.getBody(cur.id) : { text: '', ink: null };
    if (cur !== t) return;
    T.value = b.text; ink.load(b.ink); loading = false;
    $('.qn-saved', panel).textContent = '';
  }
  function dirty() { if (loading) return; $('.qn-saved', panel).textContent = '編輯中…'; clearTimeout(saveT); saveT = setTimeout(flush, 700); }
  async function flush() {
    clearTimeout(saveT); saveT = 0;
    if (!cur) return;
    const text = T.value, data = ink ? ink.get() : null;
    if (!N.get(cur.id) && !text.trim() && !data) return; // 還沒寫任何東西就不建卡
    ensure();
    await N.putBody(cur.id, { text, ink: data });
    $('.qn-saved', panel).textContent = '已存';
    paintMeta();
  }
  T.addEventListener('input', dirty);

  // ---- 位置：桌機蓋在右側單字介紹那一欄；平板直向與手機是下方的半屏面板 ----
  function place() {
    const main = $('#main'), r = main ? main.getBoundingClientRect() : null, wide = innerWidth > 1024;
    panel.classList.toggle('sheet', !wide);
    if (wide && r) { panel.style.top = r.top + 'px'; panel.style.bottom = Math.max(8, innerHeight - r.bottom) + 'px'; panel.style.right = Math.max(8, innerWidth - r.right) + 'px'; }
    else { panel.style.top = ''; panel.style.right = ''; const tabs = $('.mtabs'); panel.style.bottom = (tabs && tabs.offsetHeight ? tabs.offsetHeight + 6 : 8) + 'px'; }
  }
  addEventListener('resize', () => { if (!panel.hidden) place(); });

  function open() {
    panel.hidden = false; document.body.classList.add('qn-open'); place();
    link.setAttribute('aria-expanded', 'true'); link.title = '再按一次：開完整筆記區';
    pinned = false; load(target());
    if (matchMedia('(pointer:fine)').matches) T.focus({ preventScroll: true });
  }
  async function close() { if (saveT) await flush(); panel.hidden = true; document.body.classList.remove('qn-open'); link.setAttribute('aria-expanded', 'false'); link.title = '臨時筆記（再按一次開完整筆記區）'; }
  link.setAttribute('aria-expanded', 'false'); link.title = '臨時筆記（再按一次開完整筆記區）';
  link.addEventListener('click', async e => {
    if (panel.hidden) { e.preventDefault(); open(); return; }
    e.preventDefault(); // 第二下：先存檔，再到完整筆記區打開同一張卡
    if (saveT) await flush();
    remember();
    location.href = '../notes/' + (N.get(cur.id) ? '#' + encodeURIComponent(cur.id) : '');
  });
  panel.addEventListener('click', e => {
    let el;
    if (e.target.closest('.qn-x')) { close(); return; }
    if (e.target.closest('.qn-full')) { remember(); return; }
    if (e.target.closest('.qn-follow')) { pinned = false; load(target()); return; }
    if ((el = e.target.closest('[data-qn]'))) {
      const id = el.dataset.qn, m = N.get(id);
      pinned = true;
      load(m ? { id, meta: m } : scratch());
    }
  });
  addEventListener('keydown', e => { if (e.key === 'Escape' && !panel.hidden && !document.querySelector('dialog[open]')) close(); });

  // 換構造：沒固定時跟著換卡
  const follow = () => { if (panel.hidden || pinned) return; const t = target(); if (cur && t.id !== cur.id) load(t); };
  addEventListener('vr-select', follow);
  document.addEventListener('click', () => setTimeout(follow, 0)); // 複習翻卡、評分不經過 render
  addEventListener('hubnotes-change', e => { backfill(); if (!panel.hidden && cur) { paintMeta(); if (e.detail && e.detail.remote && e.detail.id === cur.id && !saveT) load(cur); } });
  addEventListener('pagehide', () => { if (saveT) flush(); });
});
