# renown.tf

renown.tf is a TF2-inspired co-op portal and SourceMod game mode. The browser is the lobby: players choose a rotating map and contract, craft permanent weapon upgrades, inspect their run history, and open the server through a MOTD panel.

## What is in the repo

- `apps/web`: Next.js portal UI with a top-down/isometric field preview, Portal, Arsenal, Locker, Intel, and Shop views.
- `apps/server`: Bun + Hono API, with Effect v4 handlers, services and typed errors, for public rotation/activity/leaderboard data, Better Auth admin config, profiles, and authenticated SourceMod snapshots.
- `packages/game-data`: shared typed mode, map, tier, contract, progression, shop, and token definitions.
- `packages/auth`: Better Auth with email/password, Polar checkout, and a Steam OpenID verification plugin.
- `game/tf`: SourceMod 1.12 plugin, maps, contracts, and server notes.
- `apps/fumadocs`: current game design and server integration docs.

## Gameplay rules

- Four playlists sit on the Play screen, each with its own rotation timer: Missions (weekly routes), Expeditions (daily endless maps), Blitz (final three waves plus one modifier, new every 2 hours) and Elite Ops (Advanced/Expert missions with two daily modifiers, 1.5x XP). Each game server runs one playlist through `renown_playlist` and asks `GET /api/renown/playlists/<id>/server` what to load. See `apps/fumadocs/content/docs/game-modes.mdx`.
- Missions are map-specific weekly MvM-style jobs with eight waves and a boss cache. `rift` is only the internal compatibility ID.
- Expeditions are endless waves with no bomb objective. An invisible Player Destruction flag can teleport to a random merc as pressure. Ammo is unlimited and health regenerates after the merc has been out of damage for a short period.
- Attack on Teufort is an AOT route family inside the Missions and Expeditions
  queues, using PvE invasions on standard TF2 maps.
- Existing MvM currency drops are Renown XP. The `mvm_pickup_currency` event awards 100% of the credit XP to the picker and a separate 10% support-XP record to other living defenders.
- Bonus drops use `item_bonuspack` or Player Destruction-style `item_teamflag` entities. Pickup events award generic, tiered class or weapon tokens to the merc who collected the drop.
- In Expeditions some robots arrive charged: Overcharged, Megacharged or Chaos (Megacharged stats plus two Chaos traits). Each is rarer, larger, tougher, harder hitting and more rewarding, with size capped at 1.9x (2.2x for a giant). Renown decorates existing MvM bots and teleports them to valid random spawn points; it never creates fake enemy replacements.
- Four token quality tiers—Freelance, Mercenary, Commando, Elite—combine at 20 → 10 → 5 ratios and extend permanent MvM class/weapon upgrades. MvM cash still buys the normal in-run upgrade path.
- Halloween spells are enabled on every map with one persistent spell slot, and five-star Mission/wave results award ducks to the earned-only Duck pass.
- Four quality tiers of class and weapon tokens craft at 20 → 10 → 5 ratios and extend permanent MvM upgrades. Australium Bars are premium shop currency and never buy combat power.
- Season 0's 100 levels reuse the official TF2 Casual badge shells as visual milestones while keeping Renown's own level curve.
- MvM-style stats, time/wave/star/duck records, activity heartbeats, server-side contract definitions, and active contract progress are written to local SQLite first, then synced periodically to the Hono backend through REST in Pawn and a bearer token.

## Run the web portal

```bash
bun install --minimum-release-age=0
bun run dev:web
```

Open [http://localhost:3001](http://localhost:3001). The server API runs at [http://localhost:3000](http://localhost:3000) when started with `bun run dev:server`. The development API uses the installed Node-compatible `tsx` runner because the MongoDB BSON runtime requires Node's V8 snapshot capability; production uses the same Node runtime inside the container.

Set Polar product IDs in `apps/server/.env` before using checkout. Create the `$9 / month` Renown Pass, a seasonal pass, Australium Bar bundles, and cosmetic products with the slugs defined in `packages/game-data/src/index.ts`.

## Install the SourceMod plugin

See [`game/tf/README.md`](game/tf/README.md). The plugin needs SourceMod 1.12+, TF2, the standard SDK/TF2 includes, REST in Pawn for backend sync, and TF2Attributes for the Solemn Vow health view/tier combat attributes. It creates `tf/addons/sourcemod/data/sqlite/renown.sq3` with WAL mode and stores player stats, time/wave sessions, server-side contracts, XP, bonus drops, and token balances.

Useful commands:

```text
sm_renown_stats
sm_renown_craft primary|secondary|melee
 sm_renown_mode mission|expedition
sm_renown_start
sm_renown_sync
```

The plugin can open the portal with `sm_renown`, `sm_renown_craft`, and `sm_renown_upgrade` through a TF2 MOTD URL. Configure the public URL before shipping the server.

## Checks

```bash
bun run check-types
bun run test
bun run check
bun run build
bun run compile:tf2
```

The rules are based on the [official TF2 MvM FAQ](https://www.teamfortress.com/mvm/faq/), [SourceMod API reference](https://www.sourcemod.net/new-api/), [TF2 event list](https://wiki.alliedmods.net/Team_Fortress_2_Events), [TF2 crafting references](https://wiki.teamfortress.com/wiki/Crafting), and the [MvM Workshop map browser](https://steamcommunity.com/workshop/browse/?appid=440&browsesort=toprated&section=readytouseitems&requiredtags%5B%5D=Mann+vs.+Machine).
