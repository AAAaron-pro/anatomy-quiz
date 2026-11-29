/* 首頁：NTU VM 果凍字＋以單元為主軸的前後縱深場景。進度讀各單元的本機紀錄，登入後與 Firestore 合併。 */
(function () {
  'use strict';
  var RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var $ = function (id) { return document.getElementById(id); };
  var M = window.HubMerge, DAY = 864e5;
  var today = new Date(); today.setHours(0, 0, 0, 0);
  var iso = function (d) { return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
  var col = function (u) { return 'var(--u-' + u + ')'; };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var ROMAN = ['I', 'II', 'III', 'IV', 'V'];
  var ICON = {
    bone: '<svg class="g" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M14 10a5 5 0 0 0-6 7 5 5 0 0 0 4 6l20 14a5 5 0 0 0 7 4 5 5 0 0 0 6-7 5 5 0 0 0-5-6L20 14a5 5 0 0 0-6-4z"/></svg>',
    muscle: '<svg class="g" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 24h7M37 24h7"/><path d="M11 24c4-10 22-10 26 0-4 10-22 10-26 0z"/><path d="M15 24h18M17 19.5h14M17 28.5h14" stroke-width="1.2"/></svg>',
    neuro: '<svg class="g" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="17" cy="20" r="6"/><path d="M12 15l-5-6M11 21H4M14 26l-4 7M20 14l2-8M23 21c8 3 14 9 19 17"/></svg>',
    repro: '<svg class="g" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M24 44V30M24 30c0-8-6-12-12-18M24 30c0-8 6-12 12-18"/><circle cx="9" cy="9" r="4"/><circle cx="39" cy="9" r="4"/></svg>',
    avian: '<svg class="g" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M10 40L38 8"/><path d="M38 8c-12 2-22 10-24 24 10-1 20-8 24-24z"/></svg>'
  };

  // ---------- 本機資料 ----------
  function lsGet(k) { try { var s = localStorage.getItem(k); return s ? JSON.parse(s) : null; } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  var exams = lsGet('hub_unit_exams_v1') || {};
  var saveExams = function () { lsSet('hub_unit_exams_v1', exams); };
  function lastVisited() { return lsGet('hub_last_unit') || ''; }

  var UNITS = (window.HUB_UNITS || []).map(function (u) {
    var s = u.ready ? M.summarize(lsGet(u.ls), u.total, Date.now()) : null;
    return Object.assign({}, u, { sum: s });
  });
  function refreshSums() { UNITS.forEach(function (u) { if (u.ready) u.sum = M.summarize(lsGet(u.ls), u.total, Date.now()); }); }

  function ago(t) {
    if (!t) return '還沒開始';
    var d = Math.floor((today - new Date(t).setHours(0, 0, 0, 0)) / DAY);
    return d <= 0 ? '今天' : d === 1 ? '昨天' : d + ' 天前';
  }
  function planHtml(u) {
    var p = M.plan(u.sum, exams[u.id], +today);
    if (!p) return '<div class="plan none">沒填也沒關係，就照記憶曲線每天複習到期的項目。</div>';
    if (p.today) return '<div class="plan">今天就考：先把到期的卡與錯題過一遍，不再學新的。</div>';
    if (p.past) return '<div class="plan none">這個日期已經過了，可以清除或改新的日期。</div>';
    return '<div class="plan">還有 <b>' + p.days + '</b> 天。' + (p.buffer ? '前 ' + p.learnDays + ' 天' : '') + '每天新學 <b>' + p.newPerDay + '</b>、複習約 <b>' + p.reviewPerDay + '</b>（約 ' + p.minutes + ' 分）' +
      (p.buffer ? '；最後 ' + p.buffer + ' 天每天把 <b>' + p.sweepPerDay + '</b> 項各過一遍（約 ' + p.sweepMin + ' 分）' : '') + '。單元頁的複習會照這個量排。</div>' +
      (!p.feasible ? '<div class="warn">每天要 ' + p.minutes + ' 分鐘，時間不夠，預估考前學不完；建議縮小範圍或延後日期。</div>' : p.minutes > 90 ? '<div class="warn">每天超過 90 分鐘，可能要提早開始。</div>' : '<div class="plan none">照這個量做完，預估考前可以全部學過一輪。</div>');
  }

  function examOut(u) { return (exams[u.id] ? '<button type="button" class="clear" data-clear="' + u.id + '">清除考試日期</button>' : '') + planHtml(u); }

  // ---------- 場景 ----------
  var SP = 1400, P = 900, els = [], layers = [], stage = $('stage'), hero = [];
  function add(L, html, cls, dz, fx, fy, nx, ny, opt) {
    opt = opt || {};
    var el = document.createElement(opt.tag || 'div');
    el.className = 'el ' + (cls || ''); el.innerHTML = html;
    if (opt.attrs) Object.keys(opt.attrs).forEach(function (k) { el.setAttribute(k, opt.attrs[k]); });
    if (opt.style) el.style.cssText += opt.style;
    stage.appendChild(el);
    var o = { el: el, z: L * SP + dz, fx: fx, fy: fy, nx: nx == null ? fx : nx, ny: ny == null ? fy : ny, rot: opt.rot || 0, far: !!opt.far };
    el.style.zIndex = String(20000 - Math.round(o.z));
    els.push(o); return o;
  }

  // 果凍字：canvas 畫一次（半透明厚度＋跨兩字的彩色漸層表面＋高光與白色邊光），之後只做 GPU 位移縮放
  var JFONT = '700 {px}px Fredoka, "Arial Rounded MT Bold", system-ui, sans-serif';
  function drawJelly(cv, text, px, offsetX, spanW) {
    var dpr = Math.min(2, window.devicePixelRatio || 1), font = JFONT.replace('{px}', px);
    var m = document.createElement('canvas').getContext('2d'); m.font = font;
    var tw = m.measureText(text).width, depth = px * 0.17, dx = depth * 0.16, dy = depth * 0.6;
    var W = Math.ceil(tw + px * 0.16 + dx), H = Math.ceil(px * 1.02 + dy + px * 0.22), bx = px * 0.08, by = px * 0.84;
    cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px';
    var c = cv.getContext('2d'); c.scale(dpr, dpr); c.font = font;
    var sh = c.createRadialGradient(W / 2, H - px * 0.1, 0, W / 2, H - px * 0.1, W / 2);
    sh.addColorStop(0, 'rgba(10,90,85,.28)'); sh.addColorStop(1, 'rgba(10,90,85,0)');
    c.save(); c.scale(1, 0.12); c.fillStyle = sh; c.fillRect(0, (H - px * 0.22) / 0.12, W, px * 0.4 / 0.12); c.restore();
    var body = c.createLinearGradient(0, 0, 0, H);
    body.addColorStop(0, '#5fd3c7'); body.addColorStop(0.55, '#1d9488'); body.addColorStop(1, '#0b4f4a');
    c.fillStyle = body;
    for (var i = 40; i >= 1; i--) { var t = i / 40; c.globalAlpha = 0.05 + 0.07 * (1 - t); c.fillText(text, bx + dx * t, by + dy * t); }
    var off = document.createElement('canvas'); off.width = cv.width; off.height = cv.height;
    var o = off.getContext('2d'); o.scale(dpr, dpr); o.font = font;
    var face = o.createLinearGradient(-offsetX, 0, spanW - offsetX, 0);
    face.addColorStop(0, '#b9f6ec'); face.addColorStop(0.35, '#5cc9bd'); face.addColorStop(0.65, '#9fb0f2'); face.addColorStop(1, '#f5b8cb');
    o.globalAlpha = 0.8; o.fillStyle = face; o.fillText(text, bx, by);
    o.globalAlpha = 1; o.globalCompositeOperation = 'source-atop';
    var shade = o.createLinearGradient(0, by - px * 0.72, 0, by);
    shade.addColorStop(0, 'rgba(255,255,255,.75)'); shade.addColorStop(0.28, 'rgba(255,255,255,.12)'); shade.addColorStop(0.7, 'rgba(255,255,255,0)'); shade.addColorStop(1, 'rgba(6,70,66,.28)');
    o.fillStyle = shade; o.fillRect(0, 0, W, H);
    var spec = o.createRadialGradient(W * 0.28, by - px * 0.62, 0, W * 0.28, by - px * 0.62, px * 0.5);
    spec.addColorStop(0, 'rgba(255,255,255,.7)'); spec.addColorStop(1, 'rgba(255,255,255,0)');
    o.fillStyle = spec; o.fillRect(0, 0, W, H);
    o.globalCompositeOperation = 'source-over'; o.lineJoin = 'round'; o.lineWidth = Math.max(1.5, px * 0.01); o.strokeStyle = 'rgba(255,255,255,.6)'; o.strokeText(text, bx, by);
    c.globalAlpha = 1; c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(off, 0, 0);
    return { w: W, h: H };
  }
  var heroDrawn = false;
  function layoutHero() {
    heroDrawn = false;
    if (!hero.length || !innerWidth || !innerHeight) return; // 背景分頁或隱藏時視窗可能是 0×0，等 resize 再畫
    heroDrawn = true;
    var W = innerWidth, H = innerHeight, narrow = W < 900, gap = narrow ? 0 : W * 0.06;
    var m = document.createElement('canvas').getContext('2d'); m.font = JFONT.replace('{px}', 100);
    var wN = m.measureText('NTU').width / 100, wV = m.measureText('VM').width / 100;
    var px = narrow ? Math.min(W * 0.86 / wN, H * 0.3) : Math.min((W * 0.94 - gap) / (wN + wV), H * 0.62);
    var a = drawJelly(hero[0].cv, 'NTU', px, 0, (wN + wV) * px + gap), b = drawJelly(hero[1].cv, 'VM', px, wN * px + gap, (wN + wV) * px + gap);
    if (narrow) { hero[0].o.nx = 0; hero[0].o.ny = -0.2; hero[1].o.nx = 0; hero[1].o.ny = 0.06; }
    else {
      var total = a.w + b.w + gap - px * 0.16;
      hero[0].o.fx = (-total / 2 + a.w / 2) / W; hero[1].o.fx = (total / 2 - b.w / 2) / W;
      hero[0].o.fy = hero[1].o.fy = -0.07;
    }
    dirty = true;
  }

  function build() {
    els.forEach(function (o) { o.el.remove(); }); els = []; layers = []; hero = [];
    var live = UNITS.filter(function (u) { return u.ready; });
    var totalDue = live.reduce(function (s, u) { return s + u.sum.due; }, 0);
    var mostDue = live.slice().sort(function (a, b) { return b.sum.due - a.sum.due; })[0];
    var lastId = lastVisited(), lastU = live.filter(function (u) { return u.id === lastId; })[0] ||
      live.slice().sort(function (a, b) { return b.sum.last - a.sum.last; })[0];
    var started = lastU && lastU.sum.last;

    layers.push({ name: 'NTUVM', tint: '#0a6a6a' });
    hero = ['NTU', 'VM'].map(function (t, i) {
      var o = add(0, '<div class="wob' + (i ? ' b' : '') + '"><canvas role="img" aria-label="' + t + '"></canvas></div>', 'jwrap', 0, 0, 0, 0, 0, { far: true });
      o.jelly = true; o.noRef = true; return { o: o, cv: o.el.querySelector('canvas') };
    });
    layoutHero();
    var chips = '';
    if (lastU) chips += '<button type="button" class="chip pri" data-go="' + lastU.id + '" data-open="home" style="--c:' + col(lastU.id) + '"><i></i>' + (started ? '繼續上次：' : '從這裡開始：') + esc(lastU.name) + '</button>';
    if (mostDue && totalDue) chips += '<button type="button" class="chip" data-go="' + mostDue.id + '" data-open="review" style="--c:' + col(mostDue.id) + '"><i></i>今天到期 <b>' + totalDue + '</b> 張，從' + esc(mostDue.name) + '開始</button>';
    if (live[0]) chips += '<button type="button" class="chip" data-go="' + live[0].id + '" data-focus="1"><i></i>幫某個單元設定考試日期</button>';
    if (foreign && user) chips += '<button type="button" class="chip" data-wipe="1"><i style="background:var(--bad)"></i>這台裝置上是別人的紀錄：清除並改用 ' + esc(user.displayName || '我的帳號') + '</button>';
    add(0, '<div class="eyebrow">National Taiwan University · Veterinary Medicine</div>' +
      '<h1>想做什麼？點一下就開始</h1><div class="chips">' + chips + '</div><div class="down">往下滑，穿過去看五個單元 ↓</div>',
      'hello', -40, 0, 0.36, 0, 0.34);

    UNITS.forEach(function (u, i) {
      var L = i + 1, c = col(u.id), side = i % 2 ? -1 : 1; // 左右交錯
      layers.push({ name: u.name, tint: c, id: u.id });
      add(L, ROMAN[i], 'roman', 520, side * 0.2, 0, side * 0.1, -0.2, { style: '--c:' + c, far: true });
      var s = u.sum, m = u.ready && s.total ? Math.round(s.mastered / s.total * 100) : 0, circ = 2 * Math.PI * 22;
      var plateHtml = '<div><div class="pl">Pl. ' + ROMAN[i] + '</div>' + (ICON[u.id] || '') + '</div>' +
        (u.ready ? '<div class="ring"><svg viewBox="0 0 56 56" aria-hidden="true"><circle cx="28" cy="28" r="22" fill="none" stroke="rgba(255,255,255,.25)" stroke-width="5"/><circle cx="28" cy="28" r="22" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-dasharray="' + circ + '" stroke-dashoffset="' + (circ * (1 - m / 100)) + '"/></svg><div><b class="num">' + m + '%</b>掌握度</div></div>' : '<div class="ring">講義待補</div>');
      var pl = add(L, plateHtml, 'plate' + (u.ready ? '' : ' soon'), -80, side * 0.26, 0.02, side * 0.08, -0.22,
        { tag: 'button', style: '--c:' + c, rot: -4 * side, attrs: u.ready ? { type: 'button', 'data-go': u.id, 'data-open': 'home', 'aria-label': '進入' + u.name } : { disabled: '', 'aria-label': u.name + '，講義待補' } });
      pl.unit = u.id; pl.peek = side; pl.el.dataset.l = L;
      var copy = '<div class="eyebrow">單元 ' + ROMAN[i] + ' · <i>' + esc(u.latin) + '</i></div><h2>' + esc(u.name) + '</h2>';
      var legacy = u.id === 'bone' ? '<a class="ghost" href="legacy/bone-v10/">開啟舊版骨骼題庫</a>' : ''; // 舊題庫匯出、新版驗收後移除
      if (!u.ready) copy += '<p style="color:var(--muted);margin:0 0 14px">' + (u.id === 'muscle' ? '肌肉的講義還沒上傳，上傳後這裡就會出現。' : '新版正在建置中。') + '</p>' + (legacy ? '<div class="cta">' + legacy + '</div>' : '');
      else copy += '<div class="mast"><b class="num">' + m + '%</b><span>掌握度 · 目標 100%</span></div><div class="bar"><i style="width:' + m + '%"></i></div>' +
        '<div class="facts"><span>已學 <b class="num">' + s.learned + '</b> / ' + s.total + '</span><span>今天到期 <b class="num">' + s.due + '</b></span><span>上次 ' + ago(s.last) + '</span></div>' +
        '<div class="exam"><label>考試日期（選填）<input type="date" id="d-' + u.id + '" data-exam="' + u.id + '" min="' + iso(new Date(+today + DAY)) + '" value="' + esc(exams[u.id] || '') + '"></label><div class="exam-out" id="x-' + u.id + '">' + examOut(u) + '</div></div>' +
        '<div class="cta"><button type="button" class="go" data-go="' + u.id + '" data-open="review">開始今天的複習 →</button>' +
        '<button type="button" class="ghost" data-go="' + u.id + '" data-open="atlas">看圖譜</button>' + legacy + '</div>';
      add(L, copy, 'copy', 0, -side * 0.2, 0.02, 0, 0.24, { style: '--c:' + c });
    });

    $('snaps').innerHTML = layers.map(function () { return '<div class="snap"></div>'; }).join('');
    $('depth').innerHTML = layers.map(function (l, i) { return '<button type="button" data-l="' + i + '" aria-label="' + esc(l.name) + '" title="' + esc(l.name) + '"><span>' + esc(l.name) + '</span><i></i></button>'; }).join('');
    active = -1; dirty = true;
  }

  // ---------- 鏡頭：只沿 z；只動 transform／opacity，沒動就整格跳過 ----------
  var camZ = 0, override = null, active = -1, lastZ = NaN, dirty = true;
  function frame() {
    var narrow = innerWidth < 900;
    var tgt = override != null ? override : scrollY / Math.max(1, innerHeight) * SP;
    camZ += (tgt - camZ) * (RM ? 1 : 0.14);
    if (Math.abs(tgt - camZ) < 0.5) camZ = tgt;
    if (camZ === lastZ && !dirty) { requestAnimationFrame(frame); return; }
    lastZ = camZ; dirty = false;
    // 直向平板／手機不縮小，保證按鈕與輸入框在作答距離時仍 ≥ 44px
    var W = innerWidth, H = innerHeight, ref = narrow ? 1 : Math.min(1, W / 1280, H / 820);
    for (var i = 0; i < els.length; i++) {
      var o = els[i], d = o.z - camZ, show = d > -P * 0.85 && d < SP * 2.2;
      if (o.shown !== show) { o.el.hidden = !show; o.shown = show; }
      if (!show) continue;
      var s = P / (P + d), fx = narrow ? o.nx : o.fx, rot = o.rot;
      var op = d < 0 ? Math.max(0, 1 + d / (P * (o.jelly ? 0.75 : 0.45)))
        : Math.max(0, Math.min(1, o.far ? 1 - (d - SP * 0.6) / (SP * 1.1) : 1 - (d - SP * 0.2) / (SP * 0.5)));
      if (o.peek) {
        // 探頭：遠時縮在畫面邊緣斜著露一角，靠近滑出（smoothstep＋小回彈），經過後縮回
        var k = Math.max(0, 1 - Math.abs(d) / (SP * 0.6)), e = k * k * (3 - 2 * k) + 0.07 * Math.sin(Math.PI * k);
        // 縮回時讓卡片約三成露在畫面邊緣（卡片寬度在建置時量一次）
        var half = (o.w || (o.w = o.el.offsetWidth)) * s * (o.noRef ? 1 : ref) / 2;
        var edge = o.peek * (W / 2 + half * 0.4) / (W * s);
        fx = edge + (fx - edge) * e; rot = o.rot + (1 - k) * o.peek * 14;
        op = d > SP * 0.95 ? 0 : d < 0 ? Math.max(0, 1 + d / (P * 0.6)) : 1;
      }
      var x = fx * W * s, y = (narrow ? o.ny : o.fy) * H * s;
      o.el.style.transform = 'translate3d(-50%,-50%,0) translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px) scale(' + (s * (o.noRef ? 1 : ref)).toFixed(4) + ') rotate(' + rot.toFixed(2) + 'deg)';
      o.el.style.opacity = op.toFixed(3);
      var pe = Math.abs(d) < SP * 0.45 && op > 0.5 ? 'auto' : 'none';
      if (o.pe !== pe) { o.el.style.pointerEvents = pe; o.pe = pe; }
    }
    var a = Math.max(0, Math.min(layers.length - 1, Math.round(camZ / SP)));
    if (a !== active) {
      active = a; document.documentElement.style.setProperty('--tint', layers[a].tint);
      document.querySelectorAll('#depth button').forEach(function (b) { b.setAttribute('aria-current', String(+b.dataset.l === a)); });
    }
    $('brand').style.opacity = $('depth').style.opacity = camZ < SP * 0.4 ? 0 : 1;
    requestAnimationFrame(frame);
  }
  function jump(i, then) { scrollTo({ top: i * innerHeight, behavior: RM ? 'auto' : 'smooth' }); if (then) setTimeout(then, RM ? 0 : 900); }
  var idx = function (id) { return UNITS.findIndex(function (u) { return u.id === id; }) + 1; };

  addEventListener('pointermove', function (e) {
    if (RM || camZ > SP * 0.5) return;
    var rx = 6 - (e.clientY / innerHeight - 0.5) * 12, ry = (e.clientX / innerWidth - 0.5) * 16;
    document.querySelectorAll('.jwrap canvas').forEach(function (j) { j.style.setProperty('--rx', rx + 'deg'); j.style.setProperty('--ry', ry + 'deg'); });
  });
  var rt, lastW = innerWidth; addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(function () { if (innerWidth !== lastW || innerWidth >= 900 || !heroDrawn) { lastW = innerWidth; layoutHero(); } dirty = true; }, 150); }); // iOS 網址列收合只改高度，不重畫果凍字

  // ---------- 進入單元：鏡頭推進標本片，單元色布幕蓋上後換頁 ----------
  function enter(id, page) {
    try { localStorage.setItem('hub_last_unit', JSON.stringify(id)); } catch (e) {}
    var o = els.filter(function (x) { return x.unit === id; })[0], href = id + '/' + (page && page !== 'home' ? '#' + page : '');
    document.documentElement.style.setProperty('--tint', col(id));
    if (RM || !o) { location.href = href; return; }
    var start = camZ, end = o.z + P * 0.55, t0 = performance.now();
    $('curtain').classList.add('on');
    (function step(t) {
      var k = Math.min(1, (t - t0) / 650); override = start + (end - start) * (1 - Math.pow(1 - k, 3)); dirty = true;
      if (k < 1) requestAnimationFrame(step); else location.href = href;
    })(t0);
  }
  addEventListener('pageshow', function (e) { if (e.persisted) { $('curtain').classList.remove('on'); override = null; dirty = true; } });

  stage.addEventListener('click', function (e) {
    var c = e.target.closest('[data-clear]'); if (c) { setExam(c.dataset.clear, ''); return; }
    if (e.target.closest('[data-wipe]')) { wipeForeign(); return; }
    var g = e.target.closest('[data-go]'); if (!g) return;
    var id = g.dataset.go, onUnit = active === idx(id);
    if (g.dataset.focus) { jump(idx(id), function () { var inp = $('d-' + id); if (inp) inp.focus(); }); return; }
    if (onUnit || g.dataset.open === 'review') enter(id, g.dataset.open);
    else jump(idx(id), function () { enter(id, g.dataset.open); });
  });
  stage.addEventListener('change', function (e) { var inp = e.target.closest('[data-exam]'); if (inp) setExam(inp.dataset.exam, inp.value); });
  $('depth').addEventListener('click', function (e) { var b = e.target.closest('[data-l]'); if (b) jump(+b.dataset.l); });
  $('theme').onclick = function () {
    var r = document.documentElement, dark = r.getAttribute('data-theme') === 'dark' || (!r.getAttribute('data-theme') && matchMedia('(prefers-color-scheme: dark)').matches);
    r.setAttribute('data-theme', dark ? 'light' : 'dark'); lsSet('hub_theme', r.getAttribute('data-theme'));
  };
  var th = lsGet('hub_theme'); if (th) document.documentElement.setAttribute('data-theme', th);

  function toast(t) { var el = $('toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(function () { el.classList.remove('on'); }, 2600); }

  // ---------- 雲端（Google 登入、進度與考試日期同步） ----------
  var cloud = null, user = null, foreign = false, confirmWipe = 0;
  function setExam(id, date) {
    if (date) exams[id] = date; else delete exams[id];
    saveExams();
    // 只更新這張卡的計畫文字，不重建場景：鍵盤逐位輸入日期時焦點才不會消失
    var u = UNITS.filter(function (x) { return x.id === id; })[0], out = $('x-' + id), inp = $('d-' + id);
    if (u && out) out.innerHTML = examOut(u);
    if (inp && !date) inp.value = '';
    if (cloud && user && !foreign) cloud.putExamDate(id, date).catch(function () { toast('考試日期只存在本機，雲端暫時寫不進去'); });
  }
  // 共用裝置：清掉另一個帳號留在這台裝置的學習紀錄，改由目前帳號使用（第二次按才執行；尚未同步到對方雲端的部分會遺失）
  function wipeForeign() {
    if (!user || !foreign) return;
    if (Date.now() - confirmWipe > 6000) { confirmWipe = Date.now(); toast('再按一次：這台裝置上另一個帳號的紀錄會被刪除，尚未同步到他雲端的部分無法復原'); return; }
    UNITS.forEach(function (u) { if (!u.ready) return; [u.ls, u.lsV1].forEach(function (k) { if (k) try { localStorage.removeItem(k); } catch (e) {} }); if (u.db && window.indexedDB) indexedDB.deleteDatabase(u.db); });
    lsSet('hub_owner_uid', user.uid); foreign = false; exams = {}; saveExams(); refreshSums(); build(); pullAll(); toast('已清除，改用你的帳號');
  }
  function rebuildKeepScroll() { refreshSums(); build(); }
  function loginUi() {
    $('loginDot').className = 'dot' + (user ? ' on' : '');
    $('loginTxt').textContent = !user ? '以 Google 登入' : (user.displayName || '已登入') + '（登出）';
  }
  $('login').onclick = function () {
    if (!cloud || !cloud.isReady()) { toast('雲端服務載入中，請一秒後再按一次'); return; }
    (user ? cloud.signOut() : cloud.signIn()).catch(function (e) { toast('登入沒有完成：' + (e && e.message ? e.message : '請再試一次')); });
  };
  async function pullAll() {
    var me = user.uid, owner = lsGet('hub_owner_uid'), hasLocal = UNITS.some(function (u) { var m = u.ready && lsGet(u.ls); return m && (Object.keys(m.units || {}).length || Object.keys(m.qwrong || {}).length); });
    var was = foreign; foreign = !!(owner && owner !== me && hasLocal);
    if (foreign !== was) build(); // 顯示或拿掉「清除這台裝置上別人的紀錄」按鈕
    if (foreign) { toast('這台裝置上的學習紀錄屬於另一個帳號，這次不會合併'); return; }
    if (owner !== user.uid) lsSet('hub_owner_uid', user.uid);
    var changed = false;
    for (var i = 0; i < UNITS.length; i++) {
      var u = UNITS[i]; if (!u.ready) continue;
      try {
        if (!user || user.uid !== me) return; // 途中換帳號就停
        var r = await cloud.getProgress(u.id, me);
        if (!r) continue;
        if (r.examDate === null) { if (exams[u.id]) cloud.putExamDate(u.id, exams[u.id]); } // 雲端沒有欄位：把本機的補上去
        else if (r.examDate !== (exams[u.id] || '')) { if (r.examDate) exams[u.id] = r.examDate; else delete exams[u.id]; changed = true; }
        var merged = M.mergeState(lsGet(u.ls), r.state);
        if (merged.changed) { merged.state.savedAt = Date.now(); lsSet(u.ls, merged.state); changed = true; }
      } catch (e) { toast('雲端讀取失敗（' + (e.code || e.message) + '），先用本機紀錄'); break; }
    }
    if (changed) { saveExams(); rebuildKeepScroll(); toast('已同步雲端的學習紀錄'); }
  }
  import('./cloud.js').then(function (c) {
    cloud = c;
    c.onUser(function (u) {
      user = u; loginUi();
      var re = c.takeRedirectError(); if (re) toast('Google 登入沒有完成（' + (re.code || re.message) + '），請改用電腦或再試一次');
      if (u) { c.touchUser(); pullAll(); }
    });
  }).catch(function () { $('loginTxt').textContent = '離線模式'; });

  build();
  if (document.fonts) document.fonts.load('700 100px Fredoka').then(layoutHero, layoutHero);
  var mh = /^#l(\d(?:\.\d+)?)$/.exec(location.hash), mu = /^#unit-(\w+)$/.exec(location.hash);
  if (mh) { override = +mh[1] * SP; camZ = override; }
  else if (mu && idx(mu[1]) > 0) { var li = idx(mu[1]); camZ = li * SP; scrollTo(0, li * innerHeight); history.replaceState(null, '', location.pathname); }
  else if (!RM && !scrollY) camZ = -SP * 0.6;
  requestAnimationFrame(frame);
})();
