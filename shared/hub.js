/* 首頁：石牆開場（shared/gate.js）＋以單元為主軸的前後縱深場景。進度讀各單元的本機紀錄，登入後與 Firestore 合併。
   12-16 以前的版本（果凍字 NTUVM＋潑漆）封存在 legacy/old-home-20261216/hub.old.js */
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
  var SP = 1400, P = 900, els = [], layers = [], stage = $('stage'), gBtn = null, gHint = null, gChips = null;
  function add(L, html, cls, dz, fx, fy, nx, ny, far) {
    var el = document.createElement('div');
    el.className = 'el ' + (cls || ''); el.innerHTML = html;
    stage.appendChild(el);
    var o = { el: el, z: L * SP + dz, fx: fx, fy: fy, nx: nx == null ? fx : nx, ny: ny == null ? fy : ny, far: !!far };
    el.style.zIndex = String(20000 - Math.round(o.z));
    els.push(o); return o;
  }
  var G = window.HubGate || null; // 石牆開場（shared/gate.js）；萬一沒載到，第一頁就只是一面空牆、點了照樣進森林

  // 第一頁的排版：掌印按鈕對齊 HubGate.layout() 的掌印方框（影片版照影片「蓋滿」後的位置，任何長寬比都對得上畫面）；提示字在掌印正下方；快捷鈕放在石板地上（floorY 以下、底部導覽以上）。
  // 地上放不下（手機橫放、桌機放大 200%）就改放掌印左邊，再不行放工具列和掌印之間；都要避開掌印和它正下方牆門會打開的那一塊
  function layoutGate() {
    var W = innerWidth, H = innerHeight;
    if (!gBtn || !W || !H) return; // 背景分頁或隱藏時視窗可能是 0×0，等 resize 再排
    var L = G ? G.layout() : (function (P) { return { x: P.x, y: P.y, w: P.s, h: P.s, floorY: P.floorY }; })(HubPaw.layout(W, H));
    var r = { x: L.x, y: L.y, w: L.w, h: L.h }, narrow = W < 900, ref = narrow ? 1 : Math.min(1, W / 1280, H / 820);
    var at = function (o, cx, cy) { o.fx = o.nx = (cx - W / 2) / W; o.fy = o.ny = (cy - H / 2) / H; };
    gBtn.el.style.width = r.w + 'px'; gBtn.el.style.height = r.h + 'px';
    at(gBtn, r.x + r.w / 2, r.y + r.h / 2);
    var hh = 20; at(gHint, W / 2, Math.min(r.y + r.h + 14 + hh / 2, L.floorY - hh / 2 - 4));
    // 量快捷鈕那一排（暫時拿掉 hidden；寬 ≥900 時整層乘 ref 縮小）
    var ce = gChips.el, was = ce.hidden; ce.hidden = false; ce.style.maxWidth = '';
    var nav = $('depth').getBoundingClientRect(), bottom = nav.width > nav.height ? nav.top - 8 : H - 12; // ≤900px 時頁面導覽是底部一排
    var ch = ce.offsetHeight * ref, cw = ce.offsetWidth * ref, top = $('tools').getBoundingClientRect().bottom + 8, side = r.x - 24;
    if (bottom - ch >= L.floorY + 6) at(gChips, W / 2, L.floorY + Math.max(6, Math.min(28, (bottom - L.floorY - ch) / 2)) + ch / 2);
    else if (side >= 150) { var mw = Math.min(cw, side); ce.style.maxWidth = (mw / ref) + 'px'; at(gChips, 16 + mw / 2, bottom - ch / 2); }
    else if (r.y - top >= ch + 8) at(gChips, W / 2, top + (r.y - top) / 2);
    else at(gChips, W / 2, bottom - ch / 2);
    ce.hidden = was; dirty = true;
  }

  function build() {
    els.forEach(function (o) { o.el.remove(); }); els = []; layers = [];
    var live = UNITS.filter(function (u) { return u.ready && !isLocked(u.id); }); // 首頁的快捷按鈕不能指向上鎖的單元
    var totalDue = live.reduce(function (s, u) { return s + u.sum.due; }, 0);
    var mostDue = live.slice().sort(function (a, b) { return b.sum.due - a.sum.due; })[0];
    var lastId = lastVisited(), lastU = live.filter(function (u) { return u.id === lastId; })[0] ||
      live.slice().sort(function (a, b) { return b.sum.last - a.sum.last; })[0];
    var started = lastU && lastU.sum.last;

    layers.push({ name: '首頁', tint: 'var(--u-repro)' }); // 層的主色跟著深淺色主題走（深色用亮的那組，焦點框才夠清楚，b17 F8）
    // 石牆本身是 #gate（固定在最底下、shared/gate.js 畫）；這一層只放蓋在上面的按鈕與文字，跟著鏡頭淡出、變 inert
    gBtn = add(0, '<button type="button" id="gateBtn" data-testid="gate-paw" aria-label="點一下掌印，走進森林"></button>', 'gbtn', 0, 0, 0, 0, 0);
    gBtn.noRef = true;
    gHint = add(0, '點一下掌印', 'ghint', 0, 0, 0.3, 0, 0.3);
    gHint.noRef = true;
    // 手機（≤600px）只顯示短字：.lg 那段藏起來（index.html）
    var chips = '';
    if (lastU) chips += '<button type="button" class="chip pri" data-go="' + lastU.id + '" data-open="home" style="--c:' + col(lastU.id) + '"><i></i><span>' + (started ? '繼續<span class="lg">上次</span>：' : '從這裡開始：') + esc(lastU.name) + '</span></button>';
    if (mostDue && totalDue) chips += '<button type="button" class="chip" data-go="' + mostDue.id + '" data-open="review" style="--c:' + col(mostDue.id) + '"><i></i><span>今天到期 <b>' + totalDue + '</b> 個<span class="lg">，從' + esc(mostDue.name) + '開始</span></span></button>';
    if (live[0]) chips += '<button type="button" class="chip" data-go="' + live[0].id + '" data-focus="1"><i></i><span><span class="lg">幫某個單元</span>設定考試日期</span></button>';
    if (foreign && user) chips += '<button type="button" class="chip" data-wipe="1"><i style="background:var(--bad)"></i><span><span class="lg">這台裝置上是</span>別人的紀錄：清除<span class="lg">並改用 ' + esc(user.displayName || '我的帳號') + '</span></span></button>';
    gChips = add(0, chips, 'gchips', 0, 0, 0.4, 0, 0.4);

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
    active = -1; layoutGate(); setPlaying(G && G.state === 'playing');
  }

  // ---------- 鏡頭：只沿 z；只動 transform／opacity，沒動就整格跳過 ----------
  // goal＝現在該停在哪一層；navTo＝導覽正在前往的層（到了就執行 navThen）。視窗大小變了照 goal 把捲動位置對回去（b17 F6）
  var camZ = 0, override = null, active = -1, lastZ = NaN, dirty = true, goal = 0, navTo = null, navThen = null, away = false;
  // 視窗大小與捲動位置：事件來時記下，frame() 不每格去讀。森林的動畫每格都讓樣式變髒，這時讀 scrollY／innerWidth 會逼瀏覽器先算一次樣式，
  // 之後森林跟著游標寫樣式又要再算一次（b17 F16：每格兩次）。scroll／resize 事件在同一格的 requestAnimationFrame 之前送到，不會晚一格
  var vw = innerWidth, vh = innerHeight, sy = scrollY, lastRef = NaN;
  addEventListener('scroll', function () { sy = scrollY; }, { passive: true });
  function frame() {
    var narrow = vw < 900;
    var tgt = override != null ? override : sy / Math.max(1, vh) * SP;
    camZ += (tgt - camZ) * (RM ? 1 : 0.14);
    if (Math.abs(tgt - camZ) < 0.5) camZ = tgt;
    if (camZ === lastZ && !dirty) { requestAnimationFrame(frame); return; }
    lastZ = camZ; dirty = false;
    // 離開石牆一半後森林慢慢清楚；到了最後一層（進度與考試日期）森林退到後面變淡
    if (window.HubForest) HubForest.view(Math.max(0, Math.min(1, (camZ - SP * 0.45) / (SP * 0.5))) * (1 - 0.7 * Math.max(0, Math.min(1, (camZ - SP * 1.25) / (SP * 0.5)))));
    // 直向平板／手機不縮小，保證按鈕與輸入框在作答距離時仍 ≥ 44px
    var W = vw, H = vh, ref = narrow ? 1 : Math.min(1, W / 1280, H / 820);
    if (ref !== lastRef) { lastRef = ref; document.documentElement.style.setProperty('--ref', ref.toFixed(4)); } // 觸控時按鈕與輸入框的最小高度除以它，縮完仍 ≥44px（index.html --tr；b20 N1）
    for (var i = 0; i < els.length; i++) {
      var o = els[i], d = o.z - camZ;
      var op = d < 0 ? Math.max(0, 1 + d / (P * 0.45))
        : Math.max(0, Math.min(1, o.far ? 1 - (d - SP * 0.6) / (SP * 1.1) : 1 - (d - SP * 0.2) / (SP * 0.5)));
      var show = op > 0 && d > -P * 0.85 && d < SP * 2.2; // 完全透明的也拿掉（display:none）：看不到的東西不能被 Tab 到（b17 F7）
      if (o.shown !== show) { o.el.hidden = !show; o.shown = show; }
      if (!show) continue;
      var s = P / (P + d), fx = narrow ? o.nx : o.fx;
      var x = fx * W * s, y = (narrow ? o.ny : o.fy) * H * s;
      o.el.style.transform = 'translate3d(-50%,-50%,0) translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px) scale(' + (s * (o.noRef ? 1 : ref)).toFixed(4) + ')';
      o.el.style.opacity = op.toFixed(3);
      var pe = Math.abs(d) < SP * 0.45 && op > 0.5 ? 'auto' : 'none';
      if (o.pe !== pe) { o.el.style.pointerEvents = pe; o.el.inert = pe === 'none' || (playing && (o === gHint || o === gChips)); o.pe = pe; } // 還在淡入淡出、不是目前這一層的內容：不能點，也不能用鍵盤聚焦
    }
    var a = Math.max(0, Math.min(layers.length - 1, Math.round(camZ / SP)));
    if (a !== active) {
      active = a; document.documentElement.style.setProperty('--tint', layers[a].tint);
      document.documentElement.classList.toggle('on-gate', a === 0); // 牆上的 HUD 用深色底（index.html .on-gate）
      document.querySelectorAll('#depth button').forEach(function (b) { b.setAttribute('aria-current', String(+b.dataset.l === a)); });
    }
    $('brand').style.opacity = camZ < SP * 0.4 ? 0 : 1; // 頁面導覽一直看得到：現在只能靠它（或點第一頁）換層
    // 石牆只屬於第一頁，往森林走就淡掉（約 0.55 層就完全不見，影片這時暫停）；走回來時先把上次點亮的掌印收回閒置
    var gk = Math.max(0, Math.min(1, 1 - camZ / (SP * 0.55)));
    if (camZ > SP * 0.5) away = true;
    if (G) { if (gk > 0 && G.state === 'white') G.reset(); G.show(gk); }
    if (override == null && camZ === tgt) { // 鏡頭停好了（放在最後：這一層的內容這時已經可以操作）
      if (navTo == null) goal = Math.round(camZ / SP); // 不是導覽造成的（重新整理、上一頁回來時瀏覽器還原捲動位置）：照實際位置認定
      else if (Math.abs(camZ - navTo * SP) < SP * 0.02) { navTo = null; var then = navThen; navThen = null; if (then) then(); }
      if (camZ === 0 && away) { away = false; if (G && G.state !== 'playing') G.reset(); } // 從別層回到石牆：掌印回到閒置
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
  addEventListener('touchmove', function (e) { if (!(e.target.closest && e.target.closest('.sched,.f-menu,.gchips'))) e.preventDefault(); }, { passive: false }); // iOS 不一定理 overflow:hidden，觸控滑動也擋掉（森林自己的縮放拖曳、手機上快捷鈕那一排左右滑照常）
  // 方向鍵、PageUp/Down、Home/End 不換層：html 設了 overflow:hidden，瀏覽器本來就不會用鍵盤捲動，不需要另外攔
  // ---------- 第一頁點一下：掌印注色、點火 → 牆裂開 → 全白 → 直接落在森林，白光退去時鏡頭往前推一點 ----------
  var playing = false, playId = 0;
  function setPlaying(on) { // 播放中提示字與快捷鈕淡掉、不能點也不能 Tab 到
    playing = !!on; document.documentElement.classList.toggle('gate-playing', playing);
    [gHint, gChips].forEach(function (o) { if (o) o.el.inert = playing || o.pe === 'none'; });
  }
  function startGate(x, y) {
    var id = ++playId; setPlaying(true);
    G.play(x, y, function () { if (id === playId) arrive(); });
  }
  // 全白的那一刻：白幕先蓋滿，鏡頭瞬間換到森林（不滑），下一格白幕慢慢退、森林從放大 1.28 倍推回原位
  function arrive() {
    var fl = $('flash'), fo = $('forest');
    fl.style.transition = 'none'; fl.style.opacity = '1';
    override = null; navTo = null; navThen = null;
    camZ = SP; goal = 1; scrollTo(0, vh); sy = scrollY; dirty = true; away = true;
    if (window.HubForest) HubForest.view(1);
    if (G) G.show(0);
    setPlaying(false);
    if (fo && !RM) { fo.classList.remove('push'); void fo.offsetWidth; fo.classList.add('push'); clearTimeout(arrive.t); arrive.t = setTimeout(function () { fo.classList.remove('push'); }, 1700); }
    requestAnimationFrame(function () { requestAnimationFrame(function () {
      fl.style.transition = 'opacity 1.1s cubic-bezier(.2,.7,.3,1)'; fl.style.opacity = '0';
    }); });
  }
  function cancelGate() { // 播放中按了頁面導覽：不換到森林、白幕不留著，掌印回到閒置
    if (!playing && !(G && G.state === 'playing')) return;
    playId++;
    if (G) { G.skip(); G.reset(); }
    var fl = $('flash'); fl.style.transition = 'none'; fl.style.opacity = '0';
    setPlaying(false);
  }
  document.addEventListener('click', function (e) {
    if (G && G.state === 'playing') { if (!(e.target.closest && e.target.closest('.hud'))) G.skip(); return; } // 播放中再點一下（除了 HUD）＝跳過
    if (e.button || camZ > SP * 0.25 || override != null || navTo != null) return;
    if (getSelection && !getSelection().isCollapsed) return; // 拖曳選字放開不算點擊
    var paw = e.target.closest && e.target.closest('#gateBtn');
    if (!paw && e.target.closest && e.target.closest('button,a,input,select,label,.hud,#forest,dialog,.sched')) return; // 按鈕照常做自己的事
    if (RM || !G || G.state !== 'idle') { if (RM || !G) jump(1); return; } // 減少動態：照舊直接換到森林，不閃白
    var x = e.clientX, y = e.clientY;
    if (paw && !e.detail) { var r = G.rect(); x = r.x + r.w / 2; y = r.y + r.h / 2; } // 鍵盤按的（detail 0）：從掌印中心開始
    startGate(x, y);
  });
  // 播放中 Esc／Enter／空白鍵＝跳過
  document.addEventListener('keydown', function (e) {
    if (!(G && G.state === 'playing') || !/^(Escape|Enter| )$/.test(e.key)) return;
    e.preventDefault(); G.skip();
  });
  // 換層（頁面導覽、首頁的快捷鈕）。第一頁開場還在播就先取消，以這次為準（b17 F1、F5）；then 等鏡頭到了那一層才執行
  function jump(i, then) {
    cancelGate(); override = null;
    goal = navTo = i; navThen = then || null; dirty = true;
    scrollTo({ top: i * vh, behavior: RM ? 'auto' : 'smooth' });
  }
  var idx = function (id) { return UNITS.findIndex(function (u) { return u.id === id; }) + 1; };

  // 視窗大小變了（旋轉、拖視窗、縮放）：捲動位置馬上對回目前這一層，才不會停在兩層中間（b17 F6）；第一頁的排版等停手再重排
  var rt; addEventListener('resize', function () { vw = innerWidth; vh = innerHeight; if (override == null) scrollTo(0, goal * vh); sy = scrollY; dirty = true; layoutGate(); clearTimeout(rt); rt = setTimeout(layoutGate, 150); });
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
  addEventListener('pageshow', function (e) { if (e.persisted) { cancelGate(); $('curtain').classList.remove('on'); $('flash').style.opacity = '0'; override = null; dirty = true; } });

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

  if (G) try { G.onlayout = function () { layoutGate(); }; G.mount($('gate')); } catch (e) { G = null; } // 開場壞了也不能拖垮首頁：沒有 G 時點第一頁直接換到森林
  build();
  if (window.HubForest) HubForest.mount(UNITS, function (id) { enter(id, 'home'); });
  var mh = /^#l(\d(?:\.\d+)?)$/.exec(location.hash), mu = /^#unit-(\w+)$/.exec(location.hash);
  if (mh) { // #l<n>：直接開在第 n 層。整數層照一般捲動位置處理；小數（停在兩層中間，截圖用）定格到按頁面導覽為止
    var lz = Math.min(layers.length - 1, +mh[1]); camZ = lz * SP; goal = Math.round(lz);
    if (lz % 1) override = camZ; else { scrollTo(0, lz * vh); sy = scrollY; }
  }
  else if (mu && idx(mu[1]) > 0 && !isLocked(mu[1])) { camZ = SP; goal = 1; scrollTo(0, vh); sy = scrollY; if (window.HubForest) HubForest.open(mu[1], true); history.replaceState(null, '', location.pathname); } // 從單元回來：停在森林，那個單元已經是打開的
  requestAnimationFrame(frame);
})();
