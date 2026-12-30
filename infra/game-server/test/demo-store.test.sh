#!/bin/bash
# Tests infra/game-server/demo-store.sh (renowntf/renown#290) on made-up recordings in a temp folder. No TF2, no
# network, no root. Renown CI runs it on every push (ci.yml). By hand on Linux:  bash demo-store.test.sh
set -u
W=$(cd "$(dirname "$0")/.." && pwd)
S=$(mktemp -d); trap 'rm -rf "$S"' EXIT
export DEMOS_TF2=$S/tf2 DEMOS_STORE=$S/store DEMOS_CAP_MB=100 DEMOS_FREE_MB=0
D=$S/tf2/missions/tf/demos; E=$S/tf2/expeditions/tf/demos
fail=0; pass=0
ok() { pass=$((pass+1)); echo "PASS $*"; }
no() { fail=$((fail+1)); echo "FAIL $*"; echo "--- output:"; cat "$S/out"; find "$S/tf2" "$S/store" -type f; }
check() { local t=$1; shift; if "$@"; then ok "$t"; else no "$t"; fi; }
gone() { [ ! -e "$1" ]; }
run() { bash "$W/demo-store.sh" "$@" > "$S/out" 2>&1; rc=$?; }
fresh() { rm -rf "$S/tf2" "$S/store"; mkdir -p "$D" "$E" "$S/store"; }
# demo <path> <age> [MB]: random bytes, so packing does not make it smaller.
demo() { head -c $(( ${3:-1} * 1048576 )) /dev/urandom > "$1"; touch -d "$2 ago" "$1"; }
# The name RenownTest_DemoNames expects of the plugin.
N=renown-20261230-201500__missions-sg__mvm_decoy__mvm_decoy_advanced.dem

fresh; demo "$D/$N" "1 hour"; cp -p "$D/$N" "$S/first"
demo "$E/renown-20261230-190000__expeditions-sg__koth_lazarus__none.dem" "2 hours"
run
check "1 exit 0" [ $rc = 0 ]
check "1 packed" [ -f "$S/store/$N.zst" ]
check "1 the first file is gone" gone "$D/$N"
zstd -dcq "$S/store/$N.zst" | cmp -s - "$S/first" && ok "1 same recording" || no "1 same recording"
check "1 keeps its date" [ "$(stat -c %Y "$S/store/$N.zst")" = "$(stat -c %Y "$S/first")" ]
check "1 every server" [ "$(find "$S/store" -name '*.zst' | wc -l)" = 2 ]
check "1 one line" grep -q "packed 2, 2 MB to 2 MB" "$S/out"
run
check "1 nothing to do says nothing" [ ! -s "$S/out" ]
run --list
check "1 list, oldest first" [ "$(head -1 "$S/out" | grep -c koth_lazarus)" = 1 ]

fresh; demo "$D/$N" "1 minute"
run; check "2 a file that still changes stays" [ -f "$D/$N" ]
touch -d "1 hour ago" "$D/$N"; exec 8< "$D/$N"
run; check "2 an open file stays" [ -f "$D/$N" ]
exec 8<&-
run; check "2 packed once it is closed" [ -f "$S/store/$N.zst" ]

# Files that are not ours, and a link with our name.
fresh; others=("$D/auto-20261230-201500-mvm_decoy.dem" "$D/renown-notes.txt" "$D/renown-20261230-201500__a__b.dem" "$S/store/keep.zst" "$S/tf2/missions/tf/$N")
for f in "${others[@]}"; do demo "$f" "500 days"; done
demo "$S/secret" "500 days"; ln -s "$S/secret" "$D/$N"
DEMOS_CAP_MB=0 run
left=0; for f in "${others[@]}" "$S/secret"; do [ -f "$f" ] && left=$((left+1)); done
check "3 other files are never touched" [ $left = 6 ]
check "3 a link is not followed" [ -L "$D/$N" ]

fresh; for i in 1 2 3 4 5; do demo "$S/store/renown-2026123$((i % 2))-20150${i}__m__a__b.dem.zst" "$i days" 2; done
DEMOS_CAP_MB=6 run
check "4 over the cap: down to it" [ "$(find "$S/store" -name '*.zst' | wc -l)" = 3 ]
check "4 the oldest goes" gone "$S/store/renown-20261231-201505__m__a__b.dem.zst"
check "4 the next oldest goes" gone "$S/store/renown-20261230-201504__m__a__b.dem.zst"
check "4 says why" grep -q "over 6 MB" "$S/out"

fresh; demo "$S/store/$N.zst" "366 days"; demo "$S/store/renown-20261231-000000__m__a__b.dem.zst" "364 days"
run
check "5 older than a year goes" gone "$S/store/$N.zst"
check "5 younger stays" [ -f "$S/store/renown-20261231-000000__m__a__b.dem.zst" ]

fresh; demo "$S/store/$N.zst" "1 day"
DEMOS_FREE_MB=999999999 run
check "6 a full disk: the store makes room" gone "$S/store/$N.zst"

# A pack that fails keeps the recording; a run that stopped half way is cleaned up.
fresh; demo "$D/$N" "1 hour"; echo half > "$S/store/.packing-$N.tmp"; mkdir "$S/bin"
printf '#!/bin/bash\necho part; exit 1\n' > "$S/bin/zstd"; chmod +x "$S/bin/zstd"
PATH=$S/bin:$PATH run
check "7 a failed pack is an error" [ $rc = 1 ]
check "7 and keeps the recording" [ -f "$D/$N" ]
check "7 and leaves no half file" [ "$(find "$S/store" -name '*.zst' -o -name '.packing-*' | wc -l)" = 0 ]
zstd -q "$D/$N" -o "$S/store/$N.zst"
run
check "8 packed before, only deleted now" gone "$D/$N"
check "8 the packed one stays" [ -f "$S/store/$N.zst" ]

exec 7> "$S/store/.lock"; flock -n 7
run; check "9 one run at a time" [ $rc = 75 ]
exec 7>&-
rm -rf "$S/store"; run
check "10 no store: an error, nothing made" [ $rc = 1 -a ! -e "$S/store" ]

echo; echo "$pass passed, $fail failed"
[ $fail = 0 ]
