# Game modes: internal notes

Moved out of the player guide (docs.renown.tf) on 7 Dec 2026. Not built into the site.

## Introduction (original opening paragraph)

Renown uses TF2 maps, classes, objectives, and MvM wave resources as the rules underneath a co-op experience. Players see the game in TF2's normal first-person view. The plugin stays server-authoritative and does not replace the MvM population director.

## Mode overview

On current TF2 community servers, the Expedition/Mission profile sets the stock
MvM limits `tf_mvm_defenders_team_size 6` and
`tf_mvm_max_connected_players 6` (a stock team, since 13 Dec 2026; a Big Squad
playlist window raises both to 10). Renown reapplies both when configs execute,
along with `tf_mvm_min_players_to_start 1`; the old pre-2023 10vM plugin is not
needed. The process still needs a server launch capacity of at least 32 client slots for the MvM bots and ten real mercs.

With `renown_demos 1` (every run recorded, off by default) SourceTV is one more
client. TF2 counts it as a merc at the door, so the plugin sets
`tf_mvm_max_connected_players` one higher while it is there (7 or 11). The API,
the queue and the website still get 6 or 10 (`GetRenownMaxMercs`, `demos.inc`).

## Playlists

From the board paragraph:

The rules are in `apps/web/src/components/board-view.ts`. The
schedule lives in `@renown/game-data` (`getPlaylistStates`), so the website,
the API and the plugin always agree on what is live.

Raid and Escort run in `expedition` mode and carry an `objective` (`raid` or
`escort`; `none` on every other playlist). They turn over daily, like
Expeditions and Invasion, and keep off the day's Expedition maps when the pool has room; Big Squad every other day. Their entries read `5 points · <map>` and `3 legs · <map>`.

The Bot Multiplier family (`bots_2x` to `bots_10x`, #197) is one pool entry; the
window's seed picks the level and `fitBotMultiplier` steps it down per mission.
`bot_multiplier.inc` writes a copy of the mission's population file (or of the
Full Roster's) as `<file>_renown_bots<level>x.pop` and loads that. In the copy
every WaveSpawn has N times its `TotalCount` and no more `MaxActive` than
before, so robots keep coming for longer and never go over TF2's robot limit.
`TotalCurrency` stays, so TF2 splits the same cash over more robots; the wave
bar, waits and the end of the wave follow from the file. Tanks, bosses, endless
support and `Mission` blocks (Sentry Busters, Spies, Snipers, Engineers) keep
their numbers. Attack on Teufort missions never have a level: `aot.smx` loads
them by name. The API names a level only to a server that lists it
(`modifier-support.ts`).

Modifiers: Glass Cannon (+50% damage dealt and taken), Charge Surge (id
`elite_surge` - every robot's charge roll goes one class higher, so stock robots
come Overcharged and there are more Australium and Cursed robots, with more
loot; Expeditions only, so Blitz and Elite Ops never roll it), Low Gravity (40% gravity), Bloodlust (no regen,
robot kills heal 40), Hardcore (no grave revives), Double XP, x10 (ten
times the cash from every credit and ten times the clip and reserve ammo; Renown
XP stays the same; Blitz only, it needs tf2attributes for the clip and ammo),
and No Respawns (id `no_respawn`, "Revives only": downed mercs never respawn,
not even at the end of a wave; only a grave revive brings them back. When
every merc is down the wave starts again with everyone back, in every mode
(a lost wave never ends the run, #239); Raid on odd days, Escort on even days).

Since #195 also: Crits Only (`crits_only` - every merc hit on a robot or Tank is
a crit, robots and Tanks have 2x health; Blitz, Elite Ops), Instant Respawn
(`instant_respawn` - back at base 0.5 s after a real death; Blitz), Fog (`fog` -
the mercs' own fog controller, 300 to 1400 units, and the robots' sight cut to
1400; Expeditions, Elite Ops), Big and Tiny (`big_and_tiny` - common robots
x1.35, mercs x0.7; Blitz), Class Wars (`class_wars` - one class for the squad,
rolled at each map start; Blitz, Elite Ops) and Fast Hands (`fast_hands` - 20%
speed, reload time x0.6; needs tf2attributes; Blitz, Expeditions, Elite Ops).
The effects are in `playlist_squad_modifiers.inc` and `playlist_fog.inc`.

The last four play differently and share `playlist_play_modifiers.inc` (on, off,
spawn and one 0.25 s tick):

- **Randomizer** (`randomizer`, #195; Blitz, Expeditions;
  `playlist_randomizer*.inc`). A random class and random stock or unlock weapons
  of that class, rolled at the first spawn and at every real death. A spawn
  without a death (a lost wave, the station's Refund) keeps the roll. The
  weapons are entities, so no loadout is written. Weapon jobs count for them, and
  the loadout sync waits. TF2's own refund gives every upgrade back as credits
  with each roll, and canteens stay. Lockers only heal and refill. Not in Elite
  Ops: a squad there buys upgrades for a plan.
- **Grappling Hooks** (`grappling_hooks`, #196; Blitz, Expeditions, Elite Ops;
  `playlist_grapple.inc`). TF2's hook on `+attack3`. A Medic or Heavy with a
  full rage meter gets his shield or rage from that key first. After a hook a
  merc is watched until he stands on nav mesh ground: in a robot spawn room,
  outside the world, or standing far from any ground, he goes back to his last
  safe spot. Hooks that land in the robots' spawn are removed.
- **Mannpower** (`mannpower`, #196; same playlists; `playlist_powerups.inc`).
  Renown's own pickups with TF2's models, because TF2's only work with its
  Mannpower mode on. A merc carries TF2's own powerup condition. What TF2 drops
  for it becomes one of our pickups.
- **Odd Jobs** (`odd_jobs`, #196; same playlists; `playlist_odd_jobs.inc`). One
  good and one bad TF2 attribute per weapon slot, rolled again after each
  cleared wave. Needs tf2attributes.

Robots and Defender Bots get none of these.

- **Clashes.** `modifier-clash.ts` in game-data groups the modifiers that decide
  the same thing (Hardcore or No Respawns with Instant Respawn, Class Wars with
  Randomizer). A window never rolls such a pair, and `CleanRenownModifierBits`
  in the plugin drops Instant Respawn or Randomizer if it is ever told both.
- **Older plugins.** The plugin names the modifiers it runs in the `modifiers`
  query of its playlist request. The API leaves the ones in
  `NAMED_BY_SERVER_MODIFIERS` (`modifier-support.ts`) out of the answer to a
  server that does not name them. The site still shows the window's modifier, so
  a server on an older build runs that window without it until it updates.

Daily playlists (Expeditions, Raid, Escort, Civilian, Defend the Fort, Invasion) turn over at 09:00 UTC
(5 pm SGT) and pick with the UTC day the window ends on; weekly ones (Missions,
Elite Ops, Gauntlet) on Tuesday 09:00 UTC (`ROTATION_RESET_HOUR_UTC` in
lib/rotation-calendar.ts). Contracts still turn at 00:00 UTC.

### No Respawns

With `no_respawn` a merc who goes down never comes back on their own, not
when a wave ends either. The grave and its revive marker work as always, and a
grave revive is the only way back. The plugin holds RED's respawn wave time
the way Hardcore does, but for the whole run instead of until the wave ends.
Who leaves while down is still down when they are back, and the squad is counted
again whenever a merc leaves (`no_respawn_leavers.inc`).

### How a server follows its playlist

Set `renown_playlist missions|expeditions|blitz|elite|raid|escort|invasion|gauntlet|civilian|fort`
in the server config.
At every map start the plugin calls the public
`GET /api/renown/playlists/<id>/server?map=<map>&popfile=<popfile>&modifiers=<ids>` and gets
the mode, popfile, start wave, modifiers, XP multiplier and `objective`
(`none`, `raid`, `escort`, `gauntlet`, `civilian` or `fort`; an older API without it means `none`) for the
current map, plus the next map. After a mission ends (or a Raid or Escort run ends) it
changes to that next map. When the rotation window moves on and the current map
is no longer in it, an empty server switches at once and a busy one finishes the run first. An empty server
whose map stays in the window takes the new mission, modifiers and XP at once, without a map change.
Heartbeats carry `playlistId`, so the Play screen only offers a server that runs the playlist the player picked. Admins can hide playlists with
`enabledPlaylistIds` in the game config. `GET /api/renown/playlists` returns the
full schedule.

## Missions

Missions is the only public name for the finite MvM-derived route. The website, MOTD, HUD, contracts, and server announcements use Missions. A weekly map and Mission contract define the route, the party holds through the population file's configured wave count, and a boss cache closes the run. Nobody readies up in a Mission the queue started: the server readies the squad once every merc the queue sent is in, before every wave (lobby-and-queue.md, "Backfill before a run").

The Mission mode reuses the map's existing MvM population and wave resources. Renown does not manufacture enemy bots. When an existing Blue MvM bot spawns, the plugin can roll a variant, apply health, size, movement, and attack-speed tuning, and teleport that same bot to a random cached navigation hiding spot. This preserves the official wave composition while adding rare pressure. The active popfile and the objective resource's current/max wave properties are detected at runtime using the existing Titan helper pattern, so Mission-specific contracts stay attached to the actual route.

The location is selected after `player_spawn` from Titan's cached navigation hiding spots, populated once per map through `EC_Nav_CachePositions`. Accepted ground-snapped positions are deduplicated and saved in the server's `renown_spawn_locations` SQLite table; a small background sampler adds more known-good locations over time. Every reuse rechecks the `func_respawnroom` volume, ground hit, scaled player hull, and `FL_ONGROUND` state. Renown never chooses a staging-room spawn or an arbitrary coordinate. If both nav providers are unavailable, Renown leaves the bot at the MvM director's original location instead of guessing.

## Expeditions

### Join any time

- The server is public: it is in the TF2 server browser as `Renown`, with the tags `renown,expedition` and no password (a private server keeps its own rules). Turn it off with `renown_expedition_public 0`; the server then keeps its own hostname, tags and `sv_password`.
- Drop-in is its own option, `renown_expedition_dropin` (1): a merc who joins goes straight onto RED and spawns as soon as they pick a class, mid-wave included, and nothing waits for anyone to ready up. It does not need public, so a test server with `renown_expedition_public 0` and a password still takes mercs mid-wave. `renown_expedition_dropin 0` leaves joining to TF2's own team and class menus.A private server and a running Gauntlet keep their own rules (the Gauntlet lets a merc join its squad while it has fewer than 6, and benches the rest).
- Up to `renown_expedition_max_mercs` mercs (10). Mercs, TF2's own robot limit (`tf_mvm_max_invaders`, 22) and 2 spare slots must fit the player slots: launch with `-unrestricted_maxplayers +maxplayers 64`. Renown never changes TF2's robot limit, however many mercs are there. An admin can change the mercs in the tunables (party section).

### One endless wave

The Expeditions playlist (objective none) plays as one endless wave (`one_wave.inc`). Raid, Escort, Invasion and the Gauntlet keep their waves.

- TF2's HUD wave count (`m_nMannVsMachineWaveCount`) is held on 1 on MvM maps. The plugin keeps the real value in `g_RenownHiddenWave` and `ReadRenownMvmCurrentWave` reads it through `RenownOneWaveRead`, so extraction, sessions, stars, bosses and the Courier run as before. Not on AOT maps: `aot.smx` reads that prop.
- TF2's wave start and end announcer lines and music are blocked in a `teamplay_broadcast_audio` pre hook (names with `wave_start`, `wave_end`, `start_wave`, `end_wave`, `mid_wave`, `last_wave`, `final_wave` or `wave_complete`). Tank and bomb alerts stay.
- Only the first batch of a run gets the start sound and announcement. A cleared batch is a quiet checkpoint: no sound and no announcement.
- Player text says time, never a wave number. Records, stars, community goals and contracts still count checkpoints as waves.

There is no threat level, no robots at once that follow the mercs and no added giants (#147): TF2's own limits decide. The Gauntlet plays its waves in order and gets harder the way TF2's endless mode does; only the odds of a charged robot follow its wave. Robot health and damage do follow the squad and the modifiers, through TF2's own multipliers (#123, below).

### Robots scale with the squad (#123)

`robot_scale.inc` sets TF2's `tf_populator_health_multiplier` (robots and Tanks, applied at spawn) and `tf_populator_damage_multiplier` (robot hits) every rules tick, in every mode on an MvM map and on AOT routes (`IsRenownMvmRuntime`). The mission's own balance (or AOT's) is the base: 6 defenders play it as written.

- Each defender over 6 adds 12% health and 5% damage; each one under 6 takes the same off, never below half (50%). Defenders are the humans on RED plus Defender Bots in merc seats.
- Modifiers multiply on top: x10 gives 2.5x health and 1.25x damage, Wild Magic 1.2x health, Crits Only 2x health. Caps: 10x health, 2.5x damage.
- A chat line at wave start reads "Robots at N% health, N% damage for a squad of N" (or "with x10"); one-wave runs only show it when the numbers change. Each change writes `Renown: robots at N% health and N% damage for a squad of N` to the server log.
- Plugin unload, `renown_robot_scale 0` and a map that does not scale (not MvM, not AOT) put both cvars back to 1 on the next rules tick.

| Convar | Default | What it does |
| --- | --- | --- |
| `renown_robot_scale` | 1 | Turn scaling on or off |
| `renown_robot_scale_base` | 6 | The squad size the mission is balanced for |
| `renown_robot_scale_health` | 0.12 | Health per defender over or under the base |
| `renown_robot_scale_damage` | 0.05 | Damage per defender over or under the base |
| `renown_robot_scale_floor` | 0.5 | Lowest share for a small squad |
| `renown_robot_scale_health_cap` | 10 | Highest health multiplier |
| `renown_robot_scale_damage_cap` | 2.5 | Highest damage multiplier |
| `renown_robot_scale_modifiers` | `x10:2.5:1.25 wild_magic:1.2:1 crits_only:2:1` | Each modifier's health and damage multiplier |

### Your session

Each session is its own run on the boards (`<map>-s<start time>`).

### Robots spawn anywhere

On MvM maps and on normal (AOT) maps alike, a robot is moved a moment after it spawns to a place from the map's own nav mesh (read by `include/navfile.inc`, shared with aot.smx; a Workshop map's under its full name, then its plain one): a walkable area wide enough for it, never in a spawn room or a `trigger_hurt`, at least `renown_expedition_spawn_min` (900; it was `renown_expedition_spawn_distance`, 1500) units from every merc, out of every merc's sight, away from the last places robots came. Places in ambush range come first (up to 2.5 times that distance from the nearest merc); only when none passes does it take places farther out. Without that, on an MvM map with the mercs at the hatch, nearly every robot came from the robots' end of the map. Groups of 2 to 5 come together around one place. Giants need room for their size. When no place passes, a second look takes places at half that distance, still out of sight. Only when that finds nothing too does the robot stay at the map's own spawn. Tanks keep the map's track.

This covers every Expedition run named in `renown_random_spawns`: `expeditions` (no objective), `raid`, `escort` and `gauntlet`, all four by default, apart by spaces or commas. A run not listed keeps the mission's spawns. Missions and Attack on Teufort maps never move their robots, whatever the list says.

### A normal map's stages are open

A payload or attack and defend map keeps its later stages shut until a point falls. No point falls in an Expedition, but robots spawn all over the map and TF2's bots plan their way through shut doors, so they walked into the same doors again and again (#1007). On a normal (AOT) map with two or more control points, `exp_doors.inc` opens the way at each round start and wave start:

- A shut door that a way of the nav mesh goes through opens and stays open. So does one where the mesh stops close by on both sides (it was made with the door shut), and the upper half of a two-part gate. It gets another name after that, so no map trigger shuts it again. A door that opens by itself for everybody, from both sides, keeps working as it does.
- A wall that the map itself takes away when a point falls (`prop_dynamic` or `func_brush`) is hidden and no longer solid, and the frame around it gets the map's "open" animation. Signs, coffins and other props stay: only a slab up to 32 units thick, 64 wide and 80 high counts.
- Doors and walls within 48 units of a spawn room stay as they are. They are that team's gate.

The server log has one line when something was opened, `Renown stage doors on <map>: opened <n> doors and took <n> walls out of the way for this Expedition`. Missions, Attack on Teufort and MvM maps are left alone. The rules are in `exp_door_rules.inc`.

### Mercs start at random spots

Expeditions and the Gauntlet (`renown_merc_spawns`, #98): the rules, the spawn room limit, the settings and the log lines are in [merc-spawns.md](merc-spawns.md).

### Every robot

The Full Roster (`exp_roster.inc`, robot lists in `exp_roster_bots.inc`) replaces the stock mission of a plain Expedition (objective none) on an MvM map, with `renown_expedition_roster` (1). Not on AOT maps, and not for Invasion, the Gauntlet or a Civilian run. A Raid, Escort or Defend the Fort run on an MvM map plays the same file, and only the Fort with the Tank. The Play screen names it from game-data `full-roster.ts` (`Endless Full Roster · <map>`); a server with the roster turned off still shows that name there.

- At map start `ApplyRenownPlaylistPopfile` calls `PrepareRenownRoster`. It reads the playlist's stock popfile from the game files (VPK, read only), keeps its robot spawn points (`Where`), Sniper and Spy mission spots, the first wave's `StartWaveOutput` / `InitWaveOutput` / `DoneOutput` relays and the top settings (`StartingCurrency`, `RespawnWaveTime`, `EventPopfile`, ...), then writes `scripts/population/<map>_renown_roster.pop` (temp file and rename) and loads it with `tf_mvm_popfile`.
- The file is built from TF2's own templates (`#base robot_standard.pop` and `robot_giant.pop`) and a few inline robots, so no Valve popfile is copied into git. 12 batches (TF2 endless cycles them), which send 77 of the 78 robots of the collection (#256): all but the Tank, which plain Expeditions leave out (#161).
- The deal: the lists run from weak to tough. Each batch has 3 robots of its own (4 of each, `roster_robot_1` to `_3`), then a RandomChoice of all 36. The 30 giants come once each, 1 to 4 a batch, at most 2 at a time. The 5 bosses have batches 6, 7, 9, 10 and 11, off Renown's own on every 4th; one of each Sniper kind comes in batches 4, 8 and 12. The Sentry Buster, Spy, Engineer and more Snipers are missions, so TF2 decides when they come: a Buster needs a sentry with enough damage.
- The Tank (`exp_roster_tank.inc`), in batch 5 of Defend the Fort (#185), and of a plain Expedition with `renown_expedition_roster_tank` (0). Settings: `_health` (15000), `_speed` (75) and `_seconds` (240). Its track and "destroyed" relay are those of the stock mission's first Tank, or of `<map>.pop` when the day's mission has none; Mannhattan has no track and no Tank. It has no `OnBombDroppedOutput`, the only thing that opens the hatch, so it cannot end the run. It leaves at the end of its track or after its seconds. `exp_tanks.inc` removes every other Tank of an Expedition.
- Log: `Renown wrote the Full Roster for <map>: 12 batches, 77 robots, and the Tank` (or `no Tank`), `Renown Full Roster: the Tank is on its track on <map>` and `Renown Full Roster: the Tank left <map>, at the end of its track` (or `its time was up`).
- The start is a warm-up (#145): batches 1 and 2 leave out every robot that always crits (6 normal robots and the Major Crits giant), the Engineer comes from 2 minutes, Snipers from 2.5 and Spies from 3, and TF2's endless bot cash is 30 a batch (TF2's default is 120).
- The run keeps the playlist's mission name: `RestoreRenownRosterMissionName` in `ResolveRenownMission` and `GetRenownPlaylistQueryPopfile`. The mission reset, wave pars and the Smissmas check read the raw popfile (an unknown name gets the formula par).
- Any read or write failure logs an error and keeps the stock mission. `renown_expedition_roster 0` turns it off from the next map.
- Tests: game-data `exp-roster-plugin.test.ts` holds the plugin's lists against the collection; the unit suite "expeditions run the full roster" writes the file and checks its braces, batches and spawns (and that every template exists in the server's TF2 files); and the live check `bun tools/plugin-test.ts --live roster` (`sm_renown_test_roster`), which loads the file on a real server.

### Map pool

Every stock MvM map, and the normal maps that pass their AOT test run (game-data `aot-map-pool.ts`, issue #164: `<map>@expedition#1` in the self-test). Each map there has a status: `pass`, or the reason it is out, which the map wall shows. A map changes status by its line there.

- A pool map without a route of its own runs a mission AOT fits to any map (`AOT_POOL_ROUTES`): `adv_machine_massacre`, or `int_big_apple_barricade` on the few maps that passed only with that one (the third value of the map's line; its gate bots stay in their spawn on most maps without gates). The servers' `aot.cfg` sets `aot_default_mission` to the first, and `tools/aot-files.ts` writes an AOT map file for each map with the second. A server on `aot` plays the pool too: `tools/aot-files.ts` writes `configs/aot/renown_maps.txt` (the maps with an AOT mission of their own and the pool, without the Smissmas maps, in a mixed order), and the plugin goes through it while `renown_aot_maps` is empty.
- These routes share one daily Expedition contract per mission (`daily-aot-pool-<mission>-expedition`, map `any`): one for each map would push a server's list past `MAX_SERVER_CONTRACTS`. The Smissmas maps below keep their own (`OWN_EXPEDITION_CONTRACT`).
- The Collector's Book has a stamp only for a map whose own contract shows a clear (`AOT_BOOK_ROUTES`), so not for the maps that share one.
- Two Expedition picks a day are one MvM map and one normal map, each half in one shuffled order, so no map comes back before its half has run out (`expeditionCandidates`).
- Raid and Escort stay on the stock MvM maps: in test runs each found its places on one of three normal maps. Their planner does take places from the nav mesh's own areas on a mesh with few or no hiding spots (`escort_route.inc`).

The Smissmas maps (`smissmas-maps.ts`, issue #2) are `cp_outpost`, `koth_databank_snowy` (Snowbank), `koth_fjord`, `pl_permafrost` and `pl_sawtooth`. TF2's own update installs the maps. Expeditions pick one only while Smissmas is on: Admin's Smissmas dates, 1 December to 7 January by default, so it leaves by itself. While it is on, the normal map of the two daily Expedition picks is a Smissmas map, the next one each day (`expeditionCandidates`). The Gauntlet needs its whole week inside the dates. Holding Smissmas `on` in Admin keeps them in until it is set back to `auto`. They join at the daily turn of 28 December 2026 (`JOINED_AT`), so a day or week that began before it keeps its maps. Sawtooth is out (`robots-stuck`): it has a nav mesh from the workflow below, but on 27 December 2026 none of the 4 robots its test watched left their spawn. The other four passed. To add another map:

1. Get its nav mesh from GitHub Actions: `gh workflow run nav-meshes.yml -f maps="<map> <map>"`. The run takes the mesh TF2 ships or makes one when TF2 has none, plays step 2 on it and prints one result line per map; the meshes are in its `nav-meshes` artifact with their sha256. Add `game/tf/maps/<map>.nav` to the manifest with `pack.sh`, then `sync.sh`. (`sm_renown_generate_missing_navs` is not the way: going by Valve's public engine source, `nav_generate` starts only from an `info_player_start`, which most TF2 maps lack.)
2. Its self-test `<map>@expedition#1` must have passed with that nav mesh (the workflow names the pool's mission: `<map>=<map>_adv_machine_massacre@expedition#1`).
3. Add its photo. Most come from TF2's own pictures: add the map's line to `tools/pool-photos.txt` (which picture, and where to cut it), run `bun tools/pool-photos.ts <tf folder> apps/web/public/assets/maps/pool <map>`, look at the result, add `apps/web/public/assets/maps/pool/<map>.webp` to the manifest the same way and the map to `apps/web/src/components/pool-photos.ts`. These are small (TF2 has 130 to 600 pixels across for most maps). A sharper picture goes to `apps/web/public/assets/maps/<map>.png` with a line in `map-photos.ts`, and then the map leaves the other two lists. A map without any shows the Mannworks photo.
4. Give the Defender Bots its sniper spots: `python3 -I tools/sniper_spots.py <map>.bsp <map>.nav game/tf/addons/sourcemod/configs/defenderbots/map/<map>.cfg`. It takes them from the map's own entities and nav mesh: places on RED's side that see the robots' way to the goal. `ctf_pressure` and `pd_farmageddon` have none, because their meshes do not say what each area sees.
5. Set its line in `aot-map-pool.ts` to `pass`. Only a map in `OWN_EXPEDITION_CONTRACT` then needs the contract seed, the wave pars and the robot list written again (`bun tools/generate-mvm-contract-seed.ts`, `tools/wave-pars.ts`, `tools/aot-robot-roster.ts`).

The tests stop a map with `pass` whose photo is not in the manifest (`pool-photos.test.ts`), a Smissmas map with `pass` whose nav mesh is not, and one without sniper spots (`aot-sniper-spots.test.ts`).

- Steady money (`exp_cash.inc`, #145): while an Expedition run is live on an MvM map and a wave runs, every merc on the defending team, Defender Bots too, gets `renown_expedition_cash_regen` ($25) every `renown_expedition_cash_regen_every` seconds (10), so $150 a minute on top of kill pay. x10 Cash pays ten times. It is set straight on the merc, never past TF2's 30000, so it is no credit pickup and gives no XP.
- Boosts (`expedition_boosts.inc`, #187), for human mercs in every Expedition run except a Gauntlet (its perks and its board are its own). `renown_expedition_boosts` turns them all on or off; a change works on the next rules tick, without a restart.
  - Ammo and metal (`renown_expedition_unlimited_ammo`, 1): TF2's ammo types 1 to 3 are held at the merc's real maximum (TF2 Utils, or a stock table without it). Clips and the recharging types (Sandman, Jarate, Mad Milk, Cleaver, lunchbox) are never written. A Gauntlet keeps this one.
  - Regen (`renown_expedition_boost_regen`, 5 health a second), also under fire, on top of `renown_expedition_regen_rate` (18) after `renown_expedition_regen_delay` (4 s) without damage. Bloodlust turns both off.
  - Fire rate (`renown_expedition_boost_fire`, 1.2), reload (`renown_expedition_boost_reload`, 1.25) and max health (`renown_expedition_boost_health`, 1.25 of the class's own, added flat): TF2 attributes `5`, `97` and `517` on the merc. Nothing else may use those three on a player: Fast Hands has `54` and `96`, the Gauntlet perks have their own, so all of them multiply and each side removes only its own. They need tf2attributes.
  - The defaults are about one Upgrade Station step each: felt at once, but robots still beat a merc who stands still or never upgrades.
  - Log: `Renown Expedition boosts on client 3: Soldier, endless ammo and metal, +5.0 health a second, fire x1.20, reload x1.25, max health +50` when what a merc has changes, and `Renown Expedition boosts off: 4 mercs, mode rift, 0 boost attributes left` at a mode change, map end or unload.
- The robots roam the map and fight whoever they meet. With the bomb off, a TF2 robot has nothing to walk to and waits at its spawn, where it cannot be hurt, and no Bot attribute makes it wander. So while a wave runs, 4 hidden roam markers sit on random nav spots (at least 1,200 units apart where the map has room), each a neutral `item_teamflag` of the bomb's own type (Game Type `1`) that robots walk to as they would to a dropped bomb. TF2 sends each new robot to the marker the fewest robots are walking to, so they split into groups across the map. A marker moves to a new random spot once a robot gets within 300 units of it, or after 20 to 40 seconds. Nobody can pick a marker up, and the plugin keeps it in the "dropped" state, because TF2 hands a flag that is "home" straight to a robot that just spawned. No player is sent a marker, so it puts no intelligence icon on the HUD (`robot_roam.inc`).
- Raid and Escort keep one marker instead, the pressure marker: in Escort it sits on the Civilian while it stands; in Raid, and in Escort while the Civilian is down, it is put on a random merc and moved to another every `renown_expedition_pressure_interval` seconds (25), with the hint "The robots are coming for you".
- After the first wave there is no break and no ready-up (in the Expeditions playlist the players never see the batches, see One wave above): TF2's endless MvM starts the next wave by itself a few seconds after a clear and sends no `mvm_begin_wave` for it. The plugin counts the next wave as started when its first robot or Tank is there, so the wave announcement, extraction, bosses, the Courier and the wave timer work on every wave.
- Renown's own RED bots (the Engineers, the Courier) ready up right after the mercs. TF2 counts them as players, and one who is not ready turns the 10 second countdown into 150 seconds.
- Team objectives loop forever. By default this is the Courier escort described below. With `renown_escort 0`, or on a map without a nav mesh, the party instead protects two extra-health Engineer defenders that stand still, earn melee eliminations and taunt at random intervals. If one falls, another protector is spawned after the recovery delay.
- Random 2x credit events can appear in any mode, including Expeditions. The server records the event scope and time window, and the MOTD, portal, and chat announce it so players can join while it is live.

The `teleporter_mvm_bot` particle is shown only during a bot's arrival window. The particle is removed after the bot is placed; it is not a permanent aura.

### Extraction

The Teleporter is the Engineer's own model with the level 3 charged particle, a
`tf_glow` outline and TF2's training annotation ("Extraction" with the
distance, visible through walls).

Server
settings: `renown_extraction` (on by default), `renown_extraction_every`,
`renown_extraction_window` and `renown_extraction_seconds`. Extraction only
runs in Expedition mode; Missions, Blitz and Elite Ops are unchanged.

Extractions are counted in three stats (`extractions`, `haulBanked`,
`bestHaul`), and a contract can ask for them with the event
`renown_extraction` - without an amount field one extraction counts 1, with
`amountField: "haul"` it counts the XP taken out.

### Escort

The robots go after the Courier on their own, since it is a RED player. For
the same reason Medics and Dispensers can heal it; with TF2Attributes
installed its real max health is raised, so healing reaches the full amount.

The Courier needs the SourcePawn navmesh plugin and a nav mesh for the map. On
a map without one the escort stays off, the server log says so, and the
standing Engineers from the old objective take its place.

Server settings:

| ConVar | Default | What it does |
| --- | --- | --- |
| `renown_escort` | `1` | Turns the escort on. `0` brings back the standing Engineers |
| `renown_escort_every` | `3` | Waves between two escorts |
| `renown_escort_xp` | `250` | XP for every merc on RED when the Courier arrives |
| `renown_escort_fail_ends_run` | `0` | With `1`, losing the Courier ends the run as a loss. In MvM the robots win the round, the same way as a deployed bomb |
| `renown_escort_steer` | `cmd` | How the bot is driven. `cmd` writes its user command in `OnPlayerRunCmd`, `velocity` sets its velocity every frame, `teleport` moves it along the ground every frame and is the last resort |

Admins can start an escort at once with `sm_renown_escort` and call it off
with `sm_renown_escort stop`.

A delivered Courier fires the team objective event `renown_team_objective`
with the objective `escort-courier`. The seed contract
`expedition-escort-courier` ("Courier escort", a loop of 3 deliveries) uses
it. The older `protect-engineer` objective still counts one per second while
the Courier is alive. `protect-engineer-melee` no longer advances during an
escort, because the Courier does not fight.

### Side quests: the Engineers and the Courier

In a plain Expedition the Protect side quest wants two Engineers alive for 150
seconds, and the Escort side quest starts the Courier above. Up to 27 December
2026 the squad won 2 of 70 Protects and 14 of 68 Escorts: the bots took damage
before a merc was near, with no limit on it. Both now get a guard
(`sidequest/guard.inc`), close to what the Escort playlist's Civilian has:

- The bot is ubered until a merc is near, then for a short head start. With no
  merc the Uber ends too, so an Engineer nobody defends still dies.
- After that it loses at most a set share of its max health a second.
- Robots arrive away from it, and are sent to an Engineer only after its Uber.
- The Engineers stand a short walk from the mercs and from each other.

| ConVar | Default | What it does |
| --- | --- | --- |
| `renown_sidequest_guard_radius` | `500` | How near a merc must be to count as there |
| `renown_sidequest_guard_wait` | `30` | Most seconds of Uber with no merc near |
| `renown_sidequest_guard_head_start` | `8` | Seconds of Uber after the first merc is near |
| `renown_sidequest_guard_damage` | `8` | Most of its max health, in percent, lost a second. Higher is harder |
| `renown_sidequest_protect_walk` | `900` | Wanted distance from the nearest merc to an Engineer |
| `renown_sidequest_protect_apart` | `600` | Wanted distance between the Engineers |

The defaults aim at about 4 wins in 10 for a squad that defends well. They are
an estimate: the log lines `Renown side quest guard on <map>` say how long each
bot held or with how much health it made it. The regular Courier escort and
the Civilian mode do not use the guard.

### Halloween bosses

| Rule | Value |
| --- | --- |
| When | Expeditions: the wave after every 4th cleared wave. Missions, Blitz and Elite Ops: only with `renown_bosses_missions 1`, or in a window with the **Haunted** modifier, which brings one every 2nd wave in any mode. Never after the last wave of a Mission |
| Portals | MONOCULUS! leaves one when it moves or dies. On a map without `spawn_loot` or `spawn_purgatory` the plugin removes it, because it would lead nowhere |

Note: the Haunted modifier exists in the plugin (`bosses.inc`) but not in the game-data `MODIFIERS` list, so no playlist window rolls it; the public page leaves it out.

The
plugin reports both in the robot report under the class `halloween`; the API
refuses any boss id or name that is not in
`packages/game-data/src/halloween-bosses.ts`. Defeats count in the stat
`halloweenBosses`, and contracts can ask for them with the event
`renown_boss_defeated` and the filter `halloween_boss` (`horsemann`,
`monoculus`, `merasmus`, `skeleton_king`), plus `wave` and the merc's class.

Server settings:

| ConVar | Default | What it does |
| --- | --- | --- |
| `renown_bosses` | `1` | Turns the bosses on |
| `renown_bosses_every` | `4` | Cleared waves between two bosses |
| `renown_bosses_missions` | `0` | Bosses in Missions, Blitz and Elite Ops too |
| `renown_bosses_seconds` | `120` | Seconds to take a boss down |
| `renown_bosses_xp` | `250` | XP for each merc credited |
| `renown_bosses_delay` | `20` | Seconds into the wave before the boss arrives |

Admins can bring one at once with `sm_renown_boss` (random) or
`sm_renown_boss horsemann|monoculus|merasmus|skeleton_king`.

## Invasion

Invasion is Attack on Teufort's Attack side (#268): the mercs play BLU on a
normal TF2 map and attack its own objective (control points, a payload cart,
the hill or the intelligence) while the mission's robots defend RED. The
playlist is daily like Expeditions: three Attack routes on three maps, new
every day at 09:00 UTC, a stock team of 1 to 6, 1.25x XP, mode `rift` and
`objective` `none` (`invasion-playlist.ts`). Each entry is an AOT entry with
`aotSide` `attack`, so the server loads it like any AOT mission and sets
AOT's side settings while the map loads (`renown/aot_side.inc`).

| Rule | How it plays |
| --- | --- |
| Teams | Every merc plays BLU from BLU's base; the side is fixed for the whole mission and AOT's side commands are off. The wave's robots spawn on RED. Defender Bots fill BLU's empty seats, one kept free (`squad_fill_blu.inc`, [defender-bots.md](defender-bots.md)) |
| A wave | Won when the objective is complete or every robot of it is destroyed (AOT's own rules); lost when the map's clock runs out, and then it starts again, however many are lost in a row (#239) |
| Pay | Renown's mercs are whoever AOT's humans are: `RenownMercTeam()` is BLU and `RenownRobotTeam()` RED on an Attack mission (`IsRenownAotAttack`), RED and BLU everywhere else. Robots destroyed, credits, XP, wave credit, stars, contracts and stats pay a BLU merc as they pay a RED one (#132) |
| Wave times | Each wave says how long it took, won or lost, on the screen and in chat (`invasion_wave_time.inc`, `renown_invasion_wave_time` 1, #9). The run timer only runs in Missions, Blitz and Elite Ops |

Contracts: `invasion-special-delivery` ("Special delivery") counts 10
control points captured by BLU (`teamplay_point_captured`, actor `cappers`,
filter `team` 3), and `invasion-hostile-takeover` ("Hostile takeover") 200
robots destroyed on an Attack mission (`renown_robot_destroyed`, filter
`side` `attack`). The old Invasion stats `bombsDeployed` and
`defendersDestroyed` stay in the stat list so their ids never move; nothing
adds to them any more.

Before #268 Invasion was reverse MvM on stock missions with the Be With
Robots plugin and Defender Bots on RED. That plugin, its gamedata, phrases
and configs and Renown's `invasion*.inc` glue are gone.

## Gauntlet

Gauntlet is the roguelike playlist: a squad's run on the Expedition engine
(a lost wave starts again, upgrades kept), with a perk to pick after every wave and 3 Spare Parts for
the squad. A party of up to 6 plays one run, and a merc can join it late while
there is room. Its stats are `gauntletRuns`, `gauntletBestDepth` and
`perksPicked`, its contract events `renown_gauntlet_wave` and
`renown_perk_picked`, and its seed contracts `gauntlet-into-the-gauntlet`
("Into the gauntlet", clear 25 waves) and `gauntlet-deep-run` ("Deep run",
clear 15 waves in one run). The rules, the perks and the offer roll are on
[Gauntlet](/docs/gauntlet).

## AOT routes inside the pool

Attack on Teufort (AOT) is a route family, not a third public mode. AOT brings
the invasion to normal TF2 maps such as Badlands, Viaduct, Upward, and 2Fort;
players enter them through the Missions or Expedition queue, and Invasion
plays their Attack side. The native route
stays recognizable while Renown loads an AOT population file and applies the
map-specific contracts.

AOT itself is its own project and plugin, `aot.smx`
([AttackOnTeufort/AOT](https://github.com/AttackOnTeufort/AOT)): the game mode
only, with no Renown inside, that any server can host. Renown builds the AOT
commit pinned in `tools/aot.lock.json`, sits on top of it and talks to it only
through `scripting/include/aot.inc` (it names the
playlist's next mission while a map loads, switches missions, and keeps its
own Mission/Expedition rules, credits to XP and contracts). Without `aot.smx`
Renown runs Missions and Expeditions on MvM maps as before. AOT makes every map
edit itself, with no Stripper plugin, and only on a map that loads as AOT;
every other map loads as Valve made it.

What turns a normal map into Mann vs. Machine happens while the map loads
(`AppendAotLogic` in `aot/map_load.inc`, from `OnMapInit`), for every map that
has a mission in `configs/aot/popfiles.cfg`, as below.

- **The MvM switch.** TF2 decides the mode at map load, from a
  `tf_logic_mann_vs_machine` among the map's own entities. The plugin adds one
  to the map's entity list. One made after the map has started comes too late:
  the map stays CTF or control points and has no waves.
- **Robot spawns.** The spawn points a mission names (`Where spawnbot`,
  `Where spawnbot_giant`) are added to the entity list too. TF2 looks them up
  when it reads the mission, and it deletes every spawn point a plugin made
  later whenever a round restarts, which is every lost wave. A map with its
  own `spawnbot` keeps it. Any other map gets `spawnbot` at its hand-placed
  points in `configs/aot/map_entities.cfg` and where BLU spawns at the
  start of a round, so a normal map needs no hand-placed spawns to run as AOT.
  Every other name is added at the `spawnbot` points. The same config can
  remove a map's entities by name (`"remove" "door_lightblock"`).
- **Something for the robots to walk to.** On a CTF map that is RED's intel,
  as the bomb is on an MvM map. A control point, King of the Hill or Payload
  map has no flag, and a robot with nothing to walk to waits in its spawn room,
  where it cannot be hurt. There AOT's own marker leads the robots to a RED
  player while a wave runs (`aot_marker_interval`). In an Expedition Renown's
  roam markers do that job instead (the pressure marker in Raid and Escort),
  and AOT keeps its marker off.
- **Upgrade stations.** Every RED resupply cabinet gets an upgrade station.
- **While the mission runs.** Stage maps that switch the robot spawns off get
  them back; a giant that cannot get through a spawn room door is shrunk until
  it fits and grows back outside; a robot still in its spawn room after a
  minute is removed so the wave can end; Tanks get a route (the payload track,
  or the navigation mesh to the objective).

### Run AOT on your own server

AOT runs without Renown, the API or a database. Take a release zip from the
AOT repo, or build one there with `bun tools/ci.ts` (it writes `dist/`, laid
out like the server's `tf/` folder), and copy it onto the server:

| File | What it is |
| --- | --- |
| `addons/sourcemod/plugins/aot.smx` | The plugin. Needs SourceMod 1.12+ and its own SDKTools, SDKHooks and TF2 Tools; no gamedata, no other extension. |
| `addons/sourcemod/configs/aot/popfiles.cfg` | The maps that run as AOT and their mission: `"<map>" "<mission>"`. |
| `addons/sourcemod/configs/aot/map_entities.cfg` | Hand-placed robot spawns (`"spawnbot" "x y z"`) and entities to remove (`"remove" "<name>"`), per map. |
| `cfg/sourcemod/aot.cfg` | The cvars below. |
| `scripts/population/*.pop` | The missions and the shared templates. |
| `addons/sourcemod/scripting/include/aot.inc` | The API, for plugins built on top of AOT. |

| Cvar | Default | What it does |
| --- | --- | --- |
| `aot_enabled` | `1` | Run the listed maps as MvM (read while a map loads). |
| `aot_popfile` | `auto` | One mission for every AOT map; `auto` reads `popfiles.cfg`. |
| `aot_marker_interval` | `25` | Seconds before the robots' marker moves to another RED player on maps with no flag. |

To add a map, add `"<map>" "<map>_<template>"` to `popfiles.cfg`. The mission
loads `scripts/population/<map>_<template>.pop` when it exists, else the shared
`scripts/population/<template>.pop`. The robots come from BLU's first spawn
room; add `spawnbot` points in `map_entities.cfg` when that room does not
suit the map. The README in the release lists the API (natives
`AOT_IsActive`, `AOT_IsAotMap`, `AOT_GetMission`, `AOT_LoadMission`, forwards
`AOT_OnPlanMission`, `AOT_OnMissionLoaded`, `AOT_OnRobotMarker`, `AOT_OnTrace`).

## Reviving a merc

Every downed merc uses one shared MvM grave marker. Any living merc can
stand on it to revive the player. Each additional valid helper speeds the same
progress, like multiple players pushing a payload. Renown triggers the native
TF2 MvM/Medic healing effect at the grave and closes the run-side flow on
`revive_player_complete`; it does not draw a custom revive beam or healing
particle.

A downed player watches as a normal TF2 spectator until the grave revive.

## Defender Bots

The bots in the mercs' empty seats: which side they fill, how they hold the line and how they shop, in [defender-bots.md](defender-bots.md).

## Shared combat rules

- Charged robots roll in Expeditions only. Missions, Blitz and Elite Ops are timed and ranked, so every robot there is the one the mission's popfile made, and a clear time never depends on a lucky or unlucky roll.
- Overcharged: size 1.3x, health 2x, damage to mercs 1.3x, fires 10% faster. Electric blue `#5E98D9` tint and a small TF2 electric Unusual effect (`unusual_zap_yellow`). 25 XP to the killer, a token 40% of the time.
- Australium: size 1.65x, health 4.5x, damage 1.75x, fires 30% faster, moves 15% faster. Gold `#FFD700` tint and gold electricity (`unusual_electric_parent_gold`). One chat line when it arrives (at most one every 10 seconds). 150 XP and always a token.
- Cursed: Australium stats plus two different Curses, a purple `#8650AC` tint and a Halloween spellbook effect (`unusual_spellbook_circle_purple`). The server is told its Curses in chat, with a Halloween spell sound. 400 XP, always a token plus a second Elite token, and a crystal worth 2 Australium bars for the merc who picks it up.
- Curses (end of the line): All are stock TF2 conditions or the plugin's damage hook.
- Caps: a charged robot is at most 1.9x size and a charged giant 2.2x (a robot the mission already made bigger keeps its size); a giant gets at most 3x health and 1.5x damage. Without tf2attributes the extra health is still real maximum health, set through SDKHooks; faster fire and the Australium speed need tf2attributes.
- When TF2Attributes is installed, Renown applies the Solemn Vow `enables seeing enemy health` attribute to merc weapons.
- MvM credits remain physical pickups. The picker receives 100% of the credit value as XP; living teammates get 10% of it as real XP too. A live 2x event is a separate server-recorded multiplier and does not change who owns the pickup.
