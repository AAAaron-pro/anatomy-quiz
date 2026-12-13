"""網站 icon 的合約：python3 tests/icon_test.py（只讀檔，不改 repo）
- 七個頁面的 <head> 都掛同一組 icon（icon.svg、icon-512.png、apple-touch-icon.png），連結指到的檔案都在
- assemble.py 的 TEMPLATE 也有這三行（單元頁是它產生的，重跑後不會掉）
- 舊的 favicon.png／favicon.svg 不再被任何 .html 引用（legacy/ 不算）
- icon-512.png 是 512×512、apple-touch-icon.png 是 180×180（讀 PNG 檔頭）
- 每天換配色：icons/icon-0..6.svg／.png 都在、png 是 192×192；七頁與 TEMPLATE 都掛 shared/icon.js
- scripts/make_icons.py 產生到暫存目錄的 svg 與 repo 裡的一模一樣（產物與產生器一致，不寫 repo）
"""
import re
import struct
import importlib.util
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PAGES = ["index.html", "notes/index.html", "bone/index.html", "repro/index.html",
         "avian/index.html", "neuro/index.html", "muscle/index.html"]

errs = []


def check(ok, msg):
    if not ok:
        errs.append(msg)


def links(prefix):
    return [
        f'<link rel="icon" type="image/svg+xml" href="{prefix}icon.svg">',
        f'<link rel="icon" type="image/png" sizes="512x512" href="{prefix}icon-512.png">',
        f'<link rel="apple-touch-icon" href="{prefix}apple-touch-icon.png">',
    ]


for rel in PAGES:
    p = ROOT / rel
    s = p.read_text(encoding="utf-8")
    head = s.split("</head>", 1)[0]
    prefix = "" if rel == "index.html" else "../"
    for ln in links(prefix):
        check(ln in head, f"{rel} 的 <head> 少了 {ln}")
        href = re.search(r'href="([^"]+)"', ln).group(1)
        check((p.parent / href).resolve().is_file(), f"{rel} 的 {href} 指到的檔案不存在")

tpl = (ROOT / "scripts/assemble.py").read_text(encoding="utf-8")
m = re.search(r'TEMPLATE = """(.*?)"""', tpl, re.S)
check(m is not None, "assemble.py 找不到 TEMPLATE")
if m:
    for ln in links("../"):
        check(ln in m.group(1), f"assemble.py 的 TEMPLATE 少了 {ln}")

for p in ROOT.rglob("*.html"):
    parts = p.relative_to(ROOT).parts
    if parts[0] in ("legacy", ".git", "node_modules"):
        continue
    s = p.read_text(encoding="utf-8", errors="replace")
    check(not re.search(r"favicon\.(png|svg)", s), f"{p.relative_to(ROOT)} 還引用舊的 favicon")


def png_size(path):
    b = path.read_bytes()[:24]
    if b[:8] != b"\x89PNG\r\n\x1a\n" or b[12:16] != b"IHDR":
        return None
    return struct.unpack(">II", b[16:24])


for name, size in [("icon-512.png", (512, 512)), ("apple-touch-icon.png", (180, 180))]:
    p = ROOT / name
    if not p.is_file():
        errs.append(f"{name} 不存在")
        continue
    got = png_size(p)
    check(got == size, f"{name} 尺寸是 {got}，應該是 {size}")

check((ROOT / "icon.svg").is_file(), "icon.svg 不存在")
check(not (ROOT / "favicon.png").exists() and not (ROOT / "favicon.svg").exists(), "根目錄還有舊的 favicon 檔")

# ---- 每天換配色 ----
for d in range(7):
    svg, png = ROOT / f"icons/icon-{d}.svg", ROOT / f"icons/icon-{d}.png"
    check(svg.is_file(), f"icons/icon-{d}.svg 不存在")
    if not png.is_file():
        errs.append(f"icons/icon-{d}.png 不存在")
    else:
        got = png_size(png)
        check(got == (192, 192), f"icons/icon-{d}.png 尺寸是 {got}，應該是 (192, 192)")

for rel in PAGES:
    head = (ROOT / rel).read_text(encoding="utf-8").split("</head>", 1)[0]
    prefix = "" if rel == "index.html" else "../"
    check(re.search(rf'<script src="{re.escape(prefix)}shared/icon\.js(\?v=[0-9a-f]+)?"></script>', head),
          f"{rel} 的 <head> 沒有掛 {prefix}shared/icon.js")
if m:
    check('<script src="../shared/icon.js"></script>' in m.group(1), "assemble.py 的 TEMPLATE 沒有掛 ../shared/icon.js")
check((ROOT / "shared/icon.js").is_file(), "shared/icon.js 不存在")

spec = importlib.util.spec_from_file_location("make_icons", ROOT / "scripts/make_icons.py")
mk = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mk)
with tempfile.TemporaryDirectory() as tmp:
    for out in mk.build(Path(tmp)):
        rel = out.relative_to(tmp)
        cur = ROOT / rel
        check(cur.is_file() and cur.read_bytes() == out.read_bytes(),
              f"{rel.as_posix()} 和 scripts/make_icons.py 的產物不同（改了產生器要重跑它，再跑 make_icon_pngs.sh）")

print("\n".join(errs) or "OK")
sys.exit(1 if errs else 0)
