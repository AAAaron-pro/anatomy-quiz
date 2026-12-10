/* 學習紀錄的合併與摘要（純函式）。首頁、單元頁同步、tests/merge.test.mjs 共用。
   紀錄格式＝runtime Store.mem：{v:2, units:{key:{fsrs?, wrong, streak, weak, ...}}, qwrong:{}, prefs:{}, savedAt}

   合併規則（tests/merge_props.test.mjs 用隨機紀錄逐條驗，tests/merge.test.mjs 是個別情境）：
   1. 每個欄位都是「依自己的時間戳取較新的一份」（排程看 fsrs.lastReview、弱點與錯幾次看 wTs、錯題看 ts、
      測驗看 t1、每日新單元看 prefs.npdTs、收藏圖譜看 favs 每張圖的 t），同一毫秒時用內容決定的固定順序 → 合併順序不影響結果（交換、結合、冪等）。
   2. 不信任未來的時間：時間戳 ≥「現在＋TOL」＝那台裝置當時時鐘不對。
      - 這種紀錄遇到時間正常的另一份一律讓；沒有另一份才留下，並把時間改成現在（資料留著、時間修好）。
      - 這種清除時間（qz）直接作廢：絕不拿一個「未來的清除」去刪正常的紀錄。
      - 「現在」由呼叫端給：本機時鐘與雲端上次寫入時間（伺服器時間）取較晚的，本機時鐘偏慢時才不會把別台的正常紀錄當成未來。
      - 這種刷題紀錄（錯題、測驗、弱點）遇到有效的清除時間（qz）一律算「清除前」丟掉：分不出是清除前還是清除後做的，
        留著的話，清除掉的紀錄會從雲端那份（時間還沒修好）復活（b7 N1）。代價：時鐘快的那台在別台清除之後才做的刷題紀錄，
        被時間正常的裝置（或修好時鐘後的自己）合併到時也會丟掉；那台時鐘還快的期間，兩邊會各自寫回自己的版本。
      - 有未來時間的紀錄時，交換、冪等、吸收、單調仍成立（tests/merge_props.test.mjs future 模式）；結合律不保證：
        被修好的時間＝第一台看到它的時間，之後它和第三台的紀錄誰比較新要看同步先後。
      - 清除不復活「不保證」的情況（時間戳本身分不出來，只能靠同步得早）：(a) 時鐘快的時候按清除：那個 qz 在別台是未來、作廢；
        (b) 時鐘快那台做的紀錄，在清除傳到之前時間已經被修成「現在」，或真實時間已經追過它的時間戳：
        這時它和清除後才做的紀錄長得一模一樣。最壞＝那幾題（或那幾個單元）清除後又出現，不會波及其他紀錄。
   3. 清除刷題紀錄（qz）：早於 qz 的錯題、測驗、作答流水、弱點一律丟掉。還不知道這次清除的一方（自己的 qz 較小）
      留下來的紀錄，次數是清除前累計的，只算最後那一次。 */
(function (g) {
  'use strict';
  var DAY = 864e5, SESS_MAX = 60;
  var TOL = 120000; // 容忍的時鐘誤差（2 分鐘）：自動對時的裝置誤差不到 1 秒
  // shortcut: 時鐘快超過 2 分鐘的裝置，它寫的紀錄會被當成「未來」讓給別台（規則 2）；真的常遇到再改成每筆紀錄帶伺服器時間

  function obj(x) { return x && typeof x === 'object' && !Array.isArray(x) ? x : null; }
  function num(x) { return +x || 0; }
  function keys(o) { return Object.keys(o).filter(function (k) { return k !== '__proto__'; }); }
  function clone(x) { return JSON.parse(JSON.stringify(x)); }
  // 比新舊用的時間：未來的時間戳只贏過「沒有時間」（0），遇到任何正常時間都輸
  function T(x, cap) { x = +x; return x > 0 ? (x >= cap ? 0.5 : x) : 0; }
  // 內容是否相同（不看鍵的順序；值是 undefined 的鍵當作沒有）
  function same(a, b) {
    if (a === b) return true;
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
    var ka = Object.keys(a).filter(function (k) { return a[k] !== undefined; }), n = 0;
    for (var k in b) if (Object.prototype.hasOwnProperty.call(b, k) && b[k] !== undefined) n++;
    return ka.length === n && ka.every(function (k) { return Object.prototype.hasOwnProperty.call(b, k) && same(a[k], b[k]); });
  }
  function byJson(a, b) { return JSON.stringify(a) >= JSON.stringify(b) ? a : b; }
  // 帶次數的紀錄（錯題的 n、單元的 wrong）取較新的一份。同一毫秒：先比次數以外的內容、再比次數
  //（規則 3 只會改次數，這個順序才不會因為「先合併還是先套清除」而選到不同的一份）；沒有時間戳的舊資料沿用舊規則：次數多的贏
  function lww(a, b, tk, ck, cap) {
    var ta = T(a[tk], cap), tb = T(b[tk], cap);
    if (ta !== tb) return ta > tb ? a : b;
    var ca = num(a[ck]), cb = num(b[ck]);
    if (!ta && ca !== cb) return ca > cb ? a : b;
    var skip = function (k, v) { return k === ck ? undefined : v; }, ra = JSON.stringify(a, skip), rb = JSON.stringify(b, skip);
    return ra !== rb ? (ra > rb ? a : b) : (ca >= cb ? a : b);
  }

  function lastOf(s) { return s && s.fsrs ? +s.fsrs.lastReview || 0 : 0; }

  // 單元層級分三塊各自合併：刷題狀態（錯幾次、連對、弱點…）取 wTs 較新的那份；其餘（複習排程 fsrs 等）取較近一次複習的那份；
  // 看過（seen）任一台看過就算、保留最早的時間。A 裝置剛答錯、B 裝置較晚複習同一單元時，弱點不會被 B 蓋掉
  var QUIZ_UNIT_KEYS = ['wrong', 'streak', 'weak', 'src', 'lastOkSession', 'wTs'];
  function part(u, quiz) { var o = {}; keys(u).forEach(function (k) { if (k !== 'seen' && (QUIZ_UNIT_KEYS.indexOf(k) >= 0) === quiz) o[k] = u[k]; }); return o; }
  // merged＝小部位併進主單元後留下的歸零紀錄（runtime/app.js moveAliases）：一律贏過沒有標記的舊紀錄，不比時間。
  // 用 wTs 比的話，搬的那台時鐘快時歸零紀錄被別台當成未來而輸掉，舊紀錄又被加進主單元一次（b18 F8）
  function mergeUnit(a, b, cap) {
    a = obj(a); b = obj(b);
    if (!a || !b) return a || b;
    if (!a.merged !== !b.merged) return a.merged ? a : b;
    if (!cap) cap = Date.now() + TOL;
    var ra = part(a, false), rb = part(b, false), la = T(lastOf(ra), cap), lb = T(lastOf(rb), cap);
    var out = Object.assign(la !== lb ? (la > lb ? ra : rb) : byJson(ra, rb), lww(part(a, true), part(b, true), 'wTs', 'wrong', cap));
    var sa = Math.max(0, num(a.seen)), sb = Math.max(0, num(b.seen));
    if (sa || sb) out.seen = sa && sb ? Math.min(sa, sb) : (sa || sb);
    return out;
  }

  // 每次測驗的「最後作答時間」：清除、新舊、只留最近幾次都看它
  function act(x) { return num(x.t1) || num(x.t0); }
  function okSession(x) { return !!(obj(x) && x.id && Array.isArray(x.it)); }

  // 清除刷題紀錄：qz＝清除的時間。早於 qz 的錯題、每次測驗紀錄、作答流水、單元弱點（錯幾次、連對、弱點標記）一律丟掉；
  // FSRS 複習排程、看過、偏好、筆記不動。qz 會跟著紀錄同步，其他裝置下次合併時也會丟掉自己的舊紀錄，不會再傳回雲端。
  // cap（mergeState 給）：時間戳 ≥ cap＝未來的時間（規則 2），分不出是不是清除前做的，一律當成清除前
  function clearQuiz(s, qz, cap) {
    if (!obj(s) || !(qz > 0)) return false;
    var ch = false, n, at = function (t) { return T(t, cap || Infinity); };
    if (num(s.qz) < qz) { s.qz = qz; ch = true; }
    var qw = obj(s.qwrong) || {};
    keys(qw).forEach(function (id) { if (!obj(qw[id]) || at(qw[id].ts) < qz) { delete qw[id]; ch = true; } });
    ['sessions', 'attempts'].forEach(function (f) {
      if (!Array.isArray(s[f])) return;
      n = s[f].length;
      s[f] = s[f].filter(function (x) { return obj(x) && at(f === 'sessions' ? act(x) : x.ts) >= qz; });
      if (s[f].length !== n) ch = true;
    });
    var us = obj(s.units) || {};
    keys(us).forEach(function (k) {
      var u = obj(us[k]);
      if (!u || at(u.wTs) >= qz) return;
      if (num(u.wrong) || num(u.streak) || u.weak || 'src' in u || 'lastOkSession' in u || 'wTs' in u) {
        QUIZ_UNIT_KEYS.forEach(function (x) { delete u[x]; });
        u.wrong = 0; u.streak = 0; u.weak = false; ch = true;
      }
    });
    return ch;
  }
  // 規則 3 後半：s 還不知道這次清除，clearQuiz 之後留下來的都是清除後才作答的，但次數含清除前的累計，分不出來 → 只算最後一次
  function rebase(s) {
    var qw = obj(s.qwrong) || {}, us = obj(s.units) || {};
    keys(qw).forEach(function (id) { if (num(qw[id].n) > 1) qw[id].n = 1; });
    keys(us).forEach(function (k) { var u = obj(us[k]); if (u && num(u.wrong) > 1) u.wrong = 1; });
  }
  // 規則 2：留下來的未來時間戳改成現在（複習排程的到期日跟著平移，間隔不變）
  function repair(s, now, cap) {
    var fix = function (o, k) { if (num(o[k]) >= cap) o[k] = now; };
    var us = obj(s.units) || {}, qw = obj(s.qwrong) || {}, p = obj(s.prefs);
    keys(us).forEach(function (k) {
      var u = obj(us[k]), f = u && obj(u.fsrs);
      if (!u) return;
      if (f && num(f.lastReview) >= cap) { if (typeof f.due === 'number') f.due -= f.lastReview - now; f.lastReview = now; }
      fix(u, 'wTs');
    });
    keys(qw).forEach(function (id) { if (obj(qw[id])) fix(qw[id], 'ts'); });
    ['sessions', 'attempts'].forEach(function (f) { if (Array.isArray(s[f])) s[f].forEach(function (x) { if (obj(x)) { fix(x, 't0'); fix(x, 't1'); fix(x, 'ts'); } }); });
    if (p) fix(p, 'npdTs');
    var fv = obj(s.favs) || {};
    keys(fv).forEach(function (k) { if (obj(fv[k])) fix(fv[k], 't'); });
  }
  // 「清除刷題紀錄」按鈕用：這台裝置此刻有的刷題紀錄全部清掉。qz 取 max(現在, 本機最大的時間戳＋1)：
  // 這台時鐘偏慢、或紀錄的時間戳略超前時，雲端與別台的同一批舊紀錄也一定早於 qz，合併後不會復活。回傳寫入的 qz
  function clearNow(s, now) {
    if (!obj(s)) return 0;
    now = +now || Date.now();
    repair(s, now, now + TOL); // 先修掉未來的時間戳，qz 才不會被帶到未來（未來的 qz 會被別台作廢）
    var m = 0, see = function (t) { m = Math.max(m, num(t)); };
    var qw = obj(s.qwrong) || {}, us = obj(s.units) || {};
    keys(qw).forEach(function (id) { if (obj(qw[id])) see(qw[id].ts); });
    keys(us).forEach(function (k) { if (obj(us[k])) see(us[k].wTs); });
    ['sessions', 'attempts'].forEach(function (f) { if (Array.isArray(s[f])) s[f].forEach(function (x) { if (obj(x)) see(f === 'sessions' ? act(x) : x.ts); }); });
    var qz = Math.max(now, m + 1);
    clearQuiz(s, qz);
    return qz;
  }

  // 整份紀錄合併（now＝現在的時間，見規則 2；不給就用本機時鐘）。只合併會上雲的欄位；其餘欄位（作答流水、主題…）維持本機的
  function mergeState(local, remote, now) {
    remote = obj(remote);
    if (!remote) return { state: local, changed: false };
    if (!obj(local)) return { state: mergeState(remote, {}, now).state, changed: true }; // 本機沒有紀錄：採用雲端（同樣先過一遍規則 2、3）
    now = +now || Date.now();
    var cap = now + TOL, out = clone(local);
    remote = clone(remote);
    // 清除時間：兩邊有效的 qz 取較大；兩邊都先丟掉清除前的部分再合併
    var vq = function (s) { var q = num(s.qz); return q > 0 && q <= cap ? q : 0; };
    var ql = vq(out), qr = vq(remote), qz = Math.max(ql, qr);
    if (num(out.qz) !== qz) out.qz = qz;
    if (qz) { clearQuiz(out, qz, cap); clearQuiz(remote, qz, cap); if (ql < qz) rebase(out); if (qr < qz) rebase(remote); }

    var us = obj(out.units) || {}, ru = obj(remote.units) || {};
    keys(us).forEach(function (k) { if (!obj(us[k])) delete us[k]; });
    keys(ru).forEach(function (k) { if (obj(ru[k])) us[k] = mergeUnit(us[k], ru[k], cap); });
    if (keys(us).length || 'units' in out) out.units = us;

    var qw = obj(out.qwrong) || {}, rq = obj(remote.qwrong) || {};
    keys(qw).forEach(function (q) { if (!obj(qw[q])) delete qw[q]; });
    keys(rq).forEach(function (q) { if (obj(rq[q])) qw[q] = qw[q] ? lww(qw[q], rq[q], 'ts', 'n', cap) : rq[q]; });
    if (keys(qw).length || 'qwrong' in out) out.qwrong = qw;

    // 每次測驗的紀錄（錯題本「依測驗」）：依 id 聯集，同一次取最後作答時間較新的那份；只留最近作答的 SESS_MAX 次
    var by = Object.create(null), ids = [];
    [out.sessions, remote.sessions].forEach(function (list) {
      if (Array.isArray(list)) list.filter(okSession).forEach(function (s) {
        var l = by[s.id], ts = T(act(s), cap), tl = l && T(act(l), cap);
        if (!l) ids.push(s.id);
        by[s.id] = !l ? s : ts !== tl ? (ts > tl ? s : l) : byJson(s, l);
      });
    });
    if (ids.length > SESS_MAX) { // 留哪 60 次：依最後作答時間，同時間依 id（兩邊合併順序不同也留同一批）
      var keep = Object.create(null);
      ids.slice().sort(function (x, y) { return T(act(by[x]), cap) - T(act(by[y]), cap) || (String(x) < String(y) ? -1 : 1); }).slice(-SESS_MAX).forEach(function (id) { keep[id] = 1; });
      ids = ids.filter(function (id) { return keep[id]; });
    }
    if (ids.length || 'sessions' in out) out.sessions = ids.map(function (id) { return by[id]; });

    // 收藏圖譜（{'圖|視角': {t: 最後一次按的時間, on}}）：逐張取 t 較新的；取消收藏留 on:false，較舊的收藏不會從別台復活。
    // 同一毫秒：收藏贏，再依內容固定順序。不清除（clearQuiz 不碰）
    var fl = obj(out.favs) || {}, fr = obj(remote.favs) || {};
    keys(fl).forEach(function (k) { if (!obj(fl[k])) delete fl[k]; });
    keys(fr).forEach(function (k) {
      var a = fl[k], b = obj(fr[k]); if (!b) return;
      var ta = a ? T(a.t, cap) : -1, tb = T(b.t, cap);
      fl[k] = !a ? b : ta !== tb ? (ta > tb ? a : b) : !a.on !== !b.on ? (a.on ? a : b) : byJson(a, b);
    });
    if (keys(fl).length || 'favs' in out) out.favs = fl;

    // 偏好：只有「每日新單元」與「每天已新學幾個」會上雲
    var lp = obj(out.prefs), rp = obj(remote.prefs);
    if (lp || rp) {
      var p = lp || {}, r = rp || {};
      // 每日新單元：依自己的時間戳 npdTs 取較新的（整份紀錄的 savedAt 每次作答都會變，不能拿來比）。
      // 沒有 npdTs 的舊資料：改過的值（不是預設 20）贏，再取較大值
      var rank = function (x) { var v = num(x.newPerDay); return v > 0 ? [T(x.npdTs, cap), v !== 20 ? 1 : 0, v, num(x.npdTs)] : null; };
      var a = rank(p), b = rank(r), i = 0;
      if (a && b) { while (i < 3 && a[i] === b[i]) i++; if (b[i] > a[i]) a = b; }
      a = a || b;
      if (a) { p.newPerDay = a[2]; if (a[3]) p.npdTs = a[3]; else delete p.npdTs; }
      // 每天已新學幾個要逐天取較大值，否則兩台裝置會各自再排一次當天的新單元
      var li = obj(p.introduced) || {}, ri = obj(r.introduced) || {}, intro = {};
      keys(li).concat(keys(ri)).forEach(function (d) { intro[d] = Math.max(num(li[d]), num(ri[d])); });
      if (keys(intro).length || 'introduced' in p) p.introduced = intro;
      out.prefs = p;
    }
    repair(out, now, cap);
    // 依開始時間排序（修好時間之後才排；同一毫秒維持本機原來的先後，合併結果和本機一樣時才不會誤報有變動）
    if (Array.isArray(out.sessions)) out.sessions.sort(function (x, y) { return num(x.t0) - num(y.t0); });
    return { state: out, changed: !same(out, local) };
  }

  // FSRS v4 的回想率（與 runtime 相同曲線）
  function recall(f, now) {
    if (!f || !(f.stability > 0)) return 0;
    var t = Math.max(0, (now - (+f.lastReview || now)) / DAY);
    return Math.pow(1 + t / (9 * f.stability), -1);
  }

  function set(a) { var o = Object.create(null); (Array.isArray(a) ? a : []).forEach(function (k) { o[k] = 1; }); return o; }
  // 首頁卡片與考試計畫用的摘要：已學、已掌握（回想率 ≥ 90%）、今天到期、上次練習時間。
  // 已學、到期和分母都只算「排得進複習的構造」（可學而且圖上有框，runtime/app.js rvUnits）：測驗答對過但圖上沒有框的構造不算已學，
  // 否則還有構造沒學就顯示「全部都學過了」（b15 N15-03）。scope 可以是：
  //   { keys: [...] }＝單元頁，確切的清單（VR.rvUnits()）；{ total, skip: [...] }＝首頁，見下面的 scope()；數字＝只知道總數（已學數夾在總數以內）
  function summarize(state, scope, now) {
    now = now || Date.now();
    var sc = obj(scope) || { total: scope }, only = Array.isArray(sc.keys) ? set(sc.keys) : null, skip = set(sc.skip), total = only ? sc.keys.length : num(sc.total);
    var units = obj(state && state.units) || {}, learned = 0, mastered = 0, due = 0, last = 0;
    Object.keys(units).forEach(function (k) {
      var f = obj(units[k]) && obj(units[k].fsrs); if (!f) return;
      last = Math.max(last, +f.lastReview || 0);
      if (only ? !only[k] : skip[k]) return;
      learned++;
      if (recall(f, now) >= 0.9) mastered++;
      if (+f.due <= now) due++;
    });
    learned = Math.min(learned, total || learned);
    return { learned: learned, mastered: Math.min(mastered, learned), due: due, last: last, total: total };
  }
  // 首頁的範圍（首頁沒有 data.js）：u＝shared/units.js 的一筆，total＝排得進複習的構造數、noFrame＝可學但圖上沒有框的構造，
  // 都是組裝時用 scripts/unit_merge.py 同一套規則算的。fix＝這台快取的管理員校正（localStorage hub_fix_<id>：{ 圖: marks }）：
  // 校正幫沒有框的構造補了框，單元頁就排得進複習，首頁也算回來（b15 N15-04）
  // shortcut: 校正把某個構造唯一的框拿掉時首頁看不出來（要有 data.js 才知道原本的框），那時首頁的分母會比單元頁多
  function scope(u, fix) {
    var nf = (obj(u) && Array.isArray(u.noFrame) && u.noFrame) || [], f = obj(fix) || {}, has = set();
    Object.keys(f).forEach(function (key) { if (Array.isArray(f[key])) f[key].forEach(function (m) { if (obj(m)) has[m.u] = 1; }); });
    var skip = nf.filter(function (k) { return !has[k]; });
    return { total: num(obj(u) && u.total) + nf.length - skip.length, skip: skip };
  }

  // 有考試日期時的複習計畫：未學的平均分到「考前最後一天」之前學完；考前最後一天只複習、不學新的。
  // 緩衝固定 1 天：緩衝天數若跟著剩下幾天變（例如剩 14 天以上留 3 天），每天重算時緩衝永遠排在明天之後，考前一天還在學新（b3 B3-08）。
  // 已經是考前最後一天（明天就考）卻還沒學完：今天就要把剩下的學完，不能叫人不學（b12 B12-04）；照計畫走的話這天本來就沒有剩下的。
  // 複習量用今天實際到期的數（summarize 的 due），不再用「已學×6%」估計：實際到期數是那個估計的 2–3 倍（B3-16）
  // sum.learned＝今天開始前的已學數（算每天的配額 newPerDay，今天學了幾個配額不變）；sum.unlearned＝此刻還沒學的、sum.intro＝今天已經新學的（都可省略）。
  // 回傳的 unlearned＝此刻還沒學的、todo＝今天還要新學幾個、minutes＝今天還剩的量（分鐘）；needDays＝每天照當天的配額學，幾天學完
  // （還沒學的比可以學的天數少時每天 1 個、不用學到最後一天，b17 F17：145 個、200 天後考不可以說「前 199 天每天新學 1」）。
  // 畫面上「還沒學的 N 個」「今天約幾分鐘」要用這幾個，不可以拿配額當成還沒學的（b15 N15-05、b16 N6）
  function plan(sum, examDate, today) {
    // 只認 YYYY-MM-DD 而且真的有這一天：2026-02-30 會被 Date.parse 當成 3 月 2 日、亂填的字串是 NaN，都當成沒填（不顯示「已經過了」）
    var t = typeof examDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(examDate) ? new Date(examDate + 'T00:00:00') : null;
    if (!t || isNaN(t) || t.getDate() !== +examDate.slice(8)) return null;
    var days = Math.round((+t - today) / DAY);
    if (days === 0) return { today: true, days: 0 };
    if (!(days >= 1)) return { past: true, days: days };
    var buffer = days > 1 ? 1 : 0, learnDays = days - buffer;
    var newLeft = Math.max(0, sum.total - sum.learned), newPerDay = learnDays > 0 ? Math.ceil(newLeft / learnDays) : 0;
    var unlearned = sum.unlearned == null ? newLeft : Math.max(0, +sum.unlearned || 0), todo = Math.min(unlearned, Math.max(0, newPerDay - num(sum.intro)));
    var due = Math.max(0, +sum.due || 0), minutes = Math.round((todo * 45 + due * 12) / 60);
    return { days: days, buffer: buffer, learnDays: learnDays, newPerDay: newPerDay, needDays: Math.min(newLeft, learnDays), unlearned: unlearned, todo: todo, due: due, minutes: minutes, feasible: minutes <= 180 };
  }
  // 與 runtime today()、prefs.introduced 的鍵同格式（月日不補零）
  function dayKey(t) { var d = new Date(t); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
  // 首頁（shared/hub.js）與單元頁（shared/plan.js）共用的「今天的考試計畫」（B3-09：兩邊同一天要算出同一個每日新學量）。
  // 配額用今天開始前的已學數算：今天學了幾個，今天的配額不會跟著變少。scope 見 summarize
  function planToday(state, scope, examDate, now) {
    var sum = summarize(state, scope, now), p = obj(state) && obj(state.prefs), intro = p && obj(p.introduced);
    var today = new Date(now); today.setHours(0, 0, 0, 0);
    sum.unlearned = sum.total - sum.learned;
    sum.intro = Math.min(sum.learned, intro ? num(intro[dayKey(now)]) : 0);
    sum.learned -= sum.intro;
    return plan(sum, examDate, +today);
  }

  var api = { SESS_MAX: SESS_MAX, TOL: TOL, mergeUnit: mergeUnit, mergeState: mergeState, clearQuiz: clearQuiz, clearNow: clearNow, recall: recall, summarize: summarize, scope: scope, plan: plan, planToday: planToday };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else g.HubMerge = api;
})(this);
