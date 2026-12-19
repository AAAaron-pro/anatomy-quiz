/* 點喇叭聽發音：肌肉、神經兩個單元的說明面板與構造頁標題，英文名旁邊一顆喇叭，點了才向 Merriam-Webster 字典 API 查發音、
   從 MW 的伺服器串流播放（不存音檔）。查到／查不到的結果存在這台裝置（localStorage vr_pron_v1）：查到的永久、查不到的 30 天後重查；
   網路錯誤、超過每日額度不存。MW 授權不許自動或大量查詢：只在使用者點喇叭時查、只查那一個名字的字，不預先查、不背景暖機。
   傳統 script（不是 module），在 runtime/app.js 之前載入：app.js 畫標題時呼叫 window.VRPron.title()／panel()；點擊由這裡自己的委派監聽處理。
   純函式（segments／pick／audioUrl）在 node 也能用（tests/pron.test.mjs）。 */
(function (g) {
  'use strict';

  // ---------- 純函式 ----------
  var STOP = { of: 1, the: 1, in: 1, to: 1, with: 1, for: 1, by: 1, on: 1, at: 1, a: 1, an: 1 };
  var MAX_TERMS = 8;

  // 構造名 → 查詢段：[{term, words}]；words 有 2 個以上＝片語（先查整個片語，查不到再逐字）
  function segments(en) {
    var out = [], seen = {}, total = 0;
    String(en || '').split(/[(),\/+]|\s+(?:and|et|or)\s+/i).forEach(function (chunk) {
      if (total >= MAX_TERMS) return;
      var words = [];
      chunk.trim().split(/\s+/).forEach(function (w) {
        w = w.replace(/^[^A-Za-z\u00C0-\u024F]+|[^A-Za-z\u00C0-\u024F]+$/g, ''); // 去掉頭尾標點，保留中間的連字號
        if (!w || /\d/.test(w)) return;
        if (w.replace(/[^A-Za-z\u00C0-\u024F]/g, '').length < 3) return;
        if (/^[A-Z][A-Z'-]*$/.test(w)) return; // 全大寫縮寫（CN、VII、CSF）
        var lw = w.toLowerCase();
        if (STOP[lw]) return;
        if (words.indexOf(lw) < 0) words.push(lw);
      });
      if (!words.length) return;
      if (total + words.length > MAX_TERMS) words = words.slice(0, MAX_TERMS - total);
      var term = words.join(' ');
      if (seen[term]) return;
      seen[term] = 1; total += words.length;
      out.push({ term: term, words: words });
    });
    return out;
  }

  function strip(s) { return String(s || '').replace(/\*/g, '').trim().toLowerCase(); }
  function firstAudio(prs) {
    for (var i = 0; prs && i < prs.length; i++) if (prs[i] && prs[i].sound && prs[i].sound.audio) return { audio: prs[i].sound.audio, mw: prs[i].mw };
    return null;
  }
  // 一次 API 回應 → {audio, mw}｜null。只用「這個字本身」的條目（id 或 stems 對得上）；別的條目（例如查 dorsi 時的 latissimus dorsi）不算
  function pick(json, term) {
    if (!Array.isArray(json) || !json.length) return null;
    var t = String(term || '').trim().toLowerCase();
    for (var i = 0; i < json.length; i++) {
      var e = json[i];
      if (!e || typeof e !== 'object' || !e.meta) continue; // 拼字建議是字串陣列
      var id = String(e.meta.id || '').replace(/:\d+$/, '').toLowerCase();
      var stems = (e.meta.stems || []).map(function (s) { return String(s).toLowerCase(); });
      if (id !== t && stems.indexOf(t) < 0) continue;
      var hwi = e.hwi || {}, r = null;
      if (strip(hwi.hw) !== t) {
        var forms = (e.ins || []).map(function (x) { return [x['if'], x.prs]; }).concat((e.vrs || []).map(function (x) { return [x.va, x.prs]; }));
        for (var j = 0; j < forms.length && !r; j++) if (strip(forms[j][0]) === t) r = firstAudio(forms[j][1]);
      }
      r = r || firstAudio(hwi.prs);
      if (r) return r.mw ? r : { audio: r.audio };
    }
    return null;
  }

  function audioUrl(audio) {
    var a = String(audio || ''), sub = /^bix/.test(a) ? 'bix' : /^gg/.test(a) ? 'gg' : /^[^a-zA-Z]/.test(a) ? 'number' : a.charAt(0).toLowerCase();
    return 'https://media.merriam-webster.com/audio/prons/en/us/mp3/' + sub + '/' + a + '.mp3';
  }

  var api = { segments: segments, pick: pick, audioUrl: audioUrl };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }

  // ---------- 瀏覽器 ----------
  var de = document.documentElement, UNITS = ['muscle', 'neuro'];
  var ON = UNITS.indexOf(de.dataset.unit) >= 0;
  // 網站擁有者申請的免費非商用金鑰；靜態網站本來就看得到，刻意公開放在這裡
  var KEYS = { m: '11deff69-a649-4ae2-8108-51076e35a5fa', c: 'b1a0bd8f-0bbb-4320-a890-cbacbb650873' };
  var API = { m: 'https://dictionaryapi.com/api/v3/references/medical/json/', c: 'https://dictionaryapi.com/api/v3/references/collegiate/json/' };
  var LOGO = { light: 'https://dictionaryapi.com/images/info/branding-guidelines/MWLogo_LightBG_120x120_2x.png', dark: 'https://dictionaryapi.com/images/info/branding-guidelines/MWLogo_DarkBG_120x120_2x.png' };
  var LS = 'vr_pron_v1', MISS_TTL = 30 * 864e5, CAP = 2000;
  var ICON = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="M15.5 9a4 4 0 0 1 0 6"/><path d="M18 6.5a7.5 7.5 0 0 1 0 11"/></svg>';

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  // 快取：{term: {a: audio|null, mw, s:'m'|'c', t}}；localStorage 不能用就每次都查
  function cacheLoad() {
    try { var o = JSON.parse(localStorage.getItem(LS) || '{}'); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch (e) { return {}; }
  }
  function cacheGet(term) {
    var x = cacheLoad()[term];
    if (!x || typeof x !== 'object') return null;
    if (!x.a && !(Date.now() - (x.t || 0) < MISS_TTL)) return null; // 查不到的 30 天後重查
    return x;
  }
  function cachePut(term, v) {
    try {
      var o = cacheLoad(); v.t = Date.now(); o[term] = v;
      var ks = Object.keys(o);
      if (ks.length > CAP) ks.sort(function (a, b) { return (o[a].t || 0) - (o[b].t || 0); }).slice(0, ks.length - CAP).forEach(function (k) { delete o[k]; });
      localStorage.setItem(LS, JSON.stringify(o));
    } catch (e) {}
  }

  function query(dict, term) {
    return fetch(API[dict] + encodeURIComponent(term) + '?key=' + KEYS[dict]).then(function (r) {
      if (!r.ok) throw new Error('http ' + r.status);
      return r.text();
    }).then(function (txt) {
      var j = JSON.parse(txt); // 超過每日額度等情況回的是純文字：丟例外、不快取
      if (!Array.isArray(j)) throw new Error('bad body');
      return pick(j, term);
    });
  }
  // 一個字（或片語）：依序查 dicts，第一個有發音的就停；全部正常回應而都沒有才記成查不到
  function lookup(term, dicts) {
    var c = cacheGet(term);
    if (c) return Promise.resolve(c);
    var i = 0;
    function next() {
      if (i >= dicts.length) { var miss = { a: null, s: dicts[dicts.length - 1] }; cachePut(term, miss); return miss; }
      var d = dicts[i++];
      return query(d, term).then(function (r) {
        if (!r) return next();
        var hit = { a: r.audio, s: d }; if (r.mw) hit.mw = r.mw;
        cachePut(term, hit); return hit;
      });
    }
    return next();
  }
  function row(term, c) { return { term: term, a: c.a || null, mw: c.mw || '', st: c.a ? 'ok' : 'miss' }; }
  function errRow(term) { return { term: term, a: null, mw: '', st: 'err' }; }

  // 全部在快取裡就同步算出列（點擊當下直接播，iOS 才允許）；缺任何一個回傳 null
  function rowsSync(segs) {
    var rows = [];
    for (var i = 0; i < segs.length; i++) {
      var s = segs[i];
      if (s.words.length > 1) {
        var p = cacheGet(s.term); if (!p) return null;
        if (p.a) { rows.push(row(s.term, p)); continue; }
      }
      for (var j = 0; j < s.words.length; j++) { var w = cacheGet(s.words[j]); if (!w) return null; rows.push(row(s.words[j], w)); }
    }
    return rows;
  }
  function rowsAsync(segs) {
    var rows = [];
    function word(w) { return lookup(w, ['m', 'c']).then(function (c) { rows.push(row(w, c)); }, function () { rows.push(errRow(w)); }); }
    function words(s) { return s.words.reduce(function (p, w) { return p.then(function () { return word(w); }); }, Promise.resolve()); }
    return segs.reduce(function (p, s) {
      return p.then(function () {
        if (s.words.length < 2) return words(s);
        return lookup(s.term, ['m']).then(function (c) { if (c.a) rows.push(row(s.term, c)); else return words(s); }, function () { return words(s); });
      });
    }, Promise.resolve()).then(function () { return rows; });
  }

  // ---------- 播放 ----------
  var AU = null, QUEUE = [];
  function audioEl() {
    if (!AU) {
      AU = new Audio(); AU.preload = 'auto';
      AU.addEventListener('ended', playNext); AU.addEventListener('error', playNext);
    }
    return AU;
  }
  function playNext() {
    var a = QUEUE.shift(); if (!a) return;
    var el = audioEl(); el.src = audioUrl(a);
    var p; try { p = el.play(); } catch (e) { QUEUE = []; return; }
    if (p && p.catch) p.catch(function () { QUEUE = []; }); // 瀏覽器不讓播：安靜放棄，列還是可以點
  }
  function playRows(rows) { QUEUE = rows.filter(function (r) { return r.a; }).map(function (r) { return r.a; }); playNext(); }
  function stop() { QUEUE = []; if (AU) try { AU.pause(); } catch (e) {} }

  // ---------- 面板狀態（app.js 常用 innerHTML 重畫，狀態放這裡；換了構造就重設） ----------
  var S = null; // {en, open, loading, rows, segs}
  function logoSrc() {
    var th = de.getAttribute('data-theme');
    var dark = th === 'dark' || (th !== 'light' && g.matchMedia && g.matchMedia('(prefers-color-scheme: dark)').matches);
    return LOGO[dark ? 'dark' : 'light'];
  }
  function inner() {
    var h = '';
    if (S.loading && !S.rows) h += '<p class="pron-wait muted">查詢中…</p>';
    else if (S.rows && !S.rows.length) h += '<p class="pron-wait muted">這個名稱沒有可以查的英文字</p>';
    else if (S.rows) {
      h += '<ul class="pron-rows">' + S.rows.map(function (r, i) {
        var mw = r.mw ? '<span class="pron-mw muted">\\' + esc(r.mw) + '\\</span>' : '';
        if (r.st === 'ok') return '<li><button type="button" class="pron-row" data-pron-row="' + i + '" aria-label="播放 ' + esc(r.term) + '"><span class="pron-term" lang="en">' + esc(r.term) + '</span>' + mw + '</button></li>';
        return '<li><span class="pron-term" lang="en">' + esc(r.term) + '</span><span class="pron-note muted">' + (r.st === 'err' ? '現在查不到，稍後再試' : '字典未收錄') + '</span></li>';
      }).join('') + '</ul>';
    }
    return h + '<div class="pron-foot"><img class="pron-logo" src="' + logoSrc() + '" width="50" height="50" alt="Merriam-Webster">' +
      '<span class="pron-src muted">發音來源：Merriam-Webster\'s Medical Dictionary／Collegiate® Dictionary</span>' +
      '<button type="button" class="pron-close" data-pron-close>收起</button></div>';
  }
  function sync() {
    var open = !!(S && S.open);
    [].forEach.call(document.querySelectorAll('[data-pron-panel]'), function (p) {
      var par = p.parentElement, mine = open && p.getAttribute('data-en') === S.en && !(par && par.closest('[hidden]')); // 藏起來的舊面板（構造頁時的說明面板）不填
      p.hidden = !mine; p.innerHTML = mine ? inner() : '';
    });
    [].forEach.call(document.querySelectorAll('[data-pron]'), function (b) {
      b.setAttribute('aria-expanded', String(open && b.getAttribute('data-pron') === S.en));
    });
  }

  function onSpeaker(en) {
    var el = audioEl(); // 在點擊當下建立／準備 Audio，iOS Safari 之後（等完查詢）才允許 play()
    if (!S || S.en !== en) { stop(); S = { en: en, open: false, rows: null, loading: false, segs: segments(en) }; }
    S.open = true;
    var rows = rowsSync(S.segs);
    if (rows) { S.rows = rows; S.loading = false; sync(); playRows(rows); return; }
    if (S.loading) { sync(); return; } // 已經在查：等它查完自己會播
    try { el.load(); } catch (e) {}
    S.loading = true; sync();
    var mine = S;
    rowsAsync(S.segs).then(function (rows) {
      if (S !== mine) return; // 查的時候已經換構造了
      mine.rows = rows; mine.loading = false; sync();
      if (mine.open) playRows(rows);
    });
  }

  function onClick(e) {
    var t = e.target, b;
    if (!t.closest) return;
    if ((b = t.closest('[data-pron]'))) { e.preventDefault(); e.stopImmediatePropagation(); onSpeaker(b.getAttribute('data-pron')); return; }
    if ((b = t.closest('[data-pron-row]'))) {
      e.preventDefault(); e.stopImmediatePropagation();
      var r = S && S.rows && S.rows[+b.getAttribute('data-pron-row')];
      if (r && r.a) { audioEl(); playRows([r]); }
      return;
    }
    if ((b = t.closest('[data-pron-close]'))) {
      e.preventDefault(); e.stopImmediatePropagation();
      var box = b.closest('[data-pron-panel]'), sp = box && box.parentElement && box.parentElement.querySelector('[data-pron]');
      if (S) S.open = false; stop(); sync();
      if (sp) sp.focus(); // 焦點回到喇叭（收起鈕本身已經不在了）
    }
  }

  // app.js 用：英文名（自己跳脫）＋喇叭；最後一個字和喇叭不分行
  function title(en) {
    if (!ON) return esc(en);
    var s = String(en), i = s.lastIndexOf(' ');
    var btn = '<button type="button" class="pron-btn" data-pron="' + esc(s) + '" aria-label="聽發音" title="聽發音" lang="zh-Hant-TW" aria-expanded="' + !!(S && S.open && S.en === s) + '">' + ICON + '</button>';
    return esc(s.slice(0, i + 1)) + '<span class="pron-nw">' + esc(s.slice(i + 1)) + btn + '</span>';
  }
  // 面板的位置（標題下方）；只有開著而且是同一個構造時才有內容，換了構造就關掉
  function panel(en) {
    if (!ON) return '';
    if (S && S.en !== en) { stop(); S = null; }
    var open = !!(S && S.open);
    return '<div class="pron-panel" data-pron-panel data-en="' + esc(en) + '"' + (open ? '' : ' hidden') + '>' + (open ? inner() : '') + '</div>';
  }

  if (ON) document.addEventListener('click', onClick);
  api.enabled = ON; api.title = title; api.panel = panel;
  g.VRPron = api;
})(typeof window !== 'undefined' ? window : globalThis);
