/* 首頁開場（2026-12-16）：古老石牆正中刻著網站的掌印，點一下 → 掌墊注入顏色 → 四個火焰趾墊由兩側往中間點燃 → 畫面全白 → 走進森林。
   這支是門面：hub.js 只跟 window.HubGate 講話。有 WebGL 版（shared/gate-gl.js 的 HubGateGL）而且建得起來就用它；
   沒有、軟體算圖（正式站）、減少動態、建立失敗或中途掉了 context，就換成這裡的簡易版（純 CSS／SVG，沒有 canvas，閒置時完全不動）。
   跟 HubGateGL 的每一次往來都包 try/catch：那邊出任何錯，首頁照樣能用。 */
(function () {
  'use strict';
  var LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname); // 測試用的網址參數只在本機認，正式站不給人亂切
  var RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var Q = LOCAL ? location.search : '';
  var FORCE = (/[?&]gate=(lite|gl)(?:&|$)/.exec(Q) || [])[1] || '';
  var SEEK = (/[?&]gatet=(\d+(?:\.\d+)?)(?:&|$)/.exec(Q) || [])[1];
  var NS = 'http://www.w3.org/2000/svg';
  // 簡易版的顏色：閒置時掌墊是中灰、趾墊幾乎和牆同色（刻在石頭上、還沒點火）
  var IDLE = { legs: '#7c7872', v: '#7c7872', toe: '#46433f', inner: '#4b4844' };
  // 簡易版時間表（秒）：掌墊上色 0.5 秒 → 趾墊每 0.12 秒點一個 → 0.85 秒起轉白 → 1.1 秒全白
  var T_TOE = 0.5, T_STEP = 0.12, T_WHITE = 0.85, T_DONE = 1.1;

  var host = null, mode = '', state = 'idle', cb = null, inst = null, lite = null, timers = [], vis = -1, running = false, watch = 0;
  var pal = function () { try { return HubPaw.today(); } catch (e) { return { legs: '#c3cad4', v: '#ff6b5c', toe: '#ff6b5c', inner: '#ffd27a' }; } };
  function later(fn, s) { timers.push(setTimeout(fn, s * 1000)); }
  function clearTimers() { timers.forEach(clearTimeout); timers = []; clearTimeout(watch); }
  // 看門狗：WebGL 版過了 s 秒還沒說全白就換簡易版收尾。分頁在背景時 WebGL 版本來就停著不畫，不算它壞掉：等回到前景再算（不然播到一半切走分頁，回來石牆就被換成簡易版）
  function arm(s) { clearTimeout(watch); watch = setTimeout(function () { if (state !== 'playing') return; if (document.hidden) arm(s); else toLite(); }, s * 1000); }

  // 全白的那一刻：只通知一次（GL 版 onWhite、簡易版計時、看門狗，誰先到算誰）
  function fireWhite() {
    if (state !== 'playing') return;
    clearTimers(); state = 'white';
    var f = cb; cb = null;
    if (f) try { f(); } catch (e) { setTimeout(function () { throw e; }); }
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
    var white = document.createElement('div'); white.className = 'gate-white'; root.appendChild(white);
    host.appendChild(root);
    lite = { root: root, svg: svg, floor: floor, toes: toes, white: white };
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
  function liteLook(lit, white) {
    if (!lite) return;
    lite.root.classList.add('still'); // 一次到位，不走過場
    lite.root.classList.toggle('pad-on', lit >= 1);
    HubPaw.IGNITE.forEach(function (ti, n) { var on = lit >= 2 + n; lite.toes[ti][0].classList.toggle('on', on); lite.toes[ti][1].classList.toggle('on', on); });
    lite.white.style.opacity = white ? '1' : '0';
    void lite.root.offsetWidth; lite.root.classList.remove('still');
  }
  function litePlay() {
    if (RM) { liteLook(5, true); fireWhite(); return; } // 減少動態：不走過場，直接全白
    lite.root.classList.add('pad-on');
    HubPaw.IGNITE.forEach(function (ti, n) {
      later(function () { lite.toes[ti][0].classList.add('on'); lite.toes[ti][1].classList.add('on'); }, T_TOE + n * T_STEP);
    });
    later(function () { lite.white.classList.add('fade'); lite.white.style.opacity = '1'; }, T_WHITE);
    later(fireWhite, T_DONE);
  }

  // ---------- WebGL 版 ----------
  function tryGL(soft) {
    if (!window.HubGateGL) return null;
    try {
      var i = HubGateGL.create(host, { allowSoftware: !!soft, palette: pal() });
      if (!i) return null;
      i.onWhite = function () { if (inst === i) fireWhite(); };
      i.onLost = function () { if (inst === i) toLite(); };
      return i;
    } catch (e) { return null; }
  }
  function gl(fn) { // 呼叫 WebGL 版；丟錯就當場換成簡易版
    if (!inst) return;
    try { fn(inst); } catch (e) { toLite(); }
  }
  // WebGL 版掉了（context lost、呼叫出錯、看門狗）：拆掉，換簡易版接手；播到一半就用簡易版的白光收尾
  function toLite() {
    var i = inst; inst = null;
    if (i) { try { i.destroy(); } catch (e) {} if (i.canvas && i.canvas.parentNode) i.canvas.parentNode.removeChild(i.canvas); }
    if (mode === 'lite' && lite) return;
    mode = 'lite'; host.setAttribute('data-mode', 'lite');
    if (!lite) buildLite();
    if (state === 'playing') {
      clearTimers(); liteLook(5, false);
      later(function () { lite.white.classList.add('fade'); lite.white.style.opacity = '1'; }, 0.05);
      later(fireWhite, 0.35);
    } else liteLook(state === 'white' ? 5 : 0, state === 'white');
  }

  window.HubGate = {
    get mode() { return mode; },
    get state() { return state; },
    mount: function (h) {
      host = h; if (!host) return;
      if (FORCE !== 'lite' && (FORCE === 'gl' || !RM)) {
        inst = tryGL(FORCE === 'gl' || LOCAL);
        if (inst) mode = 'gl';
      }
      if (!inst) { mode = 'lite'; buildLite(); }
      host.setAttribute('data-mode', mode);
      addEventListener('resize', liteLayout);
      if (SEEK != null) this.seek(+SEEK);
    },
    // 從閒置開始播；onWhite 在畫面全白時呼叫一次。播放中再叫一次＝跳過
    play: function (x, y, onWhite) {
      if (!host) return;
      if (state === 'playing') { this.skip(); return; }
      if (state !== 'idle') return;
      state = 'playing'; cb = onWhite || null;
      if (mode === 'gl') {
        gl(function (i) { i.play(x, y); });
        var D = (window.HubGateGL && +HubGateGL.DUR) || 5.4;
        if (mode === 'gl') arm(D + 2.5);
      } else litePlay();
    },
    skip: function () {
      if (state !== 'playing') return;
      if (mode === 'gl') {
        gl(function (i) { i.skip(); });
        if (mode === 'gl') arm(2);
      } else { clearTimers(); liteLook(5, true); fireWhite(); }
    },
    reset: function () {
      clearTimers(); cb = null; state = 'idle';
      if (mode === 'gl') gl(function (i) { i.reset(); });
      if (lite) { lite.white.classList.remove('fade'); liteLook(0, false); }
    },
    show: function (k) {
      if (!host || k === vis) return;
      vis = k;
      if (k <= 0) { host.style.display = 'none'; if (running) { running = false; gl(function (i) { i.stop(); }); } return; }
      host.style.display = ''; host.style.opacity = k >= 1 ? '' : k.toFixed(3);
      if (!running) { running = true; gl(function (i) { i.start(); }); }
    },
    // 掌印方框（CSS px）：WebGL 版問它自己，問不到就用共用的版面公式
    rect: function () {
      var r = null;
      if (mode === 'gl') gl(function (i) { r = i.iconRect(); });
      if (r && r.w > 0) return { x: r.x, y: r.y, w: r.w, h: r.h };
      var L = HubPaw.layout(innerWidth, innerHeight);
      return { x: L.x, y: L.y, w: L.s, h: L.s };
    },
    // 定格在第 t 秒（截圖、測試用）。簡易版：0＝閒置、0.5 秒前掌墊上色中、之後趾墊依序點亮
    seek: function (t) {
      if (mode === 'gl') { gl(function (i) { i.seek(t); }); return; }
      if (!lite) return;
      clearTimers();
      liteLook(t <= 0 ? 0 : t < T_TOE ? 1 : Math.min(5, 2 + Math.floor((t - T_TOE) / T_STEP)), false);
    }
  };
})();
