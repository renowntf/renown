#!/bin/bash
# Installs the TF2 update rule (renowntf/renown#280) on the game host. Run as root from a copy of infra/game-server/:
#   sudo bash install.sh --check   what an install would change; changes nothing
#   sudo bash install.sh           tf2-update.sh and gamedata-check.py to /srv/renown, the units to
#                                  /etc/systemd/system, the 5 min check timer and the watcher on
#   sudo bash install.sh --undo    the way back: every file, and timer and watcher on or off, as before the last install
# It restarts no game server, and waits for none: while one is being updated it stops and changes nothing. The files
# from before go to /srv/renown/tf2-update-saved/<date>; when the watcher does not start, they go back by themselves.
# Running it again is safe. Steps for the host: docs/internal/game-host-scripts.md.
set -eEuo pipefail
cd "$(dirname "$0")"
die() { echo "install.sh: $*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || die "run as root"
R=${TF2U_ROOT:-/srv/renown}; U=${TF2U_UNITS:-/etc/systemd/system}; SAVED=$R/tf2-update-saved
UNITS="renown-tf2-update.timer renown-tf2-update-watch.service"
files() { # source, target, mode
	local f
	for f in tf2-update.sh gamedata-check.py; do echo "$f $R/$f 0755"; done
	for f in renown-tf2-update.timer renown-tf2-update.service renown-tf2-update-watch.service; do
		echo "systemd/$f $U/$f 0644"
	done
	echo "systemd/renown-tf2@.service.d/tf2-update.conf $U/renown-tf2@.service.d/tf2-update.conf 0644"
}
place() { # source target mode: whole or not at all, so a script that runs keeps its old text
	install -D -m "$3" -o root -g root "$1" "$2.new"
	mv -f "$2.new" "$2"
}
changed() { # prints what differs
	local src target mode
	while read -r src target mode; do
		if [ ! -f "$target" ]; then echo "new      $target"
		elif ! cmp -s "$src" "$target"; then echo "changes  $target"; fi
	done < <(files)
}
lock() { # an update holds ship.lock from the stop to the start of a server: a new watcher then would leave it stopped
	exec 8>> "$R/ship.lock"
	flock -w "${TF2U_LOCK_WAIT:-10}" 8 || die "a game server is being updated or gets a package now; nothing changed, try again in a few minutes"
}
save() { # folder
	local src target mode u
	mkdir -p "$1"
	while read -r src target mode; do
		if [ -f "$target" ]; then cp -p "$target" "$1/"; fi
	done < <(files)
	for u in $UNITS; do if systemctl is-enabled -q "$u" 2> /dev/null; then touch "$1/$u.on"; fi; done
	touch "$1/complete"
}
running() {
	local u
	sleep "${TF2U_SETTLE:-3}"   # a watcher that stops at once is started again after 10 s, so it is not active here
	for u in $UNITS; do systemctl is-active -q "$u" || { echo "install.sh: $u does not run" >&2; return 1; }; done
}
put_back() { # folder
	local src target mode u
	for u in $UNITS; do [ -f "$1/$u.on" ] || systemctl disable -q --now "$u" || true; done
	while read -r src target mode; do
		if [ -f "$1/$(basename "$target")" ]; then
			cp -p "$1/$(basename "$target")" "$target.new"; mv -f "$target.new" "$target"
		else rm -f "$target"; fi
	done < <(files)
	systemctl daemon-reload
	for u in $UNITS; do
		if [ -f "$1/$u.on" ]; then systemctl enable -q "$u"; systemctl restart "$u"; fi
	done
	mv "$1" "$(dirname "$1")/undone-$(basename "$1")"
}

case "$*" in
--check)
	w=$(changed); echo "${w:-nothing to change}"; exit 0 ;;
--undo)
	last=$(ls -1d "$SAVED"/2*/complete 2> /dev/null | tail -1) || true
	[ -n "$last" ] || die "no install to take back"
	lock; put_back "$(dirname "$last")"
	echo "the files from before $(basename "$(dirname "$last")") are back"; exit 0 ;;
"") ;;
*) die "usage: install.sh [--check|--undo]" ;;
esac

for c in flock cmp curl python3; do command -v "$c" > /dev/null || die "$c is missing"; done
bash -n tf2-update.sh
python3 -c "import ast,sys; ast.parse(open(sys.argv[1]).read())" gamedata-check.py
lock
what=$(changed)
if [ -n "$what" ]; then
	saved=$SAVED/$(date +%Y%m%d-%H%M%S)
	save "$saved"
	trap 'trap - ERR; put_back "$saved"; die "failed, the old files are back"' ERR
	while read -r src target mode; do place "$src" "$target" "$mode"; done < <(files)
fi
systemctl daemon-reload
# shellcheck disable=SC2086
systemctl enable -q $UNITS
systemctl restart renown-tf2-update-watch.service
systemctl restart renown-tf2-update.timer
running
echo "${what:-the files were there already}"
echo "installed; the timer and the watcher run"
echo "log: /var/log/renown-tf2-update.log; way back: sudo bash install.sh --undo"
