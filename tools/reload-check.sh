#!/usr/bin/env bash
# Does a TF2 server live through a map change after plugin files changed under
# it (#351)? One case per run, on a build machine only:
#
#   bash tools/reload-check.sh <control|empty|all|bots|attributes|renown|live>
#
# .github/workflows/reload-check.yml runs every case side by side. A case
# counts only when the probe (tools/reload-probe.sp) saw the helper bots hooked,
# the map change and the changed plugins unload; without that the result is
# NOT TESTED.
# Exit codes: 0 the server lived, 1 it crashed, 2 not tested, 3 setup.
set -euo pipefail

# The server install and the helpers of tools/plugin-linux.sh, without its
# command switch. A copy, because a change to that file publishes a release.
TOOLS=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
LIB=$TOOLS/.reload-lib.sh
sed '/^case "\${1:-}" in$/,$d' "$TOOLS/plugin-linux.sh" > "$LIB"
# shellcheck disable=SC1090
source "$LIB"
rm -f "$LIB"

SESSION=renown-reload
LOG=$SERVER/tf/console.log
LIVE_PLUGINS=$SERVER/tf/addons/sourcemod/plugins
# What the Missions server ran, and what was put under it, before the crash of
# 28 December 2026.
LIVE_BEFORE=2026.12.28.0bc0ae7866
LIVE_AFTER=2026.12.28.a887df8d2c

release_zip() {
	download "https://github.com/renowntf/renown/releases/download/$1/renown-$1.zip" "renown-$1.zip"
}

install_release() {
	unzip -qo "$(release_zip "$1")" -d "$ROOT/game"
	(cd "$ROOT" && pwsh -NoProfile -File tools/fetch-sourcemod-runtime.ps1) >&2
	rm -f "$ROOT"/game/tf/addons/sourcemod/extensions/{,x64/}accelerator.ext.so
	cp -r "$ROOT/game/tf/addons/." "$SERVER/tf/addons/"
	# The updater would put a newer build in place in the middle of the check.
	rm -f "$LIVE_PLUGINS/renown_updater.smx"
	say "plugins: Renown $1"
}

send() { tmux send-keys -t "$SESSION" -l "$1" && tmux send-keys -t "$SESSION" Enter; }
running() { pgrep -f 'srcds_linux ' >/dev/null; }
count() {
	local n
	n=$(grep -ac "$1" "$LOG" 2>/dev/null) || true
	echo "${n:-0}"
}

# wait_more <text> <count before> <seconds>: until the console has it once more.
wait_more() {
	local waited=0
	while [ "$waited" -lt "$3" ]; do
		[ "$(count "$1")" -le "$2" ] || return 0
		running || return 1
		sleep 2
		waited=$((waited + 2))
	done
	return 1
}

change_files() {
	case "$CASE" in
		control) return 0 ;;
		live)
			[ "$1" != 1 ] || unzip -qo "$(release_zip "$LIVE_AFTER")" 'tf/addons/*' -d "$SERVER"
			rm -f "$LIVE_PLUGINS/renown_updater.smx"
			;;
		bots) touch "$LIVE_PLUGINS/tf2_defenderbots.smx"; return 0 ;;
		attributes) touch "$LIVE_PLUGINS/tf2attributes.smx"; return 0 ;;
		renown) touch "$LIVE_PLUGINS/renown.smx"; return 0 ;;
	esac
	find "$LIVE_PLUGINS" -maxdepth 1 -name '*.smx' ! -name reload-probe.smx -exec touch {} +
}

finish() {
	echo "reload: $CASE: $1"
	[ ! -f "$LOG" ] || grep -a '^probe:' "$LOG" | tr -d '\r' | uniq -c | tail -n 120
	if [ "$2" -ne 0 ]; then
		sleep 8
		show_crash
		say "last console lines:"
		grep -a -v '^probe:' "$LOG" | tail -n 60 | cut -c1-200 >&2 || true
	fi
	tmux kill-session -t "$SESSION" 2>/dev/null || true
	pkill -KILL -f 'srcds_linux ' || true
	exit "$2"
}

CASE=${1:-}
case "$CASE" in
	control | empty | all | bots | attributes | renown) ;;
	live) ;;
	*) sed -n '2,12p' "$0"; exit 64 ;;
esac
command -v tmux >/dev/null || die "the reload check needs tmux"

sm=$(sourcemod_tree)
SPCOMP=$(spcomp_in "$sm")
COMPILE_FAILED=0
run_spcomp reload-probe.smx "$TOOLS" -i "$sm/addons/sourcemod/scripting/include" -o "$CACHE/reload-probe.smx" reload-probe.sp
[ "$COMPILE_FAILED" -eq 0 ] || die "the probe does not compile"
install_server
if [ "$CASE" = live ]; then
	install_release "$LIVE_BEFORE"
	release_zip "$LIVE_AFTER" >/dev/null
else
	tag=$(curl --fail --silent --show-error --location --head --output /dev/null --write-out '%{url_effective}' https://github.com/renowntf/renown/releases/latest)
	install_release "${tag##*/}"
fi
cp "$CACHE/reload-probe.smx" "$LIVE_PLUGINS/"
hold_server

rm -f "$LOG"
# The 32-bit server, as live: CBaseNPC has no 64-bit build.
tmux new-session -d -s "$SESSION" -x 200 -y 50 -c "$SERVER" "ulimit -c unlimited; export LD_PRELOAD=/usr/lib32/libstdc++.so.6; exec ./srcds_run -game tf -console -condebug -nohltv -insecure -norestart -nobreakpad -port 27165 +ip 127.0.0.1 +maxplayers 32 +sv_lan 1 +sv_voiceenable 0 +sv_allowupload 0 +tf_allow_server_hibernation 0 +map mvm_decoy"
sleep 5
wait_more 'probe: map start' 0 150 || finish "NOT TESTED, the server did not start" 2
sleep 20

bot=$(sed -n 's/^#define TFBOT_IDENTITY_NAME[^"]*"\(.*\)".*/\1/p' "$SCRIPTING/third_party/defenderbots/source/tf2_defenderbots.sp" | tr -d '\r')
round=0
for map in mvm_coaltown mvm_decoy; do
	round=$((round + 1))
	if [ "$CASE" != empty ]; then
		# Renown takes every bot off RED while no real merc is on.
		send "renown_squad_fill 0"
		sleep 2
		# The first client makes TF2 set up its 22 robots, and it takes the
		# bots that are on for them: the helpers come after that.
		send reload_probe_merc
		sleep 8
		for class in heavyweapons soldier medic engineer; do
			send "tf_bot_add 1 $class red expert noquota $bot"
			sleep 1
		done
		sleep 10
	fi
	send reload_probe_say
	sleep 2
	hooked=$(grep -a '^probe: now' "$LOG" | tail -n 1 | sed -E 's/.*now: ([0-9]+) hooked.*/\1/') || true
	if [ "$CASE" != empty ] && [ "${hooked:-0}" -eq 0 ]; then
		finish "NOT TESTED, no hooked helper bot in round $round" 2
	fi
	change_files "$round"
	starts=$(count 'probe: map start')
	ends=$(count 'probe: map end')
	unloads=$(count 'probe: unloaded')
	send "changelevel $map"
	if ! wait_more 'probe: map start' "$starts" 90; then
		running || finish "CRASHED at map change $round" 1
		finish "NOT TESTED, map change $round did not happen" 2
	fi
	[ "$(count 'probe: map end')" -gt "$ends" ] || finish "NOT TESTED, no map end in round $round" 2
	if [ "$CASE" != control ] && [ "$(count 'probe: unloaded')" -le "$unloads" ]; then
		finish "NOT TESTED, no plugin was loaded again in round $round" 2
	fi
	sleep 20
	running || finish "CRASHED after map change $round" 1
done
finish "lived through two map changes" 0
