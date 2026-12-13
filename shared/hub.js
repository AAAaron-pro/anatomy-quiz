/* 首頁：VM 果凍字＋以單元為主軸的前後縱深場景。進度讀各單元的本機紀錄，登入後與 Firestore 合併。 */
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
  // 考試日期：只收「單元 id → 真的存在的 YYYY-MM-DD」。本機存壞了（不是物件、亂寫的日期）就當成沒填，並把修好的寫回去（b17 F2、F3）
  function validDate(s) { if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false; var d = new Date(s + 'T00:00:00'); return !isNaN(d) && iso(d) === s; }
  function cleanExams(raw) { var out = {}; if (raw && typeof raw === 'object' && !Array.isArray(raw)) Object.keys(raw).forEach(function (k) { if (validDate(raw[k])) out[k] = raw[k]; }); return out; }
  var rawExams = lsGet('hub_unit_exams_v1'), exams = cleanExams(rawExams);
  var saveExams = function () { lsSet('hub_unit_exams_v1', exams); };
  if (rawExams != null && JSON.stringify(rawExams) !== JSON.stringify(exams)) saveExams();
  function lastVisited() { return lsGet('hub_last_unit') || ''; }

  var UNITS = (window.HUB_UNITS || []).map(function (u) {
    var s = u.ready ? M.summarize(lsGet(u.ls), M.scope(u, lsGet('hub_fix_' + u.id)), Date.now()) : null; // 範圍同 planHtml：圖上沒有框的構造不算已學／到期（merge.js scope）
    return Object.assign({}, u, { sum: s });
  });
  function refreshSums() { UNITS.forEach(function (u) { if (u.ready) u.sum = M.summarize(lsGet(u.ls), M.scope(u, lsGet('hub_fix_' + u.id)), Date.now()); }); }

  function ago(t) {
    if (!t) return '還沒開始';
    var d = Math.floor((today - new Date(t).setHours(0, 0, 0, 0)) / DAY);
    return d <= 0 ? '今天' : d === 1 ? '昨天' : d + ' 天前';
  }
  function planHtml(u) {
    var p = M.planToday(lsGet(u.ls), M.scope(u, lsGet('hub_fix_' + u.id)), exams[u.id], Date.now()); // 和單元頁（shared/plan.js）同一個算法、同一個範圍（排得進複習的構造）
    if (!p) return '<div class="plan none">沒填也沒關係，就照記憶曲線每天複習到期的構造。</div>';
    if (p.today) return '<div class="plan">今天就考：先把到期的和錯題過一遍，不再學新的。</div>';
    if (p.past) return '<div class="plan none">這個日期已經過了，可以清除或改新的日期。</div>';
    // 數字都是此刻的（merge.js plan）：unlearned＝還沒學的、todo＝今天還要新學的、due＝到期的、minutes＝今天還剩幾分鐘；是 0 的不講。量詞一律「個」、時間一律「分鐘」（b15 N15-05、b16 N6、b17 F17）
    var mins = p.minutes ? '（約 ' + p.minutes + ' 分鐘）' : '', more = p.unlearned && p.learnDays > 1;
    var short = !p.feasible ? '<div class="warn">今天還剩的量約 ' + p.minutes + ' 分鐘，時間不夠，照這個進度考前可能學不完；建議縮小範圍或延後日期。</div>' : '';
    // 明天就考：還沒學完就今天學完（merge.js plan，b12 B12-04）
    if (p.days === 1) return '<div class="plan">明天就考：' + ([p.unlearned ? '今天把還沒學的 <b>' + p.unlearned + '</b> 個學完' : '', p.due ? '把到期的 <b>' + p.due + '</b> 個複習完' : ''].filter(Boolean).join('，再') || '全部都學過了，今天沒有到期的複習') + mins + '。</div>' + short;
    var pace = !p.unlearned ? '全部都學過了，每天複習到期的就好' : (!more ? '還沒學的要在今天學完' : p.needDays < 2 ? '還沒學的今天就能學完' : p.needDays < p.learnDays ? '每天新學 <b>' + p.newPerDay + '</b> 個，約 ' + p.needDays + ' 天學完' : '還沒學的平均分到前 ' + p.learnDays + ' 天，每天新學約 <b>' + p.newPerDay + '</b> 個') + '，考前最後一天只複習、不學新的';
    var left = [p.todo ? '新學 <b>' + p.todo + '</b> 個' : '', p.due ? '複習到期的 <b>' + p.due + '</b> 個' : ''].filter(Boolean).join('、');
    return '<div class="plan">還有 <b>' + p.days + '</b> 天。' + pace + '。' + (left ? '今天還要' + left + mins : p.unlearned ? '今天的量做完了' : '今天沒有到期的複習') + '。' + (more ? '單元頁的複習會照這個量排。' : '') + '</div>' +
      (short || (p.minutes > 90 ? '<div class="warn">今天還剩的量超過 90 分鐘，之後每天還會加上到期的複習；一次做不完就分幾段做。</div>' : more ? '<div class="plan none">每天照這個量做完，考前最後一天之前可以全部學過一輪。</div>' : ''));
  }

  function examOut(u) { return (exams[u.id] ? '<button type="button" class="clear" data-clear="' + u.id + '">清除考試日期</button>' : '') + planHtml(u); }

  // ---------- 場景 ----------
  var SP = 1400, P = 900, els = [], layers = [], stage = $('stage'), hero = [], hello = null;
  function add(L, html, cls, dz, fx, fy, nx, ny, far) {
    var el = document.createElement('div');
    el.className = 'el ' + (cls || ''); el.innerHTML = html;
    stage.appendChild(el);
    var o = { el: el, z: L * SP + dz, fx: fx, fy: fy, nx: nx == null ? fx : nx, ny: ny == null ? fy : ny, far: !!far };
    el.style.zIndex = String(20000 - Math.round(o.z));
    els.push(o); return o;
  }

  var SY = 1.22; // 使用者：字上下拉長一點
  var JFONT = '700 {px}px Fredoka, "Arial Rounded MT Bold", system-ui, sans-serif';
  // 色系：青綠 → 藍紫 → 桃紅，照整串字標的位置取色，字母之間接得起來
  var DEEP = [[0, [0, 138, 120]], [0.35, [0, 100, 98]], [0.65, [44, 50, 176]], [1, [178, 30, 98]]]; // 飽和的深色：邊緣、厚度用（該重的地方要重）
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
  // 全部照整串字標的座標畫，字母之間接得起來；呼叫端再用字形遮罩裁掉外面
  function caustics(r, W, H, bx, by, px, tw, offsetX, spanW, top, bottom) {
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
          r.lineWidth = st[0]; r.strokeStyle = st[1]; r.stroke(); // R2：光紋不加發光
        });
      }
    });
    r.shadowBlur = 0;
    // 12-08 照 R2 拿掉彩虹光帶與強亮光團（無意義漸層／發光），只留折射光紋
  }
  function drawJelly(cv, text, px, offsetX, spanW) {
    var dpr = Math.min(2, window.devicePixelRatio || 1), font = JFONT.replace('{px}', px);
    var m = document.createElement('canvas').getContext('2d'); m.font = font;
    var tw = m.measureText(text).width, depth = px * 0.3, dx = depth * 0.22, dy = depth * 0.62;
    var bx = px * 0.12, by = px * 0.88, W = Math.ceil(tw + bx * 2 + dx), H = Math.ceil(by + dy + px * 0.36);
    cv.width = W * dpr; cv.height = Math.ceil(H * SY * dpr); cv.style.width = W + 'px'; cv.style.height = (cv.height / dpr) + 'px'; // 字在畫的時候就上下拉長，邊緣不會糊
    var c = cv.getContext('2d'); c.scale(dpr, dpr * SY); c.font = font;
    var mid = palAt(DEEP, (offsetX + tw / 2) / spanW);
    // 2. 厚度：在另一張圖上一層層實心往後疊（每層至少隔一個裝置像素，才不會出現條紋），
    //    做好側面明暗與底部透出的亮帶，再整張半透明貼回來
    var dc = document.createElement('canvas'); dc.width = cv.width; dc.height = cv.height;
    var d = dc.getContext('2d'); d.scale(dpr, dpr * SY); d.font = font; d.fillStyle = palGrad(d, DEEP, 1, offsetX, spanW);
    var n = Math.max(8, Math.ceil(Math.hypot(dx, dy) * dpr));
    for (var i = n; i >= 1; i--) d.fillText(text, bx + dx * i / n, by + dy * i / n);
    var dm = document.createElement('canvas'); dm.width = dc.width; dm.height = dc.height; dm.getContext('2d').drawImage(dc, 0, 0); // 厚度的形狀（遮罩）
    // 側面也要透：整體先淡到四成，再用內緣光把外緣補成飽和的深色
    d.globalCompositeOperation = 'destination-out'; d.fillStyle = 'rgba(0,0,0,.5)'; d.fillRect(0, 0, W, H); d.globalCompositeOperation = 'source-over';
    innerRim(d, dm, rgba(mid, 1), px * 0.13 * dpr); innerRim(d, dm, rgba(mid.map(function (v) { return Math.round(v * 0.7); }), 0.9), px * 0.05 * dpr); // 外緣兩層：寬的飽和色＋窄的深色，分量感比較重
    d.globalCompositeOperation = 'source-atop';
    var wall = d.createLinearGradient(0, by - px * 0.75, 0, by + dy); wall.addColorStop(0, 'rgba(255,255,255,.35)'); wall.addColorStop(0.55, 'rgba(255,255,255,0)'); wall.addColorStop(1, rgba(palAt(DEEP, (offsetX + tw / 2) / spanW).map(function (v) { return Math.round(v * 0.5); }), 0.72));
    d.fillStyle = wall; d.fillRect(0, 0, W, H);
    var exitL = d.createLinearGradient(0, by + dy * 0.35, 0, by + dy); exitL.addColorStop(0, 'rgba(240,255,252,0)'); exitL.addColorStop(1, 'rgba(240,255,252,.45)'); // 光從底部穿出的亮帶
    d.fillStyle = exitL; d.fillRect(0, 0, W, H);
    // 側面的折射光紋與底部光穿出來的亮點（只留在厚度裡、以濾色疊上）
    var sc = document.createElement('canvas'); sc.width = dc.width; sc.height = dc.height;
    var sx2 = sc.getContext('2d'); sx2.scale(dpr, dpr * SY); sx2.lineCap = 'round';
    caustics(sx2, W, H, bx + dx, by + dy, px, tw, offsetX, spanW, by - px * 0.72 + dy * 0.3, by + dy);
    sx2.setTransform(1, 0, 0, 1, 0, 0); sx2.globalCompositeOperation = 'destination-in'; sx2.drawImage(dm, 0, 0);
    d.save(); d.setTransform(1, 0, 0, 1, 0, 0); d.globalCompositeOperation = 'screen'; d.globalAlpha = 0.85; d.drawImage(sc, 0, 0); d.restore();
    d.globalCompositeOperation = 'destination-out'; d.globalAlpha = 0.8; d.fillText(text, bx, by); d.globalAlpha = 1; // 正面後面挖空：中間透得到背景，厚度只在側面看到
    c.globalAlpha = 1; c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(dc, 0, 0); c.globalAlpha = 1; c.scale(dpr, dpr * SY);
    // 3. 正面
    var off = document.createElement('canvas'); off.width = cv.width; off.height = cv.height;
    var o = off.getContext('2d'); o.scale(dpr, dpr * SY); o.font = font; o.lineJoin = 'round';
    o.globalAlpha = 0.34; o.fillStyle = palGrad(o, DEEP, 1, offsetX, spanW); o.fillText(text, bx, by); // 中間要透（該透的地方要透）
    o.globalAlpha = 1; o.globalCompositeOperation = 'source-atop';
    // 邊緣顏色深、中間透：像玻璃和果凍，光在邊緣多走一段路
    o.save(); o.lineWidth = px * 0.15; o.strokeStyle = palGrad(o, DEEP, 1, offsetX, spanW); o.shadowColor = rgba(mid, 1); o.shadowBlur = px * 0.12; o.strokeText(text, bx, by); o.lineWidth = px * 0.05; o.strokeStyle = rgba(mid.map(function (v) { return Math.round(v * 0.75); }), 0.9); o.shadowBlur = 0; o.strokeText(text, bx, by); o.restore(); // 邊緣不透明、分量重
    // 裡面流動的折射光紋：幾條大起伏、斜斜的亮帶（照整串字的座標畫，字母之間接得起來），用這個字母的色系、以濾色疊上去
    var rc = document.createElement('canvas'); rc.width = off.width; rc.height = off.height;
    var r = rc.getContext('2d'); r.scale(dpr, dpr * SY); r.lineCap = 'round';
    caustics(r, W, H, bx, by, px, tw, offsetX, spanW, by - px * 0.74, by + px * 0.02);
    r.globalCompositeOperation = 'destination-in'; r.shadowBlur = 0; r.fillStyle = '#000'; r.font = font; r.fillText(text, bx, by); // 只留字裡面的部分
    o.save(); o.globalCompositeOperation = 'screen'; o.globalAlpha = 0.9; o.drawImage(rc, 0, 0, W, H); o.restore();
    o.globalCompositeOperation = 'source-atop';
    // 中間偏左上的一團內部亮光（光從正面進來後散開）
    var gl0 = o.createRadialGradient(W * 0.36, by - px * 0.42, 0, W * 0.36, by - px * 0.42, px * 0.55); gl0.addColorStop(0, 'rgba(255,255,255,.28)'); gl0.addColorStop(1, 'rgba(255,255,255,0)');
    o.fillStyle = gl0; o.fillRect(0, 0, W, H);
    // 斜面：左上亮邊、右下暗邊（字看起來是鼓起來的）
    o.save(); o.lineWidth = px * 0.03; o.strokeStyle = 'rgba(255,255,255,.85)'; o.strokeText(text, bx - px * 0.018, by - px * 0.024); o.restore();
    o.save(); o.lineWidth = px * 0.035; o.strokeStyle = rgba(mid, 0.45); o.strokeText(text, bx + px * 0.022, by + px * 0.03); o.restore(); // 暗邊用這個字母自己的深色，不要灰濁
    // 上緣反光、底部焦散、一道銳利小高光
    var shade = o.createLinearGradient(0, by - px * 0.72, 0, by);
    shade.addColorStop(0, 'rgba(255,255,255,.6)'); shade.addColorStop(0.25, 'rgba(255,255,255,.08)'); shade.addColorStop(0.75, 'rgba(255,255,255,0)'); shade.addColorStop(1, 'rgba(255,255,255,.18)');
    o.fillStyle = shade; o.fillRect(0, 0, W, H);
    // 12-08 照 R2 拿掉焦散光團、小高光、稜鏡色散與四芒星亮點（發光／裝飾），保留果凍的透明感與厚度
    o.globalCompositeOperation = 'source-over'; o.lineWidth = Math.max(1.2, px * 0.008); o.strokeStyle = 'rgba(255,255,255,.7)'; o.strokeText(text, bx, by);
    c.globalAlpha = 1; c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(off, 0, 0);
    [dc, dm, sc, off, rc].forEach(function (t) { t.width = t.height = 0; }); // 暫存畫布馬上釋放
    return { w: W, h: H * SY, bx: bx, cy: (H / 2 - (by - px * 0.36)) * SY }; // cy：字形中心比 canvas 中心高多少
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
      c.fillStyle = col; c.globalAlpha = 0.34 + R() * 0.2;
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
    var ey = H * (narrow ? 0.86 : 0.84), er = Math.max(W * 0.34, 260), fade = c.createRadialGradient(W / 2, ey, 0, W / 2, ey, er);
    fade.addColorStop(0, 'rgba(0,0,0,.92)'); fade.addColorStop(0.6, 'rgba(0,0,0,.6)'); fade.addColorStop(1, 'rgba(0,0,0,0)');
    c.save(); c.translate(0, ey); c.scale(1, 0.55); c.translate(0, -ey); c.fillStyle = fade; c.fillRect(0, 0, W, H * 2); c.restore();
    c.globalCompositeOperation = 'source-over';
  }
  // 第一頁的排版（b17 F11、F15）。位置每次都重算（便宜），果凍字只有字級、字型、像素比變了才重畫（貴：每個字母幾十張暫存畫布）。
  // 下方「想做什麼」區塊的底邊不超過底部的頁面導覽；果凍字放在右上工具列與這個區塊之間，放不下就縮小；
  // 字標是 WORDS 裡的一個或兩個字；兩個字時窄螢幕可排兩行或一行，取字比較大的那種（手機橫放、放大 200% 時一行比較大），一個字一律一行
  var WORDS = ['VM']; // 首頁果凍字標（2026-12-13 起只有 VM；改回 ['NTU', 'VM'] 就是原本的兩個字）
  var FONT = '700 100px Fredoka', FONT_WAIT = 1200, T0 = performance.now(), heroKey = '', splashKey = '';
  function layoutHero() {
    var W = innerWidth, H = innerHeight, dpr = Math.min(2, window.devicePixelRatio || 1);
    if (!hero.length || !hello || !W || !H) return; // 背景分頁或隱藏時視窗可能是 0×0，等 resize 再排
    var sk = W + 'x' + H + '@' + dpr; if (sk !== splashKey) { splashKey = sk; drawSplash(); }
    var narrow = W < 900, s0 = P / (P + hello.z), was = hello.el.hidden; hello.el.hidden = false;
    var hh = hello.el.offsetHeight * s0 * (narrow ? 1 : Math.min(1, W / 1280, H / 820)); hello.el.hidden = was;
    var nav = $('depth').getBoundingClientRect(), floor = nav.width > nav.height ? nav.top - 8 : H - 12; // ≤900px 時頁面導覽是底部一排
    var yc = Math.min(H / 2 + (narrow ? 0.345 : 0.36) * H * s0, floor - hh / 2); // 原本的位置；會壓到導覽或超出畫面就往上收
    hello.nx = hello.fx = 0; hello.ny = hello.fy = (yc - H / 2) / (H * s0);
    var ceil = $('tools').getBoundingClientRect().bottom + 6, room = Math.max(0, yc - hh / 2 - 8 - ceil);
    var m = document.createElement('canvas').getContext('2d'); m.font = JFONT.replace('{px}', 100);
    var two = WORDS.length > 1, wd = WORDS.map(function (w) { return m.measureText(w).width / 100; }), wN = wd[0], wV = two ? wd[1] : 0;
    // 字看得到的範圍（從字身中線算）：上 0.5、下 0.73 個字級（含厚度與晃動）；兩行時第二行再往下 1.15 個字級
    // 兩個字時一行排總寬 ≤ 視窗 76%，字間留 GAP（鏡頭往前時從兩字中間穿過）；一個字時沒有字間空隙，寬度 ≤ 視窗 LINE：
    // 寬螢幕 34%（字級約為原本 NTUVM 一行排的 1.1 倍，再寬會壓迫）、窄螢幕 56%（約等於原本兩行排時的字級，不然手機上太小）
    var UP = 0.5, DN = 0.73, L2 = 1.15, GAP = two ? 0.06 : 0, LINE = two ? 0.76 : narrow ? 0.56 : 0.34;
    var pxLine = Math.min(W * (LINE - GAP) / (wN + wV), H * 0.5, room / (UP + DN)), pxStack = two ? Math.min(W * 0.7 / wN, H * 0.25, room / (UP + DN + L2)) : 0;
    var stack = narrow && pxStack > pxLine, px = Math.max(12, Math.round(stack ? pxStack : pxLine)), gap = stack ? 0 : W * GAP, spanW = (wN + wV) * px + gap;
    var fontOk = !document.fonts || document.fonts.check(FONT), key = [px, Math.round(spanW), stack, dpr, fontOk].join();
    if (!fontOk && performance.now() - T0 < FONT_WAIT) { dirty = true; return; } // 字型還在下載：等它到了再畫，不要先用替代字型畫一遍又重畫（最晚等 FONT_WAIT）
    var redraw = key !== heroKey; heroKey = key;
    var gc = Math.max(ceil + UP * px, Math.min(H * (stack ? 0.31 : 0.42), yc - hh / 2 - 8 - (DN + (stack ? L2 : 0)) * px)); // 字身中線：原本的位置，放不下就往上
    // 每個字母一張 canvas（被點到時才能各自彈開）；表面漸層照整串字標的位置接起來
    hero.forEach(function (h) {
      var pre = m.measureText(h.word.slice(0, h.k)).width / 100 * px, gx = (h.wi ? wN * px + gap : 0) + pre;
      if (redraw) h.r = drawJelly(h.cv, h.t, px, gx, spanW);
      var r = h.r, x = ((stack ? -wd[h.wi] * px / 2 + pre : -spanW / 2 + gx) - r.bx + r.w / 2) / W;
      h.o.nx = h.o.fx = x; h.o.ny = h.o.fy = (gc - H / 2 + r.cy) / H + (stack && h.wi ? px * L2 / H : 0);
    });
    dirty = true;
  }


  function build() {
    els.forEach(function (o) { o.el.remove(); }); els = []; layers = []; hero = []; heroKey = ''; // 字母的 canvas 是新的，要重畫
    var live = UNITS.filter(function (u) { return u.ready && !isLocked(u.id); }); // 首頁的快捷按鈕不能指向上鎖的單元
    var totalDue = live.reduce(function (s, u) { return s + u.sum.due; }, 0);
    var mostDue = live.slice().sort(function (a, b) { return b.sum.due - a.sum.due; })[0];
    var lastId = lastVisited(), lastU = live.filter(function (u) { return u.id === lastId; })[0] ||
      live.slice().sort(function (a, b) { return b.sum.last - a.sum.last; })[0];
    var started = lastU && lastU.sum.last;

    layers.push({ name: '首頁', tint: 'var(--u-repro)' }); // 層的主色跟著深淺色主題走（深色用亮的那組，焦點框才夠清楚，b17 F8）
    WORDS.forEach(function (w, wi) {
      w.split('').forEach(function (t, k) {
        var n = hero.length; // 每個字母自己的晃動節奏，看起來比較軟Q
        var o = add(0, '<div class="wob" style="animation-delay:-' + (n * 1.13).toFixed(2) + 's;animation-duration:' + (5.2 + (n % 3) * 0.7).toFixed(1) + 's"><canvas' + (n ? ' aria-hidden="true"' : ' role="img" aria-label="' + WORDS.join(' ') + '"') + '></canvas></div>', 'jwrap', 0, 0, 0, 0, 0, true);
        o.jelly = true; o.noRef = true; o.hx = o.hy = o.hr = o.hs = o.vx = o.vy = o.vr = o.vs = 0;
        hero.push({ o: o, cv: o.el.querySelector('canvas'), t: t, word: w, wi: wi, k: k });
      });
    });
    var chips = '';
    if (lastU) chips += '<button type="button" class="chip pri" data-go="' + lastU.id + '" data-open="home" style="--c:' + col(lastU.id) + '"><i></i>' + (started ? '繼續上次：' : '從這裡開始：') + esc(lastU.name) + '</button>';
    if (mostDue && totalDue) chips += '<button type="button" class="chip" data-go="' + mostDue.id + '" data-open="review" style="--c:' + col(mostDue.id) + '"><i></i>今天到期 <b>' + totalDue + '</b> 個，從' + esc(mostDue.name) + '開始</button>';
    if (live[0]) chips += '<button type="button" class="chip" data-go="' + live[0].id + '" data-focus="1"><i></i>幫某個單元設定考試日期</button>';
    if (foreign && user) chips += '<button type="button" class="chip" data-wipe="1"><i style="background:var(--bad)"></i>這台裝置上是別人的紀錄：清除並改用 ' + esc(user.displayName || '我的帳號') + '</button>';
    hello = add(0, '<h1>想做什麼？點一下就開始</h1><div class="chips">' + chips + '</div><div class="down">點一下畫面，走進森林找單元</div>',
      'hello', -40, 0, 0.36, 0, 0.345);

    layers.push({ name: '森林', tint: 'var(--u-avian)' }); // 單元藏在森林裡（shared/forest.js），這一層只有森林本身
    // 最後一層：各單元進度與選填的考試日期（填了就算出到 100% 的每日計畫）
    var LS = 2;
    layers.push({ name: '考試排程', tint: 'var(--u-repro)' });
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
    active = -1; layoutHero();
  }

  // ---------- 鏡頭：只沿 z；只動 transform／opacity，沒動就整格跳過 ----------
  // goal＝現在該停在哪一層；navTo＝導覽正在前往的層（到了就執行 navThen）。視窗大小變了照 goal 把捲動位置對回去（b17 F6）
  var camZ = 0, override = null, active = -1, lastZ = NaN, dirty = true, goal = 0, navTo = null, navThen = null;
  // 視窗大小與捲動位置：事件來時記下，frame() 不每格去讀。森林的動畫每格都讓樣式變髒，這時讀 scrollY／innerWidth 會逼瀏覽器先算一次樣式，
  // 之後森林跟著游標寫樣式又要再算一次（b17 F16：每格兩次）。scroll／resize 事件在同一格的 requestAnimationFrame 之前送到，不會晚一格
  var vw = innerWidth, vh = innerHeight, sy = scrollY, lastRef = NaN;
  addEventListener('scroll', function () { sy = scrollY; }, { passive: true });
  function frame() {
    var narrow = vw < 900;
    var tgt = override != null ? override : sy / Math.max(1, vh) * SP;
    camZ += (tgt - camZ) * (RM ? 1 : 0.14);
    if (Math.abs(tgt - camZ) < 0.5) camZ = tgt;
    if (springing) springStep();
    if (camZ === lastZ && !dirty) { requestAnimationFrame(frame); return; }
    lastZ = camZ; dirty = false;
    // 滑過字標一半後森林慢慢清楚；到了最後一層（進度與考試日期）森林退到後面變淡
    if (window.HubForest) HubForest.view(Math.max(0, Math.min(1, (camZ - SP * 0.45) / (SP * 0.5))) * (1 - 0.7 * Math.max(0, Math.min(1, (camZ - SP * 1.25) / (SP * 0.5)))));
    // 直向平板／手機不縮小，保證按鈕與輸入框在作答距離時仍 ≥ 44px
    var W = vw, H = vh, ref = narrow ? 1 : Math.min(1, W / 1280, H / 820);
    if (ref !== lastRef) { lastRef = ref; document.documentElement.style.setProperty('--ref', ref.toFixed(4)); } // 觸控時按鈕與輸入框的最小高度除以它，縮完仍 ≥44px（index.html --tr；b20 N1）
    for (var i = 0; i < els.length; i++) {
      var o = els[i], d = o.z - camZ;
      var op = d < 0 ? Math.max(0, 1 + d / (P * (o.jelly ? 0.75 : 0.45)))
        : Math.max(0, Math.min(1, o.far ? 1 - (d - SP * 0.6) / (SP * 1.1) : 1 - (d - SP * 0.2) / (SP * 0.5)));
      var show = op > 0 && d > -P * 0.85 && d < SP * 2.2; // 完全透明的也拿掉（display:none）：看不到的東西不能被 Tab 到（b17 F7）
      if (o.shown !== show) { o.el.hidden = !show; o.shown = show; }
      if (!show) continue;
      var s = P / (P + d), fx = narrow ? o.nx : o.fx;
      var x = fx * W * s, y = (narrow ? o.ny : o.fy) * H * s;
      o.el.style.transform = 'translate3d(-50%,-50%,0) translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px) scale(' + (s * (o.noRef ? 1 : ref)).toFixed(4) + ')' +
        (o.jelly && (o.hx || o.hy || o.hr || o.hs) ? ' translate(' + o.hx.toFixed(1) + 'px,' + o.hy.toFixed(1) + 'px) rotate(' + o.hr.toFixed(1) + 'deg) scale(' + (1 + o.hs).toFixed(3) + ',' + (1 - o.hs).toFixed(3) + ')' : '');
      o.el.style.opacity = op.toFixed(3);
      var pe = Math.abs(d) < SP * 0.45 && op > 0.5 ? 'auto' : 'none';
      if (o.pe !== pe) { o.el.style.pointerEvents = pe; o.el.inert = pe === 'none'; o.pe = pe; } // 還在淡入淡出、不是目前這一層的內容：不能點，也不能用鍵盤聚焦
    }
    var a = Math.max(0, Math.min(layers.length - 1, Math.round(camZ / SP)));
    if (a !== active) {
      active = a; document.documentElement.style.setProperty('--tint', layers[a].tint);
      document.querySelectorAll('#depth button').forEach(function (b) { b.setAttribute('aria-current', String(+b.dataset.l === a)); });
    }
    $('brand').style.opacity = camZ < SP * 0.4 ? 0 : 1; // 頁面導覽一直看得到：現在只能靠它（或點第一頁）換層
    $('splash').style.opacity = Math.max(0, 1 - camZ / (SP * 0.55)).toFixed(3); // 潑漆只屬於第一頁，往森林走就淡掉
    if (override == null && camZ === tgt) { // 鏡頭停好了（放在最後：這一層的內容這時已經可以操作）
      if (navTo == null) goal = Math.round(camZ / SP); // 不是導覽造成的（重新整理、上一頁回來時瀏覽器還原捲動位置）：照實際位置認定
      else if (Math.abs(camZ - navTo * SP) < SP * 0.02) { navTo = null; var then = navThen; navThen = null; if (then) then(); }
    }
    requestAnimationFrame(frame);
  }
  // 12-08 使用者：拿掉滾輪／滑動換層。滾輪只留給考試排程面板自己捲，其他一律不動頁面
  addEventListener('wheel', function (e) {
    if (e.ctrlKey) return; // 觸控板縮放不攔
    var sc = e.target.closest && e.target.closest('.sched,.f-menu');
    if (sc && sc.scrollHeight > sc.clientHeight + 2) return;
    e.preventDefault();
  }, { passive: false });
  addEventListener('touchmove', function (e) { if (!(e.target.closest && e.target.closest('.sched,.f-menu'))) e.preventDefault(); }, { passive: false }); // iOS 不一定理 overflow:hidden，觸控滑動也擋掉（森林自己的縮放拖曳照常）
  // 方向鍵、PageUp/Down、Home/End 不換層：html 設了 overflow:hidden，瀏覽器本來就不會用鍵盤捲動，不需要另外攔
  // ---------- 第一頁點一下：點擊處水面漣漪 → 字母像被打到的果凍彈開 → 視角慢慢滑到森林 ----------
  var springing = false, springT = 0, autoNav = false, glideId = 0;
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
    var from = camZ, t0 = performance.now(), D = 1700, id = ++glideId;
    autoNav = true; goal = to;
    (function step(t) {
      if (id !== glideId) return; // 滑到一半按了頁面導覽：交給導覽
      var k = Math.min(1, (t - t0) / D), e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      override = from + (to * SP - from) * e; dirty = true;
      if (k < 1) requestAnimationFrame(step); else { scrollTo(0, to * vh); sy = scrollY; override = null; autoNav = false; } // sy 當場更新：這一格的 frame() 就要用
    })(t0);
  }
  document.addEventListener('click', function (e) {
    if (autoNav || e.button || camZ > SP * 0.25 || override != null) return;
    if (getSelection && !getSelection().isCollapsed) return; // 拖曳選字放開不算點擊
    if (e.target.closest && e.target.closest('button,a,input,select,label,.hud,#forest,dialog,.sched')) return; // 按鈕照常做自己的事
    if (RM) { jump(1); return; }
    autoNav = true; // 連點擋掉
    ripple(e.clientX, e.clientY); hit(e.clientX, e.clientY);
    var id = ++glideId; setTimeout(function () { if (id === glideId) glide(1); }, 420);
  });
  // 換層（頁面導覽、首頁的快捷鈕）。第一頁點擊的滑行或 #l<n> 的定格還在的話先取消，以這次為準（b17 F1、F5）；then 等鏡頭到了那一層才執行
  function jump(i, then) {
    glideId++; override = null; autoNav = false;
    goal = navTo = i; navThen = then || null; dirty = true;
    scrollTo({ top: i * vh, behavior: RM ? 'auto' : 'smooth' });
  }
  var idx = function (id) { return UNITS.findIndex(function (u) { return u.id === id; }) + 1; };

  addEventListener('pointermove', function (e) {
    if (RM) return;
    if (camZ > SP * 0.5) return;
    var rx = 6 - (e.clientY / innerHeight - 0.5) * 12, ry = (e.clientX / innerWidth - 0.5) * 16;
    document.querySelectorAll('.jwrap canvas').forEach(function (j) { j.style.setProperty('--rx', rx + 'deg'); j.style.setProperty('--ry', ry + 'deg'); });
  });
  // 視窗大小變了（旋轉、拖視窗、縮放）：捲動位置馬上對回目前這一層，才不會停在兩層中間（b17 F6）；第一頁的排版等停手再重排
  var rt; addEventListener('resize', function () { vw = innerWidth; vh = innerHeight; if (override == null) scrollTo(0, goal * vh); sy = scrollY; dirty = true; clearTimeout(rt); rt = setTimeout(layoutHero, 150); });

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
  // cloudSt：wait＝SDK 還在載、on＝可用、off＝連不到（離線、被擋、載太久）。連不到要明講，網路恢復後可以重試（b17 F4）
  var cloud = null, cloudSt = 'wait', cloudTry = 0, user = null, foreign = false, confirmWipe = 0;
  var OFFLINE = '目前連不到雲端服務，進度只存在這台裝置；網路恢復後按右上角重試';
  function setExam(id, date) {
    if (validDate(date)) exams[id] = date; else { date = ''; delete exams[id]; }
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
    $('loginTxt').textContent = cloudSt === 'off' ? '連不到雲端・重試' : !user ? '以 Google 登入' : (user.displayName || '已登入') + '（登出）';
  }
  $('login').onclick = function () {
    if (cloudSt === 'off') { toast('重新連線雲端服務…'); connect(); return; }
    if (cloudSt === 'wait') { toast('雲端服務載入中，請稍候再按一次'); return; }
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
        var ed = r.examDate === '' || validDate(r.examDate) ? r.examDate : null; // 雲端的日期不是合法日期：當成沒有這個欄位
        if (ed === null) { if (exams[u.id]) cloud.putExamDate(u.id, exams[u.id]); } // 雲端沒有欄位：把本機的補上去
        else if (ed !== (exams[u.id] || '')) { if (ed) exams[u.id] = ed; else delete exams[u.id]; changed = true; }
        var merged = M.mergeState(lsGet(u.ls), r.state, Math.max(Date.now(), r.at || 0)); // 「現在」不早於雲端上次寫入的時間（shared/merge.js 規則 2）
        if (merged.changed) { merged.state.savedAt = Date.now(); lsSet(u.ls, merged.state); changed = true; }
      } catch (e) { toast('雲端讀取失敗（' + (e.code || e.message) + '），先用本機紀錄'); break; }
    }
    if (changed) { saveExams(); rebuildKeepScroll(); toast('已同步雲端的學習紀錄'); }
  }
  function cloudOff(n) { if (n !== cloudTry) return; cloudSt = 'off'; loginUi(); toast(OFFLINE); }
  function connect() {
    var n = ++cloudTry, late = setTimeout(function () { if (cloudSt === 'wait') cloudOff(n); }, 8000); // 載太久也算連不到；之後真的載到了照樣會接上
    cloudSt = 'wait';
    // 重試時網址多帶一個參數：瀏覽器把它當成新的模組重新執行一次（原本那份已經記住「SDK 載入失敗」，不會自己再試）
    import('./cloud.js?v=0a20cb2e' + (n > 1 ? '&retry=' + n : '')).then(function (c) {
      c.onUser(function (u) {
        if (n !== cloudTry) return; // 已經重試了，舊的那次不算
        clearTimeout(late);
        if (!c.isReady()) { cloudOff(n); return; }
        if (cloudSt !== 'on' && n > 1) toast('已連上雲端服務');
        cloud = c; cloudSt = 'on'; user = u; loginUi();
        var re = c.takeRedirectError(); if (re) toast('Google 登入沒有完成（' + (re.code || re.message) + '），請改用電腦或再試一次');
        if (u) { c.touchUser(); pullAll(); }
      });
    }).catch(function () { clearTimeout(late); cloudOff(n); });
  }
  connect();
  addEventListener('online', function () { if (cloudSt === 'off') connect(); });
  // 單元頁「清除這台裝置上的紀錄」（runtime/app.js wipeDevice 寫 hub_wiped_at）：重新載入，記憶體裡的考試日期才不會在下次改日期時整份寫回（b18 F6）
  addEventListener('storage', function (e) { if (e.key && e.key.replace(/^Preview_/, '') === 'hub_wiped_at' && e.newValue) location.reload(); });

  build();
  if (window.HubForest) HubForest.mount(UNITS, function (id) { enter(id, 'home'); });
  if (document.fonts && !document.fonts.check(FONT)) { document.fonts.load(FONT).then(layoutHero, layoutHero); setTimeout(layoutHero, FONT_WAIT + 30); } // 字型還沒好：到了（或等不到）才畫果凍字，只畫一次
  var mh = /^#l(\d(?:\.\d+)?)$/.exec(location.hash), mu = /^#unit-(\w+)$/.exec(location.hash);
  if (mh) { // #l<n>：直接開在第 n 層。整數層照一般捲動位置處理；小數（停在兩層中間，截圖用）定格到按頁面導覽為止
    var lz = Math.min(layers.length - 1, +mh[1]); camZ = lz * SP; goal = Math.round(lz);
    if (lz % 1) override = camZ; else { scrollTo(0, lz * vh); sy = scrollY; }
  }
  else if (mu && idx(mu[1]) > 0 && !isLocked(mu[1])) { camZ = SP; goal = 1; scrollTo(0, vh); sy = scrollY; if (window.HubForest) HubForest.open(mu[1], true); history.replaceState(null, '', location.pathname); } // 從單元回來：停在森林，那個單元已經是打開的
  else if (!RM && !scrollY) camZ = -SP * 0.6;
  requestAnimationFrame(frame);
})();
