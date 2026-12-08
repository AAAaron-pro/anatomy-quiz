/* 講義圖解密：公開網站上沒有明文講義圖（images/ 不進 git），<img> 載入失敗時改抓 images.enc/…webp.bin，
   用登入後從 Firestore secrets/images 取得的金鑰在瀏覽器解密，換成 blob 網址。本機開發有明文圖就不會觸發。
   金鑰只留在記憶體、不存本機，登出或換帳號就作廢。
   限制：白名單帳號可以從瀏覽器拿到金鑰，而加密檔永遠留在公開的 git 歷史，金鑰外流就收不回來，白名單只能給信任的人。格式見 scripts/encrypt_images.mjs。 */
import { onUser, getImageKey } from './cloud.js?v=7d432fba';

let key = null, why = ''; // why＝目前沒有金鑰的原因（要給使用者看的一句話）；還在讀取時是空字串
const waiting = new Map(), blobs = new Map(), done = new Map(); // done：已解密好的 blob 網址，給 app.js 重繪時直接用
const abs = (u) => new URL(u, location.href).href;
const want = (img) => (img.dataset.isrc ? abs(img.dataset.isrc) : img.currentSrc || img.src); // app.js 知道是加密站時放透明圖＋data-isrc

const encUrl = (src) => { const m = /^(.*\/)images\/([^?#]+\.webp)(?:[?#].*)?$/.exec(src); return m && m[1] + 'images.enc/' + m[2] + '.bin'; };

function decrypt(url) {
  if (!blobs.has(url)) blobs.set(url, (async () => {
    const r = await fetch(url);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const b = new Uint8Array(await r.arrayBuffer());
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.subarray(0, 12) }, key, b.subarray(12));
    const bu = URL.createObjectURL(new Blob([pt], { type: 'image/webp' }));
    done.set(url, bu); return bu;
  })().catch((e) => { blobs.delete(url); throw e; }));
  return blobs.get(url);
}

// 圖出不來時畫面上要有一句說明（否則只看到空白占位）；同一句每次開頁只提示一次
const told = new Set();
function tell(msg) { const t = window.VR && window.VR.toast; if (!msg || !t || told.has(msg)) return; told.add(msg); t(msg); }
function noKey(msg) { why = msg; if (waiting.size) tell(msg); }

async function fix(img) {
  const src = want(img), url = encUrl(src);
  if (!url) return;
  if (!key) { for (const im of waiting.keys()) if (!im.isConnected) waiting.delete(im); waiting.set(img, src); tell(why); return; }
  try { const b = await decrypt(url); if (want(img) === src) { img.src = b; delete img.dataset.isrc; img.classList.toggle('enc-ph', false); } } // 等待期間被換成別張圖就不蓋
  catch (e) { console.warn('講義圖解密失敗：', url, e && e.message); tell('有講義圖無法顯示（下載或解密失敗）。請重新整理；一直這樣表示圖檔或金鑰需要更新'); }
}

addEventListener('error', (e) => { const t = e.target; if (t && t.tagName === 'IMG' && !/^blob:/.test(t.src)) { if (encUrl(t.src)) try { sessionStorage.setItem('hub_img_enc', '1'); } catch (er) {} fix(t); } }, true); // 明文圖 404＝加密站，之後重繪不再先打明文網址
// 占位圖：loading=lazy 的縮圖等捲到附近才解密，其他馬上解
const io = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { io.unobserve(e.target); fix(e.target); } }, { rootMargin: '300px' });
const queue = (im) => { if (im.loading === 'lazy') io.observe(im); else fix(im); };
new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1) for (const im of (n.tagName === 'IMG' ? [n] : n.querySelectorAll('img[data-isrc]'))) if (im.dataset.isrc) queue(im); }).observe(document.documentElement, { childList: true, subtree: true });
for (const im of document.querySelectorAll('img[data-isrc]')) queue(im);
window.HubImg = { cached: (u) => { const e = encUrl(abs(u)); return (e && done.get(e)) || null; } };
for (const im of document.images) if (im.complete && !im.naturalWidth && im.src) fix(im); // 這支 module 執行前就失敗的圖

let seq = 0;
async function loadKey(user, tries = 0) {
  const my = ++seq;
  key = null; why = ''; // 登出或換帳號：舊金鑰立刻作廢，解密過的圖也不再拿來重繪
  for (const u of done.values()) URL.revokeObjectURL(u);
  done.clear(); blobs.clear();
  let b64 = null;
  try { b64 = user ? await getImageKey() : null; }
  catch (e) { // 離線或暫時失敗：稍後重試，試完還是不行就說明
    if (my !== seq) return;
    if (tries < 4) setTimeout(() => { if (my === seq) loadKey(user, tries + 1); }, 3000 * (tries + 1)); else noKey('連不上雲端，講義圖暫時無法顯示。恢復連線後請重新整理');
    return;
  }
  if (my !== seq) return; // 等待期間登入狀態又變了
  if (!b64) { noKey('講義圖需要用已授權的帳號登入才看得到'); return; }
  try {
    const k = await crypto.subtle.importKey('raw', Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)), 'AES-GCM', false, ['decrypt']);
    if (my !== seq) return;
    key = k;
  } catch (e) { console.warn('講義圖金鑰格式錯誤'); if (my === seq) noKey('講義圖的金鑰格式不對，圖無法顯示（需要管理者更新金鑰）'); return; }
  const list = [...waiting]; waiting.clear();
  for (const [img, src] of list) if (img.isConnected && want(img) === src) fix(img);
}
onUser((user) => loadKey(user));
