# Gauntlet: internal notes

Moved out of the player guide (docs.renown.tf) on 7 Dec 2026. Not built into the site.

## The playlist

| | |
| --- | --- |
| Id | `gauntlet`, label "Gauntlet", TF2's Haunted green (`--rn-gauntlet`) |
| Rotation | Weekly: 3 maps a week (from Tuesday 00:00 UTC) from the Expedition map pool, drawn from the week's key (`gauntlet:week-2969`), the same for every merc so the week's board is fair |
| Mode | `expedition`, with `objective` `gauntlet` |

The definitions are in `@renown/game-data` - `gauntlet.ts` (run rules, perk
catalog, the offer roll), `gauntlet-playlist.ts` (playlist, daily maps,
contracts), `gauntlet-picks.ts` (the pick round between game server, API and
the pick page) and `gauntlet-board.ts` (the Records board).

## Squad

Decided for #242. A party plays one run together; nothing in the queue, the
party check or the plugin asks for one merc.

| Question | Answer |
| --- | --- |
| Size | 1 to 6 (`minPlayers`, `maxPlayers` in `gauntlet-playlist.ts`, `RENOWN_GAUNTLET_SQUAD_MAX`). No Big Squad |
| Queue | `planPlaylist` seats a whole party on one server or not at all, in a run that is going on too, unless a merc turned "join a game in progress" off |
| Joining late | Between waves, after a lost wave or during a wave, while the squad has fewer than 6 (`HoldRenownGauntletJoin`). A lost wave keeps the run and its squad (#239): the same wave starts again, with the upgrades bought (#693). With 6 in, a merc watches until a seat opens or the next run |
| A mission restarted by vote | A new run at its next wave 1: TF2's robots and upgrades start over, so the run so far is saved and paid, and depth, squad, perks and Spare Parts start again (`BeginRenownWave`) |
| Perk picks | Each merc picks 1 of their own 3. No vote. The next wave waits for the last pick, 40 s at most |
| Credits for a late merc | TF2's own: it gives a merc who joins the team the credits the squad has earned so far. Renown adds nothing on top, or a reconnect would be paid twice |
| Perks for a late merc | One catch-up perk per wave the squad has cleared, the latest `renown_gauntlet_late_perks` (10) of them (`gauntlet_late.inc`). Each is the first offer of that wave's seeded roll, as when a pick's time runs out, so a reconnect gains nothing over picking. Never Spare Part. They count for no stat and no contract |
| Upgrades of a merc who comes back | TF2's own: it gives back what they bought in the run. Renown only sends the list of it in parts (`upgrade_list.inc`, every MvM mode): in one go, a long list ended the connection as they picked a class (#376) |
| A merc goes down | Out until a grave revive or the end of the wave. The run needs one merc standing |
| Where a merc starts | At a random safe spot, and the spawn room is no shelter during a wave (`merc_spawns.inc`, #98; the rules are in [merc spawns](merc-spawns.md)). A Phoenix rises at a random spot too |
| A merc leaves | Paid for the waves they cleared, perks gone, and the seat is open. The last one out ends the run. One who leaves while down is still down when they are back in that wave, with their grave where they fell (`no_respawn_leavers.inc`, #464) |
| A merc comes back to the same run | Goes on from the waves, boss waves, ducks and time played they left with (`gauntlet_return.inc`). XP is paid only for what they clear after, and the run counts once. Time away is not played time. Kept until the run or the map ends |
| Whose run it is | The squad's: every merc's row has the squad's run id, and the board shows one run with everyone who was in it. `depth` is the squad's. XP and `gauntletBestDepth` count the merc's own cleared waves. A tie goes to the run that got there first (#696). A run with a staff cheat is saved, but not on the board (#694) |
| Robots | Scaled by the mercs on the team against a base of 6 (`robot_scale.inc`), checked all the time, so a late merc counts at once |

In the live log a late join is one line:
`Renown Gauntlet on <map>: a merc joined at wave N with N catch-up perks, squad of N`.

## Every wave ends

For #57 (`gauntlet_wave_end.inc`). TF2 ends a wave once every group that is not
Support has sent all of its robots and they are gone. One robot out of reach
keeps it open, and Support robots keep coming until then. Two watches:

- **A robot** that stood still, unhurt and out of every merc's sight for 45 s
  is put near the mercs, at most twice, then removed. Not Engineers, Snipers
  and Sentry Busters, and not on AOT maps, where `aot.smx` has its own watch.
- **The wave**: no wave robot down, no giant hurt and no Tank hurt or moving
  for 180 s, and every robot is put near the mercs. 60 s later the robots left
  are removed, so the next ones can come. 30 s after that the wave is settled
  as cleared and `tf_mvm_jump_to_wave` starts the next one, for which the mercs
  ready up with the upgrades they bought. Giants that are being hurt hold it for 540 s at most.

The live log has one line for each act, all with `Renown Gauntlet on <map>:`

- `a robot stood still out of reach for N s at X Y Z in wave N and was put near the mercs`
- `a robot stood still out of reach at X Y Z in wave N and was removed so the wave can end`
- `wave N stood still for N s with N robots to go, N put near the mercs`
- `wave N stood still for N s with N robots to go, N removed so the wave can end`
- `wave N stood still for N s with N robots that never came and was ended`

## Perk picks

The pick opens in the in-game MOTD window, on the site's `/pick` page: three
perks drawn as TF2 item cards, the merc's build so far, and the squad's picks
as they lock in. A merc with HTML MOTDs off, or who closes the window, gets a
SourceMod menu with the same 3 offers. So does everyone when the API refuses
the round or has not answered 6 s after it was posted
(`RENOWN_GAUNTLET_POST_WAIT` in `gauntlet_api.inc`).

| Perk | Quality | Max | Per level |
| --- | --- | --- | --- |
| `quick_hands` Quick Hands | Unique | 3 | +15% faster reload |
| `sandbag_plating` Sandbag Plating | Unique | 3 | +25 max health |
| `steady_aim` Steady Aim | Unique | 3 | +8% damage |
| `fleet_foot` Fleet Foot | Unique | 3 | +7% move speed |
| `deep_pockets` Deep Pockets | Unique | 3 | +25% clip and reserve ammo |
| `field_medic` Field Medic | Unique | 3 | Grave revives 30% faster |
| `thick_skin` Thick Skin | Unique | 3 | -7% damage taken |
| `scrap_collector` Scrap Collector | Unique | 3 | +20% XP from credits |
| `bloodthirst` Bloodthirst | Strange | 2 | +12 health per robot kill |
| `rapid_fire` Rapid Fire | Strange | 2 | +10% fire rate |
| `second_wind` Second Wind | Strange | 2 | Once per wave, lethal damage leaves you at 1 HP with 2 s of invulnerability |
| `giant_slayer` Giant Slayer | Strange | 2 | +20% damage to giants and Tanks |
| `overheal` Overheal | Strange | 2 | +40% more overheal from Medics |
| `scavenger` Scavenger | Strange | 2 | Robot kills drop a small ammo pack 30% of the time |
| `glass_cannon` Glass Cannon | Unusual | 1 | +35% damage, -30% max health |
| `spare_part` Spare Part | Unusual | 1 | The squad gains 1 Spare Part |
| `killing_spree` Killing Spree | Unusual | 1 | 3 kills within 5 s give 5 s of mini-crits |
| `phoenix` Phoenix | Unusual | 1 | Going down once per wave makes a 250 damage explosion around you; you revive 10 s later at half health |

### The offer roll

The offer is seeded by the run, the merc and the wave, so the API, the site
and the plugin draw the same 3 perks (`rollGauntletOffer` in `gauntlet.ts`,
mirrored in SourcePawn and checked by a parity fixture). It is integer-only,
unsigned 32-bit math:

1. FNV-1a 32-bit of the run id; xor in `wave × 0x9E3779B1` and
   `accountId × 0x85EBCA77` (the merc's Steam account id); Murmur3's
   finalizer; a state of 0 becomes `0x6D2B79F5`.
2. Draws are xorshift32, `draw(n) = (state >>> 1) % n`.
3. Three quality draws, one per slot, `draw(100)` each. After a boss wave
   with no Unusual among them, the last slot becomes Unusual.
4. Each slot draws from the eligible perks of its quality in catalog order;
   with none left, from Unique, then Strange, then Unusual.

## Rewards and records

At the end of a run (it is never won: the squad leaving, or the map ending) each merc is paid **120 XP per wave they cleared
plus 400 per boss wave** among them, with the playlist multiplier, through the
normal XP path.

| Stat | Meaning |
| --- | --- |
| `gauntletRuns` | Gauntlet runs ended |
| `gauntletBestDepth` | The most waves cleared in one run (a best) |
| `perksPicked` | Perks taken |

The run is reported like every run, with `playlistId: "gauntlet"` and
`run.depth`, the waves the squad had cleared when the merc's run ended.

Contract events, raised for each merc of the run:

| Event | Fields |
| --- | --- |
| `renown_gauntlet_wave` | `wave` (the wave cleared), `boss` (`1` on a boss wave) |
| `renown_perk_picked` | `perk` (the perk id), `quality` |

The seed contracts every game server tracks: `gauntlet-into-the-gauntlet`
("Into the gauntlet", clear 25 Gauntlet waves) and `gauntlet-deep-run`
("Deep run", clear 15 waves in one run: `renown_gauntlet_wave` with filter
`wave` 15).

## API

| Route | Who | What |
| --- | --- | --- |
| `GET /api/renown/pick` | Signed-in merc | Their open pick (`RunPick` in `run-picks.ts`), with the API's time (`serverTime`) the page counts to the deadline by; 404 when none, 401 signed out |
| `POST /api/renown/pick` `{ pickId, offerId }` | Signed-in merc | Takes one offer; 409 when closed or taken, 400 when not theirs |
| `POST /api/renown/server-picks` | Game server | Opens a round: each merc's offers and build; answers the round id, the deadline and one pick id per merc |
| `GET /api/renown/server-picks/:pickRoundId` | Game server | The choices so far, and whether everyone has picked |
| `POST /api/renown/server-picks/:pickRoundId/choices` | Game server | Picks taken in game (the menu, or the timeout's first offer) |
| `GET /api/renown/gauntlet/mission.pop?map=&mission=&mercs=` | Anyone | A new generated mission as a TF2 popfile, for the map, the stock mission's difficulty and the squad's size; its seed is in the file. 422 for a map without generated missions |
| `GET /api/renown/gauntlet/board` | Anyone | The week's and all time's deepest runs (the answer keeps its `dayKey` and `today` names; `dayKey` is now the week's key) |

Game server routes take the sync token, like the server sync. Picks are kept
in `renown_run_picks` and expire a day after they open. The MOTD ticket
purpose `pick` signs the merc in and lands on `/pick`.

## Server settings

| ConVar | Default | Meaning |
| --- | --- | --- |
| `renown_gauntlet_spare_parts` | `3` | Spare Parts a squad starts with |
| `renown_gauntlet_pick_seconds` | `40` | Seconds to pick a perk |
| `renown_gauntlet_boss_every` | `5` | A boss joins every this many waves |
| `renown_gauntlet_wave_xp` | `120` | XP per wave cleared at the end of a run |
| `renown_gauntlet_boss_xp` | `400` | XP per boss wave cleared at the end of a run |
| `renown_gauntlet_late_perks` | `10` | Most catch-up perks for a merc who joins late, one per cleared wave (0 = none) |
| `renown_gauntlet_generated` | `1` | Each run plays a new generated mission from the API (`gauntlet_mission.inc`). 0, no answer in time or a map without them: the stock mission |
| `renown_gauntlet_robot_still_seconds` | `45` | A robot that stood still out of sight this long is put near the mercs (0 = never) |
| `renown_gauntlet_wave_quiet_seconds` | `180` | A wave with no robot down for this long is helped to its end (0 = never) |
