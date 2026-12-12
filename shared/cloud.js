/* Google 登入與 Firestore 進度存取。資料結構：
   users/{uid}                    → 顯示名稱、最後登入
   users/{uid}/progress/{module}  → { state: <JSON 字串，runtime Store.mem 的精簡版>, savedAt, examDate, updatedAt }
   users/{uid}/notes/{卡片 id}     → 筆記卡（shared/notes-sync.js）
   預覽版（網址在 /preview/ 底下）的進度與筆記改放 pv_progress、pv_notes（col()），不會寫到正式版那份（b8 B8-02）。
   連不上 Firebase（離線、被擋）時一律回傳 null，App 照常只用本機紀錄。 */
const SDK = 'https://www.gstatic.com/firebasejs/10.4.0/';
const CONFIG = {
  apiKey: 'AIzaSyAwObWPvCT4yBHcW6NiXLvPIEn4r96Wq8s', // Firebase 網頁金鑰本來就是公開的；資料靠 firestore.rules 保護
  authDomain: 'anatomy-quiz-7cb36.firebaseapp.com',
  projectId: 'anatomy-quiz-7cb36',
  storageBucket: 'anatomy-quiz-7cb36.firebasestorage.app',
  messagingSenderId: '111035488873',
  appId: '1:111035488873:web:8b4cbac3f7c56eefd5a0f8'
};

let fb = null, user = null, loading = null, redirectError = null;
const listeners = new Set();

function load() { return loading || (loading = doLoad()); }
async function doLoad() {
  try {
    const [app, auth, fs] = await Promise.all([
      import(SDK + 'firebase-app.js'), import(SDK + 'firebase-auth.js'), import(SDK + 'firebase-firestore.js')
    ]);
    const a = app.initializeApp(CONFIG);
    fb = { auth, fs, A: auth.getAuth(a), D: fs.getFirestore(a) };
    auth.onAuthStateChanged(fb.A, u => { user = u; listeners.forEach(fn => fn(u)); });
    try { await auth.getRedirectResult(fb.A); } catch (e) { redirectError = e; } // 整頁跳轉登入失敗（例如 Safari 擋第三方儲存）要讓畫面知道
    return fb;
  } catch (e) {
    console.warn('雲端同步暫時無法使用：', e && e.message);
    return null;
  }
}

export function onUser(fn) { listeners.add(fn); load().then(f => { if (!f) fn(null); }); if (fb) fn(user); return () => listeners.delete(fn); }
export function isReady() { return !!fb; }
export function takeRedirectError() { const e = redirectError; redirectError = null; return e; }
load(); // 頁面一載入就先下載 SDK，按登入時才不會因為等待而失去「使用者手勢」被 Safari 擋掉

export async function signIn() {
  const f = await load(); if (!f) throw new Error('連不上 Google 登入服務，請確認網路');
  const p = new f.auth.GoogleAuthProvider();
  try { await f.auth.signInWithPopup(f.A, p); }
  catch (e) {
    // iPad Safari 或擋彈出視窗時改用整頁跳轉
    if (/popup-blocked|operation-not-supported/i.test(e.code || '')) return f.auth.signInWithRedirect(f.A, p);
    if (/popup-closed-by-user|cancelled-popup-request/i.test(e.code || '')) return; // 使用者自己關掉視窗，不算錯誤
    throw e;
  }
}
export async function signOut() { const f = await load(); if (f) await f.auth.signOut(f.A); }

function slim(mem) {
  // 只同步排程需要的欄位；作答流水與舊版原始資料留在本機，避免文件超過 1 MB。
  // sessions＝每次測驗的摘要＋錯題（最多 60 次、每次最多 100 題），錯題本「依測驗」用，約數十 KB
  // favs＝收藏圖譜（最多 1000 張，runtime normalize）；舊的雲端紀錄沒有這欄＝{}，指紋和本機的空收藏相同，不會因此重傳
  const p = mem.prefs || {};
  return { v: 2, units: mem.units || {}, qwrong: mem.qwrong || {}, qz: mem.qz || 0, sessions: mem.sessions || [], favs: mem.favs || {}, prefs: { newPerDay: p.newPerDay, npdTs: p.npdTs, introduced: p.introduced }, savedAt: mem.savedAt || Date.now() };
}
// 會上雲的內容（不含每次存檔都會變的 savedAt）。shared/sync.js 用來判斷有沒有東西要傳。
// 物件的鍵排序後再轉字串：兩台裝置建立單元的先後不同、內容一樣時也要判成一樣，否則每次開頁都重寫雲端（b7 N2）
const sorted = x => Array.isArray(x) ? x.map(sorted) : x && typeof x === 'object'
  ? Object.keys(x).sort().reduce((o, k) => { o[k] = sorted(x[k]); return o; }, Object.create(null)) : x; // 無原型：鍵叫 __proto__ 也只是一般的鍵
export function fingerprint(mem) { const s = slim(mem); delete s.savedAt; return JSON.stringify(sorted(s)); }

// 預覽版與正式版同一個網域、同一個 Firestore：預覽版自己的進度與筆記放另一個集合。users/{uid} 底下的讀寫一律經過 col()／mine()，
// 只有「預覽版第一次、自己那份還沒有資料」時用 prodRead() 讀一次正式版那份當起點（只讀，絕不寫）
const PV = typeof location !== 'undefined' && /\/preview\//.test(location.pathname);
export function col(name) { return (PV ? 'pv_' : '') + name; }
const mine = (f, name, id) => id == null ? f.fs.collection(f.D, 'users', user.uid, col(name)) : f.fs.doc(f.D, 'users', user.uid, col(name), id);
const prodRead = (f, name, id) => id == null ? f.fs.collection(f.D, 'users', user.uid, name) : f.fs.doc(f.D, 'users', user.uid, name, id);
// at＝雲端這份上次寫入的伺服器時間（毫秒）。合併時當作「現在」的下限：這台裝置時鐘偏慢，也不會把別台的正常紀錄當成未來的時間
function parseProgress(snap) {
  if (!snap.exists()) return null;
  const d = snap.data(), t = d.updatedAt;
  let state = null; try { state = d.state ? JSON.parse(d.state) : null; } catch (e) { state = null; }
  return { state, examDate: 'examDate' in d ? d.examDate : null, at: t && t.toMillis ? t.toMillis() : +t || 0 };
}

// 讀這一版自己的那份。預覽版那份還沒有學習紀錄（沒有文件，或只存過考試日期）：改讀正式版那份當起點，考試日期仍以預覽版自己存過的為準
async function readProgress(f, module, get) {
  const own = await get(mine(f, 'progress', module)), o = parseProgress(own);
  if (!PV || (o && 'state' in own.data())) return o;
  const r = parseProgress(await get(prodRead(f, 'progress', module)));
  if (r && o && o.examDate !== null) r.examDate = o.examDate;
  return r || o;
}

export async function getProgress(module, expectUid) {
  const f = await load(); if (!f || !user || (expectUid && user.uid !== expectUid)) return null; // 途中換帳號就不讀
  return readProgress(f, module, ref => f.fs.getDoc(ref));
}

// 單元頁同步：讀雲端 → merge(雲端那份或 null) 回傳要寫回的紀錄（回傳 null＝雲端已經一樣，不用寫）→ 寫回。
// 讀和寫包在同一個 transaction：讀到寫之間雲端被另一台裝置改過，SDK 會重讀、再跑一次 merge 才寫，所以 merge 可能被呼叫不只一次。
// 沒登入、連不上或途中換了帳號回傳 false（避免 A 的紀錄寫進 B）；其他失敗丟出例外，由呼叫端稍後重試
export async function syncProgress(module, expectUid, merge) {
  const f = await load(); if (!f || !user || (expectUid && user.uid !== expectUid)) return false;
  const ref = mine(f, 'progress', module);
  await f.fs.runTransaction(f.D, async tx => {
    const mem = merge(await readProgress(f, module, r => tx.get(r)));
    if (!mem) return;
    const s = slim(mem);
    tx.set(ref, { state: JSON.stringify(s), savedAt: s.savedAt, updatedAt: f.fs.serverTimestamp() }, { merge: true });
  });
  return true;
}

export async function putExamDate(module, date) {
  const f = await load(); if (!f || !user) return false;
  await f.fs.setDoc(mine(f, 'progress', module), { examDate: date || '', updatedAt: f.fs.serverTimestamp() }, { merge: true });
  return true;
}

export async function touchUser() {
  const f = await load(); if (!f || !user) return;
  try { await f.fs.setDoc(f.fs.doc(f.D, 'users', user.uid), { displayName: user.displayName || '', lastLogin: f.fs.serverTimestamp() }, { merge: true }); } catch (e) { /* 規則尚未套用時略過 */ }
}

// ---- 管理員校正標籤位置：corrections/{module}/views/{view id}，所有人可讀、只有 admins/{uid} 存在的帳號能寫 ----
const fixId = key => key.replace(/[\/|]/g, '~');
export async function getCorrections(module) {
  const f = await load(); if (!f) return null;
  const snap = await f.fs.getDocs(f.fs.collection(f.D, 'corrections', module, 'views'));
  const out = {};
  snap.forEach(d => { const x = d.data(); try { if (x.key && x.marks) out[x.key] = JSON.parse(x.marks); } catch (e) { /* 壞掉的那張略過 */ } });
  return out;
}
export async function putCorrection(module, key, marks) {
  const f = await load(); if (!f || !user) throw new Error('請先登入');
  const ref = f.fs.doc(f.D, 'corrections', module, 'views', fixId(key));
  if (!marks) return f.fs.deleteDoc(ref);
  return f.fs.setDoc(ref, { key, marks: JSON.stringify(marks), by: user.uid, updatedAt: f.fs.serverTimestamp() });
}
export async function isAdmin() {
  const f = await load(); if (!f || !user) return false;
  try { return (await f.fs.getDoc(f.fs.doc(f.D, 'admins', user.uid))).exists(); } catch (e) { return false; }
}

// ---- 講義圖解密金鑰：secrets/images.key，只有 firestore.rules 白名單（admins／viewers）讀得到；沒權限回 null、其他錯誤丟出 ----
export async function getImageKey() {
  const f = await load(); if (!f || !user) return null;
  // 沒權限＝null；離線或暫時失敗就丟錯，讓呼叫端稍後重試、不要誤報「未授權」
  try { const s = await f.fs.getDoc(f.fs.doc(f.D, 'secrets', 'images')); return s.exists() ? s.data().key || null : null; }
  catch (e) { if (e && e.code === 'permission-denied') return null; throw e; }
}

// ---- 筆記區：users/{uid}/notes/{卡片 id}，一張卡一份文件（手寫筆畫是 JSON 字串，firestore.rules 限 900 KB） ----
// 每份寫入都帶 sAt（伺服器寫入時間，firestore.rules 要求等於這次寫入的時間），增量同步只查 sAt 比上次晚的卡（b4 E2／b5 B5-17）。
// 回傳的文件裡 sAt 換成整數微秒（Firestore 時間精度到微秒；毫秒會讓最後一張每次都被重抓），沒有 sAt＝正式版舊程式寫的
const micros = t => t && typeof t.seconds === 'number' ? t.seconds * 1e6 + Math.floor((t.nanoseconds || 0) / 1000) : undefined;
function noteData(d) { const x = d.data(), t = micros(x.sAt); if (t === undefined) delete x.sAt; else x.sAt = t; return x; }
// since＝上次同步看過的最晚 sAt（微秒）：只拿這之後寫過的卡；null＝整個集合。回傳 { 卡片 id: 文件 }
export async function listNotes(expectUid, since) {
  const f = await load(); if (!f || !user || (expectUid && user.uid !== expectUid)) return null;
  const c = mine(f, 'notes'), out = {};
  const q = since == null ? c : f.fs.query(c, f.fs.where('sAt', '>', new f.fs.Timestamp(Math.floor(since / 1e6), (since % 1e6) * 1000)));
  (await f.fs.getDocs(q)).forEach(d => { out[d.id] = noteData(d); });
  // 預覽版第一次（自己那份一張卡都沒有）：拿正式版的卡當起點。拿掉 sAt：增量同步的進度只算預覽版自己那份
  if (PV && since == null && !Object.keys(out).length) (await f.fs.getDocs(prodRead(f, 'notes'))).forEach(d => { const x = d.data(); delete x.sAt; out[d.id] = x; });
  return out;
}
// 單張（增量同步推卡之前確認雲端那份，用來比衝突）：沒有＝null
export async function getNote(id, expectUid) {
  const f = await load(); if (!f || !user || (expectUid && user.uid !== expectUid)) return null;
  const s = await f.fs.getDoc(mine(f, 'notes', id));
  return s.exists() ? noteData(s) : null;
}
export async function putNote(id, data, expectUid) {
  const f = await load(); if (!f || !user || (expectUid && user.uid !== expectUid)) return false;
  await f.fs.setDoc(mine(f, 'notes', id), Object.assign({}, data, { sAt: f.fs.serverTimestamp() }));
  return true;
}
