#!/usr/bin/env bash
# 網站 icon 的 PNG：先跑 python3 scripts/make_icons.py 產生 svg，再跑 bash scripts/make_icon_pngs.sh
# 用 headless Chrome 把 svg 截圖成 PNG（Chrome 印出的 proxy／元件錯誤訊息可忽略）：
# - icons/icon-0.png … icon-6.png：192×192，圓角外透明
# - icon-512.png：icon.svg（F），512×512，圓角外透明
# - apple-touch-icon.png：F，180×180，拿掉圓角、整張鋪滿底色，再用 PIL 去掉 alpha（iOS 不吃透明）
# 需要：google-chrome（或用 CHROME 指定路徑）、python3＋Pillow。暫存檔放 /tmp/iconrender3，不留在 repo。
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd)
CHROME=${CHROME:-/usr/bin/google-chrome}
TMP=/tmp/iconrender3
mkdir -p "$TMP"

shot() { # $1＝svg，$2＝邊長，$3＝輸出 png，$4＝transparent 時背景透明
  local html="$TMP/page.html" bg=()
  [ "${4:-}" = transparent ] && bg=(--default-background-color=00000000)
  cp "$1" "$TMP/in.svg"
  printf '<!doctype html><html><head><style>html,body{margin:0;padding:0;background:transparent}img{display:block;width:%spx;height:%spx}</style></head><body><img src="in.svg"></body></html>' "$2" "$2" > "$html"
  "$CHROME" --headless=new --no-sandbox --disable-gpu --hide-scrollbars --force-device-scale-factor=1 \
    "${bg[@]}" --window-size="$2,$2" --screenshot="$3" "file://$html" >/dev/null 2>&1
  [ -s "$3" ] || { echo "截圖失敗：$3" >&2; exit 1; }
}

for d in 0 1 2 3 4 5 6; do shot "$ROOT/icons/icon-$d.svg" 192 "$ROOT/icons/icon-$d.png" transparent; done
shot "$ROOT/icon.svg" 512 "$ROOT/icon-512.png" transparent
sed 's/ rx="14"//' "$ROOT/icon.svg" > "$TMP/square.svg"
shot "$TMP/square.svg" 180 "$TMP/apple.png"
python3 - "$TMP/apple.png" "$ROOT/apple-touch-icon.png" <<'EOF'
import sys
from PIL import Image
Image.open(sys.argv[1]).convert('RGB').save(sys.argv[2], optimize=True)
EOF
echo "PNG 完成"
