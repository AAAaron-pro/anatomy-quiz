/* 單元頁的臨時筆記區：頂列 ✎ 按一下打開（蓋在右側的單字介紹上），再按一下到完整筆記區。
   和筆記區共用同一份儲存（shared/notes-store.js），所以寫在這裡的就是筆記區裡的那張卡。
   預設跟著目前看的構造（圖譜選取、單元頁、複習卡）；沒選構造時寫在這個單元的「隨手記」。
   從下面的卡片牆（兩個一排）點一張就固定寫那張，按「跟著圖譜」再回到跟著選取。
   刷題頁（使用者 2026-12-03）：寫的是「這題的筆記」草稿，上方選要加到哪些單元（預填這題的單元、題目提到的構造、可搜尋），
   按「加到 N 張筆記卡」就附加到那些構造卡（附題目當標頭）；沒加就換題的草稿收進這個單元的隨手記，不會不見。 */
const N = window.HubNotes;
const $ = (s, r) => (r || document).querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const FROM = 'hub_notes_from';
const PFX = /\/preview\//.test(location.pathname) ? 'Preview_' : ''; // 同 notes-store.js：預覽版與正式版分開

function whenReady() { return new Promise(res => { (function t() { const VR = window.VR; if (VR && VR.Store && VR.Store.ready) res(VR); else setTimeout(t, 150); })(); }); }

whenReady().then(VR => {
  const MOD = VR.module;
  if (!N || !MOD || !VR.unitInfo) return;
  const link = $('.notes-link'); if (!link) return;
  const css = h => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL(h, import.meta.url).href; document.head.appendChild(l); };
  css('../notes/ink.css'); css('../notes/quick.css');
  const unitName = (document.title || '').replace(/^獸醫|解剖圖譜$/g, '') || MOD;
  const SCRATCH = 'c~quick-' + MOD, DRAFT = 'draft~' + MOD, DKEY = PFX + 'hub_qdraft_' + MOD;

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
      '<div class="qn-to" hidden data-testid="quiz-note-to"><div class="qn-lh">加到這些單元的筆記卡</div><div class="qn-chips"></div><p class="qn-hint"></p>' +
        '<input type="search" class="qn-q" placeholder="搜尋其他構造（英文或中文）" aria-label="搜尋要加到的構造" autocomplete="off" enterkeyhint="search"><div class="qn-res"></div>' +
        '<button type="button" class="qn-send" disabled>加到筆記卡</button><p class="qn-done" aria-live="polite"></p></div>' +
      '<textarea class="qn-text" placeholder="打字記下來…（iPad 可以直接用 Apple Pencil 在框裡寫）" aria-label="打字筆記"></textarea>' +
      '<div class="qn-ink"></div>' +
      '<div class="qn-list"><div class="qn-lh"><span>這個單元的筆記卡</span></div><div class="qn-grid"></div></div>' +
    '</div>';
  document.body.appendChild(panel);
  const T = $('.qn-text', panel);

  let cur = null, pinned = false, ink = null, saveT = 0, loading = false;
  const quizQ = () => (VR.quizQ && VR.quizQ()) || null;
  function target() { // 現在要寫哪一張：{ id, meta（要新增時用） }；刷題頁是這題的草稿 { draft: true }
    if (pinned && cur && (N.get(cur.id) || cur.id === SCRATCH)) return cur;
    if (quizQ()) return { id: DRAFT, draft: true };
    const k = VR.selected && VR.selected(), u = k && VR.unitInfo(k);
    if (u) return { id: N.idFor(MOD, k), meta: { mod: MOD, key: k, en: u.en, zh: u.zh, tier: u.tier, tierLabel: u.tierLabel, href: u.href } };
    return scratch();
  }
  function scratch() { return { id: SCRATCH, meta: { id: SCRATCH, mod: MOD, en: 'Quick notes', zh: '隨手記（' + unitName + '）', tags: ['臨時'] } }; }
  const ensure = () => { if (!N.get(cur.id)) N.add(cur.meta); };

  // ---- 刷題頁：這題的草稿（只存本機 localStorage，加到單元後才進筆記卡、才同步） ----
  let D = null, doneHtml = '';
  try { D = JSON.parse(localStorage.getItem(DKEY) || 'null'); } catch (e) { D = null; }
  const saveDraft = () => { try { localStorage.setItem(DKEY, JSON.stringify(D)); } catch (e) {} };
  const filled = d => !!d && (!!String(d.text || '').trim() || !!(d.ink && d.ink.s && d.ink.s.length));
  const unitMeta = k => { const u = VR.unitInfo(k); return u && { mod: MOD, key: k, en: u.en, zh: u.zh, tier: u.tier, tierLabel: u.tierLabel, href: u.href }; };
  function maxY(a) { let m = 0; a.s.forEach(s => { for (let i = 1; i < s.p.length; i += 3) if (s.p[i] > m) m = s.p[i]; }); return m; }
  function mergeInk(a, b) { // 新的手寫接在原本筆畫的下面
    if (!b || !b.s || !b.s.length) return { ink: a };
    if (!a || !a.s || !a.s.length) return { ink: b };
    const off = Math.ceil(maxY(a)) + 60, hb = maxY(b);
    if (off + hb > 5950) return { ink: a, over: true }; // 手寫板最長 6000
    return { ink: { w: a.w || 1000, h: Math.min(6000, Math.max(+a.h || 700, off + hb + 120)), s: a.s.concat(b.s.map(x => Object.assign({}, x, { p: x.p.map((v, i) => i % 3 === 1 ? v + off : v) }))) } };
  }
  async function appendTo(id, meta, d) { // 附加到一張卡：題目當標頭，接在原本內容後面
    if (!N.get(id)) N.add(meta);
    const b = await N.getBody(id), add = '▸ ' + d.stem + (String(d.text || '').trim() ? '\n' + String(d.text).trim() : '');
    const m = mergeInk(b.ink, d.ink);
    await N.putBody(id, { text: b.text.trim() ? b.text.replace(/\s+$/, '') + '\n\n' + add : add, ink: m.ink });
    return !!m.over;
  }
  async function prepDraft(qq) { // 草稿對到目前這題；換題時沒加到單元的草稿收進隨手記
    if (D && D.mod === MOD && D.qid === qq.id) { if (!D.touched) D.sel = qq.units.slice(); saveDraft(); return; }
    const old = D;
    D = { mod: MOD, qid: qq.id, stem: qq.stem, text: '', ink: null, sel: qq.units.slice(), touched: false }; doneHtml = '';
    saveDraft(); // 先換掉再收舊的，兩個事件同時進來也不會收兩次
    if (filled(old) && old.mod === MOD) { await appendTo(SCRATCH, scratch().meta, old); VR.toast('上一題沒加到單元的筆記，已收進「隨手記」'); }
  }
  function paintTo() {
    const box = $('.qn-to', panel), qq = cur && cur.draft && quizQ();
    box.hidden = !qq; if (!qq || !D) return;
    const keys = [];
    D.sel.concat(qq.units, qq.mentions).forEach(k => { if (keys.indexOf(k) < 0 && VR.unitInfo(k)) keys.push(k); });
    $('.qn-chips', box).innerHTML = keys.map(k => { const on = D.sel.indexOf(k) >= 0; return '<button type="button" class="qn-chip' + (on ? ' on' : '') + '" data-qk="' + esc(k) + '" aria-pressed="' + on + '">' + (on ? '✓ ' : '＋ ') + esc(VR.unitInfo(k).en) + '</button>'; }).join('');
    $('.qn-hint', box).textContent = qq.answered ? (keys.length ? '點一下選或取消；也可以搜尋其他構造。' : '這題沒有對到單元，請用搜尋加。') : '作答後會帶入這題相關的單元；也可以先搜尋。';
    const n = D.sel.length, send = $('.qn-send', box);
    send.disabled = !n; send.textContent = n ? '加到 ' + n + ' 張筆記卡' : '先選要加到的單元';
    $('.qn-done', box).innerHTML = doneHtml;
  }
  function paintRes() {
    const q = $('.qn-q', panel).value, qq = quizQ(), ks = q.trim() && VR.findUnits ? VR.findUnits(q, 8, qq && qq.sex) : [];
    $('.qn-res', panel).innerHTML = ks.map(k => { const u = VR.unitInfo(k), on = D && D.sel.indexOf(k) >= 0; return '<button type="button" class="qn-r' + (on ? ' on' : '') + '" data-qadd="' + esc(k) + '"><b>' + esc(u.en) + '</b><span>' + esc(u.zh || '') + '</span>' + tierTag(u) + (on ? '<em>已選</em>' : '') + '</button>'; }).join('') +
      (q.trim() && !ks.length ? '<p class="qn-hint">找不到「' + esc(q) + '」</p>' : '');
  }
  async function sendDraft() {
    if (!D || !cur || !cur.draft) return;
    D.text = T.value; D.ink = ink ? ink.get() : null;
    if (!D.sel.length) { VR.toast('先選要加到哪個單元'); return; }
    if (!filled(D)) { VR.toast('還沒寫內容'); T.focus(); return; }
    const done = [], over = [];
    for (const k of D.sel) { const m = unitMeta(k); if (!m) continue; const id = N.idFor(MOD, k); if (await appendTo(id, m, D)) over.push(m.en); done.push([id, m.en]); }
    D.text = ''; D.ink = null; saveDraft();
    loading = true; T.value = ''; if (ink) ink.load(null); loading = false;
    doneHtml = '已加到：' + done.map(x => '<button type="button" class="qn-link" data-qn="' + esc(x[0]) + '">' + esc(x[1]) + '</button>').join('、') + (over.length ? '（' + esc(over.join('、')) + ' 的手寫板滿了，只加了文字）' : '');
    $('.qn-saved', panel).textContent = '已加到筆記卡';
    VR.toast('已加到 ' + done.length + ' 張筆記卡');
    paintMeta();
  }

  function tierTag(m) { return m && m.tier && m.tier !== 'ref' ? '<span class="qn-tier t-' + m.tier + '"><i></i>' + esc(m.tierLabel || '') + '</span>' : ''; }
  function curHtml() {
    if (cur.draft) return '<div class="qn-card qn-qcard"><div class="qn-nm"><b>這題的筆記</b><span>' + esc(D ? D.stem : '') + '</span></div></div>';
    const m = N.get(cur.id) || cur.meta;
    return '<div class="qn-card"><div class="qn-nm"><b>' + esc(m.en || '（未命名）') + '</b><span>' + esc(m.zh || '') + '</span></div>' + tierTag(m) +
      (pinned ? (quizQ() ? '<button type="button" class="qn-follow" title="回到這題的筆記草稿">回到這題</button>' : '<button type="button" class="qn-follow" title="改回寫目前看的構造">跟著圖譜</button>') : '<span class="qn-auto" title="切換構造時，筆記會跟著換到那張卡">跟著目前構造</span>') + '</div>';
  }
  function gridHtml() {
    const mine = N.list().filter(m => m.mod === MOD);
    const ids = mine.map(m => m.id);
    const cards = (ids.indexOf(SCRATCH) < 0 ? [Object.assign({}, scratch().meta)] : []).concat(mine);
    return cards.map(m => '<button type="button" class="qn-c' + (m.id === cur.id ? ' on' : '') + (m.hasText || m.hasInk ? ' has' : '') + '" data-qn="' + esc(m.id) + '"><b>' + esc(m.en || '（未命名）') + '</b><span>' + esc(m.zh || '') + '</span>' + tierTag(m) + '</button>').join('');
  }
  function paintMeta() { $('.qn-cur', panel).innerHTML = curHtml(); $('.qn-grid', panel).innerHTML = gridHtml(); $('.qn-full', panel).href = '../notes/' + (N.get(cur.id) ? '#' + encodeURIComponent(cur.id) : ''); paintTo(); }

  async function load(t) {
    if (saveT) await flush();
    if (t.draft) { const qq = quizQ(); if (qq) await prepDraft(qq); else t = scratch(); }
    cur = t; loading = true;
    T.placeholder = t.draft ? '這題想記的重點…寫完在上面選單元，按「加到筆記卡」' : '打字記下來…（iPad 可以直接用 Apple Pencil 在框裡寫）';
    $('.qn-q', panel).value = ''; $('.qn-res', panel).innerHTML = '';
    paintMeta();
    if (!ink) { const m = await import('../notes/ink.js'); ink = m.createInk($('.qn-ink', panel), { onChange: dirty, onInfo: VR.toast }); }
    const b = t.draft ? { text: D.text || '', ink: D.ink || null } : N.get(cur.id) ? await N.getBody(cur.id) : { text: '', ink: null };
    if (cur !== t) return;
    T.value = b.text; ink.load(b.ink); loading = false;
    $('.qn-saved', panel).textContent = '';
  }
  function dirty() { if (loading) return; $('.qn-saved', panel).textContent = '編輯中…'; clearTimeout(saveT); saveT = setTimeout(flush, 700); }
  async function flush() {
    clearTimeout(saveT); saveT = 0;
    if (!cur) return;
    const text = T.value, data = ink ? ink.get() : null;
    if (cur.draft) { if (D) { D.text = text; D.ink = data; saveDraft(); } $('.qn-saved', panel).textContent = filled(D) ? '草稿（還沒加到單元）' : ''; return; }
    if (!N.get(cur.id) && !text.trim() && !data) return; // 還沒寫任何東西就不建卡
    ensure();
    await N.putBody(cur.id, { text, ink: data });
    $('.qn-saved', panel).textContent = '已存';
    paintMeta();
  }
  T.addEventListener('input', dirty);
  $('.qn-q', panel).addEventListener('input', paintRes);
  $('.qn-q', panel).addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); const b = $('.qn-res [data-qadd]', panel); if (b) b.click(); } });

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
    if (e.target.closest('.qn-send')) { sendDraft(); return; }
    if ((el = e.target.closest('[data-qk]')) && D) { const k = el.dataset.qk, i = D.sel.indexOf(k); if (i >= 0) D.sel.splice(i, 1); else D.sel.push(k); D.touched = true; saveDraft(); paintTo(); return; }
    if ((el = e.target.closest('[data-qadd]')) && D) { const k = el.dataset.qadd; if (D.sel.indexOf(k) < 0) D.sel.push(k); D.touched = true; saveDraft(); $('.qn-q', panel).value = ''; paintRes(); paintTo(); return; }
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
  // 刷題換題／作答：草稿跟著這題，作答後帶入這題的單元
  addEventListener('vr-quizq', () => {
    if (panel.hidden) return;
    const qq = quizQ();
    if (!cur || !cur.draft) { if (!pinned) follow(); return; }
    if (!qq || !D || D.qid !== qq.id) { load(target()); return; }
    if (!D.touched) { D.sel = qq.units.slice(); saveDraft(); }
    paintTo();
  });
  // 詳解下的「✎ 這題寫筆記・加到單元」
  document.addEventListener('click', e => {
    if (!e.target.closest || !e.target.closest('[data-qnote]')) return;
    e.preventDefault();
    if (panel.hidden) open(); else { pinned = false; load(target()); }
    if (matchMedia('(pointer:fine)').matches) T.focus({ preventScroll: true });
  });
  document.addEventListener('click', () => setTimeout(follow, 0)); // 複習翻卡、評分不經過 render
  addEventListener('hubnotes-change', e => { backfill(); if (!panel.hidden && cur) { paintMeta(); if (e.detail && e.detail.remote && e.detail.id === cur.id && !saveT) load(cur); } });
  addEventListener('pagehide', () => { if (saveT) flush(); });
});
