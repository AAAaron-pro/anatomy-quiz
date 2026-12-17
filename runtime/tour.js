/* 單元首次使用導覽：第一次進任一單元先看「基本功能」再看「這個單元的工具」；之後第一次進其他單元只看那個單元的工具。
   傳統 script（不是 module），在 runtime/app.js 之後載入；資料讀 window.VR_DATA，操作 App 只透過網址 hash 與 window.VR。
   看過的紀錄只存在這台裝置（localStorage hub_tour，預覽版 Preview_hub_tour），不進雲端同步；「清除這台裝置上的紀錄」會一起清掉（hub_ 開頭）。 */
(function () {
  'use strict';
  var D = window.VR_DATA, UID = document.documentElement.dataset.unit;
  if (!D || !UID) return;
  if (window.hubLocked && window.hubLocked(UID)) return; // 校正中的單元整頁被換掉，沒有東西可以導覽
  var META = D.meta || {}, FIGS = D.figs || {}, U = D.units || {}, QUIZ = D.quiz || [], TABLES = D.tables || [];
  var PFX = /\/preview\//.test(location.pathname) ? 'Preview_' : ''; // 同 shared/notes-store.js
  var KEY = PFX + 'hub_tour';
  var PHONE = window.matchMedia('(max-width:640px)'), WIDE = window.matchMedia('(min-width:1024px)');
  var REDUCE = window.matchMedia('(prefers-reduced-motion: reduce)');
  var NAMES = { bone: '骨骼', repro: '生殖', avian: '禽類', neuro: '神經', muscle: '肌肉' };
  var NAME = NAMES[UID] || String(META.title || '這個').replace(/^獸醫/, '').replace(/解剖圖譜$|圖譜$/, '') || '這個';

  // ---------- 紀錄 ----------
  // 讀不到（localStorage 不能用）回傳 null：不自動開導覽、也不報錯
  function load() {
    var raw;
    try { raw = localStorage.getItem(KEY); } catch (e) { return null; }
    var o = null;
    try { o = raw ? JSON.parse(raw) : null; } catch (e) { o = null; }
    if (!o || typeof o !== 'object' || o.v !== 1) o = { v: 1 };
    if (!o.units || typeof o.units !== 'object' || Array.isArray(o.units)) o.units = {};
    return o;
  }
  function mark(parts) {
    var o = load(); if (!o) return;
    var now = Date.now();
    if (parts.base) o.base = now;
    if (parts.unit) o.units[UID] = now;
    try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) {}
  }

  // ---------- 資料 ----------
  var FIG_ORDER = [];
  (D.tree || []).forEach(function (sx) { (sx.branches || []).forEach(function (br) { (br.figs || []).forEach(function (f) { FIG_ORDER.push(f); }); }); });
  var START_FIG = FIGS[META.startFig] ? META.startFig : (FIG_ORDER.filter(function (f) { return FIGS[f]; })[0] || Object.keys(FIGS)[0]);
  // 起始圖的第一個視角裡，第一個有說明內容的構造（第 3 步要讓說明面板出現）
  function firstMark() {
    var f = FIGS[START_FIG], v = f && f.views && f.views[0];
    if (!v) return null;
    var ok = (v.marks || []).filter(function (m) { var u = U[m.u]; return u && u.content && !u.generic && u.tier !== 'ref'; })[0] || (v.marks || [])[0];
    return ok ? { view: v.id, u: ok.u } : { view: v.id, u: null };
  }
  var FM = firstMark();
  var ATLAS = 'atlas/' + START_FIG + (FM ? '/' + FM.view : '');
  var HAS_PAPER = !META.spot && QUIZ.some(function (q) { return /^\d{4}\b/.test(q.examRef || ''); });
  var HAS_SA = QUIZ.some(function (q) { return q.type === 'sa' || q.type === 'essay'; });
  var DRILL = META.spot ? 'spot' : 'quiz';
  var hasPaperOpt = function () { return !!document.querySelector('#spScope option[value="paper"]'); };
  var oselOf = function (id) { return function () { var s = document.getElementById(id); return s && s.closest('.osel'); }; };

  // ---------- 步驟 ----------
  // 每一步：hash（換到哪一頁，null＝留在原頁）、targets（依序試，取第一個看得見的；函式回傳元素或元素陣列＝框住整組）、title、text（字串或函式）
  var BASE = [
    { id: 'pages', targets: ['nav.pages', '.mtabs'], title: '每一頁做什麼',
      text: function () {
        if (!PHONE.matches) return '上面這排是這個單元的各頁：圖譜看講義圖、構造讀說明，刷題和複習用來考自己，錯題收你答錯的。';
        var more = !META.noSp ? '跨物種大表' : TABLES.length ? '對照表' : '';
        return '下面這排是主要的頁：總覽、複習、速查、刷題、圖譜。答錯的構造列在總覽的「弱點」' + (more ? '，' + more + '在「速查」頁。' : '。');
      } },
    { id: 'atlas', hash: 'atlas/' + START_FIG, targets: ['#plateWrap'], title: '圖譜：點圖上的字',
      text: '講義圖上框起來的字都可以點。點一下，就會出現這個構造的說明。' },
    { id: 'ins', hash: FM && FM.u ? ATLAS + '/' + FM.u : ATLAS, targets: ['#ins'], title: '說明面板',
      text: '這裡是剛點的構造：功能、考點、和其他構造的關係。中文先蓋住，點一下才翻開；右上角可以把它加進筆記卡。' },
    { id: 'cover', hash: ATLAS, targets: ['.seg[aria-label="圖版模式"]'], title: '遮字自測',
      text: '切到「遮字自測」，圖上的字全部蓋住。先在心裡回答，再點開對答案。' },
    { id: 'tools', hash: ATLAS, targets: ['.stage-tools'], title: '放大與收藏',
      text: function () {
        return PHONE.matches ? '圖太小就用兩指捏合放大。常看的圖按星號收藏，之後在目錄的「收藏圖譜」找得到；最右邊的鈕讓圖佔滿畫面。'
          : '圖太小就用這裡放大，或按「放大版面」讓圖佔滿畫面。常看的圖按「收藏」，之後在目錄的「收藏圖譜」找得到。';
      } },
    { id: 'rail', hash: ATLAS, targets: ['#rail', '#railBtn'], title: '目錄與搜尋',
      text: function () {
        if (PHONE.matches) return '左上角的目錄鈕打開目錄換圖，也能切到「構造索引」找名字。要搜尋構造，到下面的「速查」。';
        return (WIDE.matches ? '左邊的目錄用來換圖' : '左上角的目錄鈕打開目錄換圖') + '，也能切到「構造索引」直接找名字。上面的搜尋框打英文或中文都可以。';
      } },
    { id: 'review', hash: 'review', targets: ['#work .card-stage .answer', '#work .empty', '#work .work-head'], title: '複習',
      text: '學過的構造會排進每天的複習，到期就在圖上考你。翻面後自己按「忘了」到「很熟」，系統會安排下次什麼時候再考。' },
    { id: 'drill', hash: DRILL, targets: ['#work .tseg'], title: '刷題',
      text: '可以慢慢刷，也可以開 10 分鐘、30 分鐘的計時測驗。答錯的會進「錯題」，要在兩次不同的練習都答對才會消掉。' },
    { id: 'top', targets: [function () { return ['.notes-link', '#syncBtn', '#setBtn'].map(function (s) { return document.querySelector(s); }).filter(visible); }, '#setBtn'], title: '筆記、同步、設定',
      text: '鉛筆是筆記區；中間是同步狀態，到首頁用 Google 登入後紀錄會跨裝置同步。齒輪是設定，裡面的「使用導覽」可以重看這份導覽。' }
  ];

  // 單元專屬：可用與否看 meta 旗標與資料（when），每個單元挑哪幾步、什麼順序看 PLAN；沒列在 PLAN 的新單元＝可用的前 4 步
  var FEATURES = {
    spotQuiz: { when: function () { return !!META.spot; }, hash: 'spot', targets: ['#work .wh-opts', '#work .work-head'], title: '刷題＝看圖指認',
      text: function () { return NAME + '的考法像跑台：圖上標出一個位置，你說出名稱。題型可選填空、4 選 1 或 6 選 1。'; } },
    spotScope: { when: function () { return !!META.spot; }, hash: 'spot', targets: [oselOf('spScope'), '#work .wh-opts'], title: '整張圖、填圖卷',
      text: function () {
        return '「出題」改成「整張圖」，就一張圖從頭考到尾，順序可選由上而下、順時針或逆時針' + (hasPaperOpt() ? '；「填圖卷」是整張寫完再交卷。' : '。');
      } },
    spx: { when: function () { return !META.noSp; }, hash: 'sp', targets: ['#spxWrap thead', '#spxWrap', '#work .work-head'], title: '跨物種大表',
      text: {
        bone: '犬、貓、牛、馬、豬、人，同一塊骨頭哪裡不一樣，一張表看完。●＝有、◐＝部分或較小、○＝沒有。',
        repro: '公畜、母畜各六種動物並排比較。●＝有、◐＝部分或較小、○＝沒有；可以把差異大的排前面，或切到「遮住自測」。',
        avian: '雞、鴨鵝、鴿、鸚鵡、猛禽互相比較，最右邊再和哺乳類對照，鳥類特有的地方一眼看到。',
        '*': '同一個構造在不同動物哪裡不一樣，一張表看完。●＝有、◐＝部分或較小、○＝沒有。'
      } },
    spotToo: { when: function () { return !!META.spotToo && !META.spot; }, hash: 'spot', targets: [oselOf('spScope'), '#work .wh-opts'], title: '看圖指認與填圖卷',
      text: function () {
        var paper = hasPaperOpt();
        if (UID === 'muscle') return '除了文字題，還能「看圖指認」：圖上標一個位置，你寫出名稱。' + (paper ? '考古常考填圖，「出題」選「填圖卷」就能整張寫完再交。' : '');
        return NAME + '多了「看圖指認」：圖上標一個位置，你寫出名稱。' + (paper ? '「出題」選「填圖卷」，就像考卷一樣整張寫完再交。' : '');
      } },
    path: { when: function () { return !!D.practice; }, hash: 'path', targets: ['#work .pr-tabs', '#work .work-head'], title: '路徑・支配',
      text: function () {
        return NAME + '專屬的練習：把傳導路徑排出順序、路徑填空、神經和支配對象配對' + (D.practice.cn ? '，還有十二對腦神經總整理。' : '。');
      } },
    tables: { when: function () { return TABLES.length > 0; }, hash: 'tables', targets: [function () { var b = document.querySelector('#work [data-tbhide]'); return b && b.closest('.tb-hides,.rowline'); }, '#work .work-head'], title: '對照表',
      text: {
        neuro: '腦神經、顱孔這類要整張背的表都在這裡。選一欄遮住，自己想過再點格子對答案。',
        muscle: '各群肌肉的起點、止點、支配神經和作用整理成表，可以選一欄遮住考自己。',
        '*': '要整張背的表都在這裡。選一欄遮住，自己想過再點格子對答案。'
      } },
    facts: { when: function () { return !!META.noSp; }, hash: 'unit', targets: [function () {
      var t = META.factsTitle || '重點整理';
      var h = [].slice.call(document.querySelectorAll('#work .unit-grid section > h2')).filter(function (x) { return x.textContent.trim() === t; })[0];
      return h && h.parentNode;
    }, '#work .unit-grid'], title: META.factsTitle || '重點整理',
      text: {
        neuro: '神經不比較物種，構造頁改成列出每個構造的位置、連到哪裡、負責什麼。',
        muscle: '每條肌肉的構造頁都列出起點、止點、支配神經和作用。',
        '*': '構造頁列出每個構造的「' + (META.factsTitle || '重點整理') + '」。'
      } },
    paper: { when: function () { return HAS_PAPER; }, hash: 'quiz', targets: ['#work [data-tmode="paper"]', '#work .tseg'], title: '整份考古題',
      text: function () {
        if (PHONE.matches) return '除了隨機刷題，也能按「考古卷」照年份做整份考古卷。' + (HAS_SA ? '手機只出選擇和填空，問答題請用平板或電腦寫。' : '');
        return '除了隨機刷題，也能照年份做整份考古卷。' + (HAS_SA ? '問答題寫完後，對照關鍵點自己打勾評分。' : '');
      } },
    xsum: { when: function () { return !!META.examSummary && !META.spot; }, hash: 'quiz', targets: ['#work .xsum', '#work .qstem', '#work .work-body'], title: '考古整理',
      text: '每題答完，下方的「考古重點整理」會指出這題對應哪一條；按「看整份整理」可以讀全部。' }
  };
  var PLAN = { bone: ['spotQuiz', 'spotScope', 'spx'], repro: ['spx', 'paper', 'xsum'], avian: ['spx', 'paper', 'xsum'], neuro: ['spotToo', 'path', 'tables', 'facts'], muscle: ['spotToo', 'tables', 'facts', 'paper'] };
  var ORDER = ['spotQuiz', 'spotScope', 'spx', 'spotToo', 'path', 'tables', 'facts', 'paper', 'xsum'];
  function unitSteps() {
    var ids = (PLAN[UID] || ORDER).filter(function (id) { return FEATURES[id] && FEATURES[id].when(); });
    if (!PLAN[UID]) ids = ids.slice(0, 4);
    return ids.map(function (id) { var f = FEATURES[id], o = { id: id }; Object.keys(f).forEach(function (k) { o[k] = f[k]; }); return o; });
  }
  function textOf(st) {
    var t = st.text;
    if (typeof t === 'function') return t();
    if (t && typeof t === 'object') return t[UID] || t['*'] || '';
    return t || '';
  }

  // ---------- 找目標 ----------
  function visible(el) {
    if (!el || !el.getClientRects || !el.getClientRects().length || el.closest('[hidden]')) return false;
    var r = el.getBoundingClientRect(), cs = getComputedStyle(el);
    if (r.width < 2 || r.height < 2 || cs.visibility === 'hidden' || +cs.opacity === 0) return false;
    return r.right > 0 && r.left < window.innerWidth; // 抽屜關著時移到畫面外（目錄、說明面板），不算看得見
  }
  function find(st) {
    var ts = st.targets || [];
    for (var i = 0; i < ts.length; i++) {
      var t = ts[i], el = typeof t === 'function' ? t() : document.querySelector(t);
      if (Array.isArray(el)) { if (el.length) return el; continue; }
      if (visible(el)) return [el];
    }
    return null;
  }
  function rectOf(els) {
    var r = null;
    els.forEach(function (el) {
      var b = el.getBoundingClientRect();
      r = r ? { left: Math.min(r.left, b.left), top: Math.min(r.top, b.top), right: Math.max(r.right, b.right), bottom: Math.max(r.bottom, b.bottom) } : { left: b.left, top: b.top, right: b.right, bottom: b.bottom };
    });
    return r;
  }
  function fixedUp(el) { for (var e = el; e && e !== document.body; e = e.parentElement) { var p = getComputedStyle(e).position; if (p === 'fixed' || p === 'sticky') return true; } return false; }

  // ---------- 畫面 ----------
  var S = null; // 進行中的導覽：{steps, i, parts, back, focus, layer, card, ring, els, seq}
  var M = 8; // 卡片和視窗邊、和框的距離
  function tabH() { var t = document.querySelector('.mtabs'); return t && visible(t) ? t.getBoundingClientRect().height : 0; }

  function build() {
    var layer = document.createElement('div');
    layer.className = 'tour'; layer.id = 'tour';
    layer.innerHTML = '<div class="tour-mask" aria-hidden="true"></div><div class="tour-mask" aria-hidden="true"></div><div class="tour-mask" aria-hidden="true"></div><div class="tour-mask" aria-hidden="true"></div><div class="tour-ring" aria-hidden="true"></div><div class="tour-card" role="dialog" aria-modal="true" aria-labelledby="tourTitle" aria-describedby="tourBody">' +
      '<p class="tour-step" id="tourStep"></p><h2 class="tour-title" id="tourTitle"></h2><p class="tour-body" id="tourBody"></p><div class="tour-acts"></div></div>';
    document.body.appendChild(layer);
    return layer;
  }
  function label(st) {
    if (st.welcome) return '使用導覽';
    var same = S.steps.filter(function (x) { return x.part === st.part; });
    return (st.part === 'base' ? '基本功能' : NAME + '單元的工具') + ' ' + (same.indexOf(st) + 1) + ' / ' + same.length;
  }
  function fill(st) {
    var c = S.card, last = S.i === S.steps.length - 1, first = S.i === 0;
    c.querySelector('.tour-step').textContent = label(st);
    c.querySelector('.tour-title').textContent = st.title;
    c.querySelector('.tour-body').textContent = textOf(st);
    c.dataset.step = st.welcome ? 'welcome' : st.part + ':' + st.id;
    c.querySelector('.tour-acts').innerHTML = st.welcome
      ? '<span class="tour-gap"></span><button type="button" class="btn ghost" data-tour-act="skip">先不用</button><button type="button" class="btn" data-tour-act="next">開始</button>'
      : '<button type="button" class="tour-skip" data-tour-act="skip">跳過導覽</button><span class="tour-gap"></span>' +
        '<button type="button" class="btn ghost" data-tour-act="prev"' + (first || (S.steps[S.i - 1] || {}).welcome ? ' disabled' : '') + '>上一步</button>' +
        '<button type="button" class="btn" data-tour-act="next">' + (last ? '完成' : '下一步') + '</button>';
  }
  function primary() { return S && S.card.querySelector('[data-tour-act="next"]'); }

  // 把目標捲進看得見的地方（只在換步時做，捲動事件只重新量位置）
  function reveal() {
    if (!S || !S.els) return;
    var el = S.els[0];
    if (fixedUp(el) && S.els.length === 1) return;
    var r = rectOf(S.els), vh = window.innerHeight, h = r.bottom - r.top;
    try { el.scrollIntoView({ block: h > vh * 0.5 ? 'start' : 'center', inline: 'nearest', behavior: 'instant' }); } catch (e) { el.scrollIntoView(); }
  }
  // 手機：卡片停靠上方或下方；目標被卡片擋到時把整頁捲開
  function phoneNudge() {
    if (!S || !S.els || !PHONE.matches || fixedUp(S.els[0])) return;
    var r = rectOf(S.els), vh = window.innerHeight, ch = S.card.offsetHeight, bottom = vh - tabH() - M;
    var dockBottom = (r.top + r.bottom) / 2 < vh / 2;
    if (dockBottom && r.bottom > bottom - ch - M && r.bottom - r.top < bottom - ch - 3 * M) window.scrollBy(0, r.bottom - (bottom - ch - M) + 4);
  }
  function place() {
    if (!S) return;
    var ring = S.ring, card = S.card, vw = document.documentElement.clientWidth, vh = window.innerHeight;
    var cw = card.offsetWidth, ch = card.offsetHeight, x, y, where;
    var els = S.els && S.els.filter(function (e) { return e.isConnected; });
    // 目標整個被換掉（雲端同步收到資料後 VR.render() 重畫整頁）：重新找一次；找到了就照常框，找不到才退回置中
    if (S.els && S.els.length && !els.length && !S.steps[S.i].welcome) {
      S.els = find(S.steps[S.i]); els = S.els || [];
      S.card.dataset.target = S.els ? '1' : '0';
    }
    if (!els || !els.length || S.steps[S.i].welcome) {
      ring.hidden = true; S.masks.forEach(function (m) { m.hidden = true; }); S.layer.classList.add('tour-dim');
      x = (vw - cw) / 2; y = Math.max(M, (vh - tabH() - ch) / 2); where = 'center';
      card.style.left = Math.round(x) + 'px'; card.style.top = Math.round(y) + 'px'; card.dataset.place = where;
      return;
    }
    S.layer.classList.remove('tour-dim'); ring.hidden = false; S.masks.forEach(function (m) { m.hidden = false; });
    var r = rectOf(els), P = 4;
    // 框：目標往外 4px，夾在視窗內（太大的目標只框看得到的部分）
    var R = { left: Math.max(2, r.left - P), top: Math.max(2, r.top - P), right: Math.min(vw - 2, r.right + P), bottom: Math.min(vh - 2, r.bottom + P) };
    if (R.bottom - R.top < 8) R.bottom = R.top + 8;
    var top0 = M, bot0 = vh - M - (els[0].closest('.mtabs') ? 0 : tabH());
    var hit = function (cx, cy) { return !(cx + cw <= R.left || cx >= R.right || cy + ch <= R.top || cy >= R.bottom); };
    var clampX = function (v) { return Math.max(M, Math.min(vw - cw - M, v)); };
    if (PHONE.matches) {
      x = (vw - cw) / 2;
      var yb = bot0 - ch, yt = top0, first = (R.top + R.bottom) / 2 < vh / 2 ? [yb, 'bottom'] : [yt, 'top'], second = first[1] === 'bottom' ? [yt, 'top'] : [yb, 'bottom'];
      if (!hit(x, first[0])) { y = first[0]; where = first[1]; }
      else if (!hit(x, second[0])) { y = second[0]; where = second[1]; }
      else { // 目標比剩下的空間大：只框卡片另一邊看得到的部分
        y = first[0]; where = first[1] + '-trim';
        if (where === 'bottom-trim') R.bottom = Math.max(R.top + 24, y - M); else R.top = Math.min(R.bottom - 24, y + ch + M);
      }
    } else {
      var cands = [
        ['bottom', clampX(R.left), R.bottom + M],
        ['top', clampX(R.left), R.top - M - ch],
        ['right', R.right + M, Math.max(top0, Math.min(bot0 - ch, R.top))],
        ['left', R.left - M - cw, Math.max(top0, Math.min(bot0 - ch, R.top))]
      ];
      var ok = cands.filter(function (c) { return c[1] >= M - 0.5 && c[1] + cw <= vw - M + 0.5 && c[2] >= top0 - 0.5 && c[2] + ch <= bot0 + 0.5 && !hit(c[1], c[2]); })[0];
      if (ok) { where = ok[0]; x = ok[1]; y = ok[2]; }
      else { // 目標幾乎佔滿畫面：卡片放下方，框只留卡片上面那段
        x = clampX(R.left + (R.right - R.left - cw) / 2); y = bot0 - ch; where = 'bottom-trim';
        if (y - M - R.top >= 40) R.bottom = Math.min(R.bottom, y - M); else where = 'inside';
      }
    }
    var L = Math.round(R.left), T = Math.round(R.top), Rr = Math.round(R.right), B = Math.round(R.bottom);
    ring.style.left = L + 'px'; ring.style.top = T + 'px'; ring.style.width = (Rr - L) + 'px'; ring.style.height = (B - T) + 'px';
    // 遮罩：框外四塊實色半透明矩形（上、下、左、右）
    [[0, 0, vw, T], [0, B, vw, vh - B], [0, T, L, B - T], [Rr, T, vw - Rr, B - T]].forEach(function (m, i) {
      var e = S.masks[i]; e.style.left = m[0] + 'px'; e.style.top = m[1] + 'px'; e.style.width = Math.max(0, m[2]) + 'px'; e.style.height = Math.max(0, m[3]) + 'px';
    });
    card.style.left = Math.round(x) + 'px'; card.style.top = Math.round(Math.max(M, y)) + 'px'; card.dataset.place = where;
  }
  var raf = 0;
  function replace() { if (!S || raf) return; raf = requestAnimationFrame(function () { raf = 0; place(); }); }

  // 換頁：設 hash，等 App 的 hashchange 重畫完（App 的監聽先註冊，先跑）再等一格畫面
  function goHash(h) {
    return new Promise(function (done) {
      var next = function () { requestAnimationFrame(function () { requestAnimationFrame(done); }); };
      if (h == null || location.hash === '#' + h || (h === '' && !location.hash)) { next(); return; }
      var fired = false, t;
      var on = function () { if (fired) return; fired = true; removeEventListener('hashchange', on); clearTimeout(t); next(); };
      addEventListener('hashchange', on); t = setTimeout(on, 800);
      location.hash = h;
    });
  }
  function show(i) {
    if (!S) return;
    S.i = Math.max(0, Math.min(S.steps.length - 1, i));
    var st = S.steps[S.i], seq = ++S.seq;
    fill(st);
    var p = primary(); if (p) p.focus({ preventScroll: true });
    S.els = null; place();
    goHash(st.welcome ? null : st.hash).then(function () {
      if (!S || seq !== S.seq) return;
      S.card.querySelector('.tour-body').textContent = textOf(st); // 有些說明看換頁後的畫面決定（例如有沒有「填圖卷」）
      S.els = st.welcome ? null : find(st);
      S.card.dataset.target = S.els ? '1' : '0';
      reveal(); place(); phoneNudge(); place();
      // 說明面板、目錄抽屜有 0.25 秒的滑入動畫：動畫結束後再量一次
      [120, 320, 600].forEach(function (ms) { setTimeout(function () { if (S && seq === S.seq) { if (ms === 320) { reveal(); place(); phoneNudge(); } place(); } }, REDUCE.matches && ms > 120 ? 120 : ms); });
      var q = primary(); if (q && document.activeElement !== q && !S.card.contains(document.activeElement)) q.focus({ preventScroll: true });
    });
  }
  function close(how) {
    if (!S) return;
    var s = S; S = null;
    mark(s.parts);
    s.layer.remove();
    s.inert.forEach(function (x) { if (!x[1]) x[0].removeAttribute('inert'); });
    removeEventListener('keydown', onKey, true);
    removeEventListener('resize', onResize); removeEventListener('orientationchange', onResize); removeEventListener('scroll', replace, true); removeEventListener('hashchange', onHash);
    if (s.mo) s.mo.disconnect();
    var done = function () {
      var f = s.focus;
      if (f && f.isConnected && !f.closest('[inert]') && visible(f)) f.focus({ preventScroll: true });
      if (how === 'skip' && window.VR && window.VR.toast) window.VR.toast('想再看導覽：右上角設定 →「使用導覽」', 4000);
    };
    if (location.hash !== s.back && !(s.back === '' && location.hash === '')) goHash(s.back.replace(/^#/, '')).then(done); else done();
  }
  function onHash() { if (S && S.els) { S.els = find(S.steps[S.i]); replace(); } }
  // 視窗大小改變、轉向：手機／平板／桌機的目標與說明不同（底部分頁列↔頂列、目錄鈕↔側欄），重新找目標、換字再量
  var rzT = 0;
  function onResize() {
    replace(); clearTimeout(rzT);
    rzT = setTimeout(function () {
      if (!S) return; var st = S.steps[S.i];
      if (!st.welcome) { S.els = find(st); S.card.dataset.target = S.els ? '1' : '0'; S.card.querySelector('.tour-body').textContent = textOf(st); }
      reveal(); place(); phoneNudge(); place();
    }, 150);
  }
  function onKey(e) {
    if (!S) return;
    var k = e.key, act = document.activeElement, onBtn = act && S.card.contains(act) && act.tagName === 'BUTTON';
    e.stopPropagation(); // App 的快捷鍵（J/K、↑↓、←→、Esc、數字鍵）一律不接
    if (e.isComposing || e.keyCode === 229) return;
    if (k === 'Escape') { e.preventDefault(); close('skip'); }
    else if (k === 'ArrowRight') { e.preventDefault(); next(); }
    else if (k === 'ArrowLeft') { e.preventDefault(); prev(); }
    else if (k === 'Enter') { if (!onBtn) { e.preventDefault(); next(); } } // 焦點在按鈕上：照按鈕本身（上一步、跳過）
    else if (k === 'Tab') { // 焦點留在卡片裡
      var bs = [].slice.call(S.card.querySelectorAll('button:not([disabled])'));
      if (!bs.length) return;
      var i = bs.indexOf(act), n = e.shiftKey ? i - 1 : i + 1;
      e.preventDefault(); bs[(n + bs.length) % bs.length].focus();
    }
  }
  function next() { if (!S) return; if (S.i >= S.steps.length - 1) close('done'); else show(S.i + 1); }
  function prev() { if (!S || S.i <= 0 || S.steps[S.i - 1].welcome) return; show(S.i - 1); }

  // kind：auto（依紀錄）、base、unit、all
  function start(kind) {
    if (S) return false;
    // 測驗、考古卷正在計時，或填圖卷、路徑填空寫到一半：導覽換頁會讓計時繼續跑、或跳出「要離開嗎」，先不開
    if (window.VR && window.VR.busy && window.VR.busy()) {
      if (kind !== 'auto') {
        $all('dialog[open]').forEach(function (d) { try { d.close(); } catch (e) {} }); // 設定對話框蓋在最上層，關掉才看得到提示
        if (window.VR.toast) window.VR.toast('測驗或填圖卷還沒做完，做完再看導覽', 3500);
      }
      return false;
    }
    var rec = load();
    var units = unitSteps(), base = BASE.map(function (x) { var o = {}; Object.keys(x).forEach(function (k) { o[k] = x[k]; }); o.part = 'base'; return o; });
    units.forEach(function (x) { x.part = 'unit'; });
    var steps = [], parts = {};
    if (kind === 'auto') {
      if (!rec) return false;
      var needBase = !rec.base;
      if (!needBase && rec.units[UID]) return false;
      parts = { base: needBase, unit: true };
      if (needBase) steps = [{ welcome: true, title: '第一次來，帶你看一圈', text: units.length ? '大約一分鐘：先看每個單元都有的基本功能，再看這個單元專屬的工具。隨時可以跳過，之後在設定裡可以重看。' : '大約一分鐘：看一遍每個單元都有的基本功能。隨時可以跳過，之後在設定裡可以重看。' }].concat(base, units);
      else if (units.length) steps = units;
      else { mark(parts); return false; } // 這個單元沒有專屬工具：記成看過就好
    } else if (kind === 'unit') {
      if (!units.length) { if (window.VR && window.VR.toast) window.VR.toast('這個單元沒有另外的工具，基本功能導覽就涵蓋全部了'); return false; }
      steps = units; parts = { unit: true };
    } else if (kind === 'base') { steps = base; parts = { base: true }; }
    else { steps = base.concat(units); parts = { base: true, unit: true }; }
    $all('dialog[open]').forEach(function (d) { try { d.close(); } catch (e) {} });
    if (window.VR && window.VR.bigToggle && document.querySelector('#main.big')) window.VR.bigToggle(false); // 放大版面會藏頂列與底部分頁列：先還原
    var layer = build();
    S = { steps: steps, i: 0, parts: parts, back: location.hash, focus: document.activeElement, layer: layer, card: layer.querySelector('.tour-card'), ring: layer.querySelector('.tour-ring'), masks: [].slice.call(layer.querySelectorAll('.tour-mask')), els: null, seq: 0, inert: [] };
    $all('.app, .mtabs').forEach(function (x) { S.inert.push([x, x.hasAttribute('inert')]); x.setAttribute('inert', ''); });
    layer.addEventListener('click', function (e) {
      var b = e.target.closest('[data-tour-act]'); if (!b || b.disabled) return;
      var a = b.dataset.tourAct;
      if (a === 'next') next(); else if (a === 'prev') prev(); else if (a === 'skip') close('skip');
    });
    addEventListener('keydown', onKey, true);
    addEventListener('resize', onResize); addEventListener('orientationchange', onResize); addEventListener('scroll', replace, true); addEventListener('hashchange', onHash);
    // App 不換網址就重畫（雲端同步收到資料後的 VR.render()）：等這一格畫完再量，place() 發現目標不在了會重新找
    if (window.MutationObserver) { S.mo = new MutationObserver(replace); S.mo.observe(document.body, { childList: true, subtree: true }); }
    show(0);
    return true;
  }
  function $all(s) { return [].slice.call(document.querySelectorAll(s)); }

  // 自動開：App 第一次畫好之後；有對話框開著就等它關
  function auto() {
    var d = document.querySelector('dialog[open]');
    if (d) { d.addEventListener('close', function () { setTimeout(auto, 50); }, { once: true }); return; }
    start('auto');
  }
  function ready() { setTimeout(auto, 0); }
  if (window.VR && window.VR.ready) ready(); else addEventListener('vr-ready', ready, { once: true });

  // 重看入口：設定的「使用導覽」兩顆鈕、總覽「怎麼用」最後的文字鈕
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-tour]');
    if (!b || S) return;
    e.preventDefault();
    var k = b.dataset.tour;
    start(k === 'base' || k === 'unit' ? k : 'all');
  });

  window.HubTour = { start: start, isOpen: function () { return !!S; }, steps: function () { return { base: BASE.length, unit: unitSteps().map(function (x) { return x.id; }) }; } };
})();
