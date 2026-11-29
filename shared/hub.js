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
  // 單元圖標：200×200 純線條；F 群組填頁面底色（前後層互相遮住，疊起來才有實體感），class="T" 是管狀（外框＋內襯）
  var ART = {
bone: `
<g class="F">
<path d="M70 26c-12-6-26 2-26 15 0 9 6 15 14 17l10 6c6 4 9 10 10 17l3 62c0 8-4 13-10 18-8 7-7 19 2 23 6 3 12 1 16-4l4-5 5 5c5 5 12 6 17 2 8-6 7-17-1-23-6-5-9-11-9-18l-1-60c0-8 3-14 8-19 7-7 9-16 5-24-4-7-12-10-19-7-5 2-8 6-9 11l-3 8-4-7c-3-6-7-10-12-12z"/>
<circle cx="57" cy="40" r="15"/>
</g>
<path d="M70 58c6 5 12 7 19 7M88 168c2-6 7-9 12-9s10 3 12 9" />
<path d="M96 92c-1 16-1 34 0 50M104 94c1 14 1 30 0 44" class="thin"/>`,
repro: `
<path class="T" d="M100 192v-46"/>
<path class="T" d="M100 146c0-14 0-22-6-30-8-10-24-12-34-24-10-12-8-30 4-38"/>
<path class="T" d="M100 146c0-14 0-22 6-30 8-10 24-12 34-24 10-12 8-30-4-38"/>
<path d="M88 160h24M89 168h22M90 176h20" class="thin"/>
<g class="F"><ellipse cx="44" cy="40" rx="13" ry="9" transform="rotate(-25 44 40)"/><ellipse cx="156" cy="40" rx="13" ry="9" transform="rotate(25 156 40)"/></g>
<path d="M64 54c-8-12-4-26 8-30 10-3 18 6 14 14" class="thin"/>
<path d="M136 54c8-12 4-26-8-30-10-3-18 6-14 14" class="thin"/>
<circle cx="40" cy="38" r="3" class="thin"/><circle cx="160" cy="42" r="2.5" class="thin"/>`,
avian: `
<g class="F"><path d="M178 70L157 64C153 51 137 47 128 57C121 66 110 74 90 81C68 88 51 96 38 105L8 112L16 120L6 129L38 125C57 139 93 147 119 133C137 123 147 105 153 85L159 75Z"/></g>
<circle cx="145" cy="62" r="3" class="dot"/>
<path d="M131 84C113 92 90 104 66 124M131 84C122 104 106 119 82 128"/>
<path d="M112 100L96 118M100 106L84 122M120 96L108 114M30 112L12 118M30 118L12 124" class="thin"/>
<path d="M98 141L94 170M94 170L82 177M94 170L95 181M94 170L105 176M118 136L121 168M121 168L110 176M121 168L123 179M121 168L132 172"/>`,
neuro: `
<g class="F"><path d="M58 40c12-8 30-4 36 8 6 12 0 26-12 30-14 4-30-2-32-16-1-8 2-17 8-22z"/></g>
<circle cx="72" cy="58" r="5" class="dot"/>
<path d="M58 40L44 20M44 20l-10-4M44 20l2-12M50 62L26 64M26 64l-8-8M26 64l-6 8M94 46l14-20M108 26l10-2M108 26l-2-12M62 76l-10 18"/>
<path class="T" d="M90 76c10 14 24 30 40 46 14 14 24 30 30 46"/>
<g class="F"><rect x="98" y="84" width="16" height="10" rx="5" transform="rotate(48 106 89)"/><rect x="118" y="106" width="16" height="10" rx="5" transform="rotate(46 126 111)"/><rect x="138" y="130" width="16" height="10" rx="5" transform="rotate(52 146 135)"/></g>
<path d="M160 168l-8 14M160 168l4 16M160 168l14 8"/>
<g class="F"><circle cx="152" cy="184" r="4"/><circle cx="165" cy="186" r="4"/><circle cx="176" cy="178" r="4"/></g>`,
muscle: `
<path d="M100 10v28M100 162v28"/>
<g class="F"><path d="M100 38c22 12 34 36 34 62s-12 50-34 62c-22-12-34-36-34-62s12-50 34-62z"/></g>
<path d="M100 44v112M86 54c-6 14-8 30-8 46s2 32 8 46M114 54c6 14 8 30 8 46s-2 32-8 46" class="thin"/>
<ellipse cx="100" cy="100" rx="34" ry="8" class="thin"/>`
};
  function artSvg(id, layer) {
    var a = ART[id] || '', outer = '', inner = '';
    a = a.replace(/<path class="T" d="([^"]+)"\/>/g, function (_, d) { outer += '<path d="' + d + '" stroke-width="16"/>'; inner += '<path d="' + d + '" stroke-width="11.5" class="in"/>'; return ''; });
    return '<svg viewBox="0 0 200 200" aria-hidden="true" style="--z:' + layer + '">' + outer + inner + a + '</svg>';
  }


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


  // ---------- 線條動物森林：跟單元圖標排在同一個景深裡，滑過 NTUVM 一半後慢慢浮現 ----------
  // 每個單元的代表元素：骨骼＝狗與老橡樹、生殖＝母牛小牛與花、禽類＝樹枝上的鳥（往前滑會飛走）與鳥巢、神經＝鹿角像樹突的鹿與藤蔓、肌肉＝馬
  var FOREST = {
oak: `<g class="F"><path d="M100 196V128M100 150l-22-14M100 140l20-12"/><path d="M100 132c-40 2-70-14-68-42 2-24 24-30 34-30 2-20 18-34 36-32 14-14 40-10 48 8 20 0 34 16 30 34 14 10 12 34-6 44-12 12-34 20-74 18z"/></g><path d="M86 196c-4-6-10-8-16-8M114 196c4-6 10-8 16-8M70 96c8 4 18 4 26-2M110 82c8 6 20 6 28 0M84 70c6-6 16-8 24-4" class="thin"/>`,
pine: `<g class="F"><path d="M100 14L136 70H118L150 118H124L160 168H40L76 118H50L82 70H64Z"/></g><path d="M100 168v28M92 196h16"/><path d="M84 96l16 10 16-10M72 142l28 14 28-14" class="thin"/>`,
apple: `<g class="F"><path d="M100 196V120M100 146c-10-6-20-8-30-6M100 136c10-6 22-8 32-4"/><path d="M100 124c-46 0-72-20-70-48 2-30 30-48 70-48s68 18 70 48c2 28-24 48-70 48z"/></g><path d="M58 70c10-10 26-14 40-10M112 56c14 0 28 8 36 18" class="thin"/>`,
appleFruit: `<g class="F"><path d="M100 70c-16-10-38-2-38 22 0 24 18 40 30 40 4 0 6-2 8-2s4 2 8 2c12 0 30-16 30-40 0-24-22-32-38-22z"/></g><path d="M100 70c0-8 2-14 8-18M104 58c8-6 16-6 22-2-6 6-14 8-22 2z"/>`,
fern: `<path d="M100 196C98 150 90 100 70 50"/><path d="M96 170l-24-8M96 170l22-12M94 148l-26-10M94 148l22-14M90 126l-24-12M90 126l20-16M84 104l-20-12M84 104l16-16M78 82l-16-12M78 82l12-16" class="thin"/>`,
grass: `<path d="M60 196c2-20 8-34 18-44M78 196c0-24 4-40 12-52M96 196c2-18 0-32-6-44M112 196c2-22 8-36 18-46M130 196c-2-16-8-28-16-36M146 196c2-14 6-24 14-30"/>`,
flower: `<path d="M100 196v-70M100 160c-14-2-24-12-26-24 14 0 24 10 26 24zM100 146c12-4 22-14 22-28-12 2-20 12-22 28z"/><g class="F"><circle cx="100" cy="112" r="9"/><circle cx="100" cy="92" r="11"/><circle cx="118" cy="104" r="11"/><circle cx="114" cy="124" r="11"/><circle cx="86" cy="124" r="11"/><circle cx="82" cy="104" r="11"/><circle cx="100" cy="112" r="8"/></g><circle cx="100" cy="112" r="3" class="dot"/>`,
dog: `<g class="F"><path d="M40 100C40 90 50 86 62 86H120L130 70L136 58L142 66L150 64L160 74L170 78C172 84 168 88 162 88L148 90L144 104C144 110 140 112 136 112L134 150H126L122 118H76L70 150H62L60 114C50 112 42 108 40 100Z"/></g><circle cx="153" cy="73" r="2.5" class="dot"/><path d="M42 94C32 88 28 78 30 70M142 66L139 56"/><path d="M80 96c10 6 26 6 36 0" class="thin"/>`,
cow: `<g class="F"><path d="M42 84c4-10 14-16 26-16h66c10 0 16-6 22-12l8-6 10 6-6 4 6 10c4 10 2 20-6 26l-8 6v8c0 8-6 14-14 14H126v46h-10l-4-32H70l-4 32H56v-38c-10-6-16-18-14-30z"/></g><circle cx="170" cy="66" r="2.5" class="dot"/><path d="M44 92c-10 6-14 18-12 30M80 82c8 8 6 22-4 28M110 78c-8 10-4 22 8 26" class="thin"/><path d="M90 116c2 8 8 12 16 12" class="thin"/>`,
calf: `<g class="F"><path d="M60 110c2-8 10-14 20-14h44c6 0 10-4 14-8l6-4 8 4-4 4 4 8c2 8 0 14-6 18l-6 4c0 6-4 10-10 10h-6v34h-8l-4-24H86l-4 24h-8v-30c-8-6-14-16-14-26z"/></g><circle cx="146" cy="96" r="2" class="dot"/>`,
nest: `<path d="M20 120c40 6 120 4 166-10" /><g class="F"><path d="M70 116c0 14 14 22 30 22s30-8 30-22z"/><ellipse cx="92" cy="110" rx="9" ry="11"/><ellipse cx="108" cy="110" rx="9" ry="11"/></g><path d="M72 124c18 4 38 4 56 0M74 130c16 3 34 3 50 0" class="thin"/>`,
perch: `<path d="M10 150c50-8 110-24 170-50M120 124l20-30M60 140l-14-24" /><path d="M140 94c6-4 12-4 16 0M46 116c-6-6-12-6-16-2" class="thin"/>`,
bird: `<g class="F"><path d="M150 96L136 92C133 82 121 79 114 87C109 93 101 99 87 104C71 109 59 115 50 122L28 127L34 133L26 139L50 136C64 146 90 152 109 142C122 135 129 122 133 108L138 101Z"/></g><circle cx="124" cy="90" r="2.5" class="dot"/><path d="M114 108C101 114 85 122 68 136" class="thin"/>`,
deer: `<g class="F"><path d="M124 70l6 14c8 2 16 8 18 16l-6 6-14-4c-4 10-4 22 0 34l-4 52h-10l-4-36h-46l-4 36H50l-2-50c-8-8-8-22 2-30 10-8 30-12 56-10l8-24z"/></g><circle cx="134" cy="92" r="2.5" class="dot"/><path d="M126 70c-4-14-2-28 6-40M130 50l14-10M128 40l-12-12M132 30l4-16M126 70c8-14 20-22 34-24M146 52l8-14M152 48l14 0" />`,
horse: `<g class="F"><path d="M40 92C40 80 52 74 66 76H118C126 70 132 60 136 48L140 36L146 44L154 46C160 52 166 60 168 68L164 74L152 70L146 78L136 94C134 100 132 104 128 106L130 150H122L116 112H70L64 150H56L58 108C46 106 40 100 40 92Z"/></g><circle cx="152" cy="57" r="2.5" class="dot"/><path d="M42 88C30 92 26 108 28 124"/><path d="M136 48C128 56 122 66 118 76M131 52C123 60 117 68 113 76M74 90c14 6 30 6 42-2" class="thin"/>`,
vine: `<path d="M100 196c-4-30-20-50-40-70-14-14-24-34-20-60M80 144c14-10 30-12 46-6M64 112c-12-4-22-14-26-28M52 84c10-10 24-14 38-12"/><g class="F"><circle cx="126" cy="138" r="5"/><circle cx="38" cy="84" r="5"/><circle cx="90" cy="72" r="5"/><circle cx="40" cy="66" r="5"/></g>`
};
  // [層, 層內前後, x, y, 圖, 單元色, 寬(vw), 直向 x, 直向 y]
  var GROVE = [
    [0, 900, -0.5, 0.0, 'oak', 'bone', 34], [0, 1100, 0.52, -0.04, 'pine', 'repro', 30], [0, 1250, 0.2, 0.42, 'grass', 'bone', 18],
    [1, 160, 0.02, 0.33, 'dog', 'bone', 15, 0.3, 0.36], [1, 60, -0.34, 0.42, 'grass', 'bone', 16], [1, 420, 0.5, 0.2, 'fern', 'repro', 16],
    [1, 700, -0.52, -0.04, 'oak', 'repro', 34],
    [2, 200, 0.44, 0.31, 'cow', 'repro', 18, 0.32, 0.36], [2, 330, 0.28, 0.36, 'calf', 'repro', 11, 0.12, 0.4], [2, 120, -0.42, 0.36, 'flower', 'repro', 12],
    [2, 480, -0.22, 0.38, 'flower', 'avian', 9], [2, 650, 0.52, -0.06, 'apple', 'avian', 36], [2, 800, -0.5, -0.3, 'perch', 'avian', 30, -0.36, -0.36],
    [3, 260, 0.36, -0.26, 'nest', 'avian', 22], [3, 120, -0.5, 0.1, 'pine', 'avian', 30], [3, 500, 0.5, 0.36, 'grass', 'neuro', 16],
    [4, 200, -0.44, 0.27, 'deer', 'neuro', 20, -0.3, 0.34], [4, 90, 0.48, 0.2, 'vine', 'neuro', 18], [4, 460, -0.12, 0.4, 'fern', 'neuro', 14], [4, 720, 0.52, -0.04, 'oak', 'muscle', 34],
    [5, 160, 0.38, 0.27, 'horse', 'muscle', 20, 0.28, 0.34], [5, 300, -0.48, -0.02, 'pine', 'muscle', 32], [5, 40, -0.26, 0.42, 'grass', 'muscle', 16], [5, 600, 0.52, -0.06, 'pine', 'neuro', 28]
  ];
  function lineArt(k) { return '<svg viewBox="0 0 200 200" aria-hidden="true">' + (FOREST[k] || '') + '</svg>'; }
  // 兩側的樹林：每層三排，左右交錯換樹種，顏色跟著該層單元走
  var UC = ['bone', 'repro', 'avian', 'neuro', 'muscle'], KINDS = ['pine', 'oak', 'apple', 'pine', 'oak'];
  for (var Lr = 0; Lr <= 5; Lr++) for (var r = 0; r < 3; r++) {
    var ucol = UC[Math.min(4, Math.max(0, Lr - 1 + (r === 2 ? 1 : 0)))];
    GROVE.push([Lr, 250 + r * 470, -0.6 - (r % 2) * 0.06, -0.04 + (r % 2) * 0.03, KINDS[(Lr + r) % 5], ucol, 34 + (r % 2) * 6, -0.62, -0.1]);
    GROVE.push([Lr, 480 + r * 470, 0.62 + (r % 2) * 0.05, -0.05, KINDS[(Lr + r + 2) % 5], ucol, 32 + ((r + 1) % 2) * 6, 0.64, -0.12]);
    if (r < 2) GROVE.push([Lr, 330 + r * 520, (r ? 0.36 : -0.4), 0.43, r ? 'fern' : 'grass', ucol, 14, (r ? 0.3 : -0.34), 0.45]);
  }
  function plantForest() {
    GROVE.forEach(function (g) {
      var o = add(g[0], lineArt(g[4]) + (g[4] === 'perch' ? '<span class="flyer">' + lineArt('bird') + '</span>' : ''), 'tree t-' + g[4], g[1], g[2], g[3], g[7] == null ? g[2] : g[7], g[8] == null ? g[3] : g[8],
        { style: '--c:' + col(g[5]) + ';width:' + g[6] + 'vw', far: true, attrs: { 'aria-hidden': 'true' } });
      o.forest = true; o.pp = P * 2.2;
      if (g[4] === 'perch') o.flyAt = (2 + 0.05) * SP; // 鳥在禽類圖標浮上來前一刻飛走
    });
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
      '<h1>想做什麼？點一下就開始</h1><div class="chips">' + chips + '</div><div class="down">往下滑，穿過去看各單元 ↓</div>',
      'hello', -40, 0, 0.36, 0, 0.34);

    UNITS.forEach(function (u, i) {
      var L = i + 1, c = col(u.id), side = i % 2 ? 1 : (i === UNITS.length - 1 ? 0 : -1); // 骨骼左前、生殖右後；禽類左前、神經右後；落單的放中間
      var pair = Math.floor(i / 2), r0 = (pair * 2 + 0.2 + (i % 2) * 0.18) * SP; // 同一對一起浮上來，後面那個慢一點
      layers.push({ name: u.name, tint: c, id: u.id });
      var s = u.sum, layersHtml = '';
      for (var k = 4; k >= 0; k--) layersHtml += artSvg(u.id, k); // 後面幾層是同一張線稿往後推，看起來像立體的線框
      var o = add(L, '<span class="shadow" aria-hidden="true"></span><span class="beam" aria-hidden="true"></span><span class="tilt"><span class="float">' + layersHtml + '</span></span>' +
        '<span class="ico-cap"><b>' + esc(u.name) + '</b><i>' + esc(u.latin) + (u.ready ? '' : ' · 講義待補') + '</i></span>',
        'ico' + (u.ready ? '' : ' soon'), 0, side * 0.22, -0.02, side * 0.2, i % 2 ? -0.2 : 0.02, // 直向：前面的偏左下、後面的偏右上
        { tag: 'button', style: '--c:' + c + ';--d:' + (i % 2 ? '-3.5s' : '0s'), attrs: u.ready ? { type: 'button', 'data-go': u.id, 'data-open': 'home', 'aria-label': '進入' + u.name } : { type: 'button', disabled: '', 'aria-label': u.name + '，講義待補' } });
      o.unit = u.id; o.rise = [r0, r0 + SP * 0.55]; o.pp = P * 2.2;
      // 往回滑時，一顆蘋果從上方的樹掉下來，把正在沉下去的單元遮住
      var ap = add(L, '<span class="fall">' + lineArt('appleFruit') + '</span>', 'apple', -30, side * 0.22, -0.02, side * 0.2, i % 2 ? -0.2 : 0.02, { style: '--c:' + col('muscle'), attrs: { 'aria-hidden': 'true' } });
      ap.forest = true; ap.pp = o.pp; ap.follow = o; o.apple = ap;
    });
    // 最後一層：各單元進度與選填的考試日期（填了就算出到 100% 的每日計畫）
    var LS = UNITS.length + 1;
    layers.push({ name: '考試排程', tint: '#0a6a6a' });
    add(LS, '<h2>進度與考試日期</h2><p class="sub">考試日期選填；填了就照「考前全部掌握」幫你算每天的量，單元裡的複習會照這個排。</p>' +
      UNITS.map(function (u) {
        var s = u.sum, c = col(u.id);
        if (!u.ready) return '<div class="srow soon" style="--c:' + c + '"><div class="sname"><i></i>' + esc(u.name) + '</div><div class="facts">講義待補</div></div>';
        var m = s.total ? Math.round(s.mastered / s.total * 100) : 0;
        return '<div class="srow" style="--c:' + c + '"><div class="sname"><i></i>' + esc(u.name) + '<b class="num">' + m + '%</b></div>' +
          '<div class="bar"><i style="width:' + m + '%"></i></div>' +
          '<div class="facts"><span>已學 <b class="num">' + s.learned + '</b> / ' + s.total + '</span><span>今天到期 <b class="num">' + s.due + '</b></span><span>上次 ' + ago(s.last) + '</span></div>' +
          '<div class="exam"><label>考試日期（選填）<input type="date" id="d-' + u.id + '" data-exam="' + u.id + '" min="' + iso(new Date(+today + DAY)) + '" value="' + esc(exams[u.id] || '') + '"></label><div class="exam-out" id="x-' + u.id + '">' + examOut(u) + '</div></div></div>';
      }).join('') + '<div class="cta"><a class="ghost" href="legacy/bone-v10/">開啟舊版骨骼題庫</a></div>',
      'sched', 0, 0, 0, 0, 0);
    plantForest();
    $('snaps').innerHTML = layers.map(function () { return '<div class="snap"></div>'; }).join('');
    $('depth').innerHTML = layers.map(function (l, i) { return '<button type="button" data-l="' + i + '" aria-label="' + esc(l.name) + '" title="' + esc(l.name) + '"><span>' + esc(l.name) + '</span><i></i></button>'; }).join('');
    active = -1; dirty = true;
  }

  // ---------- 鏡頭：只沿 z；只動 transform／opacity，沒動就整格跳過 ----------
  var camZ = 0, override = null, active = -1, lastZ = NaN, dirty = true, dir = 1;
  function frame() {
    var narrow = innerWidth < 900;
    var tgt = override != null ? override : scrollY / Math.max(1, innerHeight) * SP;
    camZ += (tgt - camZ) * (RM ? 1 : 0.14);
    if (Math.abs(tgt - camZ) < 0.5) camZ = tgt;
    if (camZ === lastZ && !dirty) { requestAnimationFrame(frame); return; }
    if (camZ !== lastZ && !isNaN(lastZ)) dir = camZ > lastZ ? 1 : -1;
    lastZ = camZ; dirty = false;
    var reveal = Math.max(0, Math.min(1, (camZ - SP * 0.45) / (SP * 0.5))); // 滑過 NTUVM 一半後森林才慢慢清楚
    // 直向平板／手機不縮小，保證按鈕與輸入框在作答距離時仍 ≥ 44px
    var W = innerWidth, H = innerHeight, ref = narrow ? 1 : Math.min(1, W / 1280, H / 820);
    for (var i = 0; i < els.length; i++) {
      var o = els[i], d = o.z - camZ, show = d > -P * 0.85 && d < SP * 2.2;
      if (o.shown !== show) { o.el.hidden = !show; o.shown = show; }
      if (!show) continue;
      var s = (o.pp || P) / ((o.pp || P) + d), fx = narrow ? o.nx : o.fx, rot = o.rot; // 圖標用較長的焦距：後面那個縮得少，前後兩個都夠大
      var op = d < 0 ? Math.max(0, 1 + d / (P * (o.jelly ? 0.75 : 0.45)))
        : Math.max(0, Math.min(1, o.far ? 1 - (d - SP * 0.6) / (SP * 1.1) : 1 - (d - SP * 0.2) / (SP * 0.5)));
      var lift = 0;
      if (o.rise) {
        // 從畫面下方浮上來（ease-out＋一點回彈），往回捲就沉下去；沒有地板，只有前後縱深
        var k = Math.max(0, Math.min(1, (camZ - o.rise[0]) / (o.rise[1] - o.rise[0]))), e = 1 - Math.pow(1 - k, 3) + 0.06 * Math.sin(Math.PI * k);
        lift = (1 - e) * H * 0.95;
        op = Math.min(Math.min(1, k * 1.6), d < 0 ? Math.max(0, 1 + d / (P * 0.5)) : 1);
        o.up = k > 0.85 && d > -P * 0.3;
        if (o.apple) { var drop = dir < 0 && k > 0.02 && k < 0.98; if (o.apple.dropping !== drop) { o.apple.dropping = drop; o.apple.el.classList.toggle('drop', drop); } o.apple.k = k; }
      }
      if (o.follow) op = o.dropping ? Math.min(1, (o.k || 0) * 3) : 0; // 蘋果停在單元原本的位置，跟著單元一起淡掉
      if (o.forest && !o.follow) op *= reveal * Math.max(0, Math.min(1, (d + P * 0.1) / (SP * 0.3))); // 太靠近鏡頭的樹先淡掉，不擋畫面
      if (o.flyAt != null) { var fl = camZ > o.flyAt; if (o.flown !== fl) { o.flown = fl; o.el.classList.toggle('flown', fl); } }
      var x = fx * W * s, y = (narrow ? o.ny : o.fy) * H * s + lift;
      o.el.style.transform = 'translate3d(-50%,-50%,0) translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px) scale(' + (s * (o.noRef ? 1 : ref)).toFixed(4) + ') rotate(' + rot.toFixed(2) + 'deg)';
      o.el.style.opacity = op.toFixed(3);
      var pe = o.forest ? 'none' : (o.rise ? o.up : Math.abs(d) < SP * 0.45 && op > 0.5) ? 'auto' : 'none';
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
    if (RM) return;
    document.documentElement.style.setProperty('--mx', (e.clientX / innerWidth - 0.5).toFixed(3)); document.documentElement.style.setProperty('--my', (e.clientY / innerHeight - 0.5).toFixed(3));
    if (camZ > SP * 0.5) return;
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
    if (g.dataset.focus) { jump(UNITS.length + 1, function () { var inp = $('d-' + id); if (inp) inp.focus(); }); return; }
    if (onUnit || g.dataset.open === 'review' || g.classList.contains('ico')) enter(id, g.dataset.open);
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
