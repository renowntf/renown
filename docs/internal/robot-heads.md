# Robot heads: internal notes

Moved out of the player guide (docs.renown.tf) on 7 Dec 2026. Not built into the site.

### Kinds, caps and the sack

- **A kind of head** is one robot in the Collector's Book. A Crit Soldier's head is not a Soldier's, and a Giant Rapid Fire Soldier's is not a Giant Soldier's. That makes 77 kinds in the stock missions, every Book robot but the Tank: 5 bosses, 30 giants, 41 robots and the Sentry Buster. A giant the mission leaves unnamed is the Book's giant of its class (`giant-soldier`). A Workshop robot that is not in the Book is its own kind, named from its robot name, with its size's cap.

## On the debrief

After the squad loot, the debrief shows a **Head count**: your heads tip out of the sack and the count ticks up. Each head shows how many you picked up and, when its kind was already full, "Stack full, melted" or "2 melted". Under it, how many went to the backpack and the bars the rest melted down for, with a link that opens the backpack on its heads. Beside it, every merc's count as a bar; the one with the most wears **Head hunter**. A run where nobody picked up a head shows no Head count. A run report without the full debrief (the API keeps no XP or loot) still ends with the Head count.

## In the backpack

Heads have no screen of their own. In the backpack (`/items`) a head is a normal item cell, like a token or a spell, the way TF2's backpack holds every kind of item in one grid.
- **The Heads filter** (`/items#heads`) is a plain filter of the same grid, like Badges, Spells and Tokens. Search works across heads too.

## The data

- **Rules:** `packages/game-data/src/robot-heads.ts`, with tests. `bankHeads(backpack, sack)` fills each kind up to its cap and melts the rest down for bars (`meltBars` per size); the server and the site use the same numbers.
- **Head ids:** a Book robot id (`giant-rapid-fire-soldier`), or `<robot>:<size>` (`crusher-of-teufort:giant`) for a Workshop robot not in the Book. `robotHeadId(robot, size)` turns the robot log id the plugin sends into the head id; the API uses it when it banks a sack. A robot only the AOT missions have keeps its `<robot>:<size>` id and shows the Book's name, class and picture. Until 31 Dec 2026 the plugin called an unnamed Heavy `heavyweapons`; `currentHeadId` reads those heads as Heavy heads, and both stacks add up.
- **Drop chance:** `headDropChance(size, charge)` gives the chance for a size and a charge class. The second roll is `headChance` on each class in `robot-charge.ts`; the plugin mirrors it in `g_RenownTierHeadChance` (`common.inc`), and the plugin tests check every size and class against game-data.
- **Plugin:** rolls the drop when a robot dies (`headDropChance`, with the robot's charge class), spawns the head prop for `HEAD_PICKUP_SECONDS` (60), counts the sack by robot log id and size (a Steel Gauntlet and a Steel Gauntlet Pusher count as Giant, as in the Book), and sends the contract event `renown_head_collected` on each pick-up (filters `robot`, `robot_icon`, `giant`, `boss`, `head_size`, like `renown_robot_destroyed`).
- **Each merc's copy:** one prop per dropped head. The plugin keeps who took it (`g_HeadTaken`) and a SetTransmit hook stops sending the prop and its outline to those mercs. Both are hidden, because an outline sent to a client brings its parent prop along. The head is removed once no merc on the mercs' team can still take it (`IsRenownHeadWanted`) or its time runs out. A merc who leaves is forgotten, so the next player in that client slot sees every head. The admin command `sm_renown_heads` lists each head's copies taken.
- **MEDIC call** (`heads_reach.inc`): a listener on `voicemenu 0 0` finds the head a living merc looks at (`renown_heads_medic_range` 250 units from the eyes, `renown_heads_medic_aim` 0.94, no wall between), gives them their copy and blocks the shout. `renown_heads_medic 0` turns it off. The HUD line is `renown_heads_hud`. Log: `Renown heads: a merc collected a <robot> head (<size>) with a MEDIC call`.
- **Explosions:** the head prop takes no damage, and the push comes with the damage. Log, once per head: `Renown heads: an explosion hit a <robot> head and did not move it`.
- **Out of reach:** a head is checked once it rests, after `renown_heads_move_wait` (3 seconds) if it does not, and at once when it is outside the world. When no merc can stand within walk-over reach of it on the walk network, it moves to the nearest open nav place within `renown_heads_move_reach` (3000 units, 0 turns this off), else beside the nearest living merc, at most three times. A head that fell out of the world is held there with its physics off, because it would fall through the same floor again. The mercs' own spawn room counts as in reach. Log: `Renown heads: a <robot> head fell out of bounds` (or `lay out of reach`) `and was moved <n> units to where a merc can walk`. Test builds trace `head_stuck` when no place was found.
- **Leaving:** a merc who leaves banks the open sack under `<run>-left-<time>`. So do heads picked up after the run ended, when the merc leaves or the next run starts. In an Expedition that is the only time it banks while the run goes on (`RecordRenownLeavingExpeditionMerc`). Before 27 Dec 2026 an Expedition dropped the sack there, so its heads never reached the backpack.
- **Test:** `bun tools/plugin-test.ts --live heads` runs `sm_renown_test_heads` on a local TF2 server with two stand-in mercs: one copy each, hidden only from the taker, gone when both have it, kept for a dead merc, gone after 60 seconds, called with MEDIC, not moved by an explosion, brought back from out of bounds.
- **Sync:** when the run ends with the merc in it, the plugin closes the sack and sends it as `heads` with the merc's sync, `{ "runId": "mvm_decoy-1764670000", "sack": [{ "robot": "giant-rapid-fire-soldier", "size": "giant", "count": 2 }] }`, with every sync until the API answers `heads` with the same `runId`. Until then the sack is also a row of the plugin's SQLite table `head_sacks` (`heads_store.inc`), one per merc and run, dropped after 30 days: it goes out again when the merc is back after a leave or a map change, one sack per sync. A sync the API refuses with 400 leaves its sack out of the next ones until the merc's next join. Log: `Renown heads: the kept sack of run <run> goes to the API again`. The API banks a run's sack once per merc however often it comes (`head-backpack-store.ts`), pays the bars the spare heads melted down for into the wallet once, and keeps the result on the merc's row of the run.
- **Storage:** the API keeps each merc's heads as backpack stacks (`renown_head_backpacks`, one document per merc) and one receipt per merc and run (`renown_head_banks`). There is no separate rack or shelf: the site shows the stacks as backpack items.
- **Debrief:** each squad merc gets `heads`, a list of `{ "headId": "giant-soldier", "count": 2, "kept": 1 }`. `melted` is `count` minus `kept`. At most 64 entries. Older servers send none, and the section stays hidden.
- **Run report:** `GET /api/renown/match` answers `headCount`, `{ "squad": [{ "playerId", "displayName", "classId", "avatarUrl", "you", "heads" }] }`, built from what each merc banked (`match-heads.ts`), or null when nobody banked a head. The site reads it with `parseHeadCount` (`robot-head-count.ts`).
- **API:** `GET /api/renown/heads` answers the signed-in merc's heads:

```json
{
  "collected": 612,
  "meltedBars": 155,
  "stacks": [{ "headId": "soldier", "count": 40 }]
}
```

The site shows a stack that is past its kind's cap whole: the cap only melts new heads. The plugin is `renown/heads.inc`, `heads_sack.inc`, `heads_store.inc`, `heads_props.inc` and `heads_reach.inc`; the API is `apps/server/src/routes/heads.ts`, `head-sack.ts`, `head-backpack-store.ts` and `match-heads.ts`.

## Try it

Run the mock API (`MOCK_SIGNED_IN=1 bun tools/dev-mock-api.ts`) and open:

- `/match?runId=example` - the Head count, with a boss head (Sergeant Crits), giants and a melted Soldier head.
- `/match?runId=example-heads` - a run report with no debrief, as the API sends it, ending with the Head count.
- `/items#heads` - the backpack on its heads. `MOCK_HEADS=empty` gives a merc with no heads, `MOCK_HEADS=closed` the API down.

## Where the code is

- `packages/game-data/src/robot-heads.ts` - kinds, caps, banking, parsers. `robot-head-count.ts` - the run report's Head count.
- `apps/web/src/components/portal/run-debrief-heads.tsx` - the Head count.
- `apps/web/src/components/portal/items-backpack.ts` (`headItems`), `items-view.tsx` and `use-robot-heads.ts` - the heads in the backpack.
- `apps/web/src/app/match/page.tsx` - the Head count of a run report with no debrief.
- `apps/web/src/styles/heads.css` - the Head count. `styles/views/backpack.css` - the head cells.
- `tools/dev-mock-heads.ts` - the example heads and sacks.
