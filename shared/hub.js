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

  var JFONT = '700 {px}px Fredoka, "Arial Rounded MT Bold", system-ui, sans-serif';
  // 色系：薄荷 → 青綠 → 藍紫 → 粉，照整串 NTUVM 的位置取色，字母之間接得起來
  var PAL = [[0, [185, 246, 236]], [0.35, [92, 201, 189]], [0.65, [159, 176, 242]], [1, [245, 184, 203]]];
  var DEEP = [[0, [10, 170, 150]], [0.35, [0, 128, 122]], [0.65, [62, 72, 214]], [1, [216, 58, 128]]]; // 飽和的深色：邊緣、厚度用（該重的地方要重）
  function palAt(P, t) { t = Math.max(0, Math.min(1, t)); for (var i = 1; i < P.length; i++) if (t <= P[i][0]) { var a = P[i - 1], b = P[i], k = (t - a[0]) / (b[0] - a[0]); return a[1].map(function (v, j) { return Math.round(v + (b[1][j] - v) * k); }); } return P[P.length - 1][1]; }
  function rgba(c, a) { return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; }
  function palGrad(ctx, P, a, offsetX, spanW) { var g = ctx.createLinearGradient(-offsetX, 0, spanW - offsetX, 0); P.forEach(function (s) { g.addColorStop(s[0], rgba(s[1], a)); }); return g; }
  // 果凍字：canvas 畫一次，之後只做 GPU 位移縮放。由後往前：地上的彩色透光 → 厚度（側面明暗）→ 正面（邊深中透、裡面流動的折射光紋、斜面亮暗邊、高光）
  // 內緣光：用「形狀外面」的影子投進形狀裡，只留在形狀內，做出外緣顏色重、中間透的效果（裝置像素座標）
  function innerRim(target, mask, color, blur) {
    var w = mask.width, h = mask.height, g = document.createElement('canvas'); g.width = w; g.height = h;
    var gc = g.getContext('2d'); gc.fillRect(0, 0, w, h); gc.globalCompositeOperation = 'destination-out'; gc.drawImage(mask, 0, 0);
    var k = document.createElement('canvas'); k.width = w; k.height = h;
    var kc = k.getContext('2d'); kc.shadowColor = color; kc.shadowBlur = blur; kc.shadowOffsetX = w * 2; kc.drawImage(g, -w * 2, 0); // 只畫出影子
    kc.globalCompositeOperation = 'destination-in'; kc.shadowColor = 'transparent'; kc.drawImage(mask, 0, 0);
    target.save(); target.setTransform(1, 0, 0, 1, 0, 0); target.drawImage(k, 0, 0); target.restore();
    g.width = g.height = k.width = k.height = 0; // 暫存畫布馬上釋放（iPad Safari 的畫布記憶體有上限）
  }
  // 折射：像水底光紋的斜向交錯光網（兩組不同斜率、粗細不一、帶一點起伏）＋一道斜過的彩虹光帶＋幾團強亮光。
  // 全部照整串 NTUVM 的座標畫，字母之間接得起來；呼叫端再用字形遮罩裁掉外面
  function caustics(r, W, H, bx, by, px, tw, offsetX, spanW, top, bottom, seed) {
    var R = (function (q) { return function () { q = q * 16807 % 2147483647; return (q - 1) / 2147483646; }; })(seed);
    var s0 = offsetX - bx, s1 = s0 + W; // 這張圖在整串座標裡的範圍
    [[0.75, px * 0.62, 0], [-1.05, px * 0.8, 1.7]].forEach(function (fam) {
      var m = fam[0], gap = fam[1];
      for (var jj = Math.floor((s0 - H / Math.abs(m)) / gap) - 1; jj * gap < s1 + H / Math.abs(m) + gap; jj++) {
        // 大起伏＋小抖動，像水底光紋，不要像格子
        var c0 = jj * gap, w = px * (0.008 + 0.022 * Math.abs(Math.sin(jj * 1.7 + fam[2]))), pts = [];
        for (var x = -6; x <= W + 6; x += 3) { var sx = x + s0, y = by - px * 0.35 + m * (sx - c0) + px * 0.13 * Math.sin(sx / (px * 0.3) + jj * 1.3 + fam[2]) + px * 0.06 * Math.sin(sx / (px * 0.11) + jj); if (y > top - px * 0.1 && y < bottom + px * 0.1) pts.push([x, y]); else if (pts.length) break; }
        if (pts.length < 2) continue;
        [[w * 5, 'rgba(210,255,250,.22)', px * 0.06], [w, 'rgba(255,255,255,.95)', px * 0.03]].forEach(function (st) {
          r.beginPath(); pts.forEach(function (q, n) { if (n) r.lineTo(q[0], q[1]); else r.moveTo(q[0], q[1]); });
          r.lineWidth = st[0]; r.strokeStyle = st[1]; r.shadowColor = st[1]; r.shadowBlur = st[2]; r.stroke();
        });
      }
    });
    r.shadowBlur = 0;
    // 彩虹光帶：斜斜一道，像光被果凍分開
    var g = r.createLinearGradient(-s0 + spanW * 0.15, top, -s0 + spanW * 0.15 + px * 1.1, bottom + px * 0.6);
    [[0, 'rgba(255,255,255,0)'], [0.36, 'rgba(110,255,240,.0)'], [0.42, 'rgba(110,255,240,.55)'], [0.5, 'rgba(255,240,120,.55)'], [0.58, 'rgba(255,120,220,.55)'], [0.64, 'rgba(255,120,220,0)'], [1, 'rgba(255,255,255,0)']].forEach(function (st) { g.addColorStop(st[0], st[1]); });
    r.fillStyle = g; r.fillRect(0, 0, W, H);
    // 幾團強亮光
    for (var k = 0; k < 2; k++) { var ex = bx + R() * tw, ey = top + (bottom - top) * (0.2 + R() * 0.6), er = px * (0.12 + R() * 0.1), eg = r.createRadialGradient(ex, ey, 0, ex, ey, er); eg.addColorStop(0, 'rgba(255,255,255,.9)'); eg.addColorStop(0.35, rgba(palAt(PAL, (offsetX + ex - bx) / spanW).map(function (v) { return Math.min(255, v + 60); }), 0.6)); eg.addColorStop(1, 'rgba(255,255,255,0)'); r.fillStyle = eg; r.fillRect(ex - er, ey - er, er * 2, er * 2); }
  }
  function drawJelly(cv, text, px, offsetX, spanW) {
    var dpr = Math.min(2, window.devicePixelRatio || 1), font = JFONT.replace('{px}', px);
    var m = document.createElement('canvas').getContext('2d'); m.font = font;
    var tw = m.measureText(text).width, depth = px * 0.3, dx = depth * 0.22, dy = depth * 0.62;
    var bx = px * 0.12, by = px * 0.88, W = Math.ceil(tw + bx * 2 + dx), H = Math.ceil(by + dy + px * 0.36);
    cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px';
    var c = cv.getContext('2d'); c.scale(dpr, dpr); c.font = font;
    var mid = palAt(DEEP, (offsetX + tw / 2) / spanW);
    // 2. 厚度：在另一張圖上一層層實心往後疊（每層至少隔一個裝置像素，才不會出現條紋），
    //    做好側面明暗與底部透出的亮帶，再整張半透明貼回來
    var dc = document.createElement('canvas'); dc.width = cv.width; dc.height = cv.height;
    var d = dc.getContext('2d'); d.scale(dpr, dpr); d.font = font; d.fillStyle = palGrad(d, DEEP, 1, offsetX, spanW);
    var n = Math.max(8, Math.ceil(Math.hypot(dx, dy) * dpr));
    for (var i = n; i >= 1; i--) d.fillText(text, bx + dx * i / n, by + dy * i / n);
    var dm = document.createElement('canvas'); dm.width = dc.width; dm.height = dc.height; dm.getContext('2d').drawImage(dc, 0, 0); // 厚度的形狀（遮罩）
    // 側面也要透：整體先淡到四成，再用內緣光把外緣補成飽和的深色
    d.globalCompositeOperation = 'destination-out'; d.fillStyle = 'rgba(0,0,0,.5)'; d.fillRect(0, 0, W, H); d.globalCompositeOperation = 'source-over';
    innerRim(d, dm, rgba(mid, 1), px * 0.13 * dpr); innerRim(d, dm, rgba(mid.map(function (v) { return Math.round(v * 0.7); }), 0.9), px * 0.05 * dpr); innerRim(d, dm, rgba(mid.map(function (v) { return Math.round(v * 0.42); }), 1), px * 0.012 * dpr); // 側面也有一圈深色外框 // 外緣兩層：寬的飽和色＋窄的深色，分量感比較重
    d.globalCompositeOperation = 'source-atop';
    var wall = d.createLinearGradient(0, by - px * 0.75, 0, by + dy); wall.addColorStop(0, 'rgba(255,255,255,.35)'); wall.addColorStop(0.55, 'rgba(255,255,255,0)'); wall.addColorStop(1, rgba(palAt(DEEP, (offsetX + tw / 2) / spanW).map(function (v) { return Math.round(v * 0.5); }), 0.72));
    d.fillStyle = wall; d.fillRect(0, 0, W, H);
    var exitL = d.createLinearGradient(0, by + dy * 0.35, 0, by + dy); exitL.addColorStop(0, 'rgba(240,255,252,0)'); exitL.addColorStop(1, 'rgba(240,255,252,.45)'); // 光從底部穿出的亮帶
    d.fillStyle = exitL; d.fillRect(0, 0, W, H);
    // 側面的折射光紋與底部光穿出來的亮點（只留在厚度裡、以濾色疊上）
    var sc = document.createElement('canvas'); sc.width = dc.width; sc.height = dc.height;
    var sx2 = sc.getContext('2d'); sx2.scale(dpr, dpr); sx2.lineCap = 'round';
    caustics(sx2, W, H, bx + dx, by + dy, px, tw, offsetX, spanW, by - px * 0.72 + dy * 0.3, by + dy, Math.round(offsetX) + 29);
    var R = (function (seed) { return function () { seed = seed * 16807 % 2147483647; return (seed - 1) / 2147483646; }; })(Math.round(offsetX) + 11);
    for (i = 0; i < 9; i++) { var ex = bx + dx + R() * tw, ey = by + dy * (0.7 + R() * 0.3), er = px * (0.03 + R() * 0.05), eg = sx2.createRadialGradient(ex, ey, 0, ex, ey, er * 2.2); eg.addColorStop(0, 'rgba(255,255,255,.95)'); eg.addColorStop(0.4, rgba(palAt(PAL, (offsetX + ex - bx) / spanW), 0.7)); eg.addColorStop(1, 'rgba(255,255,255,0)'); sx2.fillStyle = eg; sx2.fillRect(ex - er * 3, ey - er * 3, er * 6, er * 6); }
    sx2.setTransform(1, 0, 0, 1, 0, 0); sx2.globalCompositeOperation = 'destination-in'; sx2.drawImage(dm, 0, 0);
    d.save(); d.setTransform(1, 0, 0, 1, 0, 0); d.globalCompositeOperation = 'screen'; d.globalAlpha = 0.85; d.drawImage(sc, 0, 0); d.restore();
    d.globalCompositeOperation = 'destination-out'; d.globalAlpha = 0.8; d.fillText(text, bx, by); d.globalAlpha = 1; // 正面後面挖空：中間透得到背景，厚度只在側面看到
    c.globalAlpha = 1; c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(dc, 0, 0); c.globalAlpha = 1; c.scale(dpr, dpr);
    // 3. 正面
    var off = document.createElement('canvas'); off.width = cv.width; off.height = cv.height;
    var o = off.getContext('2d'); o.scale(dpr, dpr); o.font = font; o.lineJoin = 'round';
    o.globalAlpha = 0.24; o.fillStyle = palGrad(o, PAL, 1, offsetX, spanW); o.fillText(text, bx, by); // 中間要透（該透的地方要透）
    o.globalAlpha = 1; o.globalCompositeOperation = 'source-atop';
    // 邊緣顏色深、中間透：像玻璃和果凍，光在邊緣多走一段路
    o.save(); o.lineWidth = px * 0.15; o.strokeStyle = palGrad(o, DEEP, 1, offsetX, spanW); o.shadowColor = rgba(mid, 1); o.shadowBlur = px * 0.12; o.strokeText(text, bx, by); o.lineWidth = px * 0.05; o.strokeStyle = rgba(mid.map(function (v) { return Math.round(v * 0.75); }), 0.9); o.shadowBlur = 0; o.strokeText(text, bx, by); o.restore(); // 邊緣不透明、分量重
    // 裡面流動的折射光紋：幾條大起伏、斜斜的亮帶（照整串字的座標畫，字母之間接得起來），用這個字母的色系、以濾色疊上去
    var rc = document.createElement('canvas'); rc.width = off.width; rc.height = off.height;
    var r = rc.getContext('2d'); r.scale(dpr, dpr); r.lineCap = 'round';
    caustics(r, W, H, bx, by, px, tw, offsetX, spanW, by - px * 0.74, by + px * 0.02, Math.round(offsetX) + 5);
    r.globalCompositeOperation = 'destination-in'; r.shadowBlur = 0; r.fillStyle = '#000'; r.font = font; r.fillText(text, bx, by); // 只留字裡面的部分
    o.save(); o.globalCompositeOperation = 'screen'; o.globalAlpha = 0.9; o.drawImage(rc, 0, 0, W, H); o.restore();
    o.globalCompositeOperation = 'source-atop';
    // 中間偏左上的一團內部亮光（光從正面進來後散開）
    var gl0 = o.createRadialGradient(W * 0.36, by - px * 0.42, 0, W * 0.36, by - px * 0.42, px * 0.55); gl0.addColorStop(0, 'rgba(255,255,255,.28)'); gl0.addColorStop(1, 'rgba(255,255,255,0)');
    o.fillStyle = gl0; o.fillRect(0, 0, W, H);
    // 斜面：左上亮邊、右下暗邊（字看起來是鼓起來的）
    o.save(); o.lineWidth = px * 0.03; o.strokeStyle = 'rgba(255,255,255,.85)'; o.shadowColor = 'rgba(255,255,255,.9)'; o.shadowBlur = px * 0.04; o.strokeText(text, bx - px * 0.018, by - px * 0.024); o.restore();
    o.save(); o.lineWidth = px * 0.035; o.strokeStyle = rgba(mid, 0.45); o.shadowColor = rgba(mid, 0.4); o.shadowBlur = px * 0.05; o.strokeText(text, bx + px * 0.022, by + px * 0.03); o.restore(); // 暗邊用這個字母自己的深色，不要灰濁
    // 上緣反光、底部焦散、一道銳利小高光
    var shade = o.createLinearGradient(0, by - px * 0.72, 0, by);
    shade.addColorStop(0, 'rgba(255,255,255,.6)'); shade.addColorStop(0.25, 'rgba(255,255,255,.08)'); shade.addColorStop(0.75, 'rgba(255,255,255,0)'); shade.addColorStop(1, 'rgba(255,255,255,.18)');
    o.fillStyle = shade; o.fillRect(0, 0, W, H);
    var cau = o.createRadialGradient(W * 0.6, by - px * 0.08, 0, W * 0.6, by - px * 0.08, px * 0.5);
    cau.addColorStop(0, 'rgba(240,255,250,.7)'); cau.addColorStop(1, 'rgba(240,255,250,0)');
    o.fillStyle = cau; o.fillRect(0, 0, W, H);
    o.save(); o.translate(bx + tw * 0.18, by - px * 0.6); o.rotate(-0.35); o.scale(1, 0.28);
    var sp = o.createRadialGradient(0, 0, 0, 0, 0, px * 0.16); sp.addColorStop(0, 'rgba(255,255,255,.95)'); sp.addColorStop(1, 'rgba(255,255,255,0)');
    o.fillStyle = sp; o.fillRect(-px * 0.2, -px * 0.2, px * 0.4, px * 0.4); o.restore();
    // 邊緣像稜鏡一樣分出一點青與洋紅（色散）
    o.save(); o.lineWidth = px * 0.018; o.strokeStyle = 'rgba(120,255,250,.55)'; o.strokeText(text, bx - px * 0.012, by - px * 0.01); o.strokeStyle = 'rgba(255,120,210,.45)'; o.strokeText(text, bx + px * 0.012, by + px * 0.012); o.restore();
    // 散落的折射亮點：細細的四芒星
    var G = (function (seed) { return function () { seed = seed * 16807 % 2147483647; return (seed - 1) / 2147483646; }; })(Math.round(offsetX) + 3);
    for (var g = 0; g < 3; g++) {
      var gx = bx + G() * tw, gy = by - px * (0.1 + G() * 0.6), gs = px * (0.04 + G() * 0.05);
      o.save(); o.translate(gx, gy); o.fillStyle = 'rgba(255,255,255,.95)'; o.shadowColor = '#fff'; o.shadowBlur = px * 0.04;
      for (var a = 0; a < 2; a++) { o.beginPath(); o.ellipse(0, 0, gs, gs * 0.12, a * Math.PI / 2, 0, Math.PI * 2); o.fill(); }
      o.restore();
    }
    o.globalCompositeOperation = 'source-over'; o.lineWidth = Math.max(2.4, px * 0.022); o.strokeStyle = rgba(mid.map(function (v) { return Math.round(v * 0.42); }), 0.95); o.strokeText(text, bx, by); // 深色外框：字和背景的對比拉開
    o.lineWidth = Math.max(1, px * 0.007); o.strokeStyle = 'rgba(255,255,255,.85)'; o.strokeText(text, bx, by);
    c.globalAlpha = 1; c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(off, 0, 0);
    [dc, dm, sc, off, rc].forEach(function (t) { t.width = t.height = 0; }); // 暫存畫布馬上釋放
    return { w: W, h: H, bx: bx, cy: H / 2 - (by - px * 0.36) }; // cy：字形中心比 canvas 中心高多少
  }
  // 第一頁背景的潑漆：用跟字（薄荷、藍紫、粉）互補的珊瑚紅、琥珀黃、橘，幾團亂潑的漆＋噴濺小點＋甩出去的長條。
  // 固定亂數種子，每次畫出來都一樣；只在換尺寸時重畫一次
  var SPLASH = ['#ff7a59', '#ffbf3c', '#ff9a3c', '#ff6b6b'];
  function drawSplash() {
    var cv = $('splash'); if (!cv) return;
    var W = innerWidth, H = innerHeight, dpr = Math.min(2, window.devicePixelRatio || 1), seed = 7;
    var R = function () { seed = seed * 16807 % 2147483647; return (seed - 1) / 2147483646; };
    cv.width = W * dpr; cv.height = H * dpr;
    var c = cv.getContext('2d'); c.scale(dpr, dpr); c.clearRect(0, 0, W, H);
    var U = Math.min(W, H), narrow = W < 900;
    // [x, y, 大小]：大的在字的兩側與角落，下方的按鈕區只放小點
    var SPOTS = narrow ? [[0.1, 0.16, 0.22], [0.9, 0.3, 0.2], [0.5, 0.5, 0.26], [0.15, 0.68, 0.14], [0.86, 0.62, 0.12], [0.62, 0.12, 0.1], [0.3, 0.9, 0.06], [0.8, 0.92, 0.05]]
      : [[0.1, 0.22, 0.2], [0.88, 0.18, 0.17], [0.52, 0.42, 0.24], [0.24, 0.62, 0.12], [0.8, 0.6, 0.14], [0.36, 0.12, 0.09], [0.66, 0.2, 0.08], [0.06, 0.86, 0.07], [0.95, 0.9, 0.08]];
    SPOTS.forEach(function (sp, si) {
      var cx = sp[0] * W, cy = sp[1] * H, r = sp[2] * U, col = SPLASH[si % SPLASH.length];
      c.fillStyle = col; c.globalAlpha = 0.26 + R() * 0.16; // 淡一點，字才跳出來
      // 主體：不規則的一團
      var n = 16, pts = [];
      for (var i = 0; i < n; i++) { var a = i / n * Math.PI * 2, rr = r * (0.7 + R() * 0.55); pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]); }
      c.beginPath(); c.moveTo((pts[0][0] + pts[n - 1][0]) / 2, (pts[0][1] + pts[n - 1][1]) / 2);
      for (i = 0; i < n; i++) { var p = pts[i], q = pts[(i + 1) % n]; c.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2); }
      c.fill();
      // 從邊緣甩出去的漆：短短一截、越往外越細，末端一顆圓圓的漆滴
      for (i = 0; i < 5; i++) {
        var aa = R() * Math.PI * 2, len = r * (0.25 + R() * 0.55), w = r * (0.07 + R() * 0.07), b0 = r * 0.72;
        c.save(); c.translate(cx, cy); c.rotate(aa); c.beginPath();
        c.moveTo(b0, -w); c.bezierCurveTo(b0 + len * 0.5, -w * 0.9, b0 + len * 0.8, -w * 0.35, b0 + len, -w * 0.3);
        c.arc(b0 + len, 0, w * 0.3, -Math.PI / 2, Math.PI / 2);
        c.bezierCurveTo(b0 + len * 0.8, w * 0.35, b0 + len * 0.5, w * 0.9, b0, w); c.fill();
        c.beginPath(); c.arc(b0 + len + w * 0.9, 0, w * 0.55, 0, Math.PI * 2); c.fill(); c.restore();
      }
      // 噴濺小點
      for (i = 0; i < 22; i++) { var b = R() * Math.PI * 2, d = r * (1.0 + R() * 1.5), s = r * (0.012 + R() * R() * 0.09); c.beginPath(); c.arc(cx + Math.cos(b) * d, cy + Math.sin(b) * d, s, 0, Math.PI * 2); c.fill(); }
    });
    // 下方標題與按鈕後面把潑漆擦淡，字才讀得清楚
    c.globalAlpha = 1; c.globalCompositeOperation = 'destination-out';
    // 字後面的潑漆再擦淡一半，字和背景的對比拉開
    c.globalCompositeOperation = 'destination-out';
    var hy = H * (narrow ? 0.4 : 0.42), hr = Math.max(W * 0.42, 300), wash = c.createRadialGradient(W / 2, hy, 0, W / 2, hy, hr);
    wash.addColorStop(0, 'rgba(0,0,0,.6)'); wash.addColorStop(0.7, 'rgba(0,0,0,.35)'); wash.addColorStop(1, 'rgba(0,0,0,0)');
    c.save(); c.translate(0, hy); c.scale(1, narrow ? 1.1 : 0.6); c.translate(0, -hy); c.fillStyle = wash; c.fillRect(0, -H, W, H * 3); c.restore();
    var ey = H * (narrow ? 0.86 : 0.84), er = Math.max(W * 0.34, 260), fade = c.createRadialGradient(W / 2, ey, 0, W / 2, ey, er);
    fade.addColorStop(0, 'rgba(0,0,0,.92)'); fade.addColorStop(0.6, 'rgba(0,0,0,.6)'); fade.addColorStop(1, 'rgba(0,0,0,0)');
    c.save(); c.translate(0, ey); c.scale(1, 0.55); c.translate(0, -ey); c.fillStyle = fade; c.fillRect(0, 0, W, H * 2); c.restore();
    c.globalCompositeOperation = 'source-over';
  }
  var heroDrawn = false;
  function layoutHero() {
    drawSplash();
    heroDrawn = false;
    if (!hero.length || !innerWidth || !innerHeight) return; // 背景分頁或隱藏時視窗可能是 0×0，等 resize 再畫
    heroDrawn = true;
    var W = innerWidth, H = innerHeight, narrow = W < 900, gap = narrow ? 0 : W * 0.06;
    var m = document.createElement('canvas').getContext('2d'); m.font = JFONT.replace('{px}', 100);
    var wd = ['NTU', 'VM'].map(function (w) { return m.measureText(w).width / 100; }), wN = wd[0], wV = wd[1];
    var px = narrow ? Math.min(W * 0.7 / wN, H * 0.25) : Math.min((W * 0.76 - gap) / (wN + wV), H * 0.5); // 使用者：小一點
    var spanW = (wN + wV) * px + gap;
    // 每個字母一張 canvas（被點到時才能各自彈開）；表面漸層照整串 NTUVM 的位置接起來
    hero.forEach(function (h) {
      var pre = m.measureText(h.word.slice(0, h.k)).width / 100 * px, gx = (h.wi ? wN * px + gap : 0) + pre;
      var r = drawJelly(h.cv, h.t, px, gx, spanW), lift = r.cy / H;
      if (narrow) { h.o.nx = (-wd[h.wi] * px / 2 + pre - r.bx + r.w / 2) / W; h.o.ny = -0.155 + lift + (h.wi ? px / H : 0); }
      else { h.o.fx = (-spanW / 2 + gx - r.bx + r.w / 2) / W; h.o.fy = -0.08 + lift; }
    });
    dirty = true;
  }


  function build() {
    els.forEach(function (o) { o.el.remove(); }); els = []; layers = []; hero = [];
    var live = UNITS.filter(function (u) { return u.ready && !isLocked(u.id); }); // 首頁的快捷按鈕不能指向上鎖的單元
    var totalDue = live.reduce(function (s, u) { return s + u.sum.due; }, 0);
    var mostDue = live.slice().sort(function (a, b) { return b.sum.due - a.sum.due; })[0];
    var lastId = lastVisited(), lastU = live.filter(function (u) { return u.id === lastId; })[0] ||
      live.slice().sort(function (a, b) { return b.sum.last - a.sum.last; })[0];
    var started = lastU && lastU.sum.last;

    layers.push({ name: '首頁', tint: '#0a6a6a' });
    hero = [];
    ['NTU', 'VM'].forEach(function (w, wi) {
      w.split('').forEach(function (t, k) {
        var n = hero.length; // 每個字母自己的晃動節奏，看起來比較軟Q
        var o = add(0, '<div class="wob" style="animation-delay:-' + (n * 1.13).toFixed(2) + 's;animation-duration:' + (5.2 + (n % 3) * 0.7).toFixed(1) + 's"><canvas' + (n ? ' aria-hidden="true"' : ' role="img" aria-label="NTU VM"') + '></canvas></div>', 'jwrap', 0, 0, 0, 0, 0, { far: true });
        o.jelly = true; o.noRef = true; o.hx = o.hy = o.hr = o.hs = o.vx = o.vy = o.vr = o.vs = 0;
        hero.push({ o: o, cv: o.el.querySelector('canvas'), t: t, word: w, wi: wi, k: k });
      });
    });
    layoutHero();
    var chips = '';
    if (lastU) chips += '<button type="button" class="chip pri" data-go="' + lastU.id + '" data-open="home" style="--c:' + col(lastU.id) + '"><i></i>' + (started ? '繼續上次：' : '從這裡開始：') + esc(lastU.name) + '</button>';
    if (mostDue && totalDue) chips += '<button type="button" class="chip" data-go="' + mostDue.id + '" data-open="review" style="--c:' + col(mostDue.id) + '"><i></i>今天到期 <b>' + totalDue + '</b> 張，從' + esc(mostDue.name) + '開始</button>';
    if (live[0]) chips += '<button type="button" class="chip" data-go="' + live[0].id + '" data-focus="1"><i></i>幫某個單元設定考試日期</button>';
    if (foreign && user) chips += '<button type="button" class="chip" data-wipe="1"><i style="background:var(--bad)"></i>這台裝置上是別人的紀錄：清除並改用 ' + esc(user.displayName || '我的帳號') + '</button>';
    add(0, '<h1>想做什麼？點一下就開始</h1><div class="chips">' + chips + '</div><div class="down">往下滑或點一下畫面，走進森林找單元 ↓</div>',
      'hello', -40, 0, 0.36, 0, 0.345);

    layers.push({ name: '森林', tint: '#4d6b1f' }); // 單元藏在森林裡（shared/forest.js），這一層只有森林本身
    // 最後一層：各單元進度與選填的考試日期（填了就算出到 100% 的每日計畫）
    var LS = 2;
    layers.push({ name: '考試排程', tint: '#0a6a6a' });
    add(LS, '<h2>進度與考試日期</h2><p class="sub">考試日期選填；填了就照「考前全部掌握」幫你算每天的量，單元裡的複習會照這個排。</p>' +
      UNITS.map(function (u) {
        var s = u.sum, c = col(u.id);
        if (!u.ready || isLocked(u.id)) return '<div class="srow soon" style="--c:' + c + '"><div class="sname"><i></i>' + esc(u.name) + '</div><div class="facts">' + (u.ready ? '🔒 校正中' : '講義待補') + '</div></div>';
        var m = s.total ? Math.round(s.mastered / s.total * 100) : 0;
        return '<div class="srow" style="--c:' + c + '"><div class="sname"><i></i>' + esc(u.name) + '<b class="num">' + m + '%</b></div>' +
          '<div class="bar"><i style="width:' + m + '%"></i></div>' +
          '<div class="facts"><span>已學 <b class="num">' + s.learned + '</b> / ' + s.total + '</span><span>今天到期 <b class="num">' + s.due + '</b></span><span>上次 ' + ago(s.last) + '</span></div>' +
          '<div class="exam"><label>考試日期（選填）<input type="date" id="d-' + u.id + '" data-exam="' + u.id + '" min="' + iso(new Date(+today + DAY)) + '" value="' + esc(exams[u.id] || '') + '"></label><div class="exam-out" id="x-' + u.id + '">' + examOut(u) + '</div></div></div>';
      }).join('') + '<div class="cta"><a class="ghost" href="legacy/bone-v10/">開啟舊版骨骼題庫</a></div>',
      'sched', 0, 0, 0, 0, 0);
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
    if (springing) springStep();
    if (camZ === lastZ && !dirty) { requestAnimationFrame(frame); return; }
    lastZ = camZ; dirty = false;
    // 滑過 NTUVM 一半後森林慢慢清楚；到了最後一層（進度與考試日期）森林退到後面變淡
    if (window.HubForest) HubForest.view(Math.max(0, Math.min(1, (camZ - SP * 0.45) / (SP * 0.5))) * (1 - 0.7 * Math.max(0, Math.min(1, (camZ - SP * 1.25) / (SP * 0.5)))));
    // 直向平板／手機不縮小，保證按鈕與輸入框在作答距離時仍 ≥ 44px
    var W = innerWidth, H = innerHeight, ref = narrow ? 1 : Math.min(1, W / 1280, H / 820);
    for (var i = 0; i < els.length; i++) {
      var o = els[i], d = o.z - camZ, show = d > -P * 0.85 && d < SP * 2.2;
      if (o.shown !== show) { o.el.hidden = !show; o.shown = show; }
      if (!show) continue;
      var s = P / (P + d), fx = narrow ? o.nx : o.fx, rot = o.rot;
      var op = d < 0 ? Math.max(0, 1 + d / (P * (o.jelly ? 0.75 : 0.45)))
        : Math.max(0, Math.min(1, o.far ? 1 - (d - SP * 0.6) / (SP * 1.1) : 1 - (d - SP * 0.2) / (SP * 0.5)));
      var x = fx * W * s, y = (narrow ? o.ny : o.fy) * H * s;
      o.el.style.transform = 'translate3d(-50%,-50%,0) translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px) scale(' + (s * (o.noRef ? 1 : ref)).toFixed(4) + ') rotate(' + rot.toFixed(2) + 'deg)' +
        (o.jelly && (o.hx || o.hy || o.hr || o.hs) ? ' translate(' + o.hx.toFixed(1) + 'px,' + o.hy.toFixed(1) + 'px) rotate(' + o.hr.toFixed(1) + 'deg) scale(' + (1 + o.hs).toFixed(3) + ',' + (1 - o.hs).toFixed(3) + ')' : '');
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
    $('splash').style.opacity = Math.max(0, 1 - camZ / (SP * 0.55)).toFixed(3); // 潑漆只屬於第一頁，往森林走就淡掉
    $('depth').style.pointerEvents = camZ < SP * 0.4 ? 'none' : ''; // 看不見時也不能被點到
    requestAnimationFrame(frame);
  }
  // 分頁式：滾輪或鍵盤一次只跳一頁（NTUVM → 森林 → 進度），不讓視角自由滑動
  // 觸控板的慣性會在一次滑動後連續送很多個 wheel：鎖到跳頁動畫結束、而且 wheel 停了 200ms 才再收下一次
  var pageLock = 0, panelLock = 0, lastT = -1e9, lastD = 0;
  function page(dir) {
    var cur = Math.round(scrollY / innerHeight), to = Math.max(0, Math.min(layers.length - 1, cur + dir));
    if (to !== cur) jump(to);
  }
  // 用事件自己的時間戳：主執行緒卡住時（森林第一次繪製）Date.now() 照走，會誤以為 wheel 已經停了
  addEventListener('wheel', function (e) {
    if (e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return; // 縮放與左右滑（瀏覽器上一頁）不攔
    if (autoNav) { e.preventDefault(); lastT = e.timeStamp; lastD = Math.abs(e.deltaY); pageLock = e.timeStamp + 200; return; } // 點擊後視角正在滑：吃掉滾輪，並記住慣性，滑完後的尾巴不能當新手勢
    var now = e.timeStamp, d = Math.abs(e.deltaY), gap = now - lastT, prevD = lastD;
    lastT = now; lastD = d;
    if (now < pageLock) { e.preventDefault(); pageLock = Math.max(pageLock, now + 200); return; } // 換頁中：慣性全部吃掉，也不捲進度面板
    if (now < pageLock + 400 && gap < 1500 && d < prevD) { e.preventDefault(); pageLock = now + 200; return; } // 機器卡住時晚到的慣性尾巴：不能落到進度面板把它捲下去
    var sc = e.target.closest && e.target.closest('.sched');
    if (sc && sc.scrollHeight > sc.clientHeight + 2 && !(e.deltaY < 0 && sc.scrollTop <= 0) && !(e.deltaY > 0 && sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 1)) { panelLock = now + 250; return; } // 進度面板自己還能捲就讓它捲
    e.preventDefault();
    if (now < panelLock) { panelLock = now + 200; return; } // 面板捲到頂／底後剩下的慣性不算換頁
    if (d < 4) return;
    if (gap < 1500 && d < prevD) { pageLock = now + 200; return; } // 間隔不久而且還在變小＝同一次慣性的尾巴（機器卡一下也會拉開間隔）
    pageLock = now + 800;
    page(e.deltaY > 0 ? 1 : -1);
  }, { passive: false });
  addEventListener('keydown', function (e) {
    if (autoNav) return;
    if (e.altKey || e.ctrlKey || e.metaKey || e.target.closest && e.target.closest('input,textarea,select,[contenteditable],.sched,.f-menu')) return; // 進度面板裡的方向鍵留給面板自己捲
    if (e.key === 'PageDown' || e.key === 'ArrowDown') { e.preventDefault(); page(1); }
    else if (e.key === 'PageUp' || e.key === 'ArrowUp') { e.preventDefault(); page(-1); }
    else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); jump(e.key === 'Home' ? 0 : layers.length - 1); }
  });
  // ---------- 第一頁點一下：點擊處水面漣漪 → 字母像被打到的果凍彈開 → 視角慢慢滑到森林 ----------
  var springing = false, springT = 0, autoNav = false;
  function springStep() { // 彈簧：位移往回拉、速度阻尼；壓扁用比較硬的彈簧，抖得快一點
    var now = performance.now(), dt = Math.min(0.033, (now - springT) / 1000), live = false; springT = now;
    hero.forEach(function (h) {
      var o = h.o;
      o.vx += (-55 * o.hx - 4.5 * o.vx) * dt; o.vy += (-55 * o.hy - 4.5 * o.vy) * dt; o.vr += (-55 * o.hr - 4.5 * o.vr) * dt; o.vs += (-260 * o.hs - 7 * o.vs) * dt;
      o.hx += o.vx * dt; o.hy += o.vy * dt; o.hr += o.vr * dt; o.hs += o.vs * dt;
      if (Math.abs(o.hx) + Math.abs(o.hy) + Math.abs(o.vx) + Math.abs(o.vy) + Math.abs(o.hs) * 100 + Math.abs(o.vs) * 10 > 0.6) live = true;
      else o.hx = o.hy = o.hr = o.hs = o.vx = o.vy = o.vr = o.vs = 0;
    });
    springing = live; dirty = true;
  }
  function hit(cx, cy) {
    hero.forEach(function (h) {
      var r = h.o.el.getBoundingClientRect(), x = r.left + r.width / 2 - cx, y = r.top + r.height / 2 - cy, d = Math.hypot(x, y) || 1, f = 1500 * Math.exp(-d / 650) + 380;
      h.o.vx += x / d * f; h.o.vy += y / d * f - 220; h.o.vr += (x > 0 ? 1 : -1) * (70 + Math.random() * 90); h.o.vs += 4 + 3 * Math.exp(-d / 400);
    });
    springing = true; springT = performance.now();
  }
  function ripple(x, y) {
    var r = document.createElement('div'); r.className = 'ripple'; r.style.left = x + 'px'; r.style.top = y + 'px'; r.innerHTML = '<i></i><i></i><i></i>';
    document.body.appendChild(r); setTimeout(function () { if (r.parentNode) r.parentNode.removeChild(r); }, 1800);
  }
  function glide(to) { // 約 1.7 秒慢慢滑過去，結束時把捲動位置對上
    var from = camZ, t0 = performance.now(), D = 1700;
    autoNav = true;
    (function step(t) {
      var k = Math.min(1, (t - t0) / D), e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      override = from + (to * SP - from) * e; dirty = true;
      if (k < 1) requestAnimationFrame(step); else { scrollTo(0, to * innerHeight); override = null; autoNav = false; }
    })(t0);
  }
  document.addEventListener('click', function (e) {
    if (autoNav || e.button || camZ > SP * 0.25 || override != null) return;
    if (getSelection && !getSelection().isCollapsed) return; // 拖曳選字放開不算點擊
    if (e.target.closest && e.target.closest('button,a,input,select,label,.hud,#forest,dialog,.sched')) return; // 按鈕照常做自己的事
    if (RM) { jump(1); return; }
    autoNav = true; // 連點、延遲期間的滾輪都擋掉
    ripple(e.clientX, e.clientY); hit(e.clientX, e.clientY);
    setTimeout(function () { glide(1); }, 420);
  });
  function jump(i, then) { scrollTo({ top: i * innerHeight, behavior: RM ? 'auto' : 'smooth' }); if (then) setTimeout(then, RM ? 0 : 900); }
  var idx = function (id) { return UNITS.findIndex(function (u) { return u.id === id; }) + 1; };

  addEventListener('pointermove', function (e) {
    if (RM) return;
    if (camZ > SP * 0.5) return;
    var rx = 6 - (e.clientY / innerHeight - 0.5) * 12, ry = (e.clientX / innerWidth - 0.5) * 16;
    document.querySelectorAll('.jwrap canvas').forEach(function (j) { j.style.setProperty('--rx', rx + 'deg'); j.style.setProperty('--ry', ry + 'deg'); });
  });
  // 只有寬度變了、或高度差很多（不是 iPad／iPhone 網址列收合那一點）才重畫果凍字與潑漆
  var rt, lastW = innerWidth, lastH = innerHeight; addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(function () { if (innerWidth !== lastW || Math.abs(innerHeight - lastH) > 140 || !heroDrawn) { lastW = innerWidth; lastH = innerHeight; layoutHero(); } dirty = true; }, 150); });

  // ---------- 進入單元：鏡頭推進標本片，單元色布幕蓋上後換頁 ----------
  function isLocked(id) { return !!(window.hubLocked && window.hubLocked(id)); }
  function enter(id, page) {
    if (isLocked(id)) { toast('這個單元還在校正中，暫時不能進入'); return; }
    try { localStorage.setItem('hub_last_unit', JSON.stringify(id)); } catch (e) {}
    var href = id + '/' + (page && page !== 'home' ? '#' + page : '');
    document.documentElement.style.setProperty('--tint', col(id));
    if (RM) { location.href = href; return; }
    $('curtain').classList.add('on'); // 單元色布幕蓋上後換頁
    setTimeout(function () { location.href = href; }, 480);
  }
  addEventListener('pageshow', function (e) { if (e.persisted) { $('curtain').classList.remove('on'); override = null; dirty = true; } });

  stage.addEventListener('click', function (e) {
    var c = e.target.closest('[data-clear]'); if (c) { setExam(c.dataset.clear, ''); return; }
    if (e.target.closest('[data-wipe]')) { wipeForeign(); return; }
    var g = e.target.closest('[data-go]'); if (!g) return;
    var id = g.dataset.go;
    if (g.dataset.focus) { jump(2, function () { var inp = $('d-' + id); if (inp) inp.focus(); }); return; }
    enter(id, g.dataset.open);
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
  function rebuildKeepScroll() { refreshSums(); build(); if (window.HubForest) HubForest.mount(UNITS, function (id) { enter(id, 'home'); }); }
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
  if (window.HubForest) HubForest.mount(UNITS, function (id) { enter(id, 'home'); });
  if (document.fonts) document.fonts.load('700 100px Fredoka').then(layoutHero, layoutHero);
  var mh = /^#l(\d(?:\.\d+)?)$/.exec(location.hash), mu = /^#unit-(\w+)$/.exec(location.hash);
  if (mh) { override = +mh[1] * SP; camZ = override; }
  else if (mu && idx(mu[1]) > 0 && !isLocked(mu[1])) { camZ = SP; scrollTo(0, innerHeight); if (window.HubForest) HubForest.open(mu[1], true); history.replaceState(null, '', location.pathname); } // 從單元回來：停在森林，那個單元已經是打開的
  else if (!RM && !scrollY) camZ = -SP * 0.6;
  requestAnimationFrame(frame);
})();
