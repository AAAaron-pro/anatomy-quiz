#!/usr/bin/env bash
# Pages 部署前處理（pages.yml 呼叫；tests/pages_prep.test.sh 用假 _site 測）。參數：網站資料夾（裡面有 preview/）。
# 預覽版：解除單元上鎖、本機紀錄改用 Preview_ 前綴（不和正式版共用 localStorage／IndexedDB）。
# 正式版：拿掉上鎖單元的 data.js 與 images.enc。格式不對就中止部署（寧可不部署，也不要把上鎖單元放出去）。
set -euo pipefail
S=$1
locked() { grep -oE "var LOCKED = \[[^]]*\]" "$1" | grep -oE "'[a-z0-9_-]+'" | tr -d "'"; }
if [ -d "$S/preview" ]; then
  f=$S/preview/shared/release.js
  if [ -f "$f" ]; then
    sed -i -E 's/(var LOCKED = )\[[^]]*\]/\1[]/' "$f"
    grep -q "var LOCKED = \[\];" "$f" || { echo "預覽版解鎖失敗：$f 格式不對"; exit 1; }
  fi
  for d in "$S"/preview/*/data.js "$S/preview/shared/units.js"; do
    [ -f "$d" ] && sed -i -E 's/"(db|ls|lsV1)": ?"Vet/"\1":"Preview_Vet/g' "$d"
  done
fi
r=$S/shared/release.js
if [ -f "$S/shared/units.js" ]; then # 正式版是整合站（不是舊版單檔）才需要上鎖
  [ -f "$r" ] && grep -q "var LOCKED = \[" "$r" || { echo "正式版缺 shared/release.js 或格式不對，中止部署"; exit 1; }
  for m in $(locked "$r"); do echo "正式版上鎖：$m"; rm -rf "$S/$m/data.js" "$S/$m/images.enc"; done
fi
rm -rf "$S/.git" "$S/preview/.git" "$S/.github" "$S/preview/.github"
