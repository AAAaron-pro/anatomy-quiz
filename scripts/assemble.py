"""把各單元的圖譜資料組成整合站（輸出到 repo 根目錄）。

來源（各自的管線產物，本腳本只讀）：
  骨骼  ../骨骼v2/app/data.js        圖片相對於 ../骨骼v2/
  生殖  ../生殖系統/app/data.js      圖片相對於 ../生殖系統/
  禽類  ../禽類解剖/app/data.js      圖片相對於 ../禽類解剖/
  神經  ../神經/v3/app/data.js       圖片相對於 ../神經/v3/
  肌肉  ../肌肉/v1/app/data.js       圖片相對於 ../肌肉/v1/
輸出：<unit>/index.html、<unit>/data.js、<unit>/images/**.webp（講義圖不進 git，見 .gitignore）、shared/units.js

用法：python scripts/assemble.py [--only bone,repro]
      python scripts/assemble.py --patch [--only neuro]   講義來源不在手邊時，只把新的內容修正、英文對照、目錄介紹、3D 外連、台灣用語套到已組好的 data.js
"""
from __future__ import annotations

import hashlib
import json
import re
import sys
from pathlib import Path

from PIL import Image

import box_rules
import cache_bust
import exam_style
import quiz_units
import unit_merge
import zh_terms

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT.parent
UNITS = [
    # id, 中文名, 拉丁名, 來源資料夾, 預設 store（舊資料沒有 meta 時用）
    ("bone", "骨骼", "Osteologia", SRC / "骨骼v2", None),
    ("repro", "生殖系統", "Organa genitalia", SRC / "生殖系統", {"db": "VetRepro_DB_v1", "ls": "VetRepro_v2", "lsV1": "VetRepro_Fallback_v1", "file": "vet-repro-v2"}),
    ("avian", "禽類", "Anatomia avium", SRC / "禽類解剖", None),
    ("neuro", "神經", "Systema nervosum", SRC / "神經" / "v3", None),
    ("muscle", "肌肉", "Myologia", SRC / "肌肉" / "v1", None),
]
# 學習內容英文為主、中文為輔（使用者 2026-11-30）：圖版標題英文對照在 scripts/en_labels.json；介面文字維持中文
SIMPLIFIED = re.compile(r"[体阴输肾产发经类图错题练习医兽动鸟猪猫马鸡与这们说时后会对过还没进开关见问记边复颅]")

TEMPLATE = """<!doctype html>
<html lang="zh-Hant-TW" data-unit="{id}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self' 'sha256-GQI4JTq8ZMs5AlAguyCN+Yyplxh8SKAhYuQq1ReKxV0=' https://www.gstatic.com/firebasejs/ https://apis.google.com/js/api.js https://apis.google.com/_/scs/; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self' https://firestore.googleapis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com; frame-src https://anatomy-quiz-7cb36.firebaseapp.com https://accounts.google.com https://apis.google.com; object-src 'none'; base-uri 'self'; form-action 'self'">
<title>{title}</title>
<link rel="icon" type="image/svg+xml" href="../icon.svg">
<link rel="icon" type="image/png" sizes="512x512" href="../icon-512.png">
<link rel="apple-touch-icon" href="../apple-touch-icon.png">
<script src="../shared/icon.js"></script>
<script>try {{ var th = JSON.parse(localStorage.getItem('hub_theme') || 'null'); if (th === 'light' || th === 'dark') document.documentElement.setAttribute('data-theme', th); }} catch (e) {{}}</script>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Fredoka:wght@700&family=Noto+Serif+TC:wght@700&display=swap">
<link rel="stylesheet" href="../runtime/app.css">
<link rel="stylesheet" href="../shared/theme.css">
</head>
<body>
<div class="app">
  <header class="top">
    <a class="hub-link" href="../#unit-{id}" aria-label="回到首頁">NTU<b>VM</b></a>
    <button class="icon-btn" id="railBtn" aria-label="開啟目錄">☰</button>
    <a class="brand" href="#home">{title}</a>
    <nav class="pages" aria-label="頁面">
      <a href="#home" data-p="home">總覽</a>
      <a href="#atlas" data-p="atlas">圖譜</a>
      <a href="#unit" data-p="unit">構造</a>
{sp_link}
      {quiz_link}
      <a href="#review" data-p="review">複習 <span class="badge soft" id="nb-review" hidden></span></a>
      <a href="#mistakes" data-p="mistakes">錯題 <span class="badge" id="nb-mistakes" hidden></span></a>{tables_link}
    </nav>
    <span class="spacer"></span>
    <div class="search" role="search">
      <input id="q" type="search" placeholder="搜尋構造（英／中）" autocomplete="off" aria-label="搜尋構造">
      <ul id="qlist" hidden></ul>
    </div>
    <a class="icon-btn notes-link" href="../notes/" aria-label="筆記區" title="筆記區">✎</a>
    <button type="button" class="sync-btn" id="syncBtn" aria-label="雲端同步：未登入"><span class="sync-dot" id="syncDot" data-s="local" aria-hidden="true"></span><span id="syncTxt">未登入</span></button>
    <button class="icon-btn" id="setBtn" aria-label="設定與備份">⚙</button>
  </header>
  <div class="page" id="main">
    <aside class="panel rail" id="rail" aria-label="目錄"></aside>
    <section class="panel stage" id="stage" aria-label="講義圖版"></section>
    <aside class="panel inspector" id="ins" aria-label="構造內容" aria-live="polite"></aside>
    <section class="panel work" id="work" hidden></section>
  </div>
</div>
<dialog id="zoom" class="zoom" aria-label="放大檢視"><div class="zbar"><button class="icon-btn" data-z="out" aria-label="縮小">−</button><button class="icon-btn" data-z="in" aria-label="放大">＋</button><button class="btn ghost" data-z="fit">重設</button><span class="zhint kbd-only">滾輪縮放、拖曳移動、雙擊放大，Esc 關閉</span><form method="dialog"><button class="icon-btn" aria-label="關閉">✕</button></form></div><div id="zoomStage" class="zstage"><div id="zoomBox" class="qimg"></div></div></dialog>
<dialog id="settings"></dialog>
<noscript>這個學習系統需要啟用 JavaScript。</noscript>
<script src="data.js"></script>
<script src="../shared/fixes.js"></script>
<script src="../runtime/migrate.js"></script>
<script src="../shared/merge.js"></script>
<script src="../shared/plan.js"></script>
<script src="../shared/release.js"></script>
<script src="../shared/notes-store.js"></script>
<script src="../runtime/app.js"></script>
<script src="../runtime/tour.js"></script>
<script type="module" src="../shared/sync.js"></script>
</body>
</html>
"""


def load_data(p: Path) -> dict:
    s = p.read_text(encoding="utf-8").strip()
    s = s[s.index("{"): s.rindex("}") + 1]
    return json.loads(s)


def to_webp(src: Path, dst: Path) -> None:
    if dst.exists() and dst.stat().st_mtime >= src.stat().st_mtime:
        return
    dst.parent.mkdir(parents=True, exist_ok=True)
    im = Image.open(src)
    im = im.convert("RGBA" if im.mode in ("RGBA", "LA", "P") else "RGB")
    if im.width > 1600:
        im = im.resize((1600, round(im.height * 1600 / im.width)), Image.LANCZOS)
    im.save(dst, "WEBP", quality=82, method=5)


def apply_fixes(uid: str, d: dict, patch: bool = False) -> int:
    """套用 scripts/content_fixes.json：只在指定單元／題目的 JSON 裡找原文並取代；找不到就報錯。
    patch＝直接套到已組好的 data.js（--patch）：舊修正多半已套過或被後面的修正接續改掉，所以只套「原文還在、改成的字還沒出現」的單元修正；
    題目在組裝時已換成英文（中文改了 en_quiz 的指紋就對不上），題目修正只能完整組裝。回傳這次套了幾筆。"""
    p = ROOT / "scripts" / "content_fixes.json"
    if not p.exists():
        return 0
    fixes = json.loads(p.read_text(encoding="utf-8")).get(uid, [])
    quiz = {q["id"]: i for i, q in enumerate(d["quiz"])}
    n = 0
    for key, find, repl in fixes:
        if patch:
            text = json.dumps(d["units"][key], ensure_ascii=False, separators=(",", ":")) if key in d["units"] else ""
            if find in text and repl not in text:
                d["units"][key] = json.loads(text.replace(find, repl))
                n += 1
            continue
        if key in d["units"]:
            get, put = (lambda k=key: d["units"][k]), (lambda v, k=key: d["units"].__setitem__(k, v))
        elif key in quiz:
            get, put = (lambda i=quiz[key]: d["quiz"][i]), (lambda v, i=quiz[key]: d["quiz"].__setitem__(i, v))
        else:
            raise AssertionError(f"[{uid}] 修正層找不到 {key}")
        text = json.dumps(get(), ensure_ascii=False, separators=(",", ":"))
        assert find in text, f"[{uid}] 修正層：{key} 裡找不到「{find}」"
        put(json.loads(text.replace(find, repl)))
        n += 1
    return n


def apply_mark_fixes(uid: str, d: dict) -> None:
    """套用 scripts/mark_fixes.json：拿掉 OCR 雜訊誤配的標籤框。每項 {fig, view, u, box}，box 要和資料一致（四捨五入到 0.1）；圖不存在就報錯，框已不在就印出略過。
    有 "set"（例如 {"u": "bladder"} 或 {"box": [...]}）就改這個框而不刪除；box_rules.py 的建議經使用者確認後照原樣搬進來。"""
    p = ROOT / "scripts" / "mark_fixes.json"
    if not p.exists():
        return
    for fx in json.loads(p.read_text(encoding="utf-8")).get(uid, []):
        v = next((v for v in d["figs"].get(fx["fig"], {}).get("views", []) if v["id"] == fx["view"]), None)
        assert v, f"[{uid}] 標記修正層找不到圖 {fx['fig']}/{fx['view']}"
        if fx.get("add"):  # 管線漏掉的標籤（例如兩個字被 OCR 併成一框）：直接補一個框
            assert fx["u"] in d["units"], f"[{uid}] 標記修正層：補框的單元 {fx['u']} 不存在"
            if not any(m["u"] == fx["u"] and m["box"] == fx["box"] for m in v["marks"]):
                v["marks"].append({"u": fx["u"], "box": fx["box"], "at": None, "emph": fx.get("emph"), "card": None})
            app = {"fig": fx["fig"], "view": fx["view"]}
            if app not in d["units"][fx["u"]].setdefault("apps", []):
                d["units"][fx["u"]]["apps"].append(app)
            if fx.get("emph") and d["units"][fx["u"]].get("tier") in ("base", "note"):
                d["units"][fx["u"]]["tier"] = "key"
            continue
        hit = [m for m in v["marks"] if m["u"] == fx["u"] and [round(x, 1) for x in m["box"]] == [round(x, 1) for x in fx["box"]]]
        if not hit:  # 來源資料已經拿掉（例如生殖系統 build_app 的 mark_fixes）就不用再處理，但要讓人看得到
            print(f"[{uid}] 標記修正層：{fx['fig']}/{fx['view']} {fx['u']} 已不在資料裡，略過")
        if fx.get("set"):
            assert all(k in ("u", "box", "emph") for k in fx["set"]) and d["units"].get(fx["set"].get("u", fx["u"])), f"[{uid}] 標記修正層：{fx} 的 set 不合法"
            for m in hit:
                m.update(fx["set"])
            if fx["set"].get("emph") and hit and d["units"][hit[0]["u"]].get("tier") in ("base", "note"):  # 有醒目標示的單元，單元分級也升為醒目
                d["units"][hit[0]["u"]]["tier"] = "key"
        else:
            v["marks"] = [m for m in v["marks"] if m not in hit]
        # 單元頁的「出現在」靠 apps：改配或刪除後，這張圖不再有舊單元就拿掉，新單元補上
        for k in {fx["u"], fx.get("set", {}).get("u", fx["u"])}:
            app = {"fig": fx["fig"], "view": fx["view"]}
            apps = d["units"][k].setdefault("apps", [])
            has = any(m["u"] == k for m in v["marks"])
            if not has and app in apps:
                apps.remove(app)
            elif has and app not in apps:
                apps.append(app)
    # 講義沒有的構造（改配後已沒有任何框）：整個單元拿掉，舊版紀錄的對照也一併移除；學習紀錄裡的舊鍵 runtime 會忽略
    for k in json.loads(p.read_text(encoding="utf-8")).get("drop_units", {}).get(uid, []):
        assert k in d["units"], f"[{uid}] drop_units：找不到單元 {k}"
        assert not any(m["u"] == k for f in d["figs"].values() for v in f["views"] for m in v["marks"]), f"[{uid}] drop_units：{k} 還有框，先改配或刪框"
        assert k not in json.dumps(d["quiz"], ensure_ascii=False), f"[{uid}] drop_units：{k} 還被題目引用"
        del d["units"][k]
        for ks in (d.get("legacy") or {}).get("cardUnits", {}).values():
            if k in ks:
                ks.remove(k)


def apply_emph_fixes(uid: str, d: dict) -> None:
    """scripts/emph_fixes.json（scripts/emph_audit.py --write 產生）：講義紅綠字（醒目標示）補框、把框設成醒目、取消沒有彩色字的醒目。
    用位置比對（和框重疊就算），不靠框的精確數字；手動在校正模式設過分級（t）的框不動。"""
    p = ROOT / "scripts" / "emph_fixes.json"
    fx_all = json.loads(p.read_text(encoding="utf-8")).get(uid, []) if p.exists() else []
    hit = lambda a, b: min(a[0] + a[2], b[0] + b[2]) > max(a[0], b[0]) and min(a[1] + a[3], b[1] + b[3]) > max(a[1], b[1])
    n = {"emph": 0, "unemph": 0, "add": 0, "shrink": 0}
    for fx in fx_all:
        v = next((v for v in d["figs"].get(fx["fig"], {}).get("views", []) if v["id"] == fx["view"]), None)
        if not v or fx["u"] not in d["units"]:
            print(f"[{uid}] 醒目修正：找不到 {fx['fig']}/{fx['view']} 或單元 {fx['u']}，略過")
            continue
        if fx["op"] == "shrink":  # 兩個標籤被併成一框：舊框縮回自己的字，另一個字由 add 補框
            for m in v["marks"]:
                if m["u"] == fx["u"] and hit(m["box"], fx["line"]):
                    m["box"] = fx["box"]
                    n["shrink"] += 1
            continue
        if fx["op"] == "add":
            same = [m for m in v["marks"] if m["u"] == fx["u"] and hit(m["box"], fx["box"])]
            if same:  # 已經有這個構造的框（只是沒標醒目）：改成醒目就好，不重複補框
                for m in same:
                    if "t" not in m:
                        m["emph"] = "color"
                fx = dict(fx, op="emph")
                n["emph"] += 1
                if d["units"][fx["u"]].get("tier") in ("base", "note"):
                    d["units"][fx["u"]]["tier"] = "key"
                continue
            v["marks"].append({"u": fx["u"], "box": fx["box"], "at": None, "emph": "color", "card": None})
            app = {"fig": fx["fig"], "view": fx["view"]}
            apps = d["units"][fx["u"]].setdefault("apps", [])
            if app not in apps:
                apps.append(app)
            n["add"] += 1
            if d["units"][fx["u"]].get("tier") in ("base", "note"):  # 單元在講義上有醒目標示，單元頁的分級、篩選、複習排序也跟著升為醒目
                d["units"][fx["u"]]["tier"] = "key"
            continue
        for m in v["marks"]:
            if m["u"] == fx["u"] and hit(m["box"], fx["line"]) and "t" not in m:
                m["emph"] = "color" if fx["op"] == "emph" else None
                n[fx["op"]] += 1
                if fx["op"] == "emph" and d["units"][fx["u"]].get("tier") in ("base", "note"):
                    d["units"][fx["u"]]["tier"] = "key"
    if fx_all:
        print(f"[{uid}] 醒目修正：", n)


def align_tiers(uid: str, d: dict) -> list:
    """單元分級照講義框色（使用者 12-02 回報：藍綠框的單字卻標醒目）：任一頁有紅框（emph）或標成醒目＝醒目；
    沒有任何紅框的「醒目」降為重要單字。背景構造不動；骨骼沒有紅框（分級是講義重點／圖上標註），整個略過。"""
    marks = [m for f in d["figs"].values() for v in f["views"] for m in v["marks"]]
    if not any(m.get("emph") or m.get("t") for m in marks):
        return []
    rank = {"key": 0, "note": 1, "base": 2}
    best = {}
    for m in marks:
        o = d["units"].get(m["u"], {}).get("tier")
        if o not in rank:
            continue
        t = m.get("t") or ("key" if m.get("emph") else ("note" if o in ("key", "note") else o))
        if t in rank and (m["u"] not in best or rank[t] < rank[best[m["u"]]]):
            best[m["u"]] = t
    changed = [(k, d["units"][k]["tier"], t) for k, t in best.items() if d["units"][k]["tier"] != t]
    for k, _, t in changed:
        d["units"][k]["tier"] = t
    if changed:
        print(f"[{uid}] 分級照框色校正 {len(changed)} 個：", ", ".join(f"{k} {a}→{b}" for k, a, b in changed))
    return changed


def apply_en(uid: str, d: dict) -> None:
    """把 scripts/en_labels.json 的英文對照寫進目錄（tree）、圖版（fig）與視角（view）的 en 欄位。
    每筆存了翻譯當時的中文；中文已改（來源重組或修正）就不套，印出來提醒重譯，畫面退回只顯示中文。"""
    p = ROOT / "scripts" / "en_labels.json"
    m = json.loads(p.read_text(encoding="utf-8")).get(uid) if p.exists() else None
    if not m:
        return
    stale = []
    def put(obj, field, pair, key, en_field="en"):
        if pair and obj.get(field) == pair[0]:
            obj[en_field] = pair[1]
            if len(pair) > 2:  # 第三個值＝查證後改正的中文（例如禽類 p.9「鴻溝」→「後鼻孔裂」），連中文一起換
                obj[field] = pair[2]
        elif obj.get(en_field) and (not pair or obj[en_field] == pair[1]):
            pass  # 已套過（--patch 直接套到組好的檔），或來源自帶英文（神經、肌肉重建版只在這裡補缺的大分類）
        else:
            stale.append(key)
    for sx in d["tree"]:
        put(sx, "label", m.get("tree", {}).get("sex:" + sx["sex"]), "tree sex:" + sx["sex"])
        for br in sx["branches"]:
            put(br, "label", m.get("tree", {}).get(br["id"]), "tree " + br["id"])
    for fid, f in d["figs"].items():
        e = m.get("figs", {}).get(fid) or {}
        put(f, "title", [e.get("zh"), e.get("en")] if e else None, "fig " + fid)
        if f.get("short") and f["short"] != f["title"]:
            put(f, "short", [e.get("zhShort"), e.get("enShort")] if e.get("enShort") else None, "fig short " + fid, "enShort")
        for v in f["views"]:
            put(v, "label", m.get("views", {}).get(fid + "/" + v["id"]), "view " + fid + "/" + v["id"])
    if stale:
        print(f"[{uid}] 英文對照缺 {len(stale)} 筆（中文已改或新增，請更新 scripts/en_labels.json）：", stale[:8])


def apply_tree_intro(uid: str, d: dict) -> None:
    """scripts/tree_intro.json：圖版目錄每個大分類與分組的中文介紹，說明這幾張圖為什麼放在同一組（使用者 2026-11-30）。
    鍵是 sex:<代號> 或分組 id；目錄重組後對不上的鍵印出來提醒更新。"""
    p = ROOT / "scripts" / "tree_intro.json"
    m = json.loads(p.read_text(encoding="utf-8")).get(uid) if p.exists() else None
    if not m:
        return
    seen = set()
    for sx in d["tree"]:
        k = "sex:" + sx["sex"]
        if m.get(k):
            sx["intro"] = m[k]
            seen.add(k)
        for br in sx["branches"]:
            if m.get(br["id"]):
                br["intro"] = m[br["id"]]
                seen.add(br["id"])
    miss = sorted(set(m) - seen)
    if miss:
        print(f"[{uid}] 目錄介紹有 {len(miss)} 個鍵對不上目前的目錄（請更新 scripts/tree_intro.json）：", miss)


def ext3d_term(en: str) -> str:
    """IVALA 搜尋列用的英文名：去掉括號內容與結尾的 muscle(s)。"""
    t = re.sub(r"\s*\([^)]*\)", "", en)
    return re.sub(r"\s+muscles?$", "", t.strip()).strip()


def apply_ext3d(uid: str, d: dict) -> None:
    """scripts/ext3d.json：外部 3D 模型（IVALA Learn）的外連設定，寫進 meta.ext3d（使用者 2026-12-17）。
    只做外連：內容要各自用 VIN 帳號登入，不嵌入、不轉載。公開網址連不到單一肌肉，所以每個肌肉構造附一個搜尋用英文名（units），
    點連結時由 app.js 複製到剪貼簿。肌肉＝整理表標題含 match 的每一項（起止點、支配、作用那種表），加上 terms 列到的；skip 排除。
    預設英文名還是複合名稱（and、et、逗號、括號）就報錯，要在 terms 人工指定。沒有設定的單元拿掉 meta.ext3d。"""
    p = ROOT / "scripts" / "ext3d.json"
    cfg = (json.loads(p.read_text(encoding="utf-8")) if p.exists() else {}).get(uid)
    if not cfg:
        d.get("meta", {}).pop("ext3d", None)
        return
    terms, skip, match = cfg.get("terms", {}), set(cfg.get("skip", [])), cfg["match"]
    for k in terms:
        assert k in d["units"], f"[{uid}] ext3d：terms 的 {k} 不是這個單元的構造（請更新 scripts/ext3d.json）"
    units = {}
    for k, u in d["units"].items():
        heads = [f[0] for f in (u.get("content") or {}).get("facts") or []]
        if k not in terms and (k in skip or not all(any(m in h for h in heads) for m in match)):
            continue
        t = terms.get(k) or ext3d_term(u["en"])
        if k not in terms:
            bad = [x for x in (" and ", " et ", "(", ",") if x in t]
            assert not bad, f"[{uid}] ext3d：{k} 的英文名「{t}」是複合名稱，請在 scripts/ext3d.json 的 terms 補上"
        assert t, f"[{uid}] ext3d：{k} 沒有搜尋用英文名"
        units[k] = t
    d.setdefault("meta", {})["ext3d"] = {f: cfg[f] for f in ("name", "scene", "url", "join", "guide", "about")} | {"units": units}


def apply_table_groups(uid: str, d: dict) -> None:
    """scripts/table_groups.json：對照表分兩層（講義大段 → 小分組）並照學習順序排（使用者 2026-12-05：平鋪 30 個按鈕太亂）。
    每張表寫入 group、sub（必要時 short 短名）；表格 id 與設定要一一對上，否則報錯提醒更新。"""
    p = ROOT / "scripts" / "table_groups.json"
    cfg = json.loads(p.read_text(encoding="utf-8")) if p.exists() else {}
    groups = cfg.get(uid)
    if not groups or not d.get("tables"):
        return
    by = {t["id"]: t for t in d["tables"]}
    short = cfg.get("short", {}).get(uid, {})
    out = []
    for g in groups:
        for s in g["subs"]:
            for i in s["ids"]:
                assert i in by, f"[{uid}] table_groups.json：找不到對照表 {i}"
                t = by.pop(i)
                t.update({"group": g["name"], "sub": s["name"]})
                if short.get(i):
                    t["short"] = short[i]
                out.append(t)
    assert not by, f"[{uid}] 對照表沒有分組（請補進 scripts/table_groups.json）：{sorted(by)}"
    d["tables"] = out


def apply_en_content(uid: str, d: dict) -> None:
    """scripts/en_content.json：功能一句話與考點的英文版（使用者 2026-11-30 只要這兩項，其他內文維持中文）。
    每筆存翻譯時的中文；中文已改就不套（畫面只顯示中文），並印出提醒重譯。"""
    p = ROOT / "scripts" / "en_content.json"
    m = json.loads(p.read_text(encoding="utf-8")).get(uid) if p.exists() else None
    if not m:
        return
    stale = []
    for k, e in m.items():
        c = (d["units"].get(k) or {}).get("content")
        if not c:
            stale.append(k)
            continue
        if e["fnMain"][0] == c["fnMain"]:
            c["fnMainEn"] = e["fnMain"][1]
        else:
            stale.append(k + ".fnMain")
        zh = [x[1] for x in c["exam"]]
        en = dict(e["exam"])
        c["examEn"] = [en.get(z) for z in zh]
        stale += [f"{k}.exam{i}" for i, z in enumerate(zh) if z not in en]
    if stale:
        print(f"[{uid}] 功能／考點英文缺 {len(stale)} 筆（中文已改或新增，請更新 scripts/en_content.json）：", stale[:8])


def quiz_sig(q: dict) -> str:
    """題目中文內容的指紋：中文題目改了，舊的英譯就不能再套。"""
    src = [q["q"], q.get("opts"), q.get("explain"), q.get("keyConcepts"), q.get("rubric")]
    return hashlib.sha1(json.dumps(src, ensure_ascii=False, separators=(",", ":")).encode("utf-8")).hexdigest()[:12]


QIMG_STEMS = {  # 神經看圖指認題的三種固定題幹
    "看圖指認：圖中深色框（可能不只一處，皆為同一構造）是什麼？": "Identify on the figure: what is the structure in the dark box(es)? (There may be more than one box; all mark the same structure.)",
    "看圖指認：圖中深色框的標籤是哪一個構造？": "Identify on the figure: which structure is the label in the dark box?",
    "看圖指認：圖中深色框（引線指向處）的標籤是哪一個構造？": "Identify on the figure: which structure is the label in the dark box (where the leader line points)?",
}


def apply_en_quiz(uid: str, d: dict) -> None:
    """測驗全英文（使用者 2026-11-30）。翻譯在 scripts/en_quiz.json（每題存中文指紋 sig）；
    禽類「功能配構造」(av_fn_*) 與神經看圖指認 (qimg_*) 是程式產生的題目，直接用已查核的英文功能句與英文名重組。
    原本的中文詳解留在 explainZh（畫面放在英文詳解下面的小字）。中文改了或沒有英譯的題目維持中文並印出提醒。"""
    p = ROOT / "scripts" / "en_quiz.json"
    m = (json.loads(p.read_text(encoding="utf-8")).get(uid) or {}) if p.exists() else {}
    units, views, stale = d["units"], {}, []
    for fid, f in d["figs"].items():
        for v in f["views"]:
            views[fid + "|" + v["id"]] = v
    cap = lambda s: s[:1].upper() + s[1:]
    opt_en = lambda o: (re.search(r"（([^（）]*)）\s*$", o) or [None, None])[1]

    def auto(q):
        k = q["id"].split("_", 2)[2] if q["id"].startswith("av_fn_") else (q.get("target") or (q.get("units") or [None])[0])
        c = (units.get(k) or {}).get("content") or {}
        opts = [opt_en(o) for o in q["opts"]]
        if not c.get("fnMainEn") or not all(opts) or len(set(opts)) != len(opts):
            return None
        name = units[k]["en"]
        if q["id"].startswith("av_fn_"):
            if not q["q"].startswith("哪一個構造的主要功能是："):
                return None
            stem = c["fnMainEn"]
            for n in sorted({opts[q["ans"]], name, re.sub(r"\s*\(.*?\)\s*", " ", name).strip(), (re.search(r"\(([^)]+)\)", name) or [None, ""])[1]}, key=len, reverse=True):
                if len(n) > 1:  # 題幹不能出現自己的名字
                    pat = re.escape(n) if len(n) > 3 else r"(?<![A-Za-z])" + re.escape(n) + r"(?![A-Za-z])"  # 短縮寫（UVJ）只遮整個字，免得遮到別的字裡面
                    stem = re.sub(pat, "this structure", stem, flags=re.I)
            ex = (c.get("examEn") or [None])[0]
            return {"q": "Which structure has this main function: “" + stem + "”?", "opts": [cap(o) for o in opts],
                    "explain": cap(name) + ": " + c["fnMainEn"] + ("  Exam point: " + ex if ex else "")}
        if q["q"] not in QIMG_STEMS:
            return None
        v = views.get(str(q.get("fig")) + "|" + str(q.get("view"))) or {}
        return {"q": QIMG_STEMS[q["q"]], "opts": [cap(o) for o in opts], "explain": cap(name) + ": " + c["fnMainEn"] + (" (" + v["en"] + ")" if v.get("en") else "")}

    for q in d["quiz"]:
        e = auto(q) if re.match(r"av_fn_|qimg_", q["id"]) else m.get(q["id"])
        if not e or (e.get("sig") and e["sig"] != quiz_sig(q)):
            stale.append(q["id"])
            continue
        if q.get("opts") is not None:
            assert isinstance(e.get("opts"), list) and len(e["opts"]) == len(q["opts"]) == len(set(e["opts"])), f"[{uid}] 英譯題目 {q['id']} 的選項數不對或重複"
        for k in ("keyConcepts", "rubric"):
            if q.get(k):
                assert len(e.get(k) or []) == len(q[k]), f"[{uid}] 英譯題目 {q['id']} 的 {k} 條數不對"
                q[k] = e[k]
        q["explainZh"], q["q"], q["explain"] = q.get("explain") or "", e["q"], e["explain"]
        if q.get("opts") is not None:
            q["opts"] = e["opts"]
        if e.get("clozeAcceptAdd"):  # 填空：講義名與 NAV 別名都算對；原本接受的英文、中文答案照舊
            q["clozeAccept"] = list(dict.fromkeys((q.get("clozeAccept") or [q["clozeAns"]]) + e["clozeAcceptAdd"]))
    if stale:
        print(f"[{uid}] 題目英譯缺 {len(stale)} 題（維持中文；中文改過或新題，請更新 scripts/en_quiz.json）：", stale[:8])


def check_practice(uid: str, x: dict, units: dict) -> dict:
    """路徑・支配練習題的合約（runtime 的 #path 頁照這個結構畫）；不合就報錯中止組裝。"""
    def need(ok, msg):
        if not ok:
            raise AssertionError(f"[{uid}] scripts/practice/{uid}.json：{msg}")

    def unit_ok(where, u):
        need(u == "" or u in units, f"{where} 的 u「{u}」不是這個單元的構造 key（沒有對應就寫 \"\"）")

    paths, matches, cn = x.get("paths") or [], x.get("matches") or [], x.get("cn")
    ids = [g.get("id") for g in paths + matches]
    need(all(ids) and len(ids) == len(set(ids)), f"id 缺漏或重複：{ids}")
    for g in paths:
        st = g.get("stations") or []
        need(len(st) >= 4, f"路徑 {g['id']} 少於 4 站")
        need(sum(1 for s in st if s.get("cross")) <= 1, f"路徑 {g['id']} 有不只一站 cross")
        for i, s in enumerate(st):
            need(isinstance(s.get("en"), str) and s["en"].strip(), f"路徑 {g['id']} 第 {i + 1} 站沒有 en")
            need(isinstance(s.get("accept", []), list), f"路徑 {g['id']} 第 {i + 1} 站的 accept 不是清單")
            unit_ok(f"路徑 {g['id']} 第 {i + 1} 站", s.get("u", ""))
    for g in matches:
        pr, opts = g.get("pairs") or [], g.get("options") or []
        need(len(pr) >= 3, f"配對 {g['id']} 少於 3 對")
        need(len(opts) == len(set(opts)), f"配對 {g['id']} 的 options 重複")
        for p in pr:
            need(isinstance(p.get("a"), str) and p["a"].strip(), f"配對 {g['id']} 有一對沒有 a")
            need(p.get("b") in opts, f"配對 {g['id']} 的「{p.get('b')}」不在 options")
            unit_ok(f"配對 {g['id']}「{p['a']}」", p.get("u", ""))
        need(len({p["b"] for p in pr}) >= 2, f"配對 {g['id']} 的 b 只有一種")
    if cn is not None:
        it = cn.get("items") or []
        need(len(it) == 12, f"cn.items 要剛好 12 筆，現在 {len(it)}")
        for c in it:
            need(all(isinstance(c.get(k), bool) for k in ("m", "s", "p")), f"cn {c.get('n')} 的 m／s／p 都要是 true／false")
            need(c["m"] or c["s"] or c["p"], f"cn {c.get('n')} 的 m／s／p 至少一個 true")
            need(isinstance(c.get("en"), str) and c["en"].strip(), f"cn {c.get('n')} 沒有 en")
            unit_ok(f"cn {c.get('n')}", c.get("u", ""))
    return x


def apply_practice(uid: str, d: dict) -> None:
    """scripts/practice/<unit>.json（路徑排序／填空、支配配對、十二對腦神經）驗證後整份放進 d["practice"]；沒有這個檔的單元不留 practice。
    要在 unit_merge 之後（u 對的是最後的構造 key）、final_text 之前（中文一起走台灣用語與簡體字檢查）。"""
    p = ROOT / "scripts" / "practice" / f"{uid}.json"
    if not p.exists():
        d.pop("practice", None)
        return
    d["practice"] = check_practice(uid, json.loads(p.read_text(encoding="utf-8")), d["units"])


def final_text(uid: str, d: dict) -> str:
    """寫檔前最後一步：大陸用語／異體字換成台灣用語（scripts/zh_terms.py），再檢查簡體字與用語表都是 0。"""
    n = zh_terms.apply(d)
    if n:
        print(f"[{uid}] 台灣用語：改了 {n} 個字串")
    text = json.dumps(d, ensure_ascii=False, separators=(",", ":"))
    bad = SIMPLIFIED.findall(text)
    assert not bad, f"[{uid}] 資料含簡體字：{sorted(set(bad))[:10]}"
    left = zh_terms.find(d)
    assert not left, f"[{uid}] 資料含大陸用語：{left[:10]}"
    return text


def patch(only) -> None:
    """--patch：講義來源（repo 外）不在手邊時，把可重複套用、不需重組的覆寫層直接套到已組好的 <unit>/data.js：
    內容修正（content_fixes.json 裡還沒套的單元修正）、英文對照（en_labels.json）、目錄介紹（tree_intro.json）、練習題（practice/<unit>.json）、
    3D 外連（ext3d.json）、台灣用語（zh_terms.py）。
    其他層（題目修正、框、分級、en_content、en_quiz、quiz_extra 等）要完整組裝。"""
    for uid, *_ in UNITS:
        if only and uid not in only:
            continue
        p = ROOT / uid / "data.js"
        d = load_data(p)
        n = apply_fixes(uid, d, patch=True)
        if n:
            print(f"[{uid}] 修正層：補套 {n} 筆")
        apply_en(uid, d)
        apply_tree_intro(uid, d)
        apply_practice(uid, d)
        apply_ext3d(uid, d)
        p.write_text("window.VR_DATA = " + final_text(uid, d) + ";\n", encoding="utf-8")
        print(f"[{uid}] --patch 完成")


def build_unit(uid, zh, latin, src: Path, store) -> dict:
    data_p = src / "app" / "data.js"
    if not data_p.exists():
        print(f"[{uid}] 略過：找不到 {data_p}")
        return {"id": uid, "name": zh, "latin": latin, "ready": False}
    d = load_data(data_p)
    meta = d.setdefault("meta", {})
    if store and not meta.get("store"):
        meta["store"] = store
    meta.update({"module": uid, "imgBase": "./"})
    if uid == "bone":  # 骨骼跑台考是「實物上標一處、寫名稱」：開指認頁（填空／選擇、整張圖順逆時針巡覽）
        meta["spot"] = True
    extra_p = ROOT / "scripts" / "extra_units.json"  # 整合站補上的構造（例如母畜尿道）；要在修正層與框改配之前加進來
    for k, u in (json.loads(extra_p.read_text(encoding="utf-8")).get(uid, {}) if extra_p.exists() else {}).items():
        assert k not in d["units"] and u["key"] == k, f"[{uid}] extra_units：{k} 和既有構造重複或 key 不一致"
        d["units"][k] = u
    apply_fixes(uid, d)
    apply_mark_fixes(uid, d)
    apply_emph_fixes(uid, d)
    apply_en(uid, d)
    apply_en_content(uid, d)
    apply_tree_intro(uid, d)
    apply_table_groups(uid, d)
    if uid in box_rules.TIDY_UNITS:  # 依管理員校正歸納的框規則（補邊、併重複框）；雲端校正過的圖執行時整張覆蓋，不受影響
        print(f"[{uid}] 標籤框規則：", box_rules.tidy(d, src))
    align_tiers(uid, d)
    extra = sorted((ROOT / "scripts" / "quiz_extra" / uid).glob("r*.json")) if (ROOT / "scripts" / "quiz_extra" / uid).exists() else []
    extra = [f for f in extra if f.with_name(f.stem + ".review.md").exists()]  # 只收已經過獨立審查的輪次
    for f in extra:  # 人工補題（每輪一個檔，q_ai_cl_* 附加在原題庫後面；格式檢查在 tests/quiz_extra.test.mjs）
        d["quiz"] += json.loads(f.read_text(encoding="utf-8"))
    ids = [q["id"] for q in d["quiz"]]
    assert len(ids) == len(set(ids)), f"[{uid}] 題目 id 重複"
    if meta.get("spot"):
        d["quiz"] = []  # 使用者要求：骨骼不要文字題，測驗只留圖上指認（填空／4、6 選 1，隨機或整張圖順逆時針）
    if not meta.get("quizEn"):  # 肌肉、神經重建版的題庫本來就用英文寫（另附中文詳解），不走中翻英對照
        apply_en_quiz(uid, d)
    quiz_units.apply(uid, d)  # 題目↔構造單元人工校正（原本依配圖取標記，配錯圖就連錯單元）；考古重點對應會用到，要在 exam_style 之前
    exam_style.apply(uid, d)  # 考古題風格：短題幹短選項、考古整理補題、補充投影片（scripts/exam_style.json）
    print(f"[{uid}] 單元合併：", unit_merge.apply(uid, d))  # 別名重複的單元併成一個、開口／部位單元跨物種改指主構造（scripts/unit_merge.json）；要在最後，前面各層還認得舊 key
    apply_practice(uid, d)
    apply_ext3d(uid, d)
    meta.setdefault("title", "獸醫" + zh + "解剖圖譜")
    if uid == "neuro":  # 神經內容由撰寫的同一個模型對照講義查核，徽章說明要照實寫
        meta.setdefault("verifyNote", "名詞與要點已對照上課講義文字層；內容由 AI 撰寫並自行查核，尚未經獨立審閱")
    out = ROOT / uid
    missing = 0
    for fig in d["figs"].values():
        for v in fig["views"]:
            img = v["img"]
            s = src / img
            if not s.exists():
                missing += 1
                continue
            rel = Path(img).with_suffix(".webp")
            to_webp(s, out / rel)
            v["img"] = rel.as_posix()
    text = final_text(uid, d)
    assert missing == 0, f"[{uid}] 有 {missing} 張圖片找不到"
    (out / "data.js").write_text("window.VR_DATA = " + text + ";\n", encoding="utf-8")
    link = '\n      <a href="#tables" data-p="tables">對照表</a>' if d.get("tables") else ""
    quiz_link = '<a href="#spot" data-p="spot">刷題</a>' if meta.get("spot") else '<a href="#quiz" data-p="quiz">刷題</a>'  # 和手機分頁、頁面標題同名（b6 D11）
    if meta.get("spotToo"):  # 肌肉：考試有「圖上標號寫名稱」，文字題之外再給看圖指認
        quiz_link += '\n      <a href="#spot" data-p="spot">看圖指認</a>'
    if d.get("practice"):  # 路徑排序／填空、支配配對（scripts/practice/<unit>.json）；--patch 不重寫 index.html，加了練習檔的單元要手動補這一行
        quiz_link += '\n      <a href="#path" data-p="path">路徑・支配</a>'
    sp_link = "" if meta.get("noSp") else '      <a href="#sp" data-p="sp">跨物種</a>'  # 肌肉、神經沒有跨物種表，改用單元裡的整理表與對照表
    (out / "index.html").write_text(TEMPLATE.format(id=uid, title=meta["title"], tables_link=link, quiz_link=quiz_link, sp_link=sp_link), encoding="utf-8")
    total = unit_merge.study_total(d)  # 首頁進度分母＝排得進複習的構造數（和 unit_merge.sync_total 同一支）
    print(f"[{uid}] 單元 {len(d['units'])}（可學 {total}）、圖版 {sum(len(f['views']) for f in d['figs'].values())}、題目 {len(d['quiz'])}")
    return {"id": uid, "name": zh, "latin": latin, "ready": True, "ls": meta["store"]["ls"], "db": meta["store"].get("db", ""), "lsV1": meta["store"].get("lsV1", ""), "total": total, "noFrame": unit_merge.no_frame(d), "title": meta["title"]}


def main() -> None:
    only = None
    if "--only" in sys.argv:
        only = set(sys.argv[sys.argv.index("--only") + 1].split(","))
    if "--patch" in sys.argv:
        return patch(only)
    reg_p = ROOT / "shared" / "units.js"
    prev = {}
    if reg_p.exists():
        prev = {u["id"]: u for u in json.loads(reg_p.read_text(encoding="utf-8").split("=", 1)[1].rstrip().rstrip(";"))}
    reg = []
    for uid, zh, latin, src, store in UNITS:
        if src is None:
            reg.append({"id": uid, "name": zh, "latin": latin, "ready": False})
        elif only and uid not in only and uid in prev:
            reg.append(prev[uid])
        else:
            reg.append(build_unit(uid, zh, latin, src, store))
    reg_p.write_text("window.HUB_UNITS = " + json.dumps(reg, ensure_ascii=False, indent=1) + ";\n", encoding="utf-8")
    print("已寫入", reg_p)
    print(f"快取版本號：更新 {cache_bust.apply(ROOT)} 個頁面")  # index.html 引用加 ?v=內容雜湊，改版後 iPad 不會拿到舊的 app.js／data.js
    # 講義圖加密檔（公開 repo 只放這個）；沒有金鑰的電腦略過，不影響本機預覽
    if (ROOT.parent / "_private_backups" / "hub_image_key.txt").exists():
        import subprocess
        subprocess.run(["node", str(ROOT / "scripts" / "encrypt_images.mjs")], check=True)
    else:
        print("沒有講義圖金鑰（../_private_backups/hub_image_key.txt），略過 images.enc 更新")


if __name__ == "__main__":
    main()
