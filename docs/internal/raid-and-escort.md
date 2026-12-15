# Raid and Escort: internal notes

Moved out of the player guide (docs.renown.tf) on 7 Dec 2026. Not built into the site.

## Raid

| Rule | Value |
| --- | --- |
| The points | 5 (A to E), planned on the map's nav mesh with the Courier's route planner: A about 900 to 1,600 units of walking from the RED spawn, each next point as far again from the one before, on toward the robots' spawn and at least 700 units from every earlier point. A map with room for fewer gets fewer, at least 3. With room for less, the fallback (raid_fallback.inc, #100) places the missing points by straight line over the known ground spots, 700 units apart (350 when nothing fits) and clear of the BLU spawn; with no spot at all the raid waits for ground like any objective, and its last try puts point A on the free ground beside the RED spawn. The log says which points came from the fallback |
| The live point | Only the next point is live. It shows TF2's control point base (`models/props_gameplay/cap_point_base.mdl`), an orange `tf_glow` outline, an orange ring on the capture radius every second, and TF2's training annotation to everyone through walls: "Point B · capture" with the distance |
| A captured point | TF2's capture sound and announcer line to everyone, chat "Point B captured. 3 to go.", 100 XP to every merc on RED (the playlist XP multiplier applies) and the team objective `raid-point`. The next point goes live at once |
| Every point taken | 500 XP to every merc on RED, the team objective `raid-clear`, and the run is won: RED wins the round the MvM way and the run is reported as completed |

The run is reported to the API like every other run: the sync's `playlistId`
is `raid` and `run.completed` says whether it was won. A raid that runs out of
time is not a lost run; the run goes on until every point is taken or the
mercs leave. The raid needs the
SourcePawn navmesh plugin and the map's nav mesh; the stock MvM maps of the
pool ship one.

Server settings:

| ConVar | Default | What it does |
| --- | --- | --- |
| `renown_objective` | `auto` | The run's objective: `auto` takes the playlist's answer; `none`, `raid`, `escort`, `invasion` or `gauntlet` force one (for an operator or a test) |
| `renown_raid_seconds` | `600` | Seconds on the clock |
| `renown_raid_points` | `5` | Points to plan (3 to 8; fewer when the map has no room) |
| `renown_raid_capture_seconds` | `8` | Seconds one merc needs to capture a point |
| `renown_raid_radius` | `160` | Capture radius in units |
| `renown_raid_point_xp` | `100` | XP for every merc on RED per captured point |
| `renown_raid_clear_xp` | `500` | XP for every merc on RED when every point is taken |

Admins can start a raid at once with `sm_renown_raid` (it needs a running
Expedition with the Raid objective) and call it off with `sm_renown_raid stop`.

Every captured point fires the team objective event `renown_team_objective`
with the objective `raid-point`, a cleared raid `raid-clear`. The seed
contracts `raid-point-by-point` ("Point by point", capture 15 raid points) and
`raid-cleared` ("Raid cleared", clear 3 raids) count them.

## Escort

The Expeditions playlist keeps its own Courier escort
exactly as described above.

| Rule | Value |
| --- | --- |
| The legs | 3. Leg 1 runs from free ground beside the RED spawn to a drop point 2,000 to 4,000 units of walking away (the Courier's route planner); legs 2 and 3 start where the last one ended and head further toward the robots' spawn, each ending at least 1,200 units from every earlier end. A map with room for fewer gets fewer (at least 1) and the log says why; with room for none the escort is off and the run is a plain Expedition |
| The robots | Their marker (the Expedition's pressure flag) sits on the Civilian while it stands, so they walk to it. While it is down the marker goes to a random living merc, as in any Expedition |
| Size | 1.25 times a merc, collision hull included (60 wide, 102.5 high), so it still fits TF2's 64 unit gaps and 128 unit doors |
| Fighting | The Engineer's stock shotgun at the nearest robot in sight within 900 units, while walking and while waiting. It reloads a whole clip when empty and never runs out of shells. It does not shoot cloaked, disguised or ubered robots, or while it is down |
| A leg delivered | 250 XP to every merc on RED (the playlist XP multiplier applies), the team objective `escort-leg`, chat "Drop point reached. 2 to go.", and the next leg starts at once |
| Every leg delivered | 500 XP more, the team objective `escort-clear`, and the run is won: RED wins the round the MvM way and the run is reported as completed |

Server settings:

| ConVar | Default | What it does |
| --- | --- | --- |
| `renown_vip_seconds` | `600` | Seconds on the clock |
| `renown_vip_legs` | `3` | Drop points to walk to (1 to 6; fewer when the map has no room) |
| `renown_vip_leg_xp` | `250` | XP for every merc on RED at each drop point |
| `renown_vip_clear_xp` | `500` | XP for every merc on RED when the last drop point is reached |
| `renown_vip_revive_seconds` | `4` | Seconds one merc needs to get the Civilian up |

`renown_objective escort` forces the objective on any Expedition. Admins can
send the Civilian off at once with `sm_renown_escort` (with the Escort
objective it starts the Civilian instead of a Courier) and call it off with
`sm_renown_escort stop`.

Every delivered leg fires the team objective event `renown_team_objective`
with the objective `escort-leg`, a cleared escort `escort-clear`. The seed
contracts `escort-safe-passage` ("Safe passage", deliver 9 escort legs) and
`escort-civilian-protection` ("Civilian protection", clear 3 escorts) count
them.
