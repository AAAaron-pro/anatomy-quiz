/* 單元頁的雲端同步：登入時先把雲端紀錄併進本機，之後本機存檔就（延遲）上傳；上傳前一律先讀雲端再合併，
   兩台裝置交錯作答也不會互相覆蓋。本機紀錄記住屬於哪個帳號，換帳號時不合併、不上傳。沒登入或離線時什麼都不做。 */
import { onUser, getProgress, putProgress, getCorrections, putCorrection, isAdmin } from './cloud.js';
import './imgcrypt.js';
import './notes-sync.js'; // 筆記區：在單元頁加的筆記卡也同步到雲端
import './quicknotes.js'; // 頂列 ✎：臨時筆記區（蓋在單字介紹上），再按一下到完整筆記區 // 公開網站上的講義圖是加密檔，登入後在瀏覽器解密

const MOD = (window.VR_DATA && window.VR_DATA.meta && window.VR_DATA.meta.module) || '';
const M = window.HubMerge;
const OWNER = 'hub_owner_uid';
const QUIET = 20000, MAX_GAP = 5 * 60000; // 停手 20 秒後上傳；連續作答時最多每 5 分鐘也送一次
let timer = null, pending = false, uid = null, busy = false, lastPush = 0;

function owner() { try { return JSON.parse(localStorage.getItem(OWNER) || 'null'); } catch (e) { return null; } }
function claim(id) { try { localStorage.setItem(OWNER, JSON.stringify(id)); } catch (e) {} }
// 只做過測驗（有錯題、弱點但沒有複習排程）也算有紀錄
function hasLocalRecords(VR) { const m = VR.Store.mem; return Object.keys(m.units || {}).length > 0 || Object.keys(m.qwrong || {}).length > 0; }

function whenReady() {
  return new Promise(res => { (function t() { const VR = window.VR; if (VR && VR.Store && VR.Store.ready) res(VR); else setTimeout(t, 120); })(); });
}

function setBadge(state, err) {
  const b = document.getElementById('syncDot'); if (!b) return;
  b.dataset.s = state;
  b.title = state === 'ok' ? '已同步到雲端' : state === 'other' ? '這台裝置上的紀錄屬於另一個帳號，沒有同步（首頁登入選單可改用目前帳號）' :
    state === 'err' ? '雲端同步失敗，紀錄仍存在本機' + (err && err.code ? '（' + err.code + '）' : '') : '只存在本機（未登入）';
}

function schedule(VR, save, ms) { clearTimeout(timer); timer = setTimeout(() => { if (pending) syncNow(VR, save); }, ms); }

// 讀雲端 → 合併進本機（有變動就存檔並重畫）→ 把合併後的結果寫回雲端。整段綁定開始時的帳號。
async function syncNow(VR, save) {
  const me = uid;
  if (!me) return;
  if (busy) { schedule(VR, save, QUIET); return; }
  busy = true;
  let changed = false;
  lastPush = Date.now(); // 依「嘗試」的時間節流：失敗時不會每答一題就打一次雲端
  try {
    const remote = await getProgress(MOD, me);
    if (uid !== me) return;
    const r = M.mergeState(VR.Store.mem, remote && remote.state);
    if (r.changed) { VR.Store.mem = VR.moveAliases ? VR.moveAliases(r.state) : r.state; save(); VR.render(); changed = true; } // 別的裝置還用合併前的單元名時轉到新名字
    pending = false;
    const ok = await putProgress(MOD, VR.Store.mem, me);
    if (!ok) { pending = true; setBadge(uid ? 'err' : 'local'); return; }
    setBadge('ok');
  } catch (e) { pending = true; setBadge('err', e); }
  finally {
    busy = false;
    if (pending && uid) schedule(VR, save, QUIET * 3); // 失敗或期間又有作答：稍後重試
  }
  return changed;
}

// 管理員校正：一打開就拿雲端最新的標籤位置（不必登入），和本機快取不同就重畫
async function pullFixes(VR) {
  if (!window.HubFix) return;
  try { const r = await getCorrections(MOD); if (r && window.HubFix.replaceAll(r)) { VR.render(); VR.toast && VR.toast('標籤位置已更新為最新校正'); } } catch (e) { /* 離線或規則未套用：沿用快取 */ }
}
addEventListener('hubfix-save', async e => {
  const VR = window.VR;
  try { await putCorrection(MOD, e.detail.key, e.detail.marks); window.HubFix.done(e.detail.key); VR && VR.toast('校正已存到雲端'); }
  catch (err) { VR && VR.toast('雲端存檔失敗（' + (err.code || err.message) + '），校正只存在這台裝置'); }
});

whenReady().then(VR => {
  if (!MOD) return;
  pullFixes(VR);
  const save = VR.Store.save.bind(VR.Store);
  VR.Store.save = function () {
    save();
    pending = true;
    if (uid && Date.now() - lastPush > MAX_GAP) syncNow(VR, save); else schedule(VR, save, QUIET);
  };
  // 首頁清除了本機紀錄或換了歸屬帳號：這個分頁記憶體裡的舊紀錄不能再寫回去
  addEventListener('storage', e => { if (e.key === OWNER) location.reload(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && pending) syncNow(VR, save); });
  onUser(async user => {
    uid = null;
    const adm = !!(user && await isAdmin()); // 管理員才看得到圖譜的「校正」模式；真正的寫入權限由 firestore.rules 把關
    if (!!window.HUB_ADMIN !== adm) { window.HUB_ADMIN = adm; VR.render(); }
    if (adm && window.HubFix) for (const x of window.HubFix.pending()) { try { await putCorrection(MOD, x.key, x.marks); window.HubFix.done(x.key); } catch (e) { /* 下次再傳 */ } }
    if (!user) { setBadge('local'); return; }
    const o = owner();
    // 本機沒有任何學習紀錄時，直接歸給目前帳號（換帳號不會被舊的歸屬鎖住）
    if (o && o !== user.uid && hasLocalRecords(VR)) { setBadge('other'); VR.toast && VR.toast('這台裝置上的學習紀錄屬於另一個帳號，這次不會同步到你的雲端'); return; }
    if (o !== user.uid) claim(user.uid);
    uid = user.uid;
    const changed = await syncNow(VR, save);
    if (changed && VR.toast) VR.toast('已合併其他裝置的學習紀錄');
  });
});
