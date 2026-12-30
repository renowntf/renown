# Collector's Book: internal notes

Moved out of the player guide (docs.renown.tf) on 7 Dec 2026. Not built into the site.

## Chapters today

These are built and read real data. 87 items in all.

| Chapter | Sets | Items | Counts as collected when |
| --- | --- | ---: | --- |
| Medals | Season medals, Season grades | 22 | The season contract is finished; the season level is reached (1, 26, 51, 76) |
| Spells | Spell tokens, Weapon imprints | 17 | The spell token is on your profile; the imprint is bought with Australium bars |
| Tokens | Class tokens, Weapon tokens | 48 | You hold at least one right now |

## Chapters not printed yet

Their tabs are in the binder already, as blank dividers marked "Coming later in Season 0". Each opens when its items reach the game.

| Chapter | What goes in it |
| --- | --- |
| Hats | Every hat in the Mann Co. Catalog, by class |
| Paints | Every paint can |
| Unusuals | Every unusual effect, each with the feat that earns it |
| Map stamps | The Stamp Book: one stamp for every community map (see Map stamps and creators) |

Titles, avatar frames, profile effects, nameplates, poses and models get chapters the same way when they ship.

## Seals and Collector's quality

Not built. It waits for Australium bars and the cosmetics system.

TF2's Collector's quality marks an item made by someone who gathered a great many of it. In Renown it comes from the book: **filling a chapter earns a Collector's item**, with its name in Collector's red `#AA0000`.

| Seal | Reward |
| --- | --- |
| Medals | **Decorated** title, 18 bars, and a Collector's copy of the Season finisher medal |
| Spells | **Spellbinder** title, 18 bars |
| Tokens | **Quartermaster** title, 18 bars |
| Every chapter of a season | **Collector** title and the Collector's Book as a profile banner |

All earned, none bought, and none of it touches combat, as with every item in Renown.

When a season ends, its pages stay in the book. Items that can no longer be earned turn Vintage, and an empty mount from a past season is marked "Out of print".

## What the server needs

The site reads the book from what the portal already sends. Three gaps are server work:

1. **A found list.** Tokens are spent, so the Tokens page can only show what you hold today. The API should record the first time a player gets each item (item id and date) and keep it. Then a mount stays filled, and the info box can say "First found 3 Dec".
2. **Past seasons.** Smissmas stamps are kept: the API reads them from `renown_smissmas_rewards`. Season medals are kept too: the API reads them from `renown_bar_ledger`, where each season contract pays once a season under the key `contract:<id>:season-<number>` (`apps/server/src/season-medals.ts`). Map stamps are kept as well: the API sends every mission with a finished run in `renown_run_sessions` or a finished clear contract as `clearedMissions` (`apps/server/src/cleared-missions.ts`), because the clear contracts start over each season. Season grades are still read from this season's level.
3. **Seal rewards.** Paying a title, bars and a Collector's item when a chapter fills needs the bar balance and owned items from Cosmetics and items.

In game, the plugin can print one chat line when a mount fills: "New in your Collector's Book: Tank buster (No. 03)".

## Where the code is

- `apps/web/src/components/portal/collector-book.tsx` - the chapters and the book.
- `apps/web/src/components/portal/slot-tip.ts` - the item info box, shared with the backpack.
- `apps/web/src/styles/book.css` and its sections in `styles/book/` - the binder, the mounts and the Items switch.
