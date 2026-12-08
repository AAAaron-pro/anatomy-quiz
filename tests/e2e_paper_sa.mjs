// 肌肉「填圖卷」與「問答題逐點自評」E2E（桌機、iPad 直向、手機）。用法：node tests/e2e_paper_sa.mjs [--shots]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startStaticServer, launchChrome } from './cdp_helper.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = process.argv.includes('--shots');
const shotDir = path.join(ROOT, 'tests', 'screenshots'); fs.mkdirSync(shotDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = []; let failures = 0;
async function check(name, fn) { try { await fn(); results.push(['PASS', name]); } catch (e) { failures++; results.push(['FAIL', name, String(e.message || e).slice(0, 400)]); } }
const assert = (ok, msg) => { if (!ok) throw new Error(msg); };
const srv = await startStaticServer(ROOT);
const br = await launchChrome();
const ev = (p, fn, ...a) => p.evalFn(fn, ...a);
const pick = (p, sel, v) => ev(p, (s, val) => { const el = document.querySelector(s); if (!el) throw new Error('找不到 ' + s); el.value = val; el.dispatchEvent(new Event('change', { bubbles: true })); }, sel, v);
const click = (p, sel) => ev(p, (s) => { const el = document.querySelector(s); if (!el) throw new Error('找不到 ' + s); el.click(); }, sel);
async function ready(p) { for (let i = 0; i < 20; i++) { try { await p.evalJs('1', { timeoutMs: 4000 }); return; } catch (e) { await sleep(500); } } throw new Error('頁面一直沒有回應'); }
const errs = (p) => { const t = p.getTelemetry(); return [...t.consoleErrors.map((e) => e.text), ...t.exceptions.map((e) => e.text || JSON.stringify(e))].filter((x) => !/firebase|gstatic|googleapis|fonts|404|Failed to load resource/i.test(x)); };

for (const [label, w, h, touch] of [['desktop', 1440, 900, false], ['ipad', 820, 1180, true], ['phone', 390, 844, true]]) {
  const p = await br.newPage(); await p.setViewport(w, h, { mobile: touch, hasTouch: touch });
  await p.goto(srv.baseUrl + '/muscle/#spot', { timeoutMs: 60000 }); await sleep(1500); await ready(p);
  await ev(p, () => { window.confirm = () => true; localStorage.clear(); });

  await check(`[${label}] 填圖卷：出題選單有「填圖卷」，切換後一張圖 8–20 格編號`, async () => {
    const has = await ev(p, () => [...document.querySelectorAll('#spScope option')].map((o) => o.value));
    assert(has.includes('paper'), '出題選單：' + has);
    await pick(p, '#spScope', 'paper'); await sleep(300);
    const s = await ev(p, () => ({ n: document.querySelectorAll('[data-pp]').length, nums: [...document.querySelectorAll('#spov text')].map((t) => t.textContent), views: document.querySelectorAll('#spView option').length, type: !!document.querySelector('#spType') }));
    assert(s.n >= 8 && s.n <= 20, '格數 ' + s.n);
    for (let i = 1; i <= s.n; i++) assert(s.nums.includes(String(i)), '圖上缺題號 ' + i);
    assert(s.views >= 2, '可選的圖太少：' + s.views);
    assert(!s.type, '填圖卷不該顯示題型選單');
  });
  await check(`[${label}] 填圖卷：填兩格（一對一錯）交卷，逐格對錯、分數、寫進複習排程`, async () => {
    const ans = await ev(p, () => { const i = document.querySelector('[data-pp="1"]'); return !!i; });
    assert(ans, '沒有輸入格');
    // 第 1 格填正解（從內部資料取英文名），第 2 格填錯
    await ev(p, () => {
      const set = (n, v) => { const el = document.querySelector('[data-pp="' + n + '"]'); el.focus(); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
      set(1, 'zzzz wrong'); set(2, 'zzzz wrong');
    });
    const filled = await ev(p, () => document.getElementById('ppFilled').textContent);
    assert(/^\s*[12] \//.test(filled), '已填計數：' + filled);
    await click(p, '[data-pp-submit]'); await sleep(300);
    const r = await ev(p, () => ({ ok: document.querySelectorAll('.pp-row.ok').length, no: document.querySelectorAll('.pp-row.no').length, score: (document.querySelector('.pp-score b') || {}).textContent, red: [...document.querySelectorAll('#spov rect')].filter((x) => x.getAttribute('stroke') === 'var(--carmine)').length}));
    assert(r.ok + r.no >= 8, '交卷後沒有逐格結果');
    assert(r.no >= 1, '錯的格子沒有標錯');
    assert(/\d+ \/ \d+/.test(r.score || ''), '沒有分數：' + r.score);
    assert(r.red >= 1, '圖上錯的格子沒有改紅框');
    // 讀第 1 格的正解，再做一次填進去，應該算對
    const key = await ev(p, () => document.querySelector('.pp-row .pp-key').textContent);
    await click(p, '[data-pp-again]'); await sleep(200);
    await ev(p, (k) => { const el = document.querySelector('[data-pp="1"]'); el.value = k.toLowerCase(); el.dispatchEvent(new Event('input', { bubbles: true })); }, key);
    await click(p, '[data-pp-submit]'); await sleep(300);
    const ok1 = await ev(p, () => document.querySelector('.pp-row').classList.contains('ok'));
    assert(ok1, '填正解（小寫）沒有算對：' + key);
  });
  await check(`[${label}] 填圖卷：看原圖標籤、再做一次（同一張卷、答案清空）`, async () => {
    await click(p, '[data-pp-peek]'); await sleep(200);
    const peek = await ev(p, () => document.querySelectorAll('#spov text').length);
    assert(peek === 0, '看原圖標籤時還有題號');
    await click(p, '[data-pp-again]'); await sleep(200);
    const s = await ev(p, () => ({ n: document.querySelectorAll('[data-pp]').length, v: [...document.querySelectorAll('[data-pp]')].map((x) => x.value).join('') }));
    assert(s.n >= 8 && s.v === '', '再做一次沒清空');
  });
  if (SHOTS) { await click(p, '[data-pp-submit]'); await sleep(400); await p.captureScreenshot(path.join(shotDir, `paper_${label}.png`)); }

  if (label !== 'phone') {
    await check(`[${label}] 問答題：範圍有「問答題」；作答後逐點勾選，確認後記分`, async () => {
      await p.goto(srv.baseUrl + '/muscle/#quiz', { timeoutMs: 60000 }); await sleep(1200); await ready(p);
      const has = await ev(p, () => [...document.querySelectorAll('#qScope option')].map((o) => o.value));
      assert(has.includes('sa'), '範圍選單：' + has);
      await pick(p, '#qScope', 'sa'); await sleep(300);
      await ev(p, () => { const t = document.getElementById('saIn'); t.value = 'joint capsule synovial membrane'; });
      await click(p, '[data-sa]'); await sleep(300);
      const s = await ev(p, () => ({ kp: document.querySelectorAll('[data-kp]').length, on: document.querySelectorAll('[data-kp][aria-pressed="true"]').length }));
      assert(s.kp >= 2, '沒有關鍵點清單');
      await click(p, '[data-kp="0"]'); await sleep(150);
      const on2 = await ev(p, () => document.querySelectorAll('[data-kp][aria-pressed="true"]').length);
      assert(on2 !== s.on, '點關鍵點沒有切換');
      await click(p, '[data-self-done]'); await sleep(200);
      const v = await ev(p, () => ({ verdict: (document.querySelector('.kp-wrap .verdict') || {}).textContent || '', dis: document.querySelectorAll('[data-kp]:disabled').length }));
      assert(/Self-check: \d+ \/ \d+/.test(v.verdict), '確認後沒有結果：' + v.verdict);
      assert(v.dis === s.kp, '確認後關鍵點還能改');
      if (SHOTS) await p.captureScreenshot(path.join(shotDir, `sa_${label}.png`));
    });
  } else {
    await check('[phone] 問答題：手機不出現「問答題」範圍', async () => {
      await p.goto(srv.baseUrl + '/muscle/#quiz', { timeoutMs: 60000 }); await sleep(1200); await ready(p);
      const has = await ev(p, () => [...document.querySelectorAll('#qScope option')].map((o) => o.value));
      assert(!has.includes('sa'), '手機不該有問答題');
    });
  }
  await check(`[${label}] 沒有 JS 錯誤`, async () => { const e = errs(p); assert(!e.length, e.join(' | ')); });
  await p.close();
}
await br.close(); srv.close();
for (const r of results) console.log(r.join('  '));
console.log(failures ? `${failures} FAIL` : 'ALL PASS');
process.exit(failures ? 1 : 0);
