# Lobby and queue: internal notes

Moved out of the player guide (docs.renown.tf) on 7 Dec 2026. Not built into the site.

Old frontmatter description: How the portal seats players on game servers, how it starts a server on Alchemy Game Cloud when none has room, and the squad lineup that stands every merc up in their class model in the party, the queue and on the end screen.

## How a player moves through the queue

- The browser asks about its ticket every 4 seconds, also in a hidden tab. A ticket nobody asked about for 30 seconds is passed over, and removed after 10 minutes.
- A party waits for a member whose browser went quiet, up to 90 seconds after their last ask, so nobody plays without them (`apps/server/src/matchmaking-line.ts`). It keeps its place in line and holds no slots meanwhile: the players behind it go on, and no server is started for it. It does not wait for a member whose page said it was closing (`/api/renown/party/closed`), nor for a hidden tab that the browser lets ask only once a minute: that one has its place between two asks.
- When the player who had a mission ordered leaves, and others hold a slot for the same mission on that server, the order goes to them: the server goes on loading it, from the same start.
- "Find a game" again for the same missions (a second window, an answer that got lost) keeps the place in line and a match that waits for the merc. So does a party leader who saves the same missions again.
- When the game server asks for the player's config, the player has arrived: the hold ends 45 seconds later, once the server counts the player in its own report.
- Nobody is seated on a server whose last report is older than 75 seconds.

## Routes

| Route | Who | What |
| --- | --- | --- |
| `GET /api/renown/lobby` | everyone | Servers, open slots, queue length and fleet state per playlist. Cached for 5 seconds. |
| `GET /api/renown/queue` | signed in with Steam | The player's ticket and the lobby. Keeps the ticket alive. |
| `POST /api/renown/queue` | signed in with Steam | Body `{ "playlistId": "missions" }`, any of `missions`, `expeditions`, `blitz`, `elite`, `raid` and `escort`. Joins or moves the ticket. |
| `POST /api/renown/queue/leave` | signed in with Steam | Body `{}`. Leaves the queue and frees a held slot. |

The queue routes refuse requests that another site made a player's browser send, and a player who joins and leaves more than 6 times in 10 seconds gets a 429 for a moment.

## Expeditions: join now

Expeditions are drop-in (`dropIn` on the playlist in game-data): public servers of up to 32 mercs that anyone joins at any time, like a normal TF2 server. There is no wait, no lobby and no ready check.

- The Expeditions card lists every live Expedition server: map, mercs on it out of its cap, the player's ping and a **Join now** button that opens TF2 on it (`steam://connect/ip:port`). The list comes from `GET /api/renown/activity` (`location` and `pingUrl` per server).
- `POST /api/renown/queue` with `{ "playlistId": "expeditions" }` stays valid. It answers at once with a held slot and its connect string on the best server that has room for the whole party: any map, mid-run or not, the lowest worst ping of the party first (each member's own ping limit holds), then the busiest. No missions are ordered and no short-handed run comes first.
- When no server has room, Join now wakes one at once (no 8 second wait: it is a click on purpose). The card shows "Starting a server" with its progress and opens TF2 when the seat is ready.
- A join from the TF2 server browser cannot wake a sleeping server unless Alchemy's wake on connect is on for it (static IP and `autoWake`). Set `RENOWN_EXPEDITION_ALWAYS_ON=on` to keep every server of the `expeditions` pool awake: the fleet wakes any of them it finds asleep on every look, and a server with auto-hibernate off is not refused. It is off by default, to save money. With it on, turn auto-hibernate off on those servers in Alchemy.

## Parties

A party is up to 6 mercs who queue and play together, like a TF2 party. It sits at the top of the Play screen: one slot per merc, the leader marked with a star.

- **Inviting.** ... The link (`/play?party=CODE`) lets anyone in while there is room.
- **Steam friends.** Steam lists friends only when the player's friends list is public. Otherwise the sheet says so, and the invite link still works. The API asks Steam for the signed-in player only, keeps the answer in memory for a few minutes, and never stores it. It needs `STEAM_API_KEY`; without one the sheet shows the link only.
- **Party code.** The party sheet shows the party's code with Copy code, and a Join with code box (`portal/party-codes.tsx`) that takes the code or a pasted invite link (`partyCodeFromInput`) and posts `{ code }` to `/api/renown/party/join`. The API's refusals (404 "No party has this code", 429 "Too many tries. Wait a moment.", 409 full) show under the box. The lobby's party line opens the sheet in join mode for a merc on their own.
- **An away leader passes it on.** The site tells the API when nobody touched it for a minute. A leader who did nothing on the site for 5 minutes, while the party is not in the queue, hands the lead to the longest-standing member who is here (not away, active within 5 minutes). If nobody is, the lead stays. The old leader stays in the party.
- **Telling the party.** Every change of leader (away, left, promoted) comes with the party answer for 2 minutes as `handover`. The site shows it as a Party leader card: "You lead the party now" for the new leader, "New party leader" for the rest.
- **Away and gone.** A hidden tab of a merc in a party, also one alone whose invite link is out, asks every 30 seconds, which a browser may slow to once a minute. So a member shows as away only after 90 seconds without an ask, and drops out after 5 minutes, with a `party_removed` notification.
- **Before play opens.** A party can form while `RENOWN_PLAY` is closed. Only the queue waits for play to open.
- **Ignoring invites.** A player who ticks Ignore invites to parties gets no invites at all: the API drops them without telling the sender, and the friends list shows that player as Not taking invites.

### Picking missions

Rules: game-data `party-lead.ts`; server `party-lead.ts`.

## Squad lineup

The party answers are `PartyStatus` in `packages/game-data/src/party.ts`, read by `parsePartyStatus` in `apps/web/src/components/party-parse.ts`. The squad lineup (`apps/web/src/components/squad/squad-lineup.tsx`) stands the mercs side by side on a RED stage in their own TF2 class model, the way the loadout screen and the Mann vs. Machine victory screen do. Under each merc: a name plate in their paint colour with their title and hat, the class, and what the screen needs. On the home lobby the name is a tag over the merc's head instead (`lineup-heads.tsx`): it follows the head as the merc breathes or taunts, tags that would cover each other move apart (`lineup-head-layout.ts`), and the green ready check rides the tag's corner. A lobby under 460 px tall (a phone) keeps the plates at the feet.

| Where | What it shows |
| --- | --- |
| End screen (`/match`, top, before the loot) | The squad in scoreboard order with damage, robots, credits and XP, their ribbon, and a gold **MVP** ribbon; on a clear the MVP plays the proud pose. |

One WebGL canvas draws the whole row, three.js loads only when the row comes near the screen, it draws only while on screen and animating, and it is freed when the screen closes. With reduced motion the mercs stand still. Without WebGL, with Save-Data, or on a small or low-power device, the class emblems stand in the same places. Robot models are never used for players.

### Fields for Engineering

All optional; the site reads them defensively and works without them today.

- **`playerClass`** on each `party.members[]` and on `me` in every party answer: the TF2 class the merc will play, one of `scout`, `soldier`, `pyro`, `demoman`, `heavy`, `engineer`, `medic`, `sniper`, `spy`. The API sends the newer of two: the class they last played on a Renown server, and the class they last set with `POST /api/renown/party/class` (the site has no control that sends it yet). The parser also takes `classId` or `class`, and short names (`demo`, `engie`). Without it the merc stands as the class the squad lacks most (Soldier, then Medic, Heavy and on), in full colour, and the tag and plate name no class.
- **`damage`** and **`robots`** on each `debrief.squad[]` of `GET /api/renown/match` - damage dealt to robots and robots destroyed in the run, whole numbers. The MVP is the merc with the most damage; without the numbers, the merc whose ribbon is for damage. `classId` there is already sent.

Example data: `tools/dev-mock-party.ts` gives each example merc a class (`MOCK_CLASS=` with nothing after it leaves the signed-in merc without one), and `tools/dev-mock-debrief.ts` (`/match?runId=example`) has damage and robots for a full squad; `example-loss` shows an answer without them.

## Lobby background: the live map

Picked on the Loadout's Lobby backgrounds shelf (`/loadout#lobby`, `lobby/lobby-looks.tsx`); the main menu has no Background button. The choice is an equipped cosmetic (slots `lobby` and `loading`), see [Cosmetics](./cosmetics.md#lobby-backgrounds-and-loading-screens).

Each mission gets one of the best three spots of its map, kept in local storage.

- **Files:** `tools/map3d` turns a map's `.bsp` into `<map>.glb` (world, props, the bomb hatch and the other model entities that show when a round starts, the 3D skybox stood at full size around the map, sky, spectator shots, the map's sun and fog) and `<map>-light.webp` (the map's baked lighting), in `apps/web/public/assets/maps/3d`. A map is 3 to 14 MB and loads only in the lobby; all 28 come to about 208 MB.
- **Which maps:** 23 MvM maps, listed in `MAP_SCENES` (`apps/web/src/components/lobby/map-backdrop.tsx`): the 7 stock MvM maps and the 16 Workshop maps. Each has squad spots fixed by hand in `lobby-spots.ts`, and `lobby-spots-geometry.test.ts` fails for a listed map without one. The 5 advanced missions on stock PvP maps show a stock MvM map instead (`LOBBY_STAND_INS`): Badlands on Big Rock, Upward on Coal Town, Foundry on Mannworks, Viaduct on Rottenburg, 2Fort on Decoy. Their card, name and order sheet keep their own map. A map added later shows its photo until it is converted and has a spot.
- **Packed maps:** most Workshop maps are packed (LZMA). The converter reads them from an unpacked copy it writes next to the output and deletes when done.
- **Shots:** a map without spectator cameras (Yucatan) gets shots made from the defenders' spawns, the bomb and midfield, looking across the map.
- **Checking a map:** in development, `/?lobbyMap=<map id>` shows that map behind the lobby whatever the mission. Production builds ignore it.
- **Fallback:** the map's photo stays underneath until the first frame is drawn, and stays for good without WebGL, with Save-Data, or for a map with no 3D version. A map with no good spot falls back to its first spectator shot.
- **Add a map:** from `tools/`, run `python -m map3d.convert <stock map name or path to .bsp> --bun <bun>`, then add a spot for it to `lobby-spots.ts` and its name to `MAP_SCENES`. Workshop maps download with SteamCMD (`+login anonymous +workshop_download_item 440 <workshop id>`). The converter needs `srctools`, `numpy` and `pillow`.
- These files are made from Valve's and the map makers' files. They are shown in the lobby only and never sold.

## Ping and matchmaking settings

**The rule** (game-data `matchmaking-settings.ts`):

- Without any ping data the queue seats exactly as before pings.

**Pings.** The browser times each region through a probe in the same metro (game-data `regions.ts`), and the site sends the latest numbers to the party API every 30 seconds while the player is in a party with others or in the queue, and with the start of the queue. The API takes known regions only, whole ms from 1 to 2000, one report per player per 10 seconds. Pings and limits are shown to the player's party only, never in public answers, and go when the member leaves.

**Where a server runs.** The plugin sends two optional ConVars with its heartbeat:

| ConVar | Example | Meaning |
| --- | --- | --- |
| `renown_server_location` | `nbg1` | The Alchemy location id: `fsn1`, `nbg1`, `hel1`, `ash`, `hil` or `sin`. Without it the server has no region and passes every limit. |
| `renown_ping_url` | `https://nbg1-03.example.net/renown-ping` | An https address on the game host that answers `204 No Content`. With it, the ping by a Join button times the server itself; without it the site times the location's metro and the number reads "about". |

A value the API would refuse is left out of the heartbeat with a line in the server log, so a typo never stops the server reporting. Ship the API before the plugin.

**The ping responder** (for whoever runs the game hosts): `GET` on the path of `renown_ping_url`, any query string ignored, answers `204` with an empty body, no redirects, no cookies and no CORS headers (the browser sends it as `no-cors` and only times it). It must answer from the game host itself over https with a valid certificate, quickly, and allow a few requests a minute per player.

| Route | Who | What |
| --- | --- | --- |
| `GET /api/renown/matchmaking-settings` | signed in with Steam | `{ "pingLimit", "inviteMode", "ignoreInvites", "autoQueue" }` - `pingLimit` is `null` (off) or 25 to 350, `inviteMode` is `freely`, `request` or `invite_only`. |
| `PUT /api/renown/matchmaking-settings` | signed in with Steam | Only the fields that changed; one left out keeps its stored value, and every field at once works too. Answers all of them. Twice a second at most (429 otherwise). A new limit counts for a ticket already waiting. |

Settings live in the `renown_matchmaking_settings` collection, one row per Steam ID.

### Party routes

All take a signed-in Steam account and refuse requests another site made a player's browser send. Changes are `POST` with a JSON body and return the same answer as `GET /api/renown/party`.

| Route | Body | What |
| --- | --- | --- |
| `GET /api/renown/party` | | The party, invites to other parties, the queue and the lobby. Keeps the player's place. `?idle=1` says nobody used the site for a minute, so an idle leader can hand the lead on. |
| `GET /api/renown/friends` | | The player's Steam friends, who can be invited, the party each is in with its invite mode (`party`), and who ignores invites (`takesInvites: false`). |
| `/api/renown/party/create` | `{}` | Makes a party with the player as leader. |
| `/api/renown/party/invite` | `{ "steamId" }` | Invites a Steam friend with a Renown account. |
| `/api/renown/party/join` | `{ "partyId" }`, `{ "code" }` or `{ "friend" }` | Accepts an invite, uses the link, or joins a Steam friend's party from the friends list as its leader's invite mode allows (a request in `request` mode, refused in `invite_only`). Leaves any other party. |
| `/api/renown/party/request` | `{ "steamId", "accept" }` | Leader only. Lets a friend who asked to join in, or declines. |
| `/api/renown/party/decline` | `{ "partyId" }` | Declines an invite. |
| `/api/renown/party/leave` | `{}` | Leaves the party. |
| `/api/renown/party/kick` | `{ "steamId", "invite"? }` | Removes a member (leader only) or takes back an invite (the leader or whoever sent it). With `"invite": true` it only takes back an invite: a friend who accepted it just before stays. |
| `/api/renown/party/promote` | `{ "steamId" }` | Leader only. Hands the lead over. |
| `/api/renown/party/selection` | `{ "entryIds", "pick" }` | Leader only. `pick` is `chosen` or `uncompleted`; up to 32 entries. A change stops a running search, and on a ready match it counts as the leader's decline. The same pick again changes nothing. |
| `/api/renown/party/want` | `{ "entryId", "want" }` | Any member but the leader. Suggests a mission (`want: true`) or takes it back. 3 at a time. |
| `/api/renown/party/queue` | `{ "pings"? }` | Leader only. Starts the queue, with the leader's latest pings per region when the site has them. |
| `/api/renown/party/ping` | `{ "pings" }` | The player's latest ping per region, for their party and their ticket. Once per 10 seconds. |
| `/api/renown/party/queue/leave` | `{}` | Any member. Leaves the queue. |
| `/api/renown/party/closed` | `{}` | The site sends it as its page closes, while the party is in the queue: the party does not wait for this member. Answers `{ "ok": true }`. The next ask takes it back. |

Parties live in the `renown_parties` collection, and the orders to game servers in `renown_server_orders`.

Only a server in the pool is ordered to load a mission: one on a playlist (`renown_playlist` set to a playlist id) or on Attack on Teufort (`renown_playlist "aot"`, heartbeat `serverType: "aot"`). A server with `renown_playlist ""` is off the pool: the planner never orders it and it never asks for orders.

**One pool.** An empty server of another playlist (no players, no order, no crew or held slots, no run under way) can be taken over: when no server of the playlist itself will do, the queue orders it a mission of this playlist (the group's own, else the window's first). The playlist route then answers its old playlist with `switchPlaylist`, and the plugin switches like `sm_renown_mode` (until restart) and loads the ordered mission. While it switches, the server counts on its new playlist only. It counts in the lobby's `servers` of every playlist that could take it, so a player can queue whenever a free server exists anywhere. The 409 "All servers are full right now" comes only when no server is free and none can be started. An empty server that names itself (its server id and sync token, sent only to the API the token belongs to) asks the playlist route every 15 seconds for orders. Alchemy pools are still per playlist.

**Server types.** Every server can run every type: the 10 playlists and Attack on Teufort (`aot`). The catalog is `SERVER_TYPES` in `packages/game-data/src/server-types.ts`. Each type has the seats it gives players and the slots it needs: players plus robots (22) plus 2 spare. Every server launches with the same config, 64 slots (`SERVER_SLOTS`), and every map and popfile, so any type fits. The heartbeat sends `slots` (the server's `maxplayers`); the planner never orders a server into a type that needs more slots than it reports. A report without `slots` (an older plugin) is taken as able. The heartbeat also sends `aotReady`: the AOT build is loaded and a map of `renown_aot_maps` is installed. No server is moved to AOT without it.

**Who decides the type** (`apps/server/src/server-pool.ts`, in this order):

1. A busy server never moves: players on it, a crew hold, slots promised to a ticket, or a run under way.
2. An empty server follows its queue order first (`switchTo`). Its next ask drops an order whose party is gone: the mission came up over 2 minutes ago, or did not load in 4, and the queue holds no slot on the server.
3. An empty server with no order keeps the walk-in types covered. Walk-in types are the drop-in playlists (Expeditions) and AOT (`WALK_IN_SERVER_TYPES`). When a walk-in type has no fresh server, one free server moves to it: first from the type with the most servers, ties by server id, never the last server of a walk-in type, never a server without the slots. Every server works out the same moves from the same reports, so two servers never both move for one gap. Only a server whose plugin sends `slots` is moved this way; an older plugin stays on what its cfg runs. A fresh server off the pool (an older AOT server, `renown_playlist ""`) never moves but keeps its walk-in type covered. A report older than `SEAT_FRESH_MS` (75 s) counts for nothing.

The answer comes back on the playlist route as `switchPlaylist` (a playlist id or `aot`). An AOT server asks `GET /api/renown/playlists/aot/server?serverId=&map=` with its sync token; the reply is `{ playlistId: "aot", switchPlaylist }`. A plugin too old to know a type ignores it.

## Queueing from a server

A merc can queue while they play on a Renown server, but not in the middle of a wave (`apps/server/src/services/queue-wave.ts`). The live report (`POST /api/renown/server-live`) says so: its `phase` is `wave` and the merc is on the team, not joining or in spectator.

- **The refusal.** A new queue (the party's, the playlist's and Queue again) answers 409 with who is in a wave. A ticket already in line, a match that was found and `rejoin` are never checked. The server log has `Refused a queue: 1 of 3 mercs are in a wave`.
- **The button.** The party answer carries the same line as `waveBlock` (null when nobody is in a wave). When a wave starts or ends the mercs on that server get the queue event, so the button follows at once. A leader on no server sees it with the next poll.
- **A quiet server.** A report counts for 30 seconds by the API's own clock (`WAVE_FRESH_MS`). After that, or when the read fails, nobody is held back.
- **No surprise move.** `onServer` on the playlist ticket is true for a merc who queued from a server and is still on it. The site then does not open TF2 by itself. The party's Join Now always waits for a press.

## Staying together

- **Held slots.** For `renown_crew_hold` seconds (5 minutes by default, 0 turns it off) the server keeps a slot for every crew member who is not on it: through the map change, after a crash, or after a look at the website. A stranger who would take a held slot is turned away with a message saying when to try again. Crew members always get in.
- **When it ends.** The hold ends when its time is up, or once no crew member has been connected for a minute, so an empty server is never kept closed. An admin can end it with `sm_renown_crew_release`.

The server list counts both kinds of kept slot in `heldSlots`: these, and the ones the queue gave a party that is still on its way (#945). It says how many, never for whom. A merc who arrived is not counted again, and one who has both kinds counts once (`untakenSlots` in `matchmaking-crew.ts`, which the queue uses too). A queued merc's own Join goes by their ticket, so a full count never stops them.

The server reports the held slots with its heartbeat (`crewHeld`, `crewHeldUntil`), and the party and queue answers carry the offer as `rejoin`. Ship the API before the plugin: an older API refuses a heartbeat with these fields.

## Crashes, leavers and no-shows

**Penalties are off for now** while matchmaking is mended (#84): the tunable `party.queuePenalties` (Admin: "Queue penalties") is false by default. Off, no offence is recorded, old ones are ignored, nobody gets a cooldown, and the Play screen's note under Cancel stays away. Held seats work the same either way.

Rules live in game-data `conduct.ts` and `short-handed.ts`, the plugin side in `renown/shorthanded.inc` and `renown/inbound.inc`.

**A crash is not an offence.** A merc who drops out of a squad run (Missions, AOT, Gauntlet) keeps their seat for `renown_reconnect_grace` seconds, 3 minutes by default. While a seat is held, an empty server takes no update, map change or other playlist (#698).

**Before the first wave there is no run to leave.** The game server sets a run up at every map start. A merc who drops out, or goes to spectator, before the squad began its first wave keeps the seat for the same grace and the seat then opens for the queue, but no leave is reported (`g_SeatEarly` in `renown/shorthanded.inc`).

**A full server keeps the slot.** Outside a squad run (a free-for-all Expedition, between runs), a RED merc who disconnects while the humans connected plus held slots reach `tf_mvm_max_connected_players` keeps their slot for the same grace, in every MvM mode. The hold is flagged `g_SeatFullOnly`: the crew admission check turns strangers away and the heartbeat reports it as `crewHeld` like any held seat, but when the grace runs out the slot just opens. No leave is reported, `openRedSlots` is not raised, and a run's end leaves it to its own grace. Going to spectator outside a squad run holds nothing: the merc still has their slot.

**A server that dies before the merc joined** (#909). A ready match on a server the API has not heard from for 3 minutes (`ONLINE_WINDOW_MS`) is let go: the notice closes, and the merc searches on with their place in line (`letGoOfGone` in `apps/server/src/services/queue-seats.ts`). Cancelling a match on a server that has not reported for 75 seconds (`SEAT_FRESH_MS`) is no offence, and neither is missing it.

**When the grace runs out** the seat opens. The game server reports the leave to the API (`POST /api/renown/server-leaver`, reason `left`; `afk` when the merc is still on the server in spectator; `crash` when their connection timed out, which counts no offence), and its heartbeat reports the open seat (`openRedSlots`, with `runInProgress`, `wave` and `waves`) so the queue sends a reinforcement before it opens a new server. A held seat counts once there, also while its merc stands in spectator, and a merc whose connection is lost from spectator is a `crash` too. A reported merc who is back on the team in the same run takes the leave back (reason `back`, sent once). The reports go one at a time and in order: one the API does not take because it restarts is sent again for up to 10 minutes, also after a map change, but not after a plugin reload (`renown/seat_leave.inc`). A run that ends while a seat is held lets it go without an offence, and that merc keeps a slot with the crew for the next run.

**AFK mercs are moved out** (#198, `renown/afk_kick.inc`). It uses the AFK clock of the run (`renown/wave_afk.inc`), once a second and only while a wave runs. The upgrade zone, an open web window and dead time pause it; a break pauses it too. Input, chat and voice commands start it over.

| Cvar | Default | What it does |
| --- | --- | --- |
| `renown_afk_kick` | 180 | Seconds AFK before a merc is moved out, 0 is off, 60 is the least |
| `renown_afk_kick_expedition` | 360 | The same in an Expedition |
| `renown_afk_warn` | 30 | Seconds of warning before it, at most half the limit |
| `renown_afk_kick_exempt_staff` | 1 | Staff (generic admin flag, or the override `renown_afk_exempt`) are never moved out |

The merc is disconnected, because a spectator still takes a slot. The seat in a squad run opens without the 3 minute grace, reported with reason `afk`, and the crew keeps no slot for them. The last merc on a server stays. The configs set `mp_idledealmethod 0`, so TF2's own idle check does not act on breaks. The server log has a line for the warning, the move and the merc who takes the slot, each starting with `afk:`.

The party and queue answers carry the standing as `conduct` (`cooldownUntil`, `line`, `offences`, `nextCooldownMinutes`, and `counts`, set while an offence would count for this merc). Offences are kept in `renown_leavers`, one record per merc. Admins see them at `GET /api/renown/admin/leavers`.

## Backfill before a run

The heartbeat answer names the queue's roster for the server: `queued`, every merc the queue holds a slot for there (match ready, hold not expired, arrived or not), and `inbound`, those of them not arrived yet. Both come from one query (`serverRoster` in `apps/server/src/services/queue-tickets.ts`), at most 10 each, and a failed read sends empty lists. The plugin keeps them as one roster (`renown/inbound.inc`). Nothing a client sends adds to it: it is only ever the API's answer on the server's token-authenticated heartbeat.

**A mission the queue started waits for the mercs' own F4** (#333), before wave 1 and after a cleared or lost wave, as a Raid, an Escort and a Gauntlet do. An away merc holds nobody for long: the first F4 starts TF2's 150-second timer and the wave starts when it runs out. The server log says who started each wave: `Renown: wave 1 started in a queue run, 2 of 2 mercs ready with F4, the first 14 s before`.

**With `renown_queue_auto_ready 1` the server readies them** (`renown/queue_run.inc`, `renown/auto_ready.inc`; 0 by default and in every server profile). Once a merc the roster names is on the server, the server holds a queue run. It outlives map and mission changes and lost waves, and ends once nobody has been on the server for the crew hold's empty grace. In a queue run, between waves, once nobody on the roster is still waited for, every merc on the mercs' team (RED, BLU on an AOT Attack mission such as Invasion) who is alive and has a class is readied by the server, a friend who joined without the queue too. Solo, that is as soon as the merc is in; a party of three, when the third is in. The ready is the one F4 sends (`tournament_player_readystate 1` run by the server), once per merc per break: once the game shows a merc ready, the server leaves them alone until the next break. Expedition and Gauntlet keep `renown_expedition_auto_ready`. Renown's own RED bots still ready last.

**A roster is only trusted fresh.** A merc who joins makes the server send a heartbeat at once, at most one every 5 seconds on top of the 30-second ones, in sequence order. Until a heartbeat sent after the latest join is answered, nobody is readied. With no answer (the API down), the roster the server holds counts again `renown_inbound_hold` seconds after the join, in a run already known as a queue run. A server that never heard from the queue (a join from the server browser or `steam://connect`, a private server the queue did not fill) is not a queue run: mercs press F4 as in stock MvM. A Raid or an Escort is never readied by the server, queue run or not (`GetRenownAutoReadyRule`, #101): its one wave is the whole mission, so the mercs upgrade and press F4.

**Who is still waited for** is `CountRenownInboundWaiting`: a merc on the roster who is not in play, for at most `renown_inbound_hold` seconds (2 minutes by default, 0 turns it off) from when the server first heard of them. A no-show holds the others that long, then the mercs who are in are readied. While anyone is waited for, a ready-up by hand that would start the wave is held back too, and the server readies that merc once everyone is in or the wait ends. TF2's own 150-second countdown, which starts once some mercs are ready, still runs as usual.

**Who of a party is in the server** is `arrivedAt` on each member of the party answer (`GET` and `POST /api/renown/party`): when that member's game client joined the server the queue sent the party to, ISO 8601 UTC, or null. It is stored on the party document for its current match (`arrivals`, `apps/server/src/party-arrivals.ts`), so it lasts the mission, not only the ticket's 45-second hold. The game server's arrival call sets it, for a ticket of that party whose slot on that server is ready and held; a repeated arrival keeps the first time. It goes back to null when the party leaves the queue or is matched again, when the member leaves the party, when the server's live match report shows another run or a won run, and for a member that report no longer lists. Only members of the same party see it. The Play screen's green check reads it, in a party of two or more, never solo.

## Private servers

A Renown Pass holder takes an empty public server out of the queue and picks who may join it. The queue never seats anyone on it until it goes back. Rules, routes and how to test: [private-servers.md](./private-servers.md).

A party that starts a Mission workshop mission takes a server out of the queue the same way, for one run: [workshop-missions.md](./workshop-missions.md).

## Servers on demand

`RENOWN_FLEET` picks where servers come from when players are left over.

| Value | Meaning |
| --- | --- |
| `off` (default) | Nothing is started. Players queue for the servers that are up. |
| `simulated` | Pretends to start a server after 20 seconds. For development only. Ignored in production. |
| `alchemy` | Wakes a sleeping server on Alchemy Game Cloud. |
| `azure` | Starts one Azure machine when players wait, and releases it when its server sat empty (#1196). |

### Alchemy setup

Each playlist has a fixed pool of Alchemy servers. A pool server is set up once and then sleeps. The queue only wakes it. Alchemy puts it back to sleep after it sat empty.

For each pool server:

1. Create the server on Alchemy with TF2, the Renown plugin, its `renown_sync_url`, `renown_sync_token` and `renown_playlist`.
2. Set `renown_server_id` to the name or slug of the Alchemy server. The queue ties a report to its Alchemy server by that name.
3. Add that id to `RENOWN_SYNC_SERVER_IDS` on the API.
4. Keep auto-hibernate on with at most 60 idle minutes. The queue never wakes a server that would not go back to sleep.
5. Keep `tf_allow_server_hibernation 0` (it is in `renown.cfg`). An empty TF2 server that hibernates stops reporting, and the queue would give up on it.

Then set on the API:

| Setting | Example | Meaning |
| --- | --- | --- |
| `RENOWN_FLEET` | `alchemy` | Turns the fleet on. |
| `ALCHEMY_API_KEY` | `agc_...` | A key limited to the pool servers with the `power` permission only. |
| `RENOWN_FLEET_SERVERS` | `missions=id1,id2;expeditions=id3` | The Alchemy server ids of each playlist. |
| `RENOWN_FLEET_DAILY_WAKES` | `60` | Starts per day for all players together. `0` starts none. |
| `ALCHEMY_API_URL` | | Only for an Alchemy that is not the hosted one. Must be https. |

### Azure setup

One Azure machine with one Renown game server, which can run every playlist (`azure-fleet.ts`). With nobody playing the machine is deallocated, so only its disk and its address are billed. A machine that is only stopped is billed in full, so Renown never stops one: it deallocates it.

1. Make an app registration with a secret, and give it a custom role on that one machine with these actions only: `Microsoft.Compute/virtualMachines/read`, `Microsoft.Compute/virtualMachines/instanceView/read`, `Microsoft.Compute/virtualMachines/start/action` and `Microsoft.Compute/virtualMachines/deallocate/action`.
2. Let the game server start with the machine, and install waiting plugins and maps before the game starts.
3. Turn off anything else that starts the machine. It would undo each release.
4. Add the server's id to `RENOWN_SYNC_SERVER_IDS` on the API.

Then set on the API:

| Setting | Meaning |
| --- | --- |
| `RENOWN_FLEET` | `azure` turns it on. |
| `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET` | The app registration. |
| `RENOWN_AZURE_VM` | The machine's resource id, `/subscriptions/.../virtualMachines/...`. |
| `RENOWN_AZURE_SERVER` | The `renown_server_id` of the game server on it. |

With one of them missing nothing is started or released, and the API log names it.

- **Start.** The first player who waited 8 seconds starts it, within the start limits below. The site counts down from 5 minutes, and after one start from the time that one took. Players are seated on the first heartbeat of the new run. The log then has one line: `The game server reported 210 s after its start, 214 s after the queue asked for it`.
- **A start that fails.** A refused start is sent again after 30 seconds, and one that did not take after 90. After three tries, or 10 minutes without a heartbeat, it has failed: everyone who waits for nothing else leaves the queue with a message (`queue-give-up.ts`), owners and admins get one notice, and nothing is started for 15 minutes. A machine that runs without a heartbeat is not started again and not released, as people may be on it. Look at it by hand.
- **Release.** After 10 minutes of heartbeats with nobody on, no slot held and nobody in the queue for it. A gap of 3 minutes between heartbeats, or one older than a minute, starts the time again. Right before the release the API reads the database once more (`server-release.ts`): anybody in the live report (it has spectators, a heartbeat counts none), a held slot, a private game or a workshop mission keeps the machine on, and so does a read that fails.
- **Tags on the machine.** With `ryu-guard-state` set to `stopped` (the cost guard keeps it down) a start fails at once and is not sent. With `renown-hold-until` set to a time such as `2027-01-02T03:00:00Z` the machine is not released before then: a script that updates the server sets it first and removes it after.
- The server cap works as a switch here: 0 starts nothing.

### What keeps the bill small

Alchemy bills a woken server for at least one hour, so the queue leans toward waking too little.

- One server at a time per playlist, and none while another comes up. A woken server counts as coming up until its game reports to Renown after the wake. A report from before it slept does not count, and nobody is seated on it.
- A server is started only for a player who waited 8 seconds, so a misclick starts nothing.
- One player gets 2 starts an hour and 6 a day. All players together get `RENOWN_FLEET_DAILY_WAKES` a day.
- While Alchemy does not answer for a server that may be coming up, no other server is woken.
- A server that came up and never reported is left asleep for an hour, then two, then four, up to a day.
- A failed wake is not repeated for 30 seconds, and a refused one not for a minute. A wake that failed without a clear answer may have started the server, so it counts against the start limits.

- An empty server goes back to sleep before its next paid hour starts (`alchemy-fleet-idle.ts`). Every heartbeat tells the API whether anyone is on the server. A server with nobody on it, no slot held for a crew and nobody queued for it or on the way stays up while its paid hour lasts, ready for the next party. Once it has been empty for 3 minutes and its paid hour ends within 5 minutes, Renown puts it to sleep. Alchemy's own idle sleep stays on as the backstop. Always-on Expedition servers, servers with auto-hibernate off and servers outside every pool are never put to sleep this way.
- A server Renown put to sleep is marked on its last report (`asleepAt`, `server-sleep.ts`), which still looks fresh for up to 3 minutes. From then on the server list, the live counts, the watch page, private servers and workshop missions leave it out (#944). The first report of its next run ends the mark, so a woken server is offered at once. A report from on its way down does not: it still counts on from the last one. A server that has a merc on, or still reports 2 minutes later, did not sleep and shows again.

The counts of starts live in the memory of the API process and begin again when it restarts. The queue assumes one API process. The time a server was woken is worked out from its heartbeat count, so a restart of the API does not lose it.

### Server cap

A hard cap on how many on-demand servers run at once, across every playlist. Admin sets it on the admin page under **Game servers, Server cap**. It is 10 until someone sets it, and it can be 0 to 1000.

- While that many servers run or start, no other server is woken. The lobby shows the playlist as busy, and queued players keep their place until a server frees up.
- **Stop new servers** sets it to 0: nothing starts until it is raised again.
- Lowering it never stops a running server or kicks a player. Each one goes back to sleep by itself when it is empty, and the next start waits until the count is under the cap.
- A server counts while it is awake, starting or going to sleep, and from the moment its wake is sent. A server Alchemy does not answer for counts as running, so a failed read never lets more start. A server id the API key does not have counts as nothing.
- One count and its wake happen at a time, so two playlists never both take the last place.
- A new cap holds for the next start at once. The API reads the saved cap again every 5 seconds, and while the database cannot be read the last cap read holds.
- The panel shows what runs now per playlist, refreshed every 15 seconds, and the last changes with who made them. The API keeps the last 50 changes.
- `RENOWN_FLEET=simulated` keeps under the same cap, so it can be tried locally.

| Route | Who | What |
| --- | --- | --- |
| `GET /api/renown/admin/fleet` | admin | The cap in force, whether it was set, who changed it when, and what runs now. |
| `POST /api/renown/admin/fleet` | admin | Body `{ "from": 10, "maxActive": 8 }`, with the cap the page showed in `from`. Saves the cap and notes the change, or answers 409 when another admin changed it meanwhile. A cap of 0 needs no `from` and is never refused for that. |

The daily start limit above still applies on top of the cap.

## Local preview

`bun tools/dev-mock-api.ts` scripts the whole flow without a database: a signed-in merc who queues searches for 8 seconds, a server "starts" for 20 seconds, then a slot is held. Set `MOCK_SIGNED_IN=1 MOCK_EMPTY=1` to see it, and `MOCK_FLEET=off` for a deployment without on-demand servers.
