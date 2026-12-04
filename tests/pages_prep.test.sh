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
    touch "$b/repro/data.js"; done; }
fail() { echo "FAIL $1"; exit 1; }
mk; bash scripts/pages_prep.sh "$T/s" > /dev/null
for b in "$T/s" "$T/s/preview"; do
  [ ! -e "$b/repro/data.js" ] && [ ! -e "$b/repro/images.enc" ] && [ -e "$b/bone/data.js" ] || fail "$b 上鎖單元的資料要拿掉、其他單元保留"
  grep -q "var LOCKED = \['muscle'" "$b/shared/release.js" || fail "$b 上鎖清單不能被改"
done
grep -q '"ls":"Preview_VetBone2_v2"' "$T/s/preview/bone/data.js" && grep -q '"ls":"Preview_VetRepro_v2"' "$T/s/preview/shared/units.js" || fail "預覽版本機紀錄要加前綴"
grep -q '"ls":"VetBone2_v2"' "$T/s/bone/data.js" && grep -q '"ls": "VetRepro_v2"' "$T/s/shared/units.js" || fail "正式版本機紀錄名稱不能改"
echo PASS 正式版與預覽版都上鎖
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
mk; rm -rf "$T/s/shared"; bash scripts/pages_prep.sh "$T/s" > /dev/null || fail "舊版單檔網站（沒有 units.js）要照常部署"
echo PASS 舊版網站照常部署
