#!/usr/bin/env bash
# scripts/pages_prep.sh 的假網站測試：bash tests/pages_prep.test.sh
set -euo pipefail
cd "$(dirname "$0")/.."
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
mk() { rm -rf "$T/s"; mkdir -p "$T/s/shared" "$T/s/repro/images.enc" "$T/s/bone" "$T/s/preview/shared" "$T/s/preview/repro"
  printf "(function () {\n  var LOCKED = ['muscle', 'repro', 'x-1'];\n  window.HUB_LOCKED = local ? [] : LOCKED;\n})();\n" | tee "$T/s/shared/release.js" > "$T/s/preview/shared/release.js"
  echo '{"store":{"db":"VetRepro_DB_v1","ls":"VetRepro_v2","lsV1":"VetRepro_Fallback_v1"}}' > "$T/s/preview/repro/data.js"
  echo 'window.HUB_UNITS = [{"ls": "VetRepro_v2"}];' | tee "$T/s/shared/units.js" > "$T/s/preview/shared/units.js"
  touch "$T/s/repro/data.js" "$T/s/bone/data.js"; }
fail() { echo "FAIL $1"; exit 1; }
mk; bash scripts/pages_prep.sh "$T/s" > /dev/null
[ ! -e "$T/s/repro/data.js" ] && [ ! -e "$T/s/repro/images.enc" ] && [ -e "$T/s/bone/data.js" ] || fail "正式版上鎖單元的資料要拿掉、其他單元保留"
grep -q "var LOCKED = \[\];" "$T/s/preview/shared/release.js" || fail "預覽版要解鎖"
grep -q "var LOCKED = \['muscle'" "$T/s/shared/release.js" || fail "正式版清單不能被改"
grep -q '"ls":"Preview_VetRepro_v2"' "$T/s/preview/repro/data.js" && grep -q '"db":"Preview_VetRepro_DB_v1"' "$T/s/preview/repro/data.js" && grep -q '"ls":"Preview_VetRepro_v2"' "$T/s/preview/shared/units.js" || fail "預覽版本機紀錄要加前綴"
grep -q '"ls": "VetRepro_v2"' "$T/s/shared/units.js" || fail "正式版本機紀錄名稱不能改"
echo PASS 一般情況
mk; sed -i 's/var LOCKED/const LOCKED/' "$T/s/shared/release.js"; ! bash scripts/pages_prep.sh "$T/s" > /dev/null 2>&1 || fail "正式版格式不對要中止"
mk; rm "$T/s/shared/release.js"; ! bash scripts/pages_prep.sh "$T/s" > /dev/null 2>&1 || fail "正式版缺 release.js 要中止"
echo PASS 格式不對或缺檔會中止
mk; rm -rf "$T/s/shared"; bash scripts/pages_prep.sh "$T/s" > /dev/null || fail "舊版單檔網站（沒有 units.js）要照常部署"
echo PASS 舊版網站照常部署
