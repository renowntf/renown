#!/bin/bash
# Tests infra/game-server/install.sh and its way back in a temp folder, with a stub for systemctl. No game server.
# Needs root. Renown CI runs it on every push (ci.yml, tf2-update).
set -u
W=$(cd "$(dirname "$0")/.." && pwd)
S=$(mktemp -d); export S
trap 'rm -rf "$S"' EXIT
export TF2U_ROOT=$S/renown TF2U_UNITS=$S/units TF2U_LOCK_WAIT=1 TF2U_SETTLE=0
R=$TF2U_ROOT; U=$TF2U_UNITS
fail=0; pass=0
ok() { pass=$((pass+1)); echo "PASS $*"; }
no() { fail=$((fail+1)); echo "FAIL $*"; cat "$S/out"; }
is() { local name=$1; shift; if "$@"; then ok "$name"; else no "$name"; fi; }
not() { ! "$@"; }
has() { grep -qF -- "$1" "$S/out"; }
run() { bash "$S/w/install.sh" "$@" > "$S/out" 2>&1; }
# Every file with its mode and content, and which units are on
state() { (cd "$S" && find renown units on -type f ! -path '*/tf2-update-saved/*' ! -name ship.lock | sort | while read -r f; do stat -c '%n %a' "$f"; sha256sum < "$f"; done); }

mkdir -p "$S/bin" "$S/on" "$S/active" "$R" "$U"
cp -r "$W" "$S/w"
cat > "$S/bin/systemctl" <<"Y"
#!/bin/bash
echo "$*" >> "$S/systemctl.log"
c=$1; shift; now=0; units=()
for a; do case $a in --now) now=1;; -*) ;; *) units+=("$a");; esac; done
for u in "${units[@]}"; do
	case $c in
	is-enabled) [ -f "$S/on/$u" ] || exit 1;;
	is-active) [ -f "$S/active/$u" ] || exit 3;;
	enable) [ -f "$S/units/$u" ] || exit 1; touch "$S/on/$u";;
	disable) rm -f "$S/on/$u"; [ $now = 0 ] || rm -f "$S/active/$u";;
	restart) [ -f "$S/units/$u" ] || exit 5
		if [ -f "$S/broken" ] && cmp -s "$S/renown/tf2-update.sh" "$S/w/tf2-update.sh"; then rm -f "$S/active/$u"; else touch "$S/active/$u"; fi;;
	stop|start) echo "$c $u" >> "$S/touched";;
	esac
done
Y
chmod +x "$S/bin/systemctl"; export PATH=$S/bin:$PATH

# 1 a host without the rule: in, and out again without a trace
state > "$S/empty"
run --check; is "1 --check names a new file" has "new      $R/tf2-update.sh"
state > "$S/now"; is "1 --check changes nothing" cmp -s "$S/empty" "$S/now"
run; is "1 install works" [ $? = 0 ]
is "1 script in place" cmp -s "$W/tf2-update.sh" "$R/tf2-update.sh"
is "1 script can run" [ -x "$R/tf2-update.sh" ]
is "1 drop-in in place" [ -f "$U/renown-tf2@.service.d/tf2-update.conf" ]
is "1 timer and watcher run" [ -f "$S/active/renown-tf2-update.timer" -a -f "$S/active/renown-tf2-update-watch.service" ]
run --undo; is "1 undo works" [ $? = 0 ]
state > "$S/now"; is "1 as before" cmp -s "$S/empty" "$S/now"
is "1 nothing runs" [ -z "$(ls "$S/active")" ]

# 2 the older version is there, as on the live host
echo 'echo old' > "$R/tf2-update.sh"; chmod 0755 "$R/tf2-update.sh"; echo 'print("old")' > "$R/gamedata-check.py"; chmod 0744 "$R/gamedata-check.py"
for f in renown-tf2-update.timer renown-tf2-update.service renown-tf2-update-watch.service; do cp "$W/systemd/$f" "$U/$f"; done
echo "# old" >> "$U/renown-tf2-update.timer"
mkdir -p "$U/renown-tf2@.service.d"; echo "# old" > "$U/renown-tf2@.service.d/tf2-update.conf"
touch "$S/on/renown-tf2-update.timer" "$S/on/renown-tf2-update-watch.service" "$S/active/renown-tf2-update.timer" "$S/active/renown-tf2-update-watch.service"
state > "$S/old"
run --check; is "2 --check names a changed file" has "changes  $R/tf2-update.sh"
is "2 --check leaves out the same file" not has "$U/renown-tf2-update.service"
run; is "2 install works" [ $? = 0 ]
is "2 new script" cmp -s "$W/tf2-update.sh" "$R/tf2-update.sh"
is "2 new drop-in" cmp -s "$W/systemd/renown-tf2@.service.d/tf2-update.conf" "$U/renown-tf2@.service.d/tf2-update.conf"
n=$(ls "$R/tf2-update-saved" | wc -l)
run; is "2 a second install finds nothing to change" has "the files were there already"
is "2 and saves nothing, so undo still goes to the old files" [ "$(ls "$R/tf2-update-saved" | wc -l)" = "$n" ]
run --undo; is "2 undo works" [ $? = 0 ]
state > "$S/now"; is "2 every old file, its mode and the units are back" cmp -s "$S/old" "$S/now"
is "2 the watcher runs again" [ -f "$S/active/renown-tf2-update-watch.service" ]
run --undo; is "2 nothing left to take back" [ $? = 1 ]
state > "$S/now"; is "2 so nothing changes" cmp -s "$S/old" "$S/now"

# 3 a server is being updated: a new watcher now would leave it stopped
exec 5>> "$R/ship.lock"; flock 5; : > "$S/systemctl.log"
run; is "3 stops while an update holds the lock" [ $? = 1 ]
is "3 and says so" has "try again in a few minutes"
state > "$S/now"; is "3 nothing changed" cmp -s "$S/old" "$S/now"
is "3 no unit touched" [ ! -s "$S/systemctl.log" ]
exec 5>&-

# 4 the new watcher does not start
touch "$S/broken"; run; is "4 a watcher that does not start fails the install" [ $? = 1 ]
is "4 and says the old files are back" has "the old files are back"
state > "$S/now"; is "4 they are" cmp -s "$S/old" "$S/now"
is "4 the old watcher runs" [ -f "$S/active/renown-tf2-update-watch.service" ]
rm -f "$S/broken"

# 5 a script that was cut off on the way to the host
head -c 9000 "$W/tf2-update.sh" > "$S/w/tf2-update.sh"; echo 'if [' >> "$S/w/tf2-update.sh"
run; is "5 a broken script is refused" [ $? != 0 ]
state > "$S/now"; is "5 nothing changed" cmp -s "$S/old" "$S/now"

is "no game server was stopped or started" [ ! -f "$S/touched" ]
echo; echo "$pass passed, $fail failed"
[ $fail = 0 ]
