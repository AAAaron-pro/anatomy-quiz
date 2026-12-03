"""同一構造被拆成兩個單元（別名各開一個）時的合併層，以及「開口／部位」單元跨物種列改指向主構造（scripts/unit_merge.json）。

使用者 2026-12-03：「這兩個不是一樣的嗎，為啥要用別名多開一個單元」（Mesonephric Duct Remnant／Gartner's Duct）、
「這也是，有差嗎」（Orifice of Greater Vestibular Gland 的跨物種列和 Greater Vestibular Gland 重複）。

  merge  {舊 key: 新 key}：舊單元刪掉，圖上的框（hotspot id／cardId 不動，只改 u）、題目 units／rel／target、
         其他單元的關聯、考古重點對應、legacy.cardUnits 全改指新單元；legacy.unitAlias 記舊→新，
         前端（runtime/app.js、shared/fixes.js）據此搬學習紀錄、轉舊網址、轉管理員校正的框。
         合併後的名稱（主名＋括號別名，填空都算對）與內容寫在 exam_style.json units.{新 key}。
  spSee  {單元 key: {"to": 主構造 key, "note": 一句補充}}：拿掉這個單元自己的 content.sp，
         單元頁跨物種改成「見主構造」，大表也不再重複列一次。

assemble.py 在 exam_style 之後最後呼叫 apply()；直接改已組好的檔：python scripts/unit_merge.py [--only repro]
（exam_style.py、quiz_units.py 直接套用時也會在最後呼叫，避免舊 key 被加回來）。
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "scripts" / "unit_merge.json"
RANK = {"key": 0, "note": 1, "base": 2, "ref": 3}


def _iou(a, b) -> float:
    ix = max(0, min(a[0] + a[2], b[0] + b[2]) - max(a[0], b[0]))
    iy = max(0, min(a[1] + a[3], b[1] + b[3]) - max(a[1], b[1]))
    i = ix * iy
    return i / (a[2] * a[3] + b[2] * b[3] - i) if i else 0.0


def _dedup(xs: list) -> list:
    out = []
    for x in xs:
        if x not in out:
            out.append(x)
    return out


def apply(uid: str, d: dict, conf: dict | None = None) -> dict:
    """回傳 {merged, spSee}；設定指到不存在的單元就 AssertionError。可重複套用。"""
    conf = (json.loads(SRC.read_text(encoding="utf-8")) if SRC.exists() else {}) if conf is None else conf
    m = conf.get(uid) or {}
    U = d["units"]
    mp = dict(m.get("merge") or {})
    for old, new in mp.items():
        assert new in U, f"[{uid}] unit_merge：合併目標 {new} 不存在"
        assert old not in mp.values(), f"[{uid}] unit_merge：{old} 不能同時是來源和目標"
    st = {"merged": 0, "spSee": 0}
    to = lambda k: mp.get(k, k)
    for old, new in mp.items():
        if old in U:  # 第一次套：合併頂層屬性（分級取較高、考古旗標取或、出現的圖取聯集）
            a, b = U.pop(old), U[new]
            if RANK.get(a.get("tier"), 9) < RANK.get(b.get("tier"), 9):
                b["tier"] = a["tier"]
            b["exam"] = bool(b.get("exam") or a.get("exam"))
            if a.get("tierKey"):
                b["tierKey"] = True
            b["apps"] = _dedup((b.get("apps") or []) + (a.get("apps") or []))
            st["merged"] += 1
    for fig in d["figs"].values():
        for v in fig["views"]:
            keep = []
            for mk in v.get("marks", []):
                if mk.get("u") in mp:
                    mk["u"] = to(mk["u"])
                    if any(o["u"] == mk["u"] and o.get("box") and mk.get("box") and _iou(o["box"], mk["box"]) > 0.6 for o in keep):
                        continue  # 兩個框其實框同一個標籤：留一個
                keep.append(mk)
            v["marks"] = keep
    for q in d.get("quiz") or []:
        for f in ("units", "rel"):
            if q.get(f):
                q[f] = _dedup([to(k) for k in q[f]])
        if q.get("rel"):
            q["rel"] = [k for k in q["rel"] if k not in (q.get("units") or [])]
            if not q["rel"]:
                q.pop("rel")
        if q.get("target") in mp:
            q["target"] = to(q["target"])
    lg = d.setdefault("legacy", {})
    for c, ks in (lg.get("cardUnits") or {}).items():
        lg["cardUnits"][c] = _dedup([to(k) for k in ks])
    al = lg.setdefault("unitAlias", {})
    for k in list(al):
        al[k] = to(al[k])
    al.update(mp)
    for it in ((d.get("meta") or {}).get("examSummary") or {}).get("items") or []:
        if it.get("units"):
            it["units"] = _dedup([to(k) for k in it["units"]])
    for k, u in U.items():
        c = u.get("content") or {}
        if c.get("rel"):
            rel, seen = [], set()
            for r in c["rel"]:
                r = [to(r[0])] + list(r[1:])
                if r[0] == k or r[0] in seen:
                    continue  # 合併後變成指向自己或重複
                seen.add(r[0])
                rel.append(r)
            c["rel"] = rel
    for k, op in (m.get("spSee") or {}).items():
        assert k in U and op["to"] in U, f"[{uid}] unit_merge spSee：{k} 或 {op['to']} 不存在"
        c = U[k].get("content")
        assert c, f"[{uid}] unit_merge spSee：{k} 沒有內容"
        c.pop("sp", None)
        c["spSee"] = [op["to"], op.get("note", "")]
        st["spSee"] += 1
    refs = {mk["u"] for f in d["figs"].values() for v in f["views"] for mk in v.get("marks", [])}
    refs |= {k for q in d.get("quiz") or [] for k in (q.get("units") or []) + (q.get("rel") or []) + [q.get("target")]}
    refs |= {r[0] for u in U.values() for r in (u.get("content") or {}).get("rel") or []}
    left = [old for old in mp if old in refs or old in U]
    assert not left, f"[{uid}] unit_merge：合併後還有地方指到舊單元 {left}"
    return st


def main() -> None:
    conf = json.loads(SRC.read_text(encoding="utf-8"))
    only = sys.argv[sys.argv.index("--only") + 1].split(",") if "--only" in sys.argv else None
    for uid in conf:
        if uid.startswith("_") or (only and uid not in only):
            continue
        p = ROOT / uid / "data.js"
        s = p.read_text(encoding="utf-8")
        d = json.loads(s[s.index("{"): s.rindex("}") + 1])
        st = apply(uid, d, conf)
        p.write_text("window.VR_DATA = " + json.dumps(d, ensure_ascii=False, separators=(",", ":")) + ";\n", encoding="utf-8")
        print(f"[{uid}] 單元合併：本次刪 {st['merged']} 個（設定 {len(conf[uid].get('merge') or {})} 組）、跨物種改指主構造 {st['spSee']} 個")


if __name__ == "__main__":
    main()
