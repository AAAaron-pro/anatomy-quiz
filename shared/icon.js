// 網站 icon 每天換一組配色（2026-12-13 使用者決定）：依裝置當地的星期幾，把 <link rel="icon"> 換成 icons/icon-N.*（N＝getDay()，0＝星期日）。
// 靜態 HTML 寫的是預設 icon.svg／icon-512.png（配色 F）；這支沒跑或出錯就維持預設。apple-touch-icon 不換（加到主畫面時就固定）。
// 只換 href 結尾的檔名、保留相對前綴，首頁與子資料夾頁面都適用；可重複執行（已換過的 icons/icon-N.* 也能換成新的一天）。
// 測試用：在 localhost／127.0.0.1 可以用網址參數 ?iconday=0..6 指定星期。
(function () {
  var applied = -1;

  function today() {
    var day = new Date().getDay();
    var h = location.hostname;
    if (h === 'localhost' || h === '127.0.0.1') {
      var m = /[?&]iconday=([0-6])(?:&|$)/.exec(location.search);
      if (m) day = +m[1];
    }
    return day;
  }

  function apply() {
    try {
      var day = today();
      if (day === applied) return; // 日期沒變就不動 DOM
      var links = document.querySelectorAll('link[rel="icon"]');
      for (var i = 0; i < links.length; i++) {
        var el = links[i];
        var href = el.getAttribute('href') || '';
        var next = href
          .replace(/(?:icons\/icon-[0-6]|icon)\.svg$/, 'icons/icon-' + day + '.svg')
          .replace(/(?:icons\/icon-[0-6]|icon-512)\.png$/, 'icons/icon-' + day + '.png');
        if (next !== href) {
          el.setAttribute('href', next);
          if (/\.png$/.test(next)) el.setAttribute('sizes', '192x192');
        }
      }
      applied = day;
    } catch (e) { /* 失敗就維持靜態預設 */ }
  }

  apply();
  try {
    // 頁面開著跨過午夜：回到前景時再套一次
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') apply();
    });
  } catch (e) { /* 同上 */ }
})();
