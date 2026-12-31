# Contracts: internal notes

Moved out of the player guide (docs.renown.tf) on 7 Dec 2026. Not built into the site.

Old frontmatter description: A server-configured event-driven contract system for daily, weekly, season, mastery, and looping team goals.

## Contracts

Contracts are data, not one-off Mission code. The active definitions live in the server-side store and are configured by a Better Auth admin. The SourceMod server pulls the signed configuration into SQLite, hooks supported TF2/MvM events, applies map/mode/Mission filters, and advances every matching contract. The public label is always Mission, including in contract titles and HUD text.

## Contract scopes

| Scope | Reset | Typical use |
| --- | --- | --- |
| Season | Admin-controlled Season 0 window | A large catalog of combat, teamwork, and objective goals. |
| Mastery | Admin-controlled season window | Class + weapon goals with bonus XP. |
| Team objective | `loop` cadence, starts over at the next progress of the merc who finished it | Protect an Engineer, earn melee eliminations, or keep a shared escort alive. |

The Renown Pass (not on sale yet, see [private-servers.md](./private-servers.md)) adds six extra season contracts. The free board and the core daily/weekly rotation remain playable without a subscription.

## Definition shape

The admin API stores definitions with:

| Field | Purpose |
| --- | --- |
| `id`, `displayName`, `cadence` | Stable identity, player label, and reset scope. |
| `mode`, `map`, `mission` | Exact context filters; use `any` explicitly for cross-map goals. |
| `event`, `actorField`, `actorType`, `amountField` | Which event, player field, and numeric value advance progress. |
| `target` and `rewards` | Completion amount and profile cosmetic/badge/title unlocks. Tokens are earned from play, not paid contracts. |
| `filters` | Additional event key/value filters such as `objective=protect-engineer`, a map, a Mission, or a live event scope. |

Admins can change map assignments and the Season 0 end date in `/admin`. The
server-side admin configuration is the source of truth. A local seed file may
help a cold start, but it is replaced by the validated admin snapshot and is
not a contract editor.

## Stock MvM mission catalog

Season 0 includes all **29 stock MvM population-file routes** across Decoy,
Coal Town, Mannworks, BigRock, Mannhattan, Rottenburg, and Ghost Town. The
catalog records each real `tf_mvm_popfile` name, official mission name,
difficulty, and wave count. It generates three server-side contracts per route:
complete the Mission, clear its final population wave, and complete the route's
signature pressure objective (tank or bomb-carrier kills). Seven additional map
signature contracts cover map-level objectives.

The plugin detects the current map with `GetCurrentMap` and the active Mission
with `tf_mvm_popfile`, then follows Titan's `tf_objective_resource` fallback
when the cvar has not replicated yet. Its `m_nMannVsMachineWaveCount` and
`m_nMannVsMachineMaxWaveCount` properties provide the live wave context, so
wave filters and Mission completion use the loaded population file's real
length rather than assuming eight waves. The source inventory is based on the
[MvM mission reference](https://wiki.teamfortress.com/wiki/Mann_vs._Machine_mission)
and the checked population files in the [sigsegv-mvm population repository](https://github.com/sigsegv-mvm/population).

The AOT route family adds fifteen matching definitions across five normal-map
routes: two daily Expedition contracts, one daily Mission contract, and five
weekly Mission contracts are selected from the route pool. Their population
files come from the [Attack on Teufort source repository](https://github.com/AttackOnTeufort/AOT)
and are loaded through the same map/mode/mission event dispatcher.

## Event-to-contract flow

```text
TF2/MvM event -> normalized stat/event adapter -> matching active definitions
             -> server HintText / KeyHintText -> SQLite progress -> signed backend sync
```

The normal `PrintHintText` HUD shows a player's progress. Looping team contracts also emit the `KeyHintText` user message to every merc so the shared goal shows in the same place for the whole team. The `protect-engineer` objective counts every second, so it shows once in 30 seconds and when a merc finishes it.

| Event feed | Attribution |
| --- | --- |
| `mvm_pickup_currency` | Picker gets the credit value as XP and `creditsCollected`; living teammates get 10% of it as XP too. |
| `player_death` | Attacker, assister, victim, tier, and objective-bot paths are separated. A merc killed by their own weapon is named as the attacker too; that death moves no contract that credits the attacker. Their own blast damage (`player_hurt`) is left out the same way. |
| `player_hurt` / `player_healed` | Damage and healing amount go to the named actor. |
| `mvm_begin_wave` / `mvm_wave_complete` | Run wave, wave clear, Mission completion, time, and wave leaderboards. |
| `mvm_bomb_reset_by_player` / tank / Sentry Buster events | Objective counters for Mission/AOT contracts. |
| `revive_player_complete` | The helper who stood on the shared grave marker. The server also records the native MvM/Medic healing effect used by that revive. |
| `item_pickup` and tracked Game Type 6 flag touches | Only the player who picked up that bonus record. |
| `renown_team_objective` | Internal normalized event for looping Expedition escort/protection contracts. |
| `renown_gauntlet_wave` / `renown_perk_picked` | Raised by the plugin in [Gauntlet](/docs/gauntlet) for each merc of the run: a cleared wave (`wave`, `boss`), a perk taken (`perk`, `quality`). |
| `renown_robot_destroyed` / `renown_robot_seen` | Raised by the plugin for one robot. Destroyed counts for every merc who got the kill or the assist, or damaged the robot before the defenders killed it. Seen counts for every merc on the defending team when the robot arrives. |
| `renown_2x_event_start` / `renown_2x_event_end` | Opens or closes a random live 2x event for the configured server, mode, or map. |

Every contract the API sends counts for every merc from the moment the server has it; there is no step that turns one on. Only two switches stop contracts, and both are on by default: `renown_robot_log` (the robot contracts) and Admin's robot bounties tunable. A fresh server counts the contracts in its seed files from its first map, before the API's list arrives: `configs/renown_contracts.seed.cfg`, and `configs/renown_mvm_contracts.seed.cfg` for the missions and masteries. The robot bounties and Workshop contracts come with the API's list. The plugin finds a contract through the event it listens to (contracts_index.inc), so an event only looks at its own contracts.

Progress lives in the plugin's SQLite table `contract_progress`, one row per merc and contract. A save writes only the rows whose count changed since the store last had them (contracts_saved.inc), in one transaction per merc, so a save with nothing new writes no contract rows. The contract list the API sends about every two minutes is written to SQLite only when it differs from the last one. Counts come back from SQLite when a merc joins, after a map change and after a restart, and they follow their contract by id when the list changes.

A `loop` contract a merc finished starts over at their next progress, whatever event it counts, and only for them (`RestartRenownLoopContract`). Bonus objectives with the `loop` cadence do the same.

The hook catalog also includes building, capture, headshot, backstab, bomb-carrier, Mission, wave, time, damage, healing, and supported MvM bonus events. See the [AlliedModders TF2 event reference](https://wiki.alliedmods.net/Team_Fortress_2_Events) when adding a definition. A personal contract uses `HintText`; a looping team contract uses `KeyHintText` for every active merc.

## Contract points and bonus objectives

Two optional fields on a contract definition do this.

| Field | Meaning |
| --- | --- |
| `points` | What one matching event adds, 1 to 1000. Without it an event adds 1. |
| `parent` | The id of another contract. This row is then a bonus objective of that contract. |

A bonus objective keeps its own count, up to its own target, the way TF2 shows "(x/3)". Each time it counts, its `points` go into its contract. Bonus CP counts toward the contract's total, so a merc who chases the bonuses finishes sooner. An objective that reaches its target is marked complete and stops paying. When the contract is already complete, its objectives still count toward their own targets.

Example, in the spirit of a TF2 mission contract (the numbers are an example):

| Row | Event and filters | Points | Target |
| --- | --- | --- | --- |
| Decoy Advanced contract | `renown_robot_destroyed`, mission `mvm_decoy_advanced` | 1 | 100 CP |
| Bonus: destroy a giant | same event, `giant` = `1`, `parent` = the contract | 10 | 3 times |
| Bonus: destroy a Pyro | same event, `robot_class` = `pyro`, `parent` = the contract | 3 | 5 times |

Rules the plugin and the API both hold to:

- Objectives are one level deep. An objective cannot have objectives.
- An objective has the cadence and mode of its contract, and pays no reward of its own.
- An objective whose `parent` is missing, or is itself an objective, never counts. The plugin logs it.
- Every row, contract or objective, takes one of the 512 contract slots of a game server.

## Robot contracts

A contract can name one robot, the way a population file names it. The plugin reads the name, class and wave-bar icon off the robot itself, so this works for every mission, also a Workshop one.

A robot's id is its name in lower case with every run of other characters turned into one dash. "Giant Rapid Fire Soldier" is `giant-rapid-fire-soldier`. A robot without a name is its class (`scout`, `demoman`). A Tank is `tank`. TF2 keeps only the first 31 bytes of a name, so the id comes from those.

Use the event `renown_robot_destroyed` or `renown_robot_seen`, set `mission` to the population file's name, and pick filters.

| Filter | Value |
| --- | --- |
| `robot` | The robot's id, such as `giant-charged-soldier`. |
| `robot_class` | `scout`, `soldier`, `pyro`, `demoman`, `heavy`, `engineer`, `medic`, `sniper`, `spy` or `tank`. |
| `robot_icon` | The wave-bar icon, such as `soldier_crit` or `heavy_deflector`. Robots that share a name differ by icon. |
| `giant` | `1` for giants only, `0` for normal-size robots only. |
| `boss` | `1` for robots with a boss health bar (the Tank has one), `0` for the rest. |
| `charge` | The robot's charge tier: `stock`, `overcharged`, `megacharged` (Australium) or `chaos` (Cursed). Destroyed only: a robot seen and the Tank never match it. An older plugin does not know it and counts nothing. |
| `wave` | The wave number. |
| `attacker_class` or `player_class` | The class the merc is playing, `scout` to `spy` - "destroy one as a Medic". It counts for every credited merc of that class, also one who assisted. |

A filter outside this table never matches. There is no filter for a mission's difficulty: name the mission instead. The actor fields are not used: the plugin already knows which mercs the robot counts for. Example: "Destroy 3 Giant Charged Soldiers on Decoy Advanced" is event `renown_robot_destroyed`, mission `mvm_decoy_advanced`, filter `robot` = `giant-charged-soldier`, target 3.

### Mission bounties

Every stock mission has robot bounties built from its population file (`packages/game-data/src/mvm-robots.ts`): one 100 CP bounty per named robot, paying CP for each one a merc helps destroy, with up to two bonus objectives (the class that counters it, its first wave, or as a Medic). The API sends all of them, 56 bounties and 112 bonus rows, to every game server with the class mastery contracts, ahead of Workshop contracts; a game server holds up to 512 contracts. Contract ids can be up to 95 characters.

### Contract XP

A contract's reward XP (a bounty's "+300 XP") is paid once per merc and contract period. A sync that reports the contract complete makes the API keep the payout in `renown_contract_payouts` and list it in the answer (`contractXp`); the game server pays it and says "Contract paid" in chat. Finishing a contract on two game servers pays once. Bonus objectives, loop contracts and class mastery ranks are not paid this way.

A finished contract is synced a second later, not at the next two-minute sync; contracts finished together share that sync. The plugin keeps a finished daily or weekly contract with its period (SQLite table `contract_owed`) until a sync that reported it was answered without `retry`, so a reset, a rejoin or an API outage in between does not lose the XP (contracts_done.inc). The API refuses a contract that is twice in one sync, so the old period is reported in place of the new one, whose count follows after the answer. The API pays a period while it is the current one or the one before, so an outage longer than a whole day (or week, for a weekly contract) after the reset still loses it.

The setting `renown_robot_log` (on by default) switches the robot log and these contracts off. `!robots` (the Live match screen) shows a merc how many kinds of robot they met and destroyed since joining. See [Telemetry and sync](/docs/telemetry-and-sync) for what is reported to the API.

## Class filter and lists of values

Any contract can filter on `player_class`, the class of the merc the event credits (`scout`, `soldier`, `pyro`, `demoman`, `heavy`, `engineer`, `medic`, `sniper`, `spy`). It is checked for each merc, never against a field of the event. "Destroy 300 robots with fire as Pyro" is event `player_death`, actor `attacker` (userid), filters `player_class` = `pyro` and `weapon` = the flamethrowers' kill icons.

A filter value can list several values with `|` - `flamethrower|backburner|degreaser` matches any of them, and each one can be a `contains:` value. A filter value holds at most 159 characters on a game server.

## Class mastery

Every class has five ranks, Recruit, Regular, Veteran, Specialist and Master, and each rank is one contract done as that class. Rank V gives the title "Pyro Master" with the Pyro Master nameplate, and so on; all nine Masters give the "Grand Mercenary" title and nameplate. The tracks are in `packages/game-data/src/class-mastery.ts`, the contracts game servers get in `class-mastery-contracts.ts`.

- The API sends the 45 class mastery contracts (ids `class-mastery-<class>-<rank>`) and the 15 charged robot ones (below) to every game server with its contract list, ahead of Workshop contracts. They are not on the portal's contract lists; the site shows them on their own board.
- A merc's progress is the best across game servers. When a sync shows a new rank, the API keeps it in `renown_class_mastery` and says so once in the sync answer (`mastery`). The game server pays the rank's XP (250, 500, 750, 1,000, 2,000) and announces it; a new Master or Grand Mercenary is announced to the whole server.
- **Ranks go in order.** The API strikes a class's lowest rank not struck yet, and only when its contract is done (`masteryRanksDue`), so one sync strikes at most one rank per class. The answer's `masteryHeld` lists every rank struck (`<class>:<rank>`); the game server keeps it per merc and counts a mastery contract only when every lower rank is held or done there, and finishes at most one rank per game event (`RenownMasteryRankCounts` in `renown/class_mastery.inc`). Ranks struck out of order before this rule are kept and skipped, never paid twice.
- **Final reward.** Rank V grants the `title-<class>-master` and `nameplate-<class>-master` cosmetics and all nine grant `title-grand-mercenary` and `nameplate-grand-mercenary` (earn rules in `cosmetics-earned.ts`; a merc who was a Master before the nameplates gets theirs on the next sync). The sync puts each on when its slot is empty and names the title it put on in `masteryWorn` (`apps/server/src/mastery-reward.ts`); the game server shows it in chat. The Loadout mastery panel and the Contracts mastery board show it with a link to the Locker.
- **Targets.** They come from play data: what a merc does in an hour on the class (#216, December 2026, public API). Ranks I to V ask for about 1, 3, 6, 12 and 24 more hours, and Rank V is 15 missions for every class.
- **Raising a target.** Never lower one. A rank done at an older target stays done: `renown_class_mastery` keeps struck ranks for good, the game server keeps its own done flag, and the sync accepts a finished mastery contract whose progress is below the target of today (`renown-sync-schema.ts`). Progress of the open rank counts on. `renown_mvm_contracts.seed.cfg` holds the targets too and must match `contract-seed.ts`.
- **Moving a building.** TF2 fires `player_builtobject` again when an Engineer redeploys a carried building. The game server drops that event (the building has `m_bCarryDeploy` set) for contracts and the buildings stat.
- **Sappers.** To TF2 a sapper is a building too: `player_builtobject` comes for each one a Spy puts on a robot, `object_destroyed` for one that is knocked off. The game server drops both for contracts and the buildings stats (`IsRenownSapperEvent`). Robots sapped is a stat of its own.
- `!mastery` lists the five contracts of the class the merc is playing. `GET /api/renown/class-mastery` and `/api/renown/class-mastery/player/{steamId}` answer the ranks, when each was struck and the titles; the signed-in portal answer carries the ranks as `classMastery`.

### Charged robot mastery

The three charged robot tiers are three more tracks of class mastery (`packages/game-data/src/charge-mastery.ts`): Overcharged (`overcharged`), Australium (`megacharged`) and Cursed (`chaos`). Contract ids are `class-mastery-<tier>-<rank>`, held keys `<tier>:<rank>`, and the store, order, XP and sync answer are the ones above. Differences:

- A step is `renown_robot_destroyed` with the filter `charge`, for any class.
- Rank V grants `title-<tier>-master` and no nameplate, and does not count for Grand Mercenary.
- **Targets.** Overcharged 60, 200, 400, 700, 1,400; Australium 10, 25, 50, 100, 200; Cursed 2, 7, 13, 25, 50. At wave 1, 11 in 100 Expedition robots are charged, and of those 85 in 100 are Overcharged, 12 Australium and 3 Cursed (`renown/charge.inc`). At that rate each Rank V takes about 15,000 robots, near 23 hours of Expeditions. Change the targets when those chances change.
- Only Expeditions charge robots. The site board and `!mastery` > Charged robots say so.
- The game server logs `Renown charge mastery: first <tier> robot of this map counted, ...` once per tier and map, and `Renown charge mastery: a merc reached <tier> Rank <n>, +<xp> XP` for each rank the API paid (`renown/class_mastery_charge.inc`).

### Weapon mastery goals

Weapon ranks (`packages/game-data/src/weapon-steps.ts`, `weapon-items.ts`) are read from lifetime counts, so the goals are totals: Ranks I to V stand at about 0.5, 1.5, 3, 6 and 12 hours with the weapon. A higher goal would take a rank back, so two things hold it (`weapon-kept.ts`):

- `keptRanks` in `renown_weapon_mastery`: the rank a merc had on each weapon under the goals from before (`weapon-goals-before.ts`, never change it). The API works it out on every read and puts it on record with the merc's first report after the change. A new merc gets `{}`.
- Every rank in `paid`.

The next rank then asks for the goal of today, with all counts kept. To raise goals again, the ranks under the goals of that day must be put on record the same way first.

## Class clears

A mission is worth playing once as every class. Each wave and the mission pay once more for each class a merc clears them as, and all nine classes on one mission pay a bonus. The rules are in `packages/game-data/src/class-clears.ts`, the store in `apps/server/src/class-clear-store.ts`.

- **What the game server reports.** The run report has `waveClasses` beside `wavesCompleted`. It holds the class each cleared wave was cleared as, in the same order, with `null` where it is not known. The game server records the class at the moment the wave is cleared and keeps it with the merc's waves when they leave and come back. A plugin from before sends none, and only the mission pays.
- **Pay.** A run report strikes the clears in `renown_class_clears`, one document per key (`<steamId>:<mission>:<class>`, `<steamId>:<mission>:w<wave>:<class>` or `<steamId>:<mission>:roster`), so a repeat or a second game server strikes nothing. The merc's waiting clears are added up into one payout of at most 5,000 XP, of kind `class` in the sync answer's `contractXp`, so a run's clears take one slot and one line of chat ("Class clear: Medic on Doe's Drill: mission, 8 waves"). What does not fit goes with the next sync.
- **Site.** The mission sheet on the Contracts tab shows the nine classes, the waves each has cleared, the classes that completed the mission and the XP the mission still has. `GET /api/renown/class-clears` (signed in) and `/api/renown/class-clears/player/{steamId}` answer `{ missions: [{ missionId, classes, waves, roster }], steamId, xp }`.

## Daily orders and weekly operations

The rotating contracts at the top of the site's Contracts tab and the in-game Contracts menu. The rules are in `packages/game-data/src/contract-rotation.ts` (the site holds the same copy); the API keeps each merc's progress, rerolls and pay in `apps/server/src/contract-rotation-store.ts`.

- **Picks by date.** Three daily orders, new at 00:00 UTC, and five to seven weekly operations, new on Tuesday 00:00 UTC. A random number seeded with the UTC day (or the Tuesday the week starts) picks them, so every game server, the API and the site show the same board with no database. A contract id carries everything needed to build it again: `daily-2026-11-30-giants`, or `daily-2026-11-30-r1-tanks` after a reroll.
- **Progress from syncs.** The API counts what a merc's synced stats (robots, giants, tanks, Sentry Busters, bomb resets, waves, missions, credits, revives, healing, damage, assists) grew by since that game server's last counted sync. An order for one map or one mission only counts when both syncs were there. The first sync from a game server only sets the mark. A sync counts only when it moves the mark on from the sequence it read, so a resent, stale or doubled sync counts nothing. Growth is put in the period running when the sync arrives, so the game server syncs every merc once more 10 seconds before 00:00 UTC (`sync_day_end.inc`). Nothing new is tracked in the plugin, so every game server counts the merc's own board, rerolls included.
- **Pay, once.** Each order pays XP and Australium bars (1 bar a daily order, 3 bars a weekly operation); finishing all of the week's operations earns the weekly star (5,000 XP and 9 bars). The pay goes the [contract XP](#contract-xp) way: one payout per merc, contract and period in `renown_contract_payouts`, handed in `contractXp` to the game server whose sync finished it, which pays the XP. Rotation payouts carry `kind` (`daily`, `weekly` or `star`) and `bars`; a plugin from before reads them as any contract. The bars go straight to the merc's wallet, keyed `order:<contract id>:<period>` in the bar ledger (`renown_bar_ledger`).
- **Rerolls.** A merc gets one free reroll a day for a daily order. Contract Rerolls from the daily duty star days (`rerolls` on the duty card) give more, and one swaps a daily order or a weekly operation. The free one is spent first. Each slot can be rerolled once a period, a finished contract cannot be rerolled, and the new contract starts at zero. Sending the same reroll again answers the same swap and spends nothing.

| Route | Answer |
| --- | --- |
| `GET /api/renown/contracts/rotation` | `{ daily: { contracts, resetsAt, rerollsLeft, freeReroll, rerollItems }, weekly: { contracts, resetsAt, bonus: { completed, reward } } }`. Anyone may read it; a guest gets no progress, `rerollsLeft` 0 and no `freeReroll` or `rerollItems`. A contract is `{ id, title, description, statKey, goal, progress, reward: { xp, bars }, mapId?, missionId?, completedAt? }`. |
| `POST /api/renown/contracts/reroll` | `{ contractId }` from the site, signed in with Steam. Answers `{ contract, rerollsLeft }`; 409 when the contract is finished, was rerolled already, belongs to an ended period, or no reroll is left; 404 when it is not on the merc's board. |
| `POST /api/renown/contracts/track` | `{ contractId, tracked }` from the site, signed in with Steam. Tracks an open contract (3 at most) or stops. Answers `{ tracked: [contract id] }`; 409 when it is finished or 3 are tracked, 404 when it is not on the merc's board. |

The sync answer carries `rotation`, the merc's board for the game server: `{ daily: { contracts, resetsAt }, weekly: { contracts, resetsAt, star: { done, xp, bars } } }` with `resetsAt` in Unix seconds and each contract as `{ id, title, description, progress, goal, done, tracked, xp, bars }`. The plugin (`contract_rotation.inc`) shows Daily orders and Weekly operations sections at the top of the `!renown` Contracts menu, says in chat when an order, an operation or the weekly star is complete, and tells everybody at 00:00 UTC (and Tuesday) that new orders are posted. Rerolls are made on the site.

## Progress and rewards

Progress clamps at the target and completion is written once. Contracts can award profile cosmetics, badges, titles, Australium bars, and other non-combat unlocks. Contracts are the main source of bars, the currency for the Mann Co. Catalog; a browser request or a random bot drop cannot forge it.

Bars from play are credited by the API on every sync (cosmetics-bars.ts creditSyncBars, called from routes/game-server-sync.ts): each cleared wave (up to 10 a run), finished contracts at their bar rate, a 5-star clear, every 10 season levels and banked extraction hauls. Each credit has its own ledger key, so a resent sync pays nothing twice. The sync answer's `barsEarned` is the total this sync paid.

Each game server keeps its own counts (the plugin's SQLite) and reports them, one `renown_server_progress` row per server and merc. The site shows, per contract, the best count in the newest period across those rows (contract-share.ts bestServerContracts). The sync answer's `contractShare` lists the counts the merc's other servers are ahead on in the same period; the plugin raises its own count to that number plus what the merc earned there since joining (contracts_share.inc), never re-paying a reward. A server's own row is never shared back to it.

Mastery definitions name both class and weapon, such as "Soldier / Buff Banner" or "Spy / Knife," and add a bonus-XP payout. Expedition team definitions can protect an extra-health Engineer, count melee eliminations, count taunts, and replace the protected bot after a death. The profile unlock system can use contract completion to unlock stat displays, badges, titles, and banners.

## Live 2x events

A 2x event is a server event, not a hidden contract multiplier. Admins can
scope it to a map, mode, or server and set its start and end time. The server
attaches the event ID to affected credit pickups and run records. The portal,
MOTD, chat, and HUD announce the active scope so a player can choose the right
server.

The weekly 100,000-XP bonus bank remains a separate progression rule. The
server records both the live event and weekly-bank usage when they overlap, so
the effective XP award can be audited without trusting a browser request.
