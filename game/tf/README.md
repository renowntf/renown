# renown.tf SourceMod 1.12 package

This folder is the server-authoritative TF2 game layer. It reuses the map's
existing MvM population and wave resources; the Renown plugin never creates a
fake enemy for a charged robot. On `player_spawn` in an Expedition, it rolls a
charge class (stock, Overcharged, Australium or Cursed), applies the
server-side health/size/movement/attack tuning, and can teleport that same MvM
bot to a random cached navigation hiding spot from the playable map. Accepted
positions are persisted per map in SQLite and reused only after revalidation.
The spawn
selector traces the full scaled player hull against solid world geometry and
actors, snaps the candidate to nearby ground, and skips blocked/occupied
locations. The
`teleporter_mvm_bot` particle
exists only during the arrival cue.

The server config uses TF2's current community MvM limit ConVars: ten RED
defenders, ten connected real players, and one minimum player to start. Launch
the process with at least 32 client slots so the ten mercs and the MvM bot
population have room. This replaces the old pre-2023 10vM workaround plugin.

Normal-map AOT routes are part of the same Missions/Expeditions pool. The
game mode is Attack on Teufort, `aot.smx`, its own project
(github.com/AttackOnTeufort/AOT) that any server can host without Renown. It
bridges the normal map into MvM rules, adds the robot spawns and its other map
edits at map initialization and loads the mission. No AOT file lives in this
repo: `tools/aot.lock.json` pins the AOT commit Renown uses, and
`bun tools/aot-source.ts` checks it out into `.vendor-cache/aot`. The compile,
test and deploy tools take `aot.sp`, the API `include/aot.inc`, its configs
and its missions from there; Renown talks to AOT only through that API. To
work on AOT, change it in the AOT repo; `AOT_DIR=<your AOT checkout>` makes
the Renown tools use that checkout, and moving the pin lands the change here.
AOT's releases, CI and population generator live in the AOT repo.

Civilian escort bots use `models/player/civilian/civilian.mdl`, with its
Titan-server material/model downloads precached at map start.

## Sounds, models and particles

Rules for every change to the plugin:

- Precache every sound and model at map start, on every map, before anything
  uses it. All of it runs from `OnMapStart` through `RenownMapStart`
  (`modes.inc`): sounds in `PrecacheRenownSounds` (`sounds.inc`), models in the
  `...MapStart` function of the file that uses them. Never precache at the
  moment of use, and never behind a setting that can be switched on mid-map.
- A sound file (`mvm/mvm_bought_upgrade.wav`) needs `PrecacheSound`. A game
  sound name (`MVM.PlayerRevived`) needs `PrecacheScriptSound`, also when TF2
  precaches it on MvM maps: Renown runs on normal maps too.
- Use files that ship with TF2 wherever possible, so players download nothing.
  Check a name against the server's VPK directory files before using it.
- The Civilian model is the only file that does not ship with TF2. Its 21
  files (`g_RenownCivilianDownloads` in `announcements.inc`) must be in the
  server's `tf` folder and on the download server (`sv_downloadurl`). Without
  them the plugin logs one line and the escort bots keep their class model.
- Particle systems that ship with TF2 need no precache call. A custom one
  would need its `.pcf` in the downloads table and its own precache.

## Required runtime

- Team Fortress 2 dedicated server with MetaMod:Source and SourceMod 1.12.
- SDKHooks, SDKTools, TF2, TF2 Stocks, ClientPrefs, and DBI (bundled with SM).
- MvM maps and any subscribed Workshop dependencies for the rotations.
- `tf2attributes` for the Solemn Vow enemy-health view and tier combat
  attributes.
- LeGone's EntControl navigation extension (optional preferred provider for
  Renown's random nav spots for bosses and the Extraction Teleporter; it supplies the
  Titan-compatible `EC_Nav_*` cache natives).
- The build also ships the GPL-3.0 SourcePawn NavMesh parser as `navmesh.smx`
  so those random nav spots still work when EntControl is not installed.
- `sm-ripext` (REST in Pawn) for signed JSON sync, server contract config, and
  secure MOTD auto-auth. Without it, SQLite tracking still works.
- StAC (Steph's AntiCheat) with its Connect, Conplex and SourceTV Manager
  extensions, from the runtime fetch. Its settings are `cfg/sourcemod/stac.cfg`.
  `staff_sync.smx` sends its bans to the staff page, with the detection and the
  demo, and they hold on every server.
- `staff_sync.smx` brings the admins and bans of the staff page: a banned IP is
  refused before it joins, a banned account once Steam names it. `sm_ban`,
  `sm_addban`, `sm_banip` and `sm_unban` change the same list, also while the API
  is away. `sm_staff_check <Steam ID or IP>` says whether a join is refused.

The full optional integration list, source URLs, and licenses are in
`addons/sourcemod/scripting/third_party/README.md`.

## Compile

From the repository root, run:

```powershell
bun run compile:tf2
```

The script compiles `aot.smx` (the pinned AOT), `renown.smx`, NavMesh and Trails Chroma
against SourceMod 1.12. Generated `.smx` files go to
`addons/sourcemod/plugins/` and are ignored by Git because CI regenerates them.

## Configure

Copy `cfg/sourcemod/renown.cfg` and set the server-only `renown_sync_token` and
`renown_server_id`. Do not publish the token. The active contracts are loaded
from the server-side SQLite `contract_definitions` table and are replaced by
the Better Auth admin configuration on the next signed backend pull.

`renown_contracts.seed.cfg` exists only for first boot when that table is
empty. It is not the live contract authority. `renown/mvm_context.inc` also
resolves the live MvM popfile and current/max wave from `tf_objective_resource`,
following the map and wave detection already used by Titan.

The 120 TF2 navigation meshes under `maps/` (from the Renown Navs package) and
the MvM popfiles under `scripts/population/` are not in git: the game deploy
puts them in place with `tools/tf-assets/fetch.sh <store> game/`. For maps that are added later, a root admin can run
`sm_renown_generate_missing_navs` on an empty staging server. The command
changes maps one at a time, invokes the engine's `nav_generate`, waits for the
reload, and skips any map that now has a matching `.nav`. It is opt-in because
the engine can make a server unresponsive while building a mesh; set
`renown_navgen_auto 1` only when that interruption is intentional.

## Modes and attribution

- **Missions** (`rift` compatibility ID): the loaded MvM population's wave
  count, weekly map, boss cache, and Mission leaderboard.
- **Expedition**: infinite MvM waves, no bomb/hatch objective, a boost for every
  merc (`renown_expedition_boost*`: endless ammo and metal, constant regen,
  faster attacks and reloads, more max health), robots that roam the map
  (hidden roam markers), looping team objectives, and random 2x credit events.
- **AOT routes** (`aot` internal route ID): PvE populations on standard TF2 maps
  offered through the Mission or Expedition queue, not a separate public mode.

MvM credits remain normal physical money drops. The picker gets 100% of the
credit value as XP and `creditsCollected`; living teammates get 10% of it as
XP too. Token drops are generic, tiered class/weapon pickups and are
picker-only. Australium Bars never come from play and are premium shop
currency only.

The plugin uses HintText for individual contract progress, `KeyHintText` and
`game_text_tf` for shared objective announcements, and the native MvM revive
marker / Medic healing path for standing revives. In Expeditions, a respawned
merc is returned to their grave location instead of the room. A new merc there,
and every spawn in a Gauntlet, starts at a random safe spot, and nobody can stay
in the spawn room during a wave (`renown_merc_spawns`, `renown_spawn_room_limit`;
`docs/internal/merc-spawns.md`).

Seasonal announcements, model precaches, and holiday pickup models are
selected automatically for Foundry, Halloween, Summer, and Smissmas periods.

### Sentries carried in the spawn room

In MvM, TF2 itself blows up a Sentry Gun, and no other building, when a RED
Engineer touches his own spawn room while he carries it
(`CFuncRespawnRoom::RespawnRoomTouch`). `renown/sentry_spawn.inc` skips that
touch for mercs, so the sentry stays whole (#61). Nothing can be built in a
spawn room, and a carried sentry is still lost when its Engineer dies, leaves
or changes class. Bots keep TF2's rule.

| Convar | Default | Meaning |
| --- | --- | --- |
| `renown_sentry_spawn_carry` | `1` | A merc keeps the Sentry Gun they carry into the spawn room (0: TF2 blows it up). |

The log says `Renown kept a merc's carried Sentry Gun whole in the spawn room`.

## Chat adverts

`renown/adverts.inc` posts one line from a short rotation to everyone's chat,
with no tag in front. The lines are in
`configs/renown_adverts.cfg` (edit, then change map or run
`sm_renown_adverts_reload`); the same defaults are built in for when the file
is missing. The shipped lines: host your own TF2 server on Alchemy
(`alchemy.titan.tf`), the `!renown` menu, credits as XP and the Contracts
page, the records site with `!rank`, and `!callout`.

| Convar | Default | Meaning |
| --- | --- | --- |
| `renown_adverts` | `1` | Post the chat adverts (1/0). |
| `renown_adverts_interval` | `300` | Seconds between two lines (60-3600). |
| `renown_adverts_alchemy` | `1` | Include the host-your-own-server-on-Alchemy line (1/0). |

Nothing is posted while no human is connected, and the clock starts again
when the first one is in. In MvM nothing is posted during a wave: a line that
falls due then goes out at the first check (every 5 seconds) after the wave
ends.

The Alchemy line (the entry with `"alchemy" "1"`) takes its copy from the
shared tentpole calendar, `packages/game-data/src/tentpoles.ts`, surface
`renown-chat`. At map start (after the configs) and every 30 minutes the
plugin calls, without a token:

```
GET {renown_api_url}/api/renown/tentpoles?surface=renown-chat
-> {"promo": {"campaign": string, "loud": boolean, "headline": string,
              "body": string, "cta": string, "url": string} | null}
```

The chat line is `headline: url`, the url with its UTM tags and without
`https://` (chat has no clicks, so the tags are its only tracking). While a
tentpole runs (`loud` true) the line is also posted once at map start. A
`null` promo skips the Alchemy line. When REST in Pawn is missing,
`renown_api_url` is empty or the call fails, the line in the config is used:
the calendar's evergreen copy, "Host your own TF2 server" with
`alchemy.titan.tf`.

## Global chat

`renown/global_chat.inc` joins the server to the one chat renown.tf and every
Renown server share. A merc types `!g hello` (or `/g hello`, which keeps the
command itself out of the local chat); the server posts the line to the API
with its sync token, and the API decides: mutes and bans, the rate limit, the
length and the word filter all live there. A refused merc is told the API's
own reason. Lines written elsewhere arrive over one request the server holds
open (`GET .../server-chat/poll`), and are printed as
`[Global] Name (Web): text`.

| Convar or command | Default | Meaning |
| --- | --- | --- |
| `!g <message>`, `!global <message>` | | Write in the global chat. |
| `renown_global_chat` | `1` | Global chat on this server (1/0). |
| `renown_global_chat_relay` | `1` | Players' public chat here also shows in the site's global chat, not on other servers (1/0). |

It needs REST in Pawn, `renown_sync_url`, `renown_sync_token` and
`renown_server_id`. Nothing is asked while no human is connected. See
`apps/fumadocs/content/docs/global-chat.mdx`.

## Cosmetics in chat

`renown/cosmetics.inc` shows a merc's equipped Renown title and name paint in
game chat, as on the site's profile cards:

```
[Robot Wrecker] Merc :  message
```

A merc who holds an honour today ("Daily honours" on renown.tf) wears that
title instead, in honour green (`#70b04a`), until the honour ends.

The tag is in the title's quality colour (Unique gold, Strange orange and so on) and the name in the paint colour.
Team Spirit follows the speaker's team (RED `#b8383b`, BLU `#5885a2`). A paint with a second colour (`color2`, Smissmas Spirit) draws the second half of the name in it, if the line has room.
With a title and no paint the name keeps its team colour. TF2's own `(TEAM)`, `*DEAD*` and `*SPEC*` prefixes stay, in English.
A merc with no title and no paint gets TF2's normal line, and so does everyone when the API cannot be reached. Nothing here changes combat.

| Convar | Default | Meaning |
| --- | --- | --- |
| `renown_cosmetics_chat` | `1` | Show equipped titles and name paint in chat (1/0). |
| `renown_honor_boost_max` | `50` | Most extra XP in percent a merc's honours can give on this server (0 = no bonus). The percent itself is set in Admin, "Daily honours". |

The honour title and its bonus come with each sync answer (`honors`) and end
ten minutes after the last one, so neither is there while the API is down.

Both reads are public, sent without the sync token:

```
GET {renown_api_url}/api/renown/cosmetics
-> {"items": [{"id", "kind", "name", "quality", "color"?, "color2"?, ...}]}
GET {renown_api_url}/api/renown/cosmetics/player/<steamId64>
-> {"steamId": string, "equipped": {"paint"?: itemId, "title"?: itemId, ...}}
```

The catalog is read at map start (and again on a sync tick while it is still
empty); only paint colours and title names and qualities are kept. A merc's
look is read once their Steam ID is known, again on every sync tick (2
minutes), and dropped when they leave. A failed read keeps what was known; a
404 clears the look.

The line is rewritten in the engine's `SayText2` message, after every say
hook has run, so the engine's own choice of who hears it holds (team chat,
dead chat, spectators), gagged players (basecomm, SourceComms) are never
shown, and plugins on `OnClientSayCommand_Post` still see the message. A line too long for `SayText2` is left as TF2's.

TF2 has no clan tag or other free scoreboard field, so the title is shown in
chat only. The Renown menus do not show the player's name, so no title is
added there either.

## Playlists

The website has four playlists that share one schedule: Missions, Expeditions,
Blitz and Elite Ops. Each game server runs one playlist and gets everything
else from the API: map, mode, popfile, start wave, modifiers, XP multiplier
and the next map.

| Convar | Default | Meaning |
| --- | --- | --- |
| `renown_playlist` | `""` | `missions`, `expeditions`, `blitz`, `elite`, `raid`, `escort`, `invasion`, `gauntlet`, `civilian`, `fort`, or `aot` for Attack on Teufort in the pool. Empty keeps the old behaviour: `renown_mode` picks the mode, the map never changes by itself and the server is off the pool. |
| `renown_pool` | `0` | `1` puts the server in the match pool: while empty, the API may move it to any playlist or to `aot`, and the heartbeat sends `serverType`, `slots`, `aotReady` and `playlists` (the playlists this build can run; the API gives Civilian and Defend the Fort only to a server that names them). `0` keeps it as before the pool. The missions and expeditions cfgs set `1`. |
| `renown_aot_maps` | `""` | The maps a server plays on `aot`, in order, at most 16. Empty: every map in `configs/aot/renown_maps.txt`, the AOT map pool without the Smissmas maps, which `tools/aot-files.ts` writes into each package. |
| `renown_invasion_wave_time` | `1` | Invasion says how long each wave took when it is won or lost (`0`: says nothing). |
| `renown_region` | `""` | Where the server runs. When set, the plugin names the server `Renown \| Go to renown.tf to queue \| <region>` and keeps that name through every switch. Empty leaves `hostname` to the cfg. |
| `renown_playlist_rotate_delay` | `25` | Seconds between the end of a run and the change to the next map (5-120). |
| `renown_blitz_cash_percent` | `1.0` | When a playlist starts at a late wave, players get this share of the skipped waves' credits (1.0 = all of it). |

How a playlist server behaves:

- **Map start.** After the configs run, the plugin calls
  `GET {renown_api_url}/api/renown/playlists/{id}/server?map=…&popfile=…&modifiers=…`.
  The answer sets the mode (`rift` = Missions rules, which run as the AOT route
  on a non-MvM map), loads the popfile with `tf_mvm_popfile` if it differs, and
  turns on the modifiers. If `startWave` is above 1 (Blitz), the mission jumps
  to that wave with `tf_mvm_jump_to_wave` and players get the skipped waves'
  credits. The plugin removes the cheat flag for that one command and puts it
  back.
- **Out of window.** If the map is no longer in the playlist's window, an empty
  server changes to the next map at once. A server with players finishes the
  run first. After three changes in a row that all land outside the window,
  the plugin stops and logs an error, so a bad schedule cannot loop the server.
- **Rotation.** When a Mission is completed, or an Expedition wipes, the plugin
  asks the API again for the freshest next map, says "Next: <title> on <map>"
  and changes level after `renown_playlist_rotate_delay` seconds. The next map
  start asks again, so it picks up the right popfile even when one map hosts
  several missions. When the window ends while the server is empty, the server
  moves on by itself.
- **Failure.** If the API cannot be reached or sends something unusable, the
  plugin logs one error and runs the current map with plain `renown_mode`
  rules. It asks again on the next map and, while the server is empty, every
  five minutes. It logs again only after the API has worked once more.
- The heartbeat sends `playlistId` while a playlist is set.

Modifiers:

| Id | Effect in game |
| --- | --- |
| `glass_cannon` | Mercs deal 50% more damage to robots and tanks and take 50% more damage from robots. Self-damage and falls are unchanged. |
| `elite_surge` | Charge Surge: every robot's charge roll goes one class higher, up to Cursed. |
| `low_gravity` | `sv_gravity` drops to 40% of the configured value and goes back at map end or plugin unload. |
| `bloodlust` | No Expedition passive regen. Each robot a merc destroys heals that merc 40 health, up to max. |
| `hardcore` | No revive markers (grave or Medic). A merc who goes down during a wave stays down until the wave ends, then everyone respawns. |
| `double_xp` | Already included in the API's `xpMultiplier`. |
| `crits_only` | Every hit of a merc or their Sentry Gun on a robot or Tank is a crit. Robots and Tanks have 2x health (`renown_robot_scale_modifiers`). |
| `instant_respawn` | A merc respawns at base 0.5 seconds after a real death. |
| `fog` | Mercs get Renown's own `env_fog_controller` (300 to 1400 units); robots see at most 1400 units. Both go back when it ends. |
| `big_and_tiny` | Common robots are 1.35 times their size, mercs 0.7 times. Giants, Sentry Busters, objective bots and Defender Bots keep theirs. |
| `class_wars` | One class for the squad, rolled at each map start (never Medic or Spy). `joinclass` for another class is refused. |
| `fast_hands` | Mercs move 20% faster and reload in 40% less time. Needs tf2attributes. |
| `randomizer` | A random class with random weapons at the first spawn and after every real death. Upgrades are refunded to credits with each roll; canteens stay. Lockers only heal and refill, `joinclass` is refused, and no loadout is written. |
| `grappling_hooks` | Every merc gets TF2's Grappling Hook on `+attack3`. `tf_grapplinghook_enable` goes to 1 and back to its own value. A merc in the robots' spawn or off the map goes back to his last safe spot. |
| `mannpower` | Mannpower powerups lie on the map. A merc carries one, and the drop key or his death leaves it there. |
| `odd_jobs` | Each weapon gets one good and one bad attribute, rolled again after every cleared wave. Needs tf2attributes. |
| `bots_2x` to `bots_10x` | Bot Multiplier: that many times the robots over a longer wave, with no more at once and the same cash. |

`hardcore` and `no_respawn` clash with `instant_respawn`: the plugin drops
`instant_respawn`. `class_wars` clashes with `randomizer`: the plugin drops
`randomizer`. The playlist request names the modifiers this build runs, so
the API never sends one it does not know.

Robots and Defender Bots get nothing from `randomizer`, `grappling_hooks`,
`mannpower` and `odd_jobs`. Their settings:

| Convar | Default | Meaning |
| --- | --- | --- |
| `renown_randomizer_locker_seconds` | `3` | Seconds between two refills of one merc at a locker. |
| `renown_grapple_far` | `700` | A merc who stands this many units from any nav mesh ground is off the map. |
| `renown_grapple_far_seconds` | `4` | Seconds he may stand there. |
| `renown_grapple_spawn_reach` | `350` | Units around a robot spawn point that are too close, on a map without a robot spawn room. |
| `renown_mannpower_start` | `3` | Powerups on the map at the start. |
| `renown_mannpower_max` | `4` | No new one turns up while this many lie on the map. |
| `renown_mannpower_seconds` | `60` | Seconds between two new ones. |
| `renown_mannpower_reach` | `64` | How close a merc must be to take one. |
| `renown_mannpower_drop_seconds` | `3` | Seconds after a drop before he can take another. |

`renown_oddjob_<job>` is the value of the TF2 attribute of one job. Good:
`damage` 1.3, `fire_rate` 0.75, `heal` 25, `speed` 4, `fire` 1, `slow` 0.5,
`jump` 1.5. Bad: `weak` 0.8, `sluggish` 1.25, `fragile` 1.2, `sick` 0.7, `heavy`
1.75, `hungry` 0.5. Every one of the four logs a line that starts with `Renown
Randomizer`, `Renown Grappling Hooks`, `Renown Mannpower` or `Renown Odd Jobs`.

The Bot Multiplier writes `scripts/population/<file>_renown_bots<level>x.pop`, a
copy of the mission with higher counts, and loads it; the mission's own file is
not changed. A mission on an Attack on Teufort map keeps its own counts.

| Convar | Default | Meaning |
| --- | --- | --- |
| `renown_bot_multiplier` | `1` | `0` names no level to the API, and missions keep their own robot counts. |
| `renown_bot_multiplier_max_wave` | `2500` | Most robots one wave may have; a level that needs more steps down. |

Every wave, with or without a multiplier, writes one line to the log: `Renown
wave 3 cleared at 3x Bots: 150 robots planned, 171 robots and 1 Tanks spawned
(support and mission robots too), 22 at once at most, tick rate 66.4 at the end,
61.0 at the lowest, of 66.7`. The test build has `sm_renown_test_bots <1-10>` to
load the running mission at a level without the API.

Credit XP gets the playlist multiplier as its own bonus on the raw credits,
next to the weekly 2x bank and a Double XP Rush. Bonuses add up and are never
multiplied together. Support XP for teammates uses the same multiplier.

Commands:

- `!playlist` / `sm_playlist`: the playlist, what is running, modifiers with
  one-line descriptions, credit XP rate, time left in the window and the next
  map. Players also see this a few seconds after they first spawn on a map,
  and one summary line at every wave start (without the next map while the last
  run can still be rated). It is also in `!renown` > Playlist.
- `sm_renown_mode <missions|expeditions|blitz|elite|raid|escort|invasion|gauntlet|aot>`
  (change-map admin flag): the one admin command for what the server runs.
  Every mode works the same way: it sets the server's playlist, asks the
  schedule and reloads within 5 seconds. It reloads the current map if that
  map is in the new window, and goes to the window's first map if not.
  `mission` and `expedition` work too. The choice survives map changes, even
  though server.cfg runs again, until the server restarts.
  `aot` switches to Attack on Teufort and changes to the next map of
  `renown_aot_maps` within 5 seconds.
  `sm_renown_mode default` hands control back to the config files.
  `sm_renown_mode off` drops to a plain map: no rotation and no queue, for
  test servers. With no mode it prints the list and the current one.
  `sm_renown_playlist` is the same command under its old name.

One pool: every server can run every type, so launch every server alike, with
`-unrestricted_maxplayers +maxplayers 64` and every map and popfile. The API
says which type an empty server runs (`switchPlaylist` on the playlist route;
an `aot` server asks `/api/renown/playlists/aot/server` every 15 seconds while
empty). On `aot` the plugin turns an MvM map into the next AOT map, sets the
next map from `renown_aot_maps` and turns the change-level votes on; leaving
`aot` puts the votes back. The heartbeat sends `serverType: "aot"` and
`slots` (`maxplayers`), and the API never moves a server into a type that
needs more slots. See `docs/internal/lobby-and-queue.md`, "One pool".

`server.cfg` examples, one per server. SourceMod runs
`cfg/sourcemod/renown.cfg` after `server.cfg`. Set `renown_playlist` in one of
the two files only, because a value in `renown.cfg` overrides `server.cfg`. The
`renown_mode` line only matters when the API cannot be reached.

```cfg
// Missions server
renown_playlist "missions"
renown_mode "rift"
renown_server_id "missions-sg"
```

```cfg
// Expeditions server
renown_playlist "expeditions"
renown_mode "expedition"
renown_server_id "expeditions-sg"
```

```cfg
// Attack on Teufort server, in the pool: it needs the server id and sync
// token like the others, or it never hears an order
renown_playlist "aot"
renown_server_id "renown-cluster"
```

```cfg
// Blitz server: final three waves, two-hour slots, one modifier
renown_playlist "blitz"
renown_mode "rift"
renown_server_id "blitz-sg"
renown_blitz_cash_percent "1.0"
```

```cfg
// Elite Ops server: advanced and expert missions, two modifiers
renown_playlist "elite"
renown_mode "rift"
renown_server_id "elite-sg"
```

The first two servers were named `missions-chicago` and `expeditions-chicago`
until 18 Dec 2026 (#222). The API still accepts the old ids and shows runs
stored under them by the new ones (`packages/game-data/src/server-ids.ts`).

Every server also needs `renown_api_url` and the REST in Pawn extension. The
playlist endpoint is public, so it needs no token. The map ids the API can
send must be installed on the server. A missing map is logged once and the
server stays where it is.

## Server browser

Every Renown server shows what it runs now in the TF2 server browser, set by
the plugin (`renown/server_browser.inc`, the only writer), not by a
per-server cfg:

- **Game** column: `Renown | <playlist>` (`Renown | Missions`,
  `Renown | Gauntlet`, `Renown | Elite Ops`, ...), or
  `Renown | Attack on Teufort`. With no playlist: `Renown | Missions`,
  `Renown | Expeditions` or `Renown | Gauntlet` by mode. It needs the
  SteamWorks extension.
- **Tags** (`sv_tags`): `renown`, `renown.tf`, `mvm`, `coop`, `pve` and one
  tag for what runs: `aot`, `missions`, `expedition`, `gauntlet` or the
  playlist's id. Other tags stay (TF2's own, other plugins'); a Renown mode
  tag that no longer fits is taken out. The list stays under Steam's 128
  characters.
- **Name** (`hostname`), with `renown_region` set:
  `Renown | Go to renown.tf to queue | <region>`
  (`Renown | Go to renown.tf to queue | Singapore`), the same in every mode.
  Outside public Expeditions a server has a join password, so the name tells
  a merc in the browser where to get in; the Game column says what runs.

All three are set after the configs, on every mode change, at once when the
pool switches the server to another type, and once a minute; a change of
`sv_tags` from anywhere else is answered on the next frame.

## Team size

`cfg/sourcemod/renown.cfg` requests a stock team of six human defenders with
`tf_mvm_defenders_team_size` and the official `tf_mvm_max_connected_players`
cvar when present. A playlist window with Big Squad raises the team to ten.
Launch the server with enough `+maxplayers` capacity; Renown
does not overwrite an existing server installation during deployment.

`renown_demos 1` records every run with SourceTV (off by default). First read
[Run recordings](../../docs/internal/run-recordings.md): it takes a player slot.
