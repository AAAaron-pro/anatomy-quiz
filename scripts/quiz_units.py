"""題目↔構造單元的人工校正層（scripts/quiz_units.json）。

assemble.py 在 exam_style 之前呼叫 apply()（考古重點對應會用到 units）；
來源資料不在手邊時，也可直接改組好的檔：python scripts/quiz_units.py [--only repro]，
之後再跑 python scripts/exam_style.py --only repro 重算考古重點對應。
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import unit_merge

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "scripts" / "quiz_units.json"


def apply(uid: str, d: dict, conf: dict | None = None) -> int:
    """依校正層改寫 q.units，回傳改了幾題；題目或單元不存在就 AssertionError。"""
    conf = (json.loads(SRC.read_text(encoding="utf-8")) if SRC.exists() else {}) if conf is None else conf
    fix = conf.get(uid) or {}
    qs = {q["id"]: q for q in d["quiz"]}
    n = 0
    for qid, units in fix.items():
        assert qid in qs, f"[{uid}] quiz_units：找不到題目 {qid}"
        assert units and len(units) == len(set(units)) <= 4, f"[{uid}] quiz_units：{qid} 的 units 要 1–4 個且不重複"
        bad = [k for k in units if k not in d["units"] or not d["units"][k].get("content")]
        assert not bad, f"[{uid}] quiz_units：{qid} 的單元不存在或沒有內容 {bad}"
        if qs[qid].get("units") != units:
            qs[qid]["units"] = list(units)
            n += 1
    return n


def main() -> None:
    conf = json.loads(SRC.read_text(encoding="utf-8"))
    only = sys.argv[sys.argv.index("--only") + 1].split(",") if "--only" in sys.argv else None
    for uid in conf:
        if uid.startswith("_") or (only and uid not in only):
            continue
        p = ROOT / uid / "data.js"
        s = p.read_text(encoding="utf-8")
        d = json.loads(s[s.index("{"): s.rindex("}") + 1])
        n = apply(uid, d, conf)
        unit_merge.apply(uid, d)  # 直接套到組好的檔時，把設定裡還寫舊 key 的地方轉到合併後的單元
        p.write_text("window.VR_DATA = " + json.dumps(d, ensure_ascii=False, separators=(",", ":")) + ";\n", encoding="utf-8")
        unit_merge.sync_total(uid, d)
        print(f"[{uid}] 題目單元校正：改了 {n} 題（校正層共 {len(conf[uid])} 題）")


if __name__ == "__main__":
    main()
