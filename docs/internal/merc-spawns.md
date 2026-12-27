# Mercs start at random spots: internal notes

For #98 (`merc_spawns.inc`), in the Expedition runs `renown_merc_spawns` lists: `expeditions` (no objective) and `gauntlet` by default. TF2 spawns the merc in the spawn room; 0.1 s later, if they are still there, they are moved to a place from the map's nav mesh. A respawn at the grave (#88) or a revive has moved them by then, so it is left alone. A class or loadout change at the base stays at the base.

A place must have room to stand, lie on the walk network, outside every spawn room and `trigger_hurt`, at most `renown_merc_spawns_path_max` from the bomb path (`path_track`, `func_capturezone`, `team_control_point`), at least `renown_merc_spawns_base_min` from every robot spawn point and `renown_merc_spawns_robot_min` from every living robot, and out of sight of both. When none passes, the merc stays at the map's own spawn. So does everyone on a map without a walk network, or where the bomb path, the Upgrade Station or the resupply is not within 256 units of it: from such a spot a merc could not walk there.

The walk network is the nav mesh as it was made, and does not know which stage gates of a multi-stage map are shut. No such map is in the pool today.

The spawn room stays open, for the station and the lockers. While a wave runs each merc has `renown_spawn_room_limit` seconds in it, or `renown_spawn_room_station` once they used the station, with a countdown for the last `renown_spawn_room_warn`. Then they are moved to a random spot, or beside a merc who is outside when no spot passes. Time outside gives the seconds back one for one, so stepping out of the door does not help. There is no limit between waves, and bots are never moved.

| Convar | Default | Meaning |
| --- | --- | --- |
| `renown_merc_spawns` | `expeditions gauntlet` | The runs this covers (empty = none) |
| `renown_merc_spawns_cover` | `2.0` | Seconds without damage after the move |
| `renown_merc_spawns_base_min` | `1200` | Units from every robot spawn point |
| `renown_merc_spawns_robot_min` | `900` | Units from every living robot |
| `renown_merc_spawns_path_max` | `2500` | Units to the bomb path at most (0 = anywhere) |
| `renown_spawn_room_limit` | `25` | Seconds in the spawn room during a wave (0 = no limit) |
| `renown_spawn_room_station` | `60` | The same after using the Upgrade Station |
| `renown_spawn_room_warn` | `10` | Seconds of countdown before the move |

The live log, all with `Renown merc spawns on <map>:`

- `random spots from N nav places, N points on the bomb path, N robot spawn points` (once a map)
- `mercs start at the map's own spawn, <reason>` (once a map that does not suit)
- `a merc started at a random spot, N units from the bomb path`
- `a merc started at the map's own spawn, no safe spot was found`
- `a merc stayed N s in the spawn room during a wave and was moved out`
