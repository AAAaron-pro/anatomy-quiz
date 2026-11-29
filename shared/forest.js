/* 首頁的線條森林：NTUVM 後面整片會動的森林（風吹樹、日夜、太陽月亮、動物追逐），五個單元藏在裡面。
   滑鼠靠近藏身處 → 跑提示動態、圖標露一點；點下去 → 每個單元用自己的方式整個出現；再點圖標進單元。
   平板沒有滑鼠：左下角「單元」選單，點了鏡頭聚焦過去、跑一次提示、圖標出現。
   介面：HubForest.mount(units, enter)、.view(k)（0＝看不到，1＝完全進入森林）、.open(id, instant) */
(function () {
  'use strict';
  var RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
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
  var LINE = Object.assign({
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
}, {
rabbit: `<g class="F"><path d="M60 150c-12 0-20-8-20-20 0-16 14-30 36-32 14-2 26 2 34 10l10-6c-2-14 0-34 8-40 6 6 4 24 0 38 6-10 16-24 24-24 4 8-6 26-18 34 8 6 12 14 10 22-2 6-8 8-14 8h-8c4 6 6 12 2 18H98l-2-8c-8 4-18 4-26 0z"/></g><circle cx="146" cy="104" r="2.5" class="dot"/><circle cx="42" cy="128" r="8" class="thin"/>`,
squirrel: `<g class="F"><path d="M70 150c-26-6-40-30-34-58 6-24 26-40 46-36 18 4 22 22 14 36-6 10-18 16-22 30"/><path d="M84 150c-4-14 0-30 12-40l6-16c2-8 8-14 16-14l6-12 6 12c8 4 12 12 10 20l-10 6v8c8 10 8 24 0 34-6 4-12 4-16 2l2 8h-12l-2-8z"/></g><circle cx="122" cy="88" r="2.5" class="dot"/><path d="M60 80c6 6 8 16 4 24M50 100c8 2 14 8 14 16" class="thin"/>`,
fox: `<g class="F"><path d="M30 120c10-10 24-14 40-12l48-2 10-20 6-16 8 14 8-12 4 18c8 4 14 10 16 18l-18 6-6 10c-2 8-4 14-8 18l2 28h-10l-4-24H74l-6 24H58l2-28c-12 4-24 4-30-2z"/></g><path d="M30 120c-12 4-20 0-24-8 8-2 16 0 24 8z"/><circle cx="146" cy="104" r="2.5" class="dot"/><path d="M132 112c6 4 12 6 18 4" class="thin"/>`,
hedgehog: `<g class="F"><path d="M40 150c0-30 26-50 60-50 26 0 46 14 52 30l18 10c2 6-2 10-8 10H40z"/></g><path d="M52 122l-8-10M64 112l-4-14M78 106l0-14M94 102l4-14M110 104l8-12M124 110l12-8M136 120l14-2M58 136l-10-4M74 126l-4-10M92 120l2-12M108 120l8-10" class="thin"/><circle cx="158" cy="138" r="2.5" class="dot"/><path d="M60 150v8M120 150v8"/>`,
owl: `<g class="F"><path d="M100 40c-22 0-36 8-38 20l-4-12 14 6c8-4 18-6 28-6s20 2 28 6l14-6-4 12c-2-12-16-20-38-20z"/><path d="M62 60c-4 30-2 70 10 96 8 10 20 14 28 14s20-4 28-14c12-26 14-66 10-96-10 10-24 14-38 14s-28-4-38-14z"/></g><circle cx="84" cy="78" r="12"/><circle cx="116" cy="78" r="12"/><circle cx="84" cy="78" r="4" class="dot"/><circle cx="116" cy="78" r="4" class="dot"/><path d="M96 92l4 8 4-8"/><path d="M80 118c6 4 12 4 18 0M102 118c6 4 12 4 18 0M86 134c6 4 10 4 14 0M104 134c6 4 10 4 14 0" class="thin"/><path d="M40 172h120"/>`,
butterfly: `<g class="F"><path d="M100 100c-10-30-40-50-60-40-14 8-4 36 20 44-20 6-24 30-10 36 16 6 40-10 50-40z"/><path d="M100 100c10-30 40-50 60-40 14 8 4 36-20 44 20 6 24 30 10 36-16 6-40-10-50-40z"/></g><path d="M100 80v50M100 80l-8-14M100 80l8-14"/>`,
flyer: `<path d="M40 110c20-20 40-24 60-6 20-18 40-14 60 6"/><path d="M96 104l4 6 4-6" class="thin"/>`,
sun: `<circle cx="100" cy="100" r="34"/><path d="M100 46V22M100 178v-24M46 100H22M178 100h-24M62 62L46 46M154 154l-16-16M62 138l-16 16M154 46l-16 16"/>`,
moon: `<g class="F"><path d="M120 40c-34 4-58 32-56 64s30 58 62 56c-18-10-30-30-30-54 0-28 10-52 24-66z"/></g><circle cx="128" cy="96" r="3" class="thin"/><circle cx="112" cy="128" r="5" class="thin"/>`,
bush: `<g class="F"><path d="M30 160c-10-18 6-40 26-34 4-22 32-30 46-14 12-18 42-12 46 10 22-4 34 20 22 38z"/></g><path d="M60 140c8-6 18-6 24 0M110 132c8-6 18-6 24 2" class="thin"/>`,
mushroom: `<g class="F"><path d="M86 120h28v40H86z"/><path d="M50 122c0-30 22-50 50-50s50 20 50 50z"/></g><circle cx="80" cy="100" r="6" class="thin"/><circle cx="114" cy="92" r="8" class="thin"/><circle cx="128" cy="110" r="5" class="thin"/>`,
cloud: `<g class="F"><path d="M40 130c-16 0-26-12-22-26 4-12 18-16 28-10 4-20 26-30 44-20 10-16 38-16 48 4 18-4 34 10 30 28 14 4 18 24 0 24z"/></g>`,
  hill: `<path d="M0 185c30-50 70-85 110-85s70 35 90 85z" style="fill:var(--tf);stroke:none"/><path d="M0 185c30-50 70-85 110-85s70 35 90 85"/><path d="M40 150c10-4 20-4 30 0M120 130c10-4 20-4 30 2" class="thin"/>`,
log: `<g class="F"><path d="M30 140h130v30H30z"/><ellipse cx="160" cy="155" rx="12" ry="15"/></g><ellipse cx="160" cy="155" rx="5" ry="7" class="thin"/><path d="M50 150h40M70 160h50" class="thin"/>`
});
  function art(k, extra) { return '<svg viewBox="' + (k === 'hill' ? '0 95 200 90" preserveAspectRatio="none' : '0 0 200 200') + '" aria-hidden="true"' + (extra || '') + '>' + (LINE[k] || '') + '</svg>'; }
  // 單元圖標：五層同一張線稿往後推成立體線框；T 是管狀（外框＋內襯）
  function icon(id, draw) {
    var out = '';
    for (var z = 4; z >= 0; z--) {
      var a = ART[id] || '', outer = '', inner = '';
      a = a.replace(/<path class="T" d="([^"]+)"\/>/g, function (_, d) { outer += '<path d="' + d + '" stroke-width="16"/>'; inner += '<path d="' + d + '" stroke-width="11.5" class="in"/>'; return ''; });
      var s = outer + inner + a;
      if (draw && z === 0) s = s.replace(/<(path|circle|ellipse|rect)\b/g, '<$1 pathLength="1"'); // 神經：最前面那層用「畫出來」的方式出現
      out += '<svg viewBox="0 0 200 200" aria-hidden="true" style="--z:' + z + '">' + s + '</svg>';
    }
    return out;
  }

  // ---------- 場景配置（位置用畫面百分比；band＝前後層，滑鼠視差與大小不同） ----------
  // 藏身處：每個單元一個主題角落與提示動物
  var SPOTS = {
    avian: { x: 14, px: 30, y: 60, w: 19, band: 2, how: 'drop', hint: '樹冠在沙沙作響……' },
    bone: { x: 80, px: 70, y: 11, w: 22, band: 2, how: 'pop', hint: '狗在樹根下挖東西……' },
    repro: { x: 34, px: 36, y: 10, w: 21, band: 2, how: 'grow', hint: '花叢裡有東西在長……' },
    neuro: { x: 62, y: 24, w: 18, band: 1, how: 'draw', hint: '藤蔓的節點在發光……' },
    muscle: { x: 49, y: 40, w: 15, band: 0, how: 'gallop', hint: '山丘後面有馬蹄聲……' }
  };
  // [圖, x%, bottom%, 寬vw, band, 單元色, 動畫類別]
  var PROPS = [
    ['pine', 5, 47, 6, 0, 'neuro', 'sway far'], ['oak', 13, 46, 7, 0, 'bone', 'sway far s2'], ['pine', 24, 48, 5, 0, 'repro', 'sway far'], ['oak', 33, 47, 6, 0, 'avian', 'sway far s3'], ['pine', 43, 49, 5, 0, 'bone', 'sway far'],
    ['oak', 58, 48, 6, 0, 'muscle', 'sway far s2'], ['pine', 70, 47, 6, 0, 'avian', 'sway far'], ['oak', 80, 46, 7, 0, 'repro', 'sway far s3'], ['pine', 90, 48, 6, 0, 'neuro', 'sway far'],
    ['apple', 8, 22, 15, 1, 'repro', 'sway s3'], ['pine', 34, 24, 10, 1, 'muscle', 'sway s2'], ['oak', 82, 24, 14, 1, 'avian', 'sway'],
    ['hill', -6, 30, 58, 0, 'muscle', ''], ['hill', 44, 28, 64, 0, 'neuro', ''],
    ['pine', 2, 38, 8, 0, 'avian', 'sway'], ['oak', 9, 37, 10, 0, 'repro', 'sway'], ['pine', 19, 39, 7, 0, 'neuro', 'sway s2'], ['oak', 28, 40, 9, 0, 'bone', 'sway s3'],
    ['pine', 37, 41, 7, 0, 'muscle', 'sway'], ['pine', 66, 40, 8, 0, 'repro', 'sway s2'], ['oak', 74, 38, 10, 0, 'avian', 'sway'], ['pine', 84, 39, 8, 0, 'neuro', 'sway s3'], ['oak', 92, 37, 10, 0, 'bone', 'sway s2'],
    ['horse', 56, 38, 9, 0, 'muscle', 'paw'],
    ['apple', 20, 18, 17, 1, 'avian', 'sway s2'], ['pine', 46, 20, 12, 1, 'repro', 'sway'], ['oak', 70, 17, 18, 1, 'neuro', 'sway s3'], ['pine', 88, 19, 12, 1, 'muscle', 'sway'],
    ['vine', 58, 20, 11, 1, 'neuro', 'vine'], ['fern', 69, 18, 8, 1, 'neuro', 'sway s2'], ['deer', 74, 16, 11, 1, 'neuro', 'graze'],
    ['bush', 4, 14, 12, 1, 'repro', ''], ['mushroom', 30, 15, 5, 1, 'bone', ''], ['log', 52, 12, 12, 1, 'bone', ''],
    ['oak', -9, -4, 38, 2, 'avian', 'sway big'], ['oak', 74, -6, 34, 2, 'bone', 'sway big s2'],
    ['dog', 66, 4, 11, 2, 'bone', 'dig'], ['cow', 52, 6, 13, 2, 'repro', 'graze'], ['calf', 46, 6, 8, 2, 'repro', 'graze s2'],
    ['flower', 30, 2, 6, 2, 'repro', 'sway s3'], ['flower', 34, 3, 5, 2, 'avian', 'sway'], ['flower', 42, 2, 6, 2, 'muscle', 'sway s2'], ['flower', 47, 1, 5, 2, 'neuro', 'sway s3'],
    ['grass', 0, -2, 14, 2, 'bone', 'sway fast'], ['grass', 22, -3, 12, 2, 'repro', 'sway fast s2'], ['grass', 58, -3, 13, 2, 'avian', 'sway fast'], ['grass', 92, -2, 12, 2, 'neuro', 'sway fast s3'],
    ['fern', 12, 0, 9, 2, 'neuro', 'sway s2'], ['bush', 96, 2, 10, 2, 'muscle', ''],
    ['owl', 12, 52, 5, 2, 'avian', 'owl']
  ];
  // 跑來跑去的動物：[圖, bottom%, 寬vw, 從x, 到x, 秒數, 延遲, 層, 色]；狐狸追兔子、兩隻松鼠互追、刺蝟慢慢走
  var RUN = [
    ['rabbit', 9, 6, -10, 104, 24, 0, 1, 'repro'], ['fox', 9, 8, -10, 104, 24, -1.8, 1, 'bone'],
    ['squirrel', 16, 4.5, 14, 34, 7, 0, 1, 'avian'], ['squirrel', 16, 4, 14, 34, 7, -1.1, 1, 'muscle'],
    ['hedgehog', 1, 5, 10, 60, 46, -12, 2, 'bone'], ['rabbit', 30, 3.5, 60, 96, 15, -6, 0, 'neuro']
  ];
  var CLOUD = [[8, 14, 16, 90, 0], [46, 8, 12, 120, -40], [70, 22, 14, 100, -70]];
  var FLY = [['flyer', 74, 5, 22, 0], ['flyer', 80, 3.5, 30, -9], ['flyer', 70, 4, 26, -17]];
  var BUTTERFLY = [[33, 14, 0], [44, 10, -2.4], [62, 30, -4.1]];

  var root, world, units = {}, onEnter, focused = null, view = 0, bound = false;
  function col(u) { return 'var(--u-' + u + ')'; }
  function el(html) { var d = document.createElement('div'); d.innerHTML = html; return d.firstChild; }

  function mount(list, enter) {
    onEnter = enter;
    list.forEach(function (u) { units[u.id] = u; });
    root = document.getElementById('forest');
    var stars = ''; for (var i = 0; i < 46; i++) stars += '<i style="left:' + ((i * 37.3) % 100).toFixed(1) + '%;top:' + ((i * 17.9) % 46).toFixed(1) + '%;animation-delay:-' + (i % 7) + 's"></i>';
    var h = '<div class="sky day"></div><div class="sky night"></div><div class="stars">' + stars + '</div><div class="orb sun">' + art('sun') + '</div><div class="orb moon">' + art('moon') + '</div><div class="world"><div class="scene">';
    [0, 1, 2].forEach(function (b) {
      h += '<div class="band b' + b + '" data-band="' + b + '">';
      PROPS.forEach(function (p) { if (p[4] === b) h += '<div class="prop ' + p[6] + ' k-' + p[0] + '" style="left:' + p[1] + '%;bottom:' + p[2] + '%;width:calc(var(--fw) * ' + p[3] + ');--c:' + col(p[5]) + ';--sd:-' + ((p[1] * 7) % 6).toFixed(1) + 's">' + art(p[0]) + '</div>'; });
      RUN.forEach(function (r) { if (r[7] === b) h += '<div class="runner" style="bottom:' + r[1] + '%;width:calc(var(--fw) * ' + r[2] + ');--from:calc(var(--fw) * ' + r[3] + ');--to:calc(var(--fw) * ' + r[4] + ');--dur:' + r[5] + 's;--del:' + r[6] + 's;--c:' + col(r[8]) + '"><div class="face">' + art(r[0]) + '</div></div>'; });
      Object.keys(SPOTS).forEach(function (id) {
        var s = SPOTS[id], u = units[id]; if (s.band !== b || !u) return;
        h += '<div class="spot how-' + s.how + (u.ready ? '' : ' soon') + '" data-spot="' + id + '" style="left:' + s.x + '%;bottom:' + s.y + '%;--px:' + (s.px == null ? s.x : s.px) + '%;--w:calc(var(--fw) * ' + s.w + ');--c:' + col(id) + ';--gd:-' + (s.x % 5) + 's">' +
          '<button type="button" class="hide-btn" data-spot-open="' + id + '" aria-label="找找看：' + u.name + '"></button>' +
          '<div class="win"><button type="button" class="ico" data-enter="' + id + '"' + (u.ready ? '' : ' aria-disabled="true"') + ' aria-label="進入' + u.name + '" tabindex="-1">' +
          '<span class="beam"></span><span class="shadow"></span><span class="tilt"><span class="float">' + icon(id, s.how === 'draw') + '</span></span></button></div>' +
          '<div class="ico-cap"><b>' + u.name + '</b><i>' + u.latin + (u.ready ? ' · 已學 ' + u.sum.learned + '/' + u.sum.total : ' · 講義待補') + '</i></div>' +
          '<div class="hint-txt">' + s.hint + '</div></div>';
      });
      if (b === 0) CLOUD.forEach(function (c) { h += '<div class="cloud" style="left:' + c[0] + '%;top:' + c[1] + '%;width:calc(var(--fw) * ' + c[2] + ');--dur:' + c[3] + 's;--del:' + c[4] + 's">' + art('cloud') + '</div>'; });
      if (b === 2) FLY.forEach(function (f) { h += '<div class="flyby" style="top:' + (100 - f[1]) + '%;width:calc(var(--fw) * ' + f[2] + ');--dur:' + f[3] + 's;--del:' + f[4] + 's">' + art(f[0]) + '</div>'; });
      if (b === 2) BUTTERFLY.forEach(function (f) { h += '<div class="bfly" style="left:' + f[0] + '%;bottom:' + f[1] + '%;--del:' + f[2] + 's">' + art('butterfly') + '</div>'; });
      h += '</div>';
    });
    h += '</div></div><button type="button" class="f-menu-btn" aria-expanded="false" aria-controls="fMenu">☰ 單元</button>' +
      '<nav class="f-menu" id="fMenu" aria-label="單元" hidden><div class="f-menu-h">在森林裡找單元</div>' +
      list.map(function (u) { return '<button type="button" data-find="' + u.id + '" style="--c:' + col(u.id) + '"><i></i><span>' + u.name + '</span><small>' + (u.ready ? u.sum.learned + '/' + u.sum.total : '講義待補') + '</small></button>'; }).join('') +
      '</nav><button type="button" class="f-reset" hidden>回到全景</button>';
    root.innerHTML = h;
    world = root.querySelector('.world'); focused = null;
    fit();
    if (!bound) { bound = true; bind(); if (!RM) cycle(); }
    root.classList.toggle('is-day', RM || !root.classList.contains('is-night'));
  }

  // ---------- 日夜：120 秒一輪，太陽月亮沿弧線走 ----------
  function cycle() {
    var T = 120000, t0 = performance.now() - T * 0.12, sun = root.querySelector('.sun'), moon = root.querySelector('.moon'), wasNight = null;
    (function tick(now) {
      if (view > 0.02) {
        var t = ((now - t0) / T) % 1, day = t < 0.6, p = day ? t / 0.6 : (t - 0.6) / 0.4;
        var x = 6 + p * 84, y = 30 - Math.sin(Math.PI * p) * 22;
        (day ? sun : moon).style.transform = 'translate(' + x + 'vw,' + y + 'vh)';
        sun.style.opacity = day ? Math.min(1, Math.sin(Math.PI * p) * 3) : 0;
        moon.style.opacity = day ? 0 : Math.min(1, Math.sin(Math.PI * p) * 3);
        var night = !day && p > 0.04 && p < 0.96;
        if (night !== wasNight) { wasNight = night; root.classList.toggle('is-night', night); root.classList.toggle('is-day', !night); }
      }
      requestAnimationFrame(tick);
    })(t0);
    // 一陣一陣的風：偶爾整片樹搖大一點
    setInterval(function () { if (view < 0.5) return; root.classList.add('gust'); setTimeout(function () { root.classList.remove('gust'); }, 3200); }, 11000);
  }

  // ---------- 互動 ----------
  function spotEl(id) { return root.querySelector('[data-spot="' + id + '"]'); }
  function center(sp) { var r = sp.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }
  function open(id, instant) {
    var sp = spotEl(id); if (!sp) return;
    if (instant) sp.classList.add('instant');
    sp.classList.add('near', 'open');
    sp.querySelector('.ico').tabIndex = 0;
    if (instant) setTimeout(function () { sp.classList.remove('instant'); }, 50);
  }
  function setFocus(id) {
    focused = id;
    var sp = id && spotEl(id);
    if (!sp) { world.style.transform = ''; root.classList.remove('focused'); root.querySelector('.f-reset').hidden = true; return; }
    // 先在沒有縮放的狀態量位置（關掉過渡，否則量到的是動畫中途），再把藏身處拉到畫面中間偏下、放大
    world.style.transition = 'none'; world.style.transform = '';
    var c = center(sp), W = innerWidth, H = innerHeight, k = 1.45;
    world.offsetWidth; world.style.transition = '';
    world.style.transformOrigin = c[0] + 'px ' + c[1] + 'px';
    world.style.transform = 'translate(' + (W / 2 - c[0]) + 'px,' + (H * 0.55 - c[1]) + 'px) scale(' + k + ')';
    root.classList.add('focused'); root.querySelector('.f-reset').hidden = false;
  }
  function find(id) {
    var u = units[id]; if (!u) return;
    setMenu(false); setFocus(id);
    var sp = spotEl(id);
    setTimeout(function () { sp.classList.add('near'); }, RM ? 0 : 700);
    setTimeout(function () { open(id); }, RM ? 0 : 1700); // 聚焦 → 提示事件 → 圖標出現
  }
  // 森林的寬度單位：橫向就是 1vw；直向平板讓場景比畫面寬一點（左右裁掉），才不會上半部空空的
  function fit() { root.style.setProperty('--fw', (Math.max(innerWidth, innerHeight * 1.25) / 100).toFixed(2) + 'px'); root.classList.toggle('portrait', innerWidth < innerHeight); }
  function setMenu(on) { var m = root.querySelector('.f-menu'), b = root.querySelector('.f-menu-btn'); m.hidden = !on; b.setAttribute('aria-expanded', String(on)); }

  function bind() {
    var R = 0.15;
    root.addEventListener('pointermove', function (e) {
      if (e.pointerType === 'touch' || view < 0.9) return; // 觸控沒有「靠近」，改用選單
      // 視差：前景動得多、背景動得少
      var mx = e.clientX / innerWidth - 0.5, my = e.clientY / innerHeight - 0.5;
      root.querySelectorAll('.band').forEach(function (b) { var k = (+b.dataset.band + 1) * 0.9; b.style.translate = (-mx * k) + 'vw ' + (-my * k * 0.5) + 'vh'; });
      root.querySelectorAll('.spot').forEach(function (sp) {
        if (sp.classList.contains('open')) return;
        var c = center(sp), d = Math.hypot((e.clientX - c[0]) / innerWidth, (e.clientY - c[1]) / innerHeight);
        sp.classList.toggle('near', d < R);
      });
    });
    root.addEventListener('click', function (e) {
      var t = e.target, x;
      if ((x = t.closest('.f-menu-btn'))) { setMenu(root.querySelector('.f-menu').hidden); return; }
      if ((x = t.closest('[data-find]'))) { find(x.dataset.find); return; }
      if (t.closest('.f-reset')) { setFocus(null); return; }
      if ((x = t.closest('[data-enter]'))) {
        var sp = x.closest('.spot');
        if (!sp.classList.contains('open')) { open(x.dataset.enter); return; }
        if (!units[x.dataset.enter].ready) { sp.classList.add('nope'); setTimeout(function () { sp.classList.remove('nope'); }, 900); return; }
        onEnter(x.dataset.enter); return;
      }
      if ((x = t.closest('[data-spot-open]'))) { open(x.dataset.spotOpen); return; }
      if (!t.closest('.f-menu')) setMenu(false);
      if (focused && !t.closest('.spot')) setFocus(null);
    });
    addEventListener('keydown', function (e) { if (e.key === 'Escape') { setMenu(false); setFocus(null); } });
    addEventListener('resize', function () { fit(); if (focused) setFocus(focused); });
  }

  window.HubForest = {
    mount: mount, open: open, find: find,
    view: function (k) {
      view = k;
      if (!root) return;
      root.style.opacity = k.toFixed(3);
      root.style.pointerEvents = k > 0.9 ? 'auto' : 'none';
      root.style.transform = 'scale(' + (1 + (1 - Math.min(1, k)) * 0.18).toFixed(4) + ')'; // 從 NTUVM 穿過來時，森林由遠而近
    }
  };
})();
