/* 首頁開場：古老石牆正中刻著網站的掌印，點一下 → 掌墊注入顏色 → 火焰趾墊點燃 → 牆裂開 → 畫面全白 → 走進森林。
   這支是門面：hub.js 只跟 window.HubGate 講話。
   2026-12-18 起主要是「影片版」：播一支預先算好（路徑追蹤）的影片（media/gate/），不在使用者的裝置上即時算圖（使用者覺得 12-16 的即時 WebGL 動畫太粗糙，
   也不想吃裝置效能；舊的 WebGL 版封存在 legacy/gate-webgl-20261216/）。閒置時只顯示一張靜態圖（＝影片第一格），按下去才播。
   減少動態、本機強制 ?gate=lite、靜態圖載不到、瀏覽器不能播 H.264 時用簡易版（純 CSS／SVG，閒置時完全不動）；
   影片播不起來、出錯或卡住時，用簡易版同一套白光收尾，一定走得到森林。 */
(function () {
  'use strict';
  var LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname); // 測試用的網址參數只在本機認，正式站不給人亂切
  var RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var Q = LOCAL ? location.search : '';
  var FORCE = (/[?&]gate=(lite)(?:&|$)/.exec(Q) || [])[1] || ''; // ?gate=lite：強制簡易版
  var SEEK = (/[?&]gatet=(\d+(?:\.\d+)?)(?:&|$)/.exec(Q) || [])[1];
  var NS = 'http://www.w3.org/2000/svg';
  // 影片檔的版本：換掉 media/gate/ 的影片或靜態圖時把這個數字加 1（四個網址都帶 ?v=，瀏覽器才不會拿快取裡的舊檔）。
  // 檔名與尺寸不能變；畫面裡掌印與地面的位置改了要一起改下面的 SRC。產生方式見 scripts/make_gate_media.sh
  var MEDIA_V = 1;
  // 兩支影片（橫、直）：w×h＝來源尺寸；cx、cy＝掌印方框中心、box＝方框邊長、floor＝地面線的 y（都是來源像素）
  var SRC = {
    l: { o: 'l', w: 1600, h: 900, cx: 800, cy: 423, box: 450, floor: 756 },
    p: { o: 'p', w: 900, h: 1600, cx: 450, cy: 752, box: 450, floor: 1085 }
  };
  ['l', 'p'].forEach(function (k) { SRC[k].mp4 = 'media/gate/gate-' + k + '.mp4?v=' + MEDIA_V; SRC[k].jpg = 'media/gate/gate-' + k + '.jpg?v=' + MEDIA_V; });
  var ANCHOR = 0.47;     // 掌印中心放在畫面高度 47% 的地方（和簡易版 HubPaw.layout 一樣），蓋滿畫面的前提下盡量做到
  var NOFRAME = 1.5;     // 按下去 1.5 秒還沒有任何一格畫面出來（網路慢、卡住）：改用白光收尾
  var SKIP_MS = 250;     // 跳過：白光蓋上的時間
  // 簡易版的顏色：閒置時掌墊是中灰、趾墊幾乎和牆同色（刻在石頭上、還沒點火）
  var IDLE = { legs: '#7c7872', v: '#7c7872', toe: '#46433f', inner: '#4b4844' };
  // 簡易版時間表（秒）：掌墊上色 0.5 秒 → 趾墊每 0.12 秒點一個 → 0.85 秒起轉白 → 1.1 秒全白
  var T_TOE = 0.5, T_STEP = 0.12, T_WHITE = 0.85, T_DONE = 1.1;

  var host = null, mode = '', state = 'idle', cb = null, lite = null, timers = [], vis = -1, watch = 0, ending = false;
  // 影片版的元件：pic＝目前用的那組來源（SRC.l／SRC.p）、poster＝靜態圖、vid＝影片、white＝跳過／收尾用的白光
  var pic = null, poster = null, vid = null, white = null, primed = false, shown = false, posterOK = false;
  var pal = function () { try { return HubPaw.today(); } catch (e) { return { legs: '#c3cad4', v: '#ff6b5c', toe: '#ff6b5c', inner: '#ffd27a' }; } };
  function later(fn, s) { timers.push(setTimeout(fn, s * 1000)); }
  function clearTimers() { timers.forEach(clearTimeout); timers = []; clearTimeout(watch); }
  // 看門狗：過了 s 秒還沒全白就用白光收尾。分頁在背景時瀏覽器會把影片停住，不算它壞掉：等回到前景再算
  function arm(s) { clearTimeout(watch); watch = setTimeout(function () { if (state !== 'playing') return; if (document.hidden) arm(s); else whiteOut(SKIP_MS); }, s * 1000); }
  // 排版改了（簡易版／影片版互換、靜態圖載好了）：通知 hub.js 重排按鈕與文字
  function relayout() { var f = window.HubGate && HubGate.onlayout; if (f) try { f(); } catch (e) {} }

  // 全白的那一刻：只通知一次（影片播完、簡易版計時、白光收尾、看門狗，誰先到算誰）
  function fireWhite() {
    if (state !== 'playing') return;
    clearTimers(); state = 'white'; ending = false;
    var f = cb; cb = null;
    if (f) try { f(); } catch (e) { setTimeout(function () { throw e; }); }
  }
  // 白光收尾：白色在 ms 毫秒內蓋上，接著算全白。影片版、簡易版共用（跳過、播不起來、看門狗都走這裡）
  function whiteOut(ms) {
    if (state !== 'playing' || ending) return;
    ending = true; clearTimers();
    if (vid) try { vid.pause(); } catch (e) {}
    var w = mode === 'video' ? white : lite && lite.white;
    if (!w) { fireWhite(); return; }
    w.style.transition = 'opacity ' + ms + 'ms ease-in'; void w.offsetWidth; w.style.opacity = '1';
    later(fireWhite, (ms + 40) / 1000);
  }

  // ---------- 影片版 ----------
  var orient = function () { return innerWidth >= innerHeight ? 'l' : 'p'; };
  // 「蓋滿」：倍率取 max(寬比, 高比)；掌印中心對到水平正中、畫面高度 47%，再夾住，保證四邊都不露出空白
  function fit(S) {
    var W = innerWidth || 1, H = innerHeight || 1, s = Math.max(W / S.w, H / S.h), dw = S.w * s, dh = S.h * s;
    var left = Math.min(0, Math.max(W - dw, W / 2 - S.cx * s)), top = Math.min(0, Math.max(H - dh, H * ANCHOR - S.cy * s));
    return { s: s, left: left, top: top, w: dw, h: dh };
  }
  function place(e, F) { var st = e.style; st.left = F.left + 'px'; st.top = F.top + 'px'; st.width = F.w + 'px'; st.height = F.h + 'px'; }
  function showVid(on) { if (vid) vid.classList.toggle('on', !!on); }
  // 換來源（橫↔直）：只在閒置時換；播放中照樣播原本那支，只重新對位置
  function usePic(o) {
    pic = SRC[o]; posterOK = false;
    poster.classList.add('off'); poster.src = pic.jpg;
    showVid(false);
    if (primed) { vid.src = pic.mp4; try { vid.load(); } catch (e) {} }
  }
  function refit() {
    if (!poster) return;
    if (state === 'idle' && orient() !== pic.o) usePic(orient());
    var F = fit(pic); place(poster, F); if (vid) place(vid, F);
  }
  function buildPic(withVideo) {
    poster = document.createElement('img');
    poster.className = 'gate-pic gate-poster off'; poster.alt = ''; poster.decoding = 'async'; poster.setAttribute('aria-hidden', 'true'); poster.draggable = false;
    poster.addEventListener('load', function () { posterOK = true; poster.classList.remove('off'); if (lite) lite.root.style.visibility = 'hidden'; relayout(); });
    poster.addEventListener('error', function () { posterFail(); });
    host.appendChild(poster);
    if (withVideo) {
      vid = document.createElement('video');
      vid.className = 'gate-pic gate-vid';
      vid.muted = true; vid.defaultMuted = true; vid.playsInline = true; vid.controls = false; vid.preload = 'none';
      vid.setAttribute('muted', ''); vid.setAttribute('playsinline', ''); vid.setAttribute('webkit-playsinline', '');
      vid.setAttribute('disablepictureinpicture', ''); vid.setAttribute('disableremoteplayback', '');
      vid.setAttribute('aria-hidden', 'true'); vid.tabIndex = -1;
      vid.addEventListener('timeupdate', function () {
        if (state !== 'playing' || ending) return;
        if (vid.currentTime > 0) presented();
        if (vid.duration && vid.currentTime >= vid.duration - 0.08) fireWhite();
      });
      vid.addEventListener('ended', function () { if (state === 'playing' && !ending) fireWhite(); });
      vid.addEventListener('error', function () { if (state === 'playing') whiteOut(SKIP_MS); });
      host.appendChild(vid);
      white = document.createElement('div'); white.className = 'gate-white'; host.appendChild(white);
    }
    pic = SRC[orient()]; poster.src = pic.jpg; refit();
  }
  // 靜態圖載不到：影片版整個不用了，換簡易版（減少動態時則只是拿掉靜態圖，露出底下的簡易版）
  function posterFail() {
    var p = poster, v = vid, w = white;
    poster = vid = white = null; posterOK = false;
    [p, v, w].forEach(function (e) { if (e && e.parentNode) e.parentNode.removeChild(e); });
    if (v) try { v.pause(); v.removeAttribute('src'); v.load(); } catch (e) {}
    if (mode === 'video') { mode = 'lite'; host.setAttribute('data-mode', 'lite'); }
    if (!lite) buildLite(); else lite.root.style.visibility = '';
    if (state === 'playing') { ending = false; clearTimers(); liteLook(5, false); whiteOut(SKIP_MS); }
    relayout();
  }
  // 預先載入：石牆第一次出現時才開始抓影片（直接開在森林就不抓）；省流量模式只抓檔頭
  function prime() {
    if (primed || !vid) return;
    primed = true;
    var c = navigator.connection;
    vid.preload = c && c.saveData ? 'metadata' : 'auto';
    vid.src = pic.mp4;
    try { vid.load(); } catch (e) {}
  }
  // 影片真的開始出畫面了才把它疊上來（之前一直是靜態圖，不會閃黑）
  var tok = 0;
  function presented() { if (state === 'playing' && !ending && vid && !vid.classList.contains('on')) showVid(true); }
  function watchFrames(t) {
    if (!vid || !vid.requestVideoFrameCallback) return;
    vid.requestVideoFrameCallback(function () { if (t === tok && vid && vid.currentTime > 0) presented(); else if (t === tok && state === 'playing') watchFrames(t); });
  }
  // 按下去 1.5 秒內沒有畫面：網路慢或卡住，改用白光收尾。分頁在背景時不算
  function noFrame(t, s) {
    later(function () {
      if (t !== tok || state !== 'playing' || ending || (vid && vid.classList.contains('on'))) return;
      if (document.hidden) noFrame(t, 0.5); else whiteOut(SKIP_MS);
    }, s);
  }
  function videoPlay() {
    var t = ++tok;
    prime();
    white.style.transition = 'none'; white.style.opacity = '0';
    if (vid.error) { whiteOut(SKIP_MS); return; }
    showVid(false);
    try { if (vid.currentTime > 0) vid.currentTime = 0; } catch (e) {}
    var p;
    try { p = vid.play(); } catch (e) { whiteOut(SKIP_MS); return; } // 一定要在使用者這次點擊裡呼叫（iOS 才肯播）
    if (p && p.then) p.then(null, function () { if (t === tok) whiteOut(SKIP_MS); });
    watchFrames(t);
    noFrame(t, NOFRAME);
    arm((vid.duration || 6.4) + 2.5);
  }

  // ---------- 簡易版 ----------
  function el(tag, attrs, parent) {
    var e = document.createElementNS(NS, tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  function buildLite() {
    var P = window.HubPaw, root = document.createElement('div');
    root.className = 'gate-lite';
    // 石塊接縫：一張內嵌 SVG 的重複圖樣（錯縫砌），靜態、不動
    var j = el('svg', { 'class': 'gate-joints', 'aria-hidden': 'true' }, root), defs = el('defs', {}, j);
    var pt = el('pattern', { id: 'gateBlk', width: 168, height: 112, patternUnits: 'userSpaceOnUse' }, defs);
    el('path', { d: 'M0 .5H168M0 56.5H168M.5 0V56M96.5 56V112M60.5 0V56', fill: 'none', stroke: 'rgba(0,0,0,.32)', 'stroke-width': 2 }, pt);
    el('path', { d: 'M0 2H168M0 58H168M2 0V56M98 56V112M62 0V56', fill: 'none', stroke: 'rgba(255,255,255,.035)', 'stroke-width': 1 }, pt);
    el('rect', { width: '100%', height: '100%', fill: 'url(#gateBlk)' }, j);
    var floor = document.createElement('div'); floor.className = 'gate-floor'; root.appendChild(floor);
    // 掌印：和 icon 同一份造型（HubPaw）。每一筆先畫一道往右下偏的深色當刻痕的陰影，再畫本體
    var svg = el('svg', { 'class': 'gate-paw', viewBox: '0 0 ' + P.VB + ' ' + P.VB, 'aria-hidden': 'true' }, root), toes = [];
    [['groove', 0.45, 0.7], ['face', 0, 0]].forEach(function (L) {
      var g = el('g', { 'class': 'gp-' + L[0], transform: 'translate(' + L[1] + ' ' + L[2] + ')' }, svg);
      P.TOES.forEach(function (t, i) {
        var tr = 'translate(' + t.x + ' ' + t.y + ') rotate(' + t.rot + ') scale(' + (t.k * t.side).toFixed(2) + ' ' + t.k + ')';
        var a = el('path', { d: P.FLAME, transform: tr, 'class': 'gp-flame' }, g), b = el('path', { d: P.INNER, transform: tr, 'class': 'gp-inner' }, g);
        if (L[0] === 'face') toes[i] = [a, b];
      });
      var pad = el('g', { fill: 'none', 'stroke-width': P.STROKE, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, g);
      el('path', { d: P.LEGS, 'class': 'gp-legs' }, pad); el('path', { d: P.V, 'class': 'gp-v' }, pad);
    });
    var w = document.createElement('div'); w.className = 'gate-white'; root.appendChild(w);
    host.insertBefore(root, host.firstChild); // 減少動態時靜態圖疊在它上面
    lite = { root: root, svg: svg, floor: floor, toes: toes, white: w };
    var c = pal(), s = root.style;
    s.setProperty('--gp-legs', c.legs); s.setProperty('--gp-v', c.v); s.setProperty('--gp-toe', c.toe); s.setProperty('--gp-inner', c.inner);
    s.setProperty('--gi-legs', IDLE.legs); s.setProperty('--gi-v', IDLE.v); s.setProperty('--gi-toe', IDLE.toe); s.setProperty('--gi-inner', IDLE.inner);
    liteLayout(); liteLook(0, false);
  }
  function liteLayout() {
    if (!lite) return;
    var L = HubPaw.layout(innerWidth, innerHeight), s = lite.svg.style;
    s.left = L.x + 'px'; s.top = L.y + 'px'; s.width = s.height = L.s + 'px';
    lite.floor.style.top = L.floorY + 'px';
  }
  // 靜態外觀：lit＝0 閒置、1 掌墊上色、2 以上＝再加上點亮的趾墊數（2＝第一個…5＝四個全亮）；white＝蓋上白光
  function liteLook(lit, wh) {
    if (!lite) return;
    lite.root.classList.add('still'); // 一次到位，不走過場
    lite.root.classList.toggle('pad-on', lit >= 1);
    HubPaw.IGNITE.forEach(function (ti, n) { var on = lit >= 2 + n; lite.toes[ti][0].classList.toggle('on', on); lite.toes[ti][1].classList.toggle('on', on); });
    lite.white.style.transition = 'none'; lite.white.style.opacity = wh ? '1' : '0';
    void lite.root.offsetWidth; lite.root.classList.remove('still');
  }
  function litePlay() {
    if (RM) { liteLook(5, true); fireWhite(); return; } // 減少動態：不走過場，直接全白
    lite.root.classList.add('pad-on');
    HubPaw.IGNITE.forEach(function (ti, n) {
      later(function () { lite.toes[ti][0].classList.add('on'); lite.toes[ti][1].classList.add('on'); }, T_TOE + n * T_STEP);
    });
    later(function () { lite.white.style.transition = 'opacity .25s ease-in'; lite.white.style.opacity = '1'; }, T_WHITE);
    later(fireWhite, T_DONE);
  }

  function onResize() { liteLayout(); refit(); }

  window.HubGate = {
    get mode() { return mode; },
    get state() { return state; },
    onlayout: null, // hub.js 設定：排版來源換了（例如靜態圖載好、改用簡易版）時呼叫
    mount: function (h) {
      host = h; if (!host) return;
      var can = false;
      try { var t = document.createElement('video'); can = !!(t.canPlayType && t.canPlayType('video/mp4; codecs="avc1.4d401f"')); } catch (e) {}
      mode = FORCE !== 'lite' && !RM && can ? 'video' : 'lite';
      if (mode === 'video') buildPic(true);
      else { buildLite(); if (RM && FORCE !== 'lite') buildPic(false); } // 減少動態：不播，但閒置的牆用那張靜態圖（載得到的話）
      host.setAttribute('data-mode', mode);
      addEventListener('resize', onResize);
      addEventListener('orientationchange', onResize);
      if (SEEK != null) this.seek(+SEEK);
    },
    // 從閒置開始播；onWhite 在畫面全白時呼叫一次。播放中再叫一次＝跳過
    play: function (x, y, onWhite) {
      if (!host) return;
      if (state === 'playing') { this.skip(); return; }
      if (state !== 'idle') return;
      state = 'playing'; cb = onWhite || null; ending = false;
      if (mode === 'video') videoPlay(); else litePlay();
    },
    skip: function () {
      if (state !== 'playing') return;
      if (mode === 'video') whiteOut(SKIP_MS);
      else { clearTimers(); liteLook(5, true); fireWhite(); }
    },
    reset: function () {
      clearTimers(); cb = null; state = 'idle'; ending = false; tok++;
      if (vid) { try { vid.pause(); if (vid.readyState > 0) vid.currentTime = 0; } catch (e) {} showVid(false); }
      if (white) { white.style.transition = 'none'; white.style.opacity = '0'; }
      if (lite) liteLook(0, false);
      refit(); // 播放中轉了方向：現在才換成另一支
    },
    show: function (k) {
      if (!host || k === vis) return;
      vis = k;
      if (k <= 0) { host.style.display = 'none'; if (vid) try { vid.pause(); } catch (e) {} return; }
      host.style.display = ''; host.style.opacity = k >= 1 ? '' : k.toFixed(3);
      if (!shown) { shown = true; prime(); }
    },
    // 掌印方框與地面線（CSS px）。畫面上是影片／靜態圖時照「蓋滿」的位置算，否則用簡易版的版面公式（HubPaw.layout）
    layout: function () {
      var W = innerWidth, H = innerHeight;
      if (poster && (mode === 'video' || posterOK)) {
        refit();
        var F = fit(pic), b = pic.box * F.s, cx = F.left + pic.cx * F.s, cy = F.top + pic.cy * F.s;
        return { x: cx - b / 2, y: cy - b / 2, w: b, h: b, cx: cx, cy: cy, s: b, floorY: F.top + pic.floor * F.s };
      }
      var L = HubPaw.layout(W, H);
      return { x: L.x, y: L.y, w: L.s, h: L.s, cx: L.cx, cy: L.cy, s: L.s, floorY: L.floorY };
    },
    rect: function () { var L = this.layout(); return { x: L.x, y: L.y, w: L.w, h: L.h }; },
    // 定格在第 t 秒（截圖、測試用）。影片版：等跳到那一格（seeked）才疊上影片；簡易版：0＝閒置、0.5 秒前掌墊上色中、之後趾墊依序點亮
    seek: function (t) {
      clearTimers();
      if (mode === 'video' && vid) {
        prime(); vid.preload = 'auto';
        var go = function () {
          vid.addEventListener('seeked', function f() { vid.removeEventListener('seeked', f); if (state === 'idle') showVid(t > 0); });
          try { vid.pause(); vid.currentTime = t; } catch (e) {}
        };
        if (vid.readyState >= 1) go(); else vid.addEventListener('loadedmetadata', function f() { vid.removeEventListener('loadedmetadata', f); go(); });
        return;
      }
      if (!lite) return;
      liteLook(t <= 0 ? 0 : t < T_TOE ? 1 : Math.min(5, 2 + Math.floor((t - T_TOE) / T_STEP)), false);
    }
  };
})();
