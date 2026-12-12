// 「＋ 筆記卡」按鈕位置 E2E（使用者 2026-12-12：加入筆記區的按鈕應該放在單字卡右上角）：
// 圖譜說明面板（單字卡）的筆記鈕在 .ins-head 右上角、不在 .rels；點擊區 ≥44×44、和 ✕ 間距 ≥6px；
// 不蓋到等級列、英文名、中文、出處、分頁列；長名稱照常換行；加入後變「✓ 筆記卡」仍在同一位置；放大版面也一樣；
// 構造頁：桌機／平板在標題列最右，手機和標題同一列貼右上。
// 用法：node tests/e2e_note_btn.mjs [--shots 目錄] [--before]（本機 Chrome；其他路徑用 CHROME_PATH 環境變數）
// --before：只存改動前的對照截圖（改動前_單字卡_手機.png、改動前_單字卡_桌機.png），不做斷言
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startStaticServer, launchChrome } from './cdp_helper.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const si = process.argv.indexOf('--shots'), SHOTS = si > 0 ? path.resolve(process.argv[si + 1]) : null;
const BEFORE = process.argv.includes('--before');
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = []; let failures = 0;
async function check(name, fn) { try { await fn(); results.push(['PASS', name]); } catch (e) { failures++; results.push(['FAIL', name, String(e.message || e).slice(0, 600)]); } }
const assert = (ok, msg) => { if (!ok) throw new Error(msg); };
const shot = async (p, name) => { if (SHOTS) await p.captureScreenshot(path.join(SHOTS, name + '.png')); };

const SIZES = [['手機', 390, 844, true], ['iPad直向', 820, 1180, true], ['iPad橫向', 1180, 820, true], ['桌機', 1440, 900, false]];
const UNIT = 'ductus-deferens';

const srv = await startStaticServer(ROOT);
const br = await launchChrome();
const ev = (p, fn, ...a) => p.evalFn(fn, ...a);
let nav = 0;

// 打開 repro 圖譜、選中構造 k（big：放大版面）
async function open(p, k, big) {
  await p.goto(srv.baseUrl + '/repro/?n=' + (++nav) + '#atlas'); await sleep(800); // 每次網址不同，才會整頁載入（只換 hash 等不到 load）
  await ev(p, (b) => { localStorage.clear(); localStorage.setItem('vr_atlas_big', b ? '1' : '0'); }, big);
  const a = await ev(p, (key) => (window.VR_DATA.units[key].apps || [])[0], k);
  await ev(p, (h) => { location.hash = h; }, 'atlas/' + a.fig + '/' + a.view + '/' + k); await p.reload(); await sleep(1500); // 只換 hash 不會觸發 load，用 reload 讓設定生效
}
// 量說明面板裡各塊的外框
const M = () => {
  const r = (el) => { if (!el) return null; const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden') return null; const b = el.getBoundingClientRect(); return b.width && b.height ? { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height } : null; };
  const head = document.querySelector('.ins-head'), btn = head && head.querySelector('[data-note-add],.note-on');
  return {
    big: document.getElementById('main').classList.contains('big'),
    ins: r(document.getElementById('ins')), head: r(head), btn: r(btn), close: r(document.getElementById('closeIns')),
    tier: r(head && head.querySelector('.tier')), h2: r(head && head.querySelector('h2')), zh: r(head && head.querySelector('.zhv')), src: r(head && head.querySelector('.src')),
    tabs: r(document.querySelector('#ins .tabs')),
    inAct: !!(btn && btn.closest('.ins-act')), inRels: !!document.querySelector('#ins .rels [data-note-add],#ins .rels .note-on'),
    on: !!(btn && btn.classList.contains('note-on')), text: btn && btn.textContent, title: btn && btn.title, ta: btn && getComputedStyle(btn).touchAction,
    radius: btn && getComputedStyle(btn).borderTopLeftRadius,
    h2Overflow: head ? head.querySelector('h2').scrollWidth - head.querySelector('h2').clientWidth : 0,
    // 英文名實際文字的每一行外框（手機上 h2 外框橫跨整列、文字繞過浮動按鈕，重疊要看文字本身）
    h2Text: head ? (() => { const rg = document.createRange(); rg.selectNodeContents(head.querySelector('h2')); return [...rg.getClientRects()].filter((b) => b.width && b.height).map((b) => ({ l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height })); })() : [],
    h2Lines: head ? (() => { const e = head.querySelector('h2'); return e.getBoundingClientRect().height / (parseFloat(getComputedStyle(e).fontSize) * 1.2); })() : 0,
  };
};
const hit = (a, b) => !!(a && b && a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5);
const R = (x) => x && [x.l, x.t, x.r, x.b].map((v) => Math.round(v));
function layoutOk(m, tag) {
  assert(m.btn, tag + '：找不到筆記鈕');
  assert(m.inAct && !m.inRels, tag + '：筆記鈕不在 .ins-head .ins-act 或還在 .rels：' + JSON.stringify({ inAct: m.inAct, inRels: m.inRels }));
  assert(m.btn.w >= 44 && m.btn.h >= 44, tag + '：筆記鈕太小 ' + m.btn.w + '×' + m.btn.h);
  assert(m.ta === 'manipulation', tag + '：touch-action ' + m.ta);
  assert(m.radius === '8px', tag + '：圓角 ' + m.radius);
  for (const n of ['tier', 'zh', 'src', 'tabs', 'close']) assert(!hit(m.btn, m[n]), tag + '：筆記鈕和 ' + n + ' 重疊 ' + JSON.stringify({ btn: R(m.btn), [n]: R(m[n]) }));
  for (const t of m.h2Text) assert(!hit(m.btn, t), tag + '：筆記鈕和英文名文字重疊 ' + JSON.stringify({ btn: R(m.btn), h2行: R(t) }));
  if (m.close) {
    assert(m.close.w >= 44 && m.close.h >= 44, tag + '：✕ 太小');
    assert(m.close.l - m.btn.r >= 6, tag + '：筆記鈕和 ✕ 間距 ' + (m.close.l - m.btn.r));
  }
  const lim = (m.close ? m.close.w : 0) + 20;
  assert(m.ins.r - m.btn.r <= lim, tag + '：筆記鈕右緣距面板右緣 ' + (m.ins.r - m.btn.r) + ' > ' + lim);
  assert(m.btn.t >= m.head.t && m.btn.t < m.h2.b && m.btn.b <= m.tabs.t, tag + '：筆記鈕不在標題區右上 ' + JSON.stringify({ btn: R(m.btn), head: R(m.head), h2: R(m.h2) }));
  assert(m.btn.r <= m.ins.r && m.btn.l >= m.ins.l, tag + '：筆記鈕超出面板');
  assert(m.h2Overflow <= 1, tag + '：英文名橫向溢出 ' + m.h2Overflow);
}
const center = (b) => [b.l + b.w / 2, b.t + b.h / 2];

try {
  if (BEFORE) {
    for (const [name, w, h, touch] of SIZES.filter((s) => s[0] === '手機' || s[0] === '桌機')) {
      const p = await br.newPage(); await p.setViewport(w, h, { mobile: touch && w < 1024, hasTouch: touch });
      await open(p, UNIT, false); await shot(p, '改動前_單字卡_' + name); await p.close();
    }
  } else {
    const dims = {};
    for (const [name, w, h, touch] of SIZES) {
      const p = await br.newPage(); await p.setViewport(w, h, { mobile: touch && w < 1024, hasTouch: touch });
      await check(name + '：單字卡筆記鈕在右上、不重疊、可點', async () => {
        await open(p, UNIT, false);
        const m = await ev(p, M); dims[name] = { 面板: R(m.ins), 標題區: R(m.head), 筆記鈕: R(m.btn), 關閉: R(m.close) };
        await shot(p, '單字卡_' + name);
        layoutOk(m, name);
        if (name === '手機') assert(m.head.h <= 112.6, name + '：標題區高度 ' + m.head.h + ' 比改動前（浮動按鈕前 112.6px）高');
        assert(!m.on && m.text === '＋ 筆記卡' && m.title === '加入筆記區', name + '：文字或 title ' + m.text + ' / ' + m.title);
        const [x, y] = center(m.btn); await p.clickPoint(x, y, { useTouch: touch }); await sleep(500);
        const m2 = await ev(p, M);
        assert(m2.on && m2.text === '✓ 筆記卡' && m2.title === '打開這張筆記卡', name + '：點了沒變成 ✓ 筆記卡 ' + JSON.stringify([m2.text, m2.title]));
        layoutOk(m2, name + '（已加入）');
        assert(Math.abs(m2.btn.r - m.btn.r) <= 2 && Math.abs(m2.btn.t - m.btn.t) <= 2, name + '：加入後位置變了 ' + JSON.stringify([R(m.btn), R(m2.btn)]));
        if (name === '手機') await shot(p, '單字卡_手機_已加入');
        if (m2.close) { // ✕ 仍是關閉
          const [cx, cy] = center(m2.close); await p.clickPoint(cx, cy, { useTouch: touch }); await sleep(500);
          assert(await ev(p, () => !document.body.classList.contains('has-sel')), name + '：✕ 沒關掉面板');
        }
      });
      await check(name + '：長名稱構造（中文打開）不重疊、不溢出', async () => {
        const k = await ev(p, () => { let best = null, n = 0; for (const [key, u] of Object.entries(window.VR_DATA.units)) { if (!(u.apps || []).length) continue; const en = window.VR.unitInfo(key).en; if (en.length > n) { n = en.length; best = key; } } return best; });
        await open(p, k, false);
        if (name === '手機') {
          const m0 = await ev(p, M);
          assert(m0.h2Lines <= 5.05, name + '：長名稱 ' + k + ' 英文名 ' + m0.h2Lines.toFixed(2) + ' 行 > 5（改動前 9 行）');
          await shot(p, '單字卡_手機_長名稱');
        }
        await ev(p, () => { const z = document.querySelector('.ins-head .zhv'); if (z) z.click(); }); await sleep(300);
        const m = await ev(p, M);
        if (name === '手機') await shot(p, '單字卡_手機_長名稱_中文翻開');
        layoutOk(m, name + ' 長名稱 ' + k);
        assert(await ev(p, () => document.querySelector('.ins-head .zhv.on') !== null), name + '：中文沒打開');
      });
      await check(name + '：放大版面同樣成立', async () => {
        await open(p, UNIT, true);
        const m = await ev(p, M);
        assert(m.big, name + '：沒進放大版面');
        layoutOk(m, name + ' 放大版面');
        dims[name + '（放大）'] = { 面板: R(m.ins), 筆記鈕: R(m.btn), 關閉: R(m.close) };
      });
      await p.close();
    }
    // 構造頁
    for (const [name, w, h, touch] of SIZES.concat([['桌機1024', 1024, 768, false]])) {
      const p = await br.newPage(); await p.setViewport(w, h, { mobile: touch && w < 1024, hasTouch: touch });
      await check('構造頁 ' + name + '：筆記鈕位置', async () => {
        await p.goto(srv.baseUrl + '/repro/?n=' + (++nav) + '#unit/' + UNIT); await sleep(800);
        await ev(p, () => localStorage.clear()); await p.reload(); await sleep(1500);
        const m = await ev(p, () => {
          const r = (el) => { const b = el.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; };
          const hd = document.querySelector('.unit-head'), b = hd.querySelector('[data-note-add]'), cs = getComputedStyle(hd);
          return { head: r(hd), pr: parseFloat(cs.paddingRight), btn: r(b), h1: r(hd.querySelector('h1')), others: [...hd.querySelectorAll('.meta>*')].filter((x) => x !== b).map(r) };
        });
        dims['構造頁' + name] = { 標題列: R(m.head), 筆記鈕: R(m.btn), h1: R(m.h1) };
        await shot(p, '構造頁_' + name);
        assert(m.btn.w >= 44 && m.btn.h >= 44, '太小');
        assert(m.head.r - m.pr - m.btn.r <= 2, '不在最右：' + JSON.stringify([R(m.head), R(m.btn)]));
        for (const o of m.others) assert(!hit(m.btn, o), '和 .meta 其他項重疊');
        assert(!hit(m.btn, m.h1), '和標題重疊');
        if (w < 1024) assert(m.btn.t < m.h1.b && m.others.every((o) => o.t >= m.btn.b - 1), '手機／iPad 直向：沒和標題同一列或 .meta 沒換到下一列 ' + JSON.stringify({ btn: R(m.btn), h1: R(m.h1), others: m.others.map(R) }));
        else assert(m.others.every((o) => o.r <= m.btn.l + 1 || o.t >= m.btn.b - 1), '≥1024：不是最右邊一顆');
        await ev(p, () => document.querySelector('.unit-head [data-note-add]').click()); await sleep(300);
        assert(await ev(p, () => !!document.querySelector('.unit-head .note-on')), '加入後沒有 .unit-head .note-on');
      });
      await p.close();
    }
    for (const [k, v] of Object.entries(dims)) console.log(k, JSON.stringify(v));
  }
} finally {
  await br.close(); await srv.close();
}
for (const r of results) console.log(r.join('  '));
console.log(`\n${results.length - failures}/${results.length} 通過`);
process.exit(failures ? 1 : 0);
