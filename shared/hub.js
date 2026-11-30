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
    for (var i = 40; i >= 1; i--) { var t = i / 40; c.globalAlpha = 0.025 + 0.045 * (1 - t); c.fillText(text, bx + dx * t, by + dy * t); } // 厚度淡一點：透得到後面
    var off = document.createElement('canvas'); off.width = cv.width; off.height = cv.height;
    var o = off.getContext('2d'); o.scale(dpr, dpr); o.font = font;
    var face = o.createLinearGradient(-offsetX, 0, spanW - offsetX, 0);
    face.addColorStop(0, '#b9f6ec'); face.addColorStop(0.35, '#5cc9bd'); face.addColorStop(0.65, '#9fb0f2'); face.addColorStop(1, '#f5b8cb');
    o.globalAlpha = 0.52; o.fillStyle = face; o.fillText(text, bx, by); // 表面半透明
    o.globalAlpha = 1; o.globalCompositeOperation = 'source-atop';
    // 果凍的內緣亮邊：沿字的邊緣往內透光
    o.save(); o.lineJoin = 'round'; o.shadowColor = 'rgba(255,255,255,.7)'; o.shadowBlur = px * 0.09; o.lineWidth = px * 0.05; o.strokeStyle = 'rgba(255,255,255,.4)'; o.strokeText(text, bx, by); o.restore();
    var shade = o.createLinearGradient(0, by - px * 0.72, 0, by);
    shade.addColorStop(0, 'rgba(255,255,255,.75)'); shade.addColorStop(0.28, 'rgba(255,255,255,.12)'); shade.addColorStop(0.7, 'rgba(255,255,255,0)'); shade.addColorStop(1, 'rgba(6,70,66,.28)');
    o.fillStyle = shade; o.fillRect(0, 0, W, H);
    var spec = o.createRadialGradient(W * 0.28, by - px * 0.62, 0, W * 0.28, by - px * 0.62, px * 0.5);
    spec.addColorStop(0, 'rgba(255,255,255,.7)'); spec.addColorStop(1, 'rgba(255,255,255,0)');
    o.fillStyle = spec; o.fillRect(0, 0, W, H);
    // 光穿過果凍在底部聚成的亮帶（焦散），和一道銳利的小高光
    var cau = o.createRadialGradient(W * 0.62, by - px * 0.1, 0, W * 0.62, by - px * 0.1, px * 0.55);
    cau.addColorStop(0, 'rgba(225,255,248,.55)'); cau.addColorStop(1, 'rgba(225,255,248,0)');
    o.fillStyle = cau; o.fillRect(0, 0, W, H);
    o.save(); o.translate(W * 0.2, by - px * 0.6); o.rotate(-0.35); o.scale(1, 0.28);
    var gl = o.createRadialGradient(0, 0, 0, 0, 0, px * 0.16); gl.addColorStop(0, 'rgba(255,255,255,.95)'); gl.addColorStop(1, 'rgba(255,255,255,0)');
    o.fillStyle = gl; o.fillRect(-px * 0.2, -px * 0.2, px * 0.4, px * 0.4); o.restore();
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
    var px = narrow ? Math.min(W * 0.7 / wN, H * 0.25) : Math.min((W * 0.76 - gap) / (wN + wV), H * 0.5); // 使用者：小一點
    var a = drawJelly(hero[0].cv, 'NTU', px, 0, (wN + wV) * px + gap), b = drawJelly(hero[1].cv, 'VM', px, wN * px + gap, (wN + wV) * px + gap);
    // 字形中心比 canvas 中心高約 0.18 字高；把字放在第一頁上方空間的正中間（下面是按鈕區）
    var lift = 0.18 * px / H;
    if (narrow) { hero[0].o.nx = 0; hero[0].o.ny = -0.155 + lift; hero[1].o.nx = 0; hero[1].o.ny = -0.155 + lift + px * 1.0 / H; }
    else {
      var total = a.w + b.w + gap - px * 0.16;
      hero[0].o.fx = (-total / 2 + a.w / 2) / W; hero[1].o.fx = (total / 2 - b.w / 2) / W;
      hero[0].o.fy = hero[1].o.fy = -0.08 + lift;
    }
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
    add(0, '<h1>想做什麼？點一下就開始</h1><div class="chips">' + chips + '</div><div class="down">往下滑，走進森林找單元 ↓</div>',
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
    if (e.altKey || e.ctrlKey || e.metaKey || e.target.closest && e.target.closest('input,textarea,select,[contenteditable],.sched,.f-menu')) return; // 進度面板裡的方向鍵留給面板自己捲
    if (e.key === 'PageDown' || e.key === 'ArrowDown') { e.preventDefault(); page(1); }
    else if (e.key === 'PageUp' || e.key === 'ArrowUp') { e.preventDefault(); page(-1); }
    else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); jump(e.key === 'Home' ? 0 : layers.length - 1); }
  });
  function jump(i, then) { scrollTo({ top: i * innerHeight, behavior: RM ? 'auto' : 'smooth' }); if (then) setTimeout(then, RM ? 0 : 900); }
  var idx = function (id) { return UNITS.findIndex(function (u) { return u.id === id; }) + 1; };

  addEventListener('pointermove', function (e) {
    if (RM) return;
    if (camZ > SP * 0.5) return;
    var rx = 6 - (e.clientY / innerHeight - 0.5) * 12, ry = (e.clientX / innerWidth - 0.5) * 16;
    document.querySelectorAll('.jwrap canvas').forEach(function (j) { j.style.setProperty('--rx', rx + 'deg'); j.style.setProperty('--ry', ry + 'deg'); });
  });
  var rt, lastW = innerWidth; addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(function () { if (innerWidth !== lastW || innerWidth >= 900 || !heroDrawn) { lastW = innerWidth; layoutHero(); } dirty = true; }, 150); }); // iOS 網址列收合只改高度，不重畫果凍字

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
