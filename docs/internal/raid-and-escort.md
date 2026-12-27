# Raid and Escort: internal notes

Moved out of the player guide (docs.renown.tf) on 7 Dec 2026. Not built into the site.

## Raid

| Rule | Value |
| --- | --- |
| The points | 5 (A to E), planned on the map's nav mesh with the Courier's route planner: A about 900 to 1,600 units of walking from the RED spawn, each next point as far again from the one before, on toward the robots' spawn and at least 700 units from every earlier point. A map with room for fewer gets fewer, at least 3. With room for less, the fallback (raid_fallback.inc, #100) places the missing points by straight line over the known ground spots, 700 units apart (350 when nothing fits) and clear of the BLU spawn; with no spot at all the raid waits for ground like any objective, and its last try puts point A on the free ground beside the RED spawn. The log says which points came from the fallback |
| TF2's control points (#99) | Every point is a real `team_control_point` (`renown_raid_cp_<n>`) with TF2's hologram (`models/effects/cappoint_hologram.mdl`) on a control point base, under one `team_control_point_master` with `cpm_restrict_team_cap_win 1` (owning every point never ends the round). The objective resource carries them, so the HUD shows the A to E icons, who owns each, and TF2's own capture bar. Points start neutral; each needs the one before (`team_previouspoint_2_0`). Only the live point has a `trigger_capture_area`, an invisible box the size of the capture radius, with RED allowed to capture and BLU not. A map with control points of its own (mvm_mannhattan), `renown_raid_real_points 0`, or a point that fails to spawn keeps the plugin's own capture (below) |
| The live point | Only the next point is live. It shows an orange `tf_glow` outline on its base and TF2's training annotation to everyone through walls: "Point B · capture" with the distance. Without TF2's points the plugin's base (`models/props_gameplay/cap_point_base.mdl`) stands there and an orange ring marks the capture radius every second |
| Capturing | TF2 runs it (`mp_capstyle 1`): 40 seconds for one merc alone, about 27 with two, 22 with three, 19 with four (n mercs capture 1 + 1/2 + ... + 1/n times as fast; a Scout counts twice). A robot on the point blocks it; robots alone on it push the bar back. With nobody on it a full bar drains in 20 seconds (`mp_capdeteriorate_time` is set to `renown_raid_decay_seconds` while the points stand and put back after). The plugin's own capture uses the same times, holds while a robot stands on it and counts mercs up to 4 |
| A captured point | TF2's capture sound and announcer line to everyone, chat "Point B captured. 3 to go.", 100 XP to every merc on RED (the playlist XP multiplier applies) and the team objective `raid-point`. The next point goes live at once |
| Every point taken | 500 XP to every merc on RED and the team objective `raid-clear`. The robots keep coming and a new raid starts 10 seconds later (#161) |

Raid and Escort play endless, like an Expedition (#161): no Tanks, the robots
never stop, mercs respawn where they fell, and a raid or escort that is won or
runs out of time starts a new one 10 seconds later (no reward for a timed-out
one). The run goes on until the map changes or the mercs leave. The sync's
`playlistId` is `raid` or `escort`. The raid needs the
SourcePawn navmesh plugin and the map's nav mesh; the stock MvM maps of the
pool ship one.

Server settings:

| ConVar | Default | What it does |
| --- | --- | --- |
| `renown_objective` | `auto` | The run's objective: `auto` takes the playlist's answer; `none`, `raid`, `escort` or `gauntlet` force one (for an operator or a test) |
| `renown_raid_seconds` | `600` | Seconds on the clock |
| `renown_raid_points` | `5` | Points to plan (3 to 8; fewer when the map has no room) |
| `renown_raid_capture_seconds` | `40` | Seconds one merc alone needs to capture a point; more mercs go faster |
| `renown_raid_decay_seconds` | `20` | Seconds a full capture bar takes to drain with nobody on the point |
| `renown_raid_real_points` | `1` | `1`: TF2's own control points, holograms and HUD icons; `0`: the plugin's own capture |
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
| The robots | Their marker (the Expedition's pressure flag) sits on the Civilian while it stands, so they walk to it. While it is down the marker goes to a random living merc and moves to another every 25 seconds. A plain Expedition has no such marker: its robots roam the map |
| Size | 1.25 times a merc, collision hull included (60 wide, 102.5 high), so it still fits TF2's 64 unit gaps and 128 unit doors |
| Fighting | The Engineer's stock shotgun at the nearest robot in sight within 900 units, while walking and while waiting. It reloads a whole clip when empty and never runs out of shells. It does not shoot cloaked, disguised or ubered robots, or while it is down |
| A leg delivered | 250 XP to every merc on RED (the playlist XP multiplier applies), the team objective `escort-leg`, chat "Drop point reached. 2 to go.", and the next leg starts at once |
| Every leg delivered | 500 XP more and the team objective `escort-clear`. The robots keep coming and a new escort starts 10 seconds later (#161) |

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

## Civilian and Defend the Fort

Two more run objectives on the Expedition engine (#188, #185), each its own
daily playlist (`civilian`, `fort`; `objective-playlists.ts`). Both hold one
wave until a clock runs out: up at the end wins the mission, lost starts the
wave again. Player rules: [Civilian and Defend the Fort](/docs/civilian-and-fort).
Code: `sidequest/civilian.inc`, `sidequest/fort.inc`, `sidequest/fort_place.inc`.

**Which servers get them.** The plugin names every playlist it can run in the
heartbeat's optional `playlists`. The API only puts a pool server on Civilian
or Defend the Fort when they are in it (`playlist-support.ts`,
`server-pool.ts`), so a server on an older build never gets one.

**The fort** is TF2's own `props_mvm/barrel_crate.mdl` behind four
`sack_stack.mdl`. It is placed in the setup, on open ground around
`func_capturezone`, and removed at the end of the round, on a mode change and
on plugin unload. TF2's own damage to it is always blocked; twice a second the
plugin counts the robots, giants and Tanks at it and takes health off. Its
health and that damage both follow `g_RenownScaleDamage` (`robot_scale.inc`).
A robot at the fort is turned to it and holds fire in `OnPlayerRunCmd`. A map
with no room for a fort plays a plain Expedition.

| ConVar | Default | What it does |
| --- | --- | --- |
| `renown_civilian_seconds` | `480` | Seconds every Engineer must live |
| `renown_civilian_engineers` | `3` | Engineers on the field |
| `renown_civilian_health` | `500` | An Engineer's health with one merc |
| `renown_civilian_health_per_merc` | `100` | Added for every merc past the first |
| `renown_civilian_health_max` | `1200` | Cap on it |
| `renown_civilian_xp` | `500` | XP each for a win |
| `renown_fort_seconds` | `480` | Seconds the fort must stand |
| `renown_fort_health` | `6000` | Its health with one merc |
| `renown_fort_health_per_merc` | `1500` | Added for every merc past the first |
| `renown_fort_health_max` | `30000` | Cap on it, before the damage multiplier |
| `renown_fort_xp` | `500` | XP each for a win |
| `renown_fort_moves` | `0` | `1`: a new place after each lost wave |
| `renown_fort_robot_damage` | `12` | Damage a second from each robot at it |
| `renown_fort_giant_scale` | `4` | A giant counts as this many robots |
| `renown_fort_tank_damage` | `150` | Damage a second from each Tank near it |
| `renown_fort_buster_damage` | `1200` | Damage of a Sentry Buster's blast near it |
| `renown_fort_melee_reach` | `220` | Units for melee weapons and flames |
| `renown_fort_ranged_reach` | `900` | Units for guns, with a clear line |
| `renown_fort_tank_reach` | `450` | Units for a Tank |
| `renown_fort_buster_reach` | `400` | Units for a Sentry Buster |
| `renown_fort_distract` | `250` | A merc this near keeps a robot off it |

Log lines: `Renown civilian started|won|lost|waits on <map>` and `Renown fort
placed|started|under attack|hit|won|lost|waits on <map>`. The fort's balance
is an estimate until live runs say more.
