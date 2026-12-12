/* 手寫／畫畫板：邏輯座標寬 1000、高度可以加長；存成筆畫向量（整數座標＋壓力 0–100），
   換螢幕大小只是縮放，位置不會跑掉。Apple Pencil 用壓力變粗細；偵測到觸控筆後手指改成捲動（可切換）。
   「手指畫」開著時單指畫、兩指一起拖是捲動。清除後的筆畫留一份（cleared()），關掉再打開也還能復原。 */
const W = 1000, START_H = 700, STEP = 600, MAX_H = 6000;
const COLORS = [['#1d2322', '黑'], ['#b3132b', '紅'], ['#0a6a6a', '青'], ['#2f5aa8', '藍'], ['#c27c00', '黃']];
const SIZES = [[3, '細'], [6, '中'], [12, '粗']];
const PREF = 'hub_ink_prefs';

function lsGet() { try { return JSON.parse(localStorage.getItem(PREF) || 'null') || {}; } catch (e) { return {}; } }
function lsSet(v) { try { localStorage.setItem(PREF, JSON.stringify(v)); } catch (e) {} }
const ic = d => '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + d + '"/></svg>';
const ICON = {
  pen: 'M4 20l4-1 11-11-3-3L5 16z M14 7l3 3',
  hl: 'M9 14l-4 6h6l2-3 M9 14l7-10 4 3-7 10z',
  eraser: 'M8 20h12 M4 16l9-11 7 6-8 9H8z M9 10l6 6',
  undo: 'M9 14L4 9l5-5 M4 9h10a6 6 0 0 1 0 12h-3',
  redo: 'M15 14l5-5-5-5 M20 9H10a6 6 0 0 0 0 12h3',
  finger: 'M9 11V5a1.5 1.5 0 0 1 3 0v5 M12 10V4a1.5 1.5 0 0 1 3 0v6 M15 10V6a1.5 1.5 0 0 1 3 0v8a6 6 0 0 1-6 6h-1a6 6 0 0 1-5-3l-2-4a1.5 1.5 0 0 1 2.5-1.5L9 13',
  more: 'M12 5v14 M5 12h14'
};

export function createInk(root, opt) {
  opt = opt || {};
  const pref = Object.assign({ tool: 'pen', color: COLORS[0][0], size: 6 }, lsGet());
  let strokes = [], h = START_H, undo = [], redo = [], cur = null, penDown = false, k = 1, raf = 0, clearArm = 0, bak = null, pan = null;
  const fingers = new Map(); // 紙上的手指（pointerId → 上一次的 y），兩指以上＝捲動
  const fingerOn = () => pref.finger != null ? pref.finger : !pref.penSeen; // 沒碰過觸控筆前，手指也能畫

  root.classList.add('ink');
  root.innerHTML =
    '<div class="ink-bar" role="toolbar" aria-label="手寫工具">' +
      '<div class="ink-seg" role="group" aria-label="工具">' +
        [['pen', '筆'], ['hl', '螢光筆'], ['eraser', '橡皮擦']].map(t => '<button type="button" class="ink-tb" data-tool="' + t[0] + '" aria-label="' + t[1] + '" title="' + t[1] + '">' + ic(ICON[t[0]]) + '</button>').join('') +
      '</div>' +
      '<div class="ink-seg" role="group" aria-label="顏色">' + COLORS.map(c => '<button type="button" class="ink-tb ink-sw" data-color="' + c[0] + '" aria-label="' + c[1] + '色" title="' + c[1] + '"><i style="background:' + c[0] + '"></i></button>').join('') + '</div>' +
      '<div class="ink-seg" role="group" aria-label="粗細">' + SIZES.map(s => '<button type="button" class="ink-tb sz" data-size="' + s[0] + '" aria-label="' + s[1] + '" title="' + s[1] + '"><i style="width:' + (s[0] + 4) + 'px;height:' + (s[0] + 4) + 'px"></i></button>').join('') + '</div>' +
      '<div class="ink-seg" role="group" aria-label="編輯">' +
        '<button type="button" class="ink-tb" data-act="undo" aria-label="復原" title="復原">' + ic(ICON.undo) + '</button>' +
        '<button type="button" class="ink-tb" data-act="redo" aria-label="重做" title="重做">' + ic(ICON.redo) + '</button>' +
      '</div>' +
      '<button type="button" class="ink-tb wide" data-act="finger" aria-pressed="false" title="開：手指也能畫；關：手指用來捲動，只用觸控筆或滑鼠畫">' + ic(ICON.finger) + '<span>手指畫</span></button>' +
      '<button type="button" class="ink-tb wide danger" data-act="clear"><span>清除</span></button>' +
    '</div>' +
    '<div class="ink-paper"><canvas class="ink-main" aria-hidden="true"></canvas><canvas class="ink-live" role="img" aria-label="手寫區"></canvas></div>' +
    '<button type="button" class="ink-grow">' + ic(ICON.more) + '<span>加長紙張</span></button>';

  const paper = root.querySelector('.ink-paper'), main = root.querySelector('.ink-main'), liveC = root.querySelector('.ink-live');
  const mc = main.getContext('2d'), lc = liveC.getContext('2d');

  function syncBar() {
    root.querySelectorAll('[data-tool]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tool === pref.tool)));
    root.querySelectorAll('[data-color]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.color === pref.color)));
    root.querySelectorAll('[data-size]').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.size === pref.size)));
    root.querySelector('[data-act="undo"]').disabled = !undo.length;
    root.querySelector('[data-act="redo"]').disabled = !redo.length;
    const f = fingerOn(); root.querySelector('[data-act="finger"]').setAttribute('aria-pressed', String(f));
    liveC.style.touchAction = f ? 'none' : 'pan-x pan-y'; // 手指不畫時讓頁面照常捲動
    const cl = root.querySelector('[data-act="clear"] span'); cl.textContent = clearArm ? '再按一次清除' : '清除';
    root.querySelector('[data-act="clear"]').disabled = !strokes.length;
    root.querySelector('.ink-grow').hidden = h >= MAX_H;
  }

  // ---- 尺寸與重畫 ----
  function size() {
    const cw = paper.clientWidth; if (!cw) return;
    k = cw / W;
    const ch = Math.round(h * k);
    let dpr = Math.min(2, window.devicePixelRatio || 1);
    while (dpr > 1 && cw * ch * dpr * dpr > 12e6) dpr -= 0.25; // iPad Safari 單張畫布有像素上限
    [main, liveC].forEach(c => { c.width = Math.round(cw * dpr); c.height = Math.round(ch * dpr); c.style.height = ch + 'px'; });
    paper.style.height = ch + 'px';
    [mc, lc].forEach(c => c.setTransform(dpr * k, 0, 0, dpr * k, 0, 0)); // 之後一律用邏輯座標畫
    redraw();
  }
  // 一筆的外框（邏輯座標，含筆寬）：橡皮擦先用它篩掉碰不到的筆畫，重畫也只畫碰得到的
  const BOX = new WeakMap();
  function box(s) {
    let b = BOX.get(s);
    if (!b) {
      const p = s.p, pad = s.z * 1.5 + 2; b = [Infinity, Infinity, -Infinity, -Infinity];
      for (let i = 0; i < p.length; i += 3) { if (p[i] < b[0]) b[0] = p[i]; if (p[i] > b[2]) b[2] = p[i]; if (p[i + 1] < b[1]) b[1] = p[i + 1]; if (p[i + 1] > b[3]) b[3] = p[i + 1]; }
      b[0] -= pad; b[1] -= pad; b[2] += pad; b[3] += pad; BOX.set(s, b);
    }
    return b;
  }
  const meet = (a, b) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];
  const union = list => list.reduce((u, s) => { const b = box(s); return u ? [Math.min(u[0], b[0]), Math.min(u[1], b[1]), Math.max(u[2], b[2]), Math.max(u[3], b[3])] : b.slice(); }, null);
  // area（邏輯座標的外框）有給就只重畫那一塊：擦掉或復原一筆不必整張重畫。裁切框對齊到實際像素，邊緣才不會留痕
  function redraw(area) {
    const T = mc.getTransform();
    mc.save(); mc.setTransform(1, 0, 0, 1, 0, 0);
    if (area) {
      const x = Math.floor(area[0] * T.a), y = Math.floor(area[1] * T.d), w = Math.ceil(area[2] * T.a) - x, hh = Math.ceil(area[3] * T.d) - y;
      mc.beginPath(); mc.rect(x, y, w, hh); mc.clip(); mc.clearRect(x, y, w, hh);
    } else mc.clearRect(0, 0, main.width, main.height);
    mc.setTransform(T);
    strokes.forEach(s => { if (!area || meet(box(s), area)) drawStroke(mc, s); });
    mc.restore();
  }
  function clearLive() { lc.save(); lc.setTransform(1, 0, 0, 1, 0, 0); lc.clearRect(0, 0, liveC.width, liveC.height); lc.restore(); }

  const wid = (s, pr) => s.z * (0.35 + pr / 100 * 1.1);
  function drawStroke(c, s) {
    const p = s.p, n = p.length / 3;
    if (!n) return;
    c.save(); c.lineCap = 'round'; c.lineJoin = 'round'; c.strokeStyle = c.fillStyle = s.c;
    if (s.t === 'h') { // 螢光筆：固定粗細的一整條半透明路徑（分段畫會在接點疊深）
      c.globalAlpha = 0.32; c.lineWidth = s.z * 2.6;
      c.beginPath(); c.moveTo(p[0], p[1]);
      if (n === 1) c.lineTo(p[0] + 0.1, p[1]);
      for (let i = 1; i < n - 1; i++) c.quadraticCurveTo(p[i * 3], p[i * 3 + 1], (p[i * 3] + p[i * 3 + 3]) / 2, (p[i * 3 + 1] + p[i * 3 + 4]) / 2);
      if (n > 1) c.lineTo(p[(n - 1) * 3], p[(n - 1) * 3 + 1]);
      c.stroke();
    } else if (n === 1) {
      c.beginPath(); c.arc(p[0], p[1], wid(s, p[2]) / 2, 0, Math.PI * 2); c.fill();
    } else { // 筆：每一段依壓力換粗細，段與段用中點接成平滑曲線
      let x0 = p[0], y0 = p[1];
      for (let i = 1; i < n; i++) {
        const x = p[i * 3], y = p[i * 3 + 1], last = i === n - 1;
        const mx = last ? x : (x + p[i * 3 + 3]) / 2, my = last ? y : (y + p[i * 3 + 4]) / 2;
        c.lineWidth = wid(s, (p[i * 3 - 1] + p[i * 3 + 2]) / 2);
        c.beginPath(); c.moveTo(x0, y0); c.quadraticCurveTo(x, y, mx, my); c.stroke();
        x0 = mx; y0 = my;
      }
    }
    c.restore();
  }

  // ---- 輸入 ----
  function pt(e) { const r = liveC.getBoundingClientRect(); return [Math.round((e.clientX - r.left) / k), Math.round((e.clientY - r.top) / k), e.pointerType === 'pen' && e.pressure > 0 ? Math.round(e.pressure * 100) : 50]; }
  function scroller() { // 包著手寫板、真的能捲的那一層（筆記區是編輯器內文，臨時筆記是面板）
    for (let el = root.parentElement; el; el = el.parentElement) { const o = getComputedStyle(el).overflowY; if ((o === 'auto' || o === 'scroll') && el.scrollHeight > el.clientHeight) return el; }
    return document.scrollingElement;
  }
  function drop() { const c = cur; cur = null; penDown = false; if (raf) { cancelAnimationFrame(raf); raf = 0; } clearLive(); return c; }
  function erased(c) { if (c.erase.length) { undo.push({ t: 'del', items: c.erase }); redo = []; changed(); } }
  function down(e) {
    if (e.pointerType === 'touch' && (penDown || !fingerOn())) return; // 寫字時手掌碰到、或手指設成捲動
    if (e.pointerType === 'touch') {
      fingers.set(e.pointerId, e.clientY);
      if (fingers.size > 1) { // 第二指放下：剛起頭的那一筆不算，改成捲動
        const c = drop(); if (c && c.erase) erased(c);
        pan = pan || scroller(); e.preventDefault(); return;
      }
    }
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (cur) return;
    if (e.pointerType === 'pen' && !pref.penSeen) {
      pref.penSeen = true; lsSet(pref); syncBar();
      if (pref.finger == null && opt.onInfo) opt.onInfo('偵測到觸控筆：之後用筆寫字、手指捲動（工具列「手指畫」可切換）');
    }
    e.preventDefault();
    try { liveC.setPointerCapture(e.pointerId); } catch (er) {}
    penDown = e.pointerType === 'pen';
    clearArm = 0;
    const q = pt(e);
    if (pref.tool === 'eraser') { cur = { id: e.pointerId, erase: [], last: q }; eraseAt(q, q); }
    else { cur = { id: e.pointerId, s: { c: pref.color, z: pref.size, t: pref.tool === 'hl' ? 'h' : 'p', p: q.slice() } }; paint(); }
  }
  function move(e) {
    if (fingers.has(e.pointerId)) {
      const y0 = fingers.get(e.pointerId); fingers.set(e.pointerId, e.clientY);
      if (pan) { pan.scrollTop -= (e.clientY - y0) / fingers.size; e.preventDefault(); return; }
    }
    if (!cur || e.pointerId !== cur.id) return;
    e.preventDefault();
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    (evs.length ? evs : [e]).forEach(ev => {
      const q = pt(ev);
      if (cur.erase) { eraseAt(cur.last, q); cur.last = q; return; }
      const p = cur.s.p, lx = p[p.length - 3], ly = p[p.length - 2];
      if (Math.abs(q[0] - lx) + Math.abs(q[1] - ly) < 1.5) return; // 太近的點不存，檔案小、線也比較順
      p.push(q[0], q[1], q[2]);
    });
    if (!cur.erase && !raf) raf = requestAnimationFrame(paint);
  }
  function up(e) {
    if (fingers.delete(e.pointerId) && !fingers.size) pan = null;
    if (!cur || e.pointerId !== cur.id) return;
    const c = drop();
    if (c.erase) { erased(c); return; }
    strokes.push(c.s); drawStroke(mc, c.s);
    undo.push({ t: 'add', s: c.s }); redo = []; changed();
  }
  function paint() { raf = 0; if (!cur || cur.erase) return; clearLive(); drawStroke(lc, cur.s); }

  // 筆畫橡皮擦：碰到哪一筆就整筆擦掉
  function segDist(px, py, ax, ay, bx, by) { const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy; let t = L ? ((px - ax) * dx + (py - ay) * dy) / L : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(px - ax - t * dx, py - ay - t * dy); }
  function hit(s, a, b, r) {
    if (!meet(box(s), [Math.min(a[0], b[0]) - r, Math.min(a[1], b[1]) - r, Math.max(a[0], b[0]) + r, Math.max(a[1], b[1]) + r])) return false;
    const p = s.p, n = p.length / 3, rr = r + (s.t === 'h' ? s.z * 1.3 : s.z / 2);
    for (let i = 0; i < n; i++) {
      const x = p[i * 3], y = p[i * 3 + 1];
      if (segDist(x, y, a[0], a[1], b[0], b[1]) < rr) return true;
      if (i && segDist((x + p[i * 3 - 3]) / 2, (y + p[i * 3 - 2]) / 2, a[0], a[1], b[0], b[1]) < rr) return true;
    }
    return false;
  }
  function eraseAt(a, b) {
    const r = 6 + pref.size * 1.5;
    const gone = [];
    for (let i = strokes.length - 1; i >= 0; i--) if (hit(strokes[i], a, b, r)) { gone.push(strokes[i]); cur.erase.push([i, strokes[i]]); strokes.splice(i, 1); }
    if (gone.length) redraw(union(gone));
  }

  function changed() { syncBar(); if (opt.onChange) opt.onChange(); }
  function doUndo() {
    const a = undo.pop(); if (!a) return;
    if (a.t === 'add') { const i = strokes.lastIndexOf(a.s); if (i >= 0) strokes.splice(i, 1); redraw(box(a.s)); }
    else if (a.t === 'del') { a.items.slice().reverse().forEach(x => strokes.splice(x[0], 0, x[1])); redraw(union(a.items.map(x => x[1]))); }
    else if (a.t === 'clear') { strokes = a.strokes.slice(); if (a.h > h) { h = a.h; size(); } else redraw(); }
    redo.push(a); changed();
  }
  function doRedo() {
    const a = redo.pop(); if (!a) return;
    if (a.t === 'add') { strokes.push(a.s); drawStroke(mc, a.s); }
    else if (a.t === 'del') { a.items.forEach(x => { const i = strokes.indexOf(x[1]); if (i >= 0) strokes.splice(i, 1); }); redraw(union(a.items.map(x => x[1]))); }
    else if (a.t === 'clear') { strokes = []; redraw(); }
    undo.push(a); changed();
  }

  root.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || !root.contains(b)) return;
    if (b.dataset.tool) { pref.tool = b.dataset.tool; lsSet(pref); }
    else if (b.dataset.color) { pref.color = b.dataset.color; if (pref.tool === 'eraser') pref.tool = 'pen'; lsSet(pref); }
    else if (b.dataset.size) { pref.size = +b.dataset.size; lsSet(pref); }
    else if (b.dataset.act === 'undo') doUndo();
    else if (b.dataset.act === 'redo') doRedo();
    else if (b.dataset.act === 'finger') { pref.finger = !fingerOn(); lsSet(pref); if (opt.onInfo) opt.onInfo(pref.finger ? '手指也能畫（要捲動：兩指一起拖，或拖紙張外面）' : '手指用來捲動，用觸控筆或滑鼠畫'); }
    else if (b.dataset.act === 'clear') {
      if (!clearArm) { clearArm = setTimeout(() => { clearArm = 0; syncBar(); }, 3000); }
      else { clearTimeout(clearArm); clearArm = 0; bak = { w: W, h, s: strokes.slice() }; undo.push({ t: 'clear', strokes: bak.s, h }); redo = []; strokes = []; redraw(); changed(); return; }
    }
    else if (b.classList.contains('ink-grow')) { h = Math.min(MAX_H, h + STEP); size(); changed(); paper.scrollIntoView && b.scrollIntoView({ block: 'nearest' }); return; }
    syncBar();
  });
  liveC.addEventListener('pointerdown', down);
  liveC.addEventListener('pointermove', move);
  liveC.addEventListener('pointerup', up);
  liveC.addEventListener('pointercancel', up);
  liveC.addEventListener('lostpointercapture', up); // 沒收到 pointerup 就被搶走：收尾，下一筆才畫得出來
  // iPad Safari：手指設成捲動時，Apple Pencil 也會被當成捲動；觸控筆的 touch 事件擋掉預設動作才畫得出來
  const stylus = e => { for (const t of e.changedTouches) if (t.touchType === 'stylus') { e.preventDefault(); return; } };
  liveC.addEventListener('touchstart', stylus, { passive: false });
  liveC.addEventListener('touchmove', stylus, { passive: false });
  const ro = new ResizeObserver(() => { if (Math.abs(paper.clientWidth / W - k) > 0.001 || !main.width) size(); });
  ro.observe(paper);

  const clean = ink => ink && Array.isArray(ink.s) ? ink.s.filter(s => s && Array.isArray(s.p) && s.p.length >= 3).map(s => ({ c: String(s.c || '#1d2322'), z: +s.z || 6, t: s.t === 'h' ? 'h' : 'p', p: s.p.map(Number) })) : [];
  const pack = (list, hh) => ({ w: W, h: hh, s: list.map(s => ({ c: s.c, z: s.z, t: s.t, p: s.p })) });
  return {
    // was＝上次清除前的筆畫（紙是空的才有）：放回復原紀錄，關掉再打開還能按「復原」救回來
    load(ink, was) {
      strokes = clean(ink);
      h = Math.max(START_H, Math.min(MAX_H, ink && +ink.h || START_H));
      const old = strokes.length ? [] : clean(was);
      bak = old.length ? { w: W, h: Math.max(START_H, Math.min(MAX_H, +was.h || START_H)), s: old } : null;
      undo = bak ? [{ t: 'clear', strokes: bak.s, h: bak.h }] : []; redo = []; cur = null; pan = null; fingers.clear();
      size(); syncBar();
    },
    get() { return strokes.length ? pack(strokes, h) : null; },
    cleared() { return !strokes.length && bak ? pack(bak.s, bak.h) : null; }
  };
}
