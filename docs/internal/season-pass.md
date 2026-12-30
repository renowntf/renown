# Season pass: internal notes

Moved out of the player guide (docs.renown.tf) on 7 Dec 2026. Not built into the site.

Every season is one calendar month (the season schedule: `season-N`, labelled "Season 4 · Smissmas 2026"). Each season has a **season pass**: as many levels as the season config's `passLevels` (Admin sets it, at most `MAX_PASS_LEVELS`; read it with `passLevelsOf`), a free reward on every level, a milestone every ten levels and a headline reward on the last level. The pass level is the season level, so there is no second currency and nothing to buy. No page, doc or email types the length: the site reads it from the season the API serves, the `/pass` description and share card read it per request (`apps/web/src/app/pass/pass-meta.ts`), and the player guide says it without a number, as it is built ahead of time and Admin can change the length any day. `apps/web/src/components/season-pass-copy.test.ts` fails on the old fixed length anywhere in those sources.

Content and rules: `packages/game-data/src/season-pass.ts`. Tests: `packages/game-data/tests/season-pass.test.ts`. Screen: `apps/web/src/components/portal/season-pass-sheet.tsx` (opened from the masthead button, the Play card, and the `/pass` page). Reading the API: `apps/web/src/components/season-pass-view.ts` and `use-season-pass.ts`. Example server: `tools/dev-mock-season-pass.ts`.

## Themes

The season's theme picks the pass, in the same order the site picks its dress: the theme Admin pinned, else the event the season is named for, else the month it starts in.

Smissmas Spirit is the same item the Gift-wrapped Smissmas contract pays (`smissmas-paint-spirit`), so it has two roads, not two copies. A merc who already owns it gets nothing new from it; the server decides whether to pay bars instead.

## The levels

Each theme lists its items for levels 1 to 50; the levels after 50 pay Australium bars and Contract Rerolls, and the last level holds the headline reward. The premium column has one item every five levels up to 50: banners, nameplates, frames and emotes, ending in a profile effect.

Every season gets its own reward ids (`season-4-free-10-banner-sleigh-tracks`), so claims never carry over. The catalog item is shared (`pass-smissmas-banner-sleigh-tracks`) and stamped with the season it was earned in. **Season items turn Vintage after their season**; bars and rerolls do not age.

### Pace

Level 50 is 48,750 season XP on the Casual curve. A merc in a full squad gets about 2,000 to 2,500 XP a mission at 1x, about twice that while the weekly 2x bank runs, and 1,500 to 2,200 for each season contract. Casual play, taken as two evenings a week with two missions each, is about 17 missions a month. The levels after 50 are for the most active mercs.

XP for play (kills, assists and time, see [XP for play](./progression.md#xp-for-play)) adds to that. An estimate for the middle one of the 139 missions the wave pars know: 509 robots and a par of 19 minutes for a squad of six.

| Part of a mission | XP a merc, at 1x |
| --- | --- |
| Time, 25 to 35 minutes with breaks and lost tries | 425 to 595 |
| Robots, about 85 kills and 40 assists | 34 |
| Giants, about 4 kills and 4 assists | 72 |
| **Together** | **about 530 to 700** |

| 17 missions | Before | With XP for play |
| --- | --- | --- |
| XP a mission, at 1x | 2,000 to 2,500 | 2,500 to 3,200 |
| XP a month, at 1x | 34,000 to 42,500 | 43,000 to 54,000 |
| Pass level, at 1x alone | 38 to 45 | 45 to 54 |

So the pass goes about a quarter faster, and a casual merc is at about level 50 without the 2x bank or a contract. Elite XP adds at most 500 a run, only for squads faster than five stars. Time alone is 1,020 XP an hour, or 204 while AFK, so level 50 is 48 hours of time XP. Credits stay the main source of XP in a mission. The numbers of giants and minutes are estimates: check them against the `play xp:` log lines after a week, and tune the rates in Admin.

## The money rule

- **Premium column:** only art drawn for Renown: banners, nameplates, frames, profile effects and emotes. Never a TF2-asset kind, never bars, rerolls, XP or anything for combat. The tests check this for every theme.
- Nothing sells the premium column. Renown Plus is not on sale, so by the placeholder rule nothing of it shows: no column, no label, no note, no count.

One switch decides: the season config's `premiumColumn` (`SeasonConfig.premiumColumn` in game-data, read with `premiumColumnOf`; Admin sets it on the season, the API serves it with the season to every visitor and in the pass answer to the signed-in merc).

| Value | The site shows |
| --- | --- |
| `hidden` (default, also when absent) | No premium column and no word of Plus |
| `on` | The live column; a merc with Plus claims it |

There is no greyed or "not on sale" column: that note was a placeholder and went on 9 Dec 2026. A saved `preview` (the old greyed setting) reads as `hidden`.

The same switch keeps Plus out of every answer: while it is `hidden`, the public snapshot's reward track (`seasonPassRewards`, `shownSeasonPassRewards` in game-data) carries no premium item, the Locker catalog (`GET /api/renown/cosmetics`, `shownCosmeticCatalog` in game-data) drops every item earned only from a premium column, and the store's Renown Pass offer does not list the premium track.

## API

All for the signed-in merc. The API holds the level, the claims and the payouts; the site only asks. Routes: `apps/server/src/routes/season-pass.ts`, store: `apps/server/src/season-pass-store.ts`. The API answers the season's `premiumColumn`, answers `premium: false` (nobody can have Plus) and refuses every premium claim, whatever the switch says.

### `GET /api/renown/season-pass`

```json
{
  "seasonId": "season-4",
  "theme": "smissmas",
  "level": 17,
  "xp": 12430,
  "xpToNext": 320,
  "claimed": ["season-4-free-1-metal-1", "season-4-free-2-stamp-sleigh-bell"],
  "premium": false,
  "premiumColumn": "hidden"
}
```

| Field | Meaning |
| --- | --- |
| `seasonId` | The season in force, as the schedule names it. The site builds the pass from it. |
| `theme` | `foundry`, `scream-fortress`, `smissmas` or `summer`. Optional: without it the site works it out from the season. |
| `level` | The season level, capped at the pass's last level. |
| `xp` | The merc's season XP total. |
| `xpToNext` | XP still needed for the next level; 0 at the last level. |
| `claimed` | Reward ids claimed this season. |
| `premium` | True when the merc has the premium column. Always false today, as the column is closed. |
| `premiumColumn` | The season's switch, as above. |

Signed out: 401. On any other answer that is no pass state the site says the pass did not load, offers Try again, and takes no claims (`MOCK_PASS=closed` shows it).

### `POST /api/renown/season-pass/claim`

Body `{ "rewardId": "season-4-free-15-contract-reroll" }`. Answers the whole state above, so the screen redraws from it.

| Answer | When |
| --- | --- |
| 200 | Claimed, or claimed before (claiming twice is harmless). |
| 400 | No such reward this season. |
| 403 | A premium reward: the premium column is not open. |
| 409 | The merc's level is below the reward's, the daily duty pocket has no room for a Contract Reroll, or the account has no Steam sign-in. |

On a claim the server pays the reward: the cosmetic (stamped with the season), the Australium bars, or the Contract Rerolls. It checks the reward against `passForSeason` of the season in force, never against anything the browser sends besides the id. A reroll that does not fit in the pocket is refused before the claim is written, so it can be claimed later. "Claim all" goes on past such a reward and names it.

### Example server

`MOCK_SIGNED_IN=1 bun tools/dev-mock-api.ts` answers as an example merc at level 17 of the current season with levels 1 to 14 claimed. The premium column is the season's (hidden); `MOCK_PASS=preview` answers it greyed, `MOCK_PASS=plus` turns on Plus and the premium column, and `MOCK_PASS=closed` answers 404.
