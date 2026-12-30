# Daily duty: internal notes

Moved out of the player guide (docs.renown.tf) on 7 Dec 2026. Not built into the site.

Old frontmatter description: The Mann Co. punch card that brings mercs back every day, its streak rewards, Late Slips, and its API.

## Daily duty

The punch card from the waitlist drive stays after opening day as **daily duty**: one punch a day, a 30-day card, and star days that pay more. It is the reason to open Renown every day, even on a day with no time for a full mission.

Rules: `packages/game-data/src/daily-duty.ts` (imports nothing, shared by API and site). Tests: `packages/game-data/tests/daily-duty.test.ts`. The card is one component, `apps/web/src/components/punch-card.tsx`, used by the waitlist drive on `/enlist` and by daily duty in the portal. It tilts toward the pointer on hover, like Ryu's pass card.

## How a day is punched

- **In game:** clearing one wave on any Renown server punches the day by itself (`todayBy: "game"`).

## Rewards

| Day of card | Reward | Good for |
| --- | --- | --- |
| 14 | +1,000 XP and a Squad Banner | The whole squad earns +10% bars for one run |

The API tracks `rerolls` (Contract Rerolls held) and spends one when a merc swaps a daily order or a weekly operation (see [Daily orders and weekly operations](./contracts-rotation)). The Squad Banner is the useful item of the same name in the cosmetics catalog.

## Late Slips

A Late Slip saves the streak on a missed day. The API spends one by itself on the first missed day (`afterMissedDay`). A merc gets one on day 10 of every card and holds at most 2. With none, a missed day starts the streak over.

## API (to build)

| Route | Does |
| --- | --- |
| `GET /api/renown/daily-duty` | The merc's `DailyDuty` |
| `POST /api/renown/daily-duty` | Punches today if open, pays `dutyPunchXpWith(streak)` XP, the day's bars (`dutyDayBarsWith(streak)`: the punch's bar plus a bar star's, the same total the site prints), and any other star reward; answers with the new `DailyDuty`. A second punch the same day changes nothing |

Server sync from the plugin punches the day when a wave is cleared, with the same payout and `todayBy: "game"`. The day is the one the sync arrives in, so besides the regular sync every two minutes the plugin syncs every merc about 10 seconds before 00:00 UTC (`sync_day_end.inc`). Missed days are settled on the next read or punch, one `afterMissedDay` per missed day.

The waitlist drive's check-in (`/api/renown/enlistment/drive`) stays as it is until opening day; its streak can seed daily duty then.

## Site

- Preview: `MOCK_SIGNED_IN=1 MOCK_DUTY=open|done|new|closed bun tools/dev-mock-api.ts`.
