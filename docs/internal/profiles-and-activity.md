# Profiles and activity: internal notes

Moved out of the player guide (docs.renown.tf) on 7 Dec 2026. Not built into the site.

Every Renown player has a profile backed by their Steam-linked Better Auth account. The profile is a compact field record: a live playing indicator, current server/map/Mission status, selectable badges, and a small number of meaningful stats. Public pages use Mission everywhere, including a player's history and records.

## Profile slots

- Up to **6 stats** stand in the profile hero, in the merc's own order (see below).
- Up to **5 badge slots** can be reordered independently.
- A display can be locked behind a contract, career threshold, or stat milestone. Locked displays show their requirement and cannot be saved into the active layout.
- The server owns unlocks. The browser only requests a reorder of already-unlocked IDs.

The profile can show damage, healing, robots, giants, boss damage, revives, best Expedition wave, time played, credits secured, and Missions cleared. Time and wave values are stored as career stats, not inferred from page visits.

### Stats in the profile hero

A merc picks up to six stats and their order: with **Edit stats** on their own profile, or on Records > Achievements. Every stat of the catalog (`packages/game-data/src/mvm-stats.ts`) can be picked, plus the ranks, the best mission time, the records held and the personal bests. The rules are in `packages/game-data/src/profile-stats.ts`.

- Only the keys are saved: `POST /api/renown/profile` with `statDisplays`. Anyone can read them at `GET /api/renown/profile/player/:steamId`. The numbers always come from the live stats.
- With nothing picked, a default set shows, without the stats that are still 0. A picked rank or time that the merc does not have yet gives no tile.
- A key that no longer exists falls away when it is read. No saved profile is changed for it.

### The Renown ID card

Every player has a number, given out in the order of first sign-in (the account's `createdAt`, then its id). The card shows it in gold up to #100, in silver up to #1000 and in steel after. It opens from the chip on the profile, and the profile's share picture is the same card.

- The numbers live in their own collection, `renown_member_numbers`: one row per account, unique per account and per number (`apps/server/src/member-number-store.ts`). No account is changed.
- The server gives numbers to new accounts every 10 minutes, and at once when somebody opens a card that has none yet. Two rounds at the same time, or a round that runs again, never give a second number.
- Seed, demo and bot accounts get none. The row of a deleted account stays, so that its number is never used again.
- `GET /api/renown/member-card/:steamId` answers the card, with `number: null` for a player without one.

## Stars and match records

Every completed Mission stores a clear rating from one to five stars, plus a star
rating for each wave. The post-match result surface displays those ratings beside
the clear time, wave reached, credit XP, and ducks earned. The live match MOTD
also shows the player's recorded operation totals, while Intel keeps the
authoritative career stat totals. Empty records stay empty; the portal does not
invent a ranking for new players.

## Live activity

The portal reads a short-lived activity window from server heartbeats. For each active server it can show:

| Field | Meaning |
| --- | --- |
| Online indicator | The player's last signed SourceMod snapshot is recent. |
| Server and map | The current Renown server and TF2 map. |
| Mission/status | The active Mission, Expedition wave, or AOT breach state. |
| Slots | Current mercs versus the configured 10-player MvM cap. |
| Join game | A Steam connect handoff when the operator has configured a public game address. |
| Live event | The active 2x event scope and remaining time, when the player's server is inside it. |

The activity endpoint intentionally expires stale rows. A player who disconnects does not remain “playing” forever because an old snapshot exists.

## Run records and leaderboards

The profile history keeps one record for each completed or abandoned run. It
includes the players who joined, server, map, public mode, Mission ID when
applicable, waves reached, start and end time, duration, outcome, and the live
2x event ID when one was active. Wave records let a player see who reached a
specific wave and how long the group had been in the run. A completed Mission
record includes the full eight-wave result and clear time.

Renown keeps separate scopes:

- **Expedition wave records:** highest wave reached on a map, with the run time and players.
- **Mission records:** fastest completed eight-wave route, plus the map, players, and clear time.
- **Season:** current season pass level (the pass is as long as the season config's `passLevels`).
- **Career:** permanent career level.

Run records are written to the server's SQLite `leaderboard_runs` table and mirrored to MongoDB through the signed sync pipeline. The website shows an empty state until real server records populate a board.

## TF2 loadout

The Loadout screen dresses the 3D merc in what the player has equipped in TF2 itself.

| Route | Who | Answer |
| --- | --- | --- |
| `GET /api/renown/loadout/me` | Signed in with a linked Steam ID (401 for guests, 409 without Steam) | The merc's own loadout, `private, no-store` |
| `GET /api/renown/loadout/player/:steamId` | Anyone, for a Renown merc (404 otherwise) | What the backpack shows publicly, `public, max-age=60` |

The answer is the `TfLoadout` of game-data `tf-loadout.ts` (`classes`, `fetchedAt`, `private`), plus `source` (`"steam"` or `"game"`) and `lastRun` (the last run's upgrades per class).

- **Steam first.** The API reads `IEconItems_440/GetPlayerItems` with `STEAM_API_KEY` and keeps only equipped items: defindex, quality, paint, unusual effect, killstreak and sheen, Australium, style, custom name and Strange counters. Festive items are their own defindex. A read is kept in memory for 10 minutes and never stored.
- **Refresh.** `?refresh=1` reads Steam again, at most once a minute per merc; inside that minute it answers the kept read. A burst of requests shares one Steam call.
- **Private backpack.** Steam's status 15 answers `private: true` with no classes, so the merc wears stock. On `/me` only, what a game server last saw the merc wear stands in, with `source: "game"`. Without a Steam key the API answers the same way, and the public route always shows a private backpack because it cannot tell.
- **Steam down.** A failed read keeps the last good one and asks again after 30 seconds. With nothing to show, the answer is 503, never a private backpack.

### What is stored

MongoDB holds one document per merc in `renown_tf_loadouts`, keyed by the SteamID64 (`_id`). It keeps what game servers saw the merc wear, per class with the time of the report (`game`), the last good Steam read with its time and whether the backpack was private (`steam`), when Steam was asked for this merc (`steamReads`), and the last run's upgrades per class (`lastRun`).

A worn item is its definition index, its loadout position (`primary`, `secondary`, `melee`, `pda`, `pda2`, `building`, `head`, `misc` or `misc2`), its quality and, when set, its paint (RED and BLU), unusual effect, killstreak tier, sheen, Australium flag, style, custom name, its Strange counters, and for a decorated weapon its war paint and wear. A custom name loses its control characters and is cut to 40 characters, the same way for Steam and game reports. No item IDs and no trade data are stored, so nothing here can identify or move an item.

**Strange counters.** A Strange item keeps its counters as `strange`, a list of `{ count, type }`: the count and TF2's kill eater score type id, from the attribute pairs 214 and 292 (the item's own counter; no 292 means kills), 294 and 293, 494 and 495, then the Strange part slots 379 and 380, 381 and 382, 383 and 384. The item's own counter comes first, and an item without one has no `strange`. Steam sends a count as a whole number in `value` and a score type as a float in `float_value`. The web writes them as TF2's card does, in its Strange orange: "Hale's Own Rocket Launcher - Kills: 8,500", then a line per part, "Robots Destroyed: 56". The rank, the score type names and the item type come from `tf-strange.generated.ts`, which `tools/tf-strange.ts` writes from TF2's `items_game.txt` and `tf_english.txt`.

**Decorated weapons.** The Steam read keeps the war paint as TF2's paint kit number (`warPaint`, attribute 834, a whole number read from Steam's `value`) and the wear as a step from 1 to 5 (`wear`, attribute 725: Steam's 0.2, 0.4, 0.6, 0.8 and 1.0 are Factory New, Minimal Wear, Field-Tested, Well-Worn and Battle Scarred). The web names the weapon as the backpack does, "Night Owl Sniper Rifle (Field-Tested)": Strange and Killstreak first, then the war paint, the weapon, and the wear in brackets. The Decorated Weapon quality adds no word. The names come from the catalog's `paintkits.json`, which `tools/tf-items.ts` writes from TF2's `resource/tf_proto_obj_defs_english.txt`; the same file maps each older decorated weapon (items 15000 to 15158, which carry no attribute 834) to its war paint. A war paint with no name in that file is left out of the name, never guessed. Game server reports do not carry the war paint or the wear, so a private backpack read through the game shows the plain weapon name.

### Game server reports

The plugin reads the merc's items (weapon slots 0 to 4 and the wearables they own) at spawn and at every resupply, on the `post_inventory_application` event, and sends them with a sync as the optional `tfLoadout` field: `classId`, and `items` of `defindex`, `quality` and `slot` (`slot` -1 is a wearable). The API keeps the latest report per class; an older report never turns a class back. Bots and other fake clients are skipped.

- **Position.** With `tf_econ_data` running, each item also carries its loadout position for the class (`position`), and an item the class does not wear is left out. TF2 lets a cosmetic sit in any of the three cosmetic positions, so a cosmetic whose position is taken moves to a free one. Without `tf_econ_data` the API places each item by its weapon slot, as older plugins expect, and never guesses a position.
- **Details.** With `tf2attributes` running, an item also carries `paint` and `paintBlu` (attributes 142 and 261), `effect` (134), `killstreak` (2025), `sheen` (2014), `australium` (2027), `style` (a style override, 542), `customName` and `strange` (the kill eater pairs above). TF2 keeps the style a player picked outside the attribute list, so only an override is seen.
- **When.** A class goes out only when its set changed since it was last sent, and at most once a minute per merc and class. A change inside the minute goes with the first sync after the minute. A sync that fails sends the set again.
- **Optional plugins.** Both are optional: the plugin marks their natives optional and loads without them, sending what it can read. On the 64-bit server (`srcds_win64`) tested on 1 Dec 2026, tf2attributes 1.7.5 refuses to start and tf_econ_data 0.19.1 fails on its gamedata, so such a server reports defindex, quality and slot only. On the 32-bit server tf_econ_data runs and positions are sent; tf2attributes 1.7.5 still fails on its gamedata there.
- **Limits.** A report holds at most 12 items and goes with the sync, whose body is capped at 1 MB; the API refuses anything else in an item (a strict schema), so no item IDs can arrive. Each report rewrites only its own class in the merc's one document.

All these fields are optional, so an older plugin still syncs. The optional `upgrades` sync field (`classId`, `player`, `weapons` by loadout position, each a list of TF2 attribute name and level) is kept as that class's `lastRun`; the plugin does not send it yet.
