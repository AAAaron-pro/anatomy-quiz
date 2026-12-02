"""考古題風格層的格式合約：python tests/exam_style_test.py
套到目前組好的 <unit>/data.js 的複本上檢查（不寫檔）：
- 每個短版都對得上原題（沒有 stale）、選項數與正解位置不變
- 題幹夠短（考古題式）：單選題幹 ≤ 110 字元、選項 ≤ 70 字元；填空、簡答題幹 ≤ 140 字元
- 選項字串、填空答案不得出現在題幹；單選 4 個不重複選項
- 新題 units 存在、sa 有 keyConcepts、沒有簡體字
"""
import copy
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import exam_style as X  # noqa: E402

errs = []
conf = json.loads(X.SRC.read_text(encoding="utf-8"))
for uid, m in conf.items():
    if uid.startswith("_"):
        continue
    s = (ROOT / uid / "data.js").read_text(encoding="utf-8")
    d0 = json.loads(s[s.index("{"): s.rindex("}") + 1])
    d = copy.deepcopy(d0)
    st = X.apply(uid, d)
    again = X.apply(uid, d)  # 可重複套用
    e = lambda qid, msg: errs.append(f"{uid} {qid}: {msg}")  # noqa: E731
    if st["stale"]:
        e("-", f"{len(st['stale'])} 題短版對不上原題：{st['stale'][:5]}")
    if again["stale"] or [q["id"] for q in d["quiz"]] != [q["id"] for q in copy.deepcopy(d)["quiz"]]:
        e("-", "重複套用結果不同")
    before = {q["id"]: q for q in d0["quiz"]}
    touched = set(m.get("short") or {}) | {q["id"] for q in m.get("add") or []}
    for q in d["quiz"]:
        if q["id"] not in touched:
            continue
        old = before.get(q["id"])
        if old and old.get("opts") is not None and (len(old["opts"]) != len(q["opts"]) or old["ans"] != q["ans"]):
            e(q["id"], "選項數或正解位置變了")
        lim = 110 if q["type"] == "mc" else 140
        if len(q["q"]) > lim:
            e(q["id"], f"題幹 {len(q['q'])} 字元，超過 {lim}")
        stem = q["q"].lower()
        if q["type"] == "mc":
            if len(q["opts"]) != 4 or len({o.strip().lower() for o in q["opts"]}) != 4:
                e(q["id"], "單選要 4 個不重複選項")
            if q["ans"] not in (0, 1, 2, 3):
                e(q["id"], "ans 要 0–3")
            for i, o in enumerate(q["opts"]):
                if len(o) > 70 and "→" not in o:
                    e(q["id"], f"選項 {'ABCD'[i]} 太長（{len(o)}）")
                if len(o.strip()) > 3 and o.strip().lower() in stem:
                    e(q["id"], f"選項 {'ABCD'[i]} 出現在題幹")
        if q["type"] == "cloze":
            for t in q.get("clozeAccept") or [q["clozeAns"]]:
                if len(t) > 3 and t.lower() in stem:
                    e(q["id"], f"填空答案「{t}」出現在題幹")
        if q["type"] == "sa" and not (q.get("keyConcepts") and len(q["keyConcepts"]) >= 2):
            e(q["id"], "簡答要 ≥2 個 keyConcepts")
        if not all(k in d["units"] for k in q.get("units") or []):
            e(q["id"], "units 不存在")
        if X.SIMPLIFIED.search(json.dumps(q, ensure_ascii=False)):
            e(q["id"], "有簡體字")
    n = len(m.get("short") or {})
    lens = sorted(len(q["q"]) for q in d["quiz"] if q["id"] in (m.get("short") or {}))
    print(f"[{uid}] 短版 {n} 題（題幹中位數 {lens[len(lens) // 2] if lens else 0} 字元）、新題 {len(m.get('add') or [])}、單元更新 {len(m.get('units') or {})}、考古構造 {len(m.get('exam') or [])}")
if errs:
    print(f"FAIL {len(errs)}\n- " + "\n- ".join(errs))
    sys.exit(1)
print("OK")
