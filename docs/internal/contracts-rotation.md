# Daily orders and weekly operations: internal notes

Moved out of the player guide (docs.renown.tf) on 7 Dec 2026. Not built into the site.

Old frontmatter description: The rotating daily and weekly contracts on the Contracts tab, the API that serves them, rerolls, resets, and how to preview it with the mock API.

## Daily orders and weekly operations

The rules every part shares (the contract pools, the picks, the pay and the resets) live in `packages/game-data/src/contract-rotation.ts` and the files it names. The API keeps each merc's board, progress, rerolls and pay (`apps/server/src/contract-rotation-store.ts`, routes in `apps/server/src/routes/contract-rotation.ts`). The site reads it with the parser in `apps/web/src/components/contract-rotation.ts`.

## What the player sees

The site asks for the rotation once when the portal opens, again every minute while the page is in view, and a few seconds after each reset.

## How game syncs count

Each sync counts what the merc's stats grew by since the last sync from the same game server (`contract-rotation-sync.ts`). An order on one map counts that growth only when both syncs came from the map. An order on one mission also needs the earlier sync to be from that mission, or from the map before the mission started. So the plugin syncs every merc once as a run's first wave starts, before the run is reported, and a merc who joins later as they spawn (`SyncRenownRunStart` in `renown/sync.inc`).

## Rerolls

- Each **Contract Reroll** held gives one more (Mann Co. Catalog, 3 bars; and day 5 of every daily duty card, see Daily duty). The free reroll is spent first.
- A **weekly operation** can be rerolled once a week. It always takes a Contract Reroll, never the free one, so its button is on only while `rerollItems` is above 0.

## Pay

**1 Australium bar** per daily order and **3 bars** per weekly operation. Each contract's XP comes from its template in `contract-rotation-pools.ts` - 500 to 900 XP a daily order, 2,500 to 4,000 XP an operation. The weekly star pays 5,000 XP and 9 bars. The owner tunes these in `packages/game-data/src/contract-rotation.ts`; the site shows whatever the API sends.

## API

### `GET /api/renown/contracts/rotation`

Public. Signed in, it carries the merc's progress and rerolls; signed out, the same contracts with `progress: 0` and `rerollsLeft: 0`.

```json
{
  "daily": {
    "resetsAt": "2026-11-30T00:00:00.000Z",
    "rerollsLeft": 2,
    "freeReroll": true,
    "rerollItems": 1,
    "contracts": [
      {
        "id": "daily-2026-11-29-giants",
        "title": "Giant problem",
        "description": "Destroy 3 giant robots.",
        "statKey": "giantsKilled",
        "goal": 3,
        "progress": 3,
        "reward": { "xp": 650, "bars": 1 },
        "completedAt": "2026-11-29T13:39:39.000Z"
      },
      {
        "id": "daily-2026-11-29-tanks",
        "title": "Tank buster",
        "description": "Help destroy 2 tanks on BigRock.",
        "statKey": "tanksDestroyed",
        "goal": 2,
        "progress": 1,
        "mapId": "mvm_bigrock",
        "reward": { "xp": 700, "bars": 1 }
      }
    ]
  },
  "weekly": {
    "resetsAt": "2026-12-01T00:00:00.000Z",
    "contracts": [
      {
        "id": "weekly-2026-11-24-operation",
        "title": "Operation Empire Escalation",
        "description": "Complete Empire Escalation with your squad.",
        "statKey": "missionsCompleted",
        "goal": 1,
        "progress": 0,
        "mapId": "mvm_mannhattan",
        "missionId": "mvm_mannhattan_advanced1",
        "reward": { "xp": 4000, "bars": 3 }
      }
    ],
    "bonus": { "reward": { "xp": 5000, "bars": 9 }, "completed": false }
  }
}
```

| Field | Notes |
| --- | --- |
| `resetsAt` | ISO time of the next reset. Missing, unreadable or in the past, the site uses the rule: next 00:00 UTC (daily), next Tuesday 00:00 UTC (weekly). |
| `rerollsLeft` | Free reroll plus Contract Rerolls held. 0 when signed out. |
| `freeReroll`, `rerollItems` | Whether today's free reroll is unspent, and Contract Rerolls held. Sent signed in. With both, the site says "Free reroll ready · 1 Contract Reroll"; without, "2 rerolls left". |
| `finished` | Contracts the merc has finished, all time: the rows of `renown_contract_payouts` for the merc, the weekly star left out. Sent signed in. The ConTracker is plated by it (contracker-tier.ts); without it the device stays Gravel and shows no count. |
| `id` | Unique and stable for the day (the site keys cards and detects completions by it). |
| `statKey` | A `StatKey` from game-data. The site does not use it for display. |
| `goal`, `progress` | Whole numbers. The site caps progress at the goal and drops a contract with no `id`, `title` or a goal below 1. |
| `mapId`, `missionId` | Optional. A map id (`mvm_bigrock`) and a population file id from the mission catalog (`mvm_mannhattan_advanced1`). The site shows the mission's name and map, or the map label. |
| `reward.bars` | Australium bars, a whole number. Shown as the bar icon and the number. |
| `completedAt` | Optional ISO time. An order is done when this is set or `progress >= goal`. |
| `tracked` | `true` on a contract the merc tracks. Left out otherwise, and for a guest. |
| `bonus.completed` | The weekly star is earned. |

The parser also reads a few other names for the same fields (`resetAt`, `rerolls`, `orders`, `target`, `bonusXp`, `map`, `mission`, `completed: true`), and shows at most 5 daily and 10 weekly contracts.

### `POST /api/renown/contracts/reroll`

Signed in. Body: `{ "contractId": "daily-2026-11-29-tanks" }`.

Answer: `{ "contract": { ...the new contract }, "rerollsLeft": 1 }`. A bare contract is read too; the site then counts one reroll fewer itself. The same reroll sent again answers the same swap and spends nothing.

| Status | When | Site shows |
| --- | --- | --- |
| 200 | Swapped | The new card, the paper sound |
| 400 | No `contractId` | The `error` text |
| 401 | Not signed in | "Sign in again to reroll." |
| 404 | Not a daily order or weekly operation, or not on the merc's board | The `error` text |
| 409 | Its day or week has ended, it was rerolled already, it is complete, no reroll is left, or the account has no Steam sign-in | The `error` text, for example "No rerolls left today. Daily duty star days give Contract Rerolls." |

Errors as `{ "error": "Short sentence for the player." }` (under 160 characters); the site shows it in a toast.

### `POST /api/renown/contracts/track`

Signed in with Steam. Body: `{ "contractId": "daily-2026-11-29-tanks", "tracked": true }`; `false` stops tracking it. Answer: `{ "tracked": ["daily-2026-11-29-tanks"] }`, every contract tracked now. Sent again it changes nothing.

A merc tracks at most 3 open contracts (`CONTRACT_TRACK_MAX`), one document per merc in `renown_tracked_contracts`. Each write drops the ones that are finished, rerolled or from an ended day or week. 404: not on the merc's board. 409: finished, 3 tracked already, or no Steam account. The sync answer carries `tracked` on each contract for the game's side panel. On the site: the Track button on each open card, and the drawer's Tracked filter in the address (`?tracked=1#drawer`).

### An API without the rotation

`404` on the GET: the Daily orders section shows "Daily orders are not posted yet", the weekly section stays hidden, and the tab has no tally. Daily duty and every other section work as before. A refused or unreadable answer shows "Could not load today's orders" with a Try again button; a good answer already on screen stays there.

## Where the code is

| Part | File |
| --- | --- |
| Parser, types, reset rule, bar and countdown helpers | `apps/web/src/components/contract-rotation.ts` |
| Fetching, polling, reroll (one store shared by the board and the tab badge) | `apps/web/src/components/use-contract-rotation.ts` |
| Board and tab tally | `apps/web/src/components/portal/contract-rotation-board.tsx` |
| Styles | `apps/web/src/styles/rotation.css` (sections in `styles/rotation/`) |
| Mock endpoints (example data) | `tools/dev-mock-rotation.ts`, plugged into `tools/dev-mock-api.ts` |

## Preview with the mock API

The mock picks the orders with a random number seeded by the UTC date, so they change at 00:00 UTC and stay put all day; operations are seeded by the week (from Tuesday). Signed in (`MOCK_SIGNED_IN=1`), the example merc has one order done, one half done, a free reroll and one Contract Reroll, and two operations done.

| `MOCK_ROTATION` | Does |
| --- | --- |
| `open` (default) | As above |
| `live` | The half-done order moves on with every request, so it stamps COMPLETE after a few minutes |
| `spent` | No rerolls left |
| `done` | Every order and operation done, weekly star earned |
| `closed` | 404, as an API from before the rotation |

## Open questions for Engineering

1. Pool and goals: which stats and maps rotate, and whether a squad shares orders.
2. Answered: a reroll also covers weekly operations, for a Contract Reroll only (see Rerolls).
3. Is the old contract's progress dropped on reroll (the site assumes yes and warns)?
4. XP per order and the weekly star's pay.
5. Does progress count in every mode (Missions, Blitz, Expeditions) or only some?
