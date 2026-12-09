/* 筆記區的雲端同步（筆記區與單元頁共用）：登入後讀雲端全部卡片 → 比 updatedAt，新的贏 → 本機較新的推上去。
   兩邊都改過同一張卡（本機有還沒同步的修改、雲端那份也被別台改過）時不靜靜蓋掉：會被換掉的那一邊另存成「衝突副本」卡，並用 hubnotes-conflict 事件提示。
   本機改了就延遲幾秒再同步；分頁切走時立刻送；失敗後自己重試（間隔逐次拉長，網路恢復或回到分頁時馬上再試）。
   本機筆記屬於另一個帳號時不合併、不上傳（同 sync.js）。
   狀態用 hubnotes-sync 事件廣播：local（未登入）、busy、ok、err、rules（雲端規則還沒開放筆記）、other（屬於別的帳號）、big（有卡片超過雲端上限或被雲端拒收，其他卡照常同步）。 */
import { onUser, listNotes, putNote } from './cloud.js?v=ad99d5f4';

const N = window.HubNotes;
const QUIET = 4000, RETRY = 8000, RETRY_MAX = 300000;
let uid = null, busy = false, again = false, timer = null, retryT = null, fails = 0, state = 'local', lastErr = null;
// 太大或被雲端拒收（或寫入時這張卡本身出錯）的卡 → 當時的 updatedAt。這些卡會一直是「待同步」，但同一版再送也一樣送不上去：
// 切走分頁、恢復連線時不為了它們整包重抓雲端筆記（b7 N6）；卡片再被改過（updatedAt 變了）才算有新的東西要送
let stuck = {};
const TRANSIENT = /^(unavailable|deadline-exceeded|cancelled|aborted|resource-exhausted|internal|unauthenticated|unknown)$/;
const waiting = () => { const it = N.items(); return Object.keys(it).some(id => it[id].dirty && stuck[id] !== it[id].updatedAt); };

// 畫面要的是看得懂的原因：有 message 就用 message（例如哪張卡太大），沒有才退回錯誤碼
const errText = err => err ? (err.show && err.message) || err.code || err.message || '' : '';
function set(s, err) {
  state = s; lastErr = err || null;
  try { dispatchEvent(new CustomEvent('hubnotes-sync', { detail: { state: s, error: errText(err) } })); } catch (e) {}
}
export function syncState() { return { state, error: errText(lastErr), uid }; }
const fail = (code, message) => Object.assign(new Error(message), { code, show: true });

export async function syncNotes() {
  if (!N) return;
  if (!uid) { set('local'); return; }
  if (busy) { again = true; return; }
  const me = uid, o = N.owner();
  if (o && o !== me && N.hasLocal()) { set('other'); return; }
  if (o !== me) N.claim(me);
  busy = true; clearTimeout(retryT); set('busy');
  const big = [], kept = [];
  let skipped = 0, revived = 0;
  try {
    const remote = await listNotes(me);
    if (remote == null || uid !== me) throw Object.assign(new Error('帳號已切換'), { code: 'switched' });
    const local = N.items(), p = N.plan(local, remote), pull = [], push = p.push.slice();
    for (const id of p.pull) { // 本機有還沒同步的修改：先留一份再換成雲端版
      const k = await N.keepLocal(id, remote[id]);
      if (k.act === 'pull') { pull.push([id, remote[id]]); if (k.id) kept.push(k.id); }
      else if (k.act === 'push') { push.push(id); if (k.why === 'deleted') revived++; }
      else skipped++;
    }
    if (!(await N.applyRemoteAll(pull))) throw fail('local-write', '雲端的筆記寫不進這台裝置（儲存空間滿了？）');
    N.markSame(remote);
    let n = 0;
    for (const id of push) {
      if (uid !== me) break;
      if (remote[id]) { const c = await N.keepRemote(id, remote[id]); if (c === false) { skipped++; continue; } if (c) kept.push(c); }
      const d = await N.toDoc(id); if (!d) { if (N.items()[id]) skipped++; continue; }
      const name = '「' + (d.en || d.zh || '未命名') + '」', why = d.deleted ? '' : N.tooBig(d.text, d.ink.length);
      if (why) { stuck[id] = d.updatedAt; big.push(name + why); continue; } // 超過雲端上限：這張留在本機，其他卡照常同步
      try { await putNote(id, d, me); }
      catch (e) { // 清單讀得到＝規則已開放：這張卡本身被拒收（不合規則、id 或欄位不合 Firestore 限制）就留在本機，其他卡照常同步（b19 NEW-I2）；
        // 網路類的暫時錯誤（或沒有錯誤碼）才中止這一輪、稍後整輪重試
        if (!e || !e.code || TRANSIENT.test(e.code)) throw e;
        stuck[id] = d.updatedAt; big.push(name + (e.code === 'permission-denied' ? '被雲端拒收' : '寫不上雲端（' + e.code + '）')); continue;
      }
      N.markClean(id, d.updatedAt);
      if (++n % 25 === 0) N.commit();
    }
    N.commit();
    const msg = [kept.length ? '有 ' + kept.length + ' 張卡這台和別台都改過：被換掉的那一版另存成「衝突副本」卡，對照後再刪掉不要的' : '', revived ? '有 ' + revived + ' 張卡在別台被刪除，但這台有還沒同步的內容，所以留著' : ''].filter(Boolean).join('；');
    if (msg) try { dispatchEvent(new CustomEvent('hubnotes-conflict', { detail: { ids: kept, text: msg } })); } catch (e) {}
    if (skipped) throw fail('local-read', '這台裝置的筆記資料庫讀寫失敗，有 ' + skipped + ' 張卡先沒同步');
    fails = 0;
    if (state === 'busy') set(big.length ? 'big' : 'ok', big.length ? fail('too-large', big.join('、') + '。這些卡只存在這台裝置') : null);
  } catch (e) {
    N.commit();
    set(e && e.code === 'permission-denied' ? 'rules' : 'err', e);
    if (uid) { clearTimeout(retryT); retryT = setTimeout(retry, Math.min(RETRY_MAX, RETRY * Math.pow(2, fails++))); }
  } finally {
    busy = false;
    if (again) { again = false; schedule(500); }
  }
}

function schedule(ms) { clearTimeout(timer); timer = setTimeout(syncNotes, ms); }
function retry() { if (uid && (state === 'err' || state === 'rules') && navigator.onLine !== false) syncNotes(); } // 離線就等 online 事件

if (N) {
  addEventListener('hubnotes-change', e => { if (!(e.detail && e.detail.remote) && uid) schedule(QUIET); });
  addEventListener('online', () => { if (uid && (state === 'err' || waiting())) schedule(500); });
  document.addEventListener('visibilitychange', () => {
    if (!uid) return;
    if (document.visibilityState === 'hidden') { if (waiting()) syncNotes(); }
    else if (state === 'err') schedule(500);
  });
  onUser(u => { uid = u ? u.uid : null; fails = 0; stuck = {}; clearTimeout(retryT); if (uid) syncNotes(); else set('local'); });
}
