// 腳印 VM 的造型與一週配色，給首頁石牆開場的簡易版（shared/gate.js）用。影片版的掌印是算圖時就畫好的，不吃這裡的配色。
// 數字與 scripts/make_icons.py 同一份：改 icon 造型或配色時兩邊一起改（tests/icon_test.py 會比對）。
// 座標系＝icon 的 viewBox 0 0 64 64。
(function () {
  // 配色：tile 底、legs＝M 兩腿、v＝中間的 V、toe＝趾墊外焰、inner＝內焰
  var PAL = {
    E: { tile: '#a34f4b', legs: '#f6efe6', v: '#ffcf3f', toe: '#f6efe6', inner: '#ffcf3f' },
    J: { tile: '#a34f4b', legs: '#f6efe6', v: '#ffcf3f', toe: '#ffcf3f', inner: '#a34f4b' },
    F: { tile: '#2c3442', legs: '#c3cad4', v: '#ff6b5c', toe: '#ff6b5c', inner: '#ffd27a' },
    H: { tile: '#4f4658', legs: '#d9d2de', v: '#ff8a3d', toe: '#d9d2de', inner: '#ff8a3d' },
    I: { tile: '#23282b', legs: '#c98480', v: '#ffd23f', toe: '#c98480', inner: '#ffd23f' },
    K: { tile: '#4d6072', legs: '#e3e8ec', v: '#ffd23f', toe: '#e3e8ec', inner: '#ffd23f' },
    L: { tile: '#5e5049', legs: '#e6dcd3', v: '#4fd0e6', toe: '#e6dcd3', inner: '#4fd0e6' }
  };
  var WEEK = ['L', 'E', 'F', 'H', 'K', 'J', 'I']; // 索引＝getDay()，0＝星期日
  window.HubPaw = {
    VB: 64,
    // 趾墊：雙舌火焰（尖端朝上）；每個趾墊先 translate(x y) rotate(rot) scale(k*side k) 再畫 FLAME／INNER
    FLAME: 'M0.5 -11.5C1.5 -7.5 5.2 -5 5.2 0.4C5.2 3.6 2.9 5.8 0 5.8C-2.9 5.8 -5.2 3.6 -5.2 0.4C-5.2 -2.2 -3.6 -3.6 -2.6 -5.6C-2.2 -4.4 -1.6 -3.8 -0.8 -3.4C-1.6 -6.4 -0.8 -9.4 0.5 -11.5Z',
    INNER: 'M0 -2.6C1.3 -0.8 2.5 0.5 2.5 2.2A2.5 2.5 0 0 1 -2.5 2.2C-2.5 0.5 -1.3 -0.8 0 -2.6Z',
    TOES: [ // 由左到右
      { x: 10.5, y: 27, rot: -38, k: 0.82, side: -1 },
      { x: 24, y: 16, rot: -10, k: 1, side: -1 },
      { x: 40, y: 16, rot: 10, k: 1, side: 1 },
      { x: 53.5, y: 27, rot: 38, k: 0.82, side: 1 }
    ],
    IGNITE: [0, 3, 1, 2], // 點火順序：從兩側往中間（左外、右外、左內、右內）
    LEGS: 'M20 55.5V30M44 30V55.5', // 掌墊字母 M 的兩條腿
    V: 'M20 30 32 50.5 44 30',      // 中間的 V
    STROKE: 6.2,                    // LEGS、V 的線寬（圓頭、圓角）
    PAL: PAL, WEEK: WEEK,
    AREA: 0.15, // 掌印（整個 icon 方框）占畫面面積的比例；使用者 12-16 說「大概 15%，之後微調」，要調只改這個數字
    // 簡易版的掌印與地面在畫面上的位置（CSS px）。影片版改用 HubGate.layout()（照影片「蓋滿」後的位置）
    layout: function (W, H) {
      var s = Math.min(Math.sqrt(this.AREA * W * H), 0.66 * W, 0.5 * H), cx = W / 2, cy = H * 0.47;
      return { s: s, x: cx - s / 2, y: cy - s / 2, cx: cx, cy: cy, floorY: H * 0.84 }; // floorY 以下是積水的石板地
    },
    // 今天的配色（跟 shared/icon.js 同一條規則；localhost 可用 ?iconday=0..6 指定）
    today: function () {
      var day = new Date().getDay(), h = location.hostname;
      if (h === 'localhost' || h === '127.0.0.1') { var m = /[?&]iconday=([0-6])(?:&|$)/.exec(location.search); if (m) day = +m[1]; }
      return PAL[WEEK[day]];
    }
  };
})();
