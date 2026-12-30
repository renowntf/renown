# Run recordings

Every run can be recorded with SourceTV (#290): one file per run, packed and kept on the game server's own disk. It is off by default (`renown_demos 0`) and on for the missions server (`renown.missions.cfg`).

## What is recorded

`scripting/renown/demos.inc` starts a file at a run's first wave. It stops 5 seconds after the run ends, or at once when the map changes, a new run starts or nobody is on. The file is `tf/demos/renown-<date>-<time>__<server>__<map>__<mission>.dem`, in the host's own time.

The server log has one line for each:

```
Renown demo started: demos/renown-20261230-201500__missions-sg__mvm_decoy__mvm_decoy_advanced.dem (run mvm_decoy-1798632900)
Renown demo stopped: demos/renown-20261230-201500__missions-sg__mvm_decoy__mvm_decoy_advanced.dem (the run ended, 1840 s)
```

With `renown_demos 1` the plugin also sets `tv_enable 1`, `tv_autorecord 0`, `tv_maxclients 0` (nobody can watch) and `tv_delay 0`. SourceTV joins at a map load. Switched on in the middle of a map, runs on that map are not recorded; the log says so. After a server start with it in the cfg, SourceTV is there from the first map.

## SourceTV and the player slots

- **Robots:** not affected. TF2 only counts and reuses players with `FL_FAKECLIENT` as robots, and SourceTV has no such flag. Never give it that flag: TF2 would then take it for a robot.
- **Mercs:** when someone connects, TF2 counts SourceTV as a merc against `tf_mvm_max_connected_players`. With 6 there, the sixth merc is turned away. `SetRenownMaxMercs` writes one more while SourceTV is there, and `GetRenownMaxMercs` gives the real number to the API, the queue and the seat holds. Set and read the limit only through these two.
- **Server slots:** one more than before. The live servers have 64: 22 robots, up to 10 mercs and SourceTV fit.

## The clean-up on the host

`infra/game-server/demo-store.sh` runs every 15 minutes as the user `tf2`, at the lowest CPU and disk priority. It packs each file that has not changed for 10 minutes and is not open, with zstd, into `/srv/renown-demos`. It reads the packed file back before it deletes the first one. Then it deletes, oldest first:

1. everything older than 365 days,
2. more while all recordings together are over 20 GB,
3. more while the disk has less than 15 GB free.

It only touches files with exactly the plugin's name pattern in `tf/demos` and in `/srv/renown-demos`.

A recording is about 25 to 90 MB per hour, and about a quarter less once packed. 20 GB is about 400 hours of play.

Install it, before `renown_demos 1`:

```sh
cd infra/game-server
sudo bash install-demos.sh
```

- Log: `journalctl -u renown-demos`
- What is stored: `sudo -u tf2 /srv/renown/demo-store.sh --list`
- Take it away: `sudo bash install-demos.sh --undo`. The recordings stay.
- Other limits: `systemctl edit renown-demos.service` with `[Service]` and `Environment=DEMOS_CAP_MB=10240`. Also `DEMOS_FREE_MB` and `DEMOS_DAYS`.

To watch one, copy it, run `zstd -d <file>.dem.zst`, put the `.dem` in your own `tf` folder and type `playdemo <file>` in the TF2 console.

## Turn it on

`gh workflow run plugin-check.yml -f check=demos` checks the recording and the sixth merc's seat on a real TF2 server without players.

1. Install the clean-up.
2. Set `renown_demos "1"` in the server's cfg and change the map, or let the updater install it. The `+tv_enable 0` in the start line does no harm: the cfg turns SourceTV on before the first map is ready (seen on the live server, 30 Dec 2026).
3. On an empty server, check that the ship script and `status` still say 0 players. If SourceTV counts as a player there, the updater never sees an empty server: turn it off again.
4. Look for `Renown demo started` in the log after the first wave.

To turn it off: `renown_demos "0"` in the cfg, then `tv_enable 0` and a map change, or a restart.
