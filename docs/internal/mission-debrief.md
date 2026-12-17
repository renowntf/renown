# Mission debrief: internal notes

Moved out of the player guide (docs.renown.tf) on 7 Dec 2026. Not built into the site.

## Mission debrief

When a run ends, the game opens the run report in the in-game browser (`/match?runId=...`). With a debrief in the answer, that page plays the end screen. Without one, as from an older server, it shows the plain run report as before.

## The data

`GET /api/renown/match` adds `debrief` next to `run` and `stats`. The shape and its parser are `RunDebrief` and `parseRunDebrief` in `packages/game-data/src/debrief.ts`, with tests. The game server works the numbers out; the site only shows them.

```json
{
  "difficulty": "advanced",
  "firstClear": true,
  "completion": { "baseXp": 600, "multiplier": 2 },
  "goals": [
    { "id": "hold", "label": "Hold the line", "detail": "No robot carried the bomb past the second gate.", "met": true, "score": null }
  ],
  "pass": {
    "before": { "level": 31, "xp": 9800, "xpForLevel": 13500 },
    "after": { "level": 32, "xp": 1240, "xpForLevel": 13500 }
  },
  "squad": [
    {
      "playerId": "7656...",
      "displayName": "Example Merc",
      "avatarUrl": "https://avatars.steamstatic.com/...",
      "classId": "soldier",
      "you": true,
      "ribbon": "Tank buster",
      "xp": { "credits": 3150, "stars": 800, "completion": 1200, "contracts": 600, "haul": 0 },
      "drops": [
        { "kind": "token", "itemId": "token:class:freelance:soldier", "count": 3, "source": "run" },
        { "kind": "bars", "count": 6, "source": "completion" },
        { "kind": "spell", "itemId": "meteor_shower", "count": 1, "source": "goal", "goalId": "hold" }
      ]
    }
  ]
}
```

- `drops` open group by group (`run`, then `goal`, then `completion`), and in their order within a group. `kind` is `token` (a trade item id), `spell` (a spell id), `bars` (Australium bars) or `ducks`. A run saved before Renown had one currency may hold the old kind `shards`; `parseRunDebrief` reads it as `bars`, a fifth of the count rounded up (`shardsToBars`). `source` is `run`, `completion` or `goal`; a `goal` drop names its `goalId`.
- `xp.completion` is already multiplied. `completion` is null on a loss.
- `heads` (optional) lists the robot heads a merc picked up, as in [Robot heads](/docs/robot-heads).
- `you` marks the merc reading the report. The parser keeps only the first one marked.
- Limits: 10 mercs, 12 drops a merc, 5 goals. Anything the site cannot show (an unknown item, a zero count, an avatar that is not https) is dropped quietly.

Everything here is earned in game. None of it is sold.

## Try it

Run the mock API (`MOCK_SIGNED_IN=1 bun tools/dev-mock-api.ts`) and open:

- `/match?runId=example` - an Advanced first clear, six mercs, two objectives met.
- `/match?runId=example-loss` - a lost Expedition.
- `/match?runId=example-plain` - an older server's answer, so the plain report.

## Where the code is

- `packages/game-data/src/debrief.ts` - the shape, the parser, the sums.
- `apps/web/src/components/portal/run-debrief.tsx` - the end screen.
- `apps/web/src/components/portal/run-debrief-mannup.tsx` - the squad's loot, with one merc's side in `run-debrief-mannup-merc.tsx` and a crate slot in `run-debrief-mannup-slot.tsx`; `mannup-fx.ts` draws the crate bursts (each particle's look in `mannup-fx-draw.ts`); `run-debrief-looks.ts` says how rare each drop is (`rarityOf`) and how long it holds the reveal.
- `apps/web/src/styles/debrief.css` and its sections in `styles/debrief/` - its styles.
- `tools/dev-mock-debrief.ts` - the example runs.
