"""考古題風格層（使用者 2026-12-02：AI 出的題目太長，要模仿考古題；學習方向貼近考古重點）。

資料在 scripts/exam_style.json，每個單元（repro、avian…）可有：
  short  {題目 id: {"from": 原英文題幹＋選項的指紋, "q": 短題幹, "opts": [短選項，順序與正解不變]}}
         原題改過（指紋對不上）就不套、印出提醒，避免短版和新題意不一致。
  add    新題（考古整理方向、補充投影片）；id 已存在就整題取代，所以可以重複套用。
  units  {單元 key: {"set": {頂層欄位}, "content": {要整個換掉的 content 欄位}, "examAdd": [[tag, 中文, 英文]]}}
  exam   [單元 key]：考古整理考過的構造，標「考古題出現過」（複習排序也會優先）。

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


def load(uid: str) -> dict:
    return (json.loads(SRC.read_text(encoding="utf-8")).get(uid) or {}) if SRC.exists() else {}


def apply(uid: str, d: dict, conf: dict | None = None) -> dict:
    """回傳統計 {short, stale, add, units, exam}；資料不合規就 AssertionError。"""
    m = load(uid) if conf is None else conf
    st = {"short": 0, "stale": [], "add": 0, "units": 0, "exam": 0}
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
        print(f"[{uid}] 短版 {st['short']}、新題 {st['add']}、單元更新 {st['units']}、新標考古 {st['exam']}、沒套 {len(st['stale'])}")


if __name__ == "__main__":
    main()
