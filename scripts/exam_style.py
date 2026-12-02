"""考古題風格層（使用者 2026-12-02：AI 出的題目太長，要模仿考古題；學習方向貼近考古重點）。

資料在 scripts/exam_style.json，每個單元（repro、avian…）可有：
  short  {題目 id: {"from": 原英文題幹＋選項的指紋, "q": 短題幹, "opts": [短選項，順序與正解不變]}}
         原題改過（指紋對不上）就不套、印出提醒，避免短版和新題意不一致。
  add    新題（考古整理方向、補充投影片）；id 已存在就整題取代，所以可以重複套用。
  units  {單元 key: {"set": {頂層欄位}, "content": {要整個換掉的 content 欄位}, "examAdd": [[tag, 中文, 英文]]}}
  exam   [單元 key]：考古整理考過的構造，標「考古題出現過」（複習排序也會優先）。
另有全域 _summary（考古重點整理拆成的條目，每條有 kw 關鍵字與相關 units）：每一題算出 q.pts＝對應條目 id（最多 2 條），
測驗作答後顯示「考古重點」並可開整份整理；_ptsFix {題目 id: [條目 id]} 人工指定（[] 表示確定沒有對應）。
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

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "scripts" / "exam_style.json"
SIMPLIFIED = re.compile(r"[体阴输肾产发经类图错题练习医兽动鸟猪猫马鸡与这们说时后会对过还没进开关见问记边复颅]")


def sig(q: dict) -> str:
    """英文題幹＋選項的指紋（套短版之前的樣子）。"""
    src = [q["q"], q.get("opts")]
    return hashlib.sha1(json.dumps(src, ensure_ascii=False, separators=(",", ":")).encode("utf-8")).hexdigest()[:12]


def match_points(q: dict, items: list, mod: str) -> list:
    """題目對應到哪幾條考古重點：題幹命中關鍵字 +2、選項命中 +1、單元重疊每個 +1（最多 2）；總分 ≥ 2 才算，取前 2 條。"""
    stem, opts = q["q"].lower(), " ".join(q.get("opts") or []).lower()
    units = set(q.get("units") or [])
    if q["id"].startswith("av_fn_"):  # 禽類「功能配構造」：題幹是功能長句，只看考的那個構造
        return [it["id"] for it in items if it["mod"] == mod and q["units"][0] in it["units"]][:2]
    scored = []
    for i, it in enumerate(items):
        if it["mod"] != mod:
            continue
        kw = re.compile(it["kw"], re.I)
        sc = (2 if kw.search(stem) else 0) + (1 if kw.search(opts) else 0) + min(2, len(units & set(it["units"])))
        if sc >= 2:
            scored.append((-sc, i, it["id"]))
    return [x[2] for x in sorted(scored)[:2]]


def apply_points(uid: str, d: dict, full: dict) -> int:
    sm = full.get("_summary")
    if not sm:
        return 0
    items, fix = sm["items"], full.get("_ptsFix") or {}
    known = {it["id"] for it in items}
    d.setdefault("meta", {})["examSummary"] = {"title": sm["title"], "items": [{k: it[k] for k in ("id", "mod", "sec", "n", "t")} for it in items]}
    n = 0
    for q in d["quiz"]:
        pts = fix[q["id"]] if q["id"] in fix else match_points(q, items, uid)
        assert all(p in known for p in pts), f"[{uid}] exam_style：{q['id']} 指向不存在的考古重點 {pts}"
        q["pts"] = pts
        past = "past_exam" in (q.get("badges") or []) or bool(q.get("examRef"))
        if pts or past:
            q.pop("ext", None)
        else:
            q["ext"] = True  # 延伸題
        n += bool(pts)
    return n


def apply(uid: str, d: dict, conf: dict | None = None) -> dict:
    """回傳統計 {short, stale, add, units, exam, pts}；資料不合規就 AssertionError。"""
    full = (json.loads(SRC.read_text(encoding="utf-8")) if SRC.exists() else {}) if conf is None else conf
    m = full.get(uid) or {}
    st = {"short": 0, "stale": [], "add": 0, "units": 0, "exam": 0, "pts": 0}
    if not m:
        return st
    U = d["units"]
    for k, op in (m.get("units") or {}).items():
        assert k in U, f"[{uid}] exam_style：單元 {k} 不存在"
        U[k].update(op.get("set") or {})
        c = U[k].setdefault("content", {})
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
    short = m.get("short") or {}
    for q in d["quiz"]:
        e = short.get(q["id"])
        if not e:
            continue
        if q["q"] == e["q"] and q.get("opts") == e.get("opts", q.get("opts")):
            st["short"] += 1  # 已套過
            continue
        if sig(q) != e["from"]:
            st["stale"].append(q["id"])
            continue
        if "opts" in e:
            assert q.get("opts") and len(e["opts"]) == len(q["opts"]) == len(set(e["opts"])), f"[{uid}] exam_style：{q['id']} 選項數不對或重複"
            q["opts"] = e["opts"]
        q["q"] = e["q"]
        st["short"] += 1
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
        text = json.dumps(d, ensure_ascii=False, separators=(",", ":"))
        assert not SIMPLIFIED.search(text), f"[{uid}] 有簡體字"
        p.write_text("window.VR_DATA = " + text + ";\n", encoding="utf-8")
        core = [q for q in d["quiz"] if not q.get("ext")]
        print(f"[{uid}] 短版 {st['short']}、新題 {st['add']}、單元更新 {st['units']}、新標考古 {st['exam']}、對到考古重點 {st['pts']}/{len(d['quiz'])} 題、沒套 {len(st['stale'])}；"
              f"測驗預設 {len(core)} 題（考古重點 {sum(bool(q.get('pts')) for q in core)}、考古卷原題 {sum(not q.get('pts') for q in core)}），延伸題 {len(d['quiz']) - len(core)}")


if __name__ == "__main__":
    main()
