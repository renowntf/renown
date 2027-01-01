# Prestige, class levels and weapon levels: internal notes

Moved out of the player guide (docs.renown.tf) on 7 Dec 2026. Not built into the site.

The rules are in `packages/game-data/src/levels.ts` (the numbers and milestones) and `levels-answer.ts` (the API answer and the site's reader), the same file in the API and site worktrees. Every number is an admin tunable: Admin, Tunables, Progression, "Prestige, season stars, class and weapon levels".

## One level from every source

XP from every Renown server and from the site (daily duty, community goals, birthday cake, recruitment drive) adds up to one career level and one season level, and site XP counts at once. A merc who has never played has both levels from site XP alone. A new season resets season XP only.

Each game server keeps its own count per merc, and the site adds them up (`apps/server/src/progress-reads.ts`). Site XP is a grant (`renown_xp_grants`, or `renown_recruit_payouts` for the drive). It is added apart (`site-xp.ts`) until a game server has taken it into its own count and reported that count, so it is never missing and never counted twice. Every sync answer carries `xpShare`, what the merc has on the other game servers, for the level this one shows (`xp-share.ts`).

## Career prestige

Each prestige pays its title ("Prestige III", a Locker title that also shows in game chat when equipped), the tier's Casual badge shell on the site (the TF2 Wiki art in `CASUAL_BADGE_ASSETS`) and 10 Australium bars. After tier 8 the rank keeps counting; the merc stays Prestige VII.

## Season stars

Season level stops at 100, but season XP no longer does. The game server keeps the season XP it always kept, capped at level 100 (172,000 XP), and counts what comes after in a second number, the season overtime (cookie `renown_season_overtime_xp`). Every 10,000 XP of overtime is one season star, with no cap.

## Game server and API

The plugin (`renown/levels.inc`) keeps one cookie per class for class XP and one for seconds played, added where all XP and play time are already counted, and the season overtime cookie. Each sync reports them as optional fields; an older plugin leaves them out and syncs as before:

```json
{
  "classXp": { "pyro": 12500, "medic": 300 },
  "classSeconds": { "pyro": 5400, "medic": 120 },
  "seasonOvertimeXp": 23000
}
```

The API keeps the values per merc and game server in `renown_levels` and adds the servers up: each one counts only what the merc earned on it, so nothing is counted twice. Season XP past level 100 that only all servers and the site together have counts as overtime too. From the synced career XP, overtime, class XP and the stored weapon counts it works out the milestones reached, and pays each once: the key goes into the merc's `paid` list in the same write that hands it out (`prestige:<n>`, `star:<season>:<n>`, `class:<class>:<level>`, `weapon-top:<weapon>`). Rewards are only struck on syncs from a plugin that reports class XP, so an older plugin never hears of a reward it cannot announce.

- The milestones go back in the sync answer under `levels`, at most eight a sync, each with its `bars`. The game server says them in chat: a prestige to the whole server, stars, class milestones and weapon level 30 to the merc. Prestige pays 10 bars, a season star 3, class levels 10, 25 and 50 pay 5, 10 and 20 (`LEVEL_DEFAULTS`).
- Bars and Locker items are reward grants (`renown_reward_grants`, kind `"bars"` with the amount in `bars`), like daily duty and community goals: bars are credited to the merc's balance, titles and banners appear in the Locker.

Reads:

- `GET /api/renown/levels` - the signed-in merc.
- `GET /api/renown/levels/player/:steamId` - any merc, public.

Both answer prestige (prestige, tier, rank, career XP, title), the season (overtime XP, stars, XP toward the next star, season title, season number), the nine classes (level, XP into the level, XP to the next, total XP, seconds played, stats, and the weapons with any count: level, ring, counts, Strange rank) and the titles paid.

## Leaderboards

Class and weapon levels have their own boards, as scopes of the usual `GET /api/renown/leaderboards`. The rules are in `packages/game-data/src/level-boards.ts`; the API reads them from `renown_levels`, `renown_weapon_mastery` and `renown_class_mastery` (`apps/server/src/level-boards-store.ts`).

| Scope | Query | Ranks by |
| --- | --- | --- |
| `class` | `scope=class&class=pyro` | Class level, then class XP |
| `classes` | `scope=classes` | All nine class levels added up (a class never played counts as level 1), then all class XP |
| `weapon` | `scope=weapon&weapon=flame-thrower` | Weapon level, then weapon XP |
| `quartermaster` | `scope=quartermaster&class=pyro` | The levels of that class's weapons added up (only weapons with XP), then their XP |

`class` is one of the nine class ids, `weapon` a weapon id from the weapon mastery list. A missing or unknown one answers 400 "Invalid leaderboard query". The other scopes ignore both.

The page's address names the open board: `/records?view=leaderboards&board=class&class=pyro` for a level board, `&board=career` (or `mission`, `wave`) for the other leaderboards, and nothing for Season. A refresh, Back and a picked region keep it.

The answer is the usual `{ entries, scope }`, plus `class` or `weapon` when asked, at most 50 entries. A merc with no XP on the board is not on it. Each entry has `rank`, `displayName`, `steamId`, `unit` ("level", or "levels" on the boards that add up), `value` (the level or the sum) and `xp` (the XP that breaks a tie). Class boards add `masteryRank` (class mastery rank, 0 to 5) and `seconds` played as the class. Weapon boards add `strange` (the Strange rank name), `mainCount` and `mainCounter` (the weapon's Strange count, kills for most, or healing for a Medi Gun). Ties after XP go by Steam ID, so the order never jumps.

Names are the merc's Steam profile name, or "Steam" and the last six digits of the Steam ID when Steam has none. The answer is public and cached for 30 seconds. While the database is down a board answers empty.
