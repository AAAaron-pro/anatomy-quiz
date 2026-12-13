"""網站 icon 產生器（腳印＋VM）：python3 scripts/make_icons.py

產生：
- icons/icon-0.svg … icons/icon-6.svg：一週七組配色，數字＝JS 的 new Date().getDay()（0＝星期日），shared/icon.js 依當天換
- 根目錄 icon.svg：靜態預設（JS 沒跑時用），配色 F
只用標準函式庫，不依賴第三方套件。

PNG 不由這支產生，改圖或改色後另外跑 bash scripts/make_icon_pngs.sh（用 headless Chrome 把上面的 svg 輸出成）：
- icons/icon-0.png … icons/icon-6.png：192×192，圓角外透明（給不吃 SVG icon 的瀏覽器）
- icon-512.png：F，512×512，圓角外透明
- apple-touch-icon.png：F，180×180，整張鋪滿底色、沒有 alpha（iOS 會自己裁圓角）
"""
from pathlib import Path

# ---- 造型（viewBox 0 0 64 64）----
# 趾墊：雙舌火焰（尖端朝上、往右偏），每個趾墊的 (cx, cy, 旋轉角, 內側兩趾?, 左右 -1/1)
FLAME = ('M0.5 -11.5C1.5 -7.5 5.2 -5 5.2 0.4C5.2 3.6 2.9 5.8 0 5.8C-2.9 5.8 -5.2 3.6 -5.2 0.4'
         'C-5.2 -2.2 -3.6 -3.6 -2.6 -5.6C-2.2 -4.4 -1.6 -3.8 -0.8 -3.4C-1.6 -6.4 -0.8 -9.4 0.5 -11.5Z')
INNER = 'M0 -2.6C1.3 -0.8 2.5 0.5 2.5 2.2A2.5 2.5 0 0 1 -2.5 2.2C-2.5 0.5 -1.3 -0.8 0 -2.6Z'  # 內焰
TOES = [(10.5, 27, -38, 0, -1), (24, 16, -10, 1, -1), (40, 16, 10, 1, 1), (53.5, 27, 38, 0, 1)]
LEGS = 'M20 55.5V30M44 30V55.5'   # 掌墊字母 M 的兩條腿
V = 'M20 30 32 50.5 44 30'        # 中間的 V

# ---- 配色：底, M 兩腿, V, 趾墊（外焰）, 內焰 ----
PAL = {
    'E': ('#a34f4b', '#f6efe6', '#ffcf3f', '#f6efe6', '#ffcf3f'),  # 霧紅底＋亮黃
    'J': ('#a34f4b', '#f6efe6', '#ffcf3f', '#ffcf3f', '#a34f4b'),  # 霧紅底＋亮黃連趾墊
    'F': ('#2c3442', '#c3cad4', '#ff6b5c', '#ff6b5c', '#ffd27a'),  # 深灰藍底＋亮珊瑚（靜態預設）
    'H': ('#4f4658', '#d9d2de', '#ff8a3d', '#d9d2de', '#ff8a3d'),  # 霧紫灰底＋亮橘
    'I': ('#23282b', '#c98480', '#ffd23f', '#c98480', '#ffd23f'),  # 深墨底＋霧玫瑰＋亮黃
    'K': ('#4d6072', '#e3e8ec', '#ffd23f', '#e3e8ec', '#ffd23f'),  # 霧藍底＋灰白＋亮黃 V
    'L': ('#5e5049', '#e6dcd3', '#4fd0e6', '#e6dcd3', '#4fd0e6'),  # 暖灰棕底＋米灰＋亮水藍 V
}
# 星期對應（索引＝getDay()）：日 L、一 E、二 F、三 H、四 K、五 J、六 I
WEEK = ['L', 'E', 'F', 'H', 'K', 'J', 'I']
DEFAULT = 'F'

ROOT = Path(__file__).resolve().parents[1]


def toes(col, inner_col):
    s = []
    for cx, cy, rot, inner, side in TOES:
        k = 1.0 if inner else 0.82  # 外側兩趾小一點
        t = f'transform="translate({cx} {cy}) rotate({rot}) scale({k * side:.2f} {k})"'
        s.append(f'<path d="{FLAME}" {t} fill="{col}"/>')
        s.append(f'<path d="{INNER}" {t} fill="{inner_col}"/>')
    return ''.join(s)


def icon(tile, legs, v, toe, inner):
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
<rect width="64" height="64" rx="14" fill="{tile}"/>
{toes(toe, inner)}
<g fill="none" stroke-width="6.2" stroke-linecap="round" stroke-linejoin="round">
<path d="{LEGS}" stroke="{legs}"/>
<path d="{V}" stroke="{v}"/>
</g></svg>
'''


def build(root: Path = ROOT) -> list[Path]:
    """寫出全部 svg，回傳寫了哪些檔（測試會傳暫存目錄進來比對）。"""
    (root / 'icons').mkdir(parents=True, exist_ok=True)
    out = []
    for day, key in enumerate(WEEK):
        p = root / 'icons' / f'icon-{day}.svg'
        p.write_text(icon(*PAL[key]), encoding='utf-8')
        out.append(p)
    p = root / 'icon.svg'
    p.write_text(icon(*PAL[DEFAULT]), encoding='utf-8')
    out.append(p)
    return out


if __name__ == '__main__':
    for p in build():
        print(p.relative_to(ROOT))
