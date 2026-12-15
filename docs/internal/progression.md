# Progression and economy: internal notes

Moved out of the player guide (docs.renown.tf) on 7 Dec 2026. Not built into the site.

## Season schedule

Admin sets how seasons change, under Season, Schedule.

- **Manual**: the season, its dates and its end stay as saved until an admin changes them.
- **Automated (1 month each)**: the saved season is the first of a chain. A new season starts every calendar month on the same day of the month as the saved start date, at 00:00 UTC, and ends the day before the next one. A start day that a month does not have (the 31st in April) falls on that month's last day. Seasons are numbered on from the saved one and named after their month, with TF2's event names for October and December: "Season 4 · Smissmas 2026". Admin shows the season in force and the next three.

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

Expeditions keep their own stars, one per 10 waves of a merc's session, since an endless wave has no par. Gauntlet stars go by depth: one per 5 waves the run cleared, at most 5. Invasion, where the mercs are the robots, keeps fixed wave times (5 stars in 2:00, 4 in 2:30, 3 in 3:00, 2 in 3:45). The pars are estimates from the popfiles, not measured play; run rows keep every wave's time, so the numbers can be tuned against real clears.

There are no ducks for players any more: the plugin's `ducksEarned` stat and run field still count stars under their old name, so stored data stays valid. Stars pay XP, and every XP (credits, a teammate's 10% share, stars, coins, contracts) goes through `GrantRenownXp`, which fills career, season and the season pass at once.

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
- **Squad Banner.** Planted on the site (`POST /api/renown/daily-duty/banner`), it waits for the merc's next mission on any Renown server. Then everybody in that mission earns +10% XP until it ends, and the game says who planted it. One banner flies per mission (`renown_squad_banners`, keyed by server and run): a squadmate's stays planted for their next one. A merc holds at most 3 and plants one at a time.
- **API.** `GET /api/renown/daily-duty` answers the signed-in merc's card; `POST /api/renown/daily-duty` punches today (Renown's own site only) and answers the card. Both need Steam linked, since rewards are paid to the Steam account. Without Steam the answer is 409 and the site hides the card.
- **Storage.** `renown_daily_duty`, one document per merc (by Steam id). The day's XP is a grant in `renown_xp_grants`, like cake, and counts in the merc's season and career level at once. Bars, the title and the nameplate go to `renown_reward_grants`; bars are kind `"bars"`, the amount in the `bars` field. The sync answer's `dailyDuty` carries `boostUntil`, `punched` and `banner`.
- Earned only, never sold, and nothing touches combat. The rules are in `packages/game-data/src/daily-duty.ts`, the same file as the site's card; the waitlist drive (`recruitment.ts`) used the card before opening day.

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
