"""介面用詞一致（b6 D11，使用者 12-10）：python3 tests/ui_terms_test.py
- 「單元」只指骨骼、生殖、禽類、神經、肌肉五個模組；講義上的一個個構造一律叫「構造」
  （頂列、側欄分頁、複習／總覽統計、錯題本分頁、速查、詳解下的筆記按鈕、臨時筆記的「加到…筆記卡」）
- 刷題頁：頂列、手機分頁、頁面標題都叫「刷題」（計時的「10／30 分鐘測驗」是模式名，照舊）
- 組裝樣板（scripts/assemble.py）與五個單元頁 index.html 一致
"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
errs = []
app = (ROOT / "runtime" / "app.js").read_text(encoding="utf-8")
qn = (ROOT / "shared" / "quicknotes.js").read_text(encoding="utf-8")
asm = (ROOT / "scripts" / "assemble.py").read_text(encoding="utf-8")


def code(s: str) -> str:
    """去掉 // 與 /* */ 註解（只看字串）。"""
    s = re.sub(r"/\*.*?\*/", "", s, flags=re.S)
    return "\n".join(re.sub(r"(^|[;{}),\s])//(?!/).*$", r"\1", ln) for ln in s.split("\n"))


# 指構造的舊字串：一個都不能留
OLD = ["本圖單元", "單元索引", "那個單元的「部位細節」", "看那個單元的跨物種表", ">單元頁</a>", "個單元</h3>", "加到哪些單元", "加到單元</button>",
       "單一單元複習", "今日新單元", "已學單元", "新單元學完", "每日新單元", "<em>單元</em>", ">新單元</span>", ">看單元</a>", "弱點單元",
       "個新單元", "個單元</p>", "找不到符合的單元", "' 個單元 · '", "答錯的單元", "還沒加到單元的草稿", "轉入新版單元",
       "<h1>測驗</h1>", "<h1>測驗：圖上指認</h1>", "在「測驗」作答後", "4. 測驗："]
for o in OLD:
    if o in code(app):
        errs.append(f"app.js 還有「{o}」")
for o in ["加到這些單元", "沒加到單元的筆記", "沒有對到單元", "要加到的單元", "要加到哪個單元", "選單元，"]:
    if o in code(qn):
        errs.append(f"shared/quicknotes.js 還有「{o}」")
# 新字串都在（拿掉修正就會失敗）
for n in ["'本圖構造'", "'構造索引'", "<span>今日新構造</span>", "['units', '弱點構造', nu]", "<h1>刷題</h1>", "<h1>刷題：圖上指認</h1>", "['drill', '刷題', "]:
    if n not in app:
        errs.append(f"app.js 少了「{n}」")
for f in ["bone", "repro", "avian", "neuro", "muscle"]:
    h = (ROOT / f / "index.html").read_text(encoding="utf-8")
    nav = re.search(r'<nav class="pages".*?</nav>', h, re.S).group(0)
    labels = re.findall(r'data-p="(\w+)">([^<]+)', nav)
    want = dict(labels)
    if want.get("unit") != "構造":
        errs.append(f"{f}/index.html 頂列 #unit 應叫「構造」：{want.get('unit')}")
    q = want.get("spot") if f == "bone" else want.get("quiz")
    if q != "刷題":
        errs.append(f"{f}/index.html 頂列刷題頁應叫「刷題」：{labels}")
    if 'aria-label="單元內容"' in h:
        errs.append(f"{f}/index.html 右側檢視器還叫「單元內容」")
for o in ['data-p="unit">單元</a>', 'data-p="quiz">測驗</a>', 'data-p="spot">測驗</a>', 'aria-label="單元內容"']:
    if o in asm:
        errs.append(f"assemble.py 樣板還有「{o}」")
print("\n".join(errs) or "OK")
sys.exit(1 if errs else 0)
