# Community goals: internal notes

Moved out of the player guide (docs.renown.tf) on 7 Dec 2026. Not built into the site.

The rules live in `packages/game-data/src/community-goals.ts`. The Smissmas 2026 bosses are in `community-goals-smissmas.ts`; every other season and week gets a boss from `community-goals-rotation.ts`. The API and the site keep identical copies of all three, so their numbers agree. Tests: `packages/game-data/tests/community-goals.test.ts`, `community-goals-rotation.test.ts` and `apps/server/src/community-goals-routes.test.ts`.

## Which bosses run

- **Admin first.** The admin config's `communityGoals` list replaces the defaults (the Smissmas 2026 bosses). Each goal is checked when it is saved: its shape, then `validateCommunityGoal` (phases in order, damage sources named, missions and robots that exist).
- **The rotation fills the rest.** Any stretch of time no goal covers gets a boss built for it, so there is always one season boss and one weekly boss. A rotation boss that starts after a listed goal ends starts when it ends (in January 2027, the season boss starts on 5 January, when Saint Nickel leaves).
- **Seasons** follow the season schedule. With an Automated schedule (or a Manual season with an end date) the season boss runs the season's dates. Otherwise a season is a calendar month, and Season 0 is August 2026.
- **The same every time.** Everything is drawn from the season number or the week's Tuesday, so the site with no API answer shows the same boss the API runs.

## The rotation

The tuning is at the top of `community-goals-rotation.ts` (`ROTATION_WEEKLY_CLEARS`, `ROTATION_SEASON_CLEARS`, `ROTATION_DAMAGE_PER_CLEAR`). A clear by each merc of a squad counts once for that merc.

## Damage

Each damage source names a counter and its damage per count. What counts:

| Counter | Where it comes from |
| --- | --- |
| `missionsCompleted`, `wavesCleared`, `robotsKilled`, `giantsKilled`, `tanksDestroyed`, `sentryBustersDestroyed`, `bombResets`, `revives`, `creditsCollected`, `headshots`, `backstabs`, `bossDamage`, `buildingsDestroyed` | The plugin's stats in each server sync |
| `dutyPunches` | A daily duty punch, from the site or from a cleared wave |
| `contractsCompleted` | A contract the sync pays: one of the game's own, a daily order or a weekly operation. The weekly star and contracts with no XP are not counted |

- **Only what is new.** A sync counts what grew since the last counted report from the same game server. A resent or stale sync is refused before it counts, and two syncs at once count once. A stat that went down was reset, so what it shows is new. One sync adds at most a few missions and waves (`SYNC_STAT_CAPS`), so a merc's first sync on a new server cannot dump a career into one hour.
- **Scoped.** Each count also goes in by mission (`stat@mvm_decoy_intermediate`), by playlist (`stat@expeditions`) and by the class played (`stat~demoman`), for featured missions, Expedition orders and the class weak point.
- **By the hour.** The API keeps one tally an hour for the community and one per merc. The hour running now counts at once.
- **Never in the way.** A failure to count never fails the sync.

## Rewards

- **XP** is granted through `renown_xp_grants`, in grants of at most 1,000 XP, and counts in the merc's season and career level at once.
- **Titles, banners and nameplates** go to the Locker through `renown_reward_grants` - Clockwork Crusher (weekly boss down), Gray Mann's Nemesis (season boss down), the Bar Heap banner (season overkill), the Most Wanted nameplate (season top 25), and the Smissmas ones (Naughty Listed, Home for Smissmas, Empty Sack, Lump of Coal and a title for each weekly boss).
- **Trophies** are kept on the merc's record (`renown_community_rewards`).

## API

| Route | What it does |
| --- | --- |
| `GET /api/renown/community-goals` | The season goal and the weekly goal: `{ goals: [{ definition, state, top, contributors, me }] }`. Anyone may read it; `me` (damage, rank, damage by source, this week's vote) is only there for a signed-in merc with Steam linked. A signed-in account without Steam also gets `needsSteam: true` beside `goals`. |
| `POST /api/renown/community-goals/:id/vote` | `{ optionId }` - a vote for one of this week's two options, while voting is open. Signed in with Steam, from the site. One vote per merc and week; voting again while it is open changes it. Answers the goal as one entry of the GET. |
