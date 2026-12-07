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

## Perk picks

The pick opens in the in-game MOTD window, on the site's `/pick` page: three
perks drawn as TF2 item cards, the merc's build so far, and the squad's picks
as they lock in. A merc with HTML MOTDs off, or who closes the window, gets a
SourceMod menu with the same 3 offers.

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
| `overheal` Overheal | Strange | 2 | +40% more overheal from Medics and dispensers |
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

At the end of a run (it is never won: a wipe with no Spare Parts left,
leaving, or the map ending) each merc is paid **120 XP per wave they cleared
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
| `GET /api/renown/pick` | Signed-in merc | Their open pick (`RunPick` in `run-picks.ts`); 404 when none, 401 signed out |
| `POST /api/renown/pick` `{ pickId, offerId }` | Signed-in merc | Takes one offer; 409 when closed or taken, 400 when not theirs |
| `POST /api/renown/server-picks` | Game server | Opens a round: each merc's offers and build; answers the round id, the deadline and one pick id per merc |
| `GET /api/renown/server-picks/:pickRoundId` | Game server | The choices so far, and whether everyone has picked |
| `POST /api/renown/server-picks/:pickRoundId/choices` | Game server | Picks taken in game (the menu, or the timeout's first offer) |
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
