"""醒目標示稽核：講義上的紅字、綠字（醒目標示）是否都有框、而且框被標成醒目。

做法：用顏色把彩色字精準框出來（字一段段的筆畫、高度一致、成行），和圖上的框比對：
  - covered_key   彩色字有框、框是醒目              → 正確
  - covered_plain 彩色字有框、框不是醒目            → 建議把框設成醒目（emph）
  - missing       彩色字沒有框                      → 列出來（之後讀字、對構造再補框）
  - false_key     框標成醒目，框裡卻沒有彩色字      → 建議取消醒目
用法：python scripts/emph_audit.py [--only repro] [--crops]
輸出：scripts/emph_audit.json；--crops 另存裁切圖到 ../_emph_review/（講義圖不進 git）
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
# 禽類、神經講義的標題本身是彩色的（生殖不是）：--titles 時排除標題、只收亮紅；生殖的 emph_fixes 是不加這個參數跑的
NO_TITLE = BRIGHT = "--titles" in sys.argv


def color_mask(rgb: np.ndarray) -> np.ndarray:
    """紅字（含深紅 #C00000）與綠字。HSV：OpenCV 的 H 是 0–179。"""
    hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV)
    h, s, v = hsv[..., 0].astype(int), hsv[..., 1].astype(int), hsv[..., 2].astype(int)
    red = ((h <= 8) | (h >= 170)) & (s >= 120) & (v >= (150 if BRIGHT else 90))  # 神經講義章節標題是暗紅色（V≈140），醒目字是亮紅
    green = (h >= 40) & (h <= 85) & (s >= 110) & (v >= 70)
    return red | green


def text_lines(mask: np.ndarray) -> list[list[int]]:
    """把彩色筆畫併成一行一行的字；回傳 [x0, y0, x1, y1]（像素）。"""
    n, lab, st, _ = cv2.connectedComponentsWithStats(mask.astype(np.uint8), 8)
    H, W = mask.shape
    comps = []
    for i in range(1, n):
        x, y, w, h, a = st[i]
        if a < 6 or h < 6 or h > 0.08 * H or w > 0.25 * W:  # 雜點、太大的色塊（血管、背景）
            continue
        if a / (w * h) > 0.85 and w > 3 * h:  # 實心色條（底線、框線）
            continue
        comps.append([x, y, x + w, y + h])
    comps.sort(key=lambda c: (c[1], c[0]))
    lines, used = [], [False] * len(comps)
    for i, c in enumerate(comps):
        if used[i]:
            continue
        g, used[i] = list(c), True
        grew = True
        while grew:
            grew = False
            gh = g[3] - g[1]
            for j, d in enumerate(comps):
                if used[j]:
                    continue
                dh = d[3] - d[1]
                vov = min(g[3], d[3]) - max(g[1], d[1])
                gap = max(d[0] - g[2], g[0] - d[2])
                if vov > 0.5 * min(gh, dh) and gap < 0.8 * max(gh, dh) and max(gh, dh) < 2.5 * min(gh, dh) + 4:
                    g = [min(g[0], d[0]), min(g[1], d[1]), max(g[2], d[2]), max(g[3], d[3])]
                    used[j] = grew = True
        g.append(sum(1 for j, d in enumerate(comps) if d[0] >= g[0] and d[2] <= g[2] and d[1] >= g[1] and d[3] <= g[3]))
        lines.append(g)
    # 像字的行：至少 2 段筆畫（單一個◆、圓點不算）、寬大於高、筆畫密度像字、底色乾淨（照片上的紅色組織底色很雜）
    return [l[:4] for l in lines if l[4] >= 2 and (l[2] - l[0]) >= 1.2 * (l[3] - l[1])]


def text_like(gray: np.ndarray, mask: np.ndarray, l) -> bool:
    x0, y0, x1, y1 = l
    m = mask[y0:y1, x0:x1]
    dens = m.mean()
    if not 0.12 <= dens <= 0.65:
        return False
    pad = max(2, (y1 - y0) // 4)
    g = gray[max(0, y0 - pad):y1 + pad, max(0, x0 - pad):x1 + pad].astype(int)
    mm = cv2.dilate(mask[max(0, y0 - pad):y1 + pad, max(0, x0 - pad):x1 + pad].astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool)
    bg = g[~mm]
    return bg.size > 20 and (np.abs(bg - np.median(bg)) < 30).mean() >= 0.75


def overlap(a, b):
    ix = max(0, min(a[2], b[2]) - max(a[0], b[0]))
    iy = max(0, min(a[3], b[3]) - max(a[1], b[1]))
    return ix * iy


def audit_view(img: Path, v: dict) -> dict:
    rgb = np.asarray(Image.open(img).convert("RGB"))  # cv2.imread 讀不了中文路徑
    H, W = rgb.shape[:2]
    mask = color_mask(rgb)
    gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
    lines = [l for l in text_lines(mask) if text_like(gray, mask, l)]
    if NO_TITLE:  # 投影片標題（上方 22% 內的大字，字高 ≥ 4.2% 圖高）整行都是彩色，不是醒目標示
        lines = [l for l in lines if not (l[1] < 0.22 * H and (l[3] - l[1]) >= 0.042 * H)]
    rects = [[m["box"][0] / 100 * W, m["box"][1] / 100 * H, (m["box"][0] + m["box"][2]) / 100 * W, (m["box"][1] + m["box"][3]) / 100 * H] for m in v["marks"]]
    out = {"covered_key": [], "covered_plain": [], "missing": [], "false_key": []}
    hit_marks = set()
    for l in lines:
        la = (l[2] - l[0]) * (l[3] - l[1])
        ms = [i for i, r in enumerate(rects) if overlap(l, r) > 0.3 * la]
        pct = [round(l[0] / W * 100, 2), round(l[1] / H * 100, 2), round((l[2] - l[0]) / W * 100, 2), round((l[3] - l[1]) / H * 100, 2)]
        if not ms:
            out["missing"].append({"box": pct})
            continue
        for i in ms:
            hit_marks.add(i)
            m = v["marks"][i]
            key = m.get("t") == "key" or (not m.get("t") and m.get("emph"))
            out["covered_key" if key else "covered_plain"].append({"i": i, "u": m["u"], "box": pct})
    framed = [g for _k, g in frame_regions(rgb)]  # 紅框／紅底線圍住的醒目（黑字）不算誤標
    for i, m in enumerate(v["marks"]):
        key = m.get("t") == "key" or (not m.get("t") and m.get("emph"))
        near = lambda g, r: overlap([g[0], g[1] - (r[3] - r[1]) * 1.5, g[2], g[3] + 4], r) > 0
        if key and i not in hit_marks and not any(near(g, rects[i]) for g in framed):
            r = [int(x) for x in rects[i]]
            if mask[max(0, r[1]):r[3], max(0, r[0]):r[2]].sum() < 0.03 * max(1, (r[2] - r[0]) * (r[3] - r[1])):
                out["false_key"].append({"i": i, "u": m["u"]})
    return out


def frame_regions(rgb: np.ndarray) -> list:
    """講義另一種醒目：黑字外面加紅框，或字下面畫紅底線（生殖 p36 Vaginal process）。回傳 [(kind, [x0,y0,x1,y1])]，frame＝框內、underline＝底線本身。"""
    hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV)
    h, s, v = hsv[..., 0].astype(int), hsv[..., 1].astype(int), hsv[..., 2].astype(int)
    red = (((h <= 8) | (h >= 170)) & (s >= 120) & (v >= 90)).astype(np.uint8)
    n, lab, st, _ = cv2.connectedComponentsWithStats(red, 8)
    H, W = red.shape
    out = []
    for i in range(1, n):
        x, y, w, hh, a = st[i]
        if w >= 30 and hh <= max(6, 0.012 * H) and a >= 0.6 * w:  # 細長實心＝底線
            out.append(("underline", [x, y, x + w, y + hh]))
        elif w >= 25 and hh >= 14 and a / (w * hh) < 0.25 and w < 0.9 * W:  # 只有邊框
            sub = lab[y:y + hh, x:x + w] == i
            e = max(2, min(w, hh) // 8)
            if sub[:e].mean() + sub[-e:].mean() + sub[:, :e].mean() + sub[:, -e:].mean() > 1.2:
                out.append(("frame", [x + e, y + e, x + w - e, y + hh - e]))
    return out


PS_OCR = r"""
param([string]$ManifestPath, [string]$OutPath)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType=WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Foundation, ContentType=WindowsRuntime]
$null = [Windows.Storage.StorageFile, Windows.Foundation, ContentType=WindowsRuntime]
$null = [Windows.Globalization.Language, Windows.Globalization, ContentType=WindowsRuntime]
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
function Await($op, $type) { $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op)); $t.Wait(-1) | Out-Null; $t.Result }
$en = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage(([Windows.Globalization.Language]::new('en-US')))
$zh = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage(([Windows.Globalization.Language]::new('zh-Hant-TW')))
if (-not $zh) { $zh = $en }
$out = @()
foreach ($p in (Get-Content -LiteralPath $ManifestPath -Raw -Encoding UTF8 | ConvertFrom-Json)) {
  $f = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($p)) ([Windows.Storage.StorageFile])
  $st = Await ($f.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
  $bmp = Await ((Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($st)) ([Windows.Graphics.Imaging.BitmapDecoder])).GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
  $r = @{ p = $p }
  foreach ($k in @('en', 'zh')) {
    $res = Await ((Get-Variable $k -ValueOnly).RecognizeAsync($bmp)) ([Windows.Media.Ocr.OcrResult])
    $r[$k] = @($res.Lines | ForEach-Object { $_.Words } | ForEach-Object { @{ t = $_.Text; x = $_.BoundingRect.X; w = $_.BoundingRect.Width } })
  }
  $st.Dispose(); $out += $r
}
[IO.File]::WriteAllText($OutPath, (ConvertTo-Json -InputObject $out -Depth 5 -Compress), (New-Object Text.UTF8Encoding $false))  # 主控台是 cp950，中文會亂碼，改寫檔
"""
UP, PAD = 3, 24  # 彩色字放大 3 倍、四周留白再讀，小字才讀得到


def ocr_lines(items: list) -> list:
    """items: [(rgb, mask, [x0,y0,x1,y1])]。只把彩色筆畫塗黑在白底上給 Windows 內建 OCR 讀（英文、繁中各讀一次）。回傳 [(text, [(word, x0px, x1px)])]。"""
    import subprocess
    import tempfile
    if not items:
        return []
    with tempfile.TemporaryDirectory() as td:
        paths = []
        for n, (rgb, mask, l) in enumerate(items):
            m = mask[l[1]:l[3], l[0]:l[2]]
            im = Image.fromarray(np.where(m, 0, 255).astype(np.uint8)).resize(((l[2] - l[0]) * UP, (l[3] - l[1]) * UP), Image.LANCZOS)
            canvas = Image.new("L", (im.width + 2 * PAD, im.height + 2 * PAD), 255)
            canvas.paste(im, (PAD, PAD))
            pth = str(Path(td) / f"c{n:05d}.png")
            canvas.save(pth)
            paths.append(pth)
        mf, ps = Path(td) / "m.json", Path(td) / "ocr.ps1"
        mf.write_text(json.dumps(paths), encoding="utf-8")
        ps.write_text(PS_OCR, encoding="utf-8-sig")
        of = Path(td) / "out.json"
        subprocess.run(["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(ps), "-ManifestPath", str(mf), "-OutPath", str(of)], check=True, timeout=60 + 3 * len(paths))
        raw = of.read_text(encoding="utf-8") if of.exists() else "[]"
    res = {r["p"]: r for r in json.loads(raw or "[]")}
    out = []
    for pth, (rgb, mask, l) in zip(paths, items):
        r = res.get(pth, {})
        zh = [w for w in (r.get("zh") or []) if re.search(r"[㐀-鿿]", w["t"])]
        ws = zh if len(zh) >= 1 and sum(len(w["t"]) for w in zh) >= 2 else (r.get("en") or [])
        words = [(w["t"], l[0] + (w["x"] - PAD) / UP, l[0] + (w["x"] + w["w"] - PAD) / UP) for w in ws]
        out.append((" ".join(w[0] for w in words) if words and not zh else "".join(w[0] for w in words), words))
    return out


def _sing(w: str) -> str:
    return {"testes": "testis", "ovaries": "ovary", "glands": "gland", "vesicles": "vesicle", "ducts": "duct", "ductuli": "ductulus"}.get(w, w[:-1] if len(w) > 4 and w.endswith("s") and not w.endswith("ss") else w)


def _toks(s: str) -> list:
    return [_sing(w) for w in re.findall(r"[a-z]+", s.lower().replace("'s", "")) if w not in ("the", "of", "and", "a")]


SYN = {  # 講義常見同義寫法（和生殖管線 canon 階段的規則一致）
    "vesicular-gland": ["seminal vesicle", "seminal vesicles"], "bulbourethral-gland": ["cowper's gland", "cowpers gland"],
    "ductus-deferens": ["deferent duct", "vas deferens"], "uterine-tube": ["oviduct"], "testis": ["testes", "testicle"],
}


def unit_aliases(uid: str, d: dict) -> list:
    """單元可被讀到的名稱：英文名、單元鍵、中文名，以及管線原文裡配到這個單元的標籤字（同義詞、講義寫法）。由長到短。"""
    src = {"repro": "生殖系統", "avian": "禽類解剖"}.get(uid)
    raws = {}
    if src and (ROOT.parent / src / "src" / "data" / "units.json").exists():
        for ms in json.loads((ROOT.parent / src / "src" / "data" / "units.json").read_text(encoding="utf-8"))["marks"].values():
            for m in ms:
                raws.setdefault(m["unit"], set()).add(m.get("raw") or "")
    out = []
    for k, u in d["units"].items():
        if u.get("tier") == "ref" or u.get("generic"):
            continue
        own = set(_toks(u["en"])) | set(_toks(k.replace("-", " ")))
        # 管線原文也可能是配錯的（tom p59、單獨的 Muscle）：只收和單元名稱有共同字、而且至少兩個字的寫法
        names = {u["en"], k.replace("-", " ")} | {r for r in raws.get(k, ()) if len(_toks(r)) >= 2 and own & set(_toks(r))} | set(SYN.get(k, ()))
        for n in names:
            t = _toks(re.sub(r"\(.*?\)", " ", n))
            if t and (len(t) > 1 or len(t[0]) >= 5):
                out.append((k, tuple(t), None))
        zh = re.split(r"[（(]", u.get("zh") or "")[0]
        if len(zh) >= 2:
            out.append((k, None, zh))
    return sorted(out, key=lambda a: -(len(a[1]) * 10 if a[1] else len(a[2]) * 6))


def match_units(text: str, words: list, aliases: list) -> list:
    """在讀到的字裡找單元名稱（長的優先、不重疊）；回傳 [(單元, x0px, x1px)]。"""
    toks = [(_sing(t), x0, x1) for w, x0, x1 in words for t in re.findall(r"[a-z]+", w.lower().replace("'s", "")) if t not in ("the", "of", "and", "a")]
    seq, used, out = [t[0] for t in toks], set(), []
    for k, t, zh in aliases:
        if t:
            for i in range(len(seq) - len(t) + 1):
                if tuple(seq[i:i + len(t)]) == t and not used & set(range(i, i + len(t))):
                    used |= set(range(i, i + len(t)))
                    out.append((k, toks[i][1], toks[i + len(t) - 1][2]))
        elif zh in text and not any(o[0] == k for o in out):
            out.append((k, None, None))
    return out


def fuzzy_units(text: str, words: list, aliases: list) -> list:
    """OCR 讀錯幾個字母時（Vaainal Drocess）：和單元名稱裡同樣字數的片段比相似度，≥ 0.8 才算。"""
    from difflib import SequenceMatcher
    ts = [w for w in re.findall(r"[a-z]+", text.lower()) if w not in ("the", "of", "and", "a")]
    if len(ts) < 2:  # 單一個字太容易對錯（Vaainal 對到別的韌帶）
        return []
    q, best = " ".join(ts), (0.0, None)
    for k, t, _zh in aliases:
        if not t or len(t) < len(ts):
            continue
        for i in range(len(t) - len(ts) + 1):
            r = SequenceMatcher(None, q, " ".join(t[i:i + len(ts)])).ratio()
            if r > best[0]:
                best = (r, k)
    if best[0] < 0.8 or not words:
        return []
    return [(best[1], words[0][1], words[-1][2])]


def name_overlap(text: str, name: str) -> bool:
    """讀到的彩色字和構造名稱至少有一個字相符（前 4 個字母相同，tunica≈tunic、lig.≈ligament）。"""
    a = [w for w in re.findall(r"[a-z]+", text.lower()) if len(w) >= 3]
    b = [w for w in re.findall(r"[a-z]+", name.lower()) if len(w) >= 3 and w not in ("the", "and")]
    return any(x[:4] == y[:4] or (len(x) == 3 and y.startswith(x)) for x in a for y in b)


def main() -> None:
    only = sys.argv[sys.argv.index("--only") + 1].split(",") if "--only" in sys.argv else ["repro"]
    res, fixes = {}, {}
    for uid in only:
        raw = (ROOT / uid / "data.js").read_text(encoding="utf-8")
        d = json.loads(raw[raw.index("{"): raw.rstrip().rstrip(";").rindex("}") + 1])
        aliases = unit_aliases(uid, d)
        res[uid], fixes[uid] = {}, []
        tot = {k: 0 for k in ("covered_key", "covered_plain", "missing", "false_key")}
        todo = []  # 沒框的彩色字：讀字後對構造
        for fid, f in d["figs"].items():
            for v in f["views"]:
                img = ROOT / uid / v["img"]
                if not img.exists():
                    continue
                r = audit_view(img, v)
                key = f"{fid}|{v['id']}"
                if any(r.values()):
                    res[uid][key] = r
                for k in tot:
                    tot[k] += len(r[k])
                for x in ([] if BRIGHT else r["false_key"]):  # 只收亮紅時，暗紅原有的醒目不算錯
                    m = v["marks"][x["i"]]
                    fixes[uid].append({"fig": fid, "view": v["id"], "op": "unemph", "u": m["u"], "line": m["box"]})
                if r["missing"] or r["covered_plain"]:  # 有框但沒標醒目的也要讀字：彩色的是不是這個構造的名字（不是編號、物種名、箭頭）
                    rgb = np.asarray(Image.open(img).convert("RGB"))
                    mask = color_mask(rgb)
                    H, W = mask.shape
                    for kind in ("missing", "covered_plain"):
                        for x in r[kind]:
                            b = x["box"]
                            todo.append((fid, v["id"], W, H, rgb, mask, [int(b[0] / 100 * W), int(b[1] / 100 * H), int((b[0] + b[2]) / 100 * W) + 1, int((b[1] + b[3]) / 100 * H) + 1], kind, x.get("u")))
        # 紅框／紅底線：框到的既有標籤設成醒目；框裡沒有標籤，或標籤其實是兩個字被併成一框，就讀黑字補框
        for fid, f in d["figs"].items():
            for v in f["views"]:
                img = ROOT / uid / v["img"]
                if not img.exists() or not v["marks"]:
                    continue
                rgb = np.asarray(Image.open(img).convert("RGB"))
                H, W = rgb.shape[:2]
                regs = frame_regions(rgb)
                if not regs:
                    continue
                gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY).astype(int)
                rects = [[m["box"][0] / 100 * W, m["box"][1] / 100 * H, (m["box"][0] + m["box"][2]) / 100 * W, (m["box"][1] + m["box"][3]) / 100 * H] for m in v["marks"]]
                lh = float(np.median([r[3] - r[1] for r in rects]))
                for kind, g in regs:
                    if kind == "underline":  # 底線上方一行字
                        g = [g[0], int(g[1] - 1.3 * lh), g[2], g[1]]
                    g = [max(0, g[0]), max(0, g[1]), min(W, g[2]), min(H, g[3])]
                    ga = max(1, (g[2] - g[0]) * (g[3] - g[1]))
                    if g[2] - g[0] < 8 or g[3] - g[1] < 8:
                        continue
                    dark = gray < (np.median(gray[g[1]:g[3], g[0]:g[2]]) - 60)  # 講義字是灰黑色，門檻跟著底色走
                    if dark[g[1]:g[3], g[0]:g[2]].mean() < 0.02:
                        continue
                    tot["frames"] = tot.get("frames", 0) + 1
                    ms = [i for i, r in enumerate(rects) if overlap(g, r) > 0.4 * min(ga, (r[2] - r[0]) * (r[3] - r[1]))]
                    line = [round(g[0] / W * 100, 2), round(g[1] / H * 100, 2), round((g[2] - g[0]) / W * 100, 2), round((g[3] - g[1]) / H * 100, 2)]
                    wide = [i for i in ms if (rects[i][2] - rects[i][0]) > 1.6 * (g[2] - g[0])]
                    if ms and not wide:
                        for i in ms:
                            m = v["marks"][i]
                            if not (m.get("t") == "key" or (not m.get("t") and m.get("emph"))):
                                fixes[uid].append({"fig": fid, "view": v["id"], "op": "emph", "u": m["u"], "line": line, "why": kind})
                                tot["frame_emph"] = tot.get("frame_emph", 0) + 1
                            else:
                                tot["frame_ok"] = tot.get("frame_ok", 0) + 1
                        continue
                    # 沒有標籤，或框到的標籤比醒目範圍寬很多（兩個標籤被併成一框）：讀黑字
                    todo.append((fid, v["id"], W, H, rgb, dark, [int(x) for x in g], "frame", wide[0] if wide else None))
        read = []
        for i in range(0, len(todo), 150):  # 一批 150 張，PowerShell 不會跑太久
            read += ocr_lines([(t[4], t[5], t[6]) for t in todo[i:i + 150]])
        added = emph = 0
        for (fid, vid, W, H, _rgb, _m, l, kind, mu), (text, words) in zip(todo, read):
            line = [round(l[0] / W * 100, 2), round(l[1] / H * 100, 2), round((l[2] - l[0]) / W * 100, 2), round((l[3] - l[1]) / H * 100, 2)]
            if kind == "frame":
                hits = match_units(text, words, aliases) or fuzzy_units(text, words, aliases)
                res[uid].setdefault(f"{fid}|{vid}", {}).setdefault("frames", []).append({"line": line, "text": text, "units": [h[0] for h in hits]})
                v = next(x for x in d["figs"][fid]["views"] if x["id"] == vid)
                for k, x0, x1 in hits:
                    bx = [x0, l[1], x1, l[3]] if x0 is not None else l
                    box = [round(bx[0] / W * 100, 2), round(bx[1] / H * 100, 2), round((bx[2] - bx[0]) / W * 100, 2), round((bx[3] - bx[1]) / H * 100, 2)]
                    if mu is not None and v["marks"][mu]["u"] != k:  # 併成一框的另一個標籤：舊框縮到醒目範圍外那一側
                        om = v["marks"][mu]["box"]
                        left = box[0] - om[0] > (om[0] + om[2]) - (box[0] + box[2])
                        nb = [om[0], om[1], round(box[0] - om[0] - 0.3, 2), om[3]] if left else [round(box[0] + box[2] + 0.3, 2), om[1], round(om[0] + om[2] - box[0] - box[2] - 0.3, 2), om[3]]
                        fixes[uid].append({"fig": fid, "view": vid, "op": "shrink", "u": v["marks"][mu]["u"], "line": om, "box": nb, "text": text})
                    fixes[uid].append({"fig": fid, "view": vid, "op": "add", "u": k, "box": box, "text": text, "why": "frame"})
                    tot["frame_add"] = tot.get("frame_add", 0) + 1
                continue
            if kind == "covered_plain":
                if name_overlap(text, d["units"][mu]["en"] + " " + mu.replace("-", " ")):
                    fixes[uid].append({"fig": fid, "view": vid, "op": "emph", "u": mu, "line": line, "text": text})
                    emph += 1
                continue
            hits = match_units(text, words, aliases)
            ent = {"fig": fid, "view": vid, "line": line, "text": text, "units": [h[0] for h in hits]}
            res[uid].setdefault(f"{fid}|{vid}", {}).setdefault("read", []).append(ent)
            for k, x0, x1 in hits:
                bx = [x0, l[1], x1, l[3]] if x0 is not None else l
                fixes[uid].append({"fig": fid, "view": vid, "op": "add", "u": k, "text": text,
                                   "box": [round(bx[0] / W * 100, 2), round(bx[1] / H * 100, 2), round((bx[2] - bx[0]) / W * 100, 2), round((bx[3] - bx[1]) / H * 100, 2)]})
                added += 1
        lines = tot["covered_key"] + tot["covered_plain"] + tot["missing"]
        print(f"[{uid}] 紅框／紅底線 {tot.get('frames', 0)} 處：已是醒目 {tot.get('frame_ok', 0)}、改成醒目 {tot.get('frame_emph', 0)}、讀字補框 {tot.get('frame_add', 0)}")
        print(f"[{uid}] 彩色字 {lines} 行：已有醒目框 {tot['covered_key']}、有框但不是醒目 {tot['covered_plain']}、沒有框 {tot['missing']}（讀字後對上構造、要補框 {added}）；有框的彩色字確認是構造名、要設成醒目 {emph}；標成醒目但沒彩色字的框 {tot['false_key']}")
    (ROOT / "scripts" / "emph_audit.json").write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf-8")
    if "--write" in sys.argv:  # 只覆寫這次跑的單元；注意要在「還沒套用 emph_fixes」的資料上跑（先把該單元的項目清空、重組，再跑）
        fp = ROOT / "scripts" / "emph_fixes.json"
        old = json.loads(fp.read_text(encoding="utf-8")) if fp.exists() else {}
        if "--append" in sys.argv:  # 在已套用過的資料上補跑（例如新加的紅框偵測）：只加新項目，不動舊的
            for k, items in fixes.items():
                old[k] = old.get(k, []) + [x for x in items if x not in old.get(k, [])]
        else:
            old.update(fixes)
        fp.write_text(json.dumps(old, ensure_ascii=False, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main()
