<p align="center">
  <a href="https://renown.tf">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset=".github/banner-dark.webp" />
      <img src=".github/banner.webp" alt="Renown: Co-op Mann vs. Machine for Team Fortress 2. The Renown lobby with a party of five mercs." width="100%" />
    </picture>
  </a>
</p>

<p align="center"><img src=".github/logo.png" width="96" alt="" /></p>
<h1 align="center">Renown</h1>

<p align="center">
  Co-op Mann vs. Machine for Team Fortress 2, with seasons, contracts and leaderboards. Eight playlists, one lobby in the browser.
</p>

<p align="center">
  <a href="https://renown.tf"><img src="https://shieldcn.dev/badge/Play-renown.tf-B8383B.svg?logo=steam&logoColor=white" alt="Play at renown.tf" /></a>&nbsp;
  <a href="https://docs.renown.tf"><img src="https://shieldcn.dev/badge/Docs-docs.renown.tf-E8853A.svg?logo=readthedocs&logoColor=white" alt="Docs" /></a>&nbsp;
  <a href="game/tf/README.md"><img src="https://shieldcn.dev/badge/SourceMod-1.12-6B5B4B.svg" alt="SourceMod 1.12" /></a>&nbsp;
  <a href="LICENSE"><img src="https://shieldcn.dev/badge/License-AGPL--3.0-3B6B8B.svg" alt="AGPL-3.0" /></a>
</p>

## Playlists

Daily playlists turn over every day at 5 pm Singapore time (09:00 UTC), weekly
ones every Tuesday at the same time.

| Playlist | What it is | New |
| --- | --- | --- |
| Expeditions | Endless waves on a public server, join and leave any time | Every day: 2 maps |
| Raid | Capture five control points in order in 10 minutes | Every day: 2 maps |
| Escort | Walk the Civilian through three drop points in 10 minutes | Every day: 2 maps |
| Invasion | Attack on BLU on a normal TF2 map while the robots defend RED | Every day: 3 missions |
| Missions | Full MvM missions with a boss wave and five-star times | Every Tuesday: 5 routes |
| Elite Ops | Advanced to Nightmare missions, two modifiers, 1.5x XP | Every Tuesday: 3 missions |
| Gauntlet | A roguelike run: pick a perk every wave, three Spare Parts | Every Tuesday: 3 maps |
| Blitz | The last three waves of a mission with one modifier | Every 2 hours |

The rules live in `packages/game-data/src/playlists.ts` and the [docs](https://docs.renown.tf).

## Repo

- `apps/web`: the site, a Next.js lobby with the 3D map, loadout, store and boards.
- `apps/server`: the API (Bun, Hono, Effect).
- `apps/discord`: the Discord bot.
- `apps/fumadocs`: docs.renown.tf.
- `packages/game-data`: playlists, maps, contracts, progression and the shop.
- `packages/auth`: Better Auth with Steam sign-in and Polar checkout.
- `game/tf`: the SourceMod 1.12 plugin and its configs. The MvM popfiles and nav meshes it runs with are fetched like the TF2 files below. Setup is in [`game/tf/README.md`](game/tf/README.md).

## Run it

```bash
bun install
sh tools/tf-assets/fetch.sh <store>   # TF2 files, see below
bun run dev:web                       # http://localhost:3001
bun run dev:server                    # http://localhost:3000
```

Checks: `bun run check`, `bun run check-types`, `bun run test`, `bun run build`, `bun run compile:tf2`.

## TF2 files

The models, sounds, music, TF2 fonts and art the site shows are Valve's, and the MvM popfiles belong to their map authors, so none of them are in this repo. [`tools/tf-assets`](tools/tf-assets/README.md) lists them and puts them in place from a store at build time.

## License

The code is [AGPL-3.0](LICENSE): if you run a changed copy for others, share your changes. Team Fortress 2 and its content belong to Valve. Renown is a fan project, not made or endorsed by Valve.
