# Progression and economy: internal notes

Moved out of the player guide (docs.renown.tf) on 7 Dec 2026. Not built into the site.

## Season schedule

Admin sets how seasons change, under Season, Schedule.

- **Manual**: the season, its dates and its end stay as saved until an admin changes them.
- **Automated**: the saved season is the first of a chain. With an end date of its own ("First season ends") it runs to that date, and the next season starts the day after. Without one it is as long as the others. A new season then starts every calendar month on the same day of the month, at 00:00 UTC, and ends the day before the next one. The tunables "Months a season runs" and "Day of the month a season starts" change both. A start day that a month does not have (the 31st in April) falls on that month's last day. Seasons are numbered on from the saved one and named after their month, with TF2's event names for October and December: "Season 4 · Smissmas 2026". Admin shows the season in force, the date and day the next ones start, and the next three.

The season in force goes to the site (portal snapshot) and to game servers (`GET /api/renown/server-config`, field `season.number`). A new number starts the season over everywhere:

- The plugin keeps the season number each merc's season XP belongs to (cookie `renown_season_number`). When the number changes, season XP and season support XP go to 0 and the merc is told in chat. Season contracts start over, because their period is the season number.
- Until the API names the season, the plugin leaves season XP and season contracts as stored, so a server without the API counts one season, as before.
- Each sync carries `seasonNumber`. The API keeps it on the merc's progress row and the season leaderboard row. The site shows season XP and the season pass level only from the season in force (a merc with no XP yet this season is at level 1), and the season board lists only this season's rows. Rows from before seasons were numbered count as Season 0.
- Season contract XP is paid once per merc, contract and season (`season-<number>` in `renown_contract_payouts`).

The rules are in `packages/game-data/src/season-schedule.ts`.

## Token-only combat economy

Drops use the seven supplied `robotarm_*_gem.mdl` workshop models as representative TF2-style token pickups: iron, bronze, silver, gold, platinum, donator rainbow, and donator. The server precaches them, selects a model from the token quality band, applies a bounded random `modelscale`, and tracks the drop entity server-side. Only its picker receives the token.

## Stars

**Star times.** Each wave has a par, estimated from the mission's own popfile by `tools/wave-pars.ts` (rules in game-data `wave-pars.ts`, the plugin's copy in `renown/wave_pars.inc`):

The squad is the mercs on RED averaged over the wave (1 to 10), so a smaller squad gets a longer par. The wave's enemy count is read at its start: more robots than the popfile names stretch the damage part. A popfile the tool never saw (a Workshop map) gets a par from that enemy count, fitted on every wave the tool read. A mission's stars compare its cleared waves' time, without the breaks between waves, with the sum of their pars.

**Star XP.** Each wave star pays `renown_star_wave_xp` (25) to every merc credited with the wave, and each mission star pays `renown_star_run_xp` (100) to every merc credited with the whole mission, with the usual XP boosts. Chat says what the clear earned and how fast the next star is: "Wave cleared in 2:41: 4 stars. 5 stars is 2:10 or less. +100 XP."

Expeditions keep their own stars, one per 10 waves of a merc's session, since an endless wave has no par. Gauntlet stars go by depth: one per 5 waves the run cleared, at most 5. The pars are estimates from the popfiles, not measured play; run rows keep every wave's time, so the numbers can be tuned against real clears.

There are no ducks for players any more: the plugin's `ducksEarned` stat and run field still count stars under their old name, so stored data stays valid. A won run's stars go only to the mercs who completed it (`RenownMercCompletedRun`), as its star XP does. Stars pay XP, and every XP (credits, kills, assists, time, a teammate's 10% share, stars, coins, contracts) goes through `GrantRenownXp`, which fills career, season and the season pass at once.

## XP for play

Kills, assists and time in a run pay XP in every mode (`renown/play_xp.inc`). Each number is a cvar and an Admin tunable (section "XP for play and Elite XP"; game-data `tunables-sections-play.ts`). A number that Admin set wins over the cfg file.

| What | Cvar | Tunable | Default |
| --- | --- | --- | --- |
| Robot kill | `renown_xp_robot_kill` | `playXp.robotKill` | 0.325 |
| Robot assist | `renown_xp_robot_assist` | `playXp.robotAssist` | 0.1625 |
| Giant kill | `renown_xp_giant_kill` | `playXp.giantKill` | 15 |
| Giant assist | `renown_xp_giant_assist` | `playXp.giantAssist` | 3 |
| Player kill | `renown_xp_player_kill` | `playXp.playerKill` | 30 |
| Player assist | `renown_xp_player_assist` | `playXp.playerAssist` | 15 |
| 5 minutes in a run | `renown_xp_time` | `playXp.time` | 85 |
| Share of the time XP while AFK, percent | `renown_xp_afk_share` | `playXp.afkShare` | 20 |

- **Fractions.** Each merc carries what is due. It is paid in lumps of 15 XP or more, so a giant kill pays at once and robots do not fill the hint. The rest is paid when the run ends or the merc leaves.
- **Boosts.** A lump goes through `AddPlayerXp` (`renown/progression.inc`), the one place that puts boosts on XP. It counts against the weekly 2x bank like credits do.
- **What counts.** Kills count only while a wave runs. A Dead Ringer feign, a teammate and a Tank pay nothing. AFK is no input for 30 seconds (`renown/wave_afk.inc`); an AFK player pays nothing for a kill on them. Bots earn nothing, and an enemy bot in a player's place pays the robot rate.
- **Log line**, for each merc as their run ends: `play xp: <SteamID64> got <n> XP before boosts (kills <n>, assists <n>, time <n>, AFK <n> s) on <map>`.

## Elite XP

A timed run that is faster than the five-star time pays 2 XP for each whole second saved, at most 500 a run, to each merc in from the start. The rule is in game-data `elite-xp.ts` and nowhere else; Admin sets both numbers (`playXp.elitePerSecond`, `playXp.eliteLimit`, at most 1000).

- **The five-star time** is the sum of the wave pars. The game server sends its own (`fiveStarSeconds`, from the squad of each wave). The API works it out from the mission's waves and the squad size too, and uses the shorter one, so a game server cannot raise the XP. A Workshop mission, or a plugin that does not send the field, pays none.
- **Only runs that count.** An invalid run pays none. A run that staff mark later keeps what it paid, and a run that staff clear later is not paid.
- **Paying.** The API stores the award on the run (`eliteXp`) and owes each merc a grant in `renown_xp_grants` (`elite-xp:<run>:<steamId>`), so a run that is sent twice pays once. It is paid with the next sync, with no boosts.
- **Where it shows.** Chat at the end of the mission, and the run's page.
- **Log lines.** Game server: `elite xp: <SteamID64> gets <n> XP for <n> s under the five-star time in run <run>`. API: `Elite XP: <SteamID64> gets <n> XP for <n> s under the five-star time of <n> s in run <run>`.
- **Deploy order.** The API goes live before the plugin: an older API refuses a run with `fiveStarSeconds`.

## Achievements

A new coin is announced in game chat with its XP, and `!achievements` opens renown.tf, where the merc's coins are. The full list and the goals are in `packages/game-data/src/achievements.ts`. How coins are struck and paid is under Achievements in [Telemetry and sync](/docs/telemetry-and-sync).

(The page had this section twice, word for word; the copy was dropped.)

## Collector level

- The API counts the Book from what game servers report and announces a new milestone once in the sync answer (`collector`); the game says it in chat, and a full Book is news for the whole server. `GET /api/renown/collector` and `/api/renown/collector/player/{steamId}` answer the level, the points per chapter and the titles.
- The rules are in `packages/game-data/src/collector-level.ts` and `collector-progress.ts`, the same as the site's Book.

## Years of Service

- Each badge pays 500 XP once. The first game server sync on or after the anniversary strikes it in `renown_service_badges` (one document per merc and year) and hands it to that server in the sync answer (`serviceBadges`). The plugin pays the XP, tells the merc, and tells the whole server "has served Renown for 2 years". A merc with several years on record when this ships gets each badge once.
- `GET /api/renown/service` (signed in) and `GET /api/renown/service/player/{steamId}` answer the first day, years, days to the next anniversary, the newest badge and every badge with the day it was earned. The public answer leaves out where the first day came from.
- A badge can go in the profile showcase as `service:<years>`; the API checks the years before saving it.
- Earned only, never sold, and it changes nothing in combat. The rules are in `packages/game-data/src/service-years.ts`.

## Daily duty

- **Missed days.** A Late Slip covers one missed day and the streak lives on; the API spends them by itself. More missed days than slips and the streak starts over, and the slips are kept. A merc holds at most 2 slips and 3 rerolls. The best streak is never lost.
- **Squad Banner.** Planted on the site (`POST /api/renown/daily-duty/banner`), it waits for the merc's next mission on any Renown server. Then everybody in that mission earns +10% XP until it ends, and the game says who planted it. One banner flies per mission: a squadmate's stays planted for their next one. A banner is spent only when the game server says it is up (`renown_squad_banners`, keyed by server, run and merc; headers in telemetry-and-sync.mdx). A merc holds at most 3 and plants one at a time.
- **API.** `GET /api/renown/daily-duty` answers the signed-in merc's card; `POST /api/renown/daily-duty` punches today (Renown's own site only) and answers the card. Both need Steam linked, since rewards are paid to the Steam account. Without Steam the answer is 409 and the site hides the card.
- **Storage.** `renown_daily_duty`, one document per merc (by Steam id). The day's XP is a grant in `renown_xp_grants`, like cake, and counts in the merc's season and career level at once. Bars, the title and the nameplate go to `renown_reward_grants`; bars are kind `"bars"`, the amount in the `bars` field. The sync answer's `dailyDuty` carries `boostUntil`, `punched` and `banner`.
- Earned only, never sold, and nothing touches combat. The rules are in `packages/game-data/src/daily-duty.ts`, the same file as the site's card; the waitlist drive (`recruitment.ts`) used the card before opening day.

## Daily honours

- **What.** Four region Warlords (most scoreboard points on that region's servers) and seven daily honours: Scrap King (robots), Giant Killer (giants), Tank Breaker (Tanks), Guardian Angel (healing), Moneybags (credits), Last Mann Standing (most waves in one Expedition) and Most Gifted (birthday gifts given). The rules are in `packages/game-data/src/honors.ts`, the store in `apps/server/src/honors-store.ts`.
- **When.** A UTC day is settled 10 minutes after it ends, by the first game server sync or `GET /api/renown/honors` after that. There is no timer. The day's holders are one document in `renown_honor_days` with the day as its `_id`, written once, so a second run or a restart changes nothing. After an outage at most the last 7 days are settled, oldest first.
- **Enough mercs.** A day with fewer than 6 mercs names nobody; a Warlord needs 6 in the region. A Warlord nobody could beat stays for up to 7 days. A tie goes to the holder, then to who got there first.
- **Region.** It comes from the `location` in the server's heartbeat (cvar `renown_server_location`), else from its `honorRegion` (cvar `renown_honor_region`: `eu-central`, `us-east`, `us-west` or `ap-southeast`), which the queue and the ping limits never read. Runs on a server with neither count for the daily honours only.
- **XP.** +5% on credit XP for a daily honour, +10% for a Warlord, at most 15% per merc. All numbers are in Admin, "Daily honours". The API sends the finished percent and the title in the sync answer (`honors`: `{ percent, title }`, null when it could not read them). `renown/honors.inc` pays it, for ten minutes after the last answer, never over `renown_honor_boost_max`.
- **Logs.** The API logs `Renown honours for <day>: ...` once per day, the game server `honors: <steamId> is <title>, +<n>% XP` when a holder gets the bonus.
- **Title.** `GetRenownHonorTitle` in `honors.inc` is the one place that says which title a merc wears. In chat it goes before the title from the Locker.

## Season pass

Every season has a battle pass: as many levels as the season config's `passLevels` (Admin sets it), a free reward on every level, a milestone every ten levels and a headline reward on the last level. The content and the rules are in `packages/game-data/src/season-pass.ts`, the same file as the site's (keep the two copies byte-identical, with `smissmas.ts` which it reads).

- **Level.** The pass level is the merc's season XP on the TF2 Casual curve, capped at the pass's last level (level 50 is 48,750 XP): the season XP of every game server for the season in force, added up, plus the XP from the site that no server holds yet. There is no pass currency. Season XP from another season does not count.
- **Season and theme.** The season is the one in force (`resolveSeason`; in automated mode a new one every calendar month), and its pass is `passForSeason` of it. The theme follows the season's name, then its month: Scream Fortress in October, Smissmas in December, Summer from June to August, the Foundry otherwise. So the pass changes by itself when the month turns, and every season has its own reward ids (`season-4-free-10-smissmas-hat-santa-2026`): claims never carry over.
- **Each pass, free column.** 1 Australium bar on levels x1 and x7, 2 on x4 and x8, 3 on 5, 25 and 45, 9 on every tenth level (84 bars in all up to level 50), a Contract Reroll on 15 and 35, five Collector's stamps, five titles, five emotes, two killstreak sheens, a noisemaker, a nameplate, a pose, and on 10 to 40 a banner, a TF2 hat, a frame and a TF2 paint. The levels after 50 pay bars and Contract Rerolls, and the last level holds the headline items:

| Pass | Hat | Headline (last level) |
| --- | --- | --- |
| The Foundry | Mann Co. Cap (20) | Assembly Line profile effect, Gear Train frame, "Foreman of the Foundry" title |
| Scream Fortress | Ghastly Gibus (20) | Scream Fortress Fog profile effect, Jack-o'-Lantern frame, Ectoplasm name paint |
| Smissmas | Santa Hat 2026 (10) | Tinsel and Holly frame, Smissmas Spirit name paint, Smissmas Snow profile effect |
| Summer | Towering Pillar of Hats (20) | Summer Fireworks profile effect, Life Ring frame, "Sun's Out, Guns Out" title |

- **Claiming.** Each reward up to the merc's level can be claimed once, on the site. `renown_season_pass_claims` keeps one document per merc and reward, keyed `steamId:rewardId`, with a unique index on `steamId` and `rewardId`; a second claim answers the same state and pays nothing.
- **Payouts**, each keyed `season-pass:<rewardId>` so a retry never pays twice: bars go to the bar ledger (`creditBars`, `renown_bar_ledger`); a Contract Reroll goes to the daily duty pocket (at most 3 held); every item goes to `renown_reward_grants` (`source: "season-pass"`, with its season), and items with a Locker slot (hats, titles, paints, banners, frames, nameplates, noisemakers, poses, profile effects) are added to the merc's wallet. The pass has no XP rewards.
- **Vintage.** Season items are stamped with their season (the Smissmas pass is Genuine, Scream Fortress Haunted). Once the season is over they show as Vintage. Bars and rerolls do not age.
- **Free column only.** The premium column (Renown Plus) is the season config's `premiumColumn` switch, hidden unless Admin sets it; a premium reward is refused (403) either way, and nothing is for sale.
- **API.** `GET /api/renown/season-pass` answers `{ seasonId, theme, level, xp, xpToNext, claimed, premium, premiumColumn, items }` for the signed-in merc (`items` - every pass item claimed, any season, with its quality now). `POST /api/renown/season-pass/claim` with `{ rewardId }` (Renown's own site only) answers the same state: 400 no such reward this season, 403 premium, 409 level too low or no Steam linked. Signed out: 401. An account without Steam sees level 1.
- **In game.** When a sync raises the merc's pass level, the sync answer's `seasonPass` carries `{ level, waiting }` (rewards not claimed yet), once per level (`renown_season_pass_levels`). The plugin (`renown/season_pass.inc`) says in chat that a reward is waiting on renown.tf.

## Earned, not bought

If Renown ever sells anything for money, it can only be Renown's own original work, never a Valve asset. Nothing is on sale today, and no paid products exist.

The active seasonal announcement and character art are date-driven in UTC. Foundry uses the MvM Heavy menu art; Halloween swaps to the zombie Heavy, summer to the Scout, and Smissmas to the Krampus menu character. The SourceMod plugin announces the same seasonal rules through `game_text_tf` and `KeyHintText`.
