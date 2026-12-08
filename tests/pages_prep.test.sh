#!/usr/bin/env bash
# scripts/pages_prep.sh 的假網站測試：bash tests/pages_prep.test.sh
set -euo pipefail
cd "$(dirname "$0")/.."
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
mk() { rm -rf "$T/s"; for b in "$T/s" "$T/s/preview"; do
    mkdir -p "$b/shared" "$b/repro/images.enc" "$b/bone"
    printf "(function () {\n  var LOCKED = ['muscle', 'repro', 'x-1'];\n  window.HUB_LOCKED = local ? [] : LOCKED;\n})();\n" > "$b/shared/release.js"
    echo 'window.HUB_UNITS = [{"ls": "VetRepro_v2"}];' > "$b/shared/units.js"
    echo '{"store":{"db":"VetBone2_DB_v1","ls":"VetBone2_v2","lsV1":"VetBone2_none"}}' > "$b/bone/data.js"
    mkdir -p "$b/.git" "$b/.github" "$b/tests" "$b/scripts" "$b/backups"; touch "$b/scripts/exam_style.json"
    touch "$b/repro/data.js"; done; }
fail() { echo "FAIL $1"; exit 1; }
mk; bash scripts/pages_prep.sh "$T/s" > /dev/null
for b in "$T/s" "$T/s/preview"; do
  [ ! -e "$b/repro/data.js" ] && [ ! -e "$b/repro/images.enc" ] && [ -e "$b/bone/data.js" ] || fail "$b 上鎖單元的資料要拿掉、其他單元保留"
  grep -q "var LOCKED = \['muscle'" "$b/shared/release.js" || fail "$b 上鎖清單不能被改"
done
grep -q '"ls":"Preview_VetBone2_v2"' "$T/s/preview/bone/data.js" && grep -q '"ls":"Preview_VetRepro_v2"' "$T/s/preview/shared/units.js" || fail "預覽版本機紀錄要加前綴"
grep -q '"ls":"VetBone2_v2"' "$T/s/bone/data.js" && grep -q '"ls": "VetRepro_v2"' "$T/s/shared/units.js" || fail "正式版本機紀錄名稱不能改"
for b in "$T/s" "$T/s/preview"; do for d in .git .github tests scripts backups; do [ ! -e "$b/$d" ] || fail "$b/$d 不該部署"; done; [ -e "$b/shared/release.js" ] || fail "網站檔案要留著"; done
echo PASS 正式版與預覽版都上鎖，開發用的資料夾不部署
mk; for b in "$T/s" "$T/s/preview"; do sed -i "s/var LOCKED = .*/var LOCKED = ['muscle'];\n  var LOCKED_PROD = ['repro'];/" "$b/shared/release.js"; done
bash scripts/pages_prep.sh "$T/s" > /dev/null
[ ! -e "$T/s/repro/data.js" ] && [ ! -e "$T/s/repro/images.enc" ] || fail "LOCKED_PROD 的單元在正式版要拿掉"
[ -e "$T/s/preview/repro/data.js" ] && [ -e "$T/s/preview/repro/images.enc" ] || fail "LOCKED_PROD 的單元在預覽版要保留"
echo PASS LOCKED_PROD 只鎖正式版、預覽版保留
mk; for b in "$T/s" "$T/s/preview"; do sed -i "s/var LOCKED = .*/var LOCKED = [];\n  var LOCKED_PROD = ['repro'];/" "$b/shared/release.js"; done
bash scripts/pages_prep.sh "$T/s" > /dev/null
[ ! -e "$T/s/repro/data.js" ] && [ -e "$T/s/preview/repro/data.js" ] && [ -e "$T/s/bone/data.js" ] || fail "LOCKED 空清單時 LOCKED_PROD 仍要鎖正式版"
echo PASS LOCKED 空清單也正常
mk; sed -i 's/var LOCKED/const LOCKED/' "$T/s/shared/release.js"; ! bash scripts/pages_prep.sh "$T/s" > /dev/null 2>&1 || fail "正式版格式不對要中止"
mk; rm "$T/s/preview/shared/release.js"; ! bash scripts/pages_prep.sh "$T/s" > /dev/null 2>&1 || fail "預覽版缺 release.js 要中止"
echo PASS 格式不對或缺檔會中止
# 兩份清單只認一種寫法；解析不出來一律非 0 中止、而且什麼都還沒刪（不能靜默當成空清單放行）
bad() { # $1＝說明；$2＝對 release.js 的 sed 指令（正式版與預覽版都改）
  mk; for b in "$T/s" "$T/s/preview"; do sed -i "s/var LOCKED = .*/var LOCKED = [];\n  var LOCKED_PROD = ['repro'];/" "$b/shared/release.js"; sed -i "$2" "$b/shared/release.js"; done
  if bash scripts/pages_prep.sh "$T/s" > "$T/out" 2>&1; then fail "$1 要中止"; fi
  grep -q "中止部署" "$T/out" || fail "$1 要說明原因"
  [ -e "$T/s/repro/data.js" ] && [ -d "$T/s/tests" ] || fail "$1：中止時不能已經動過網站資料夾"
}
bad "LOCKED_PROD 多行陣列" "s/var LOCKED_PROD = \['repro'\];/var LOCKED_PROD = [\n    'repro'\n  ];/"
bad "LOCKED_PROD 雙引號" "s/var LOCKED_PROD = \['repro'\]/var LOCKED_PROD = [\"repro\"]/"
bad "LOCKED_PROD 改成 const" "s/var LOCKED_PROD/const LOCKED_PROD/"
bad "LOCKED_PROD 改掛在 window" "s/var LOCKED_PROD/window.LOCKED_PROD/"
bad "單元 id 有大寫" "s/\['repro'\]/['Repro']/"
bad "LOCKED 多行陣列" "s/var LOCKED = \[\];/var LOCKED = [\n  ];/"
bad "清單少了分號後多了別的東西" "s/var LOCKED_PROD = \['repro'\];/var LOCKED_PROD = ['repro'].concat(X);/"
bad "同一份清單宣告兩次" "s/var LOCKED_PROD = \['repro'\];/var LOCKED_PROD = ['repro'];\n  var LOCKED_PROD = [];/"
echo PASS 兩份清單任何一份解析不出來都中止，不會靜默放行
# 同一行註解裡留著舊清單：只讀宣告本身，註解裡的不算
mk; for b in "$T/s" "$T/s/preview"; do sed -i "s/var LOCKED = .*/var LOCKED = []; \/\/ 之前是 var LOCKED = ['bone']\n  var LOCKED_PROD = ['repro']; \/\/ 驗收中/" "$b/shared/release.js"; done
bash scripts/pages_prep.sh "$T/s" > /dev/null
[ -e "$T/s/bone/data.js" ] && [ ! -e "$T/s/repro/data.js" ] && [ -e "$T/s/preview/repro/data.js" ] || fail "註解裡的舊清單不能被當成上鎖清單"
echo PASS 行尾註解不影響解析
mk; rm -rf "$T/s/shared"; bash scripts/pages_prep.sh "$T/s" > /dev/null || fail "舊版單檔網站（沒有 units.js）要照常部署"
echo PASS 舊版網站照常部署
