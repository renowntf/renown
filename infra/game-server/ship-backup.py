#!/usr/bin/env python3
"""The backup check of /srv/renown/game-ship.sh (renowntf/renown#1061). Run as root on the game host:

  sudo python3 ship-backup.py --check   is the check in the script? changes nothing
  sudo python3 ship-backup.py           puts it in
  sudo python3 ship-backup.py --undo    takes it out again

game-ship.sh lives on the host only, with values of its own, so this changes three places in it and leaves every other
byte as it is. Before an install the script packs the files that are there. With the check it reads that archive back:
one that is not whole stops the install before any file changes, and --rollback refuses it while the server still runs.
When a place is not there exactly once, nothing is written. Restarts nothing. Tested by test/ship-backup.test.sh.
"""
import fcntl
import os
import shutil
import subprocess
import sys

ROOT = os.environ.get("TF2U_ROOT", "/srv/renown")
SHIP = ROOT + "/game-ship.sh"

PACK = '''		tar -czf "$R/rollback/$inst-$ts.tgz" -C "$T/$inst" tf/addons/sourcemod tf/cfg/sourcemod tf/mapcycle.txt 2>/dev/null || true
'''
ROLLBACK = '''		say "$inst: rollback to $a"
'''
INSTALL = '''# Call it as a plain command, never in an if or with || (that would turn set -e off inside).
install_now() {'''
CHANGES = [
    (INSTALL, '''whole() { # archive: it reads to its end and has the plugins in it (renowntf/renown#1061)
	local l
	l=$(tar -tzf "$1" 2>/dev/null) && grep -q '^tf/addons/sourcemod/plugins/.*[.]smx$' <<<"$l"
}

''' + INSTALL),
    (PACK, PACK + '''		whole "$R/rollback/$inst-$ts.tgz" || { rm -f "$R/rollback/$inst-$ts.tgz"; die "$inst: the backup is not whole (disk full?), no file changed"; }
'''),
    (ROLLBACK, '''		whole "$a" || die "$inst: $a is not whole, nothing changed; delete it to go back to the one before"
''' + ROLLBACK),
]


def stop(text):
    sys.exit("ship-backup.py: " + text)


def swap(text, pairs):
    """text with each old part replaced, or None when one is not there exactly once"""
    for old, new in pairs:
        if text.count(old) != 1:
            return None
        text = text.replace(old, new)
    return text


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else ""
    if mode not in ("", "--check", "--undo") or len(sys.argv) > 2:
        stop("usage: ship-backup.py [--check|--undo]")
    if os.geteuid() != 0:
        stop("run as root")
    lock = open(ROOT + "/ship.lock", "a")
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        stop("a game server is being updated or gets a package now; nothing changed, try again in a few minutes")
    with open(SHIP, encoding="utf-8", newline="") as file:
        text = file.read()

    before = swap(text, [(new, old) for old, new in reversed(CHANGES)])
    there = before is not None
    after = None if there else swap(text, CHANGES)
    if not there and after is None:
        stop("game-ship.sh is not the script this was written for; nothing changed")
    if mode == "--check":
        print("the backup check is in" if there else "the backup check is not in, and fits")
        return
    if there == (mode == ""):
        print("nothing to do: the backup check is " + ("in already" if there else "not in"))
        return

    new = SHIP + ".new"
    with open(new, "w", encoding="utf-8", newline="") as file:
        file.write(before if there else after)
    old = os.stat(SHIP)
    shutil.copymode(SHIP, new)
    os.chown(new, old.st_uid, old.st_gid)
    if subprocess.run(["bash", "-n", new]).returncode != 0:
        os.remove(new)
        stop("the changed script does not read well; nothing changed")
    os.replace(new, SHIP)
    print("the backup check is " + ("out again" if there else "in; way back: sudo python3 ship-backup.py --undo"))


main()
