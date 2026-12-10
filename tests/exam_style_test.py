"""考古題風格層的格式合約：python tests/exam_style_test.py
套到目前組好的 <unit>/data.js 的複本上檢查（不寫檔）：
- 每個短版都對得上原題（沒有 stale）、選項數與正解位置不變
- 題幹夠短（考古題式）：單選題幹 ≤ 110 字元、選項 ≤ 70 字元；填空、簡答題幹 ≤ 140 字元
- 選項字串、填空答案不得出現在題幹；單選 4 個不重複選項
- 新題 units 存在、sa 有 keyConcepts、沒有簡體字
- fnfix（功能→構造題）：正解位置不變；短版、新題、fnfix 的單選題幹都不能和正解共用「其他選項都沒有」的 6 字母字段（b6 D13／leak2 字根洩題，算法同 redteam leak2.js）；fnfix 也照上面的題幹長度與選項不入題幹
"""
import copy
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import exam_style as X  # noqa: E402

STOP = set("which,where,whose,these,those,their,there,about,after,before,between,nerve,muscle,artery,arteries,structure,called,following,found,forms,form,gland,bone,region,cells,other,above,below,usually,mainly,during,within,through,major,minor,first,second,third,layer,fiber,fibers,nucleus,nuclei,tract,ligament,species,animal,animals,birds,avian,system,organ,organs,part,parts,type,types,lateral,medial,dorsal,ventral,cranial,caudal,rostral,external,internal,superficial,right,left,supplies,supply,carries,carry,contains,contain,passes,opening,vein,veins,vessel,vessels,female,male,domestic,common,space,canal,cavity,surface,process,foramen".split(","))


def segs(t: str) -> set:
    """6 字母字段（字根比對用；常見解剖方位詞不算）。"""
    return {w[i:i + 6] for w in re.findall(r"[a-z]{6,}", t.lower()) if w not in STOP for i in range(len(w) - 5)}


def leak(q: dict) -> list:
    """題幹與正解共用、其他選項都沒有的字段＝不懂也能選。"""
    stem, ans = segs(re.sub(r"^\[[^\]]*\]\s*", "", q["q"])), q["opts"][q["ans"]]
    others = set().union(*(segs(o) for i, o in enumerate(q["opts"]) if i != q["ans"]))
    return sorted(r for r in segs(ans) if r in stem and r not in others)


assert leak({"q": "Eyelid that closes mainly during sleep?", "opts": ["Upper eyelid", "Harderian gland", "Conjunctiva", "Scleral ossicle"], "ans": 0}) == ["eyelid"]
assert leak({"q": "Eyelid that closes mainly during sleep?", "opts": ["Upper eyelid", "Lower eyelid", "Nictitating membrane", "Harderian gland"], "ans": 0}) == []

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
    touched = set(m.get("short") or {}) | {q["id"] for q in m.get("add") or []} | set(m.get("fnfix") or {})  # fnfix 也要短題幹、選項不出現在題幹（b6 舊 fnfix 7 題）
    for q in d["quiz"]:
        if q["id"] in (m.get("fnfix") or {}):
            old = before.get(q["id"])
            if old and (len(old["opts"]) != len(q["opts"]) or old["ans"] != q["ans"]):
                e(q["id"], "fnfix 選項數或正解位置變了")
        if q["id"] not in touched:
            continue
        if q["type"] == "mc" and not isinstance(q["ans"], list) and leak(q):  # b6 leak2：短版、新題、fnfix 都不能洩題
            e(q["id"], f"題幹含只有正解才有的字根 {leak(q)[:3]}")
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
    for dd, where in ((d, "套用後"), (d0, "data.js")):  # b6 W2：回憶的考古原題（Recalled past exam）權重和有年份的考古卷原題一樣是 3
        for q in dd["quiz"]:
            if re.match(r"\d{4} |Recalled past exam", q.get("examRef") or "") and q.get("w") != 3:
                e(q["id"], f"{where} 考古原題權重 {q.get('w')}，應為 3")
    n = len(m.get("short") or {})
    lens = sorted(len(q["q"]) for q in d["quiz"] if q["id"] in (m.get("short") or {}))
    print(f"[{uid}] 短版 {n} 題（題幹中位數 {lens[len(lens) // 2] if lens else 0} 字元）、新題 {len(m.get('add') or [])}、單元更新 {len(m.get('units') or {})}、考古構造 {len(m.get('exam') or [])}")
# b20 N7：詳解中文用和單元中文名一樣的詞（saccule＝球狀囊、semicircular ducts＝半規導管；半規管是骨性的）
_s = (ROOT / "neuro" / "data.js").read_text(encoding="utf-8")
_q = next((q for q in json.loads(_s[_s.index("{"): _s.rindex("}") + 1])["quiz"] if q["id"] == "q_ne_s12f"), None)
if not _q or _q.get("explainZh") != "橢圓囊、球狀囊與半規導管合稱前庭器（vestibular apparatus），是平衡的器官。":
    errs.append("[neuro] q_ne_s12f 詳解中文要寫球狀囊、半規導管：" + str(_q and _q.get("explainZh")))
# 使用者 12-10 第 5 項：2021 Q25 選項 D（眼瞼緣有剛羽）查 McLelland 禽類圖譜 p.30「The small feathers at the margins of the lids are bristles」→ C、D 都算對
_s = (ROOT / "avian" / "data.js").read_text(encoding="utf-8")
_q = next((q for q in json.loads(_s[_s.index("{"): _s.rindex("}") + 1])["quiz"] if q["id"] == "av_2021_q25"), None)
if not _q or sorted(_q.get("accept") or []) != [2, 3] or _q.get("ans") != 2 or "bristle" not in _q["opts"][3] or "McLelland" not in _q.get("explain", ""):
    errs.append("[avian] av_2021_q25 要 C、D 都算對（accept [2,3]）並在詳解註明 McLelland 出處：" + str(_q and (_q.get("accept"), _q.get("ans"))))
if errs:
    print(f"FAIL {len(errs)}\n- " + "\n- ".join(errs))
    sys.exit(1)
print("OK")
