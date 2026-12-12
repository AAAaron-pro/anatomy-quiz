/* 單元頁的雲端同步：登入時先把雲端紀錄併進本機，之後本機存檔就（延遲）上傳。
   每次同步＝讀雲端 → 合併（shared/merge.js）→ 寫回，讀和寫包在同一個 transaction（cloud.js syncProgress）：兩台裝置同時同步時，
   後寫的一方會重讀再合併，不會整份蓋掉先寫的。本機紀錄記住屬於哪個帳號，換帳號時不合併、不上傳。沒登入或離線時什麼都不做。
   頂列的同步狀態（#syncDot＋#syncTxt）：未登入／同步中／已同步／尚未上傳／同步失敗／另一帳號，點一下顯示說明。 */
const UNIT = document.documentElement.dataset.unit || '';
const MOD = (window.VR_DATA && window.VR_DATA.meta && window.VR_DATA.meta.module) || '';
const M = window.HubMerge;
const OWNER = 'hub_owner_uid';
const QUIET = 20000, MAX_GAP = 5 * 60000; // 停手 20 秒後上傳；連續作答時最多每 5 分鐘也送一次
let C = null; // cloud.js
let timer = null, pending = false, uid = null, busy = false, lastPush = 0;
let sent = null;     // 上次和雲端對齊時的內容（cloud.js fingerprint）：之後的存檔沒動到會上雲的欄位就不同步
let failed = false;  // 連續失敗只提示第一次

function owner() { try { return JSON.parse(localStorage.getItem(OWNER) || 'null'); } catch (e) { return null; } }
function claim(id) { try { localStorage.setItem(OWNER, JSON.stringify(id)); } catch (e) {} }
// 歸屬（hub_owner_uid）是整台裝置一個值，所以要看「全部單元」的本機紀錄，和首頁 hub.js pullAll 同一個判斷。
// 只看目前單元的話：甲在生殖有紀錄，乙先開沒有紀錄的禽類就把整台裝置歸給乙，再開生殖時甲的紀錄會上傳到乙的雲端。
// 只做過測驗（有錯題、弱點但沒有複習排程）也算有紀錄
function hasLocalRecords(VR) {
  const has = m => !!m && typeof m === 'object' && (Object.keys(m.units || {}).length > 0 || Object.keys(m.qwrong || {}).length > 0);
  return has(VR.Store.mem) || window.HUB_UNITS.some(u => { if (!u.ready || !u.ls) return false; try { return has(JSON.parse(localStorage.getItem(u.ls) || 'null')); } catch (e) { return false; } });
}

function whenReady() {
  return new Promise(res => { (function t() { const VR = window.VR; if (VR && VR.Store && VR.Store.ready) res(VR); else setTimeout(t, 120); })(); });
}

// 狀態 → [頂列文字, 點一下的說明]
const STATE = {
  local: ['未登入', '學習紀錄只存在這台裝置：還沒登入，或連不上雲端。要同步請到首頁用 Google 登入'],
  busy: ['同步中', '正在和雲端同步學習紀錄'],
  ok: ['已同步', '學習紀錄已同步到雲端'],
  pend: ['尚未上傳', '剛才的變動還沒上傳，停手約 20 秒後會自動上傳'],
  err: ['同步失敗', '雲端同步失敗，紀錄仍存在這台裝置，稍後會自動重試'],
  other: ['另一帳號', '這台裝置上的學習紀錄屬於另一個帳號，沒有同步。到首頁可以改用目前的帳號']
};
function setBadge(state, err) {
  const b = document.getElementById('syncDot'), t = document.getElementById('syncTxt'); if (!b) return;
  const tip = STATE[state][1] + (err && err.code ? '（' + err.code + '）' : '');
  // data-s 維持 local／ok／err／other 四種值（runtime/app.js 用 ok、err 判斷「已登入、正在同步這個帳號」）；同步中、尚未上傳另外放 data-w
  b.dataset.s = state === 'busy' || state === 'pend' ? 'ok' : state;
  b.dataset.w = state === 'busy' || state === 'pend' ? state : '';
  if (t) t.textContent = STATE[state][0];
  const btn = b.closest('button') || b;
  btn.title = tip; btn.dataset.tip = tip;
  if (btn !== b) btn.setAttribute('aria-label', '雲端同步：' + STATE[state][0]);
}
document.addEventListener('click', e => { // 觸控裝置沒有滑鼠停留：點一下用 toast 說明目前的狀態
  const btn = e.target.closest && e.target.closest('#syncBtn'), VR = window.VR;
  if (btn && VR && VR.toast) VR.toast(btn.dataset.tip || STATE.local[1]);
});

function schedule(VR, save, ms) { clearTimeout(timer); timer = setTimeout(() => { if (pending) syncNow(VR, save); }, ms); }

// 正在輸入框裡打字（填空題、搜尋、筆記）時不整頁重畫：重畫會清掉打到一半的字、捲回頂端。紀錄已經換進 Store.mem，
// App 下一次自己重畫（作答、換頁）就會用到；和別的分頁存檔時一樣（runtime/app.js 的 storage 事件）先只更新頂列徽章
function typing() { const a = document.activeElement; return !!a && (a.tagName === 'TEXTAREA' || a.isContentEditable || (a.tagName === 'INPUT' && !/^(button|checkbox|radio|range|file|submit|reset|color)$/.test(a.type))); }
function render(VR) { if (!typing()) VR.render(); else VR.navBadges(); }

// 把合併結果換進本機：先補齊結構、丟掉壞值（runtime/app.js 的 VR.normalize），再把別台還用舊單元名的紀錄搬到新名字
function adopt(VR, state, save) {
  VR.Store.mem = VR.moveAliases(VR.normalize(state));
  save(); render(VR);
}

// 讀雲端 → 合併進本機（有變動就存檔並重畫）→ 把合併後的結果寫回雲端。整段綁定開始時的帳號。回傳本機有沒有併進別台的紀錄
async function syncNow(VR, save) {
  const me = uid;
  if (!me) return;
  if (busy) { schedule(VR, save, QUIET); return; }
  busy = true;
  let changed = false, now = null;
  lastPush = Date.now(); // 依「嘗試」的時間節流：失敗時不會每答一題就打一次雲端
  setBadge('busy');
  try {
    pending = false; // 之後（等雲端回應期間）又有作答會再設成 true，結束時排下一次
    const ok = await C.syncProgress(MOD, me, remote => {
      if (uid !== me) return null;
      // 「現在」取本機時鐘與雲端上次寫入時間較晚的：本機時鐘偏慢時，不會把別台的正常紀錄當成未來的時間
      const r = M.mergeState(VR.Store.mem, remote && remote.state, Math.max(Date.now(), (remote && remote.at) || 0));
      if (r.changed) { adopt(VR, r.state, save); changed = true; }
      now = C.fingerprint(VR.Store.mem);
      return remote && remote.state && C.fingerprint(remote.state) === now ? null : VR.Store.mem; // 雲端已經是這一份：不用寫
    });
    if (uid !== me) return;
    if (!ok) throw new Error('連不上雲端');
    sent = now; failed = false;
    setBadge(pending ? 'pend' : 'ok');
  } catch (e) {
    pending = true;
    if (uid !== me) return;
    setBadge('err', e);
    if (!failed && VR.toast) VR.toast('雲端同步失敗' + (e && e.code ? '（' + e.code + '）' : '') + '：紀錄仍存在這台裝置，稍後會自動重試');
    failed = true;
  } finally {
    busy = false;
    if (pending && uid) schedule(VR, save, QUIET * 3); // 失敗或期間又有作答：稍後重試
  }
  return changed;
}

// 管理員校正：一打開就拿雲端最新的標籤位置（不必登入），和本機快取不同就重畫
async function pullFixes(VR) {
  if (!window.HubFix) return;
  try { const r = await C.getCorrections(MOD); if (r && window.HubFix.replaceAll(r)) { render(VR); VR.toast && VR.toast('標籤位置已更新為最新校正'); } } catch (e) { /* 離線或規則未套用：沿用快取 */ }
}

// 管理員存的校正（HubFix.pending）：存檔當下（hubfix-save）和以管理員登入後都經過 pushFixes 才寫雲端。不比時間（這台的時鐘快或慢都會判錯，b15 N15-02），比內容：
// 雲端那份和「這台改之前看到的那一版」（pending 的 base）一樣＝沒有別台動過，可以傳；不一樣＝別台改過或還原了，兩邊都留著，問管理員用哪一版。
// 線上存檔也一樣要比：分頁開著的期間（pullFixes 只在開頁跑一次）別台可能已經改過同一張圖（b19 NEW-S1、S4）。讀不到雲端就不知道別台有沒有改過：這次先不傳。
// shortcut: 每次傳之前都重讀雲端，但讀和寫之間不是 transaction：這一次讀到寫的幾百毫秒內別台剛好也存同一張圖，仍會被蓋掉；校正只有管理員能寫，要做到滴水不漏得把 putCorrection 改成 transaction
function viewName(key) {
  const p = key.split('|'), f = window.VR_DATA.figs[p[0]], v = f && f.views.find(x => x.id === p[1]);
  return v ? (f.short || f.title) + '：' + v.label : '已經不在資料裡的圖';
}
// only＝只處理這一張圖（存檔當下）；回傳 { sent: 這次寫上去（或雲端已經是這一份）的 key, offline: 讀不到雲端, fail: 寫入失敗的錯誤 }
async function pushFixes(VR, only) {
  const list = window.HubFix.pending().filter(x => !only || x.key === only), res = { sent: [], offline: false, fail: null }; if (!list.length) return res;
  let remote = null;
  try { remote = await C.getCorrections(MOD); } catch (e) { /* 離線：下次再傳 */ }
  if (!remote) { res.offline = true; return res; }
  const J = x => JSON.stringify(x || null), n = { mine: 0, cloud: 0, keep: 0, old: 0 };
  const put = async x => { try { await C.putCorrection(MOD, x.key, x.marks); window.HubFix.done(x.key, x.marks); if (x.marks) remote[x.key] = x.marks; else delete remote[x.key]; res.sent.push(x.key); return true; } catch (e) { res.fail = e; return false; /* 下次再傳 */ } };
  for (const x of list) {
    const cloud = J(remote[x.key]);
    if (cloud === J(x.marks)) { window.HubFix.done(x.key, x.marks); res.sent.push(x.key); continue; } // 雲端已經是這一份（上次其實有傳到，只是沒收到回應）
    if (cloud === x.base) { await put(x); continue; }
    const name = '「' + viewName(x.key) + '」';
    if (x.old) n.old++;
    const why = x.old ? '這台有舊版留下、沒上傳的校正，不知道當時雲端是哪一版，現在雲端的和它不同。' : '這台改的還沒上傳，但別台裝置在這台改之前也改過（或還原了）同一張圖。';
    // 先問不會動到雲端的那個選項：雲端那份是所有人看到的版本
    if (confirm(name + '的標籤校正：' + why + '\n\n要改用雲端的版本嗎？這台改的會丟掉。\n按「取消」先不動，接著會問要不要用這台的版本蓋過雲端。')) { window.HubFix.done(x.key); n.cloud++; }
    else if (confirm(name + '：那要用這台的版本蓋過雲端嗎？雲端那份會被取代。\n\n按「取消」兩邊都先留著：這台繼續顯示自己的版本、不上傳，下次存這張圖或開這個單元時再問。')) { if (await put(x)) n.mine++; else n.keep++; }
    else n.keep++;
  }
  if (n.cloud && window.HubFix.replaceAll(remote)) render(VR);
  if (n.mine + n.cloud + n.keep) VR.toast((n.old === n.mine + n.cloud + n.keep ? '舊版留下、沒上傳的校正 ' : '別台也改過的校正 ') + (n.mine + n.cloud + n.keep) + ' 筆：' + [n.mine && '用這台的蓋過雲端 ' + n.mine + ' 筆', n.cloud && '改用雲端的 ' + n.cloud + ' 筆', n.keep && '還沒上傳、兩邊都留著 ' + n.keep + ' 筆'].filter(Boolean).join('，'), 6000);
  return res;
}
// 一次只跑一輪：連續存檔或登入重傳同時發生時，後一輪要等前一輪寫完、重讀雲端後再比
let fixQ = Promise.resolve();
function queueFixes(VR, only) { const r = fixQ.then(() => pushFixes(VR, only)); fixQ = r.catch(() => {}); return r; }

function start(VR) {
  pullFixes(VR);
  addEventListener('hubfix-save', async e => {
    const key = e.detail.key, tail = '，校正先存在這台裝置，下次以管理員登入時再上傳';
    if (!window.HUB_ADMIN) { VR.toast('還沒以管理員登入' + tail); return; }
    const r = await queueFixes(VR, key);
    if (r.sent.includes(key)) VR.toast('校正已存到雲端');
    else if (r.offline) VR.toast('讀不到雲端' + tail);
    else if (r.fail) VR.toast('雲端存檔失敗（' + (r.fail.code || r.fail.message) + '）' + tail);
  });
  const save = VR.Store.save.bind(VR.Store);
  VR.Store.save = function () {
    save();
    // 會上雲的內容沒變（例如只是在圖譜換一張圖，存的是 prefs.lastAtlas）：不排上傳
    if (!pending && sent !== null && C.fingerprint(VR.Store.mem) === sent) return;
    pending = true;
    if (uid && !busy && !failed) setBadge('pend');
    if (uid && Date.now() - lastPush > MAX_GAP) syncNow(VR, save); else schedule(VR, save, QUIET);
  };
  // 首頁清除了本機紀錄或換了歸屬帳號：這個分頁記憶體裡的舊紀錄不能再寫回去
  addEventListener('storage', e => { if (e.key === OWNER) location.reload(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && pending) syncNow(VR, save); });
  C.onUser(async user => {
    uid = null; sent = null; failed = false;
    const adm = !!(user && await C.isAdmin()); // 管理員才看得到圖譜的「校正」模式；真正的寫入權限由 firestore.rules 把關
    if (!!window.HUB_ADMIN !== adm) { window.HUB_ADMIN = adm; render(VR); }
    if (adm && window.HubFix) await queueFixes(VR);
    if (!user) { setBadge('local'); return; }
    const o = owner();
    // 整台裝置（全部單元）都沒有學習紀錄時，直接歸給目前帳號（換帳號不會被舊的歸屬鎖住）
    if (o && o !== user.uid && hasLocalRecords(VR)) { setBadge('other'); VR.toast && VR.toast('這台裝置上的學習紀錄屬於另一個帳號，這次不會同步到你的雲端'); return; }
    if (o !== user.uid) claim(user.uid);
    uid = user.uid;
    const changed = await syncNow(VR, save);
    if (changed && VR.toast) VR.toast('已合併其他裝置的學習紀錄');
  });
}

// 上鎖的單元頁（runtime/app.js 只顯示「校正中」、不建立 window.VR）：不載入雲端、解密、筆記模組，也不輪詢等 App
if (!(window.hubLocked && UNIT && window.hubLocked(UNIT))) {
  const warn = e => console.warn('模組載入失敗（離線？）：', e && e.message);
  import('./imgcrypt.js?v=3a1792d4').catch(warn);   // 公開網站上的講義圖是加密檔，登入後在瀏覽器解密
  import('./notes-sync.js?v=5982cd50').catch(warn); // 筆記區：在單元頁加的筆記卡也同步到雲端
  import('./quicknotes.js?v=0a436263').catch(warn); // 頂列 ✎：臨時筆記區（蓋在單字介紹上），再按一下到完整筆記區
  if (MOD) Promise.all([import('./cloud.js?v=0a20cb2e'), import('./units.js?v=f149c4aa'), whenReady()]).then(r => { C = r[0]; start(r[2]); }).catch(warn);
}
