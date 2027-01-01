#!/bin/bash
# Tests infra/game-server/tf2-update.sh (renowntf/renown#280) against fake servers: Steam, steamcmd, rcon,
# systemctl and journalctl are stubs. No TF2, no network. Renown CI runs it on every push (ci.yml, tf2-update).
# By hand, as root in a throwaway container:
#   docker run --rm -v "$PWD/infra/game-server:/w:ro" python:3.12-slim bash /w/test/tf2-update.test.sh
set -u
W=$(cd "$(dirname "$0")/.." && pwd)
S=$(mktemp -d); export S
export TF2U_ROOT=$S/renown TF2U_TF2=$S/tf2 TF2U_LOG=$S/update.log TF2U_RUN=$S/run
export TF2U_CAP=12 TF2U_WARN="8 4" TF2U_POLL=1 TF2U_RETRY=1800
R=$TF2U_ROOT; T=$TF2U_TF2; LOG=$TF2U_LOG
mkdir -p "$S/bin" "$S/active" "$R/secrets" "$T/steamcmd" "$T/base/tf" "$T/missions/tf"
export PATH=$S/bin:$PATH
fail=0; pass=0
ok() { pass=$((pass+1)); echo "PASS $*"; }
no() { fail=$((fail+1)); echo "FAIL $*"; echo "--- log:"; tail -25 "$LOG"; }
expect() { local i; for i in $(seq 1 "${3:-40}"); do grep -qF -- "$2" "$LOG" && { ok "$1"; return; }; sleep 0.5; done; no "$1 (no \"$2\" in the log)"; }
setv() { echo "PatchVersion=$2" > "$T/$1/tf/steam.inf"; }

echo 'INSTANCES="missions:27015:missions:renown.missions.cfg:64"' > "$R/game-ship.sh"
cat > "$S/bin/curl" <<"X"
#!/bin/bash
case " $* " in *" -K - "*)   # a post to the staff Discord
	cat > /dev/null; [ -f "$S/discorddown" ] && exit 22
	while [ $# -gt 0 ]; do [ "$1" = --data-binary ] && echo "$2" >> "$S/discord.log"; shift; done; exit 0;;
esac
[ -f "$S/steamdown" ] && exit 28
for a; do case $a in *UpToDateCheck*) v=${a##*version=};; esac; done
l=$(cat "$S/latest")
if [ "$v" = "$l" ]; then echo '{"response":{"success":true,"up_to_date":true,"version_is_listable":true}}'
else echo "{\"response\":{\"success\":true,\"up_to_date\":false,\"required_version\":$l}}"; fi
X
cat > "$S/bin/systemctl" <<"X"
#!/bin/bash
echo "systemctl $*" >> "$S/systemctl.log"
q=0; [ "$1" = is-active ] && { shift; [ "$1" = -q ] && shift; q=1; }
u=${*: -1}
if [ "$q" = 1 ]; then [ -f "$S/active/$u" ]; exit; fi
case $1 in stop) rm -f "$S/active/$u";; start) touch "$S/active/$u";; esac
X
cat > "$S/bin/sudo" <<"X"
#!/bin/bash
[ "$1" = -u ] && shift 2
exec "$@"
X
cat > "$S/bin/journalctl" <<"X"
#!/bin/bash
touch "$S/journal"; exec tail -n0 -F "$S/journal" 2>/dev/null
X
cat > "$T/steamcmd/steamcmd.sh" <<"X"
#!/bin/bash
[ -f "$S/steamfail" ] && exit 1
while [ $# -gt 0 ]; do [ "$1" = +force_install_dir ] && d=$2; shift; done
mkdir -p "$d/tf"; echo "PatchVersion=$(cat "$S/latest")" > "$d/tf/steam.inf"; echo "steamcmd $d" >> "$S/steamcmd.calls"
X
cat > "$R/rcon.py" <<"X"
import os, sys
S = os.environ["S"]
if os.path.exists(S + "/rcondown"): sys.exit(1)
cmd = sys.argv[4]
if cmd == "status" and os.path.exists(S + "/nocount"): print("hostname: Renown")
elif cmd.startswith("sm_") and os.path.exists(S + "/saydown"): sys.exit(1)
elif cmd == "status": print("players : %s humans, 0 bots (64 max)" % open(S + "/players").read().strip())
elif cmd == "sm exts list": print("[01] REST in Pawn (1.3.1): Provides HTTP and JSON natives")
elif cmd == "sm plugins list": print('01 "Renown" (1.0.0) by renown')
else: open(S + "/rcon.log", "a").write(cmd + "\n")
X
cat > "$R/gamedata-check.py" <<"X"
import os, sys
f = os.environ["S"] + "/gamedata_rc"
rc = int(open(f).read()) if os.path.exists(f) else 0
if rc == 1: print("WRONG renown.games.txt: CTFPlayer::EquipWearable is 430, must be 431")
if rc == 3:  # a key the check cannot place (as stac.txt and connect.games.txt on the live build)
    print("WRONG stac.txt: CNetChan::GetMsgHandler is 47, but the binary has no such virtual function"); rc = 1
if rc == 4: print("WRONG tf2.econ_data.txt: CEconItemSchema::m_AttributeMap is 476, but GetAttributeDefinitionByName does not use that place"); rc = 1
if rc == 5: print("STALE renown.revivemarker.txt: signature Revive is not in server_srv.so"); rc = 0
sys.exit(rc)
X
chmod +x "$S"/bin/* "$T/steamcmd/steamcmd.sh"
U="$W/tf2-update.sh"
touch "$S/active/renown-tf2-update-watch" "$S/active/renown-tf2@missions"

echo 100 > "$S/latest"; setv base 100; setv missions 100; echo 0 > "$S/players"
bash "$U" --check
expect "1 current build: check reports all current" "check: base 100 current, missions 100 current" 2

bash "$U" --watch & WP=$!
expect "watcher starts" "watch: started (cap 12 seconds" 10

echo 101 > "$S/latest"; bash "$U" --check
expect "2 new build: base updated" "detected: TF2 100 -> 101" 2
expect "2 outdated server queued" "detected: missions runs 100, current is 101; update queued" 2
expect "2 empty server updates at once" "applying: missions 100 -> 101 (empty server, players 0)" 20
expect "2 applied" "applied: missions 100 -> 101" 20
expect "2 after-check" "after-check ok: missions answers" 30
expect "2 gamedata check after the update" "gamedata ok: missions build 101" 20

echo 3 > "$S/players"; echo 102 > "$S/latest"; : > "$S/rcon.log"; bash "$U" --check
expect "3 busy: first warning" "warned: missions restart in 12 seconds, chat and center text sent, players 3" 20
expect "3 busy: 8 s warning" "warned: missions restart in 8 seconds" 20
expect "3 busy: 4 s warning" "warned: missions restart in 4 seconds" 20
expect "3 busy: update at the cap" "applying: missions 101 -> 102 (12 seconds cap reached, players 3)" 30
expect "3 applied" "applied: missions 101 -> 102" 20
grep -q "This server restarts in 12 seconds for a TF2 update" "$S/rcon.log" && grep -q "Restarting now for the TF2 update" "$S/rcon.log" && ok "3 chat text sent" || no "3 chat text"
expect "3 after-check" "after-check ok: missions answers, REST in Pawn and Renown loaded" 30; sleep 7

echo 2 > "$S/players"; echo 103 > "$S/latest"; bash "$U" --check
expect "4 busy: warned" "warned: missions restart in 12 seconds, chat and center text sent, players 2" 20
sleep 1.2; echo "Dec 18 renown-game-1 renown-tf2@missions.service[42]: L 12/18/2026 - 17:39:46: Loading map \"mvm_mannworks\"" >> "$S/journal"
expect "4 map change applies before the cap" "applying: missions 102 -> 103 (map change at" 20
expect "4 applied" "applied: missions 102 -> 103" 20; sleep 7

echo 0 > "$S/players"; : > "$S/systemctl.log"
echo "Dec 18 renown-game-1 renown-tf2@missions.service[42]: MasterRequestRestart" >> "$S/journal"
expect "5 srcds restart request starts a check" "detected: srcds on missions says the master server requests a restart" 10
for i in $(seq 1 10); do grep -q "start --no-block renown-tf2-update.service" "$S/systemctl.log" && break; sleep 0.5; done
grep -q "start --no-block renown-tf2-update.service" "$S/systemctl.log" && ok "5 check service started" || no "5 check service not started"

# 5a-5d no restart without a warning
echo 2 > "$S/players"; touch "$S/nocount"; echo 111 > "$S/latest"; bash "$U" --check
expect "5a a status without a player count is not an empty server" "chat and center text sent, players -1" 20
echo 0 > "$S/players"; rm -f "$S/nocount"
expect "5a updates once it is empty" "applying: missions 103 -> 111 (empty server, players 0)" 20
expect "5a applied" "applied: missions 103 -> 111" 20; sleep 7

exec 5>"$R/ship.lock"; flock 5
echo 112 > "$S/latest"; bash "$U" --check; sleep 3; echo 1 > "$S/players"; exec 5>&-
expect "5b a player joined while a package ship held the lock: put off" "put off: missions is not empty any more (players 1), warnings first" 20
expect "5b the player is warned" "chat and center text sent, players 1" 20
expect "5b then the cap" "applying: missions 111 -> 112 (12 seconds cap reached, players 1)" 40
expect "5b applied" "applied: missions 111 -> 112" 20; sleep 7

echo 5 > "$S/players"; echo 113 > "$S/latest"; setv base 113
echo "$(( $(date +%s) - 100 )) 113" > "$S/run/missions.need"
expect "5c the cap ran out while nobody was warned: a last warning" "warned: missions restart in 4 seconds, chat and center text sent, players 5" 20
expect "5c then the update" "applying: missions 112 -> 113 (12 seconds cap reached, players 5)" 30
expect "5c applied" "applied: missions 112 -> 113" 20; sleep 7

echo 6 > "$S/players"; touch "$S/saydown"; echo 114 > "$S/latest"; bash "$U" --check
expect "5d a warning rcon did not take" "NOT sent, rcon did not answer, players 6" 20
rm -f "$S/saydown"
expect "5d is sent again" "chat and center text sent, players 6" 20
echo 0 > "$S/players"
expect "5d applied" "applied: missions 113 -> 114" 30; sleep 7

kill "$WP" 2>/dev/null; pkill -f "tail -n0 -F $S/journal" 2>/dev/null; sleep 1

echo 105 > "$S/latest"; setv missions 104; bash "$U" --boot missions; rc=$?
expect "6 boot updates before the start" "applied: boot missions 104 -> 105" 2
[ $rc = 0 ] && ok "6 boot exits 0" || no "6 boot exit $rc"
echo 106 > "$S/latest"; touch "$S/steamfail"; bash "$U" --boot missions; rc=$?
expect "6 boot: steamcmd fails, old build starts" "boot: missions update FAILED or over 240 s (Steam: 106), starting the old build 105" 2
[ $rc = 0 ] && ok "6 boot still exits 0" || no "6 boot exit $rc"
bash "$U" --boot missions
expect "6 boot: no new try within 30 min" "a boot update failed under 30 min ago" 2
rm -f "$S/steamfail"

echo 1 > "$S/gamedata_rc"; bash "$U" --gamedata missions
expect "7 wrong offset logged" "GAMEDATA WARNING: missions: WRONG renown.games.txt" 2
expect "7 gamedata bad" "gamedata bad: missions build 105, check exit 1" 2
expect "7 alert without webhook is only logged" "alert NOT posted: no staff Discord webhook" 2
rm -f "$S/gamedata_rc"

setv base 106; setv missions 106; echo 106 > "$S/latest"; touch "$S/steamdown"; bash "$U" --check
expect "8 Steam down: asks steamcmd" "base 106, steamcmd has nothing newer (Steam did not answer, asked steamcmd)" 2
rm -f "$S/steamdown"
rm -f "$S/active/renown-tf2-update-watch"; bash "$U" --check
expect "9 a stopped watcher is reported" "WATCHER NOT RUNNING" 2

# 10 keys the check cannot place: an alert only when they are new after a TF2 update, then quiet
echo 3 > "$S/gamedata_rc"; bash "$U" --gamedata missions
expect "10 a key gone with the update alerts" "1 key(s) or signature(s) the check found on build 105 but not now" 2
: > "$LOG"; bash "$U" --gamedata missions
expect "10 the same key on the same build is ok" "(1 keys the check cannot place, as on build 106)" 2
grep -q "ALERT" "$LOG" && no "10 no second alert" || ok "10 no second alert"
rm -f "$S/gamedata_rc"
bash "$U" --boot missions
expect "10 boot runs the gamedata check on a current build" "gamedata ok: missions build 106," 2

# 10b a member that moved, and a signature that is gone with an update, alert as well
echo 4 > "$S/gamedata_rc"; : > "$LOG"; bash "$U" --gamedata missions
expect "10b a member that moved alerts" "ALERT: missions on TF2 build 106: gamedata check. WRONG tf2.econ_data.txt" 2
rm -f "$S/gamedata_rc"; bash "$U" --gamedata missions
echo 5 > "$S/gamedata_rc"; setv missions 107; : > "$LOG"; bash "$U" --gamedata missions
expect "10b a signature gone with the update alerts" "ALERT: missions on TF2 build 107: gamedata check. STALE renown.revivemarker.txt" 2
: > "$LOG"; bash "$U" --gamedata missions
grep -q "ALERT" "$LOG" && no "10b no second alert" || ok "10b no second alert"
rm -f "$S/gamedata_rc"

# 10c a server that is newer than base (its own start updated it) is left alone
touch "$S/active/renown-tf2-update-watch"; : > "$LOG"; bash "$U" --check
expect "10c newer than base: left alone" "missions 107, base only has 106, left as it is" 2
[ -f "$S/run/missions.need" ] && no "10c no restart queued" || ok "10c no restart queued"
setv missions 106

# 10d an update that keeps failing is told once, and again only after it worked
export TF2U_UPDATE_LIMIT=20  # one try of steamcmd
echo 108 > "$S/latest"; touch "$S/steamfail"; : > "$LOG"; bash "$U" --check
grep -q "ALERT" "$LOG" && no "10d no alert before the limit" || ok "10d no alert before the limit"
sleep 2
TF2U_ALERT_AFTER=1 bash "$U" --check
expect "10d a base that stays behind alerts" "ALERT: the server files stay on TF2 build 106 (Steam wants 108)" 2
: > "$LOG"; TF2U_ALERT_AFTER=1 bash "$U" --check
grep -q "ALERT" "$LOG" && no "10d no second alert" || ok "10d no second alert"
rm -f "$S/steamfail"; bash "$U" --check
expect "10d works again" "detected: TF2 106 -> 108" 2
[ -f "$S/run/trouble-base" ] && no "10d the alert is reset" || ok "10d the alert is reset"
unset TF2U_UPDATE_LIMIT
rm -f "$S/run/missions.need"; setv missions 108

# 10e an alert Discord does not take is kept and sent once Discord answers, then never again
echo "https://discord.invalid/webhook" > "$R/secrets/discord-staff-webhook"; : > "$S/discord.log"
touch "$S/discorddown"; echo 1 > "$S/gamedata_rc"; : > "$LOG"; bash "$U" --gamedata missions
expect "10e the failed post is logged" "alert NOT posted: the webhook call failed; the next check sends it again" 2
bash "$U" --check
[ "$(grep -c EquipWearable "$R/alerts.unsent")" = 1 ] && ok "10e still kept while Discord is down" || no "10e the alert was lost"
rm -f "$S/discorddown"; bash "$U" --check
[ "$(grep -c EquipWearable "$S/discord.log")" = 1 ] && ok "10e sent by the next check" || no "10e not sent"
bash "$U" --check; bash "$U" --gamedata missions
[ "$(wc -l < "$S/discord.log")" = 1 ] && [ ! -s "$R/alerts.unsent" ] && ok "10e sent once" || no "10e sent again"
rm -f "$S/gamedata_rc" "$R/secrets/discord-staff-webhook"

# 11 drill: every warning, no update, no restart
: > "$S/rcon.log"; : > "$S/systemctl.log"; echo 0 > "$S/players"
bash "$U" --drill missions 0 > "$S/drill.out"; rc=$?
expect "11 drill done" "drill: missions done, no update, no restart" 2
[ $rc = 0 ] && grep -q "drill: warned: missions restart in 4 seconds" "$S/drill.out" && ok "11 drill prints its lines" || no "11 drill output (rc $rc)"
[ "$(grep -c '(Drill: no restart.)' "$S/rcon.log")" = 4 ] && [ "$(grep -c '^sm_csay' "$S/rcon.log")" = 4 ] && ok "11 drill chat and center text" || no "11 drill rcon: $(cat "$S/rcon.log")"
grep -qE ' (stop|start|restart) ' "$S/systemctl.log" && no "11 drill touched the server" || ok "11 drill leaves the server alone"
n=$(cat "$S/steamcmd.calls" 2>/dev/null | wc -l); bash "$U" --drill missions 0 >/dev/null
[ "$(cat "$S/steamcmd.calls" 2>/dev/null | wc -l)" = "$n" ] && ok "11 drill runs no steamcmd" || no "11 drill ran steamcmd"

echo; echo "$pass passed, $fail failed"
[ $fail = 0 ]
