"""標籤框規則：從管理員校正紀錄歸納（2026-11-30，生殖 6 張圖、74 個框，說明與證據見 scripts/BOX_RULES.md）。

兩種用法：
  1. assemble.py 組裝時呼叫 tidy(d, src)：自動套用 R1 框包住整個字並留 0.15 字高空白、R2 併重複框（生殖、禽類、神經；骨骼的框來自舊版像素遮罩，不套）。
  2. python scripts/box_rules.py [--only repro,avian,neuro]
     產出「待使用者確認」的建議，不改任何資料：
       scripts/box_suggestions.json  每項是 mark_fixes.json 的格式（box＝組裝前的框），確認後搬進 mark_fixes.json 就會生效
       ../_box_review/index.html      本機審核頁（含講義圖裁切，不進 git）
     已在雲端人工校正過的圖一律略過（corrections 是公開讀取，不需登入；文件裡的 by＝uid 不寫進任何檔案）。
"""
from __future__ import annotations

import json
import re
import statistics
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SNAP = (1.5, 0.6, 1.5, 0.6)  # 左、上、右、下最多長幾個行高：使用者改過的框，左右最多長約 1.3 行高、上下（不含多行）約 0.7
DUP_DY, DUP_DX = 0.8, 0.5  # 同單元兩框：中心上下差 < 0.8 行高、左右重疊 > 較窄框的一半 → 同一個標籤被讀了兩次
MARGIN = 0.15  # 字和框邊的距離（× 字高）
TIDY_UNITS = ("repro", "avian", "neuro", "muscle")


def _rects(v):
    W, H = v["w"], v["h"]
    return [[m["box"][0] * W / 100, m["box"][1] * H / 100, (m["box"][0] + m["box"][2]) * W / 100, (m["box"][1] + m["box"][3]) * H / 100] for m in v["marks"]]


def _box(r, v):
    W, H = v["w"], v["h"]
    x0, y0, x1, y1 = max(0, r[0]), max(0, r[1]), min(W, r[2]), min(H, r[3])
    return [round(x0 / W * 100, 2), round(y0 / H * 100, 2), round((x1 - x0) / W * 100, 2), round((y1 - y0) / H * 100, 2)]


def _dup(a, b):
    h = min(a[3] - a[1], b[3] - b[1])
    xov = min(a[2], b[2]) - max(a[0], b[0])
    return abs((a[1] + a[3]) - (b[1] + b[3])) / 2 < DUP_DY * h and xov > DUP_DX * min(a[2] - a[0], b[2] - b[0])


def merge_dups(v) -> int:
    """R2：同一個標籤被 OCR 讀成上下錯開的兩個框 → 併成外接框（使用者在 ram p44 把 16 框併成 10 框）。"""
    n = 0
    while True:
        rs, ms = _rects(v), v["marks"]
        pair = next(((i, j) for i in range(len(ms)) for j in range(i + 1, len(ms)) if ms[i]["u"] == ms[j]["u"] and _dup(rs[i], rs[j])), None)
        if not pair:
            return n
        i, j = pair
        a, b = rs[i], rs[j]
        ms[i]["box"] = _box([min(a[0], b[0]), min(a[1], b[1]), max(a[2], b[2]), max(a[3], b[3])], v)
        for k in ("at", "emph", "card"):
            ms[i][k] = ms[i].get(k) or ms[j].get(k)
        del ms[j]
        n += 1


def pad(v, img) -> int:
    """R1：框常比字小、切掉字首字尾或下緣 → 哪一邊外面還有字的筆畫，就往那邊長到筆畫結束再留 2px。
    外面沒有字的邊不動（使用者沒改的 30 個框都是這種）；照片底（背景雜）不動；最多長到 SNAP × 行高，碰到別的框停在兩框中間。
    img 是整張講義圖的灰階 numpy 陣列。"""
    import numpy as np
    rs = _rects(v)
    if not rs:
        return 0
    H, W = img.shape
    sx, sy = W / v["w"], H / v["h"]
    line = statistics.median(r[3] - r[1] for r in rs) * sy
    n = 0
    for i, r in enumerate(rs):
        X0, Y0, X1, Y1 = int(r[0] * sx), int(r[1] * sy), int(np.ceil(r[2] * sx)), int(np.ceil(r[3] * sy))
        lh = min(Y1 - Y0, line)
        lim = [X0 - SNAP[0] * lh, Y0 - SNAP[1] * lh, X1 + SNAP[2] * lh, Y1 + SNAP[3] * lh]
        for j, o in enumerate(rs):
            if j == i:
                continue
            vband, hband = o[1] < r[3] and o[3] > r[1], o[0] < r[2] and o[2] > r[0]
            if vband and o[2] <= r[0]: lim[0] = max(lim[0], (o[2] + r[0]) / 2 * sx)
            if vband and o[0] >= r[2]: lim[2] = min(lim[2], (o[0] + r[2]) / 2 * sx)
            if hband and o[3] <= r[1]: lim[1] = max(lim[1], (o[3] + r[1]) / 2 * sy)
            if hband and o[1] >= r[3]: lim[3] = min(lim[3], (o[1] + r[3]) / 2 * sy)
            # 兩框已經上下重疊（多行標籤的框蓋到下一個標籤）：重疊那一邊不再長，不然會吃進鄰框的字（神經 p.21 ventricle＋Epiphysis）
            if hband and r[1] < o[1] < r[3]: lim[3] = min(lim[3], r[3] * sy)
            if hband and r[1] < o[3] < r[3]: lim[1] = max(lim[1], r[1] * sy)
        lim = [max(0, int(lim[0])), max(0, int(lim[1])), min(W - 1, int(lim[2])), min(H - 1, int(lim[3]))]
        g = int(lh)
        ring = np.concatenate([img[max(0, Y0 - g):Y0, max(0, X0 - g):X1 + g].ravel(), img[Y1:Y1 + g, max(0, X0 - g):X1 + g].ravel(),
                               img[Y0:Y1, max(0, X0 - g):X0].ravel(), img[Y0:Y1, X1:X1 + g].ravel()])
        bg = np.median(ring) if ring.size else 0
        if ring.size < 20 or (np.abs(ring.astype(np.int16) - bg) < 25).mean() < 0.6:  # 照片底：框外大半不是同一個底色，分不出字和背景
            continue
        on = lambda a: np.abs(a.astype(np.int16) - bg) > 70
        # 左右：這一欄要有字高 1/5 以上的筆畫（細引線只有幾 px，不會被當成字）；上下：這一列要有兩段以上分開的筆畫（一條直引線只有一段）
        col = lambda a: on(a).sum() >= max(3, 0.2 * lh)
        row = lambda a: (lambda b: int(b[0]) + int((b[1:] & ~b[:-1]).sum()))(on(a)) >= 2 if a.size > 1 else False
        x0, y0, x1, y1 = X0, Y0, X1, Y1
        for _ in range(2):  # 兩輪：長完一邊後，角落的筆畫在另一邊才看得到
            while x0 - 1 >= lim[0] and col(img[y0:y1, x0 - 1]): x0 -= 1
            while x1 + 1 <= lim[2] and col(img[y0:y1, x1]): x1 += 1
            while y0 - 1 >= lim[1] and row(img[y0 - 1, x0:x1]): y0 -= 1
            while y1 + 1 <= lim[3] and row(img[y1, x0:x1]): y1 += 1
        # 字四周留 0.15 字高的空白（使用者手框的骨骼約 0.1–0.3、生殖校正約 0.13–0.3）；原本就比這寬的框不縮，碰到鄰框一樣停在中間
        on_g = on(img[y0:y1, x0:x1])
        if not on_g.any():
            continue
        ys, xs = np.nonzero(on_g.any(axis=1))[0], np.nonzero(on_g.any(axis=0))[0]
        ix0, iy0, ix1, iy1 = x0 + xs[0], y0 + ys[0], x0 + xs[-1] + 1, y0 + ys[-1] + 1
        m = MARGIN * min(iy1 - iy0, lh)
        nb = [max(lim[0], min(X0, ix0 - m)), max(lim[1], min(Y0, iy0 - m)), min(lim[2], max(X1, ix1 + m)), min(lim[3], max(Y1, iy1 + m))]
        nb = [min(nb[0], X0), min(nb[1], Y0), max(nb[2], X1), max(nb[3], Y1)]  # 不比原框小
        if nb == [X0, Y0, X1, Y1]:
            continue
        v["marks"][i]["box"] = _box([nb[0] / sx, nb[1] / sy, nb[2] / sx, nb[3] / sy], v)
        n += 1
    return n


def tidy(d: dict, src: Path) -> dict:
    import numpy as np
    from PIL import Image
    n = {"merged": 0, "padded": 0}
    for f in d["figs"].values():
        for v in f["views"]:
            n["merged"] += merge_dups(v)
            if v["marks"] and (src / v["img"]).exists():
                n["padded"] += pad(v, np.asarray(Image.open(src / v["img"]).convert("L")))
    return n


# ---------------- 待確認建議（不自動套用） ----------------
STOP = {"the", "of", "and", "or", "at", "to", "in", "on", "with", "a", "v", "n", "m", "ln", "mm", "vv", "aa", "nn"}


def _toks(s: str) -> set:
    return {w[:-1] if len(w) > 4 and w.endswith("s") else w for w in re.findall(r"[a-z]{2,}", s.lower().replace("-", " ")) if w not in STOP}


def _initials(en: str) -> str:
    return "".join(w[0] for w in re.findall(r"[a-z]+", en.lower()) if w not in STOP)


def _abbr_ok(ab: str, en: str) -> bool:
    """縮寫和英文名相符：字首縮寫（OCR 可能多讀一個字母，UB→UBJ），或依序取自名稱且首字母相同（Ve→vestibule）。"""
    ini, n = _initials(en), re.sub(r"[^a-z]", "", en.lower())
    if len(ini) >= 2 and (ab.startswith(ini) or ini.startswith(ab)):
        return True
    it = iter(n)
    return bool(n) and ab[0] == n[0] and all(c in it for c in ab)


def cloud_corrected(module: str) -> set:
    url = f"https://firestore.googleapis.com/v1/projects/anatomy-quiz-7cb36/databases/(default)/documents/corrections/{module}/views?pageSize=300"
    with urllib.request.urlopen(url, timeout=20) as r:
        docs = json.loads(r.read().decode("utf-8")).get("documents", [])
    return {d["fields"]["key"]["stringValue"] for d in docs}


def raw_labels(uid: str, src: Path) -> dict:
    """生殖、禽類管線在 src/data/units.json 留有 OCR／文字層原文；用（單元, 框）對回去。"""
    p = src / "src" / "data" / "units.json"
    if uid not in ("repro", "avian") or not p.exists():
        return {}
    marks = json.loads(p.read_text(encoding="utf-8"))["marks"]
    return {(m["unit"], tuple(round(x, 1) for x in m["box"])): m.get("raw") or "" for ms in marks.values() for m in ms}


PREFIX = [  # 講義縮寫字首和單元種類不合（p78「v. ovarica」配成卵巢動脈、「ln. colica」配成腹股溝管）
    (r"^(v|vv)\.\s*", lambda u: "artery" in u and "vein" not in u, "字首 v.＝靜脈，卻配成動脈"),
    (r"^(a|aa)\.\s*(?!v\.)", lambda u: "vein" in u and "artery" not in u, "字首 a.＝動脈，卻配成靜脈"),
    (r"^(ln|lnn|in|lnn)\.\s*", lambda u: "lymph" not in u, "字首 ln.＝淋巴結（OCR 常讀成 In.），卻配成非淋巴構造"),
    (r"^(n|nn)\.\s*", lambda u: not any(k in u for k in ("nerve", "plexus")), "字首 n.＝神經，卻配成非神經構造"),
    (r"^(m|mm)\.\s*", lambda u: "muscle" not in u, "字首 m.＝肌肉，卻配成非肌肉構造"),
]


def _norm(s: str) -> str:
    return re.sub(r"[^a-z]", "", s.lower())


def _score(raw: str, k: str, u: dict) -> float:
    """標籤原文和單元名稱（英文名、單元鍵）的相似度；OCR 錯字也能對上，例如 Bulbospongioss。"""
    from difflib import SequenceMatcher
    r = _norm(raw)
    best = 0.0
    for name in (u["en"], k.replace("-", " ")):
        n = _norm(name)
        if not r or not n:
            continue
        s = SequenceMatcher(None, r, n).ratio()
        if len(r) >= 5 and r in n and len(r) >= 0.5 * len(n):  # OCR 只讀到名稱的一段（Infundibulu）；反過來「原文含單元名」不算，否則 gland、lobe 這類泛稱都會中
            s = max(s, 0.9)
        best = max(best, s)
    return best


def mapping_suspects(uid, d, raws):
    """配錯單元（只標出來給人確認）：M1 字首種類不合、M2 原文完整對上別的單元、M3 圖上縮寫對錯圖例、M4 原文明顯是別的單元、M5 中文名是別的單元。"""
    out = []
    units = d["units"]
    for fid, f in d["figs"].items():
        for v in f["views"]:
            view_units = {m["u"] for m in v["marks"]}
            got = []
            for m in v["marks"]:
                raw = raws.get((m["u"], tuple(round(x, 1) for x in m["box"])), "").strip()
                if not raw:
                    continue
                base = {"fig": fid, "view": v["id"], "u": m["u"], "box": m["box"], "raw": raw}
                low, u = raw.lower(), units[m["u"]]
                hit = next((why for pat, bad, why in PREFIX if re.match(pat, low) and bad(m["u"])), None)
                if hit:
                    got.append({"rule": "M1", **base, "why": hit})
                    continue
                if re.fullmatch(r"[A-Za-z]{1,4}", raw) and any(c.isupper() for c in raw):  # 圖上縮寫：對同一張圖的圖例找字首相符的單元
                    # 有圖例的圖：縮寫配到的單元要出現在同圖圖例（寫全名的框）裡；不在就找圖例中字首相符的（母馬 p52：UB 配成子宮膀胱交界、Ve 配成精囊腺）
                    ab = raw.lower()
                    legend = {x["u"] for x in v["marks"] if len(raws.get((x["u"], tuple(round(y, 1) for y in x["box"])), "").strip()) > 4}
                    is_abbr = len(raw) >= 2 and (sum(c.isupper() for c in raw) >= 2 or len(raw) == 2) and _norm(raw) not in (_norm(u["en"]), _norm(m["u"]))
                    if is_abbr and len(legend) >= 3 and m["u"] not in legend:
                        alt = [k for k in legend if _abbr_ok(ab, units[k]["en"])]
                        if alt:  # 好幾個都相符（UB＝urinary bladder 或 uterine bifurcation）就不替人選
                            got.append({"rule": "M3", **base, **({"set": {"u": alt[0]}} if len(alt) == 1 else {}),
                                        "why": f"縮寫 {raw} 配成 {u['en']}，但同圖圖例沒有這個構造；圖例裡相符的是 " + "、".join(units[k]["en"] for k in alt)})
                    continue
                cjk = "".join(re.findall(r"[㐀-鿿]", raw))
                zh_of = lambda x: re.split(r"[（(]", x["zh"])[0]
                zh = [k for k, x in units.items() if k != m["u"] and len(zh_of(x)) >= 2 and zh_of(x) in cjk]
                if cjk and zh and cjk not in u["zh"]:
                    k = max(zh, key=lambda k: len(zh_of(units[k])))
                    if len(zh_of(units[k])) >= 0.75 * len(cjk) and not (zh_of(u) and zh_of(u) in cjk and len(zh_of(u)) >= len(zh_of(units[k]))):
                        got.append({"rule": "M5", **base, "set": {"u": k}, "why": f"原文的中文「{zh_of(units[k])}」是 {units[k]['en']}，不是 {u['zh']}"})
                        continue
                rt = _toks(raw)
                mine_t = _toks(u["en"]) | _toks(m["u"].replace("-", " "))
                generic = lambda k: _toks(units[k]["en"]) <= mine_t  # gland、lobe 這種上位泛稱不算更好的答案
                ut = max((_toks(n) & rt for n in (u["en"], m["u"].replace("-", " "))), key=len)
                better = [k for k, x in units.items() if k != m["u"] and not generic(k) and (t := _toks(x["en"])) and t <= rt and len(t) > len(ut) and (len(t) >= 2 or t == rt)]
                if better:
                    k = max(better, key=lambda k: len(_toks(units[k]["en"])))
                    got.append({"rule": "M2", **base, "set": {"u": k}, "why": f"標籤「{raw}」完整對上 {units[k]['en']}，比目前的 {u['en']} 更貼切"})
                    continue
                mine = _score(raw, m["u"], u)
                if mine <= 0.5:
                    k, s = max(((k, _score(raw, k, x)) for k, x in units.items() if k != m["u"] and not generic(k)), key=lambda t: t[1])
                    if s >= 0.8:
                        got.append({"rule": "M4", **base, "set": {"u": k}, "why": f"標籤「{raw}」像是 {units[k]['en']}（相似度 {s:.2f}），和目前的 {u['en']} 不像（{mine:.2f}）"})
            if len(got) >= 2:  # 同一張圖已有多處配錯：常是整批位移，其餘原文和單元完全不像的也列出來給人看
                seen = {(x["u"], tuple(x["box"])) for x in got}
                for m in v["marks"]:
                    raw = raws.get((m["u"], tuple(round(x, 1) for x in m["box"])), "").strip()
                    if raw and (m["u"], tuple(m["box"])) not in seen and _score(raw, m["u"], units[m["u"]]) < 0.3 and units[m["u"]]["zh"] not in raw:
                        got.append({"rule": "M6", "fig": fid, "view": v["id"], "u": m["u"], "box": m["box"], "raw": raw, "why": f"這張圖已有 {len(got)} 處配錯，這個框的原文「{raw}」也和 {units[m['u']]['en']} 不像"})
            out += got
    return out


def multiline(uid, src, d, skip):
    """R3（待確認）：多行標籤只框到第一行。檢查框正下方一行：白底、有成行的字、右側沒有接續的長句、也不屬於別的框。"""
    import numpy as np
    from PIL import Image
    out = []
    for fid, f in d["figs"].items():
        for v in f["views"]:
            if f"{fid}|{v['id']}" in skip or not v["marks"]:
                continue
            im = np.asarray(Image.open(src / v["img"]).convert("L"), dtype=np.int16)
            H, W = im.shape
            sx, sy = W / v["w"], H / v["h"]
            rs = [[r[0] * sx, r[1] * sy, r[2] * sx, r[3] * sy] for r in _rects(v)]
            line = statistics.median(r[3] - r[1] for r in rs)
            for m, r in zip(v["marks"], rs):
                lh = min(r[3] - r[1], line)
                x0, x1, bw = int(r[0]), int(r[2]), r[2] - r[0]
                if x1 - x0 < 8 or lh < 8 or r[3] + 2 * lh >= H:
                    continue
                ink_row = lambda y: (im[y, x0:x1] < 120).mean()
                # 框常比字矮：先往下走完本行剩下的筆畫（找到第一條空白列），再找下一行
                y = int(r[3])
                while y < r[3] + 0.6 * lh and ink_row(y) >= 0.01:
                    y += 1
                if ink_row(y) >= 0.01:
                    continue
                ys = y
                while ys < y + 0.7 * lh and ink_row(ys) < 0.01:
                    ys += 1
                ye = ys
                while ye < H - 1 and ink_row(ye) >= 0.01:
                    ye += 1
                if ink_row(ys) < 0.01 or not (0.5 * lh <= ye - ys <= 1.4 * lh):
                    continue
                if any(o is not r and o[0] < x1 and o[2] > x0 and o[1] < ye and o[3] > ys for o in rs):
                    continue  # 下一行屬於別的框
                strip = im[ys:ye, x0:x1]
                if np.median(im[int(r[3]):ye, x0:x1]) < 185:  # 照片或色塊底：看不準，交給人
                    continue
                cols = np.nonzero((strip < 120).any(axis=0))[0]
                if not len(cols) or cols[-1] - cols[0] < 0.25 * bw or cols[0] > 0.5 * bw:
                    continue
                side = lambda a, b: (im[ys:ye, max(0, a):min(W, b)] < 120).mean() if b > a else 0
                if side(x1, x1 + int(bw)) > 0.03 or side(x0 - int(bw / 2), x0 - 2) > 0.03:
                    continue  # 左右還有字＝內文段落或清單，不是折行標籤
                nb = [r[0], r[1], r[2], ye + 1]
                out.append({"rule": "R3", "fig": fid, "view": v["id"], "u": m["u"], "box": m["box"],
                            "set": {"box": _box([nb[0] / sx, nb[1] / sy, nb[2] / sx, nb[3] / sy], v)}, "why": "框下方緊接著一行字，像是同一個標籤的第二行"})
    return out


def inner_word(src, d, skip):
    """N1（神經，待確認）：文字層比對沒有斷字界，框從一個字的中間開始（Subarachnoid→arachnoid、小腦延髓池→延髓）。"""
    p = src / "src" / "work" / "lines.json"
    if not p.exists():
        return []
    L = json.loads(p.read_text(encoding="utf-8"))
    out = []
    for fid, f in d["figs"].items():
        for v in f["views"]:
            pg = L.get(v["id"].lstrip("p").zfill(2))
            if f"{fid}|{v['id']}" in skip or not pg:
                continue
            words = [w for ln in pg["lines"] for w in ln["words"]]
            for m in v["marks"]:
                b = m["box"]
                for w in words:
                    wb, t = w["box"], w["t"]
                    if not (wb[0] < b[0] < wb[0] + wb[2] and wb[1] < b[1] + b[3] / 2 < wb[1] + wb[3]) or len(t) < 3:
                        continue
                    k0 = round((b[0] - wb[0]) / wb[2] * len(t))
                    k1 = round((b[0] + b[2] - wb[0]) / wb[2] * len(t))
                    pre = re.sub(r"^[\d.()（）、,，\s]+", "", t[:k0])
                    nxt = t[k1:k1 + 1]
                    # 拉丁字：前面至少兩個字母才算字中間（差一個字母多半是比例切框的誤差，R1 補邊會處理）；中文句子本來就連成一個詞，只看後一字是不是池、腔、孔這類另一個構造
                    pre = pre if re.search(r"[A-Za-z]{2,}$", pre) and t[k0:k0 + 1].isalpha() and t[k0:k0 + 1].isascii() else ""
                    if pre or nxt in "池腔孔窩溝竇裂" and nxt:
                        why = f"框在「{t}」字中間（前面還有「{pre}」）" if pre else f"「{t}」是另一個構造（後接「{nxt}」）"
                        out.append({"rule": "N1", "fig": fid, "view": v["id"], "u": m["u"], "box": b, "raw": t, "drop": True, "why": why})
                        break
    return out


def crop(src, v, item, dst):
    from PIL import Image, ImageDraw
    im = Image.open(src / v["img"]).convert("RGB")
    W, H = im.size
    b = item["box"]
    r = [b[0] / 100 * W, b[1] / 100 * H, (b[0] + b[2]) / 100 * W, (b[1] + b[3]) / 100 * H]
    mg = max(80, (r[3] - r[1]) * 3)
    c = [max(0, r[0] - mg * 2), max(0, r[1] - mg), min(W, r[2] + mg * 2), min(H, r[3] + mg)]
    dr = ImageDraw.Draw(im)
    dr.rectangle(r, outline=(220, 0, 0), width=3)
    nb = (item.get("set") or {}).get("box")
    if nb:
        dr.rectangle([nb[0] / 100 * W, nb[1] / 100 * H, (nb[0] + nb[2]) / 100 * W, (nb[1] + nb[3]) / 100 * H], outline=(0, 160, 0), width=3)
    im.crop([int(x) for x in c]).convert("RGB").save(dst, "JPEG", quality=80)


def main() -> None:
    sys.path.insert(0, str(Path(__file__).parent))
    import assemble as A
    only = set(sys.argv[sys.argv.index("--only") + 1].split(",")) if "--only" in sys.argv else set(TIDY_UNITS)
    review = ROOT.parent / "_box_review"
    (review / "img").mkdir(parents=True, exist_ok=True)
    allout, html = {}, []
    for uid, zh, _l, src, _s in A.UNITS:
        if uid not in only or not src or not (src / "app" / "data.js").exists():
            continue
        d = A.load_data(src / "app" / "data.js")
        A.apply_mark_fixes(uid, d)
        try:
            skip = cloud_corrected(uid)
        except Exception as e:  # 讀不到雲端就不知道哪些圖校正過：寧可停下來，也不要對人工校正過的圖提建議
            raise SystemExit(f"[{uid}] 讀不到雲端校正清單（{e}），請連網後再跑")
        items = [x for x in mapping_suspects(uid, d, raw_labels(uid, src)) + (multiline(uid, src, d, skip) if uid == "repro" else []) + (inner_word(src, d, skip) if uid == "neuro" else [])
                 if f"{x['fig']}|{x['view']}" not in skip]
        allout[uid] = items
        views = {(fid, v["id"]): v for fid, f in d["figs"].items() for v in f["views"]}
        html.append(f"<h2>{zh}（{uid}）：{len(items)} 項建議，略過已人工校正 {len(skip)} 張圖</h2>")
        for i, x in enumerate(items):
            name = f"{uid}_{i:03d}.jpg"
            crop(src, views[(x["fig"], x["view"])], x, review / "img" / name)
            u = d["units"][x["u"]]
            act = "刪除這個框" if x.get("drop") else ("改配 " + d["units"][x["set"]["u"]]["en"] + "（" + d["units"][x["set"]["u"]]["zh"] + "）" if "u" in x.get("set", {}) else ("改成綠框" if x.get("set") else "人工判斷：改配或刪除"))
            html.append(f'<figure><img src="img/{name}" loading="lazy"><figcaption><b>{uid}#{i}</b> [{x["rule"]}] {x["fig"]} / {x["view"]}<br>目前：{u["en"]}（{u["zh"]}）'
                        f'{"　原文：" + x["raw"] if x.get("raw") else ""}<br>{x["why"]}<br>建議：{act}</figcaption></figure>')
        print(f"[{uid}] 建議 {len(items)}：" + "、".join(f"{r} {sum(1 for x in items if x['rule'] == r)}" for r in sorted({x['rule'] for x in items})))
    (ROOT / "scripts" / "box_suggestions.json").write_text(json.dumps(allout, ensure_ascii=False, indent=1), encoding="utf-8")
    (review / "index.html").write_text(
        '<!doctype html><meta charset="utf-8"><title>標籤框待確認建議</title><style>body{font:15px/1.5 system-ui;margin:16px;background:#f7f5ef}'
        'figure{display:inline-block;vertical-align:top;width:min(420px,100%);margin:8px;background:#fff;padding:8px;border-radius:8px}'
        'img{max-width:100%;max-height:300px}</style><h1>標籤框待確認建議</h1><p>紅框＝現在的框，綠框＝建議的新框。回覆要接受或拒絕的編號（例如 repro#3）。</p>'
        + "\n".join(html), encoding="utf-8")
    print("審核頁：", review / "index.html")


if __name__ == "__main__":
    main()
