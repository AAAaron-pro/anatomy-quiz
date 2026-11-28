/* 單元頁的雲端同步：登入時先把雲端紀錄併進本機，之後本機每次存檔就（延遲）上傳；上傳前一律先讀雲端再合併，
   兩台裝置交錯作答也不會互相覆蓋。本機紀錄記住屬於哪個帳號，換帳號時不合併、不上傳。沒登入或離線時什麼都不做。 */
import { onUser, getProgress, putProgress } from './cloud.js';

const MOD = (window.VR_DATA && window.VR_DATA.meta && window.VR_DATA.meta.module) || '';
const M = window.HubMerge;
const OWNER = 'hub_owner_uid';
let timer = null, pending = false, uid = null, busy = false;

function owner() { try { return JSON.parse(localStorage.getItem(OWNER) || 'null'); } catch (e) { return null; } }
function claim(id) { try { localStorage.setItem(OWNER, JSON.stringify(id)); } catch (e) {} }

function whenReady() {
  return new Promise(res => { (function t() { const VR = window.VR; if (VR && VR.Store && VR.Store.ready) res(VR); else setTimeout(t, 120); })(); });
}

function setBadge(state, err) {
  const b = document.getElementById('syncDot'); if (!b) return;
  b.dataset.s = state;
  b.title = state === 'ok' ? '已同步到雲端' : state === 'other' ? '這台裝置上的紀錄屬於另一個帳號，沒有同步' :
    state === 'err' ? '雲端同步失敗，紀錄仍存在本機' + (err && err.code ? '（' + err.code + '）' : '') : '只存在本機（未登入）';
}

// 讀雲端 → 合併進本機（有變動就存檔並重畫）→ 把合併後的結果寫回雲端
async function syncNow(VR, save) {
  if (!uid || busy) return;
  busy = true;
  try {
    const remote = await getProgress(MOD);
    const r = M.mergeState(VR.Store.mem, remote && remote.state);
    if (r.changed) { VR.Store.mem = r.state; save(); VR.render(); }
    pending = false;
    await putProgress(MOD, VR.Store.mem);
    setBadge('ok');
    return r.changed;
  } catch (e) { pending = true; setBadge('err', e); }
  finally { busy = false; }
}

whenReady().then(VR => {
  if (!MOD) return;
  const save = VR.Store.save.bind(VR.Store);
  VR.Store.save = function () {
    save();
    pending = true;
    clearTimeout(timer); timer = setTimeout(() => { if (pending) syncNow(VR, save); }, 20000); // 作答時不要每一題都上傳
  };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && pending) syncNow(VR, save); });
  onUser(async user => {
    uid = null;
    if (!user) { setBadge('local'); return; }
    const o = owner();
    if (o && o !== user.uid) { setBadge('other'); VR.toast && VR.toast('這台裝置上的學習紀錄屬於另一個帳號，這次不會同步到你的雲端'); return; }
    if (!o) claim(user.uid);
    uid = user.uid;
    const changed = await syncNow(VR, save);
    if (changed && VR.toast) VR.toast('已合併其他裝置的學習紀錄');
  });
});
