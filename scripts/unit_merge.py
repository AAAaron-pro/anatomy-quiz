"""同一構造被拆成兩個單元（別名各開一個）時的合併層，以及「開口／部位」單元跨物種列改指向主構造（scripts/unit_merge.json）。

使用者 2026-12-03：「這兩個不是一樣的嗎，為啥要用別名多開一個單元」（Mesonephric Duct Remnant／Gartner's Duct）、
「這也是，有差嗎」（Orifice of Greater Vestibular Gland 的跨物種列和 Greater Vestibular Gland 重複）。

  merge  {舊 key: 新 key}：舊單元刪掉，圖上的框（hotspot id／cardId 不動，只改 u）、題目 units／rel／target、
         其他單元的關聯、考古重點對應、legacy.cardUnits 全改指新單元；legacy.unitAlias 記舊→新，
         前端（runtime/app.js、shared/fixes.js）據此搬學習紀錄、轉舊網址、轉管理員校正的框。
         合併後的名稱（主名＋括號別名，填空都算對）與內容寫在 exam_style.json units.{新 key}。
  spSee  {單元 key: {"to": 主構造 key, "note": 一句補充}}：拿掉這個單元自己的 content.sp，
         單元頁跨物種改成「見主構造」，大表也不再重複列一次。
  absorb {主單元 key: [子部位 key, ...]}：使用者 2026-12-03「沒必要 head body 什麼的全部做出來吧，甚至這個（吻合）也能是一個單元」。
         只收一般標註（base、非考古）的小部位與「A 與 B」「吻合」「分支」這類連接標籤。子部位留在 units（圖上的字照樣可點、
         看圖指認題的 target 不變），但拿掉 content、記 partOf＝主單元：單元索引、跨物種表、複習卡、學習進度都不再算它；
         它的第一段介紹寫進主單元 content.parts（[子 key, 介紹]），單元頁「部位細節」列出，點圖上的字或舊網址都開主單元並捲到那一列。
         題目 units／rel、考古重點對應、其他單元的關聯改指主單元；前端把子部位的學習紀錄搬到主單元。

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
    ab = {c: p for p, cs in (m.get("absorb") or {}).items() for c in cs}
    for c, p in ab.items():
        assert c in U and p in U, f"[{uid}] unit_merge absorb：{c} 或 {p} 不存在"
        assert p not in ab and c not in mp and p not in mp, f"[{uid}] unit_merge absorb：{c}→{p} 跟其他設定衝突"
        assert c not in (m.get("spSee") or {}), f"[{uid}] unit_merge：{c} 已併入 {p}，spSee 拿掉"
    st = {"merged": 0, "spSee": 0, "absorbed": 0}
    to = lambda k: mp.get(k, k)
    tu = lambda k: ab.get(to(k), to(k))  # 題目、關聯、考古對應：子部位也改指主單元（圖上的框不改）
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
                q[f] = _dedup([tu(k) for k in q[f]])
        if q.get("rel"):
            q["rel"] = [k for k in q["rel"] if k not in (q.get("units") or [])]
            if not q["rel"]:
                q.pop("rel")
        if q.get("target") in mp:
            q["target"] = to(q["target"])
    lg = d.setdefault("legacy", {})
    for c, ks in (lg.get("cardUnits") or {}).items():
        lg["cardUnits"][c] = _dedup([tu(k) for k in ks])
    al = lg.setdefault("unitAlias", {})
    for k in list(al):
        al[k] = to(al[k])
    al.update(mp)
    for it in ((d.get("meta") or {}).get("examSummary") or {}).get("items") or []:
        if it.get("units"):
            it["units"] = _dedup([tu(k) for k in it["units"]])
    for k, u in U.items():
        c = u.get("content") or {}
        if c.get("rel"):
            rel, seen = [], set()
            for r in c["rel"]:
                r = [tu(r[0])] + list(r[1:])
                if r[0] == k or r[0] in seen:
                    continue  # 合併後變成指向自己或重複
                seen.add(r[0])
                rel.append(r)
            c["rel"] = rel
    for c, p in ab.items():  # 子部位：介紹第一段＋一句重點收進主單元，自己只留圖上標籤
        assert U[p].get("content"), f"[{uid}] unit_merge absorb：主單元 {p} 沒有內容"
        cu, pc = U[c], U[p]["content"]
        parts = pc.setdefault("parts", [])
        for k, u in U.items():  # 改指主單元（b12 B12-07）或來源把它列在別的單元 parts：從別處搬過來，介紹跟著走
            op = (u.get("content") or {}).get("parts")
            if k == p or not op or not any(x[0] == c for x in op):
                continue
            moved = next(x for x in op if x[0] == c)
            u["content"]["parts"] = [x for x in op if x[0] != c]
            if not any(x[0] == c for x in parts):
                parts.append(moved)
        cc = cu.pop("content", None)
        if cc:  # 只帶介紹第一段（位置與構成）；子部位自己的「考點」多是推論，不搬，避免把沒根據的句子升格
            old = next((x for x in parts if x[0] == c), None)
            if old is None:
                parts.append([c, (cc.get("intro") or [""])[0]])
            elif not old[1]:
                old[1] = (cc.get("intro") or [""])[0]
            st["absorbed"] += 1
        cu["partOf"] = p
        if c not in [x[0] for x in parts]:
            parts.append([c, ""])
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
    qrefs = {k for q in d.get("quiz") or [] for k in (q.get("units") or []) + (q.get("rel") or [])}
    qrefs |= {r[0] for u in U.values() for r in (u.get("content") or {}).get("rel") or []}
    qrefs |= {k for it in ((d.get("meta") or {}).get("examSummary") or {}).get("items") or [] for k in it.get("units") or []}
    left = [c for c in ab if c in qrefs or U[c].get("content")]
    assert not left, f"[{uid}] unit_merge：併入的子部位還被題目／關聯指到或還有內容 {left}"
    return st


def _study(d: dict) -> tuple[list, list]:
    """可學的構造（有內容、不是 generic、不是背景構造 ref；runtime/app.js 的 STUDY_UNITS）分成（圖上有框的、沒有框的）。
    app.js 的 rvUnits／bestMark：複習卡要指著圖上的框，沒有框的構造排不進複習（b12 B12-03）。"""
    views = {(f, v["id"]): v for f, fig in d.get("figs", {}).items() for v in fig.get("views", [])}

    def framed(k, u):
        return any(m.get("u") == k for a in u.get("apps") or [] for m in views.get((a.get("fig"), a.get("view")), {}).get("marks", []))

    study = [(k, u) for k, u in d["units"].items() if u.get("content") and not u.get("generic") and u.get("tier") != "ref"]
    return [k for k, u in study if framed(k, u)], sorted(k for k, u in study if not framed(k, u))


def study_total(d: dict) -> int:
    """首頁進度與考試計畫的分母＝排得進複習的構造數。assemble.py 組裝時也用這一支；tests/units_total_test.py 檢查兩邊一致。
    管理員校正在網頁上補的框不在 data.js：首頁用 no_frame 的清單對這台快取的校正把它們算回來（shared/merge.js scope，b15 N15-04）"""
    return len(_study(d)[0])


def no_frame(d: dict) -> list:
    """可學但圖上沒有框的構造（shared/units.js 的 noFrame）：測驗答對會留下複習紀錄，但排不進複習，首頁不把它們算成已學（b15 N15-03）"""
    return _study(d)[1]


def sync_total(uid: str, d: dict) -> None:
    """直接改寫 data.js 的腳本（這支、exam_style.py、quiz_units.py）寫完後呼叫：排得進複習的構造變了，首頁進度的範圍（shared/units.js 的 total、noFrame）跟著改。"""
    total, nf = study_total(d), no_frame(d)
    p = ROOT / "shared" / "units.js"
    reg = json.loads(p.read_text(encoding="utf-8").split("=", 1)[1].rstrip().rstrip(";"))
    for u in reg:
        if u["id"] == uid and (u.get("total") != total or u.get("noFrame") != nf):
            print(f"[{uid}] shared/units.js 的 total {u.get('total')} → {total}、noFrame {len(u.get('noFrame') or [])} → {len(nf)} 個（記得跑 python scripts/cache_bust.py）")
            u["total"], u["noFrame"] = total, nf
            p.write_text("window.HUB_UNITS = " + json.dumps(reg, ensure_ascii=False, indent=1) + ";\n", encoding="utf-8")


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
        sync_total(uid, d)
        print(f"[{uid}] 單元合併：本次刪 {st['merged']} 個（設定 {len(conf[uid].get('merge') or {})} 組）、跨物種改指主構造 {st['spSee']} 個、小部位併入主單元 {st['absorbed']} 個")


if __name__ == "__main__":
    main()
