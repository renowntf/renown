#!/bin/bash
# Installs the Renown TF2 update rule (renowntf/renown#280) on the game host. Run as root from a copy of
# infra/game-server/:  sudo bash install.sh
# Copies tf2-update.sh and gamedata-check.py to /srv/renown (the old files kept as .bak-<date>), the units to
# /etc/systemd/system, then turns on the 5 min check timer and the watcher. Running it again is safe.
set -eu
cd "$(dirname "$0")"
[ "$(id -u)" = 0 ] || { echo "install.sh: run as root" >&2; exit 1; }
R=/srv/renown; U=/etc/systemd/system; d=$(date +%Y%m%d-%H%M%S)
bash -n tf2-update.sh
python3 -c "import ast,sys; ast.parse(open(sys.argv[1]).read())" gamedata-check.py
for f in tf2-update.sh gamedata-check.py; do
	[ -f "$R/$f" ] && ! cmp -s "$f" "$R/$f" && cp -p "$R/$f" "$R/$f.bak-$d"
	install -m 0755 -o root -g root "$f" "$R/$f"
done
for f in renown-tf2-update.timer renown-tf2-update.service renown-tf2-update-watch.service; do
	[ -f "$U/$f" ] && ! cmp -s "systemd/$f" "$U/$f" && cp -p "$U/$f" "$U/$f.bak-$d"
	install -m 0644 "systemd/$f" "$U/$f"
done
mkdir -p "$U/renown-tf2@.service.d"
install -m 0644 "systemd/renown-tf2@.service.d/tf2-update.conf" "$U/renown-tf2@.service.d/tf2-update.conf"
systemctl daemon-reload
systemctl enable -q renown-tf2-update.timer renown-tf2-update-watch.service
systemctl restart renown-tf2-update-watch.service
systemctl restart renown-tf2-update.timer
echo "installed; timer: $(systemctl show -p NextElapseUSecRealtime --value renown-tf2-update.timer), watcher: $(systemctl is-active renown-tf2-update-watch)"
echo "log: /var/log/renown-tf2-update.log"
