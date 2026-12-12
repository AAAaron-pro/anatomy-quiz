"""考古題風格層（使用者 2026-12-02：AI 出的題目太長，要模仿考古題；學習方向貼近考古重點）。

資料在 scripts/exam_style.json，每個單元（repro、avian…）可有：
  short  {題目 id: {"from": 原英文題幹＋選項的指紋, "q": 短題幹, "opts": [短選項，順序與正解不變]}}
         原題改過（指紋對不上）就不套、印出提醒，避免短版和新題意不一致。
  add    新題（考古整理方向、補充投影片）；id 已存在就整題取代，所以可以重複套用。
  drop   [題目 id]：之前加過、後來拿掉的題。
  explainFix {題目 id: {explain, explainZh}}：改寫詳解。
  fnfix  {題目 id: {from: 指紋, opts, q?, also?}}：功能→構造題換成會混淆的干擾項（答案位置不變），必要時改題幹；
         題幹不能出現只有正解才有的字根（例 Eyelid…→Upper eyelid，b6 D13；檢查在 tests/exam_style_test.py）。also＝前一版套用後的指紋。
  units  {單元 key: {"set": {頂層欄位}, "content": {要整個換掉的 content 欄位}, "examAdd": [[tag, 中文, 英文]]}}
  exam   [單元 key]：考古整理考過的構造，標「考古題出現過」（複習排序也會優先）。
另有全域 _summary（考古重點整理拆成的條目）與 _ptsFix {題目 id: [條目 id]}：q.pts 只認 _ptsFix 裡人工確認過的對應，沒寫的題目＝沒有對應。
（2026-12-02 使用者：關鍵字自動配對會配到無關的題，例如睪丸囊的題配到「副睪功能」，所以改成全部人工指定。）
測驗作答後顯示「考古重點」並可開整份整理。新題一定要在 _ptsFix 寫上對應的條目，否則會變成延伸題。
對不到考古重點、也不是考古卷原題的題目標 q.ext＝延伸題：測驗預設不出，按「延伸題」才刷（使用者 2026-12-02：九成題目要對應考古）。

組裝時 assemble.py 在題目英譯之後呼叫 apply()；也可以直接套到已組好的資料：
  python scripts/exam_style.py [--only repro,avian]
"""
from __future__ import annotations

import hashlib
import json
import re
import sys
from pathlib import Path

import unit_merge
import zh_terms

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "scripts" / "exam_style.json"
SIMPLIFIED = re.compile(r"[体阴输肾产发经类图错题练习医兽动鸟猪猫马鸡与这们说时后会对过还没进开关见问记边复颅]")


def sig(q: dict) -> str:
    """英文題幹＋選項的指紋（套短版之前的樣子）。"""
    src = [q["q"], q.get("opts")]
    return hashlib.sha1(json.dumps(src, ensure_ascii=False, separators=(",", ":")).encode("utf-8")).hexdigest()[:12]


def apply_points(uid: str, d: dict, full: dict) -> int:
    sm = full.get("_summary")
    if not sm:
        return 0
    items, fix = sm["items"], full.get("_ptsFix") or {}
    if not any(it["mod"] == uid for it in items):
        return 0  # 這個單元沒有考古整理（例：神經只套題幹改寫），不分延伸題
    known = {it["id"] for it in items}
    d.setdefault("meta", {})["examSummary"] = {"title": sm["title"], "items": [dict({k: it[k] for k in ("id", "mod", "sec", "n", "t")}, **({"units": [k for k in it["units"] if k in d["units"]]} if it["mod"] == uid and it.get("units") else {})) for it in items]}  # units：跨物種大表標「考古」列用（條目拆分時人工列的構造）
    n = 0
    for q in d["quiz"]:
        pts = fix.get(q["id"]) or []
        assert all(p in known for p in pts), f"[{uid}] exam_style：{q['id']} 指向不存在的考古重點 {pts}"
        q["pts"] = pts
        past = "past_exam" in (q.get("badges") or []) or bool(q.get("examRef"))
        if pts or past:
            q.pop("ext", None)
        else:
            q["ext"] = True  # 延伸題
        # 出題權重（使用者 12-03：考古卷與考古重點是考試最重要的，要多出）：考古卷原題 3、對到考古重點 2、其他 1
        # 考古卷原題＝examRef 年份開頭，或「Recalled past exam」（學長姐回憶的考古原題，沒有年份；b6 W2，使用者 12-10 決定也算原題）
        orig = bool(re.match(r"\d{4} |Recalled past exam", q.get("examRef") or ""))
        w = 3 if orig else 2 if pts else 1
        if w > 1:
            q["w"] = w
        else:
            q.pop("w", None)
        n += bool(pts)
    return n


def _nm(s: str) -> str:
    s = s.lower().replace("’", "'").replace("–", "-")
    s = re.sub(r"\(.*?\)", "", s)
    s = re.sub(r"^the\s+", "", s.strip())
    s = re.sub(r"[^a-z0-9' -]+", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def link_rel(d: dict) -> int:
    """選項／填空答案若是單元名稱、又不在 q.units，就放進 q.rel：詳解顯示「選項」連結、可給筆記用；
    q.units 不動（答對答錯只記在 q.units，不讓干擾選項被記成弱點）。"""
    ix: dict = {}
    for k, u in d["units"].items():
        names = [u["en"], k.replace("-", " ")]
        m = re.search(r"\(([^)]+)\)", u["en"])
        if m:
            names += re.split(r"[,/;]", m.group(1))
        for nm in names:
            n = _nm(nm)
            if not n:
                continue
            for f in {n, n[:-1] if n.endswith("s") and len(n) > 4 else n + "s"}:
                ix.setdefault(f, k)

    def hit(t):
        return ix.get(_nm(str(t).replace(" a.", " artery").replace(" m.", " muscle").replace(" v.", " vein")))

    n = 0
    for q in d["quiz"]:
        units, rel = q.get("units") or [], []
        cand = q["opts"] if q["type"] == "mc" else [q.get("clozeAns") or ""] if q["type"] == "cloze" else []
        for o in cand:
            k = hit(o)
            if k and k not in units and k not in rel:
                rel.append(k)
        n += bool(rel)
        if rel:
            q["rel"] = rel
        else:
            q.pop("rel", None)
    return n


def _short(uid: str, d: dict, m: dict, st: dict) -> None:
    """套 short（短題幹／換干擾項）與 explainFix。"""
    short = m.get("short") or {}
    for q in d["quiz"]:
        e = short.get(q["id"])
        if not e:
            continue
        if q["q"] == e["q"] and q.get("opts") == e.get("opts", q.get("opts")):
            st["short"] += 1  # 已套過
            continue
        if sig(q) != e["from"] and sig(q) not in (e.get("also") or []):  # also＝之前短版的指紋（短版再改寫時用）
            st["stale"].append(q["id"])
            continue
        if "opts" in e:
            assert q.get("opts") and len(e["opts"]) == len(q["opts"]) == len(set(e["opts"])), f"[{uid}] exam_style：{q['id']} 選項數不對或重複"
            q["opts"] = e["opts"]
        q["q"] = e["q"]
        st["short"] += 1
    for q in d["quiz"]:  # 詳解補充（使用者看不懂的選項等），例：2021 Q19 的 Gut
        q.update((m.get("explainFix") or {}).get(q["id"]) or {})


def apply(uid: str, d: dict, conf: dict | None = None) -> dict:
    """回傳統計 {short, stale, add, units, exam, pts}；資料不合規就 AssertionError。"""
    full = (json.loads(SRC.read_text(encoding="utf-8")) if SRC.exists() else {}) if conf is None else conf
    m = full.get(uid) or {}
    st = {"short": 0, "stale": [], "add": 0, "units": 0, "exam": 0, "pts": 0}
    if not m:
        return st
    if m.get("textOnly"):  # 神經、肌肉：題庫來源在 repo 外、沒有 _ptsFix，只改題目文字；不跑考古重點對應與 link_rel（否則全部題目會被改成延伸題、加 q.rel）
        _short(uid, d, m, st)
        return st
    U = d["units"]
    for k, op in (m.get("units") or {}).items():
        assert k in U, f"[{uid}] exam_style：單元 {k} 不存在"
        U[k].update(op.get("set") or {})
        if not (op.get("content") or op.get("examAdd")):
            st["units"] += 1
            continue  # 只改名稱等欄位（有些單元沒有 content）
        c = U[k].get("content") or {}
        U[k]["content"] = c
        c.update(op.get("content") or {})
        for tag, zh, en in op.get("examAdd") or []:
            if not any(x[1] == zh for x in c.get("exam", [])):
                n = len(c.setdefault("exam", []))
                c["exam"].append([tag, zh])
                ee = c.setdefault("examEn", [])
                ee += [None] * (n - len(ee))
                ee.append(en)
        st["units"] += 1
    for k in m.get("exam") or []:
        assert k in U, f"[{uid}] exam_style：考古構造 {k} 不存在"
        if not U[k].get("exam"):
            U[k]["exam"] = True
            st["exam"] += 1
    if m.get("keyNeedsExam"):  # 使用者 12-03：考古都沒出現過的醒目標示降成重要單字
        d.setdefault("meta", {})["keyNeedsExam"] = True  # 前端分級說明跟著改
        for k, u in U.items():
            if u.get("tier") == "key" and not u.get("exam"):
                u["tier"], u["tierKey"] = "note", True  # tierKey：講義原本是醒目，之後補標考古會升回來
                st["demote"] = st.get("demote", 0) + 1
            elif u.get("tierKey") and u.get("exam"):
                u["tier"] = "key"
                u.pop("tierKey")
    _short(uid, d, m, st)
    for q in d["quiz"]:  # 功能→構造題的選項與題幹（干擾項改成真的會混淆的構造）；原題改過就不套
        e = (m.get("fnfix") or {}).get(q["id"])
        if not e or (q["opts"] == e["opts"] and q["q"] == e.get("q", q["q"])):
            continue
        if q["opts"] != e["opts"] and sig(q) != e["from"] and sig(q) not in (e.get("also") or []):  # 選項已換過（只差題幹）就直接改題幹；also＝之前版本套用後的指紋（改寫已套過的題時用）
            st["stale"].append(q["id"])
            continue
        assert len(e["opts"]) == len(q["opts"]) == len(set(e["opts"])), f"[{uid}] exam_style：{q['id']} fnfix 選項不對"
        q["opts"], q["q"] = e["opts"], e.get("q", q["q"])
        st["fn"] = st.get("fn", 0) + 1
    drop = set(m.get("drop") or [])  # 之前加過、後來拿掉的題（直接套到已組好的 data.js 時要刪）
    d["quiz"] = [q for q in d["quiz"] if q["id"] not in drop]
    ids = {q["id"]: i for i, q in enumerate(d["quiz"])}
    for nq in m.get("add") or []:
        assert all(k in U for k in nq["units"]), f"[{uid}] exam_style：{nq['id']} 的 units 不存在"
        nq = dict(nq, sex=nq.get("sex") or U[nq["units"][0]].get("sex"))
        if nq["id"] in ids:
            d["quiz"][ids[nq["id"]]] = nq
        else:
            d["quiz"].append(nq)
        st["add"] += 1
    st["pts"] = apply_points(uid, d, full)
    st["rel"] = link_rel(d)
    if st["stale"]:
        print(f"[{uid}] 題目短版有 {len(st['stale'])} 題原題已改，沒套（請更新 scripts/exam_style.json）：", st["stale"][:8])
    return st


def main() -> None:
    only = sys.argv[sys.argv.index("--only") + 1].split(",") if "--only" in sys.argv else None
    for uid in json.loads(SRC.read_text(encoding="utf-8")):
        if uid.startswith("_") or (only and uid not in only):
            continue
        p = ROOT / uid / "data.js"
        s = p.read_text(encoding="utf-8")
        d = json.loads(s[s.index("{"): s.rindex("}") + 1])
        st = apply(uid, d)
        unit_merge.apply(uid, d)  # 直接套到組好的檔時，把設定裡還寫舊 key 的地方轉到合併後的單元
        zh_terms.apply(d)  # 設定裡新寫的中文也換成台灣用語（同 assemble.py 最後一步）
        text = json.dumps(d, ensure_ascii=False, separators=(",", ":"))
        assert not SIMPLIFIED.search(text), f"[{uid}] 有簡體字"
        assert not zh_terms.find(d), f"[{uid}] 有大陸用語：{zh_terms.find(d)}"
        p.write_text("window.VR_DATA = " + text + ";\n", encoding="utf-8")
        unit_merge.sync_total(uid, d)
        core = [q for q in d["quiz"] if not q.get("ext")]
        print(f"[{uid}] 短版 {st['short']}、新題 {st['add']}、單元更新 {st['units']}、新標考古 {st['exam']}、對到考古重點 {st['pts']}/{len(d['quiz'])} 題、沒套 {len(st['stale'])}；"
              f"測驗預設 {len(core)} 題（考古重點 {sum(bool(q.get('pts')) for q in core)}、考古卷原題 {sum(not q.get('pts') for q in core)}），延伸題 {len(d['quiz']) - len(core)}")


if __name__ == "__main__":
    main()
