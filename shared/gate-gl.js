/* 首頁石牆開場（WebGL1 版）：古老濕石牆、正中央刻著灰色腳印 VM；點一下 → 掌墊注入顏色 → 四個趾墊火焰由兩側往中間點燃
   → 牆裂出一扇門 → 門碎開、強光湧出 → 鏡頭推進門內直到全白（之後交給森林）。
   介面：window.HubGateGL = { DUR, create(host, opts) }，由 shared/gate.js 呼叫；造型與配色一律讀 shared/paw.js（window.HubPaw）。
   效能策略：貴的程序紋理（石塊、苔、水痕、地板、積水遮罩、法線、AO）只在建立／改尺寸時「烘」一次進貼圖；
   每格只做：讀貼圖＋打光（最多 7 盞燈）＋只在趾墊附近算火焰雜訊；第二道把牆鏡射到積水裡。
   只用 WebGL1、不用外部資源、不用 eval（頁面 CSP script-src 'self'）；ES5 寫法以相容舊版 iOS Safari。 */
(function () {
  'use strict';
  var P = window.HubPaw;
  var DUR = 5.4;            // 點下去到全白（秒）
  var MAX_PX = 1.6e6;       // 繪圖解析度上限（像素數）
  var NSHARD = 6;           // 門板碎成幾塊
  var NL = 7;               // 燈：0 滑鼠火把、1 掌墊、2–5 四個火焰、6 門後強光
  var SEED = 20261216;

  // 點火時間：依 HubPaw.IGNITE 的順序（左外、右外、左內、右內）每 0.3 秒點一個
  var T_IGN = [0, 0, 0, 0];
  (P && P.IGNITE || [0, 3, 1, 2]).forEach(function (toe, k) { T_IGN[toe] = 1.10 + 0.30 * k; });

  // ---------- 小工具 ----------
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function sat(x) { return clamp(x, 0, 1); }
  function sstep(a, b, x) { var t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); }
  function rngOf(seed) { // mulberry32：固定種子，每次產生的裂痕／碎塊都一樣（截圖可重現）
    var a = seed >>> 0;
    return function () { a = (a + 0x6D2B79F5) >>> 0; var t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function hex2lin(h) { // '#rrggbb' → 線性 RGB（著色器在線性空間打光）
    var n = parseInt(String(h).replace('#', ''), 16);
    return [Math.pow(((n >> 16) & 255) / 255, 2.2), Math.pow(((n >> 8) & 255) / 255, 2.2), Math.pow((n & 255) / 255, 2.2)];
  }
  function mix3(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
  function boost(c) { var m = Math.max(c[0], c[1], c[2], 1e-3); return [c[0] / m, c[1] / m, c[2] / m]; } // 同色相、拉到最亮
  function hash2(x, y) { var h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return h - Math.floor(h); }
  function vnoise(x, y) { // CPU 版值雜訊（碎塊邊界抖動用）
    var ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    var a = hash2(ix, iy), b = hash2(ix + 1, iy), c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  }
  // 可分離的盒狀模糊（跑 3 次≈高斯）；src 為 Float32Array，就地處理
  function blur(src, w, h, r, iters) {
    var tmp = new Float32Array(src.length), x, y, i, s, k, n = 2 * r + 1;
    for (k = 0; k < iters; k++) {
      for (y = 0; y < h; y++) {
        s = 0; var row = y * w;
        for (i = -r; i <= r; i++) s += src[row + clamp(i, 0, w - 1)];
        for (x = 0; x < w; x++) { tmp[row + x] = s / n; s += src[row + Math.min(x + r + 1, w - 1)] - src[row + Math.max(x - r, 0)]; }
      }
      for (x = 0; x < w; x++) {
        s = 0;
        for (i = -r; i <= r; i++) s += tmp[clamp(i, 0, h - 1) * w + x];
        for (y = 0; y < h; y++) { src[y * w + x] = s / n; s += tmp[Math.min(y + r + 1, h - 1) * w + x] - tmp[Math.max(y - r, 0) * w + x]; }
      }
    }
    return src;
  }

  // ---------- 著色器 ----------
  var VS = 'attribute vec2 aPos;varying vec2 vUv;void main(){vUv=aPos*0.5+0.5;gl_Position=vec4(aPos,0.0,1.0);}';

  var COMMON = [
    'precision highp float;',
    'varying vec2 vUv;',
    'float hash12(vec2 p){vec3 p3=fract(vec3(p.xyx)*0.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}',
    'float vn(vec2 p){vec2 i=floor(p),f=fract(p);vec2 u=f*f*f*(f*(f*6.0-15.0)+10.0);',
    ' return mix(mix(hash12(i),hash12(i+vec2(1.0,0.0)),u.x),mix(hash12(i+vec2(0.0,1.0)),hash12(i+vec2(1.0,1.0)),u.x),u.y);}',
    'float fbm(vec2 p){float a=0.5,s=0.0;for(int i=0;i<5;i++){s+=a*vn(p);p=mat2(1.6,1.2,-1.2,1.6)*p+vec2(3.1,1.7);a*=0.5;}return s;}',
    'float fbm3(vec2 p){float a=0.5,s=0.0;for(int i=0;i<3;i++){s+=a*vn(p);p=mat2(1.6,1.2,-1.2,1.6)*p+vec2(3.1,1.7);a*=0.5;}return s*1.143;}',
    'float sdRBox(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return length(max(q,0.0))+min(max(q.x,q.y),0.0)-r;}'
  ].join('\n');

  // 烘焙 1：石牆＋地板的底色（rgb，伽瑪空間）與高度（a）。座標一律用 GL 像素（左下為原點、y 向上，CSS px 單位）
  var BAKE_A = COMMON + '\n' + [
    'uniform vec2 uRes;uniform float uUnit,uFloor,uHor,uCx,uFocal,uNRows,uSeed;',
    'uniform float uRows[24];',
    'uniform sampler2D uIconA,uIconB;uniform vec4 uIconBox;',
    // 一塊石頭（牆或地）：回傳 x＝高度、y＝石面比例（0 縫、1 石面）、z＝塊 id、w＝邊緣崩角
    'vec4 stone(vec2 pos,vec2 lp,vec2 sz,float id,float worn){',
    ' float gap=0.028+0.02*hash12(vec2(id,2.0));float rad=0.05+0.13*hash12(vec2(id,3.0));',
    ' float sd=sdRBox(lp,sz*0.5-gap,rad)+(fbm3(pos*2.6+id*17.0)-0.5)*0.13+(vn(pos*9.0+id)-0.5)*0.025;',
    ' float chip=smoothstep(0.6,0.7,fbm3(pos*2.1+id*31.0))*smoothstep(0.34,0.0,-sd);',
    ' float face=smoothstep(0.0,worn+0.1*hash12(vec2(id,5.0)),-sd);',
    ' float und=fbm(pos*1.2+id*9.0)-0.5;float fine=vn(pos*15.0)-0.5;',
    ' float pits=smoothstep(0.8,0.95,vn(pos*26.0+id*5.0))*smoothstep(0.45,0.7,vn(pos*3.0+id*2.0));',
    ' float hs=0.4+0.45*pow(face,0.6)+0.26*und*face+0.06*fine-0.12*pits*face-0.3*chip;',
    ' float hm=0.06+0.06*vn(pos*18.0);float st=smoothstep(-0.004,0.012,-sd);',
    ' return vec4(mix(hm,max(hs,hm),st),st,pits,chip);}',
    'void main(){',
    ' vec2 p=vUv*uRes;vec3 c;float h;',
    ' float fine=vn(p/uUnit*15.0);',
    ' if(p.y>=uFloor){',
    // 牆：由地板往上一層層的石塊（層高不一），每層塊寬隨機
    '  float yu=(p.y-uFloor)/uUnit,xu=p.x/uUnit;',
    '  float r0=0.0,r1=uRows[1],ri=0.0;',
    '  for(int i=0;i<23;i++){if(float(i)<uNRows&&yu>=uRows[i]){r0=uRows[i];r1=uRows[i+1];ri=float(i);}}',
    '  float rh=r1-r0;float x0=-0.4-2.2*hash12(vec2(ri,uSeed));float w=rh;float bi=0.0;',
    '  for(int k=0;k<48;k++){float hr=hash12(vec2(ri*7.13+uSeed,float(k)*3.71));',
    '   w=rh*(hr<0.12?0.8+hr*2.0:1.15+1.6*hr);bi=float(k);if(x0+w>xu)break;x0+=w;}',
    '  vec2 pos=vec2(xu,yu);float id=hash12(vec2(ri*13.1+bi*1.7,uSeed+4.2));',
    '  vec4 s=stone(pos,pos-vec2(x0+w*0.5,r0+rh*0.5),vec2(w,rh),id,0.17);',
    '  h=s.x;',
    '  c=mix(vec3(0.34,0.32,0.30),vec3(0.46,0.42,0.37),hash12(vec2(id,6.0)));',
    '  c*=0.76+0.42*hash12(vec2(id,7.0));',
    '  c=mix(c,c*vec3(0.88,0.96,1.07),step(0.62,hash12(vec2(id,8.0))));',
    '  c*=0.68+0.62*fbm(pos*0.5+3.0);',
    '  c*=0.84+0.2*vn(pos*36.0)+0.12*vn(pos*90.0);c*=1.0-0.3*s.z;c=mix(c,c*1.18+0.03,s.w*0.7);',
    // 水痕：上方滲下來的深色直條紋，石縫下方特別多
    '  float topY=(uRes.y-uFloor)/uUnit;',
    '  float st=vn(vec2(pos.x*7.0,pos.y*0.3))*fbm3(vec2(pos.x*1.8,pos.y*0.22+7.0));',
    '  float wst=smoothstep(0.22,0.5,st)*(0.55*smoothstep(topY*0.25,topY,yu)+0.7*exp(-(r1-yu)*2.2));',
    '  wst=clamp(wst,0.0,1.0);c*=1.0-0.42*wst;c=mix(c,c*vec3(0.86,0.9,0.8),wst*0.5);',
    // 苔與地衣：苔長在縫裡與牆腳，地衣是石面上的淡色斑
    '  float bot=smoothstep(2.4,0.0,yu);',
    '  float moss=smoothstep(0.52,0.78,fbm(pos*2.4+11.0)+(1.0-s.y)*0.28+bot*0.32-0.1);',
    '  float lich=smoothstep(0.66,0.73,fbm3(pos*3.2+21.0))*s.y*(1.0-bot);',
    '  vec3 mortar=vec3(0.2,0.19,0.18)*(0.75+0.5*vn(pos*20.0));',
    '  c=mix(mortar,c,s.y);',
    '  c=mix(c,vec3(0.52,0.52,0.45)*(0.85+0.3*vn(pos*30.0)),lich*0.5);',
    '  c=mix(c,vec3(0.15,0.19,0.10)*(0.6+0.8*vn(pos*26.0)),moss*0.85);h+=moss*0.03;',
    '  c*=0.5+0.5*smoothstep(0.0,0.8,yu);',  // 牆腳接地的陰影
    // 刻上腳印：掌墊＝嵌進牆裡的一條淺槽，槽底是磨平的淺灰石（蓋過石縫、有斜面），趾墊＝牆面本身淺淺刻下去
    '  vec2 iu=(p-uIconBox.xy)/uIconBox.z;vec4 a=texture2D(uIconA,iu);vec4 b=texture2D(uIconB,iu*0.5+0.25);',
    '  float pad=max(a.r,a.g);float padS=smoothstep(0.02,0.98,b.r);',
    '  float face=0.7+0.05*(fbm3(pos*1.3)-0.5);',     // 平整的牆面高度（槽沿）
    '  float lip=smoothstep(0.5,0.85,b.b)*(1.0-padS);',
    '  h=mix(h,max(h,face),lip);c=mix(c,mix(c,mortar*1.9,0.5),lip*(1.0-s.y)*0.8);',    // 槽邊一圈補成平整的石面：石縫不會穿進槽裡
    '  h=mix(h,0.2+0.06*b.g+0.012*(fine-0.5),padS);',  // 槽底：平滑、中線略鼓
    '  vec3 pc=vec3(0.60,0.585,0.555)*(0.9+0.12*vn(pos*24.0)+0.07*vn(pos*70.0));',
    '  pc*=0.92+0.12*fbm3(pos*3.0+40.0);',
    '  c=mix(c,pc,pad);',
    '  float toe=smoothstep(0.15,0.85,a.b);h-=0.17*toe+0.06*a.a;c*=1.0-0.17*toe;',
    ' }else{',
    // 地板：透視的石板（越近越大），縫裡積泥
    '  float w=(uHor-uFloor)/(uHor-p.y);float X=(p.x-uCx)/uUnit*w;float Z=uFocal/uUnit*(1.0-w);',
    '  float rowD=1.3;float ri=floor(Z/rowD);',
    '  float x0=-30.0-3.0*hash12(vec2(ri,51.0));float bw=1.0;float bi=0.0;',
    '  for(int k=0;k<64;k++){bw=1.1+1.2*hash12(vec2(ri*3.3+uSeed,float(k)*1.9));bi=float(k);if(x0+bw>X)break;x0+=bw;}',
    '  vec2 pos=vec2(X,Z);float id=hash12(vec2(ri*11.7+bi*2.3,uSeed+9.0));',
    '  vec4 s=stone(pos,pos-vec2(x0+bw*0.5,ri*rowD+rowD*0.5),vec2(bw,rowD),id,0.12);',
    '  h=s.x*0.85;',
    '  c=mix(vec3(0.30,0.29,0.28),vec3(0.40,0.37,0.33),hash12(vec2(id,6.0)))*(0.78+0.4*hash12(vec2(id,7.0)));',
    '  c*=0.7+0.6*fbm(pos*0.7+5.0);c*=0.86+0.28*vn(pos*30.0);c*=1.0-0.35*s.z;',
    '  vec3 mud=vec3(0.13,0.13,0.11)*(0.7+0.6*vn(pos*22.0));c=mix(mud,c,s.y);',
    '  c=mix(c,vec3(0.14,0.18,0.10),smoothstep(0.6,0.8,fbm3(pos*2.0+4.0)+(1.0-s.y)*0.3)*0.6);',
    '  c*=0.45+0.55*smoothstep(0.0,0.9,Z);',  // 牆腳的接觸陰影
    ' }',
    ' gl_FragColor=vec4(c,clamp(h,0.0,1.0));',
    '}'
  ].join('\n');

  // 烘焙 2：由高度算法線（xy）、AO（b）、潮濕度／積水（a）
  var BAKE_B = COMMON + '\n' + [
    'uniform sampler2D uB0;uniform vec2 uTex,uAo;uniform float uSlope;',
    'uniform vec2 uRes;uniform float uUnit,uFloor,uHor,uCx,uFocal;',
    'float H(vec2 o){return texture2D(uB0,vUv+o).a;}',
    'void main(){',
    ' float hc=H(vec2(0.0));',
    ' vec2 g=vec2(H(vec2(uTex.x,0.0))-H(vec2(-uTex.x,0.0)),H(vec2(0.0,uTex.y))-H(vec2(0.0,-uTex.y)))*0.5;',
    ' vec2 g2=vec2(H(vec2(uTex.x*2.0,0.0))-H(vec2(-uTex.x*2.0,0.0)),H(vec2(0.0,uTex.y*2.0))-H(vec2(0.0,-uTex.y*2.0)))*0.25;',
    ' vec3 n=normalize(vec3(-(g*0.6+g2*0.4)*uSlope,1.0));',
    ' float s1=0.0,s2=0.0;',
    ' for(int i=0;i<8;i++){float a=float(i)*0.785+0.3;vec2 d=vec2(cos(a),sin(a));s1+=H(d*uAo);s2+=H(d*uAo*3.0);}',
    ' float ao=clamp(1.0-max(s1/8.0-hc,0.0)*2.4,0.0,1.0)*clamp(1.0-max(s2/8.0-hc,0.0)*1.2,0.0,1.0);',
    ' vec2 p=vUv*uRes;float wet;',
    ' if(p.y>=uFloor){float yu=(p.y-uFloor)/uUnit;',
    '  wet=0.25+0.55*smoothstep(1.6,0.0,yu)+0.3*smoothstep(0.45,0.7,vn(vec2(p.x/uUnit*7.0,yu*0.3)));',
    ' }else{',
    // 積水：低頻雜訊＋正中央（門前）一大片＋石縫低處；a 存成 0..1 的軟遮罩，著色時再切
    '  float w=(uHor-uFloor)/(uHor-p.y);float X=(p.x-uCx)/uUnit*w;float Z=uFocal/uUnit*(1.0-w);',
    // 水只積在低處：石板凸起的面是乾的（露出水面），石縫與凹處才有水
    '  float pm=1.05*fbm(vec2(X*0.42,Z*0.85)+3.0)+0.32*exp(-X*X*0.16)*smoothstep(0.02,0.35,Z)+(0.44-hc)*0.75;',
    '  wet=clamp((pm-0.42)/0.3,0.0,1.0);',
    ' }',
    ' gl_FragColor=vec4(n.xy*0.5+0.5,ao,clamp(wet,0.0,1.0));',
    '}'
  ].join('\n');

  // 共用的打光（牆與地板都用）：7 盞點光源，Lambert＋濕石的一點鏡面
  var LIGHTS = [
    'uniform vec4 uLp[7];uniform vec4 uLc[7];',
    // l6＝門後強光（燈 6）的倍數：逆光的碎塊正面照不到門後的光，傳 0
    'vec3 lights(vec3 Pw,vec3 N,vec3 V,vec3 alb,float spec,float shin,float l6){',
    ' vec3 acc=vec3(0.0);',
    ' for(int i=0;i<7;i++){vec4 lc=uLc[i];if(i==6)lc*=l6;if(lc.r+lc.g+lc.b<0.0004)continue;vec4 lp=uLp[i];',
    '  vec3 L=lp.xyz-Pw;float d2=dot(L,L);L*=inversesqrt(d2);float att=1.0/(1.0+d2/(lp.w*lp.w));',
    '  float nl=max(dot(N,L),0.0);float sp=pow(max(dot(N,normalize(L+V)),0.0),shin)*spec*step(0.0,nl);',
    '  acc+=lc.rgb*att*(nl*alb+sp);}',
    ' return acc;}'
  ].join('\n');

  // 每格第一道：牆（含刻紋、發光掌墊、火焰、裂痕、門、光芒）→ FBO
  var WALL = COMMON + '\n' + [
    'uniform vec4 uG;',          // xy 畫面大小（CSS px）、z 每單位幾 px、w 時間
    '#define uRes uG.xy',
    '#define uUnit uG.z',
    '#define uTime uG.w'
  ].join('\n') + '\n' + LIGHTS + '\n' + [
    'uniform sampler2D uB0,uB1,uNoise,uIconA,uIconB,uFlow,uDoor,uShard;',
    'uniform vec4 uIconBox,uDoorBox,uDoorRect,uPool;',
    'uniform vec4 uLegs,uVc;',   // rgb 配色（線性）、w 熔光在畫面上的亮度（0..1，V 最亮）
    'uniform vec3 uOuter,uCore;',
    'uniform vec4 uInj;',        // x 前緣、y 亮度、z 前緣熱度、w 掃光位置
    'uniform vec4 uToe[4];',     // xy 趾墊中心（GL px）、z 每個 icon 單位多少 px、w 種子
    'uniform vec4 uFire[4];',    // x 點燃量、y 火焰高度、z 閃爍、w 火花
    'uniform vec4 uCrack;',      // x 裂痕進度、y 裂縫透光、z 灰塵、w 破門前的增亮
    'uniform vec4 uOpen;',       // x 開門進度、y 門後光量、z 未用、w 光暈
    'uniform vec4 uShA[6];uniform vec4 uShB[6];uniform vec4 uShF[2];', // 碎塊：A＝原中心、位移；B＝逆變換矩陣；F＝各塊進度（1＝已散進光裡）
    'float tn(vec2 p){return texture2D(uNoise,p*0.015625).r;}',
    'vec4 tn4(vec2 p){return texture2D(uNoise,p*0.015625);}',
    'vec3 fireRamp(float T){vec3 c=mix(vec3(0.5,0.04,0.0),uOuter,smoothstep(0.05,0.55,T));c=mix(c,uCore,smoothstep(0.55,0.95,T));return c*(T*T*1.7+T*0.55);}',
    // back＝1：逆光的碎塊（門後的光照不到正面，只剩環境光把石紋撐出來）
    'vec3 shade(vec2 p,float back){',
    ' vec2 uv=p/uRes;vec4 t0=texture2D(uB0,uv);vec4 t1=texture2D(uB1,uv);',
    ' vec3 alb=t0.rgb*t0.rgb;vec3 N=vec3(t1.xy*2.0-1.0,0.0);N.z=sqrt(max(1.0-dot(N.xy,N.xy),0.0));',
    ' float ao=t1.b;float wet=t1.a;vec3 Pw=vec3(p/uUnit,t0.a*0.16);vec3 V=vec3(0.0,0.0,1.0);',
    // 環境：上方的冷光（半球）＋斜掠的主光（讓石縫上緣亮、下緣暗）＋中央的柔和光池（引導視線到腳印）
    ' float pool=exp(-dot((p-uPool.xy)/uPool.z,(p-uPool.xy)/uPool.z));',
    ' vec3 amb=mix(vec3(0.021,0.024,0.033),vec3(0.088,0.1,0.126),0.5+0.5*N.y)*ao;',
    ' vec3 Lk=normalize(vec3(-0.5,0.72,0.38));float nk=max(dot(N,Lk),0.0);',
    ' vec3 key=vec3(0.5,0.58,0.74)*(0.175+1.9*pool)*uPool.w;',
    ' float spk=pow(max(dot(N,normalize(Lk+V)),0.0),28.0)*wet*0.35;',
    ' vec3 col=alb*(amb+key*nk*(0.4+0.6*ao))+key*spk*ao;',
    ' col+=lights(Pw,N,V,alb,wet*0.3,24.0,1.0-back)*(0.35+0.65*ao);',
    ' col+=alb*vec3(0.09,0.08,0.07)*back*ao;',
    ' vec3 emis=vec3(0.0);',
    // 腳印（只在 icon 方框內取樣）
    ' vec2 iu=(p-uIconBox.xy)/uIconBox.z;',
    ' if(iu.x>-0.5&&iu.x<1.5&&iu.y>-0.5&&iu.y<1.5){',
    '  vec4 b=texture2D(uIconB,iu*0.5+0.25);',
    // 熔光照亮四周的石頭：朝向掌墊的石面（法線）亮、背向的暗
    '  if(uInj.y>0.0){vec3 gc=mix(uLegs.rgb,uVc.rgb,0.7);vec3 Lg=normalize(vec3(uLp[1].xy-Pw.xy,0.5));float ng=max(dot(N,Lg),0.0);',
    '   col+=alb*gc*b.b*(0.4+3.2*ng*ng)*uInj.y*2.0;emis+=gc*b.b*b.b*b.b*uInj.y*0.35;}',
    '  if(iu.x>0.0&&iu.x<1.0&&iu.y>0.0&&iu.y<1.0){',
    '   vec4 a=texture2D(uIconA,iu);float pad=max(a.r,a.g);',
    // 槽的斜面：由剖面的梯度打光（下緣朝上受光、上緣背光），熔光注入後就被蓋掉
    '   if(b.r>0.01&&b.r<0.99){float e=0.9/uIconBox.z;vec2 gr=vec2(texture2D(uIconB,iu*0.5+0.25+vec2(e,0.0)).r,texture2D(uIconB,iu*0.5+0.25+vec2(0.0,e)).r)-b.r;',
    '    col*=clamp(1.0+dot(gr,vec2(-0.55,0.83))*9.0,0.25,2.2);}',
    // 待機的掃光：沿著槽的斜面掠過
    '   float edge=b.r*(1.0-b.r)*4.0;float gli=exp(-pow((iu.x*0.8+iu.y*0.6-uInj.w)*7.0,2.0));',
    '   col+=vec3(0.6,0.68,0.8)*(edge*0.8+b.r*0.2)*gli*0.1*ao*(1.0-min(uInj.y,1.0));',
    // 注入：熔融的顏料沿槽流過去。目標色是「畫面上要看到的顏色」，最後反推色調映射，飽和度才不會被沖淡
    '   if(uInj.y>0.0&&pad>0.01){',
    '    float fl=texture2D(uFlow,iu).r;float fill=clamp((uInj.x-fl)*28.0,0.0,1.0);',
    '    float isV=smoothstep(0.3,0.7,a.g);',
    '    vec3 lg=uLegs.rgb*uLegs.w;lg=max(mix(vec3(dot(lg,vec3(0.3,0.5,0.2))),lg,2.4),0.0);',  // 淡的腿色把色相拉出來
    '    vec3 ec=mix(lg,uVc.rgb*uVc.w,isV);float em=max(max(ec.r,ec.g),ec.b);',
    '    vec4 nz=tn4(iu*18.0+vec2(uTime*0.04,-uTime*0.2));',
    '    float core=smoothstep(0.5+0.3*(nz.a-0.5),1.0,b.g);float rimD=1.0-smoothstep(0.0,0.3,b.g);',
    '    float flo=0.95+0.05*sin(fl*38.0-uTime*2.0+nz.r*6.0)+0.16*(nz.g-0.5);',
    '    vec3 m=mix(ec,ec*(ec/em)*0.42,rimD*0.85);',             // 槽邊：深、更飽和（看得出深度）
    '    m=mix(m,mix(ec,vec3(em),0.35)*1.15+0.06,core*0.8);',    // 中線：更熱、偏白一點
    '    float st=dot(alb,vec3(0.333))/0.3;',  // 槽底石頭的紋理透上來（不是光滑的塑膠）
    '    m*=flo*(0.88+0.24*nz.b)*mix(1.0,st,0.45)*(1.0-0.55*a.r*a.g*(1.0-a.g)*4.0);', // V 壓在腿上：交界一條細暗線
    '    float front=exp(-max(uInj.x-fl,0.0)*14.0)*uInj.z;',
    '    m=mix(m,vec3(0.98,0.95,0.88),front*0.85);',
    '    m=clamp(m*min(uInj.y,1.15),0.0,0.985);',
    '    col=mix(col,-log(1.0-m)/1.05,pad*fill);',
    '   }',
    // 趾墊本身（火焰造型的刻痕）點燃後發光
    '   if(a.b>0.01){float k=0.0;vec4 f=vec4(0.0);float bd=1e9;',
    '    for(int i=0;i<4;i++){float d=length(p-uToe[i].xy);if(d<bd){bd=d;f=uFire[i];}}',
    '    if(f.x>0.0){float en=tn(iu*40.0+vec2(0.0,-uTime*1.5));vec3 tc=fireRamp(clamp(0.42+0.4*a.a+0.25*(en-0.5)+0.1*f.z,0.0,1.0))*1.1;col=mix(col,tc,a.b*0.8*f.x);}',
    '   }',
    '  }',
    ' }',
    // 火焰：只在各趾墊上方的小範圍算雜訊
    ' for(int i=0;i<4;i++){vec4 f=uFire[i];if(f.x<=0.0)continue;',
    '  vec2 d=(p-uToe[i].xy)/uToe[i].z;',
    '  float hgt=6.0+24.0*f.y;',
    '  if(abs(d.x)<11.0&&d.y>-9.0&&d.y<hgt+6.0){',
    '   float y01=(d.y+5.5)/(hgt+5.5);',
    '   vec2 q=vec2(d.x*0.32,d.y*0.2-uTime*2.4)+uToe[i].w;',
    '   float n1=tn(q);float n2=texture2D(uNoise,(vec2(d.x*0.7,d.y*0.45-uTime*4.1)+uToe[i].w*1.7)*0.015625).g;',
    '   float n=n1*0.6+n2*0.4;',
    '   float wid=6.4*pow(max(1.0-y01,0.0),0.6)*smoothstep(-0.12,0.2,y01)+0.01;',
    '   float xd=d.x+(n-0.5)*11.0*pow(y01,1.2)+sin(d.y*0.27-uTime*5.3+uToe[i].w)*1.1*y01;',
    '   float body=1.0-abs(xd)/wid;',
    '   float T=clamp(body*1.45-(n-0.3)*2.6*y01-y01*0.25,0.0,1.0)*f.x*(0.85+0.3*f.z);',
    '   T*=smoothstep(0.0,0.3,body+(n2-0.5)*0.5);',
    '   emis+=fireRamp(T)*1.5;',
    '   float r=length(d-vec2(0.0,2.0+hgt*0.25))/(6.0+hgt*0.5);',
    '   emis+=uOuter*exp(-r*r*2.0)*0.09*f.x*(0.8+0.4*f.z);',
    '  }',
    '  if(f.w>0.0){float r=length(d-vec2(0.0,-1.0));emis+=vec3(1.0,0.85,0.55)*exp(-r*r*0.25)*f.w*4.0;}',
    ' }',
    // 裂痕：r＝裂縫（亮度＝到達時間）、g＝縫中心的細光芯；先裂出暗縫（兩側一邊受光、一邊背光），再從縫裡透出細細的暖白光
    ' vec2 du=(p-uDoorBox.xy)/uDoorBox.zw;',
    ' if(uCrack.x>0.0&&du.x>0.0&&du.x<1.0&&du.y>0.0&&du.y<1.0){',
    '  vec4 dt=texture2D(uDoor,du);float thr=1.0-0.9*uCrack.x;',
    '  vec2 o=vec2(-0.6,0.8)*(0.028*uUnit)/uDoorBox.zw;',
    '  float c=smoothstep(thr,thr+0.05,dt.r);',
    '  float cu=smoothstep(thr,thr+0.05,texture2D(uDoor,du+o).r)*(1.0-c);',   // 縫在左上方＝我是下緣（朝光的斷面）
    '  float cd=smoothstep(thr,thr+0.05,texture2D(uDoor,du-o).r)*(1.0-c);',   // 縫在右下方＝我是上緣（落進縫裡的陰影）
    '  vec3 hot=mix(vec3(1.0,0.8,0.56),vec3(1.0,0.94,0.84),uCrack.w);',
    '  float sg=texture2D(uShard,du).g;float halo=dt.b*smoothstep(sg-0.04,sg+0.14,uCrack.x)*uCrack.y;',
    '  float lit=uCrack.y*(1.0-0.75*uOpen.x)*(1.0-0.85*back);',
    '  col+=alb*hot*halo*(0.5+1.6*uCrack.w)*(1.0-back);emis+=hot*halo*halo*(0.04+0.2*uCrack.w)*(1.0-back)*(1.0-c);',  // 光暈先加，縫本身再壓暗
    '  col=col*(1.0-0.97*c)*(1.0-0.55*cd)+(alb+0.01)*cu*(vec3(0.3,0.34,0.42)+hot*lit*0.5);',
    '  float core=smoothstep(thr+0.02,thr+0.1,dt.g);',
    '  float fk=0.8+0.4*tn(p/uUnit*3.0+uTime*0.7);',
    '  emis+=hot*core*lit*(1.0+3.5*uCrack.w)*fk+vec3(0.8,0.3,0.06)*c*lit*0.05;',
    '  if(uCrack.z>0.0){float dust=smoothstep(0.9,0.97,tn(p/uUnit*14.0+vec2(0.0,uTime*3.0)))*uCrack.z*dt.b;emis+=vec3(0.9,0.85,0.75)*dust*0.3;}',
    ' }',
    ' return col+emis;}',
    'void main(){',
    ' vec2 p=vUv*uRes;vec2 sp=p;float prog=-1.0;bool hole=false;float fb=0.0;float rim=0.0,wrap=0.0;',
    ' vec2 dc=p-uDoorRect.xy;',
    // 門打開：b＝門洞遮罩模糊過（0.5＝洞的邊），用來判斷洞、畫洞口的厚度與溢出的光；再逆推每塊碎片的位移，看這個像素落在哪塊上
    ' if(uOpen.x>0.0){vec2 du=(p-uDoorBox.xy)/uDoorBox.zw;',
    '  if(du.x>0.0&&du.x<1.0&&du.y>0.0&&du.y<1.0){fb=texture2D(uShard,du).b;hole=fb>0.5;}',
    '  if(hole){',
    '   for(int i=0;i<6;i++){',
    '    float f=dot(uShF[0],vec4(equal(ivec4(i),ivec4(0,1,2,3))))+dot(uShF[1],vec4(equal(ivec4(i),ivec4(4,5,6,7))));',
    '    if(f>=1.0)continue;vec4 A=uShA[i];vec4 B=uShB[i];vec2 q=p-A.xy-A.zw;',
    '    vec2 pi=A.xy+vec2(dot(B.xy,q),dot(B.zw,q));vec2 u=(pi-uDoorBox.xy)/uDoorBox.zw;',
    '    if(u.x<=0.0||u.x>=1.0||u.y<=0.0||u.y>=1.0)continue;',
    '    float want=float(i+1)*40.0/255.0;',
    '    if(abs(texture2D(uShard,u).r-want)<0.022){',
    // 邊緣：四個斜向近點（亮邊）＋四個遠點（光從邊緣包過來、邊緣先化進光裡）
    '     vec2 e1=(0.05*uUnit)/uDoorBox.zw;vec2 e2=(0.2*uUnit)/uDoorBox.zw;',
    '     float r1=step(0.022,abs(texture2D(uShard,u+e1).r-want))+step(0.022,abs(texture2D(uShard,u-e1).r-want))',
    '      +step(0.022,abs(texture2D(uShard,u+vec2(e1.x,-e1.y)).r-want))+step(0.022,abs(texture2D(uShard,u+vec2(-e1.x,e1.y)).r-want));',
    '     float r2=step(0.022,abs(texture2D(uShard,u+vec2(e2.x,0.0)).r-want))+step(0.022,abs(texture2D(uShard,u-vec2(e2.x,0.0)).r-want))',
    '      +step(0.022,abs(texture2D(uShard,u+vec2(0.0,e2.y)).r-want))+step(0.022,abs(texture2D(uShard,u-vec2(0.0,e2.y)).r-want));',
    '     float n=tn(pi/uUnit*5.0+float(i)*7.0);',
    '     float diss=smoothstep(0.6,1.0,f)*1.35-0.35+r2*0.25*smoothstep(0.4,0.85,f);',  // 從邊緣開始化進光裡
    '     if(n>diss){sp=pi;prog=f;hole=false;rim=r1*0.25;wrap=r2*0.25;}',
    '     break;}',
    '   }',
    '  }',
    ' }',
    ' vec3 col;',
    // 門後的強光：上方偏中的白熱核心，往外是暖金色；光芒在洞裡也看得到一點（碎塊化掉時也是融進這個顏色）
    ' vec3 hl=vec3(0.0);',
    ' if(fb>0.0){vec2 hq=(dc-vec2(0.0,0.18*uDoorRect.w))/uDoorRect.zw;float hr2=dot(hq,hq);',
    '  float hray=tn(vec2(atan(dc.y,dc.x)*7.0,uTime*0.12));',
    '  hl=vec3(1.0,0.55,0.24)*(1.4+1.3*uOpen.y)*(0.8+0.4*hray)+vec3(1.0,0.93,0.8)*exp(-hr2*1.8)*(1.5+6.0*uOpen.y);}',
    ' vec3 lc=vec3(1.0,0.84,0.6);',
    ' if(hole){',
    '  col=hl;',
    // 洞口的厚度：沿邊一圈參差的斷面（暗的碎石），越往裡越被光吃掉
    '  float d=(fb-0.5)*2.0;float rough=tn(p/uUnit*2.2)*0.65+tn(p/uUnit*7.0+5.0)*0.35;',
    '  float bw=0.4+0.5*rough;float bev=1.0-smoothstep(bw-0.05,bw,d);',
    '  if(bev>0.0){vec3 a2=texture2D(uB0,p/uRes).rgb;a2*=a2;float k=d/bw;',
    '   vec3 bc=a2*(0.12+0.5*k*k)*vec3(1.0,0.85,0.7)+lc*pow(k,8.0)*2.5;',
    '   col=mix(col,bc,bev*(1.0-0.6*smoothstep(1.4,2.7,uOpen.w)));}',
    ' }else{',
    '  col=shade(sp,prog>=0.0?1.0:0.0);',
    // 碎塊：逆光（暗但石紋還在）、邊緣一圈強烈的暖色亮邊、光從邊緣包過來
    '  if(prog>=0.0){col*=0.8-0.4*prog;vec3 rc=vec3(1.0,0.62,0.3);col+=rc*rim*(4.0+6.0*prog)*(0.3+uOpen.y)+rc*wrap*(0.6+3.0*prog)*(0.3+uOpen.y);col=mix(col,hl,smoothstep(0.55,1.0,prog)*0.85);}',
    ' }',
    // 光芒、溢出的光、光裡的灰塵
    ' if(uOpen.w>0.0){',
    '  float sdr=sdRBox(dc,uDoorRect.zw,min(uDoorRect.z,uDoorRect.w)*0.9)/uUnit;',
    '  float ang=atan(dc.y,dc.x);',
    '  float ray=pow(tn(vec2(ang*6.0,uTime*0.15)),3.0)*1.5+pow(tn(vec2(ang*15.0+3.0,-uTime*0.1)),5.0)*1.2;',
    '  float outside=step(fb,0.5)*(prog>=0.0?0.0:1.0);float edgeS=smoothstep(0.0,0.5,fb);',
    '  float hz=exp(-max(sdr,0.0)*1.3);',
    '  col+=lc*(hz*0.3*mix(0.15,1.0,outside)+outside*(edgeS*edgeS*edgeS*1.5+ray*exp(-max(sdr,0.0)*0.55)*0.3))*uOpen.w;',
    '  float mt=smoothstep(0.86,0.95,tn(p/uUnit*9.0+vec2(uTime*0.06,uTime*0.13)))*smoothstep(0.7,0.9,tn(p/uUnit*1.3-vec2(uTime*0.03,0.0)+9.0));',
    '  col+=lc*mt*(hz+ray*0.3)*min(uOpen.w,1.0)*(hole?0.5:1.2);',
    ' }',
    ' col=1.0-exp(-col*1.05);',
    ' gl_FragColor=vec4(sqrt(col),1.0);',
    '}'
  ].join('\n');

  // 每格第二道（到螢幕）：鏡頭縮放／震動；地板打光＋積水倒影（鏡射牆的 FBO）；暈影、顆粒、曝光到全白
  var COMP = COMMON + '\n' + LIGHTS + '\n' + [
    'uniform vec2 uRes;uniform float uUnit,uTime,uFocal;',
    'uniform sampler2D uWall,uB0,uB1,uNoise;',
    'uniform vec4 uFloorV;',     // x 地板線 GL y、y 地平線 GL y、z 中心 x、w 倒影拉伸
    'uniform vec4 uCam;',        // xy 推進中心、z 縮放、w 未用
    'uniform vec4 uFx;',         // xy 震動、z 全白、w 顆粒種子
    'uniform vec4 uDrip;',       // xy 水滴落點（地板座標）、z 經過時間、w 強度
    'uniform vec4 uDoorF;',      // x 門中心 X（地板座標）、y 門半寬、z 門光、w 門高（單位）
    'uniform vec4 uPool;',
    'vec4 tn4(vec2 p){return texture2D(uNoise,p*0.015625);}',
    'vec3 W(vec2 px){vec3 c=texture2D(uWall,px/uRes).rgb;return c;}',
    'void main(){',
    ' vec2 p=vUv*uRes;vec2 sp=uCam.xy+(p-uCam.xy)/uCam.z+uFx.xy;',
    ' vec3 col;float fl=uFloorV.x;',
    ' if(sp.y>=fl){col=W(sp);}else{',
    '  float dy=fl-sp.y;float w=(uFloorV.y-fl)/(uFloorV.y-sp.y);',
    '  float X=(sp.x-uFloorV.z)/uUnit*w;float Z=uFocal/uUnit*(1.0-w);vec2 fp=vec2(X,Z);',
    '  vec2 uv=sp/uRes;vec4 t0=texture2D(uB0,uv);vec4 t1=texture2D(uB1,uv);',
    '  vec3 alb=t0.rgb*t0.rgb;float ao=t1.b;float pm=t1.a;',
    '  float pud=smoothstep(0.6,0.66,pm);',  // 水窪邊緣要清楚（凸起的石面露出水面）
    // 水面波紋：兩層緩慢流動的雜訊＋偶爾一圈水滴漣漪
    '  vec4 r1=tn4(fp*vec2(2.2,3.2)+vec2(uTime*0.11,uTime*0.07));vec4 r2=tn4(fp*vec2(5.0,7.0)-vec2(uTime*0.16,-uTime*0.05));',
    '  vec2 rn=(r1.xy-0.5)*0.7+(r2.zw-0.5)*0.4;',
    '  vec2 dd=(fp-uDrip.xy)*vec2(1.0,1.6);float dr=length(dd);float rr=uDrip.z*0.55;',
    '  float ring=sin((dr-rr)*55.0)*exp(-pow((dr-rr)*9.0,2.0))*exp(-uDrip.z*1.4)*uDrip.w;',
    '  rn+=ring*dd/max(dr,0.001)*1.3;',
    '  vec3 Nf=normalize(vec3((t1.x*2.0-1.0)*(1.0-pud)*1.3+rn.x*0.05*pud,1.0,-(t1.y*2.0-1.0)*(1.0-pud)*1.3+rn.y*0.05*pud));',
    // 倒影：以地板線鏡射牆的畫面；越靠近鏡頭拉得越高（藝術化，讓腳印與火焰映得到水裡）
    '  float k=1.0+uFloorV.w*dy/max(fl,1.0);',
    '  vec2 rp=vec2(sp.x+rn.x*9.0*w,fl+dy*k+rn.y*6.0*w);',
    '  float bl=1.0+dy*0.012;',
    '  vec3 refl=(W(rp+vec2(-bl,0.0))+W(rp+vec2(bl,0.0))+W(rp+vec2(0.0,bl*1.6))+W(rp+vec2(0.0,-bl*0.6)))*0.25;',
    '  float fres=0.5+0.45*pow(w,3.0);',
    // 地板打光：與牆同一組燈；地板座標轉成牆的單位（x 右、y 上、z 朝鏡頭）
    '  vec3 Pf=vec3(uFloorV.z/uUnit+X,fl/uUnit,Z);vec3 cam=vec3(uFloorV.z/uUnit,uFloorV.y/uUnit,uFocal/uUnit);',
    '  vec3 V=normalize(cam-Pf);',
    '  float pool=exp(-dot((sp-uPool.xy)/(uPool.z*1.3),(sp-uPool.xy)/(uPool.z*1.3)));',
    '  vec3 amb=vec3(0.052,0.06,0.076)*ao+vec3(0.22,0.255,0.32)*(0.2+0.8*pool)*0.4*uPool.w*ao;',
    '  vec3 wetAlb=alb*mix(1.0,0.5,smoothstep(0.35,0.62,pm));',
    '  vec3 lit=wetAlb*amb+lights(Pf,Nf,V,wetAlb,0.12+0.2*(1.0-pud),20.0,1.0);',
    // 門後的光鋪在地上（從門口往鏡頭方向漸弱）
    '  float dl=exp(-pow(max(abs(X-uDoorF.x)-uDoorF.y*0.6,0.0)*0.8,2.0))*exp(-Z*0.35);',
    '  lit+=wetAlb*vec3(1.0,0.86,0.6)*dl*uDoorF.z*3.0;',
    '  vec3 pl=vec3(1.0,0.86,0.62)*dl*uDoorF.z*pud*0.35;',  // 水面上的門光（亮的光池）
    '  vec3 litD=sqrt(1.0-exp(-lit*1.05));',
    '  vec3 rf=refl*vec3(0.92,0.95,1.0);',
    '  col=mix(litD,rf,pud*fres)+(1.0-pud)*rf*rf*0.06*fres+pl;',
    '  col*=1.0-0.3*smoothstep(0.4,0.6,pm)*(1.0-pud);',  // 積水邊緣的深色濕圈
    '  col=mix(col,col*0.6,smoothstep(0.03,0.0,dy/uUnit));',  // 牆腳與地板交界的一條暗線
    ' }',
    ' vec2 vq=(vUv-0.5)*vec2(1.0,0.92);',
    ' col*=mix(1.0-0.62*pow(clamp(length(vq)*1.35,0.0,1.0),2.2),1.0,uFx.z);',
    ' col+=(hash12(gl_FragCoord.xy+uFx.w)-0.5)*0.03*(1.0-uFx.z);',
    ' col=mix(col,vec3(1.0),uFx.z);',
    ' gl_FragColor=vec4(col,1.0);',
    '}'
  ].join('\n');

  // ---------- 用 Canvas2D 畫腳印的各層遮罩 ----------
  function layerAlpha(size, scale, off, draw) {
    var cv = document.createElement('canvas'); cv.width = cv.height = size;
    var c = cv.getContext('2d');
    c.setTransform(scale, 0, 0, scale, off, off);
    c.fillStyle = c.strokeStyle = '#fff';
    c.lineCap = c.lineJoin = 'round';
    draw(c);
    var d = c.getImageData(0, 0, size, size).data, out = new Float32Array(size * size);
    for (var i = 0; i < out.length; i++) out[i] = d[i * 4 + 3] / 255;
    return out;
  }
  function drawToes(c, part) {
    var path = new Path2D(part === 'inner' ? P.INNER : P.FLAME);
    P.TOES.forEach(function (t) {
      c.save(); c.translate(t.x, t.y); c.rotate(t.rot * Math.PI / 180); c.scale(t.k * t.side, t.k); c.fill(path); c.restore();
    });
  }
  function drawStroke(d) { return function (c) { c.lineWidth = P.STROKE; c.stroke(new Path2D(d)); }; }
  // 合成 RGBA（並上下翻轉：Canvas 的第一列在上，GL 貼圖的第一列在下）
  function pack(w, h, chans) {
    var out = new Uint8Array(w * h * 4), x, y, k, i, o;
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
      i = y * w + x; o = ((h - 1 - y) * w + x) * 4;
      for (k = 0; k < 4; k++) out[o + k] = chans[k] ? clamp(Math.round(chans[k][i] * 255), 0, 255) : 0;
    }
    return out;
  }

  function buildIcon() {
    // 清晰版：domain＝icon 方框，512²；r 腿、g V、b 趾墊、a 內焰
    var S = 512, sc = S / 64;
    var legs = layerAlpha(S, sc, 0, drawStroke(P.LEGS)), v = layerAlpha(S, sc, 0, drawStroke(P.V));
    var toes = layerAlpha(S, sc, 0, function (c) { drawToes(c, 'flame'); });
    var inner = layerAlpha(S, sc, 0, function (c) { drawToes(c, 'inner'); });
    // 柔和版：domain＝2 倍方框（四周各多半格），256²；r 掌墊刻槽剖面（斜面）、g 槽的中線（0 槽邊 → 1 正中央）、b 掌墊光暈、a 趾墊光暈
    var T = 256, ts = T / 128, off = T / 4;
    var padS = layerAlpha(T, ts, off, function (c) { drawStroke(P.LEGS)(c); drawStroke(P.V)(c); });
    var toeG = layerAlpha(T, ts, off, function (c) { drawToes(c, 'flame'); });
    var padG = new Float32Array(padS), ridge = new Float32Array(padS), i;
    blur(padS, T, T, 1, 3); blur(ridge, T, T, 3, 3);
    blur(padG, T, T, 7, 3); blur(toeG, T, T, 6, 3);
    for (i = 0; i < padG.length; i++) { padG[i] = Math.min(1, padG[i] * 1.6); toeG[i] = Math.min(1, toeG[i] * 1.6); ridge[i] = sat((ridge[i] - 0.5) / 0.42); }
    // 流動距離用的掌墊格子（128²，第一列在上）
    var G = 128, mask = new Uint8Array(G * G);
    for (var y = 0; y < G; y++) for (var x = 0; x < G; x++) { var j = (y * 4 + 2) * S + x * 4 + 2; mask[y * G + x] = (legs[j] > 0.35 || v[j] > 0.35) ? 1 : 0; }
    return { A: pack(S, S, [legs, v, toes, inner]), B: pack(T, T, [padS, ridge, padG, toeG]), mask: mask, G: G };
  }

  // 掌墊內的「沿槽距離」：從點擊點沿著刻槽流過去（chamfer 3-4 距離，正反掃幾輪收斂）
  function buildFlow(icon, ux, uy) {
    var G = icon.G, m = icon.mask, n = G * G, d = new Float32Array(n), i, x, y, best = 1e9, sx = 0, sy = 0, it;
    var gx = ux / 64 * G, gy = uy / 64 * G;
    for (y = 0; y < G; y++) for (x = 0; x < G; x++) if (m[y * G + x]) { var dd = (x - gx) * (x - gx) + (y - gy) * (y - gy); if (dd < best) { best = dd; sx = x; sy = y; } }
    for (i = 0; i < n; i++) d[i] = 1e9;
    d[sy * G + sx] = 0;
    function relax(x, y, nx, ny, c) { if (nx < 0 || ny < 0 || nx >= G || ny >= G || !m[ny * G + nx]) return; var a = d[ny * G + nx] + c; if (a < d[y * G + x]) d[y * G + x] = a; }
    for (it = 0; it < 4; it++) {
      for (y = 0; y < G; y++) for (x = 0; x < G; x++) if (m[y * G + x]) { relax(x, y, x - 1, y, 3); relax(x, y, x, y - 1, 3); relax(x, y, x - 1, y - 1, 4); relax(x, y, x + 1, y - 1, 4); }
      for (y = G - 1; y >= 0; y--) for (x = G - 1; x >= 0; x--) if (m[y * G + x]) { relax(x, y, x + 1, y, 3); relax(x, y, x, y + 1, 3); relax(x, y, x + 1, y + 1, 4); relax(x, y, x - 1, y + 1, 4); }
    }
    var mx = 1; for (i = 0; i < n; i++) if (d[i] < 1e8 && d[i] > mx) mx = d[i];
    var out = new Uint8Array(n * 4);
    for (y = 0; y < G; y++) for (x = 0; x < G; x++) {
      i = y * G + x; var v = d[i] < 1e8 ? Math.round(d[i] / mx * 250) : 255, o = ((G - 1 - y) * G + x) * 4;
      out[o] = out[o + 1] = out[o + 2] = v; out[o + 3] = 255;
    }
    return out;
  }

  // ---------- 門與裂痕（Canvas2D 畫線，亮度＝到達時間；碎塊＝Voronoi） ----------
  // 門貼圖 tex：r 裂縫（亮度＝到達時間）、g 縫中心的細光芯（同樣編到達時間）、b 裂縫周圍光暈的覆蓋率、a 門洞
  // 碎塊貼圖 shard：r 碎塊編號×40、g 光暈的平均到達時間、b 門洞遮罩模糊過（0.5＝洞口邊；畫洞口厚度與溢出的光）
  function buildDoor(L, W, H) {
    var rnd = rngOf(SEED), s = L.s, cx = L.cx;
    var bot = L.floorY + 0.03 * s, top = Math.max(L.cy - 0.86 * s, 0.035 * H);
    var dh = bot - top, dw = Math.min(1.55 * s, 0.8 * dh, 0.84 * W);
    var shoulder = top + Math.min(dw * 0.5, dh * 0.38);
    var m = 0.3 * s, x0 = cx - dw / 2 - m, x1 = cx + dw / 2 + m, y0 = top - m, y1 = bot;
    var TW = clamp(Math.round(x1 - x0), 256, 1024), TH = clamp(Math.round(TW * (y1 - y0) / (x1 - x0)), 128, 1024);
    var sx = TW / (x1 - x0), sy = TH / (y1 - y0);
    function T(pt) { return [(pt[0] - x0) * sx, (pt[1] - y0) * sy]; }
    // 門的外框（CSS px，y 向下）：左邊往上 → 不規則拱頂 → 右邊往下；頂點少、抖動大＝斷口是一段段直的石頭斷面
    var base = [], i, N = 28;
    var side = bot - shoulder, arch = Math.PI * Math.sqrt((dw / 2) * (dw / 2) / 2 + (shoulder - top) * (shoulder - top) / 2), tot = 2 * side + arch;
    for (i = 0; i <= N; i++) {
      var u = i / N, pt, ds = u * tot;
      if (ds < side) pt = [cx - dw / 2, bot - ds];
      else if (ds < side + arch) { var a = Math.PI * (1 - (ds - side) / arch); pt = [cx + Math.cos(a) * dw / 2, shoulder - Math.sin(a) * (shoulder - top)]; }
      else pt = [cx + dw / 2, shoulder + (ds - side - arch)];
      base.push({ p: pt, u: u });
    }
    var outline = [];
    for (i = 0; i < base.length; i++) {
      var b = base[i], pr = base[Math.max(i - 1, 0)].p, nx = base[Math.min(i + 1, N)].p;
      var tx = nx[0] - pr[0], ty = nx[1] - pr[1], tl = Math.sqrt(tx * tx + ty * ty) || 1;
      var j = (i === 0 || i === N) ? 0 : (rnd() - 0.5) * 0.13 * s;
      outline.push({ p: [b.p[0] - ty / tl * j, b.p[1] + tx / tl * j], u: b.u });
    }
    // 到達時間：兩側中段（腳印旁的裂縫接到這裡）先裂，往上到拱頂最後、往下到地面
    var uL = 0.2, uR = 0.8;
    function arrOut(u) { var d = u < 0.5 ? Math.abs(u - uL) / (0.5 - uL) : Math.abs(u - uR) / (uR - 0.5); return clamp(0.3 + 0.56 * d, 0, 0.9); }
    function iconPt(ix, iy) { return [L.x + ix / 64 * s, L.y + iy / 64 * s]; }
    function outAt(u) { var k = clamp(Math.round(u * N), 0, N); return outline[k].p; }

    var cv = document.createElement('canvas'); cv.width = TW; cv.height = TH;
    var c = cv.getContext('2d'); c.fillStyle = '#000'; c.fillRect(0, 0, TW, TH);
    c.globalCompositeOperation = 'lighten'; c.lineCap = 'butt'; c.lineJoin = 'miter';
    var px = Math.max(sx, 0.4) * 3.0 * clamp(s / 392, 0.55, 1.2); // 縫寬跟著掌印大小（手機上不會太粗） // 線寬（貼圖像素／CSS px）
    // 一段裂縫：r 畫整條縫寬、g 只畫正中央約三分之一寬的光芯（lighten 逐通道取大，互不影響）
    function seg(a, b, arr, wid) {
      var v = Math.round(255 * (1 - 0.9 * arr)), A = T(a), B = T(b);
      c.lineCap = 'round';
      c.strokeStyle = 'rgb(' + v + ',0,0)'; c.lineWidth = wid; c.beginPath(); c.moveTo(A[0], A[1]); c.lineTo(B[0], B[1]); c.stroke();
      c.strokeStyle = 'rgb(0,' + v + ',0)'; c.lineWidth = Math.max(0.9, wid * 0.24); c.beginPath(); c.moveTo(A[0], A[1]); c.lineTo(B[0], B[1]); c.stroke();
    }
    // 裂縫路徑：石頭的斷口是幾段近乎直線、轉角尖銳（只做兩三層中點位移，越細的層級抖動衰減越快）
    function jag(a, b, n, amp) {
      var pts = [a, b], lv, k, depth = n > 6 ? 3 : 2, am = amp * 0.9;
      for (lv = 0; lv < depth; lv++) {
        var nx = [pts[0]];
        for (k = 0; k < pts.length - 1; k++) {
          var p0 = pts[k], p1 = pts[k + 1], dx = p1[0] - p0[0], dy = p1[1] - p0[1], l = Math.sqrt(dx * dx + dy * dy) || 1, o = (rnd() - 0.5) * am * l;
          var tt = 0.35 + 0.3 * rnd();
          nx.push([p0[0] + dx * tt - dy / l * o, p0[1] + dy * tt + dx / l * o], p1);
        }
        pts = nx; am *= 0.55;
      }
      return pts;
    }
    function crack(pts, a0, a1, w0, w1, branch) {
      var wv = 0.75 + 0.5 * rnd();
      for (var k = 0; k < pts.length - 1; k++) {
        var t = k / (pts.length - 1);
        wv = clamp(wv + (rnd() - 0.5) * 0.5, 0.55, 1.35); // 縫寬沿路慢慢變
        seg(pts[k], pts[k + 1], a0 + (a1 - a0) * (t + 0.5 / (pts.length - 1)), (w0 + (w1 - w0) * t) * wv * px);
        if (branch && rnd() < branch * 0.3) { // 少數髮絲般的分岔
          var q = pts[k], ang = rnd() * Math.PI * 2, len = (0.03 + rnd() * 0.07) * s;
          crack(jag(q, [q[0] + Math.cos(ang) * len, q[1] + Math.sin(ang) * len], 3, 0.6), a0 + (a1 - a0) * t + 0.03, Math.min(0.95, a0 + (a1 - a0) * t + 0.1), 0.7, 0.35, 0);
        }
      }
    }
    // 門框（最粗）：直的一段一段，偶爾往外岔出一條細縫
    for (i = 0; i < outline.length - 1; i++) {
      var aa = outline[i], bb = outline[i + 1], ar = arrOut((aa.u + bb.u) / 2);
      seg(aa.p, bb.p, ar, (2.0 + rnd() * 1.6) * px);
      if (rnd() < 0.22) {
        var ang2 = Math.atan2(aa.p[1] - (top + dh * 0.55), aa.p[0] - cx) + (rnd() - 0.5) * 1.4, len2 = (0.05 + rnd() * 0.12) * s;
        crack(jag(aa.p, [aa.p[0] + Math.cos(ang2) * len2, aa.p[1] + Math.sin(ang2) * len2], 4, 0.6), ar + 0.03, Math.min(0.95, ar + 0.12), 1.1, 0.4, 0);
      }
    }
    // 從腳印旁裂出去：兩條腿下緣 → 門框兩側；外側趾 → 門框肩部；內側趾 → 拱頂；V 尖 → 地面
    crack(jag(iconPt(17, 52), outAt(uL), 9, 0.4), 0.0, 0.3, 2.4, 2.0, 0.25);
    crack(jag(iconPt(47, 50), outAt(uR), 9, 0.4), 0.03, 0.31, 2.4, 2.0, 0.25);
    crack(jag(iconPt(7, 22), outAt(0.36), 7, 0.45), 0.12, 0.5, 2.0, 1.6, 0.2);
    crack(jag(iconPt(57, 22), outAt(0.64), 7, 0.45), 0.15, 0.52, 2.0, 1.6, 0.2);
    crack(jag(iconPt(26, 5), outAt(0.47), 7, 0.45), 0.25, 0.72, 1.8, 1.4, 0.15);
    crack(jag(iconPt(32, 56), [cx + 0.05 * s, bot], 7, 0.4), 0.06, 0.5, 2.2, 1.8, 0.2);
    crack(jag(iconPt(36, 24), iconPt(31, 34), 5, 0.5), 0.1, 0.3, 1.5, 1.1, 0);

    var fcv = document.createElement('canvas'); fcv.width = TW; fcv.height = TH;
    var fc = fcv.getContext('2d'); fc.fillStyle = '#fff'; fc.beginPath();
    outline.forEach(function (o, k) { var q = T(o.p); if (k) fc.lineTo(q[0], q[1]); else fc.moveTo(q[0], q[1]); });
    fc.closePath(); fc.fill();

    var cd = c.getImageData(0, 0, TW, TH).data, fd = fcv.getContext('2d').getImageData(0, 0, TW, TH).data;
    var n = TW * TH, R = new Float32Array(n), Gc = new Float32Array(n), F = new Float32Array(n), ids = new Float32Array(n);
    for (i = 0; i < n; i++) { R[i] = cd[i * 4] / 255; Gc[i] = cd[i * 4 + 1] / 255; F[i] = fd[i * 4 + 3] / 255; }
    // 碎塊種子：門內分 3 列、每列 2 塊（交錯＋抖動）
    var seeds = [], rows = [0.2, 0.52, 0.82];
    rows.forEach(function (fy, r) {
      for (var k = 0; k < 2; k++) seeds.push([cx + ((k ? 0.24 : -0.24) + (r % 2 ? 0.1 : -0.1) + (rnd() - 0.5) * 0.16) * dw, top + (fy + (k ? 0.09 : -0.09) * (r % 2 ? -1 : 1)) * dh + (rnd() - 0.5) * 0.12 * dh]);
    });
    var sum = [], x, y, k;
    for (k = 0; k < NSHARD; k++) sum.push([0, 0, 0]);
    var nsc = 5 / s;
    for (y = 0; y < TH; y++) for (x = 0; x < TW; x++) {
      i = y * TW + x; if (F[i] < 0.5) continue;
      var cx2 = x0 + (x + 0.5) / sx, cy2 = y0 + (y + 0.5) / sy, d1 = 1e9, d2 = 1e9, best = 0;
      var jx = (vnoise(cx2 * nsc, cy2 * nsc) - 0.5) * 0.16 * s, jy = (vnoise(cx2 * nsc + 9, cy2 * nsc) - 0.5) * 0.16 * s;
      for (k = 0; k < NSHARD; k++) {
        var ddx = cx2 + jx - seeds[k][0], ddy = cy2 + jy - seeds[k][1], dd = Math.sqrt(ddx * ddx + ddy * ddy);
        if (dd < d1) { d2 = d1; d1 = dd; best = k; } else if (dd < d2) d2 = dd;
      }
      ids[i] = (best + 1) * 40 / 255; sum[best][0] += cx2; sum[best][1] += cy2; sum[best][2]++;
      var e = (d2 - d1) / 2 * sx; // 到碎塊邊界的貼圖像素距離：最後一刻才出現的細縫
      if (e < 1.4) { var arr = 0.8 + 0.1 * vnoise(cx2 * nsc * 2, cy2 * nsc * 2), vv = (1 - 0.9 * arr) * clamp(1.4 - e, 0, 1); R[i] = Math.max(R[i], vv); if (e < 0.5) Gc[i] = Math.max(Gc[i], vv); }
    }
    // 裂縫周圍的光暈（窄）：覆蓋率模糊（b）與加權平均到達時間，著色器才能讓光暈跟著裂縫一起出現
    var cov = new Float32Array(n), wa = new Float32Array(n);
    for (i = 0; i < n; i++) if (R[i] > 0.02) { cov[i] = 1; wa[i] = (1 - R[i]) / 0.9; }
    var br = Math.max(2, Math.round(0.016 * s * sx));
    blur(cov, TW, TH, br, 3); blur(wa, TW, TH, br, 3);
    var G2 = new Float32Array(n), B2 = new Float32Array(n), Fb = new Float32Array(F), one = new Float32Array(n);
    for (i = 0; i < n; i++) { G2[i] = cov[i] > 1e-4 ? clamp(wa[i] / cov[i], 0, 1) : 1; B2[i] = Math.min(1, cov[i] * 4); one[i] = 1; }
    blur(Fb, TW, TH, Math.max(2, Math.round(0.065 * s * sx)), 3);
    // 碎塊中心（GL）與消失點（門的中心略上）：碎塊一邊旋轉一邊往消失點縮小遠去
    var cent = sum.map(function (q) { return q[2] ? [q[0] / q[2], H - q[1] / q[2]] : [cx, H - (top + bot) / 2]; });
    return {
      tex: pack(TW, TH, [R, Gc, B2, F]), shard: pack(TW, TH, [ids, G2, Fb, one]), TW: TW, TH: TH,
      box: [x0, H - y1, x1 - x0, y1 - y0],                     // GL 座標
      rect: [cx, H - (top + bot) / 2, dw / 2, dh / 2],         // 門中心與半寬高（GL）
      vp: [cx, H - (top + bot) / 2 + 0.12 * dh],
      cent: cent, order: cent.map(function (q, k) { return 0.06 * Math.floor(k / 2) + rnd() * 0.12; }), // 上排先走，同排錯開
      spin: cent.map(function () { return rnd(); }), drift: cent.map(function () { return [rnd() - 0.5, rnd() - 0.5]; })
    };
  }

  // 平滑、可平鋪的值雜訊貼圖（256²、每 4 格一個格點、四個通道互相獨立）：火焰、波紋、灰塵都用它，每次取樣只要一次貼圖讀取
  function buildNoise() {
    var S = 256, C = 64, rnd = rngOf(SEED + 7), lat = new Float32Array(C * C * 4), out = new Uint8Array(S * S * 4), i, x, y, k;
    for (i = 0; i < lat.length; i++) lat[i] = rnd();
    function L(ix, iy, k) { return lat[(((iy + C) % C) * C + ((ix + C) % C)) * 4 + k]; }
    for (y = 0; y < S; y++) for (x = 0; x < S; x++) {
      var fx = x / 4, fy = y / 4, ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy;
      tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
      for (k = 0; k < 4; k++) {
        var a = L(ix, iy, k), b = L(ix + 1, iy, k), c = L(ix, iy + 1, k), d = L(ix + 1, iy + 1, k);
        out[(y * S + x) * 4 + k] = Math.round(255 * (a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty));
      }
    }
    return out;
  }

  // ---------- 建立 ----------
  function create(host, opts) {
    opts = opts || {};
    if (!P || !window.WebGLRenderingContext || typeof Path2D === 'undefined') return null;
    var canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.display = 'block'; canvas.style.width = '100%'; canvas.style.height = '100%';
    var attrs = { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: !opts.allowSoftware };
    var gl = null;
    try { gl = canvas.getContext('webgl', attrs) || canvas.getContext('experimental-webgl', attrs); } catch (e) { gl = null; }
    if (!gl) return null;
    var inst = null;
    try { inst = setup(host, canvas, gl, opts); } catch (e) { inst = null; if (window.console && console.warn) console.warn('HubGateGL:', e && e.message); }
    if (!inst) { if (canvas.parentNode) canvas.parentNode.removeChild(canvas); var lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext(); return null; }
    return inst;
  }

  function setup(host, canvas, gl, opts) {
    var hp = gl.getShaderPrecisionFormat && gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT);
    if (!hp || hp.precision < 16) return null; // 沒有 highp 的老裝置（雜訊會壞）→ 交給簡易版

    // --- 著色器 ---
    function sh(type, src) { var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) { var log = gl.getShaderInfoLog(s); gl.deleteShader(s); throw new Error('shader: ' + log); } return s; }
    var vs = sh(gl.VERTEX_SHADER, VS);
    function prog(fsSrc, names) {
      var p = gl.createProgram(), f = sh(gl.FRAGMENT_SHADER, fsSrc);
      gl.attachShader(p, vs); gl.attachShader(p, f); gl.bindAttribLocation(p, 0, 'aPos'); gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error('link: ' + gl.getProgramInfoLog(p));
      gl.deleteShader(f);
      var u = { p: p };
      names.split(' ').forEach(function (n) { u[n] = gl.getUniformLocation(p, n); });
      return u;
    }
    var GEO = 'uRes uUnit uFloor uHor uCx uFocal';
    var pBakeA = prog(BAKE_A, GEO + ' uNRows uSeed uRows uIconA uIconB uIconBox');
    var pBakeB = prog(BAKE_B, GEO + ' uB0 uTex uAo uSlope');
    var pWall = prog(WALL, 'uG uB0 uB1 uNoise uIconA uIconB uFlow uDoor uShard uIconBox uDoorBox uDoorRect uPool uLegs uVc uOuter uCore uInj uToe uFire uCrack uOpen uShA uShB uShF uLp uLc');
    var pComp = prog(COMP, 'uRes uUnit uTime uFocal uWall uB0 uB1 uNoise uFloorV uCam uFx uDrip uDoorF uPool uLp uLc');

    var vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);

    function tex(w, h, data, linear, repeat) {
      var t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data || null);
      var f = linear ? gl.LINEAR : gl.NEAREST, wr = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wr); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wr);
      return t;
    }
    function fbo(t) { var f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); var ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE; gl.bindFramebuffer(gl.FRAMEBUFFER, null); if (!ok && !gl.isContextLost()) throw new Error('fbo'); return f; }

    var icon = buildIcon();
    var tNoise = tex(256, 256, buildNoise(), true, true);
    var tIconA = tex(512, 512, icon.A, true), tIconB = tex(256, 256, icon.B, true);
    var tFlow = tex(icon.G, icon.G, buildFlow(icon, 32, 50), true);
    var tDoor = null, tShard = null, tB0 = null, tB1 = null, fB0 = null, fB1 = null, tWall = null, fWall = null;

    // --- 狀態 ---
    var W = 1, H = 1, L = null, door = null, unit = 1, bakeScale = 1, scaleLv = [1], lv = 0, rw = 1, rh = 1;
    var pal = opts.palette || P.today();
    var col = {};
    function setPalette(p) {
      var legs = hex2lin(p.legs), v = hex2lin(p.v), toe = hex2lin(p.toe), inner = hex2lin(p.inner);
      col.legs = legs; col.v = v;
      // 熔光在畫面上的亮度（色調映射之後的線性值）：V 推到最亮、最飽和；腿的最亮通道只到 0.68，很淡的腿色才不會變成白色塑膠管
      var kv = 0.97 / Math.max(v[0], v[1], v[2], 1e-3);
      var kl = 0.68 / Math.max(legs[0], legs[1], legs[2], 1e-3);
      U.legs[0] = legs[0]; U.legs[1] = legs[1]; U.legs[2] = legs[2]; U.legs[3] = kl;
      U.v[0] = v[0]; U.v[1] = v[1]; U.v[2] = v[2]; U.v[3] = kv;
      // 火焰：外焰＝趾墊色往真火的橘推；內焰＝內焰色拉亮再往暖白推（看起來像真的高溫）
      col.outer = mix3(boost(toe), [1.0, 0.42, 0.08], 0.45);
      col.core = mix3(boost(inner), [1.0, 0.92, 0.72], 0.45);
    }
    var U = { // 每格都會更新的 uniform（預先配置，迴圈裡不產生新物件）
      toe: new Float32Array(16), fire: new Float32Array(16), lp: new Float32Array(NL * 4), lc: new Float32Array(NL * 4),
      shA: new Float32Array(NSHARD * 4), shB: new Float32Array(NSHARD * 4), shF: new Float32Array(8), legs: new Float32Array(4), v: new Float32Array(4),
      inj: new Float32Array(4), crack: new Float32Array(4), open: new Float32Array(4), cam: new Float32Array(4), fx: new Float32Array(4),
      drip: new Float32Array(4), doorF: new Float32Array(4), pool: new Float32Array(4)
    };
    setPalette(pal);

    function measure() {
      var r = host.getBoundingClientRect();
      W = Math.max(1, Math.round(r.width || window.innerWidth)); H = Math.max(1, Math.round(r.height || window.innerHeight));
      L = P.layout(W, H); unit = L.s / 4.5;
      var dpr = Math.min(window.devicePixelRatio || 1, 1.5), base = Math.min(dpr, Math.sqrt(MAX_PX / (W * H)));
      scaleLv = [base];
      [0.82, 0.68].forEach(function (f) { if (base * f > 0.5) scaleLv.push(base * f); });
      if (base > 0.5) scaleLv.push(0.5);
      bakeScale = base;
    }

    function bake() {
      var bw = Math.max(2, Math.round(W * bakeScale)), bh = Math.max(2, Math.round(H * bakeScale));
      [tB0, tB1].forEach(function (t) { if (t) gl.deleteTexture(t); }); [fB0, fB1].forEach(function (f) { if (f) gl.deleteFramebuffer(f); });
      tB0 = tex(bw, bh, null, true); tB1 = tex(bw, bh, null, true); fB0 = fbo(tB0); fB1 = fbo(tB1);
      // 石層：從地板往上，層高 0.78–1.2 單位，最底一層（基座）高一點
      var rnd = rngOf(SEED + 3), rows = new Float32Array(24), y = 0, n = 0, wallH = L.floorY / unit + 0.5;
      rows[0] = 0;
      while (y < wallH && n < 23) { y += (n === 0 ? 1.25 : 0.78 + rnd() * 0.42); rows[++n] = y; }
      for (var i = n + 1; i < 24; i++) rows[i] = 1e5;
      if (y < wallH) rows[n] = 1e5;
      var floorGL = H - L.floorY, hor = H - L.cy, focal = 0.9 * H;
      gl.viewport(0, 0, bw, bh); gl.disable(gl.SCISSOR_TEST);
      // 第一道：底色＋高度
      gl.bindFramebuffer(gl.FRAMEBUFFER, fB0); gl.useProgram(pBakeA.p);
      geo(pBakeA, floorGL, hor, focal);
      gl.uniform1f(pBakeA.uNRows, n); gl.uniform1f(pBakeA.uSeed, 17.0); gl.uniform1fv(pBakeA.uRows, rows);
      gl.uniform4f(pBakeA.uIconBox, L.x, H - L.y - L.s, L.s, 0);
      bindTex(0, tIconA, pBakeA.uIconA); bindTex(1, tIconB, pBakeA.uIconB);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      // 第二道：法線、AO、潮濕／積水
      gl.bindFramebuffer(gl.FRAMEBUFFER, fB1); gl.useProgram(pBakeB.p);
      geo(pBakeB, floorGL, hor, focal);
      bindTex(0, tB0, pBakeB.uB0);
      gl.uniform2f(pBakeB.uTex, 1 / bw, 1 / bh);
      var ao = 0.07 * unit; gl.uniform2f(pBakeB.uAo, ao / W, ao / H);
      gl.uniform1f(pBakeB.uSlope, 0.16 * unit * bakeScale); // 高度 1＝0.16 單位深
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    function geo(pr, floorGL, hor, focal) {
      gl.uniform2f(pr.uRes, W, H); gl.uniform1f(pr.uUnit, unit); gl.uniform1f(pr.uFloor, floorGL);
      gl.uniform1f(pr.uHor, hor); gl.uniform1f(pr.uCx, L.cx); gl.uniform1f(pr.uFocal, focal);
    }
    function bindTex(unitN, t, loc) { gl.activeTexture(gl.TEXTURE0 + unitN); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(loc, unitN); }

    function buildDoorTex() {
      door = buildDoor(L, W, H);
      if (tDoor) gl.deleteTexture(tDoor); if (tShard) gl.deleteTexture(tShard);
      tDoor = tex(door.TW, door.TH, door.tex, true); tShard = tex(door.TW, door.TH, door.shard, true);
    }
    function sizeRender() {
      var sc = scaleLv[Math.min(lv, scaleLv.length - 1)];
      rw = Math.max(2, Math.round(W * sc)); rh = Math.max(2, Math.round(H * sc));
      canvas.width = rw; canvas.height = rh;
      if (tWall) gl.deleteTexture(tWall); if (fWall) gl.deleteFramebuffer(fWall);
      tWall = tex(rw, rh, null, true); fWall = fbo(tWall);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fWall); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    function rebuild() { measure(); lv = 0; bake(); buildDoorTex(); sizeRender(); dirty = true; perfReset(); }

    // --- 時間軸 ---
    var state = 'idle', running = false, raf = 0, t0 = 0, skipAt = -1, whiteFired = false, seeking = false, seekT = -1, seekTime = 7.3, dirty = true;
    var lastDraw = 0, torch = { x: 0, y: 0, tx: 0, ty: 0, a: 0, ta: 0 }, lost = false, destroyed = false, lostFired = false;
    var tapX = 32, tapY = 50;

    function fillUniforms(t, time, now) {
      var s = L.s, floorGL = H - L.floorY, i, k;
      var playing = t > 0;
      // 1. 注入：前緣沿刻槽推進，碰到底後整條亮起
      var inj = sat(t / 1.0);
      U.inj[0] = playing ? 1.12 * (1 - Math.pow(1 - sat(t / 1.05), 1.5)) : -1;
      U.inj[1] = playing ? sstep(0, 0.12, t) * (1 + 0.35 * Math.exp(-Math.pow((t - 1.05) * 3, 2))) : 0;
      U.inj[2] = playing ? 1 - sstep(0.9, 1.3, t) : 0;
      var gp = (time % 6.5) / 1.6; U.inj[3] = gp < 1 ? -0.4 + gp * 2.2 : -9; // 待機掃光
      // 2. 火焰
      for (i = 0; i < 4; i++) {
        var tt = P.TOES[i], age = t - T_IGN[i];
        U.toe[i * 4] = L.x + tt.x / 64 * s; U.toe[i * 4 + 1] = H - (L.y + tt.y / 64 * s); U.toe[i * 4 + 2] = s / 64 * tt.k; U.toe[i * 4 + 3] = i * 13.7 + 3.1;
        var on = playing && age > 0, fl = 0.82 + 0.1 * Math.sin(time * 13.1 + i * 1.7) + 0.06 * Math.sin(time * 29.3 + i * 4.1) + 0.05 * Math.sin(time * 7.7 + i);
        U.fire[i * 4] = on ? sstep(0, 0.12, age) * (1 - sstep(3.7, 4.15, t)) : 0; // 門碎開時火焰跟著熄掉
        U.fire[i * 4 + 1] = on ? Math.min(1.08, Math.pow(sat((age - 0.05) / 0.5), 0.7) * (1 + 0.1 * Math.sin(age * 9) * Math.exp(-age * 3))) : 0;
        U.fire[i * 4 + 2] = fl;
        U.fire[i * 4 + 3] = on && age < 0.3 ? 1 - age / 0.3 : 0;
        // 火光（燈 2–5）
        var li = (2 + i) * 4, inten = U.fire[i * 4] * fl * (0.6 + 0.4 * U.fire[i * 4 + 1]);
        U.lp[li] = U.toe[i * 4] / unit; U.lp[li + 1] = (U.toe[i * 4 + 1] + 0.06 * s) / unit; U.lp[li + 2] = 0.55; U.lp[li + 3] = 1.7;
        U.lc[li] = col.outer[0] * inten * 1.5 + U.fire[i * 4 + 3] * 2; U.lc[li + 1] = col.outer[1] * inten * 1.5 + U.fire[i * 4 + 3] * 1.6; U.lc[li + 2] = col.outer[2] * inten * 1.5 + U.fire[i * 4 + 3];
      }
      // 燈 0：滑鼠火把（只在有滑鼠的裝置、待機時）
      torch.x += (torch.tx - torch.x) * 0.2; torch.y += (torch.ty - torch.y) * 0.2; torch.a += ((playing ? 0 : torch.ta) - torch.a) * 0.08;
      U.lp[0] = torch.x / unit; U.lp[1] = (H - torch.y) / unit; U.lp[2] = 0.9; U.lp[3] = 2.6;
      U.lc[0] = 0.9 * torch.a; U.lc[1] = 0.55 * torch.a; U.lc[2] = 0.28 * torch.a;
      // 燈 1：掌墊
      var pg = U.inj[1] * (0.85 + 0.15 * Math.sin(time * 3.1));
      U.lp[4] = (L.x + 0.5 * s) / unit; U.lp[5] = (H - L.y - 0.62 * s) / unit; U.lp[6] = 0.7; U.lp[7] = 2.4;
      for (k = 0; k < 3; k++) U.lc[4 + k] = (col.legs[k] * 0.5 + col.v[k] * 0.5) * pg * 1.1;
      // 3. 裂痕
      var cr = t > 2.4 ? sat((t - 2.4) / 1.15) : 0; cr = cr * cr * (3 - 2 * cr); // 3.55 秒前把門框整圈描完
      var open = t > 3.7 ? sat((t - 3.7) / 0.9) : 0;
      U.crack[0] = cr; U.crack[1] = sstep(2.45, 3.5, t) * 0.9 + open * 0.3; U.crack[2] = sat(cr * 2) * (1 - open); U.crack[3] = sstep(3.3, 3.7, t);
      U.open[0] = open; U.open[1] = sstep(3.7, 4.4, t); U.open[2] = 0; U.open[3] = sstep(3.55, 4.1, t) * 1.2 + sstep(4.2, DUR, t) * 1.5;
      // 燈 6：門後的光（裂縫透光時就開始照到附近的石頭與地板）
      var dl = U.crack[1] * 0.5 + open * 2.5;
      U.lp[24] = door.rect[0] / unit; U.lp[25] = door.rect[1] / unit; U.lp[26] = 0.9 - 0.7 * open; U.lp[27] = 2.0 + 3 * open; // 門開後光源貼近牆面：門邊的石頭被斜斜地掠過照亮
      U.lc[24] = 1.0 * dl; U.lc[25] = 0.85 * dl; U.lc[26] = 0.6 * dl;
      // 碎塊：各自錯開時間，一邊輕輕旋轉、飄移，一邊往門後的消失點縮小遠去（縮放 S），最後化進光裡
      // 正變換 p＝c′＋S·R(θ)·(pi−c)，c′＝vp＋(c−vp)·S＋飄移；著色器用逆變換 pi＝c＋R(−θ)/S·(p−c′)
      for (i = 0; i < NSHARD; i++) {
        var a = open > 0 ? sat((t - 3.7 - door.order[i]) / 0.75) : 0, c = door.cent[i], e = Math.pow(a, 1.35);
        var S = 1 - 0.72 * e, sx2 = S, sy2 = S * (1 - 0.12 * e), vp = door.vp, dr = door.drift[i];
        var th = (i % 2 ? 1 : -1) * (0.08 + 0.22 * door.spin[i]) * e;
        U.shA[i * 4] = c[0]; U.shA[i * 4 + 1] = c[1];
        U.shA[i * 4 + 2] = (vp[0] - c[0]) * (1 - S) + dr[0] * 0.12 * s * e; U.shA[i * 4 + 3] = (vp[1] - c[1]) * (1 - S) + dr[1] * 0.12 * s * e;
        var cs = Math.cos(th), sn = Math.sin(th);
        U.shB[i * 4] = cs / sx2; U.shB[i * 4 + 1] = sn / sx2; U.shB[i * 4 + 2] = -sn / sy2; U.shB[i * 4 + 3] = cs / sy2;
        U.shF[i] = a >= 1 ? 1 : a;
      }
      // 4. 鏡頭：裂開時微震、門碎時一下重震，最後推進門內並曝光到全白
      var shk = (t > 2.4 && t < 3.7 ? 1.2 * cr : 0) + (t > 3.7 ? 7 * Math.exp(-(t - 3.7) * 5) : 0);
      U.fx[0] = shk * (Math.sin(time * 71) + 0.5 * Math.sin(time * 113)) * 0.6; U.fx[1] = shk * Math.sin(time * 89 + 1) * 0.6;
      var zt = t > 4.4 ? sat((t - 4.4) / (DUR - 4.4)) : 0;
      U.cam[0] = door.rect[0]; U.cam[1] = door.rect[1] - door.rect[3] * 0.15; U.cam[2] = 1 + 2.6 * zt * zt;
      var wh = t > 4.5 ? Math.pow(sat((t - 4.5) / (DUR - 4.5)), 1.6) : 0;
      if (skipAt >= 0) wh = Math.max(wh, sat((now - skipAt) / 280));
      U.fx[2] = wh; U.fx[3] = seeking ? 0 : (time * 61.7) % 97;
      // 5. 地面：水滴（每 3.3 秒一滴，落在正前方附近）、門光
      var di = Math.floor(time / 3.3), dage = time - di * 3.3;
      U.drip[0] = (hash2(di, 1) - 0.5) * 3.2; U.drip[1] = 0.4 + hash2(di, 2) * 1.6; U.drip[2] = dage; U.drip[3] = 1;
      U.doorF[0] = 0; U.doorF[1] = door.rect[2] / unit; U.doorF[2] = U.crack[1] * 0.15 + open * 1.6; U.doorF[3] = 0;
      U.pool[0] = L.cx; U.pool[1] = H - L.cy; U.pool[2] = Math.max(L.s * 1.05, 0.3 * Math.max(W, H)); U.pool[3] = 1 - 0.6 * open;
    }

    function draw(t, time, now) {
      if (lost || !door) return;
      if (state === 'white' && !seeking) { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, rw, rh); gl.clearColor(1, 1, 1, 1); gl.clear(gl.COLOR_BUFFER_BIT); return; }
      fillUniforms(t, time, now);
      var s = L.s, floorGL = H - L.floorY;
      // 倒影拉伸：直立的畫面（手機、平板）地板很矮，要拉到畫面最下緣映得到趾墊的火焰為止
      var refK = H > W ? clamp((H - (L.y + 0.1 * s) - floorGL) / floorGL - 1, 1.5, 3.5) : 1.5;
      // 第一道：牆 → FBO（只畫地板線以上；以下由第二道處理）
      gl.bindFramebuffer(gl.FRAMEBUFFER, fWall); gl.viewport(0, 0, rw, rh);
      var sy = Math.max(0, Math.floor((floorGL - 3) / H * rh));
      gl.enable(gl.SCISSOR_TEST); gl.scissor(0, sy, rw, rh - sy);
      gl.useProgram(pWall.p);
      gl.uniform4f(pWall.uG, W, H, unit, time);
      bindTex(0, tB0, pWall.uB0); bindTex(1, tB1, pWall.uB1); bindTex(2, tNoise, pWall.uNoise); bindTex(3, tIconA, pWall.uIconA);
      bindTex(4, tIconB, pWall.uIconB); bindTex(5, tFlow, pWall.uFlow); bindTex(6, tDoor, pWall.uDoor); bindTex(7, tShard, pWall.uShard);
      gl.uniform4f(pWall.uIconBox, L.x, H - L.y - s, s, 0);
      gl.uniform4f(pWall.uDoorBox, door.box[0], door.box[1], door.box[2], door.box[3]);
      gl.uniform4f(pWall.uDoorRect, door.rect[0], door.rect[1], door.rect[2], door.rect[3]);
      gl.uniform4fv(pWall.uPool, U.pool);
      gl.uniform4fv(pWall.uLegs, U.legs); gl.uniform4fv(pWall.uVc, U.v); gl.uniform3fv(pWall.uOuter, col.outer); gl.uniform3fv(pWall.uCore, col.core);
      gl.uniform4fv(pWall.uInj, U.inj); gl.uniform4fv(pWall.uToe, U.toe); gl.uniform4fv(pWall.uFire, U.fire);
      gl.uniform4fv(pWall.uCrack, U.crack); gl.uniform4fv(pWall.uOpen, U.open);
      gl.uniform4fv(pWall.uShA, U.shA); gl.uniform4fv(pWall.uShB, U.shB); gl.uniform4fv(pWall.uShF, U.shF);
      gl.uniform4fv(pWall.uLp, U.lp); gl.uniform4fv(pWall.uLc, U.lc);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.disable(gl.SCISSOR_TEST);
      // 第二道：到螢幕
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, rw, rh);
      gl.useProgram(pComp.p);
      gl.uniform2f(pComp.uRes, W, H); gl.uniform1f(pComp.uUnit, unit); gl.uniform1f(pComp.uTime, time); gl.uniform1f(pComp.uFocal, 0.9 * H);
      bindTex(0, tWall, pComp.uWall); bindTex(1, tB0, pComp.uB0); bindTex(2, tB1, pComp.uB1); bindTex(3, tNoise, pComp.uNoise);
      gl.uniform4f(pComp.uFloorV, floorGL, H - L.cy, L.cx, refK);
      gl.uniform4fv(pComp.uCam, U.cam); gl.uniform4fv(pComp.uFx, U.fx); gl.uniform4fv(pComp.uDrip, U.drip);
      gl.uniform4fv(pComp.uDoorF, U.doorF); gl.uniform4fv(pComp.uPool, U.pool);
      gl.uniform4fv(pComp.uLp, U.lp); gl.uniform4fv(pComp.uLc, U.lc);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    // --- 效能監測：平均每格時間太長就降解析度；最低解析度待機仍 >50ms 持續 1.5 秒 → onLost 交給簡易版 ---
    var pAcc = 0, pCnt = 0, pStart = 0, slowMs = 0;
    function perfReset() { pAcc = 0; pCnt = 0; pStart = 0; slowMs = 0; lastDraw = 0; }
    function perf(now) {
      if (seeking) return;
      if (lastDraw) { var dt = now - lastDraw; if (dt < 250) { pAcc += dt; pCnt++; } }
      if (!pStart) pStart = now;
      var span = now - pStart;
      if (span < 1000 || pCnt < 8) return;
      var avg = pAcc / pCnt, idle = state === 'idle';
      if (avg > (idle ? 42 : 22) && lv < scaleLv.length - 1) { lv++; sizeRender(); slowMs = 0; }
      else if (idle && lv >= scaleLv.length - 1 && avg > 50) { slowMs += span; if (slowMs >= 1500 && !opts.allowSoftware) fireLost(); }
      else slowMs = 0;
      pAcc = 0; pCnt = 0; pStart = now;
    }
    function fireLost() { if (lostFired) return; lostFired = true; stopLoop(); if (typeof inst.onLost === 'function') { try { inst.onLost(); } catch (e) { /* 呼叫端自己的錯 */ } } }

    function frame(now) {
      raf = 0;
      if (!running || lost || destroyed) return;
      raf = requestAnimationFrame(frame);
      if (seeking) { if (dirty) { dirty = false; draw(seekT, seekTime, now); } return; }
      if (state === 'idle' && lastDraw && now - lastDraw < 30) return; // 待機約 30 fps 就夠
      if (state === 'white' && !dirty) return;
      perf(now);
      lastDraw = now; dirty = false;
      var t = state === 'idle' ? -1 : (now - t0) / 1000;
      draw(t, now / 1000, now);
      if (state === 'playing' && (t >= DUR || (skipAt >= 0 && now - skipAt >= 280))) {
        state = 'white'; dirty = true;
        if (!whiteFired) { whiteFired = true; if (typeof inst.onWhite === 'function') { try { inst.onWhite(); } catch (e) { /* 呼叫端自己的錯 */ } } }
      }
    }
    function startLoop() { if (!raf && running && !document.hidden && !lost) { lastDraw = 0; raf = requestAnimationFrame(frame); } }
    function stopLoop() { if (raf) cancelAnimationFrame(raf); raf = 0; }

    // --- 事件 ---
    var rzTimer = 0;
    function onResize() { clearTimeout(rzTimer); rzTimer = setTimeout(function () { if (!destroyed && !lost) inst.resize(); }, 150); }
    function onVis() { if (document.hidden) stopLoop(); else { perfReset(); startLoop(); } }
    function onMove(e) {
      if (e.pointerType && e.pointerType !== 'mouse') { torch.ta = 0; return; }
      var r = canvas.getBoundingClientRect(); torch.tx = e.clientX - r.left; torch.ty = e.clientY - r.top;
      if (!torch.ta) { torch.x = torch.tx; torch.y = torch.ty; }
      torch.ta = 1;
    }
    function onLeave(e) { if (!e.relatedTarget) torch.ta = 0; }
    function onLostCtx(e) { e.preventDefault(); lost = true; stopLoop(); if (!lostFired) { lostFired = true; if (typeof inst.onLost === 'function') { try { inst.onLost(); } catch (er) { /* 呼叫端自己的錯 */ } } } }
    window.addEventListener('resize', onResize);
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('mouseout', onLeave);
    canvas.addEventListener('webglcontextlost', onLostCtx, false);

    host.appendChild(canvas);
    var inst = {
      canvas: canvas, onWhite: null, onLost: null,
      get state() { return state; },
      start: function () { running = true; dirty = true; startLoop(); },
      stop: function () { running = false; stopLoop(); },
      play: function (cx, cy) {
        if (state !== 'idle' || lost) return;
        seeking = false;
        var ux = 32, uy = 50;
        if (typeof cx === 'number' && typeof cy === 'number') {
          var r = canvas.getBoundingClientRect();
          ux = (cx - r.left - L.x) / L.s * 64; uy = (cy - r.top - L.y) / L.s * 64;
        }
        if (Math.abs(ux - tapX) > 0.5 || Math.abs(uy - tapY) > 0.5) {
          tapX = ux; tapY = uy;
          gl.bindTexture(gl.TEXTURE_2D, tFlow);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, icon.G, icon.G, 0, gl.RGBA, gl.UNSIGNED_BYTE, buildFlow(icon, ux, uy));
        }
        state = 'playing'; t0 = performance.now(); skipAt = -1; whiteFired = false; dirty = true; perfReset();
        if (running) startLoop();
      },
      skip: function () { if (state === 'playing' && skipAt < 0) skipAt = performance.now(); },
      reset: function () { state = 'idle'; skipAt = -1; whiteFired = false; seeking = false; dirty = true; perfReset(); },
      seek: function (t) {
        if (t === null || t === undefined) { inst.reset(); return; }
        // 凍結的動畫時鐘＝7.3＋t：同一個 t 永遠是同一張畫面，一連串遞增的 t 則看得到火焰、水波在動（錄影用）；t ≤ 0 是待機（負數也照樣推進時鐘）
        seeking = true; seekT = +t || 0; seekTime = 7.3 + seekT; if (seekT <= 0) seekT = -1;
        skipAt = -1;
        state = seekT <= 0 ? 'idle' : seekT >= DUR ? 'white' : 'playing';
        dirty = false; draw(seekT, seekTime, 0);
      },
      resize: function () {
        if (lost || destroyed) return;
        var r = host.getBoundingClientRect();
        if (Math.round(r.width) === W && Math.round(r.height) === H && door) return;
        rebuild();
        if (seeking) draw(seekT, seekTime, 0);
      },
      iconRect: function () { return { x: L.x, y: L.y, w: L.s, h: L.s }; },
      setPalette: function (p) { setPalette(p || P.today()); dirty = true; },
      destroy: function () {
        if (destroyed) return; destroyed = true; running = false; stopLoop(); clearTimeout(rzTimer);
        window.removeEventListener('resize', onResize); document.removeEventListener('visibilitychange', onVis);
        window.removeEventListener('pointermove', onMove); document.removeEventListener('mouseout', onLeave);
        canvas.removeEventListener('webglcontextlost', onLostCtx);
        if (!gl.isContextLost()) {
          [tNoise, tIconA, tIconB, tFlow, tDoor, tShard, tB0, tB1, tWall].forEach(function (t) { if (t) gl.deleteTexture(t); });
          [fB0, fB1, fWall].forEach(function (f) { if (f) gl.deleteFramebuffer(f); });
          [pBakeA, pBakeB, pWall, pComp].forEach(function (p) { gl.deleteProgram(p.p); });
          gl.deleteShader(vs); gl.deleteBuffer(vbo);
          var lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
        }
        if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
      }
    };
    rebuild();
    if (gl.isContextLost()) return null;
    draw(-1, 7.3, 0); // 先畫一格，避免一出現是黑的
    return inst;
  }

  window.HubGateGL = { DUR: DUR, create: create };
})();
