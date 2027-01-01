#!/bin/bash
# Tests infra/game-server/ship-backup.py (renowntf/renown#1061) on a short copy of the parts of game-ship.sh it
# changes, with stubs for systemctl and tar on a full disk. No game server. Needs root. Renown CI runs it (ci.yml).
set -u
W=$(cd "$(dirname "$0")/.." && pwd)
S=$(mktemp -d); export S
trap 'rm -rf "$S"' EXIT
export TF2U_ROOT=$S/renown
R=$TF2U_ROOT; I=$S/tf2/missions; P=$I/tf/addons/sourcemod/plugins
fail=0; pass=0
ok() { pass=$((pass+1)); echo "PASS $*"; }
no() { fail=$((fail+1)); echo "FAIL $*"; cat "$S/out"; }
is() { local name=$1; shift; if "$@"; then ok "$name"; else no "$name"; fi; }
not() { ! "$@"; }
has() { grep -qF -- "$1" "$S/out"; }
tool() { python3 "$W/ship-backup.py" "$@" > "$S/out" 2>&1; }
ship() { : > "$S/systemctl.log"; bash "$R/game-ship.sh" "$@" > "$S/out" 2>&1; }
plugins() { cat "$P"/*.smx 2> /dev/null | tr '\n' ' '; }
archives() { ls "$R/rollback" | grep -c 'tgz$'; }

mkdir -p "$S/bin" "$R/rollback" "$P" "$I/tf/cfg/sourcemod" "$S/new/tf/addons/sourcemod/plugins"
cat > "$R/game-ship.sh" <<"Y"
#!/bin/bash
set -euo pipefail
R=$S/renown; T=$S/tf2
say() { echo "game-ship: $*"; }
die() { say "ERROR $*"; exit 1; }
exec 9>"$R/ship.lock"
flock -n 9 || { say "another ship runs"; exit 75; }
restore_files() { # inst archive
	tar -xzf "$2" -C "$T/$1" --exclude='tf/addons/sourcemod/data' --exclude='tf/addons/sourcemod/logs' --exclude='*.sq3*'
}
STOPPED="" BACK=""
put_back() { # EXIT trap: an install that broke off must not leave the server down or half new
	local rc=$?
	trap - EXIT
	[ -n "$STOPPED" ] || exit "$rc"
	set +e
	say "$STOPPED: install FAILED (exit $rc), old files go back"
	if [ -n "$BACK" ]; then
		rm -rf "$T/$STOPPED/tf/addons/sourcemod/plugins"
		restore_files "$STOPPED" "$BACK" && cp "$BACK.commit" "$R/$STOPPED.commit"
	fi
	systemctl start "renown-tf2@$STOPPED"
	[ "$rc" = 0 ] && rc=1
	exit "$rc"
}
trap put_back EXIT

# Call it as a plain command, never in an if or with || (that would turn set -e off inside).
install_now() { # inst package commit
	local inst=$1 pkg=$2 commit=$3 ts
	ts=$(date -u +%Y%m%d-%H%M%S-%N)
	BACK=""; STOPPED=$inst
	systemctl stop "renown-tf2@$inst"
	if [ -d "$T/$inst/tf/addons/sourcemod/plugins" ] && [ -f "$R/$inst.commit" ]; then
		tar -czf "$R/rollback/$inst-$ts.tgz" -C "$T/$inst" tf/addons/sourcemod tf/cfg/sourcemod tf/mapcycle.txt 2>/dev/null || true
		cp "$R/$inst.commit" "$R/rollback/$inst-$ts.tgz.commit"
		BACK=$R/rollback/$inst-$ts.tgz
		ls -t "$R/rollback/$inst"-*.tgz | tail -n +4 | while read -r old; do rm -f "$old" "$old.commit"; done
	fi
	tar -xzf "$pkg" -C "$T/$inst"
	echo "$commit" > "$R/$inst.commit"
	STOPPED=""
	systemctl start "renown-tf2@$inst"
}
case "${1:-}" in
	--rollback)
		inst=${2:?instance}
		a=$(ls -t "$R/rollback/$inst"-*.tgz 2>/dev/null | head -1)
		[ -n "$a" ] || die "no rollback archive for $inst"
		say "$inst: rollback to $a"
		STOPPED=$inst  # whatever breaks off below, the server starts again
		systemctl stop "renown-tf2@$inst"
		rm -rf "$T/$inst/tf/addons/sourcemod/plugins"
		restore_files "$inst" "$a"
		cp "$a.commit" "$R/$inst.commit" 2>/dev/null || true
		STOPPED=""
		systemctl start "renown-tf2@$inst"; exit 0 ;;
esac
install_now missions "$1" "$2"
Y
chmod 0750 "$R/game-ship.sh"; cp -p "$R/game-ship.sh" "$S/before.sh"
cat > "$S/bin/systemctl" <<"Y"
#!/bin/bash
echo "$*" >> "$S/systemctl.log"
Y
real=$(command -v tar)
cat > "$S/bin/tar" <<Y
#!/bin/bash
# A full disk: the archive is there, cut short, and tar fails
if [ "\$1" = -czf ] && [ -f "$S/full" ]; then $real "\$@"; truncate -s 200 "\$2"; exit 2; fi
exec $real "\$@"
Y
chmod +x "$S/bin/"*; export PATH=$S/bin:$PATH
head -c 4000 /dev/urandom > "$I/tf/cfg/sourcemod/big.cfg"   # so a cut archive is really cut
fresh() { rm -rf "$P"; mkdir -p "$P"; echo old > "$P/renown.smx"; echo c1 > "$R/missions.commit"; rm -f "$R/rollback/"* "$S/full"; }
echo new > "$S/new/tf/addons/sourcemod/plugins/renown.smx"; "$real" -czf "$S/pkg.tgz" -C "$S/new" tf

# 1 without the fix: the fault of #1061
fresh; touch "$S/full"; ship "$S/pkg.tgz" c2
ship --rollback missions; is "1 before the fix a rollback loses the plugins" [ -z "$(plugins)" ]

# 2 in
tool --check; is "2 --check: not in, and fits" has "is not in, and fits"
is "2 --check changes nothing" cmp -s "$S/before.sh" "$R/game-ship.sh"
tool; is "2 puts it in" [ $? = 0 ]
is "2 keeps the mode" [ "$(stat -c %a "$R/game-ship.sh")" = 750 ]
is "2 only adds lines" not grep -q '^<' <(diff "$S/before.sh" "$R/game-ship.sh")
tool --check; is "2 --check: in" has "the backup check is in"
cp "$R/game-ship.sh" "$S/after.sh"; tool; is "2 a second time changes nothing" cmp -s "$S/after.sh" "$R/game-ship.sh"

# 3 a whole backup: as before
fresh; ship "$S/pkg.tgz" c2; is "3 install works" [ $? = 0 ]
is "3 new plugin" [ "$(plugins)" = "new " ]
ship --rollback missions; is "3 rollback works" [ $? = 0 ]
is "3 old plugin is back" [ "$(plugins)" = "old " ]
is "3 and its commit" [ "$(cat "$R/missions.commit")" = c1 ]

# 4 the disk is full
fresh; ship "$S/pkg.tgz" c2; echo old > "$P/renown.smx"; n=$(archives); touch "$S/full"
ship "$S/pkg.tgz" c3; is "4 the install stops" [ $? = 1 ]
is "4 and says why" has "the backup is not whole"
is "4 no file changed" [ "$(plugins)" = "old " ]
is "4 the server starts again" [ "$(tail -1 "$S/systemctl.log")" = "start renown-tf2@missions" ]
is "4 the cut archive is gone, the older one stays" [ "$(archives)" = "$n" ]

# 5 a rollback to an archive that is cut
fresh; ship "$S/pkg.tgz" c2; truncate -s 200 "$R"/rollback/missions-*.tgz
ship --rollback missions; is "5 refused" [ $? = 1 ]
is "5 and says why" has "is not whole, nothing changed"
is "5 no file changed" [ "$(plugins)" = "new " ]
is "5 the server was never stopped" [ ! -s "$S/systemctl.log" ]

# 6 an archive that reads well but has no plugins
fresh; "$real" -czf "$R/rollback/missions-1.tgz" -C "$I" tf/cfg/sourcemod
ship --rollback missions; is "6 refused too" has "is not whole, nothing changed"

# 7 out again
exec 5>> "$R/ship.lock"; flock 5; tool --undo; is "7 waits for a running update" has "try again in a few minutes"; exec 5>&-
is "7 and changes nothing" cmp -s "$S/after.sh" "$R/game-ship.sh"
tool --undo; is "7 undo gives the same bytes back" cmp -s "$S/before.sh" "$R/game-ship.sh"
is "7 and the mode" [ "$(stat -c %a "$R/game-ship.sh")" = 750 ]
tool --undo; is "7 nothing left to take out" has "nothing to do"

# 8 a script that looks different by now
sed -i 's/rollback to/going back to/' "$R/game-ship.sh"; cp "$R/game-ship.sh" "$S/other.sh"
tool; is "8 refused" has "not the script this was written for"
is "8 nothing changed" cmp -s "$S/other.sh" "$R/game-ship.sh"

echo; echo "$pass passed, $fail failed"
[ $fail = 0 ]
