#!/usr/bin/env bash
# Compiles the Renown plugin and runs its tests in a TF2 dedicated server, on
# Linux: a build container or a Linux build host, never a player's machine.
# On Windows the same steps are tools/compile-sourcemod.ps1 (compile) and
# tools/plugin-test.ts with a server install (tests).
#
#   bash tools/plugin-linux.sh compile
#       SourceMod 1.12's spcomp builds the plugins tools/compile-sourcemod.ps1
#       builds, without Defender Bots (the release build, into game/tf/addons/sourcemod/plugins), then
#       the test builds tools/plugin-test.ts makes (RENOWN_TESTS=1, the
#       self-test build and tests/renown_aot_selftest.sp). The release build
#       carries the build stamp of tools/plugin-build-stamp.ts (needs bun).
#       Any compile error fails the run; every warning is printed.
#
#   bash tools/plugin-linux.sh test [tools/plugin-test.ts options]
#       Needs `bun install` first (the fixtures read packages/game-data).
#       Installs a TF2 dedicated server with SteamCMD (app 232250, anonymous),
#       MetaMod:Source and SourceMod into the cache, then runs
#       `bun tools/plugin-test.ts --server <it>` with the options given
#       (none: the unit tests on mvm_decoy; --live heads, --selftest, ...).
#       The server is held to the test-server rules: bound to 127.0.0.1,
#       sv_lan 1, bots only, sv_voiceenable 0 and sv_allowupload 0 in its
#       server.cfg, the Renown API pointed at a closed local port, and the run
#       stops if a Source-Server-Relay.cfg is anywhere in the server's tree.
#
#   bash tools/plugin-linux.sh nav --map <map> --out <folder> [--timeout <s>]
#       The same server, but `bun tools/nav-make.ts`: the map's bot nav mesh,
#       TF2's own or a new one (.github/workflows/nav-meshes.yml).
#
#   bash tools/plugin-linux.sh reload
#       The newest release with every library plugin and extension of the live
#       servers, and what a map change does after plugin files changed, with
#       and without helper bots on (#351). On a build machine only: it writes
#       the release and the libraries into game/tf.
#
# Cache: $RENOWN_PLUGIN_CACHE, default node_modules/.cache/renown-plugin (kept
# between runs where node_modules is kept). The server install is about 12 GB.
# Exit codes: those of tools/plugin-test.ts for test (0 passed, 1 a check
# failed, 2 the run did not finish, 3 setup), 1 for a compile error, 3 for a
# setup problem in this script.

set -euo pipefail

ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
CACHE=${RENOWN_PLUGIN_CACHE:-$ROOT/node_modules/.cache/renown-plugin}
SCRIPTING=$ROOT/game/tf/addons/sourcemod/scripting
PLUGINS=$ROOT/game/tf/addons/sourcemod/plugins

# SourceMod 1.12 (the build CI compiles with) and MetaMod:Source 1.12, pinned
# with the sha256 GitHub publishes for each release file. SourceMod 7262 and
# later hook TF2's teleporter check again on Linux (#261; 7251 failed the
# CanPlayerBeTeleported sigscan); the game servers run the same build.
SM_FILE=sourcemod-1.12.0-git7267-linux.tar.gz
SM_URL=https://github.com/alliedmodders/sourcemod/releases/download/1.12.0.7267/$SM_FILE
SM_SHA256=5bd2b8401a7b9577117874e4064f514307c65dcaacde62e5ab4add786ef95eed
MM_FILE=mmsource-1.12.0-git1231-linux.tar.gz
MM_URL=https://github.com/alliedmodders/metamod-source/releases/download/1.12.0.1231/$MM_FILE
MM_SHA256=12605ab107b2dbf0c3820b48c37b0e5fc0dde92acbb8d7282e6a92d06aa36a74
# The SourcePawn NavMesh parser compile-sourcemod.ps1 builds, same commit.
NAVMESH_COMMIT=2179f82ea57410a8840cef6f85b1f66e78f54657
# The library plugins the live servers run (tools/fetch-sourcemod-runtime.ps1),
# same versions: the weaponlooks check sets TF2's item attributes and reads
# its item list.
ATTRIB_URL=https://github.com/FlaminSarge/tf2attributes/releases/download/v1.7.5
ECON_URL=https://github.com/nosoop/SM-TFEconData/releases/download/0.19.1.10
STEAMCMD_URL=https://steamcdn-a.akamaihd.net/client/installer/steamcmd_linux.tar.gz
TF2_APP=232250
SERVER=$CACHE/tf2ds

say() { echo "plugin-linux: $*" >&2; }
die() { echo "plugin-linux: $*" >&2; exit "${2:-3}"; }

[ "$(uname -s)" = Linux ] || die "Linux only; on Windows use tools/compile-sourcemod.ps1 and tools/plugin-test.ts"
mkdir -p "$CACHE/downloads"

# download <url> <file> [sha256]: once into the cache, checked when a sum is given.
download() {
	local path=$CACHE/downloads/$2
	if [ ! -s "$path" ]; then
		say "downloading $1"
		curl --fail --location --silent --show-error --retry 3 -o "$path.part" "$1"
		mv "$path.part" "$path"
	fi
	if [ -n "${3:-}" ] && ! echo "$3  $path" | sha256sum --check --status; then
		rm -f "$path"
		die "sha256 mismatch for $2"
	fi
	echo "$path"
}

# The stock SourceMod tree: spcomp and its include folder.
sourcemod_tree() {
	local tree=$CACHE/sourcemod-7267
	if [ ! -d "$tree/addons/sourcemod/scripting/include" ]; then
		local archive
		archive=$(download "$SM_URL" "$SM_FILE" "$SM_SHA256")
		rm -rf "$tree" && mkdir -p "$tree"
		tar -xzf "$archive" -C "$tree"
	fi
	echo "$tree"
}

spcomp_in() {
	local scripting=$1/addons/sourcemod/scripting name
	for name in spcomp64 spcomp; do
		if [ -f "$scripting/$name" ]; then
			chmod +x "$scripting/$name"
			echo "$scripting/$name"
			return
		fi
	done
	die "no spcomp in $scripting"
}

# The pinned Attack on Teufort checkout (tools/aot.lock.json), kept in the
# cache; exported as AOT_DIR so tools/aot-source.ts uses the same one.
aot_checkout() {
	local repo commit dir=$CACHE/aot
	repo=$(sed -n 's/.*"repo": *"\([^"]*\)".*/\1/p' "$ROOT/tools/aot.lock.json")
	commit=$(sed -n 's/.*"commit": *"\([0-9a-f]\{40\}\)".*/\1/p' "$ROOT/tools/aot.lock.json")
	[ -n "$repo" ] && [ -n "$commit" ] || die "tools/aot.lock.json needs repo and commit"
	if [ ! -d "$dir/.git" ] || ! git -C "$dir" rev-parse --git-dir >/dev/null 2>&1; then
		rm -rf "$dir"
		git clone --quiet --no-checkout "$repo" "$dir" >&2
	fi
	if ! git -C "$dir" cat-file -e "$commit^{commit}" 2>/dev/null; then
		git -C "$dir" fetch --quiet origin >&2
	fi
	git -C "$dir" checkout --quiet --force --detach "$commit" >&2
	echo "$dir"
}

# The NavMesh parser source with compile-sourcemod.ps1's three SourcePawn 1.12 fixes.
navmesh_source() {
	local dir=$CACHE/navmesh-$NAVMESH_COMMIT/addons/sourcemod/scripting base
	base=https://raw.githubusercontent.com/KitRifty/sourcepawn-navmesh/$NAVMESH_COMMIT/addons/sourcemod/scripting
	if [ ! -s "$dir/include/navmesh.inc" ] || [ ! -s "$dir/navmesh.sp" ]; then
		mkdir -p "$dir/include"
		curl --fail --location --silent --show-error --retry 3 -o "$dir/navmesh.sp" "$base/navmesh.sp"
		curl --fail --location --silent --show-error --retry 3 -o "$dir/include/navmesh.inc" "$base/include/navmesh.inc"
		sed -i \
			-e 's/NavPathCostFunctor iCostFunction/Function iCostFunction/' \
			-e 's/view_as<NavPathCostFunctor>(GetNativeFunction(4))/GetNativeFunction(4)/' \
			-e 's/return g_TerrorNavMeshNavMaxViewDistance;/return view_as<int>(g_TerrorNavMeshNavMaxViewDistance);/' \
			"$dir/navmesh.sp"
	fi
	echo "$dir"
}

# run_spcomp <label> <cwd> <args...>: prints spcomp's whole output; a compile error fails the run.
run_spcomp() {
	local label=$1 cwd=$2 status=0 output
	shift 2
	say "compiling $label"
	output=$(cd "$cwd" && "$SPCOMP" "$@" 2>&1) || status=$?
	echo "$output" | grep -E "warning|error|fatal|Code size|Data size" || true
	if [ "$status" -ne 0 ]; then
		echo "$output" | tail -n 40
		say "FAILED: $label (spcomp exit $status)"
		COMPILE_FAILED=$((COMPILE_FAILED + 1))
	fi
}

compile_all() {
	local sm aot navmesh work stamp
	command -v bun >/dev/null || die "the compile needs bun (tools/plugin-build-stamp.ts)"
	sm=$(sourcemod_tree)
	SPCOMP=$(spcomp_in "$sm")
	aot=$(aot_checkout)
	export AOT_DIR=$aot
	navmesh=$(navmesh_source)
	COMPILE_FAILED=0
	mkdir -p "$PLUGINS"
	local stock=$sm/addons/sourcemod/scripting/include
	local aot_scripting=$aot/addons/sourcemod/scripting
	# The build stamp !version and the heartbeat report (renown/version.inc),
	# in a folder of its own; the test builds below compile without it.
	# aot.sp gets its own: the pinned commit and its day (aot/version.inc).
	stamp=$(mktemp -d)
	bun "$ROOT/tools/plugin-build-stamp.ts" "$stamp" "$aot" >/dev/null
	local aot_defines=()
	mapfile -t aot_defines < "$stamp/aot-defines.txt"
	local release_includes=(-i "$stamp" -i "$aot_scripting/include" -i "$stock" -i "$SCRIPTING/include" -i "$SCRIPTING"
		-i "$SCRIPTING/third_party/trails-chroma/include" -i "$navmesh/include")
	local name source defines
	# The release build, the list and order of tools/compile-sourcemod.ps1.
	while read -r name source; do
		defines=()
		[ "$name" != aot.smx ] || defines=("${aot_defines[@]}")
		run_spcomp "$name" "$ROOT" "${release_includes[@]}" "${defines[@]}" -O2 -o "$PLUGINS/$name" "$source"
	done <<-LIST
		aot.smx $aot_scripting/aot.sp
		renown.smx $SCRIPTING/renown.sp
		navmesh.smx $navmesh/navmesh.sp
		trails-chroma.smx $SCRIPTING/third_party/trails-chroma/trails-chroma.sp
		staff_sync.smx $SCRIPTING/staff_sync.sp
		renown_updater.smx $SCRIPTING/renown_updater.sp
	LIST
	# The test builds, the way tools/plugin-test-server.ts compiles them: the
	# repo's and AOT's includes without navmesh.inc; the self-test build with
	# the NavMesh include, as tools/plugin-test.ts --selftest runs navmesh.smx.
	work=$(mktemp -d)
	mkdir -p "$work/include"
	cp -r "$SCRIPTING/include/." "$aot_scripting/include/." "$work/include/"
	rm -f "$work/include/navmesh.inc"
	local test_includes=(-i "$aot_scripting" -i "$aot_scripting/include" -i "$stock" -i "$work/include" -i . -i third_party/trails-chroma/include -i tests)
	run_spcomp "renown.sp RENOWN_TESTS=1" "$SCRIPTING" renown.sp "${test_includes[@]}" RENOWN_TESTS=1 -o "$work/renown-tests.smx"
	run_spcomp "renown.sp self-test build" "$SCRIPTING" renown.sp "${test_includes[@]}" -i "$navmesh/include" RENOWN_TESTS=1 \
		RENOWN_ROBOT_TEST=1 RENOWN_ESCORT_TEST=1 -o "$work/renown-selftest.smx"
	run_spcomp "tests/renown_aot_selftest.sp" "$SCRIPTING" tests/renown_aot_selftest.sp "${test_includes[@]}" \
		-o "$work/renown_aot_selftest.smx"
	run_spcomp "renown.sp speed build" "$SCRIPTING" renown.sp "${test_includes[@]}" RENOWN_SPEED_TEST=1 -o "$work/renown-speed.smx"
	run_spcomp "tests/renown_speed.sp" "$SCRIPTING" tests/renown_speed.sp "${test_includes[@]}" -o "$work/renown_speed.smx"
	rm -rf "$work" "$stamp"
	if [ "$COMPILE_FAILED" -ne 0 ]; then
		say "compile: $COMPILE_FAILED build(s) failed"
		exit 1
	fi
	say "compile: every build compiled"
}

# The 32-bit runtime SteamCMD needs, from the image's package manager.
steamcmd_packages() {
	if [ -e /lib32/libc.so.6 ] && [ -e /usr/lib32/libstdc++.so.6 ]; then
		return
	fi
	command -v apt-get >/dev/null || die "SteamCMD needs lib32gcc-s1 and lib32stdc++6 (no apt-get here)"
	say "installing SteamCMD's 32-bit runtime"
	apt-get update -qq >/dev/null
	DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends lib32gcc-s1 lib32stdc++6 ca-certificates >/dev/null
}

install_server() {
	local free_gb
	free_gb=$(df -Pk "$CACHE" | awk 'NR == 2 { print int($4 / 1048576) }')
	if [ ! -d "$SERVER/tf/maps" ] && [ "$free_gb" -lt 20 ]; then
		die "the TF2 server needs about 12 GB and the cache disk has $free_gb GB free"
	fi
	steamcmd_packages
	local steamcmd=$CACHE/steamcmd archive
	if [ ! -x "$steamcmd/steamcmd.sh" ]; then
		mkdir -p "$steamcmd"
		archive=$(download "$STEAMCMD_URL" steamcmd_linux.tar.gz)
		tar -xzf "$archive" -C "$steamcmd"
	fi
	# SteamCMD often stops on its first start after a self-update: try again.
	local attempt status log=$CACHE/steamcmd.log
	for attempt in 1 2 3; do
		say "SteamCMD: TF2 dedicated server (app $TF2_APP), try $attempt"
		status=0
		"$steamcmd/steamcmd.sh" +force_install_dir "$SERVER" +login anonymous +app_update "$TF2_APP" +quit \
			>"$log" 2>&1 || status=$?
		grep -E "Success|Error|ERROR|Update state|Missing" "$log" | tail -n 5 >&2 || true
		if [ "$status" -eq 0 ] && [ -d "$SERVER/tf/maps" ]; then
			break
		fi
		[ "$attempt" -lt 3 ] || die "SteamCMD did not install the TF2 server (exit $status)"
	done
	# srcds looks for the Steam client library in ~/.steam/sdk32 and sdk64.
	mkdir -p "$HOME/.steam/sdk32" "$HOME/.steam/sdk64"
	ln -sf "$steamcmd/linux32/steamclient.so" "$HOME/.steam/sdk32/steamclient.so"
	ln -sf "$steamcmd/linux64/steamclient.so" "$HOME/.steam/sdk64/steamclient.so"
	# MetaMod:Source and SourceMod, once per pinned version.
	local stamp=$SERVER/tf/addons/.renown-plugin-linux
	if [ "$(cat "$stamp" 2>/dev/null)" != "$MM_FILE $SM_FILE" ]; then
		archive=$(download "$MM_URL" "$MM_FILE" "$MM_SHA256")
		tar -xzf "$archive" -C "$SERVER/tf"
		archive=$(download "$SM_URL" "$SM_FILE" "$SM_SHA256")
		tar -xzf "$archive" -C "$SERVER/tf"
		echo "$MM_FILE $SM_FILE" > "$stamp"
	fi
	say "server: $(du -sh "$SERVER" | cut -f1), $(ls "$SERVER" | grep -E '^srcds_run' | tr '\n' ' ')"
}

# The library plugins, only for the checks that need them: the others run
# without, as they always have.
install_libraries() {
	local mod=$SERVER/tf/addons/sourcemod
	rm -f "$mod/plugins/tf2attributes.smx" "$mod/plugins/tf_econ_data.smx"
	case " $* " in
		*" --live weaponlooks "* | *" --live gauntlet "* | *" --live speed "*) ;;
		*) return 0 ;;
	esac
	cp "$(download "$ATTRIB_URL/tf2attributes.smx" tf2attributes-1.7.5.smx 29e7fd6221924dbf6fa52bba5da33933e0c7e1a96b884b1094c0de635bc0352c)" "$mod/plugins/tf2attributes.smx"
	cp "$(download "$ATTRIB_URL/tf2.attributes.txt" tf2.attributes-1.7.5.txt fe942eb5d8529dee7042782c0f241bfc3417ad91ea533f11540ca85db57a3e11)" "$mod/gamedata/tf2.attributes.txt"
	cp "$(download "$ECON_URL/tf_econ_data.smx" tf_econ_data-0.19.1.10.smx 80fc257d32165fd14fa71cb8616a66dcf2e233a0ee0155e78bc36be85180ca67)" "$mod/plugins/tf_econ_data.smx"
	cp "$(download "$ECON_URL/tf2.econ_data.txt" tf2.econ_data-0.19.1.10.txt cdeb0421fa235e208d9df394f147e559a32e684345e9b0a70a8f71906eec7abe)" "$mod/gamedata/tf2.econ_data.txt"
	say "library plugins: tf2attributes 1.7.5, tf_econ_data 0.19.1.10"
}

# Where the server was when it crashed: the native stack from its core file.
# The run writes one when $RENOWN_CORE_DIR is set and the kernel's core_pattern
# points there (release.yml); without them there is nothing to read.
show_crash() {
	[ -n "${RENOWN_CORE_DIR:-}" ] || return 0
	local core
	core=$(find "$RENOWN_CORE_DIR" -maxdepth 1 -name 'core.*' -size +1M -print -quit)
	if [ -z "$core" ]; then
		say "no core file: the server did not crash, or left none"
		return 0
	fi
	command -v gdb >/dev/null || { say "gdb is missing, so $core is not read"; return 0; }
	local program=$SERVER/srcds_linux
	case "$(file -b "$core")" in *64-bit*) program=$SERVER/srcds_linux64 ;; esac
	say "the server crashed; its stack:"
	(cd "$SERVER" && timeout 180 gdb -batch -nx -ex 'bt 40' -ex 'x/6i $pc' "$program" "$core" 2>&1) |
		grep -E '^(#|=>|Program terminated| +0x)' | cut -c1-240 || true
}

# The test-server rules, checked and written before every run.
hold_server() {
	local relay
	relay=$(find "$SERVER" -iname 'Source-Server-Relay.cfg' -print -quit)
	[ -z "$relay" ] || die "refusing to run: $relay is in the server's tree"
	mkdir -p "$SERVER/tf/cfg"
	cat > "$SERVER/tf/cfg/server.cfg" <<-CFG
		// Written by tools/plugin-linux.sh for each test run: a bots-only test
		// server on 127.0.0.1, no voice and no uploads.
		hostname "Renown plugin test"
		sv_lan 1
		sv_voiceenable 0
		sv_allowupload 0
		sv_allowdownload 0
		sv_password ""
		rcon_password ""
		tf_allow_server_hibernation 0
		renown_api_url "http://127.0.0.1:9"
		renown_sync_url "http://127.0.0.1:9/api/renown/server-sync"
		renown_sync_token ""
	CFG
}

# The live servers' plugins and extensions: the newest release, and what
# tools/fetch-sourcemod-runtime.ps1 brings. Not Accelerator: it would send the
# crash away, and here the core file has the stack.
install_live_plugins() {
	local base=https://github.com/renowntf/renown/releases tag
	tag=$(curl --fail --silent --show-error --location --head --output /dev/null --write-out '%{url_effective}' "$base/latest")
	tag=${tag##*/}
	unzip -qo "$(download "$base/download/$tag/renown-$tag.zip" "renown-$tag.zip")" -d "$ROOT/game"
	(cd "$ROOT" && pwsh -NoProfile -File tools/fetch-sourcemod-runtime.ps1) >&2
	rm -f "$ROOT"/game/tf/addons/sourcemod/extensions/{,x64/}accelerator.ext.so
	cp -r "$ROOT/game/tf/addons/." "$SERVER/tf/addons/"
	say "plugins: Renown $tag with the live servers' libraries"
}

console() {
	tmux send-keys -t renown-reload -l "$1"
	tmux send-keys -t renown-reload Enter
}

# reload_case <name> <bots: 0 or 1> [plugin files to change, or all]: one
# server, one map change. Prints whether the server lived through it.
reload_case() {
	local name=$1 bots=$2 log=$SERVER/tf/console.log bot class file waited=0 result=lived
	shift 2
	rm -f "$log" "${RENOWN_CORE_DIR:-/nonexistent}"/core.*
	# The 32-bit server, as live: CBaseNPC has no 64-bit build.
	tmux new-session -d -s renown-reload -x 200 -y 50 -c "$SERVER" "ulimit -c unlimited; export LD_PRELOAD=/usr/lib32/libstdc++.so.6; exec ./srcds_run -game tf -console -condebug -nohltv -insecure -norestart -nobreakpad -port 27165 +ip 127.0.0.1 +maxplayers 32 +sv_lan 1 +sv_voiceenable 0 +sv_allowupload 0 +tf_allow_server_hibernation 0 +map mvm_decoy"
	until grep -qa 'loaded with server-side contracts' "$log" 2>/dev/null || [ "$waited" -ge 150 ]; do
		sleep 3
		waited=$((waited + 3))
	done
	sleep 20
	if [ "$bots" = 1 ]; then
		bot=$(sed -n 's/^#define TFBOT_IDENTITY_NAME[^"]*"\(.*\)".*/\1/p' "$SCRIPTING/third_party/defenderbots/source/tf2_defenderbots.sp" | tr -d '\r')
		for class in heavyweapons soldier medic engineer; do
			console "tf_bot_add 1 $class red expert noquota $bot"
			sleep 1
		done
		sleep 15
	fi
	console "sm plugins list"
	console "status"
	sleep 3
	pgrep -f 'srcds_linux ' >/dev/null || result="did not start"
	for file in "$@"; do
		if [ "$file" = all ]; then
			touch "$SERVER"/tf/addons/sourcemod/plugins/*.smx
		else
			touch "$SERVER/tf/addons/sourcemod/plugins/$file"
		fi
	done
	console "changelevel mvm_decoy"
	sleep 45
	if [ "$result" = lived ]; then
		console "echo reload-check-alive"
		sleep 3
		grep -qa '^reload-check-alive' "$log" || result=CRASHED
	fi
	echo "reload: $name: $result ($(grep -a '^players' "$log" | tail -n 1 | tr -d '\r'), changed: ${*:-nothing}, map starts: $(grep -ca 'Mapchange to' "$log" || true))"
	if [ "$result" != lived ]; then
		show_crash
		say "last console lines:"
		tail -n 15 "$log" | cut -c1-200 >&2 || true
	fi
	tmux kill-session -t renown-reload 2>/dev/null || true
	pkill -KILL -f 'srcds_linux ' || true
	sleep 2
}

case "${1:-}" in
	reload)
		command -v tmux >/dev/null || die "the reload check needs tmux"
		install_server
		install_live_plugins
		hold_server
		reload_case "bots on, no file changed" 1
		reload_case "nobody on, every plugin changed" 0 all
		reload_case "bots on, every plugin changed" 1 all
		reload_case "bots on, only Defender Bots changed" 1 tf2_defenderbots.smx
		reload_case "bots on, only tf2attributes changed" 1 tf2attributes.smx
		reload_case "bots on, only Renown changed" 1 renown.smx
		;;
	compile)
		compile_all
		;;
	test | nav)
		runner=tools/plugin-test.ts
		[ "$1" = test ] || runner=tools/nav-make.ts
		shift
		command -v bun >/dev/null || die "the run needs bun"
		AOT_DIR=$(aot_checkout)
		export AOT_DIR
		install_server
		install_libraries "$@"
		hold_server
		cd "$ROOT"
		status=0
		say "processor: $(sed -n 's/^model name[^:]*: //p' /proc/cpuinfo | head -n 1), $(nproc) threads"
		[ -z "${RENOWN_CORE_DIR:-}" ] || ulimit -c unlimited || say "no core files: the limit cannot be raised"
		bun "$runner" --server "$SERVER" "$@" || status=$?
		if [ "$status" -ne 0 ] && [ -f "$SERVER/tf/console.log" ]; then
			say "last 60 console lines:"
			tail -n 60 "$SERVER/tf/console.log"
		fi
		if [ "$status" -ne 0 ] && [ -f "$SERVER/srcds-run.log" ]; then
			say "last 40 lines srcds_run printed:"
			tail -n 40 "$SERVER/srcds-run.log"
		fi
		[ "$status" -ne 2 ] || show_crash
		exit "$status"
		;;
	*)
		sed -n '2,40p' "$0"
		exit 64
		;;
esac
