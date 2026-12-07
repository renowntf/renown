# Season pass: internal notes

Moved out of the player guide (docs.renown.tf) on 7 Dec 2026. Not built into the site.

Every season is one calendar month (the season schedule: `season-N`, labelled "Season 4 · Smissmas 2026"). Each season has a **season pass**: fifty levels, a free reward on every level, a milestone every ten levels and a headline reward at level 50. The pass level is the season level, so there is no second currency and nothing to buy.

Content and rules: `packages/game-data/src/season-pass.ts`. Tests: `packages/game-data/tests/season-pass.test.ts`. Screen: `apps/web/src/components/portal/season-pass-sheet.tsx` (opened from the masthead button, the Play card, and the `/pass` page). Reading the API: `apps/web/src/components/season-pass-view.ts` and `use-season-pass.ts`. Example server: `tools/dev-mock-season-pass.ts`.

## Themes

The season's theme picks the pass, in the same order the site picks its dress: the theme Admin pinned, else the event the season is named for, else the month it starts in.

Smissmas Spirit is the same item the Gift-wrapped Smissmas contract pays (`smissmas-paint-spirit`), so it has two roads, not two copies. A merc who already owns it gets nothing new from it; the server decides whether to pay metal instead.

## The fifty levels

The premium column has one item every five levels: banners, nameplates, frames and emotes, ending in a profile effect at level 50.

Every season gets its own reward ids (`season-4-free-10-banner-sleigh-tracks`), so claims never carry over. The catalog item is shared (`pass-smissmas-banner-sleigh-tracks`) and stamped with the season it was earned in. **Season items turn Vintage after their season**; metal and rerolls do not age.

### Pace

Level 50 is 48,750 season XP on the Casual curve. A merc in a full squad gets about 2,000 to 2,500 XP a mission at 1x, about twice that while the weekly 2x bank runs, and 1,500 to 2,200 for each season contract. Casual play, taken as two evenings a week with two missions each, is about 17 missions a month, which reaches level 50 with the 2x bank or a few contracts. `DEFAULT_SEASON.passLevels` stays 100: it is the season level cap the server and Admin use (172,000 XP, more than a month of casual play), and the pass ignores levels above 50. If Engineering wants the masthead to say "of 50", set `passLevels` to 50 with the server schema and its tests.

## The money rule

- **Premium column:** only art drawn for Renown: banners, nameplates, frames, profile effects and emotes. Never a TF2-asset kind, never metal, rerolls, XP or anything for combat. The tests check this for every theme.
- Nothing sells the premium column: Renown Plus is not on sale, so the site shows the column as a preview.

`premiumColumn` (game-data `DEFAULT_BATTLE_PASS_SETTINGS`, or the API's answer):

| Value | The site shows |
| --- | --- |
| `hidden` | No premium column at all |
| `preview` (default) | The column greyed, with "Comes with Renown Plus, not on sale yet" |
| `on` | The live column; a merc with Plus claims it |

## API

All for the signed-in merc. The API holds the level, the claims and the payouts; the site only asks. Routes: `apps/server/src/routes/season-pass.ts`, store: `apps/server/src/season-pass-store.ts`. The API keeps the premium column closed today: it answers `premium: false` and refuses every premium claim.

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
  "premiumColumn": "preview"
}
```

| Field | Meaning |
| --- | --- |
| `seasonId` | The season in force, as the schedule names it. The site builds the pass from it. |
| `theme` | `foundry`, `scream-fortress`, `smissmas` or `summer`. Optional: without it the site works it out from the season. |
| `level` | 1 to 50: the season level, capped at 50. |
| `xp` | The merc's season XP total. |
| `xpToNext` | XP still needed for the next level; 0 at level 50. |
| `claimed` | Reward ids claimed this season. |
| `premium` | True when the merc has the premium column. Always false today, as the column is closed. |
| `premiumColumn` | Optional; overrides the site's default setting. |

Signed out: 401. From an API without the pass (404) the site shows the pass with claims kept on the page as a preview.

### `POST /api/renown/season-pass/claim`

Body `{ "rewardId": "season-4-free-15-contract-reroll" }`. Answers the whole state above, so the screen redraws from it.

| Answer | When |
| --- | --- |
| 200 | Claimed, or claimed before (claiming twice is harmless). |
| 400 | No such reward this season. |
| 403 | A premium reward: the premium column is not open. |
| 409 | The merc's level is below the reward's, or the account has no Steam sign-in. |

On a claim the server pays the reward: the cosmetic (stamped with the season), the metal in Scrap, or the Contract Rerolls. It checks the reward against `passForSeason` of the season in force, never against anything the browser sends besides the id.

### Example server

`MOCK_SIGNED_IN=1 bun tools/dev-mock-api.ts` answers as an example merc at level 17 of the current season with levels 1 to 14 claimed. `MOCK_PASS=plus` turns on Plus and the premium column; `MOCK_PASS=closed` answers 404.
