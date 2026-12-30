#!/bin/bash
# Installs the clean-up of the run recordings (renowntf/renown#290) on the game host. Run as root from a copy of
# infra/game-server/:
#   sudo bash install-demos.sh           /srv/renown/demo-store.sh, the folder /srv/renown-demos, the 15 min timer
#   sudo bash install-demos.sh --undo    takes the timer and the script away; the recordings stay
# Restarts no game server. Running it again is safe. It records nothing by itself: that is renown_demos in the
# server's cfg.
set -eu
cd "$(dirname "$0")"
[ "$(id -u)" = 0 ] || { echo "install-demos.sh: run as root" >&2; exit 1; }
R=/srv/renown; U=/etc/systemd/system; STORE=/srv/renown-demos; d=$(date +%Y%m%d-%H%M%S)
if [ "${1:-}" = --undo ]; then
	systemctl disable -q --now renown-demos.timer || true
	systemctl stop renown-demos.service || true
	rm -f "$U/renown-demos.timer" "$U/renown-demos.service" "$R/demo-store.sh"
	systemctl daemon-reload
	echo "removed; the recordings are still in $STORE"
	exit 0
fi
[ $# = 0 ] || { echo "usage: install-demos.sh [--undo]" >&2; exit 1; }
for c in zstd flock cmp; do command -v "$c" > /dev/null || { echo "install-demos.sh: $c is missing" >&2; exit 1; }; done
bash -n demo-store.sh
if [ -f "$R/demo-store.sh" ] && ! cmp -s demo-store.sh "$R/demo-store.sh"; then cp -p "$R/demo-store.sh" "$R/demo-store.sh.bak-$d"; fi
install -m 0755 -o root -g root demo-store.sh "$R/demo-store.sh"
install -d -m 0750 -o tf2 -g tf2 "$STORE"
install -m 0644 systemd/renown-demos.service systemd/renown-demos.timer "$U/"
systemctl daemon-reload
systemctl enable -q renown-demos.timer
systemctl restart renown-demos.timer
systemctl start renown-demos.service
echo "installed; timer: $(systemctl is-active renown-demos.timer), store: $STORE"
echo "log: journalctl -u renown-demos"
