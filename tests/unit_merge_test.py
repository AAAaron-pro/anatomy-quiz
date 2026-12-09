"""單元合併層的合約：python3 tests/unit_merge_test.py
- 組好的 data.js 已經沒有被合併掉的舊單元，也沒有任何框、題目、關聯、考古重點還指到舊 key
- legacy.unitAlias 有舊→新（前端靠它搬學習紀錄、轉舊網址與管理員校正）
- 合併後的單元英文名括號裡有舊名（填空、指認都算對）
- spSee 的單元沒有自己的 sp、指到的主構造有 sp
- absorb 的小部位：沒有 content、partOf 指主單元，主單元 content.parts 有它且有介紹；題目／關聯不再指到它，但圖上的框還在（apps 本來就空的除外）
- 再套一次結果不變（可重複套用）
"""
import copy
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import unit_merge  # noqa: E402

conf = json.loads((ROOT / "scripts" / "unit_merge.json").read_text(encoding="utf-8"))
errs = []
for uid, m in conf.items():
    if uid.startswith("_"):
        continue
    s = (ROOT / uid / "data.js").read_text(encoding="utf-8")
    d = json.loads(s[s.index("{"): s.rindex("}") + 1])
    U = d["units"]
    al = d["legacy"]["unitAlias"]
    for old, new in (m.get("merge") or {}).items():
        if old in U:
            errs.append(f"[{uid}] 舊單元 {old} 還在")
        if al.get(old) != new:
            errs.append(f"[{uid}] unitAlias 缺 {old}→{new}")
        sg = lambda k: [w[:-3] + "y" if w.endswith("ies") else w.rstrip("s") for w in k.split("-")]
        if U[new].get("content") and sg(old) != sg(new) and "(" not in U[new]["en"]:
            errs.append(f"[{uid}] {new} 的英文名沒有括號別名")
    for k, op in (m.get("spSee") or {}).items():
        c = U[k]["content"]
        if "sp" in c or c.get("spSee", [None])[0] != op["to"] or not U[op["to"]]["content"].get("sp"):
            errs.append(f"[{uid}] spSee {k}→{op['to']} 沒套好")
    marked = {mk["u"] for f in d["figs"].values() for v in f["views"] for mk in v.get("marks", [])}
    for p, cs in (m.get("absorb") or {}).items():
        parts = {x[0]: x[1] for x in U[p]["content"].get("parts") or []}
        for c in cs:
            if U[c].get("content") or U[c].get("partOf") != p or not parts.get(c):
                errs.append(f"[{uid}] absorb {c}→{p} 沒套好")
            if c not in marked and U[c].get("apps"):  # apps 空＝講義圖上本來就沒標（例：肌肉 鎖骨劃、角舌骨），只靠 partOf 讓網址／索引導到主單元
                errs.append(f"[{uid}] absorb {c} 圖上的框不見了")
    d2 = copy.deepcopy(d)
    unit_merge.apply(uid, d2, conf)  # 內含「不得再指到舊 key」的檢查
    if d2 != d:
        errs.append(f"[{uid}] 再套一次結果不同（data.js 不是最新，請跑 python scripts/unit_merge.py）")

# b12 B12-07：外旋神經核歸外旋神經、小腦活樹（小腦白質）歸小腦；舊主單元的「部位細節」不能還留著它們
s = (ROOT / "neuro" / "data.js").read_text(encoding="utf-8")
U = json.loads(s[s.index("{"): s.rindex("}") + 1])["units"]
for c, p, wrong in (("abducent-nucleus", "abducent-nerve", "facial-nucleus"), ("arbor-vitae", "cerebellum", "cerebellar-cortex")):
    if U[c].get("partOf") != p:
        errs.append(f"[neuro] {c} 應併入 {p}，實際 {U[c].get('partOf')}")
    holders = [k for k, u in U.items() if any(x[0] == c for x in (u.get("content") or {}).get("parts") or [])]
    if holders != [p]:
        errs.append(f"[neuro] {c} 應只列在 {p} 的部位細節，實際 {holders}")
    if any(x[0] == c for x in U[wrong]["content"].get("parts") or []):
        errs.append(f"[neuro] {wrong} 還列著 {c}")

# 改指主單元：子部位已併進 A、設定改成 B，再套一次要把 parts 那列（含介紹）搬到 B
fx = {"units": {"a": {"content": {"intro": ["A"], "parts": [["c", "C intro"]]}}, "b": {"content": {"intro": ["B"]}},
                "c": {"partOf": "a"}}, "figs": {}, "quiz": []}
unit_merge.apply("fx", fx, {"fx": {"absorb": {"b": ["c"]}}})
if fx["units"]["c"]["partOf"] != "b" or fx["units"]["b"]["content"]["parts"] != [["c", "C intro"]] or fx["units"]["a"]["content"]["parts"]:
    errs.append(f"改指主單元沒有搬 parts：{fx['units']}")
print("\n".join(errs) or "OK")
sys.exit(1 if errs else 0)
