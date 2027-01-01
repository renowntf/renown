#!/bin/bash
# TF2 updates for the Renown game servers (renowntf/renown#280). Source: infra/game-server/ in the Renown repo,
# installed on the game host by infra/game-server/install.sh as /srv/renown/tf2-update.sh. Every instance in
# INSTANCES of /srv/renown/game-ship.sh is covered (a parked server is covered again once it is back in that list).
#
#   tf2-update.sh --check            renown-tf2-update.timer, every 5 min: asks Steam (ISteamApps/UpToDateCheck)
#                                    whether base runs the current TF2, updates base with steamcmd when not (or when
#                                    Steam does not answer), and queues each instance whose build differs from base
#   tf2-update.sh --watch            renown-tf2-update-watch.service: follows the srcds logs; "needs to be restarted
#                                    to receive the latest update" runs a check at once; updates each queued
#                                    instance: empty or stopped right away; players on: chat and center warnings
#                                    (when found, then 10, 5 and 1 min before the cap), then the next map change or
#                                    the 15 min cap, whichever comes first. No restart without a warning: a warning
#                                    rcon did not take is sent again, a cap that ran out before any warning (the
#                                    watcher was down, a package ship held the lock) gives the last warning's time
#                                    once more, and a server only counts as empty when status says 0 humans
#   tf2-update.sh --boot <inst>      ExecStartPre of renown-tf2@ (drop-in tf2-update.conf): update before every
#                                    start, at most TF2U_BOOT_LIMIT s; when Steam fails the old build starts (logged,
#                                    and no new try for 30 min, so a crash loop does not wait on Steam each time),
#                                    then the gamedata check
#   tf2-update.sh --gamedata <inst>  only the gamedata offset check
#   tf2-update.sh --drill <inst> [s] the player warnings of an update (chat and center text, 15, 10, 5, 1 min and
#                                    "restarting now"), s seconds apart (default 20), with no update and no restart.
#                                    For screenshots of the in-game text. Also: game-ship.sh --update-drill
#
# After every update and before every start: titan's gamedata offset check (gamedata-check.py, from titantf/titan
# game/server at 7be439ab) on the gamedata files the live package ships; after an update also game-ship.sh's
# after-check (REST in Pawn and Renown loaded). The check cannot place every key (engine classes, struct members,
# keys that are not named Class::Method): it calls those "no such virtual function" even on a good build (29 on
# build 11345174), so they are not alerts by themselves. Alerts (Infra 3, 19 Dec 2026): a key the check finds in
# another vtable slot ("must be N") or a member the game's own code reads elsewhere (both a sure wrong offset), the
# check not running, or after a TF2 update a key it cannot place, or a signature that is gone, that it did not list
# before (the plugin may refuse to load).
# Also an alert, once a day for each (renowntf/renown#1042): base stays behind for TF2U_ALERT_AFTER s although Steam
# has a newer TF2, steamcmd fails for four times as long while Steam gives no answer, an instance did not take its
# update, or the watcher does not run. The lines of the last check are kept in
# $R/gamedata-<inst>.known; a key a package ship adds is logged as a warning only.
# An alert posts to the staff Discord through the webhook in secrets/discord-staff-webhook, when that file exists
# (it is never printed); without it the alert is only logged ("ALERT:" lines). An alert Discord did not take waits in
# $R/alerts.unsent, and every --check sends it again until it is posted (renowntf/renown#1044).
# Lock: /srv/renown/ship.lock, the one game-ship.sh takes, held from the stop to the start of an instance, so a
# package ship and an update never restart the same server at once. steamcmd runs one at a time (steamcmd.lock).
# Log: /var/log/renown-tf2-update.log: one "check:" line per check, plus detected, warned, applying, applied,
# update FAILED, after-check ok|bad and gamedata ok|bad lines.
# Test knobs (seconds): TF2U_CAP 900, TF2U_WARN "600 300 60" (before the cap, descending), TF2U_POLL 5,
# TF2U_BOOT_LIMIT 240, TF2U_UPDATE_LIMIT 1500, TF2U_RETRY 1800, TF2U_ALERT_AFTER 1800; TF2U_STEAM_EXTRA adds steamcmd arguments;
# TF2U_AFTER_EXT / TF2U_AFTER_PLUGIN name what the after-check needs ("REST in Pawn" / "Renown").
set -u
R=${TF2U_ROOT:-/srv/renown}; T=${TF2U_TF2:-/srv/tf2}
LOG=${TF2U_LOG:-/var/log/renown-tf2-update.log}
RUN=${TF2U_RUN:-/run/renown-tf2-update}
CAP=${TF2U_CAP:-900}; WARN=${TF2U_WARN:-600 300 60}; POLL=${TF2U_POLL:-5}
BOOT_LIMIT=${TF2U_BOOT_LIMIT:-240}; UPDATE_LIMIT=${TF2U_UPDATE_LIMIT:-1500}; RETRY=${TF2U_RETRY:-1800}
ALERT_AFTER=${TF2U_ALERT_AFTER:-1800}
STEAM_EXTRA=${TF2U_STEAM_EXTRA:-}
AFTER_EXT=${TF2U_AFTER_EXT:-REST in Pawn}; AFTER_PLUGIN=${TF2U_AFTER_PLUGIN:-Renown}
WEBHOOK=$R/secrets/discord-staff-webhook
UNSENT=$R/alerts.unsent  # one alert a line

ECHO=0  # 1: say also prints (the drill, run by hand)
say() { local l; l="tf2-update $(TZ=Asia/Singapore date '+%F %H:%M:%S SGT'): $*"; echo "$l" >> "$LOG"; [ "$ECHO" = 0 ] || echo "$l"; return 0; }
instances() { sed -n 's/^INSTANCES="\(.*\)"$/\1/p' "$R/game-ship.sh"; }
ver() { sed -n 's/^PatchVersion=//p' "$1/tf/steam.inf" 2>/dev/null | tr -dc '0-9'; }
behind() { # inst: is its TF2 older than base? Its own start can bring it further than base: that is not a downgrade
	local b i; b=$(ver "$T/base"); i=$(ver "$T/$1"); [ -n "$b" ] && [ "${i:-0}" -lt "$b" ]
}
age() { local m; m=$(stat -c %Y "$1" 2>/dev/null) || { echo 999999; return; }; echo $(( $(date +%s) - m )); }
hm() { TZ=Asia/Singapore date -d "@$1" '+%H:%M:%S'; }
span() { if [ "$1" -ge 90 ]; then echo "$(( ($1 + 30) / 60 )) minutes"; elif [ "$1" -ge 60 ]; then echo "1 minute"; else echo "$1 seconds"; fi; }

steam_says() { # version [timeout] -> ok | <required version> | unknown
	local out
	[ -n "$1" ] || { echo unknown; return; }
	out=$(curl -fsS --max-time "${2:-20}" "https://api.steampowered.com/ISteamApps/UpToDateCheck/v1/?appid=440&version=$1" 2>/dev/null |
		python3 -c 'import json,sys
r = json.load(sys.stdin)["response"]
print("unknown" if not r.get("success") else "ok" if r.get("up_to_date") else r.get("required_version") or "unknown")' 2>/dev/null) || out=unknown
	echo "${out:-unknown}"
}

steam_update() { # dir limit: app_update 232250 into $T/<dir> as tf2, no validate (addons and cfg stay), 3 tries in the limit
	local dir=$1 end=$(( $(date +%s) + $2 )) wait=600 left i
	[ "$2" -lt "$wait" ] && wait=60
	exec 7>"$R/steamcmd.lock"
	flock -w "$wait" 7 || { exec 7>&-; say "steamcmd busy for $wait s, $dir not updated"; return 1; }
	for i in 1 2 3; do
		left=$(( end - $(date +%s) )); [ "$left" -gt 15 ] || break
		# shellcheck disable=SC2086
		timeout -k 20 "$left" sudo -u tf2 "$T/steamcmd/steamcmd.sh" +force_install_dir "$T/$dir" +login anonymous \
			+app_update 232250 $STEAM_EXTRA +quit >> "$R/steamcmd.log" 2>&1 7>&- 8>&- 9>&- && { exec 7>&-; return 0; }
		pkill -u tf2 -f "force_install_dir $T/$dir " 2>/dev/null
		sleep 10
	done
	exec 7>&-
	return 1
}

players() { # inst port: humans from rcon status; -1 when it does not answer, or answers without the count
	local out
	out=$(timeout 15 python3 "$R/rcon.py" 127.0.0.1 "$2" "$R/secrets/rcon-$1" status 2>/dev/null) || { echo -1; return; }
	echo "$out" | sed -n 's/^players *: *\([0-9]*\) humans.*/\1/p' | head -1 | grep . || echo -1
}
rcon() { timeout 15 python3 "$R/rcon.py" 127.0.0.1 "$2" "$R/secrets/rcon-$1" "$3" 2>/dev/null; }

alert() { # staff Discord alert through $WEBHOOK (root only, never printed); without it, only the log
	say "ALERT: $*"
	if [ ! -s "$WEBHOOK" ]; then say "alert NOT posted: no staff Discord webhook on this host ($WEBHOOK)"; return 0; fi
	local line; line=$(tr '\n' ' ' <<< "$*")
	if post "$line"; then say "alert posted to the staff Discord"; return 0; fi
	grep -qxF -- "$line" "$UNSENT" 2>/dev/null || echo "$line" >> "$UNSENT"
	say "alert NOT posted: the webhook call failed; the next check sends it again"
}
post() { # text: one message through $WEBHOOK; fails when Discord did not take it
	local body
	body=$(python3 -c 'import json,sys; print(json.dumps({"content": sys.argv[1][:1900], "allowed_mentions": {"parse": []}}))' "Renown TF2 update: $1")
	printf 'url = "%s"\n' "$(tr -d '\r\n' < "$WEBHOOK")" | curl -fsS -m 15 -K - -H 'Content-Type: application/json' --data-binary "$body" -o /dev/null 2>/dev/null
}
resend() { # the alerts Discord did not take; only --check calls it, under check.lock
	local line down=0 f=$UNSENT.sending
	[ -s "$WEBHOOK" ] || return 0
	[ -f "$f" ] && { cat "$f" >> "$UNSENT"; rm -f "$f"; }   # a check that was cut off: rather twice than never
	[ -s "$UNSENT" ] || return 0
	mv -f "$UNSENT" "$f"                                    # a new alert can arrive meanwhile
	while IFS= read -r line; do
		if [ "$down" = 0 ] && post "$line"; then say "late alert posted to the staff Discord: $line"
		else down=1; echo "$line" >> "$UNSENT"; fi
	done < "$f"
	rm -f "$f"
}

trouble() { # key seconds text: one alert a day once the same thing has gone wrong for that long
	local f=$RUN/trouble-$1
	[ -s "$f" ] || date +%s > "$f"
	[ $(( $(date +%s) - $(cat "$f") )) -ge "$2" ] && [ "$(age "$f.told")" -ge 86400 ] || return 0
	touch "$f.told"; alert "$3"
}
trouble_over() { rm -f "$RUN/trouble-$1" "$RUN/trouble-$1.told"; }

gamedata() { # inst: titan's offset check on the gamedata files of the live package (else of the live source)
	local inst=$1 dir=$T/$1 tmp like w rc=0 n c l b kb known=$R/gamedata-$1.known cur new sure gone bad u all
	tmp=$(mktemp -d); like=$tmp
	grep -E '^tf/addons/sourcemod/gamedata/[^/]+\.txt$' "$R/pkg.list" 2>/dev/null | sed 's#.*/##' | while read -r l; do : > "$tmp/$l"; done
	if [ -z "$(ls -A "$tmp")" ]; then
		c=$(cat "$R/$inst.commit" 2>/dev/null || true)
		[ -d "$R/src-${c:0:8}/game/tf/addons/sourcemod/gamedata" ] && like=$R/src-${c:0:8}/game/tf/addons/sourcemod/gamedata
	fi
	n=$(ls "$like" | grep -c .)
	w=$(timeout 30 python3 -I "$R/gamedata-check.py" --quiet --like "$like" "$dir/tf/bin/server_srv.so" "$dir/tf/addons/sourcemod/gamedata" 2>&1) || rc=$?
	rm -rf "$tmp"
	b=$(ver "$dir")
	cur=$(grep -E '^(WRONG|STALE) ' <<< "$w" | LC_ALL=C sort -u)
	if [ "$rc" -ge 2 ] || { [ "$rc" = 1 ] && [ -z "$cur" ]; }; then
		say "gamedata bad: $inst build $b, check exit $rc, the check could not run ($(tail -1 <<< "$w"))"
		alert "$inst on TF2 build $b: the gamedata check could not run (exit $rc)"
		return 1
	fi
	# Lines of the last check: "build N", then its WRONG and STALE lines. Only what is new against it counts.
	kb=$(sed -n '1s/^build //p' "$known" 2>/dev/null)
	if [ -f "$known" ]; then new=$(LC_ALL=C comm -13 <(sed 1d "$known" | LC_ALL=C sort -u) <(echo "$cur") | grep .); else new=$cur; fi
	sure=$(grep '^WRONG ' <<< "$new" | grep -vF 'no such virtual function')   # another slot or place: a sure wrong offset
	gone=""; [ -n "$kb" ] && [ "$kb" != "$b" ] && gone=$(grep -E '^STALE |no such virtual function' <<< "$new")  # gone with the update?
	bad=$(printf '%s\n%s\n' "$sure" "$gone" | grep .)
	u=$(grep -cF 'no such virtual function' <<< "$cur"); all=$(grep '^WRONG ' <<< "$cur" | grep -cvF 'no such virtual function')
	{ echo "build $b"; [ -n "$cur" ] && echo "$cur"; } > "$known.new" && mv -f "$known.new" "$known"
	while IFS= read -r l; do [ -n "$l" ] && say "GAMEDATA WARNING: $inst: $l"; done <<< "$bad"
	if [ -n "$kb" ]; then   # a new key the check cannot place on the same build came with a package ship
		while IFS= read -r l; do [ -n "$l" ] && ! grep -qxF -- "$l" <<< "$bad" && say "gamedata note: $inst: new since the last check on this build: $l"; done <<< "$new"
	fi
	if [ -n "$bad" ]; then
		say "gamedata bad: $inst build $b, check exit $rc: $(grep -c . <<< "$sure") wrong offset(s), $(grep -c . <<< "$gone") key(s) or signature(s) the check found on build $kb but not now; a plugin with a wrong offset can crash the server"
		alert "$inst on TF2 build $b: gamedata check. $(head -3 <<< "$bad" | tr '\n' ' ')"
		return 1
	fi
	if [ "$all" -gt 0 ]; then say "gamedata bad: $inst build $b, $all wrong offset(s) already reported (see $known)"; return 1; fi
	say "gamedata ok: $inst build $b, $n package gamedata files, no wrong offset ($u keys the check cannot place, $([ -n "$kb" ] && echo "as on build $kb" || echo "first check, kept in $known"))"
	return 0
}

after_check() { # inst port: as game-ship.sh --check, up to 180 s for the server to come up
	local i e p
	for i in $(seq 1 36); do
		sleep 5
		e=$(rcon "$1" "$2" "sm exts list") || continue
		p=$(rcon "$1" "$2" "sm plugins list") || continue
		if grep -q "$AFTER_EXT" <<<"$e" && ! grep -q 'FAILED.*rip.ext' <<<"$e" && grep -q "\"$AFTER_PLUGIN\"" <<<"$p" &&
			! grep -qE "<(Failed|Error)> \"$AFTER_PLUGIN\"" <<<"$p"; then
			say "after-check ok: $1 answers, $AFTER_EXT and $AFTER_PLUGIN loaded ($(( i * 5 )) s after the start)"; return 0
		fi
	done
	say "after-check bad: $1 did not show $AFTER_EXT and $AFTER_PLUGIN within 180 s of the start"
	alert "$1 did not come back right after a TF2 update (no $AFTER_EXT or $AFTER_PLUGIN within 180 s)"
	return 1
}

clear_warned() { rm -f "$RUN/$1.warned" "$RUN/$1.noticed" "$RUN/$1.unsent" "$RUN/$1.grace"; }
clear_state() { clear_warned "$1"; rm -f "$RUN/$1.need" "$RUN/$1.srcds" "$RUN/$1.applying"; }

apply() { # inst port reason: stop, update, start under ship.lock; then the after-check and the gamedata check
	local inst=$1 port=$2 why=$3 old new bv was=0 t0 n
	exec 8>"$R/ship.lock"
	if ! flock -w 600 8; then exec 8>&-; say "apply waits: $inst, a package ship holds the lock (next try in $POLL s)"; return 1; fi
	t0=$(date +%s); old=$(ver "$T/$inst"); bv=$(ver "$T/base")
	systemctl is-active -q "renown-tf2@$inst" && was=1
	if ! behind "$inst"; then   # its own start brought it up to date while this waited for the lock
		exec 8>&-; say "$inst: already on $old, nothing to update"; clear_state "$inst"; return 0
	fi
	n=0; [ $was = 1 ] && n=$(players "$inst" "$port")
	case $why in "empty server"|"server not running")   # the lock can take minutes: is it still empty?
		if [ "$n" != 0 ]; then
			exec 8>&-; clear_warned "$inst"
			say "put off: $inst is not empty any more (players $n), warnings first"; return 1
		fi ;;
	esac
	if [ "$n" != 0 ] && [ "$n" != -1 ]; then
		rcon "$inst" "$port" "sm_csay TF2 update: restarting now" >/dev/null
		rcon "$inst" "$port" "sm_say [TF2 update] Restarting now for the TF2 update. Rejoin in a minute or two." >/dev/null
		sleep 3
	fi
	echo "$was" > "$RUN/$inst.applying"
	say "applying: $inst $old -> $bv ($why, players $n)"
	[ -f "$R/$inst.pending" ] && say "$inst: a staged package restart is pending too; this restart loads its files"
	[ $was = 1 ] && systemctl stop "renown-tf2@$inst"
	steam_update "$inst" "$UPDATE_LIMIT" || say "update FAILED: $inst, steamcmd did not finish (see $R/steamcmd.log)"
	chown -R tf2:tf2 "$T/$inst/tf/addons" "$T/$inst/tf/cfg" 2>/dev/null
	new=$(ver "$T/$inst")
	if ! behind "$inst"; then
		trouble_over "$inst"
		say "applied: $inst $old -> $new in $(( $(date +%s) - t0 )) s ($why)"
		clear_state "$inst"; rm -f "$RUN/$inst.failed"
	else
		say "update FAILED: $inst still $new, base $bv; next try in $(( RETRY / 60 )) min"
		clear_state "$inst"; date +%s > "$RUN/$inst.failed"
		trouble "$inst" 0 "$inst did not take the TF2 update: still build $new, current is $bv. Players with the new TF2 cannot join. Next try in $(( RETRY / 60 )) min."
	fi
	[ $was = 1 ] && systemctl start "renown-tf2@$inst"
	rm -f "$RUN/$inst.applying"
	exec 8>&-
	[ $was = 1 ] && after_check "$inst" "$port"
	[ "$new" != "$old" ] && gamedata "$inst"
	return 0
}

warn() { # inst port seconds players [drill: the same text, the chat line says no restart follows]; 1 when not sent
	local label ok=sent tag="" pre=""
	label=$(span "$3")
	[ -n "${5:-}" ] && { tag=" (Drill: no restart.)"; pre="drill: "; }
	rcon "$1" "$2" "sm_say [TF2 update] This server restarts in $label for a TF2 update, or at the next map change if that comes first. Rejoin in a minute or two.$tag" >/dev/null || ok="NOT sent, rcon did not answer"
	rcon "$1" "$2" "sm_csay TF2 update: server restarts in $label" >/dev/null || ok="NOT sent, rcon did not answer"
	say "${pre}warned: $1 restart in $label, chat and center text $ok, players $4"
	[ "$ok" = sent ]
}

drill() { # inst [gap s]: every player warning of an update window, gap s apart; no update, no restart (#280 screenshots)
	local inst=$1 gap=${2:-20} spec i p port="" w ok=sent
	for spec in $(instances); do IFS=: read -r i p _ _ _ <<<"$spec"; [ "$i" = "$inst" ] && port=$p; done
	[ -n "$port" ] || { echo "tf2-update.sh: $inst is not in INSTANCES of $R/game-ship.sh" >&2; return 2; }
	[[ $gap =~ ^[0-9]+$ ]] || { echo "tf2-update.sh: gap must be seconds" >&2; return 2; }
	[ -f "$RUN/$inst.need" ] && { say "drill: $inst NOT run, a real update is queued"; return 1; }
	ECHO=1
	say "drill: $inst start, players $(players "$inst" "$port"); the warnings of a $(span "$CAP") window, $gap s apart, then the restart notice; no update, no restart"
	for w in $CAP $WARN; do
		warn "$inst" "$port" "$w" "$(players "$inst" "$port")" drill
		sleep "$gap"
	done
	rcon "$inst" "$port" "sm_csay TF2 update: restarting now" >/dev/null || ok="NOT sent, rcon did not answer"
	rcon "$inst" "$port" "sm_say [TF2 update] Restarting now for the TF2 update. Rejoin in a minute or two. (Drill: no restart.)" >/dev/null || ok="NOT sent, rcon did not answer"
	say "drill: warned: $inst restarting now, chat and center text $ok"
	sleep "$gap"
	rcon "$inst" "$port" "sm_say [TF2 update] Drill over. No update, no restart." >/dev/null || true
	say "drill: $inst done, no update, no restart (server $(systemctl is-active "renown-tf2@$inst"), players $(players "$inst" "$port"))"
}

step() { # inst port: one pass of the rule for a queued instance
	local inst=$1 port=$2 t0 want left n m w due="" noticed
	read -r t0 want < "$RUN/$inst.need" || return 0
	if ! behind "$inst"; then say "$inst: already on $(ver "$T/$inst"), nothing to update"; clear_state "$inst"; return 0; fi
	systemctl is-active -q "renown-tf2@$inst" || { apply "$inst" "$port" "server not running"; return; }
	n=$(players "$inst" "$port")
	[ "$n" = 0 ] && { apply "$inst" "$port" "empty server"; return; }
	left=$(( t0 + CAP - $(date +%s) ))
	noticed=$(cat "$RUN/$inst.noticed" 2>/dev/null || echo 0); m=$(cat "$RUN/$inst.mapchange" 2>/dev/null || echo 0)
	if [ "$noticed" -gt 0 ] && [ "$m" -gt "$noticed" ]; then apply "$inst" "$port" "map change at $(hm "$m")"; return; fi
	if [ "$left" -le 0 ]; then
		if [ "$noticed" -gt 0 ] || [ "$n" -le 0 ] || [ -f "$RUN/$inst.grace" ]; then
			apply "$inst" "$port" "$(span "$CAP") cap reached"; return
		fi
		left=${WARN##* }; touch "$RUN/$inst.grace"   # once: players are on and none of them was warned
		echo "$(( $(date +%s) - CAP + left )) $want" > "$RUN/$inst.need"
		say "$inst: the $(span "$CAP") are over, but no warning went out; $(span "$left") more"
	fi
	for w in $CAP $WARN; do
		[ "$left" -le "$w" ] && ! grep -qx "$w" "$RUN/$inst.warned" 2>/dev/null && due=$w
	done
	[ -n "$due" ] || return 0
	[ "$(age "$RUN/$inst.unsent")" -ge $(( POLL * 4 )) ] || return 0   # rcon did not take the last try
	w=$due; [ "$left" -lt $(( due - 30 )) ] && w=$left                 # a late warning says the time that is left
	if ! warn "$inst" "$port" "$w" "$n"; then touch "$RUN/$inst.unsent"; return 0; fi
	rm -f "$RUN/$inst.unsent"
	for w in $CAP $WARN; do [ "$left" -le "$w" ] && echo "$w" >> "$RUN/$inst.warned"; done
	[ "$noticed" -gt 0 ] || date +%s > "$RUN/$inst.noticed"
	return 0
}

follow() { # srcds lines of every renown-tf2@ unit: update requests and map changes
	local line inst last
	journalctl -f -n0 -o with-unit -u 'renown-tf2@*' 2>/dev/null | while IFS= read -r line; do
		case $line in
		*MasterRequestRestart*|*"needs to be restarted in order to receive the latest update"*|*"server is out of date"*)
			[[ $line =~ \ renown-tf2@([A-Za-z0-9_-]+)\.service\[ ]] || continue
			inst=${BASH_REMATCH[1]}
			[ -f "$RUN/$inst.need" ] && continue
			last=$(age "$RUN/$inst.srcds"); [ "$last" -lt 300 ] && continue
			date +%s > "$RUN/$inst.srcds"
			say "detected: srcds on $inst says the master server requests a restart for a TF2 update; checking now"
			systemctl start --no-block renown-tf2-update.service ;;
		*'Loading map "'*)
			[[ $line =~ \ renown-tf2@([A-Za-z0-9_-]+)\.service\[ ]] && date +%s > "$RUN/${BASH_REMATCH[1]}.mapchange" ;;
		esac
	done
}

watch() {
	local spec inst port fpid
	mkdir -p "$RUN"
	say "watch: started (cap $(span "$CAP"), warnings $(for w in $WARN; do printf '%s, ' "$(span "$w")"; done)before it; follows the srcds logs)"
	for spec in $(instances); do IFS=: read -r inst port _ _ _ <<<"$spec"
		# an update cut off between stop and start (watcher restarted) leaves the server stopped: start it again
		if [ "$(cat "$RUN/$inst.applying" 2>/dev/null)" = 1 ] && ! systemctl is-active -q "renown-tf2@$inst"; then
			say "watch: $inst was left stopped by a cut-off update, starting it"; systemctl start "renown-tf2@$inst"
		fi
		rm -f "$RUN/$inst.applying"
	done
	follow & fpid=$!
	while sleep "$POLL"; do
		kill -0 "$fpid" 2>/dev/null || { say "watch: the log follower stopped, the watcher restarts"; exit 1; }
		for spec in $(instances); do IFS=: read -r inst port _ _ _ <<<"$spec"
			[ -f "$RUN/$inst.need" ] && step "$inst" "$port"
		done
	done
}

check() {
	local bv iv req nbv why late=0 asked="" spec inst port t0 parts=() now
	mkdir -p "$RUN"
	exec 9>"$RUN/check.lock"; flock -w 1800 9 || { say "check: another check still runs"; exit 75; }
	resend
	now=$(date +%s); bv=$(ver "$T/base")
	for spec in $(instances); do IFS=: read -r inst _ _ _ _ <<<"$spec"   # srcds asked, but we think it is current
		[ "$(age "$RUN/$inst.srcds")" -lt "$RETRY" ] && [ "$(ver "$T/$inst")" = "$bv" ] && asked="$asked $inst"
	done
	req=$(steam_says "$bv")
	if [ "$req" = ok ] && [ -z "$asked" ]; then parts+=("base $bv current")
	else
		case $req in ok) why="srcds asked on$asked";; unknown) why="Steam did not answer, asked steamcmd";; *) why="Steam wants $req";; esac
		if steam_update base "$UPDATE_LIMIT"; then
			nbv=$(ver "$T/base")
			if [ "$nbv" != "$bv" ]; then say "detected: TF2 $bv -> $nbv ($why); base updated"; parts+=("base $bv -> $nbv"); bv=$nbv
			else parts+=("base $bv, steamcmd has nothing newer ($why)"); [ "$req" = ok ] || [ "$req" = unknown ] || late=$ALERT_AFTER; fi
		else
			late=$ALERT_AFTER; [ "$req" = ok ] || [ "$req" = unknown ] && late=$(( ALERT_AFTER * 4 ))
			say "base update FAILED ($why; see $R/steamcmd.log)"; parts+=("base $bv update FAILED ($why)")
		fi
	fi
	if [ "$late" = 0 ]; then trouble_over base
	else trouble base "$late" "the server files stay on TF2 build $bv ($why) since $(hm "$(cat "$RUN/trouble-base" 2>/dev/null || echo "$now")"). After a TF2 update nobody can join until this works. See $R/steamcmd.log."; fi
	for spec in $(instances); do IFS=: read -r inst port _ _ _ <<<"$spec"
		[ -f "$T/$inst/tf/steam.inf" ] || { parts+=("$inst not installed"); continue; }
		iv=$(ver "$T/$inst")
		if [ "$iv" = "$bv" ]; then parts+=("$inst $iv current")
		elif ! behind "$inst"; then parts+=("$inst $iv, base only has ${bv:-no build}, left as it is")
		elif [ -f "$RUN/$inst.need" ]; then read -r t0 _ < "$RUN/$inst.need"; parts+=("$inst $iv update queued since $(hm "$t0")")
		elif [ "$(age "$RUN/$inst.failed")" -lt "$RETRY" ]; then parts+=("$inst $iv out of date, last update failed, retry after $(hm $(( $(stat -c %Y "$RUN/$inst.failed") + RETRY )))")
		else echo "$now $bv" > "$RUN/$inst.need"; say "detected: $inst runs $iv, current is $bv; update queued"; parts+=("$inst $iv out of date, update queued")
		fi
	done
	if systemctl is-active -q renown-tf2-update-watch; then trouble_over watcher
	else
		parts+=("WATCHER NOT RUNNING, queued updates wait")
		trouble watcher "$ALERT_AFTER" "the watcher that installs TF2 updates does not run, so queued updates wait"
	fi
	say "check: $(printf '%s, ' "${parts[@]}" | sed 's/, $//')"
}

boot() { # inst: before every start, the update, then the gamedata check (Infra 3, 19 Dec 2026); always exits 0 so srcds starts
	boot_update "$1"
	[ -f "$T/$1/tf/bin/server_srv.so" ] && gamedata "$1"
	return 0
}

boot_update() { # inst
	local inst=$1 iv nv req
	mkdir -p "$RUN"
	iv=$(ver "$T/$inst"); [ -n "$iv" ] || { say "boot: $inst has no steam.inf, starting it as it is"; return 0; }
	req=$(steam_says "$iv" 10)
	[ "$req" = ok ] && { say "boot: $inst $iv current"; return 0; }
	if [ "$(age "$RUN/boot.failed")" -lt 1800 ]; then
		say "boot: $inst $iv (Steam: $req); a boot update failed under 30 min ago, starting the old build without a new try"; return 0
	fi
	if steam_update "$inst" "$BOOT_LIMIT"; then
		nv=$(ver "$T/$inst")
		chown -R tf2:tf2 "$T/$inst/tf/addons" "$T/$inst/tf/cfg" 2>/dev/null
		if [ "$nv" != "$iv" ]; then say "applied: boot $inst $iv -> $nv"; clear_state "$inst"
		else say "boot: $inst $iv, steamcmd has nothing newer (Steam: $req)"; fi
	else
		touch "$RUN/boot.failed"
		say "boot: $inst update FAILED or over $BOOT_LIMIT s (Steam: $req), starting the old build $iv"
	fi
	return 0
}

[ "$(id -u)" = 0 ] || { echo "tf2-update.sh: run as root" >&2; exit 1; }
case "${1:-}" in
	--check) check ;;
	--watch) watch ;;
	--boot) boot "${2:?instance}" ;;
	--gamedata) mkdir -p "$RUN"; gamedata "${2:?instance}" ;;
	--drill) mkdir -p "$RUN"; drill "${2:?instance}" "${3:-20}" ;;
	*) sed -n '2,39p' "$0"; exit 2 ;;
esac
