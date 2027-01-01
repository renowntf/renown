# Scripts on the game server's host: internal notes

`infra/game-server/` holds the scripts that keep TF2 up to date on the host. A plugin release does not bring them: somebody puts them on the host by hand. What they do is at the top of `tf2-update.sh`. `game-ship.sh`, which installs packages, lives on the host only; `ship-backup.py` adds the check of its backups (#1061) to it.

An install restarts no game server and no merc notices it, so it can run while people play. While a server is being updated or gets a package, it stops by itself and changes nothing.

## Install

1. Copy the folder of a green commit on `master` to the host:

   ```sh
   git archive <commit> infra/game-server | ssh <host> 'rm -rf ~/game-server-new && mkdir ~/game-server-new && tar -x -C ~/game-server-new'
   ```

2. On the host, see what would change. This changes nothing:

   ```sh
   cd ~/game-server-new/infra/game-server
   sudo bash install.sh --check
   sudo python3 ship-backup.py --check
   ```

3. Install. The first ends with "installed; the timer and the watcher run", the second says "the backup check is in":

   ```sh
   sudo bash install.sh
   sudo python3 ship-backup.py
   ```

4. Check it. The first command writes one `gamedata ok` or `gamedata bad` line, the second starts the normal five-minute check, the third shows both:

   ```sh
   sudo /srv/renown/tf2-update.sh --gamedata missions
   sudo systemctl start renown-tf2-update.service
   sudo tail -5 /var/log/renown-tf2-update.log
   ```

   Good: a `check:` line with "missions <number> current", and no `update queued`, `ALERT` or `update FAILED`.

Do the first install after a plugin release with item data 0.19.1.10 (#1043). With the older file, the new check says at once that seven places in `tf2.econ_data.txt` are wrong, and tells staff.

## Way back

```sh
cd ~/game-server-new/infra/game-server
sudo bash install.sh --undo
sudo python3 ship-backup.py --undo
```

Each one works without the other.

After `install.sh --undo` every file is as it was before the last install, and the timer and the watcher are on or off as they were. A second `--undo` goes back one install more. The files from before wait in `/srv/renown/tf2-update-saved/<date>`.

When the new watcher does not start, the install goes back by itself and says "failed, the old files are back".

`test/install.test.sh` and `test/ship-backup.test.sh` check all of this on every push: a first install, one over an older version, the way back from both, an update that is running, a watcher that does not start and a script that arrived cut off, a backup on a full disk and a rollback to a broken one.
