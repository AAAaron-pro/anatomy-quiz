#!/usr/bin/env bash
# 首頁開場影片（shared/gate.js 的影片版）：產生 media/gate/ 的四個檔。
#   gate-l.mp4（1600×900 橫）、gate-p.mp4（900×1600 直）、gate-l.jpg、gate-p.jpg（閒置畫面＝影片第一格）
#
# 用法：
#   bash scripts/make_gate_media.sh frames <目錄>   正式版：<目錄>/landscape/0001.png… 與 <目錄>/portrait/0001.png…（24 fps 的逐格算圖，數字從 0001 起連號）
#   bash scripts/make_gate_media.sh stills <目錄>   暫代版：用幾張靜態圖交叉淡入淡出拼成一支（左上燒上「暫代影片」）
#                                                  <目錄> 裡要有 A3_idle_、B3_lit_、C1_cracks_、C2_break_ 各一張 {landscape,portrait}.png
#
# 影片規格（換正式版時照這個做，檔名與尺寸不變，gate.js 才不用改）：
# - 第一格就是閒置的樣子（不含停頓），動作從第一格之後馬上開始；最後約 0.25 秒是純白 #ffffff（要和 index.html 的 #flash 同色）
# - H.264、yuv420p、main profile、+faststart（moov 放在檔頭，下載一點就能開始播）、沒有音軌、24 fps
# - 顏色標成 BT.709（limited range），JPG 用同一張來源圖，播放時從靜態圖換到影片不會跳色
# - 畫面裡的位置（來源像素）：橫——掌印方框 450×450、中心 (800, 423)、地面線 y＝756；直——中心 (450, 752)、地面線 y＝1085
#   （gate.js 的 SRC 表用這些數字把按鈕、提示字、快捷鈕對到畫面上；算圖構圖改了要一起改）
# - crf 21、preset slow；每支盡量 4 MB 以內（太大就把 CRF 調高一點，例如 CRF=23 bash …）
# 換完檔案後把 shared/gate.js 的 MEDIA_V 加 1（瀏覽器才不會拿快取裡的舊影片），再跑 python3 scripts/cache_bust.py。
#
# 需要：ffmpeg（libx264、drawtext）；暫代版的字型用文泉驛正黑（FONT 可改）。只開 2 個執行緒，不搶其他工作的 CPU。
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd)
OUT=${OUT:-$ROOT/media/gate}
CRF=${CRF:-21}
FPS=24
FONT=${FONT:-/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc}
MODE=${1:-}; SRC=${2:-}
[ -n "$MODE" ] && [ -d "$SRC" ] || { sed -n '5,9p' "$0" >&2; exit 2; }
mkdir -p "$OUT"
FF=(nice -n 10 ffmpeg -hide_banner -loglevel error -y)
COLOR=(-colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv)
ENC=(-an -c:v libx264 -preset slow -crf "$CRF" -profile:v main -pix_fmt yuv420p "${COLOR[@]}" -r "$FPS" -movflags +faststart -threads 2)
TOYUV="scale=out_color_matrix=bt709:out_range=tv,format=yuv420p" # RGB → YUV 一律用 BT.709

# 暫代標記：左上一塊半透明黑底白字。網頁用「蓋滿」會裁掉邊緣（4:3 平板裁左右、超寬視窗裁上下），所以往內縮一段才不會被裁掉；$2、$3＝x、y（來源像素）
label() { echo "drawtext=fontfile=$FONT:text='暫代影片':fontsize=$1:fontcolor=white@0.92:box=1:boxcolor=black@0.55:boxborderw=$(( $1 / 3 )):x=$2:y=$3"; }

# $1＝l／p，$2＝輸出寬，$3＝高
make_frames() {
  local o=$1 w=$2 h=$3 dir; dir=$SRC/$([ "$o" = l ] && echo landscape || echo portrait)
  "${FF[@]}" -framerate "$FPS" -start_number 1 -i "$dir/%04d.png" -vf "scale=${w}:${h},$TOYUV" "${ENC[@]}" "$OUT/gate-$o.mp4"
  "${FF[@]}" -i "$dir/0001.png" -vf "scale=${w}:${h}" -frames:v 1 -q:v 2 "$OUT/gate-$o.jpg"
}

# 暫代版時間表（秒）：A3→B3 交叉淡化 0–1.2 → 停 → C1 2.6–3.4 → C2 3.8–4.4 → 4.4 起轉白、5.15 全白 → 停在白色到 5.4
make_stills() {
  local o=$1 w=$2 h=$3 sfx fs; sfx=$([ "$o" = l ] && echo landscape || echo portrait); fs=$([ "$o" = l ] && echo '30 240 200' || echo '34 110 200')
  local in=(-loop 1 -framerate "$FPS" -t 1.2 -i "$SRC/A3_idle_$sfx.png"
            -loop 1 -framerate "$FPS" -t 3.4 -i "$SRC/B3_lit_$sfx.png"
            -loop 1 -framerate "$FPS" -t 1.8 -i "$SRC/C1_cracks_$sfx.png"
            -loop 1 -framerate "$FPS" -t 1.35 -i "$SRC/C2_break_$sfx.png"
            -f lavfi -t 1.1 -i "color=c=white:s=${w}x${h}:r=$FPS")
  local fc="[0]format=rgb24,scale=${w}:${h},setsar=1[a];[1]format=rgb24,scale=${w}:${h},setsar=1[b];[2]format=rgb24,scale=${w}:${h},setsar=1[c];[3]format=rgb24,scale=${w}:${h},setsar=1[d];[4]format=rgb24,setsar=1[e];"
  fc+="[a][b]xfade=transition=fade:duration=1.2:offset=0[ab];[ab][c]xfade=transition=fade:duration=0.8:offset=2.6[abc];"
  fc+="[abc][d]xfade=transition=fade:duration=0.6:offset=3.8[abcd];[abcd][e]xfade=transition=fade:duration=0.75:offset=4.4[all];"
  # 全白那段不燒字（最後一格要是純白，和 #flash 一樣）
  fc+="[all]$(label $fs):enable='lt(t,4.4)',tpad=stop_mode=clone:stop_duration=0.5,trim=end_frame=$(( (54 * FPS + 5) / 10 )),$TOYUV[v]"
  "${FF[@]}" "${in[@]}" -filter_complex "$fc" -map "[v]" "${ENC[@]}" "$OUT/gate-$o.mp4"
  # 閒置畫面＝第一格：同一張 A3 加同一個標記
  "${FF[@]}" -i "$SRC/A3_idle_$sfx.png" -vf "format=rgb24,scale=${w}:${h},$(label $fs)" -frames:v 1 -q:v 2 "$OUT/gate-$o.jpg"
}

case "$MODE" in
  frames) make_frames l 1600 900; make_frames p 900 1600 ;;
  stills) make_stills l 1600 900; make_stills p 900 1600 ;;
  *) echo "第一個參數要是 frames 或 stills" >&2; exit 2 ;;
esac
ls -l "$OUT"
