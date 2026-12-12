#!/usr/bin/env bash
# Pages 部署前處理（pages.yml 呼叫；tests/pages_prep.test.sh 用假 _site 測）。參數：網站資料夾（裡面可有 preview/）。
# 正式版與預覽版一樣上鎖（2026-11-30 使用者決定）：拿掉上鎖單元的 data.js 與 images.enc，上鎖單元只在本機看。
# 例外：release.js 的 LOCKED_PROD 列出的單元只鎖正式版，預覽版保留（驗收用）。
# 預覽版另把本機紀錄鍵加 Preview_ 前綴，不和正式版共用 localStorage／IndexedDB。
# 整合站缺 shared/release.js、或兩份清單任何一份解析不出來就中止部署（寧可不部署，也不要把上鎖單元放出去）。
set -euo pipefail
S=$1
ITEM="'[a-z0-9_-]+'"
names() { # $1＝release.js，$2＝變數名 → 清單裡的單元 id，一行一個（空清單沒有輸出）。寫法不是下面這一種就中止
  # 只認一種寫法：整份檔案恰好一行「var 名稱 = ['a', 'b'];」（單引號、小寫 id、同一行寫完；後面可以接 // 註解）。
  # 多行陣列、雙引號、const／let、大寫 id、重複宣告都解析不出來：以前是靜默當成空清單（＝沒上鎖就部署），現在一律中止
  local n; n=$(grep -cE "^[[:space:]]*(var|let|const)[[:space:]]+$2\b" "$1" || true)
  [ "$n" = 1 ] || { echo "$1：$2 要恰好宣告一次（找到 $n 次），中止部署" >&2; return 1; }
  grep -qE "^[[:space:]]*var $2 = \[[[:space:]]*($ITEM([[:space:]]*,[[:space:]]*$ITEM)*)?[[:space:]]*\];[[:space:]]*(//.*)?$" "$1" \
    || { echo "$1：$2 那一行的格式不對（要寫成 var $2 = ['a', 'b']; 單引號、小寫、同一行），中止部署" >&2; return 1; }
  sed -nE "s/^[[:space:]]*var $2 = \[([^]]*)\];.*/\1/p" "$1" | { grep -oE "$ITEM" || true; } | tr -d "'"
}
lock() { # $1＝網站資料夾；$2＝prod 時連 LOCKED_PROD（只鎖正式版、預覽版開放驗收）的單元也拿掉
  [ -f "$1/shared/units.js" ] || return 0 # 舊版單檔網站不用處理
  local r=$1/shared/release.js ms mp=
  [ -f "$r" ] || { echo "$1 缺 shared/release.js，中止部署" >&2; exit 1; }
  ms=$(names "$r" LOCKED) || exit 1
  # LOCKED_PROD：檔案裡只要提到這個名字就必須解析得出來（舊版 release.js 沒有這份清單，整個檔不會出現這個字）
  if grep -q "LOCKED_PROD" "$r"; then mp=$(names "$r" LOCKED_PROD) || exit 1; fi
  [ "${2:-}" = prod ] && ms="$ms $mp"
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
# 網站用不到的開發檔不部署：.git、CI 設定、測試、建置腳本（scripts/*.json 含上鎖單元的內容來源）、備份
for b in "$S" "$S/preview"; do rm -rf "$b/.git" "$b/.github" "$b/tests" "$b/scripts" "$b/backups"; done
