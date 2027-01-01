# Timed runs: internal notes

Moved out of the player guide (docs.renown.tf) on 7 Dec 2026. Not built into the site.

## Introduction

The rules live in `packages/game-data/src/timer.ts` (exported from `@renown/game-data`). The game server plugin, the API and the site all follow them, so a time means the same thing everywhere.

## Tracks

| Track | Id | Route |
| --- | --- | --- |
| Full mission | `mission` | The whole mission from wave 1 (the Missions playlist) |
| Blitz | `blitz` | The Blitz route, from its late start wave to the end |
| Elite Ops | `elite` | The whole mission under Elite Ops modifiers |

## Squad classes

| Class | Id | Mercs |
| --- | --- | --- |
| Any squad | `any` | Every run |
| Solo | `solo` | 1 |
| Duo | `duo` | 2 |
| 3-4 mercs | `small` | 3 or 4 |
| 5+ mercs | `full` | 5 to 10 |

## Limits a run must keep

The API refuses a run that breaks any of these, the way a timer server refuses a zone skip:

- The finish time must be within 5 minutes of the API's clock.

A mission outside the catalog (a custom population file) can still be timed. The API then cannot check its number of waves, but every other limit applies.

## Rank titles

| Title | Id | Who |
| --- | --- | --- |
| Collector's | `collectors` | The single top merc |
| Unusual | `unusual` | Top 1% |
| Strange | `strange` | Top 5% |
| Genuine | `genuine` | Top 15% |
| Vintage | `vintage` | Top 35% |
| Unique | `unique` | Top 70% |
| Normal | `normal` | Everyone else |

## In game

The game server plugin times runs in `renown/timer.inc`. It follows the rules above and never sends a run the API would refuse.

### The timer

- The timer starts when the route's first wave starts (wave 1, or the Blitz start wave) on a server running Missions, Blitz or Elite Ops. The track comes from the playlist. A server without a playlist, or one that could not reach the schedule, times the full mission. Expeditions are never timed.
- Times come from a high-resolution clock that is sampled only at splits, so they stay exact to the millisecond however long the server has been up.
- The run time is the winning try of every wave added up. A lost wave drops that try: the clock goes back to the last split and goes on when the wave starts again. The run counts its lost tries. A lost wave is told from a mission reset by the robots' round win (`teamplay_round_win`), which TF2 only sends for a real loss.
- The log shows it: `timer: wave 3 of mvm_decoy lost, 1 lost tries in this run`, and at the end `timer: mission ... cleared in 21:34.567, 7 waves, 1 lost tries`.
- A mission reset, a restart, a change of mission or mode, or a jump back to an earlier wave stops the timer. Everyone is told why, and that attempt is never sent.
- A cheat marks the run invalid (`renown/timer_invalid.inc`) and the timer goes on. The first reason stays: `cheats`, `speed`, `cash`, `skipped`, `god`, `noclip`, `teleport`, `respawn`, `spawned` or `command`, with the wave (0 before the first wave). The ids and labels are in `packages/game-data/src/timer-invalid.ts`, and titan.tf uses the same. A stock SourceMod command is seen through `OnLogAction`, which only fires when it really ran; a command of another plugin through a command listener that checks the caller's access and the arguments. `sm_aot_restart_wave` counts only when a wave is lost within a second of it. The mark clears when the run ends, at map end, and on a mission reset before a wave was won.
- The log shows it: `timer: run invalid, cash (sm_setcash), wave 3`.
- An invalid run pays no star XP, puts nobody on the season boards and sends no records.

### What mercs see

- **Clock.** Two lines in TF2's center hint box (`renown/timer_panel.inc`, texts in `timer_panel_text.inc`): the run time with the wave's own time behind it, over what goes on. `12:34.567 (+1:05.123)` over `[Wave 5]`, in a break the won waves over `[Setup]`, and for 12 seconds after a wave `[Wave 5 done, 0:04.250 faster]` or `[Wave 5 lost]`. The finish stays on. It is drawn every `renown_timer_rate` seconds, and its hint sound is stopped. Another hint keeps the box for 4 seconds.
- **Side panel.** The wave and the mission, each with the stars the clock still has and the last second it keeps them, the merc's best (PR) and the record (WR) with its holder. While a wave runs, both say what is left to beat them. A mission that does not count for the merc says `(unranked)`, one with a cheat `(invalid)`. In the setup before the first wave that is about the run to come: the mark of the run before a restart vote is not shown, a cheat used in that setup is. Star times come from `wave_pars.inc` (through `star_limits.inc`), bests and records from the compare endpoint (`timer_bests.inc`), also in the setup before the run.
- **One writer.** Every `KeyHintText` message replaces the whole panel, so only `renown/side_panel.inc` sends one. Announcements and team contract progress go through `ShowRenownSideNotice`, which puts them over the timer for 8 seconds, or alone when both do not fit in the 252 bytes a message can hold. The contracts a merc tracks (`contract_rotation_panel.inc`) stand under the timer, on every server and without a run too: name, objective and progress, or name and progress when there is less room. When even that does not fit, the timer and the contracts take turns of 8 seconds.
- **A wave without a timed run** (a mission entered in the middle) has a clock of its own that counts for nothing.
- The log shows it: `timer: wave 5 of mvm_decoy (...), center "..." to 3 players, side "..."` ten seconds into each wave, at its end and in a break, `timer: a star less at 2:01.004 of wave 5, side "..."`, and after a wave what drawing the clock cost.
- **Run start.** Each merc is told the record and their own best, from the compare endpoint.
- **Finish.** Everyone sees the run time against the record. When the API answers, a new all-time record, season record or squad size record is announced to everyone with a sound. Each merc gets their own line with their personal best, first clear or time against their best, and their rank on the board. A new personal best also gets a short line to everyone. A merc who joined late is told the time is not on their record.

### Commands

| Command | What it does |
| --- | --- |
| `!hud` or `!timer` | Shows or hides the clock in the center. The choice is kept in a client cookie |
| `!panel` | Shows or hides the side panel. The choice is kept in a client cookie |

The board commands read the board of the mission and track the server is running now, Any squad and all time. `!rank` opens My rank (`menu_rank.inc`): levels from the game, places from `/api/renown/leaderboards`, and the records line from the player endpoint, which holds the merc's own ranking rows wherever they place.

### Server settings

| ConVar | Default | Meaning |
| --- | --- | --- |
| `renown_timer` | 1 | Time runs and send them to the records. Turning it off stops a live timer |
| `renown_timer_hud_default` | 1 | Whether the clock and the side panel show for mercs who have not chosen with `!hud` and `!panel` |
| `renown_timer_rate` | 0.1 | Seconds between two draws of the clock while a wave runs, 0.05 to 1 |

The plugin sends runs and reads the boards with the same base URL and sync token as the server sync. Without REST in Pawn, or without a sync token, the timer and its panels still run and the run time is printed, but nothing is saved and the record commands say that records need the web API.

## API

All times are milliseconds and all dates are ISO strings. A run id is the game server id and its own run id joined by a colon, for example `teufort-01:run-42`. A period is `all` for all time or a season id such as `season-0`. The current season is the one in the admin configuration.

The answers match the types in `timer.ts` exactly: `TimerSubmitAnswer`, `TimerCompare`, `TimerIndex`, `TimerBoard`, `TimerFeedEntry`, `TimerRanking`, `TimerPlayer` and `TimerRunDetail`.

### Submit a run (game server)

`POST /api/renown/timer/runs`

Needs the sync token as `Authorization: Bearer <token>` and a server id on the allow-list, the same as the sync endpoint. The body is JSON, at most 32 KB, and must match `TimedRunSubmission` with no extra fields:

| Field | Meaning |
| --- | --- |
| `serverId` | The game server id (lowercase letters, digits, `_` and `-`) |
| `runId` | The run id on that server |
| `missionId` | The population file name, with every character outside a-z, 0-9, `_` and `-` turned into `-` |
| `mapId` | The map |
| `track` | `mission`, `blitz` or `elite` |
| `startWave` | 1, or the Blitz start wave |
| `durationMs` | The run time: won waves only |
| `lostTries` | Optional. Lost waves the squad played again, 0 to 999. Their time is not in `durationMs` |
| `splitsMs` | The run time at each wave cleared, one per wave; the last one is `durationMs` |
| `finishedAt` | When the last wave was cleared |
| `invalid` | Optional. `{ reason, wave }` for a run that does not count. The limit of 15 seconds a wave does not hold for it, so skipped waves fit |
| `fiveStarSeconds` | Optional. The five-star time of the route, for the [Elite XP](./progression.md#elite-xp). The API uses its own when that is shorter |
| `squad` | The mercs in the server at the end, each with `steamId` (17 digits), `displayName`, `className` (or null) and `fromStart`. `afk` is optional, see below |

AFK time: `afk` is `{ counts, of, seconds, waves }`, in seconds of the fight, sent only for a merc who was AFK. `counts` is false when they were AFK for more than the server's share of the run (`renown_afk_share`, half unless it is changed): they stay in the squad, marked AFK, and the time is not theirs. `waves` lists each wave they were AFK in as `{ counts, of, seconds, wave }`. The run report of a sync has the same `afk` field. A run without it shows nothing.

Answers:

- `201` with a `TimerSubmitAnswer` for a new run.
- `202` with the same answer for a run id that was already stored. Nothing changes, so a game server may safely send a run again. A run that was stored but not judged, because the first try stopped half way, is judged now and gets its places.
- `400` for a run that breaks the limits above, with the reason as `error`.
- `403` for an unknown server, `409` for a finish time outside the clock window, `415` for a body that is not JSON, `503` without the sync token.

A run faster than five stars also answers `eliteXp`: `fiveStarSeconds`, `secondsSaved`, `xp` for each merc, and the `steamIds` who get it.

An invalid run answers with the `invalid` it was stored with and no `outcomes`: it writes no personal best and no feed entry.

The answer, a `TimerSubmitAnswer`, has `accepted`, `runId` (the public run id) and `outcomes`, which hold one entry for every merc who played from the start, on every board the run counts on (Any squad and the size class), for all time and for the current season. Each outcome has:

| Field | Meaning |
| --- | --- |
| `steamId`, `category`, `period` | Which merc and which board |
| `firstClear` | The merc's first time on this board |
| `improvedPersonalBest` | The run beat the merc's personal best |
| `personalBestGainMs` | By how much, or null |
| `record` | The run beat the board's record, or the board was empty |
| `recordGainMs` | By how much, or null when the board was empty |
| `place` | The merc's place on the board after the run, from their personal best |
| `finishers` | Mercs with a time on the board |

A stored run with no `outcomes` was not judged. Every minute the API judges the ones older than five minutes, the oldest first and at most 50 (`timer-late-runs.ts`). Such a run is judged against the runs that finished before it, so its gains and records are those of its own day. Judging a run twice writes the same, also on two servers at once.

A new record also goes on the records feed: kind `record` for an all-time record (including the first clear of an empty board), and `season-record` for a season record that is not also the all-time record.

### Live splits for a game server

`GET /api/renown/timer/compare?missionId=&track=&steamIds=a,b,c`

Public. Takes up to 10 Steam IDs. Answers a `TimerCompare` for the Any squad board: the all-time `record` and the `seasonRecord` (each with the squad's names as `displayName`, `splitsMs` and `timeMs`, or null), the all-time `waveRecords` (each with `displayName`, `segmentMs` and `wave`, the wave's number in the mission, kept for a minute), and for each merc their `personalBestMs`, `personalBestSplitsMs`, `bestSegmentsMs` (their fastest time of each wave of the route), `place` and `seasonBestMs`. The game server calls this when a run starts, to show the merc how far ahead or behind they are at each wave, and for the side panel when a merc joins or a run was saved.

### Records index

`GET /api/renown/timer`

Answers a `TimerIndex` with the current `seasonId` and `missions`, which lists every board with runs on any track, plus every mission switched on in the catalog with an empty Full mission board, so the page can show it waiting for a first clear. Each entry has `missionId`, `title` (the mission name from the catalog, or its id), `mapId`, `track`, `waves`, `finishers`, the all-time `record` and the `seasonRecord` as board rows, and `you` (the signed-in merc's place and time, or null).

### Board

`GET /api/renown/timer/board?missionId=&track=&category=any&period=all&offset=0&limit=50`

A `TimerBoard`. `limit` is at most 100. `rows` are runs, each once, in board order, with `place`, `timeMs`, `gapMs` (behind the top time), `points`, `splitsMs`, `finishedAt`, `runId`, `lostTries` and the whole `squad` (late joiners marked with `fromStart` false). `total` is the number of runs for paging, `finishers` the number of mercs with a time, and `you` the signed-in merc's own best run wherever it places.

### Recent records

`GET /api/renown/timer/recent?limit=20`

`{ entries }`, the newest records first, at most 50. Each `TimerFeedEntry` has `kind`, `missionId`, `title`, `track`, `category`, `runId`, `timeMs`, `gainMs` (how much faster than the time it replaced, or null), `finishedAt` and the `squad`.

### Ranking

`GET /api/renown/timer/ranking?period=all&offset=0&limit=50`

A `TimerRanking` for all time or one season: `ranked` (mercs with points), `rows` and `you`. Each row has `place`, `steamId`, `displayName`, `points`, `records` (personal bests that hold the top place), `runs` (boards with a time) and `tierId`.

### Player

`GET /api/renown/timer/players/:steamId`

Answers a `TimerPlayer` with `displayName`, the all-time `ranking` row, the `seasonRanking` row, and every all-time personal best (Any squad and size classes), each with `place`, `finishers`, `points`, `seasonBestMs`, `splitsMs` and `bestSegmentsMs`. Answers `404` for a merc with no timed runs.

### Run

`GET /api/renown/timer/runs/:runId?category=any`

Answers a `TimerRunDetail` with the run, its `splitsMs`, `lostTries`, `squad`, `startWave`, `seasonId`, the board's all-time `record` row to compare splits against, and the run's `place` on that board. `place` is null when the run is no longer anyone's personal best there. `category` picks the board, Any squad by default. Answers `404` for an unknown run.

A run that paid Elite XP has `eliteXp` (`fiveStarSeconds`, `secondsSaved` and `xp` for each merc).

An invalid run has `invalid` (`reason` and `wave`), no `place` and no `eliteXp`.

### Invalid runs

`GET /api/renown/timer/invalid?missionId=&track=&category=any&period=all`

A `TimerInvalidRuns`: the newest 50 runs of that board that do not count, each with its `invalid`, and the `total`.

### Mark a run (staff)

`POST /api/renown/timer/runs/:runId/validity` with `{ "reason": "...", "valid": false }`

For staff with the moderation area. `false` marks the run invalid with the reason `staff`, `true` makes it count again, also when the game server marked it. The personal bests of its mercs are worked out again from the runs that count, its feed entries go or come back, and the change is written to `renown_timer_mod_log` with who and why. It shows in the staff log. Saying the same thing twice changes nothing and logs nothing.

### Caching

The public reads answer with a short shared cache (15 seconds, then stale while it refreshes). When a signed-in merc asks, the answer holds their own `you` row, so it is private and never stored. The comparison for game servers caches for 5 seconds. Submitting a run is never cached.

## Storage

| Collection | Holds |
| --- | --- |
| `renown_timed_runs` | One document per run, keyed by the public run id, with its splits, lost tries (left out when none), squad, season, the outcomes it answered, and `invalid` when it does not count |
| `renown_timer_pbs` | One document per merc, board and period: the run id, time, splits and finish of the merc's best, and their best segments |
| `renown_timer_feed` | The records feed |
| `renown_timer_mod_log` | Runs staff marked invalid or valid: when, who, which run and why |

A personal best is only ever written with a guard that the stored time is slower, so two runs written at once can never let the slower one win. The API creates the indexes for the boards in the background when it starts.
