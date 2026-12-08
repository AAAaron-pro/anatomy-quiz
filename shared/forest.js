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
dog: `<path d="M56 100C46 94 40 82 44 68"/><g class="F"><path d="M56 98C72 92 100 92 122 92C128 86 132 76 136 68C140 60 150 55 160 58L170 63C177 66 183 70 183 77C183 83 177 86 169 86L157 88C151 96 145 104 141 112L138 152H129L126 124L118 126L117 152H108L106 126C98 128 90 128 84 126L84 152H75L72 126L68 124L67 152H58L56 120C52 114 51 106 56 98Z"/><path d="M151 59C142 61 139 73 143 84C150 82 155 71 154 61Z"/></g><circle cx="162" cy="68" r="2.6" class="dot"/><circle cx="182" cy="76" r="2.4" class="dot"/><path d="M92 102C102 106 114 105 122 100" class="thin"/>`,
cow: `<g class="F"><path d="M42 104C42 88 46 74 58 72H128C136 72 142 76 146 82L152 90L160 84L176 88L183 108C183 115 177 118 170 116L158 112L150 108L147 118C145 122 141 124 137 124L139 160H129L125 128H70L66 160H56L54 124C46 120 42 112 42 104Z"/></g><path d="M78 128C80 137 92 137 94 128" /><path d="M160 85C156 77 160 71 167 72M161 92L150 97L157 100" /><circle cx="168" cy="96" r="2.6" class="dot"/><circle cx="178" cy="110" r="1.8" class="dot"/><path d="M68 80C80 76 94 84 89 95C83 103 70 99 69 90ZM106 96C115 92 124 99 120 107C114 113 103 108 106 100ZM60 104C66 102 70 108 66 114" class="thin"/><path d="M42 88C34 98 32 114 34 130M34 130L29 139M34 130L38 140" />`,
calf: `<g class="F"><path d="M60 110c2-8 10-14 20-14h44c6 0 10-4 14-8l6-4 8 4-4 4 4 8c2 8 0 14-6 18l-6 4c0 6-4 10-10 10h-6v34h-8l-4-24H86l-4 24h-8v-30c-8-6-14-16-14-26z"/></g><circle cx="146" cy="96" r="2" class="dot"/>`,
nest: `<path d="M20 120c40 6 120 4 166-10" /><g class="F"><path d="M70 116c0 14 14 22 30 22s30-8 30-22z"/><ellipse cx="92" cy="110" rx="9" ry="11"/><ellipse cx="108" cy="110" rx="9" ry="11"/></g><path d="M72 124c18 4 38 4 56 0M74 130c16 3 34 3 50 0" class="thin"/>`,
perch: `<path d="M10 150c50-8 110-24 170-50M120 124l20-30M60 140l-14-24" /><path d="M140 94c6-4 12-4 16 0M46 116c-6-6-12-6-16-2" class="thin"/>`,
bird: `<g class="F"><path d="M150 96L136 92C133 82 121 79 114 87C109 93 101 99 87 104C71 109 59 115 50 122L28 127L34 133L26 139L50 136C64 146 90 152 109 142C122 135 129 122 133 108L138 101Z"/></g><circle cx="124" cy="90" r="2.5" class="dot"/><path d="M114 108C101 114 85 122 68 136" class="thin"/>`,
deer: `<g class="F"><path d="M48 108C48 98 56 92 68 92H116C122 92 126 88 128 82L134 62C136 56 142 54 148 56L162 64C166 68 166 72 162 74L148 76L142 92C140 100 138 106 134 110L134 160H127L123 118H72L68 160H61L59 116C52 114 48 112 48 108Z"/><path d="M140 58L129 50L137 63Z"/></g><circle cx="152" cy="64" r="2.4" class="dot"/><path d="M142 56C138 44 140 32 148 24M146 34L156 28M144 44L134 38M148 56C150 44 156 36 166 32M158 38L162 28M154 46L164 46"/><path d="M49 102L42 97" />`,
horse: `<path d="M50 94C38 100 33 116 36 136M48 99C41 109 40 121 43 131"/><g class="F"><path d="M50 92C56 84 70 82 84 84H116C124 76 130 62 136 50C140 42 147 38 153 40L157 32L161 42C169 50 176 60 182 70C184 76 180 80 174 78L161 73C155 81 147 91 141 101C140 107 137 111 134 114L136 154H128L124 122L116 121L116 154H108L106 119C94 121 80 121 70 119L72 154H64L60 124L56 122L54 154H46L46 116C44 106 44 98 50 92Z"/><path d="M152 40C144 40 138 46 134 54C130 64 124 74 115 84L108 82C114 76 117 70 119 65L113 64C118 58 122 51 125 45L119 44C126 38 140 35 152 40Z"/></g><circle cx="160" cy="52" r="2.5" class="dot"/>`,
vine: `<path d="M100 196c-4-30-20-50-40-70-14-14-24-34-20-60M80 144c14-10 30-12 46-6M64 112c-12-4-22-14-26-28M52 84c10-10 24-14 38-12"/><g class="F"><circle cx="126" cy="138" r="5"/><circle cx="38" cy="84" r="5"/><circle cx="90" cy="72" r="5"/><circle cx="40" cy="66" r="5"/></g>`
}, {
rabbit: `<g class="F"><path d="M129 93C122 70 122 52 129 43C136 51 139 71 137 92Z"/><path d="M140 91C140 68 147 52 155 48C158 58 151 77 147 93Z"/><path d="M52 152C40 136 46 112 70 104C90 98 112 104 124 116C130 126 128 142 120 152Z"/><circle cx="138" cy="106" r="16"/><circle cx="48" cy="134" r="8"/></g><circle cx="144" cy="102" r="2.4" class="dot"/><circle cx="153" cy="108" r="1.8" class="dot"/><path d="M131 82C130 70 130 60 132 52M144 82C145 70 148 60 151 56M116 152H130M150 112L162 110M150 114L161 117" class="thin"/>`,
squirrel: `<g class="F"><path d="M84 152C46 154 26 118 36 84C46 52 84 40 100 60C110 74 104 94 88 96C96 108 100 128 94 142Z"/><path d="M94 152C88 132 92 114 104 102C108 92 112 86 118 82L120 66L127 77C137 77 145 85 147 95L141 101C139 107 133 111 127 113C135 121 137 137 131 152Z"/></g><circle cx="135" cy="89" r="2.6" class="dot"/><circle cx="140" cy="118" r="6" class="F2"/><path d="M127 113L136 117M102 152H122" /><path d="M48 92C56 80 70 74 82 78M44 112C54 106 66 104 76 108" class="thin"/>`,
fox: `<path class="Ff" d="M68 110C44 100 22 108 12 128C26 134 48 132 70 120Z"/><path d="M12 128C18 123 25 123 30 128" class="thin"/><g class="F"><path d="M58 112C70 102 100 100 122 104C130 96 136 88 140 80L144 62L151 77L159 64L161 81C168 86 176 91 186 96C180 102 170 104 160 104C151 108 145 114 141 122L143 160H134L130 128H100L96 160H87L85 126C73 124 62 120 58 112Z"/></g><circle cx="163" cy="88" r="2.6" class="dot"/><circle cx="186" cy="96" r="2.4" class="dot"/><path d="M146 104C152 110 156 116 156 122" class="thin"/>`,
hedgehog: `<g class="F"><path d="M36 156 L46 152 L36 148 L47 146 L38 140 L48 139 L41 132 L51 133 L45 125 L55 127 L50 119 L61 122 L57 113 L66 118 L65 108 L73 115 L73 105 L80 112 L82 103 L88 111 L91 102 L95 111 L100 103 L103 112 L109 104 L110 114 L118 108 L116 117 L126 112 L122 121 L132 117 L128 126 L138 124 L132 132 L143 131 L142 132 C152 136 164 140 174 146 C172 152 162 154 150 154 L40 154 Z"/></g><circle cx="152" cy="141" r="2.6" class="dot"/><circle cx="175" cy="147" r="2.6" class="dot"/><path d="M60 154v7M76 154v7M118 154v7M134 154v7"/><path d="M70 132l8 6M90 122l4 9M110 124l0 9M84 140l6 4" class="thin"/>`,
owl: `<g class="F"><path d="M70 62L62 34L88 50Z"/><path d="M130 62L138 34L112 50Z"/><path d="M100 44C76 44 62 62 62 92C62 128 78 158 100 164C122 158 138 128 138 92C138 62 124 44 100 44Z"/></g><path d="M100 66C92 56 72 56 70 74C70 92 86 100 100 92C114 100 130 92 130 74C128 56 108 56 100 66Z" class="thin"/><circle cx="86" cy="76" r="9"/><circle cx="114" cy="76" r="9"/><circle cx="86" cy="76" r="3.6" class="dot"/><circle cx="114" cy="76" r="3.6" class="dot"/><path d="M96 88L100 98L104 88"/><path d="M66 100C72 122 78 140 90 156M134 100C128 122 122 140 110 156M90 120c3 3 7 3 10 0M100 120c3 3 7 3 10 0M95 132c3 3 7 3 10 0" class="thin"/><path d="M92 164v8M108 164v8M40 172h120"/>`,
butterfly: `<g class="F"><path d="M100 100c-10-30-40-50-60-40-14 8-4 36 20 44-20 6-24 30-10 36 16 6 40-10 50-40z"/><path d="M100 100c10-30 40-50 60-40 14 8 4 36-20 44 20 6 24 30 10 36-16 6-40-10-50-40z"/></g><path d="M100 80v50M100 80l-8-14M100 80l8-14"/>`,
flyer: `<path d="M40 110c20-20 40-24 60-6 20-18 40-14 60 6"/><path d="M96 104l4 6 4-6" class="thin"/>`,
sun: `<circle cx="100" cy="100" r="34"/><path d="M100 46V22M100 178v-24M46 100H22M178 100h-24M62 62L46 46M154 154l-16-16M62 138l-16 16M154 46l-16 16"/>`,
moon: `<g class="F"><path d="M120 40c-34 4-58 32-56 64s30 58 62 56c-18-10-30-30-30-54 0-28 10-52 24-66z"/></g><circle cx="128" cy="96" r="3" class="thin"/><circle cx="112" cy="128" r="5" class="thin"/>`,
bush: `<g class="F"><path d="M30 160c-10-18 6-40 26-34 4-22 32-30 46-14 12-18 42-12 46 10 22-4 34 20 22 38z"/></g><path d="M60 140c8-6 18-6 24 0M110 132c8-6 18-6 24 2" class="thin"/>`,
mushroom: `<g class="F"><path d="M86 120h28v40H86z"/><path d="M50 122c0-30 22-50 50-50s50 20 50 50z"/></g><circle cx="80" cy="100" r="6" class="thin"/><circle cx="114" cy="92" r="8" class="thin"/><circle cx="128" cy="110" r="5" class="thin"/>`,
cloud: `<g class="F"><path d="M40 130c-16 0-26-12-22-26 4-12 18-16 28-10 4-20 26-30 44-20 10-16 38-16 48 4 18-4 34 10 30 28 14 4 18 24 0 24z"/></g>`,
  hill: `<path d="M0 185c30-50 70-85 110-85s70 35 90 85z" style="fill:var(--tf);stroke:none"/><path d="M0 185c30-50 70-85 110-85s70 35 90 85"/><path d="M40 150c10-4 20-4 30 0M120 130c10-4 20-4 30 2" class="thin"/>`,
duck: `<g class="F"><path d="M40 150C40 128 62 116 92 118L120 118C118 104 124 86 142 84C158 83 168 94 166 106L182 110L166 118C162 126 154 130 148 132C160 140 158 156 140 166C120 178 66 178 48 166C42 162 40 156 40 150Z"/></g><circle cx="150" cy="100" r="3" class="dot"/><path d="M70 140C84 132 104 132 118 140" class="thin"/><path d="M28 182H66M118 184H174" class="thin"/>`,
frog: `<g class="F"><path d="M50 170C44 140 62 112 96 106C104 92 120 88 130 96C142 88 158 94 158 108C170 118 172 140 162 156C150 172 120 176 96 176C76 176 56 176 50 170Z"/></g><circle cx="130" cy="98" r="5"/><circle cx="148" cy="102" r="5"/><circle cx="131" cy="99" r="2" class="dot"/><circle cx="149" cy="103" r="2" class="dot"/><path d="M128 128C138 134 150 132 158 124" class="thin"/><path d="M62 164C52 176 40 182 30 186H60M118 176L114 188H136"/>`,
sheep: `<g class="F"><path d="M46 118C38 104 50 88 66 92C70 78 90 74 100 84C110 72 132 76 136 90C150 88 160 102 154 114C164 124 156 142 140 140C132 152 112 154 102 144C92 154 70 152 64 140C48 144 38 130 46 118Z"/><path d="M146 96C150 84 164 80 174 86C182 92 182 108 172 114C164 118 152 114 148 108Z"/></g><circle cx="168" cy="96" r="3" class="dot"/><path d="M150 92L140 86" class="thin"/><path d="M72 146V184M92 150V186M120 150V186M138 142V182"/>`,
pig: `<g class="F"><path d="M40 120C40 96 62 84 96 84H128C150 84 164 96 168 108L184 110C188 120 186 132 180 136L166 136C160 148 146 156 128 158H90C60 158 40 146 40 120Z"/></g><path d="M150 88L156 72L166 90"/><circle cx="160" cy="108" r="3" class="dot"/><ellipse cx="182" cy="123" rx="3" ry="6" class="thin"/><path d="M40 116C30 112 28 104 34 100C38 98 40 104 36 108" class="thin"/><path d="M66 154V184M86 158V186M128 158V186M148 152V182"/>`,
bear: `<g class="F"><path d="M30 140C28 106 52 80 90 76C110 74 124 78 134 84C140 70 154 64 166 70C180 76 186 92 180 106C176 116 168 120 158 120C152 132 150 150 148 166H128L124 146C110 150 86 150 72 146L70 168H50C40 160 32 152 30 140Z"/><circle cx="152" cy="68" r="8"/></g><circle cx="166" cy="90" r="3" class="dot"/><ellipse cx="181" cy="100" rx="4" ry="3" class="dot"/><path d="M50 168H72M128 168H150"/>`,
cat: `<g class="F"><path d="M70 180C58 150 64 116 88 104C84 86 92 70 106 66L112 46L124 62C132 62 138 62 144 64L158 46L160 70C168 80 166 98 154 106C150 108 146 110 140 110C150 128 152 156 140 180Z"/></g><circle cx="128" cy="84" r="3" class="dot"/><circle cx="150" cy="84" r="3" class="dot"/><path d="M136 96L140 100L144 96M120 98H104M120 102L106 108" class="thin"/><path d="M70 178C40 180 28 160 40 146C48 138 58 144 54 152"/>`,
hen: `<g class="F"><path d="M40 110C50 90 60 80 70 86C80 70 104 66 118 80C124 64 136 52 150 56C162 60 166 72 162 84L176 90L162 96C158 120 140 140 110 146C80 150 52 140 40 110Z"/></g><path d="M146 52C148 44 156 44 156 52C160 46 166 50 162 58"/><circle cx="150" cy="72" r="3" class="dot"/><path d="M156 98C160 104 158 110 152 110" class="thin"/><path d="M78 108C92 118 110 118 120 108" class="thin"/><path d="M96 146V180L88 186M96 180L104 186M120 142V178L112 186M120 178L128 186"/>`,
chick: `<g class="F"><circle cx="96" cy="128" r="40"/><circle cx="132" cy="92" r="24"/></g><circle cx="138" cy="86" r="3" class="dot"/><path d="M154 92L168 96L154 100"/><path d="M70 126C82 136 98 136 108 126" class="thin"/><path d="M88 168V186M108 168V186"/>`,
turtle: `<g class="F"><path d="M40 150C40 110 70 90 104 90C138 90 164 112 164 150Z"/><path d="M160 136C164 124 176 120 186 126C194 132 192 146 180 148L164 148Z"/></g><circle cx="180" cy="134" r="2.5" class="dot"/><path d="M60 150L80 112H128L148 150M80 112L104 92L128 112M60 150H148" class="thin"/><path d="M58 150L52 168H70L72 152M130 152L132 168H150L146 150"/><path d="M40 146L26 152"/>`,
snail: `<g class="F"><path d="M30 176C40 164 56 160 70 160H150C162 160 166 150 164 138L170 110L176 112L172 138C176 160 166 176 146 178Z"/><circle cx="96" cy="120" r="44"/></g><path d="M96 92C120 92 128 118 112 130C100 138 86 128 90 116C94 108 104 110 104 118" class="thin"/><path d="M164 114L158 90M170 112L176 88"/><circle cx="158" cy="88" r="3" class="dot"/><circle cx="176" cy="86" r="3" class="dot"/>`,
log: `<g class="F"><path d="M30 140h130v30H30z"/><ellipse cx="160" cy="155" rx="12" ry="15"/></g><ellipse cx="160" cy="155" rx="5" ry="7" class="thin"/><path d="M50 150h40M70 160h50" class="thin"/>`
});
  // 上鎖單元的鎖鍊：兩條斜纏的鏈環＋一個鎖頭，線條風格，蓋在圖示上
  var CHAIN = (function () {
    var o = '';
    [[22, 46, 178, 160], [178, 46, 22, 160]].forEach(function (l) {
      var a = Math.atan2(l[3] - l[1], l[2] - l[0]) * 180 / Math.PI;
      for (var i = 0; i <= 8; i++) { var x = l[0] + (l[2] - l[0]) * i / 8, y = l[1] + (l[3] - l[1]) * i / 8; o += '<ellipse cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" rx="' + (i % 2 ? 9 : 10.5) + '" ry="' + (i % 2 ? 2.2 : 5.5) + '" transform="rotate(' + a.toFixed(1) + ' ' + x.toFixed(1) + ' ' + y.toFixed(1) + ')"/>'; }
    });
    return '<svg class="chain" viewBox="0 0 200 200" aria-hidden="true">' + o + '<path d="M88 112v-12a12 12 0 0 1 24 0v12"/><rect x="80" y="112" width="40" height="32" rx="6"/><path d="M100 124v8"/></svg>';
  })();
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

  // ---------- 場景（12-08 使用者：視角拉遠五倍、更俯視、天空少一點、畫面要滿滿的東西） ----------
  // 用固定亂數種子生成一整片地景：地平線在畫面上方 HZ%，往下是越來越近的地面。
  // 座標：x＝場景寬度 %（1% ＝ 1fw），y＝畫面由上往下 %；物件大小照深度縮放（越遠越小）
  var HZ = 24; // 12-08 使用者：15% 太俯視，地平線往下、遠近差加大
  function rng(seed) { return function () { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }; }
  function depth(y) { return Math.max(0, Math.min(1, (y - HZ) / (100 - HZ))); }
  function persp(y) { return 0.3 + 0.7 * Math.pow(depth(y), 1.15); }
  function bandOf(y) { var v = depth(y); return v < 0.34 ? 0 : v < 0.67 ? 1 : 2; }
  // 單元：放在不同區域，一直看得到；y＝圖示底部的位置；px＝直向平板的 x（場景左右會裁掉，往內收才看得到）
  var SPOTS = {
    avian: { x: 16, px: 27, y: 46, w: 6.5, how: 'drop' },
    muscle: { x: 44, y: 40, w: 6, how: 'gallop' },
    neuro: { x: 79, px: 71, y: 47, w: 6.5, how: 'draw' },
    repro: { x: 30, y: 77, w: 7, how: 'grow' },
    bone: { x: 72, y: 83, w: 7.5, how: 'pop' }
  };
  Object.keys(SPOTS).forEach(function (id) { var s = SPOTS[id]; s.band = bandOf(s.y); s.gy = s.y; s.y = 100 - s.gy; s.hint = ['點一下進入', '點一下進入']; });
  var PONDS = [{ x: 55, y: 60, rx: 8.5, ry: 3.6 }, { x: 12, y: 87, rx: 4.6, ry: 2.2 }, { x: 88, y: 33, rx: 3.2, ry: 1.1 }];
  function roadX(y) { return 58 + 9 * Math.sin((y - HZ) / 13) - 6 * depth(y); }
  function roadW(y) { return 0.5 + 5.5 * depth(y); }
  var R = rng(20261208), OCC = [], PROPS = [];
  function free(x, y, r) { for (var i = 0; i < OCC.length; i++) { var o = OCC[i]; if (Math.hypot(x - o[0], (y - o[1]) * 0.7) < r + o[2]) return false; } return true; }
  function take(x, y, r) { OCC.push([x, y, r]); }
  Object.keys(SPOTS).forEach(function (id) { var s = SPOTS[id]; [s.x].concat(s.px == null ? [] : [s.px]).forEach(function (x) { take(x, s.gy - 3, 7); take(x, s.gy + 2.5, 6); }); });
  PONDS.forEach(function (p) { take(p.x, p.y, Math.max(p.rx, p.ry * 1.4) + 0.6); });
  for (var ry = HZ + 2; ry < 102; ry += 1.5) take(roadX(ry), ry, roadW(ry) / 2 + 0.4);
  var UC = ['neuro', 'bone', 'repro', 'avian', 'muscle'];
  // [圖, 中心x, 底部y, 前景寬度(fw), 類別]
  function add(art, x, y, w, cls, r) {
    var s = persp(y), ww = w * s, rr = r == null ? ww * 0.38 : r * s;
    if (!free(x, y, rr)) return false;
    take(x, y, rr);
    PROPS.push([art, +(x - ww / 2).toFixed(2), +(100 - y).toFixed(2), +ww.toFixed(2), bandOf(y), UC[PROPS.length % 5], cls || '', y]);
    return true;
  }
  // 地平線上的遠景樹林（很小、很淡、不動）
  for (var hx = -3; hx < 103; hx += 1.7) PROPS.push([R() < 0.6 ? 'pine' : 'oak', +(hx + R() * 0.6).toFixed(2), +(100 - HZ - 0.4 - R() * 2.2).toFixed(2), +(1.5 + R() * 0.7).toFixed(2), 0, UC[Math.floor(hx + 3) % 5], 'far dense', HZ]);
  // 一叢叢樹林
  for (var g = 0; g < 24; g++) {
    var gx = R() * 104 - 2, gy = HZ + 3 + R() * 84, gr = (5 + R() * 7) * persp(gy), n = 18 + Math.floor(R() * 18);
    for (var t = 0; t < n * 3 && n > 0; t++) {
      var a = R() * Math.PI * 2, d = Math.sqrt(R()) * gr, tx = gx + Math.cos(a) * d, ty = gy + Math.sin(a) * d * 0.6;
      if (ty < HZ + 2 || ty > 104) continue;
      var kind = R(), tk = kind < 0.45 ? 'pine' : kind < 0.85 ? 'oak' : 'apple';
      if (add(tk, tx, ty, tk === 'pine' ? 5 : 7, bandOf(ty) === 2 && R() < 0.15 ? 'sway' : '', tk === 'pine' ? 1 : 1.5)) n--; // 樹林裡樹可以互相疊一點，才像一整片
    }
  }
  // 零星的樹
  for (var st = 0; st < 260; st++) { var qx = R() * 104 - 2, qy = HZ + 3 + R() * 86, k2 = R(); add(k2 < 0.5 ? 'pine' : 'oak', qx, qy, k2 < 0.5 ? 4.5 : 6.5, ''); }
  // 動物：一群一群放在空地上
  function herd(art, cx, cy, n, w, spread, cls) { var c = 0; for (var i = 0; i < n * 8 && c < n; i++) if (add(art, cx + (R() - 0.5) * spread, cy + (R() - 0.5) * spread * 0.45, w, i % 3 === 0 ? cls : '', w * 0.3)) c++; }
  herd('sheep', 34, 50, 12, 2.4, 16, 'graze'); herd('sheep', 90, 66, 8, 2.4, 12, 'graze'); herd('sheep', 8, 30, 6, 2.4, 10, '');
  herd('cow', 64, 74, 6, 3.6, 14, 'graze'); herd('calf', 64, 76, 3, 2.6, 10, ''); herd('cow', 24, 62, 3, 3.6, 10, ''); herd('horse', 40, 96, 2, 3.8, 10, 'paw');
  herd('horse', 66, 38, 3, 3.8, 12, 'paw'); herd('deer', 22, 30, 3, 3.4, 12, 'graze'); herd('deer', 92, 44, 2, 3.4, 8, 'graze');
  herd('pig', 88, 82, 3, 2.6, 8, 'graze'); herd('hen', 20, 92, 2, 2, 8, 'graze'); herd('chick', 22, 94, 5, 1, 8, '');
  herd('rabbit', 40, 62, 4, 1.8, 16, ''); herd('rabbit', 8, 60, 3, 1.8, 10, ''); herd('rabbit', 84, 56, 3, 1.8, 10, ''); herd('deer', 50, 24, 3, 3.4, 10, 'graze'); herd('pig', 4, 96, 2, 2.6, 6, ''); herd('hen', 94, 94, 2, 2, 6, ''); herd('chick', 92, 96, 4, 1, 6, ''); herd('cat', 86, 38, 1, 2, 4, ''); herd('fox', 70, 30, 1, 2.6, 6, ''); herd('fox', 6, 40, 1, 2.6, 6, '');
  herd('bear', 34, 22, 1, 3.6, 6, ''); herd('bear', 96, 30, 1, 3.6, 6, ''); herd('dog', 80, 92, 1, 2.6, 6, 'dig'); herd('cat', 46, 88, 1, 2, 6, '');
  herd('turtle', 18, 85, 1, 1.8, 4, ''); herd('snail', 52, 96, 2, 1.1, 10, ''); herd('hedgehog', 4, 74, 1, 1.8, 6, ''); herd('owl', 58, 22, 1, 1.6, 6, 'owl');
  herd('squirrel', 28, 58, 2, 1.3, 8, ''); herd('frog', 47, 63, 2, 1.1, 3, ''); herd('frog', 16, 89, 1, 1.1, 3, '');
  // 池塘裡的鴨子（直接放在水面上，不檢查空位）
  [[50, 59.6, 2.6, 'bob'], [55, 61, 2.2, 'bob s2'], [59.5, 59.4, 2.4, 'bob'], [12, 87.4, 2.2, 'bob s2'], [87.6, 33, 2, 'bob']].forEach(function (d) { var s = persp(d[1]), ww = d[2] * s; PROPS.push(['duck', +(d[0] - ww / 2).toFixed(2), +(100 - d[1] - ww * 0.2).toFixed(2), +ww.toFixed(2), bandOf(d[1]), 'avian', d[3], d[1]]); });
  // 林下：灌木、花、草、蕨、蘑菇、木頭
  for (var u = 0; u < 320; u++) { var ux = R() * 104 - 2, uy = HZ + 4 + R() * 86, k3 = R(); add(k3 < 0.22 ? 'bush' : k3 < 0.5 ? 'flower' : k3 < 0.72 ? 'grass' : k3 < 0.86 ? 'fern' : k3 < 0.95 ? 'mushroom' : 'log', ux, uy, k3 < 0.22 ? 3.4 : k3 < 0.5 ? 1.5 : k3 < 0.72 ? 2.6 : k3 < 0.86 ? 2.2 : k3 < 0.95 ? 1.2 : 3, ''); }
  PROPS.sort(function (a, b) { return a[7] - b[7]; }); // 遠的先畫，近的蓋在上面
  // 跑來跑去的動物：[圖, bottom%, 寬fw, 從x, 到x, 秒數, 延遲, 層, 色]
  var RUN = [
    ['rabbit', 6, 1.7, -4, 104, 30, -2.2, 2, 'repro'], ['fox', 6, 2.5, -4, 104, 30, 0, 2, 'bone'],
    ['squirrel', 44, 1, 24, 34, 8, 0, 1, 'avian'], ['squirrel', 44, 0.9, 24, 34, 8, -1.2, 1, 'muscle'],
    ['hedgehog', 2, 1.6, 36, 62, 50, -14, 2, 'bone'], ['rabbit', 72, 0.9, 60, 92, 18, -6, 0, 'neuro']
  ];
  var CLOUD = [[6, 1, 7, 90, 0], [40, 0, 6, 120, -40], [72, 2, 6.5, 100, -70]];
  var FLY = [['flyer', 88, 2.4, 22, 0], ['flyer', 80, 1.8, 30, -9], ['flyer', 70, 2, 26, -17]];
  var BUTTERFLY = [[26, 40, 0], [48, 30, -2.4], [74, 22, -4.1], [60, 70, -1.3]];

  var root, world, units = {}, onEnter, focused = null, view = 0, bound = false;
  function col(u) { return 'var(--u-' + u + ')'; }
  function locked(id) { return !!(window.hubLocked && window.hubLocked(id)); }
  function lockTxt(id) { return units[id] && units[id].ready ? '校正中，還不能進入' : '講義待補，還不能進入'; }
  function el(html) { var d = document.createElement('div'); d.innerHTML = html; return d.firstChild; }

  // 地面（只用線條、留白）：地平線兩道稜線、零星的草地短弧線（越遠越短越密）、彎曲小路、三個池塘
  function sx(x) { return ((x + 10) / 1.2).toFixed(2); }
  function arcAt(x, y, len, bow) { return 'M' + sx(x - len / 2) + ' ' + (y + bow).toFixed(2) + ' Q' + sx(x) + ' ' + (y - bow).toFixed(2) + ' ' + sx(x + len / 2) + ' ' + (y + bow * 0.6).toFixed(2); }
  function pondPath(p) {
    var P = function (deg) { var a = deg * Math.PI / 180; return sx(p.x + p.rx * Math.cos(a)) + ' ' + (p.y + p.ry * Math.sin(a)).toFixed(2); }, A = ' A' + (p.rx / 1.2).toFixed(2) + ' ' + p.ry + ' 0 0 1 ';
    var rim = 'M' + P(180) + A + P(360) + ' M' + P(0) + A + P(58) + ' M' + P(122) + A + P(180);
    var rip = 'M' + sx(p.x - p.rx * 0.5) + ' ' + (p.y - p.ry * 0.1).toFixed(2) + ' H' + sx(p.x - p.rx * 0.15) + ' M' + sx(p.x + p.rx * 0.1) + ' ' + (p.y + p.ry * 0.35).toFixed(2) + ' H' + sx(p.x + p.rx * 0.45) + ' M' + sx(p.x - p.rx * 0.25) + ' ' + (p.y + p.ry * 0.62).toFixed(2) + ' H' + sx(p.x + p.rx * 0.05);
    var rx = p.x + p.rx * 0.55, ry0 = p.y - p.ry * 0.55, rh = p.ry * 0.9; // 對岸一棵樹的倒影（倒過來的三角）
    var refl = 'M' + sx(rx - p.rx * 0.08) + ' ' + ry0.toFixed(2) + ' L' + sx(rx) + ' ' + (ry0 + rh).toFixed(2) + ' L' + sx(rx + p.rx * 0.08) + ' ' + ry0.toFixed(2);
    return '<g class="pond"><path d="' + rim + '"/><path class="rip" d="' + rip + '"/><path class="refl" d="' + refl + '"/></g>';
  }
  var GROUND = (function () {
    var G = rng(7), d = '', i;
    // 遠山稜線：兩道起伏的線
    [[HZ - 0.2, 1.6, 0.6], [HZ + 1.2, 1, 2.1]].forEach(function (r) { d += 'M' + sx(-10); for (var x = -10; x <= 110; x += 4) d += ' L' + sx(x) + ' ' + (r[0] - r[1] * Math.abs(Math.sin(x / 9 + r[2])) - 0.5 * Math.sin(x / 3.1)).toFixed(2); d += ' '; });
    for (i = 0; i < 160; i++) { var y = HZ + 3 + Math.pow(G(), 0.8) * 86, x = G() * 110 - 5, s = persp(y); if (free(x, y, 0.4)) d += arcAt(x, y, (2 + G() * 4) * s, 0.25 + G() * 0.3 * s) + ' '; }
    var L = '', Rr = '', y2;
    for (y2 = 101; y2 >= HZ + 1.5; y2 -= 1.5) { var c = roadX(y2), w = roadW(y2) / 2; L += (L ? ' L' : 'M') + sx(c - w) + ' ' + y2.toFixed(2); Rr += (Rr ? ' L' : 'M') + sx(c + w) + ' ' + y2.toFixed(2); }
    return '<svg class="ground g1" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="' + d + '"/><path class="road" d="' + L + '"/><path class="road" d="' + Rr + '"/>' + PONDS.map(pondPath).join('') + '</svg>';
  })();
  var REACT = { horse: 'look', deer: 'hop', cow: 'look', calf: 'hop', dog: 'hop', owl: 'look', rabbit: 'hop', squirrel: 'hop', fox: 'look', hedgehog: 'hide', duck: 'swim', frog: 'hop', sheep: 'look', pig: 'look', bear: 'look', cat: 'hop', hen: 'look', chick: 'hop', turtle: 'hide', snail: 'hide' };
  function crCls(k) { return REACT[k] ? ' critter r-' + REACT[k] : ''; }
  function mount(list, enter) {
    onEnter = enter;
    list.forEach(function (u) { units[u.id] = u; });
    root = document.getElementById('forest');
    var stars = ''; for (var i = 0; i < 60; i++) stars += '<i' + (i % 3 ? ' class="s"' : '') + ' style="left:' + ((i * 37.3) % 100).toFixed(1) + '%;top:' + ((i * i * 0.61 + i * 3.7) % (HZ - 2)).toFixed(1) + '%;--s:' + (2 + i % 3) + 'px;--t:' + (1.6 + (i * 0.37) % 3).toFixed(2) + 's;animation-delay:-' + ((i * 0.53) % 4).toFixed(2) + 's"></i>';
    var h = '<div class="sky day"></div><div class="sky night"></div><div class="stars">' + stars + '</div><div class="orb sun">' + art('sun') + '</div><div class="orb moon"><svg viewBox="0 0 200 200" aria-hidden="true"><circle cx="100" cy="100" r="80" class="dark"/><path class="lit" d=""/></svg></div><div class="world"><div class="scene">';
    [0, 1, 2].forEach(function (b) {
      h += '<div class="band b' + b + '" data-band="' + b + '">' + (b === 0 ? GROUND : '');
      PROPS.forEach(function (p) { if (p[4] === b) h += '<div class="prop ' + p[6] + ' k-' + p[0] + crCls(p[0]) + '" style="left:' + p[1] + '%;bottom:' + p[2] + '%;width:calc(var(--fw) * ' + p[3] + ');--c:' + col(p[5]) + ';--sd:-' + ((p[1] * 7) % 6).toFixed(1) + 's">' + art(p[0]) + '</div>'; });
      RUN.forEach(function (r) { if (r[7] === b) h += '<div class="runner' + crCls(r[0]) + '" style="bottom:' + r[1] + '%;width:calc(var(--fw) * ' + r[2] + ');--from:calc(var(--fw) * ' + r[3] + ');--to:calc(var(--fw) * ' + r[4] + ');--dur:' + r[5] + 's;--del:' + r[6] + 's;--c:' + col(r[8]) + '"><div class="face">' + art(r[0]) + '</div></div>'; });
      Object.keys(SPOTS).forEach(function (id) {
        var s = SPOTS[id], u = units[id]; if (s.band !== b || !u) return;
        var lk = locked(id);
        h += '<div class="spot open near how-' + s.how + (u.ready ? '' : ' soon') + (lk ? ' locked' : '') + '" data-spot="' + id + '" style="left:' + s.x + '%;bottom:' + s.y + '%;--px:' + (s.px == null ? s.x : s.px) + '%;--py:' + (s.py == null ? s.y : s.py) + '%;--w:calc(var(--fw) * ' + s.w + ');--c:' + (lk ? 'var(--lock)' : col(id)) + ';--gd:-' + ((s.x % 15) / 10).toFixed(1) + 's">' +
          '<button type="button" class="hide-btn" data-spot-open="' + id + '" aria-label="' + (lk ? u.name + '：' + lockTxt(id) : '找找看：' + u.name) + '"></button>' +
          '<div class="win"><button type="button" class="ico" data-enter="' + id + '"' + (u.ready && !lk ? '' : ' aria-disabled="true"') + ' aria-label="' + (lk ? u.name + '（' + lockTxt(id) + '）' : '進入' + u.name) + '">' +
          '<span class="beam"></span><span class="shadow"></span><span class="tilt"><span class="float">' + icon(id, s.how === 'draw') + '</span></span>' + (lk ? CHAIN : '') + '</button></div>' +
          '<div class="ico-cap"><b>' + u.name + '</b><i>' + (lk ? (u.ready ? '校正中' : '講義待補') : u.latin + (u.ready ? ' · 已學 ' + u.sum.learned + '/' + u.sum.total : ' · 講義待補')) + '</i></div>' +
          (lk ? '' : '<i class="ff"></i><i class="ff f2"></i>') + // 夜裡繞著藏身處飛的螢火蟲（上鎖的沒有）
          '<div class="hint-txt">' + (lk ? lockTxt(id) : s.hint[0]) + '</div></div>';
      });
      if (b === 0) CLOUD.forEach(function (c) { h += '<div class="cloud" style="left:' + c[0] + '%;top:' + c[1] + '%;width:calc(var(--fw) * ' + c[2] + ');--dur:' + c[3] + 's;--del:' + c[4] + 's">' + art('cloud') + '</div>'; });
      if (b === 2) FLY.forEach(function (f) { h += '<div class="flyby" style="top:' + (100 - f[1]) + '%;width:calc(var(--fw) * ' + f[2] + ');--dur:' + f[3] + 's;--del:' + f[4] + 's">' + art(f[0]) + '</div>'; });
      if (b === 2) BUTTERFLY.forEach(function (f) { h += '<div class="bfly" style="left:' + f[0] + '%;bottom:' + f[1] + '%;--del:' + f[2] + 's">' + art('butterfly') + '</div>'; });
      h += '</div>';
    });
    h += '</div></div><button type="button" class="f-menu-btn" aria-expanded="false" aria-controls="fMenu">單元</button>' +
      '<nav class="f-menu" id="fMenu" aria-label="單元" hidden><div class="f-menu-h">在森林裡找單元</div>' +
      list.map(function (u) { var lk = locked(u.id); return '<button type="button" data-find="' + u.id + '"' + (lk ? ' aria-disabled="true" class="lk"' : '') + ' style="--c:' + (lk ? 'var(--lock)' : col(u.id)) + '"><i></i><span>' + u.name + '</span><small>' + (lk ? (u.ready ? '🔒 校正中' : '🔒 講義待補') : u.ready ? u.sum.learned + '/' + u.sum.total : '講義待補') + '</small></button>'; }).join('') +
      '</nav><button type="button" class="f-reset" hidden>縮回全景</button><div class="f-guide" role="status"></div>';
    root.innerHTML = h;
    world = root.querySelector('.world'); focused = null; centers = null; bands = [].slice.call(root.querySelectorAll('.band'));
    fit();
    if (!bound) { bound = true; bind(); cycle(); }
    root.classList.toggle('is-day', RM || !root.classList.contains('is-night'));
  }

  // ---------- 太陽與月亮：用台北（北緯 25.03°、東經 121.56°）此刻的實際高度角與方位角（SunCalc 的低精度公式） ----------
  var RAD = Math.PI / 180, OBL = RAD * 23.4397, LAT = 25.03, LNG = 121.56;
  function days(d) { return d.valueOf() / 864e5 - 0.5 + 2440588 - 2451545; }
  function ra(l, b) { return Math.atan2(Math.sin(l) * Math.cos(OBL) - Math.tan(b) * Math.sin(OBL), Math.cos(l)); }
  function dec(l, b) { return Math.asin(Math.sin(b) * Math.cos(OBL) + Math.cos(b) * Math.sin(OBL) * Math.sin(l)); }
  function sunC(d) { var M = RAD * (357.5291 + 0.98560028 * d), L = M + RAD * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M)) + RAD * 102.9372 + Math.PI; return { dec: dec(L, 0), ra: ra(L, 0) }; }
  function moonC(d) { var L = RAD * (218.316 + 13.176396 * d), M = RAD * (134.963 + 13.064993 * d), F = RAD * (93.272 + 13.229350 * d), l = L + RAD * 6.289 * Math.sin(M), b = RAD * 5.128 * Math.sin(F); return { ra: ra(l, b), dec: dec(l, b), dist: 385001 - 20905 * Math.cos(M) }; }
  function horiz(c, d) { var H = RAD * (280.16 + 360.9856235 * d) + RAD * LNG - c.ra, phi = RAD * LAT; return { az: Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(c.dec) * Math.cos(phi)), alt: Math.asin(Math.sin(phi) * Math.sin(c.dec) + Math.cos(phi) * Math.cos(c.dec) * Math.cos(H)) }; }
  function sky(date) {
    var d = days(date), s = sunC(d), m = moonC(d), sd = 149598000;
    var phi = Math.acos(Math.sin(s.dec) * Math.sin(m.dec) + Math.cos(s.dec) * Math.cos(m.dec) * Math.cos(s.ra - m.ra));
    var inc = Math.atan2(sd * Math.sin(phi), m.dist - sd * Math.cos(phi));
    var ang = Math.atan2(Math.cos(s.dec) * Math.sin(s.ra - m.ra), Math.sin(s.dec) * Math.cos(m.dec) - Math.cos(s.dec) * Math.sin(m.dec) * Math.cos(s.ra - m.ra));
    return { sun: horiz(s, d), moon: horiz(m, d), frac: (1 + Math.cos(inc)) / 2, phase: 0.5 + 0.5 * inc * (ang < 0 ? -1 : 1) / Math.PI };
  }
  // 月相：亮面＝外緣半圓＋明暗界線（橢圓弧）；上弦亮右邊、下弦亮左邊
  function moonPath(f, phase) {
    var r = 80, wax = phase < 0.5, rx = Math.abs(1 - 2 * f) * r;
    var so = wax ? 1 : 0, st = f < 0.5 ? (wax ? 0 : 1) : (wax ? 1 : 0);
    return 'M100 ' + (100 - r) + 'A' + r + ' ' + r + ' 0 0 ' + so + ' 100 ' + (100 + r) + 'A' + rx.toFixed(1) + ' ' + r + ' 0 0 ' + st + ' 100 ' + (100 - r) + 'Z';
  }
  function place(el, p) {
    // 面向南方看天空：東在左、西在右；方位角從正南起算、往西為正。地平線＝遠山稜線（畫面 44% 高），天頂在 8%；落到山後就不畫，免得疊在樹和動物上
    var alt = p.alt / RAD, x = Math.max(7, Math.min(93, 50 + p.az / (Math.PI / 2) * 40)), y = HZ - 1 - Math.max(0, alt) / 90 * (HZ - 4); // 地平線＝HZ
    el.style.transform = 'translate(' + x.toFixed(2) + 'vw,' + y.toFixed(2) + 'vh)';
    el.style.opacity = alt > 1 ? 1 : 0;
  }
  // 網址加 ?at=2026-11-30T12:00 可以看指定時刻的天空（驗收白天／夜晚用）
  var AT = /[?&]at=([^&]+)/.exec(location.search), now = function () { var d = AT && new Date(decodeURIComponent(AT[1])); return d && !isNaN(d) ? d : new Date(); };
  function cycle() {
    var sunEl = root.querySelector('.sun'), moonEl = root.querySelector('.moon');
    function tick() {
      var k = sky(now()), alt = k.sun.alt / RAD;
      place(sunEl, k.sun); place(moonEl, k.moon);
      moonEl.querySelector('.lit').setAttribute('d', moonPath(k.frac, k.phase));
      root.classList.toggle('is-night', alt < -4); root.classList.toggle('is-day', alt >= -4);
      document.documentElement.classList.toggle('sky-night', alt < -4); // 頂端按鈕在夜空上改深色
      root.classList.toggle('is-dusk', alt > -6 && alt < 6); // 日出日落前後：天空偏暖
    }
    tick(); setInterval(tick, 60000);
    // 一陣一陣的風：偶爾整片樹搖大一點
    setInterval(function () { if (view < 0.5) return; root.classList.add('gust'); setTimeout(function () { root.classList.remove('gust'); }, 3200); }, 11000);
  }
  window.HubSky = sky; // 給測試用

  // ---------- 互動 ----------
  function spotEl(id) { return root.querySelector('[data-spot="' + id + '"]'); }
  function center(sp) { var r = sp.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }
  function open(id, instant) {
    var sp = spotEl(id); if (!sp) return;
    if (instant) { sp.classList.add('instant'); setTimeout(function () { sp.classList.remove('instant'); }, 60); }
    show(id, 6000);
  }
  function setFocus(id) {
    if (focused && focused !== id) { var ps = spotEl(focused); ps.classList.remove('fx'); ps.querySelector('.hint-txt').textContent = SPOTS[focused].hint[0]; hideNow(focused); } // 縮回：上一個聚焦的單元也躲回去
    focused = id;
    var sp = id && spotEl(id);
    centers = null;
    if (!sp) { setZ(1, 0, 0, true); root.classList.remove('focused'); return; }
    // 先在沒有縮放的狀態量位置（關掉過渡，否則量到的是動畫中途），再把藏身處拉到畫面中間偏下、放大
    world.style.transition = 'none'; world.style.transform = '';
    var c = center(sp), W = innerWidth, H = innerHeight, k = 2.2;
    world.offsetWidth; world.style.transition = '';
    setZ(k, W / 2 - c[0] * k, H * 0.55 - c[1] * k, true);
    root.classList.add('focused');
    root.querySelector('.f-guide').classList.remove('on'); // 聚焦後只留「再點一下」那句，不要兩句提示
  }
  // 上鎖的：不聚焦、不進入，只讓圖示冒一下、鎖鍊晃一下，泡泡說「校正中」
  function sayLocked(id) {
    var sp = spotEl(id); if (!sp) return;
    root.querySelectorAll('.spot.say').forEach(function (o) { if (o !== sp) o.classList.toggle('say', false); }); // 一次只留一個泡泡
    show(id, 3000); sp.classList.add('say', 'nope');
    clearTimeout(sp._say); sp._say = setTimeout(function () { sp.classList.remove('say', 'nope'); }, 2800);
  }
  function find(id) {
    var u = units[id]; if (!u) return;
    if (locked(id)) { setMenu(false); sayLocked(id); return; }
    setMenu(false); setFocus(id);
    var sp = spotEl(id);
    sp.querySelector('.hint-txt').textContent = u.ready ? '再點一下圖示就進入' : '講義待補，還不能進入';
    setTimeout(function () { if (focused === id) sp.classList.add('near'); }, RM ? 0 : 700);
    centers = null;
    // 聚焦 → 提示事件 → 圖標出現；聚焦期間不自己躲回去，按「縮回全景」才收
    setTimeout(function () { if (focused === id) { show(id, 0); sp.classList.add('fx'); } }, RM ? 0 : 1700);
  }
  // 鏡頭縮放（12-08 使用者：手機平板要能兩指縮放、拖曳找單元）：world 以左上角為原點 translate＋scale
  var Z = { k: 1, x: 0, y: 0 };
  function setZ(k, x, y, anim) {
    var W = innerWidth, H = innerHeight;
    k = Math.max(1, Math.min(3, k));
    if (k < 1.02) k = 1;
    // 可拖的範圍＝整片場景（手機直向時場景比畫面寬，沒放大也能左右拖去看兩邊）
    var sw = Math.max(W, parseFloat(getComputedStyle(root).getPropertyValue('--fw')) * 100 || W), sL = (W - sw) / 2, sR = (W + sw) / 2;
    Z.k = k; Z.x = Math.min(-k * sL, Math.max(W - k * sR, x)); Z.y = Math.min(0, Math.max(H * (1 - k), y));
    if (k === 1 && Math.abs(Z.x) < 0.5) Z.x = 0;
    world.style.transition = anim ? '' : 'none';
    world.style.transformOrigin = '0 0';
    world.style.transform = Z.k === 1 && !Z.x ? '' : 'translate(' + Z.x.toFixed(1) + 'px,' + Z.y.toFixed(1) + 'px) scale(' + Z.k.toFixed(3) + ')';
    root.classList.toggle('zoomed', Z.k > 1); critDirty = true;
    root.querySelector('.f-reset').hidden = Z.k === 1 && !Z.x;
  }
  function bindPinch() {
    var t0 = null, moved = false, lastTap = 0;
    function pts(e) { return [].slice.call(e.touches).map(function (t) { return [t.clientX, t.clientY]; }); }
    function mid(p) { return [(p[0][0] + p[1][0]) / 2, (p[0][1] + p[1][1]) / 2]; }
    function dist(p) { return Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]); }
    root.addEventListener('touchstart', function (e) {
      if (view < 0.9 || e.target.closest('.f-menu,.f-menu-btn,.f-reset')) { t0 = null; return; }
      var p = pts(e); moved = false;
      if (p.length === 2) { if (focused) { var ps = spotEl(focused); focused = null; root.classList.remove('focused'); if (ps) { ps.classList.remove('fx'); hideNow(ps.dataset.spot); } } t0 = { two: true, d: dist(p), m: mid(p), k: Z.k, x: Z.x, y: Z.y }; world.style.willChange = 'transform'; } // 縮放中當成一張圖層移動，放開再重畫清楚
      else if (p.length === 1) t0 = { two: false, p: p[0], x: Z.x, y: Z.y, free: Z.k > 1 }; // 沒放大時：橫向滑才算拖森林，直向滑照常換頁
      else t0 = null;
    }, { passive: true });
    root.addEventListener('touchmove', function (e) {
      if (!t0) return;
      var p = pts(e);
      if (t0.two && p.length === 2) { // 兩指：以兩指中點為準縮放，同時跟著平移
        var k = Math.max(1, Math.min(3, t0.k * dist(p) / t0.d)), m = mid(p), r = k / t0.k;
        setZ(k, m[0] - (t0.m[0] - t0.x) * r, m[1] - (t0.m[1] - t0.y) * r, false);
        moved = true; e.preventDefault(); return;
      }
      if (!t0.two && p.length === 1) { // 放大後一指拖曳＝在森林裡移動，不換頁
        var dx = p[0][0] - t0.p[0], dy = p[0][1] - t0.p[1];
        if (!t0.free) { if (Math.abs(dx) + Math.abs(dy) < 8) return; if (Math.abs(dy) >= Math.abs(dx) || innerWidth >= innerHeight * 1.25) { t0 = null; return; } t0.free = 'x'; } // 第一下判斷方向
        moved = true;
        setZ(Z.k, t0.x + dx, t0.free === 'x' ? t0.y : t0.y + dy, false); e.preventDefault();
      }
    }, { passive: false });
    root.addEventListener('touchend', function (e) {
      if (e.touches.length) { var p = pts(e); t0 = p.length === 1 && Z.k > 1 ? { two: false, p: p[0], x: Z.x, y: Z.y, free: true } : null; return; } // 放開一指：剩下那指接著拖
      t0 = null; world.style.willChange = '';
      if (moved) { root._dragT = Date.now(); return; }
      var now = Date.now(); // 點兩下：放大到那一點／縮回全景
      if (now - lastTap < 300 && !e.target.closest('.spot,.f-menu,.f-menu-btn,.f-reset')) { var c = e.changedTouches[0]; if (Z.k > 1) setZ(1, 0, 0, true); else setZ(2, c.clientX - (c.clientX - Z.x) * 2, c.clientY - (c.clientY - Z.y) * 2, true); lastTap = 0; e.preventDefault(); return; }
      lastTap = now;
    });
    root.addEventListener('click', function (e) { if (root._dragT && Date.now() - root._dragT < 350) { e.stopPropagation(); e.preventDefault(); } }, true); // 拖曳、縮放後放開不算點擊
    document.addEventListener('gesturestart', function (e) { if (view >= 0.9) e.preventDefault(); }); // iPad Safari：森林裡兩指交給森林，不放大整頁
  }
  // 森林的寬度單位：橫向就是 1vw；直向平板讓場景比畫面寬一點（左右裁掉），才不會上半部空空的
  function fit() { root.style.setProperty('--fw', (Math.max(innerWidth, innerHeight * 1.25) / 100).toFixed(2) + 'px'); root.classList.toggle('portrait', innerWidth < innerHeight); }
  function setMenu(on) { var m = root.querySelector('.f-menu'), b = root.querySelector('.f-menu-btn'); m.hidden = !on; b.setAttribute('aria-expanded', String(on)); }

  // 點擊／選單叫出來的：一段時間後鑽回去；滑鼠停在圖標上就先不躲，離開一秒後才躲
  var timers = {}, cool = {}, hovered = {};
  function show(id, ms) {
    var sp = spotEl(id); if (!sp) return;
    clearTimeout(timers[id]);
    sp.classList.add('near'); requestAnimationFrame(function () { sp.classList.add('open'); });
    if (!locked(id)) sp.querySelector('.ico').tabIndex = 0;
    if (ms) timers[id] = setTimeout(function () { hide(id); }, ms);
  }
  // 12-08 使用者：單元不再藏起來，一直站在森林裡、寫著名稱 → 不躲回去
  function hideNow(id) { return; var sp = spotEl(id); if (!sp) return; sp.classList.remove('open', 'near'); sp.classList.add('away'); sp.querySelector('.ico').tabIndex = -1; setTimeout(function () { sp.classList.remove('away'); }, 900); }
  function hide(id) {
    return; var sp = spotEl(id); if (!sp) return;
    // 觸控點完 :hover 會黏著，不能當成「還停在上面」
    if ((matchMedia('(hover: hover)').matches && sp.matches(':hover')) || sp.contains(document.activeElement)) { timers[id] = setTimeout(function () { hide(id); }, 1000); return; }
    sp.classList.remove('open', 'near'); sp.classList.add('away'); sp.querySelector('.ico').tabIndex = -1;
    cool[id] = Date.now();
    setTimeout(function () { sp.classList.remove('away'); }, 900);
  }
  var centers = null, pend = null;
  function measure() { centers = {}; root.querySelectorAll('.spot').forEach(function (sp) { centers[sp.dataset.spot] = center(sp); }); }
  function onMove() {
    var e = pend; pend = null; if (!e) return;
    var mx = e.clientX / innerWidth - 0.5, my = e.clientY / innerHeight - 0.5;
    root.querySelectorAll('.spot.open').forEach(function (sp) { sp.style.setProperty('--mx', mx.toFixed(3)); sp.style.setProperty('--my', my.toFixed(3)); });
    bands.forEach(function (b, i) { var k = (i + 1) * 0.25; b.style.translate = (-mx * k) + 'vw ' + (-my * k * 0.5) + 'vh'; });
    poke(e.clientX, e.clientY, 50);
  }
  // 動物對游標／手指的反應：靠近就轉頭看你，太近就跳、躲、游開（位置量一次存起來，縮放或改大小才重量；跑動的動物每次現量）
  var crit = [], critDirty = true;
  function critMeasure() {
    crit = [].map.call(root.querySelectorAll('.critter'), function (el) { return { el: el, run: el.classList.contains('runner'), t: 0 }; });
    crit.forEach(function (o) { if (!o.run) { var r = o.el.getBoundingClientRect(); o.c = [r.left + r.width / 2, r.top + r.height * 0.6]; o.w = r.width; } });
    critDirty = false;
  }
  function poke(x, y, rad) {
    if (critDirty) critMeasure();
    var now = Date.now();
    crit.forEach(function (o) {
      var c = o.c;
      if (o.run) { var r = o.el.getBoundingClientRect(); c = [r.left + r.width / 2, r.top + r.height / 2]; o.w = r.width; }
      var d = Math.hypot(x - c[0], y - c[1]), R = rad + o.w * 0.45;
      if (!o.run && d < R * 2.4) { var f = x < c[0] ? '-1' : '1'; if (o.el.style.getPropertyValue('--face') !== f) o.el.style.setProperty('--face', f); }
      if (d < R && !(o.t > now)) {
        o.t = now + 2400;
        if (o.el.classList.contains('r-swim')) o.el.style.setProperty('--away', x < c[0] ? '1' : '-1');
        o.el.classList.remove('react'); void o.el.offsetWidth; o.el.classList.add('react');
        setTimeout(function () { o.el.classList.remove('react'); }, 1700);
      }
    });
  }
  var bands = [], lastPtr = 'mouse';
  // 提示泡泡：每幾秒輪到一個還藏著的單元，冒一句一行的小提示（同一處兩句輪流）
  var tipN = 0, guided = false;
  function tip() {
    return; // 12-08：單元一直看得到，不再輪流冒提示
    var ids = Object.keys(SPOTS).filter(function (id) { var sp = spotEl(id); return sp && !sp.classList.contains('open') && !locked(id); });
    if (!ids.length) return;
    var id = ids[tipN % ids.length], sp = spotEl(id), hs = SPOTS[id].hint;
    sp.querySelector('.hint-txt').textContent = hs[Math.floor(tipN / Object.keys(SPOTS).length) % hs.length];
    tipN++;
    sp.classList.add('tip'); setTimeout(function () { sp.classList.remove('tip'); }, 3200);
  }
  // 第一次走進森林：上方一行導引，告訴使用者怎麼找單元
  function guide() {
    if (guided) return; guided = true;
    var g = root.querySelector('.f-guide');
    g.textContent = matchMedia('(hover: hover)').matches ? '點單元進入；動物會注意到你的游標' : (innerWidth < innerHeight * 1.25 ? '點單元進入；左右滑看整片森林，兩指放大' : '點單元進入；兩指放大逛逛森林，點動物看看');
    g.classList.add('on'); root.classList.add('guiding'); setTimeout(function () { g.classList.remove('on'); root.classList.remove('guiding'); }, 6000);
    setTimeout(function () { tip(); setInterval(tip, 4800); }, 1200); // 泡泡一次只冒一個
  }
  function bind() {
    addEventListener('pointerdown', function (e) { lastPtr = e.pointerType || 'mouse'; if (view >= 0.9 && lastPtr !== 'mouse') poke(e.clientX, e.clientY, 80); }, true);
    document.documentElement.addEventListener('pointerleave', function () { Object.keys(hovered).forEach(function (id) { if (hovered[id]) { hovered[id] = false; hideNow(id); } }); });
    addEventListener('pointermove', function (e) { // 綁在 window：滑鼠移到導覽列或視窗外時也知道它離開了
      if (e.pointerType === 'touch' || view < 0.9) return; // 觸控沒有「靠近」，改用選單或直接點
      if (!pend) requestAnimationFrame(onMove); pend = e; // 一個畫格只處理一次
    });
    root.addEventListener('click', function (e) {
      var t = e.target, x;
      if ((x = t.closest('.f-menu-btn'))) { setMenu(root.querySelector('.f-menu').hidden); return; }
      if ((x = t.closest('[data-find]'))) { find(x.dataset.find); return; }
      if (t.closest('.f-reset')) { setFocus(null); return; }
      if ((x = t.closest('[data-enter]')) && locked(x.dataset.enter)) { sayLocked(x.dataset.enter); return; }
      if ((x = t.closest('[data-spot-open]')) && locked(x.dataset.spotOpen)) { sayLocked(x.dataset.spotOpen); return; }
      if ((x = t.closest('[data-enter]'))) {
        var sp = x.closest('.spot');
        if (!units[x.dataset.enter].ready) { sp.classList.add('nope'); setTimeout(function () { sp.classList.remove('nope'); }, 900); return; }
        onEnter(x.dataset.enter); return;
      }
      if ((x = t.closest('[data-spot-open]')) && lastPtr === 'touch') { find(x.dataset.spotOpen); return; } // 平板：點了先聚焦、冒出來，不直接進
      if ((x = t.closest('[data-spot-open]'))) { var sid = x.dataset.spotOpen; show(sid, 6000); if (e.detail === 0) requestAnimationFrame(function () { spotEl(sid).querySelector('.ico').focus({ preventScroll: true }); }); return; } // 鍵盤按下去：焦點移到冒出來的圖標
      if (!t.closest('.f-menu')) setMenu(false);
      if (focused && !t.closest('.spot')) setFocus(null);
    });
    addEventListener('keydown', function (e) { if (e.key === 'Escape') { setMenu(false); setFocus(null); } });
    addEventListener('resize', function () { fit(); centers = null; critDirty = true; if (focused) setFocus(focused); else if (Z.k > 1) setZ(1, 0, 0, false); });
    bindPinch();
  }

  window.HubForest = {
    mount: mount, open: open, find: find,
    view: function (k) {
      var was = view; view = k; if (k !== was) critDirty = true;
      if (!root) return;
      root.style.opacity = k.toFixed(3);
      root.classList.toggle('idle', k < 0.5);
      document.documentElement.classList.toggle('in-forest', k > 0.5); // 只當背景（進度頁）或還沒進森林時，動畫全部暫停
      if (k < 0.9 && was >= 0.9 && (focused || Z.k > 1)) setFocus(null); // 只在「離開」森林時取消聚焦；鏡頭還在進場途中就按選單不能被取消
      if (k > 0.95) guide();
      root.style.pointerEvents = k > 0.9 ? 'auto' : 'none';
      root.style.transform = 'scale(' + (1 + (1 - Math.min(1, k)) * 0.18).toFixed(4) + ')'; // 從 NTUVM 穿過來時，森林由遠而近
    }
  };
})();
