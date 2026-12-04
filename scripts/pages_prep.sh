#!/usr/bin/env bash
# Pages 部署前處理（pages.yml 呼叫；tests/pages_prep.test.sh 用假 _site 測）。參數：網站資料夾（裡面可有 preview/）。
# 正式版與預覽版一樣上鎖（2026-11-30 使用者決定）：拿掉上鎖單元的 data.js 與 images.enc，上鎖單元只在本機看。
# 例外：release.js 的 LOCKED_PROD 列出的單元只鎖正式版，預覽版保留（驗收用）。
# 預覽版另把本機紀錄鍵加 Preview_ 前綴，不和正式版共用 localStorage／IndexedDB。
# 整合站缺 shared/release.js 或格式不對就中止部署（寧可不部署，也不要把上鎖單元放出去）。
set -euo pipefail
S=$1
names() { # $1＝release.js，$2＝變數名 → 清單裡的單元 id（沒有這一行或空清單就沒有輸出）
  { grep -oE "var $2 = \[[^]]*\]" "$1" || true; } | { grep -oE "'[a-z0-9_-]+'" || true; } | tr -d "'"
}
lock() { # $1＝網站資料夾；$2＝prod 時連 LOCKED_PROD（只鎖正式版、預覽版開放驗收）的單元也拿掉
  [ -f "$1/shared/units.js" ] || return 0 # 舊版單檔網站不用處理
  local r=$1/shared/release.js
  [ -f "$r" ] && grep -q "var LOCKED = \[" "$r" || { echo "$1 缺 shared/release.js 或格式不對，中止部署"; exit 1; }
  local ms; ms=$(names "$r" LOCKED)
  [ "${2:-}" = prod ] && ms="$ms $(names "$r" LOCKED_PROD)"
  for m in $ms; do
    echo "上鎖：$1/$m"; rm -rf "$1/$m/data.js" "$1/$m/images.enc"
  done
}
lock "$S" prod
if [ -d "$S/preview" ]; then
  lock "$S/preview"
  for d in "$S"/preview/*/data.js "$S/preview/shared/units.js"; do
    [ -f "$d" ] && sed -i -E 's/"(db|ls|lsV1)": ?"Vet/"\1":"Preview_Vet/g' "$d"
  done
fi
rm -rf "$S/.git" "$S/preview/.git" "$S/.github" "$S/preview/.github"
