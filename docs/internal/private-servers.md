# Private servers and the Renown Pass

A merc with a Renown Pass takes one empty public game server for themselves on `/private` and picks who may join it. When they close it, or the Pass ends, the server goes back to the public pool after the run in progress.

The Pass costs $4.99 a month (`SHOP_ITEMS` in game-data `shop.ts`). It is not on sale: `SHOP_ITEMS_ON_SALE` is empty, there is no Polar product, and nothing on the site offers it. Until then only an admin gives one. A merc without a Pass sees no button and no link; `/private` itself says that nobody has let them on a server yet.

## Where it lives

| Part | File |
| --- | --- |
| The Pass: who holds one, until when, and the log of every change | `apps/server/src/pass-store.ts`, collection `renown_pass` |
| The rules of a private server | `apps/server/src/private-server-store.ts`, collection `renown_private_servers` |
| What a game server is told: private or not, and the list | `apps/server/src/server-access-store.ts`, collection `renown_server_access` |
| Routes | `apps/server/src/routes/private-server.ts`, `routes/admin-pass.ts` |
| What the site and the API share | `packages/game-data/src/private-server.ts` |
| The page | `apps/web/src/components/private-server/` |
| The game server's side: turns away everyone not on the list | `renown/private_server.inc` |

The claim in `renown_private_servers` is the source of truth. The access record follows it and names the holder as `owner`. A record with no `owner` was set by an admin and no rule here touches it.

## Routes

| Route | Who | What |
| --- | --- | --- |
| `GET /api/renown/private-server` | signed in with Steam | `{ pass, server, invited }`: the merc's Pass, their own server, and the servers other mercs let them on. |
| `POST /api/renown/private-server/open` | a Pass holder | Takes a server. Asked again, it answers the one they have. |
| `POST /api/renown/private-server/list` | a Pass holder | `{ "add": [], "remove": [] }` with 17-digit Steam IDs. |
| `POST /api/renown/private-server/close` | the host, with or without a Pass | Gives the server back. |
| `POST /api/renown/admin/players/:steamId/pass` | admin, second step in the last 30 minutes | `{ "action": "give", "days": 30, "reason": "" }` or `{ "action": "end" }`. A mod gets 403. |

Every change is safe to send twice, and answers the same shape as the `GET`. Giving and ending a Pass shows on the admin Overview and in the staff log with who, when and why.

## The rules

**Which server is taken.** One that reported in the last 75 seconds, is live and public, and has no merc on, no run, no slot held for a merc who dropped out, no order or seat promised by the queue, and no admin hold, and that was not put to sleep since that report. Of those, one of the server type with the most servers, then the lowest id. The choice is made in the queue's own turn, so the queue never seats a party on it at the same moment.

**The public pool keeps servers.** Opening one must leave at least `privateServers.keepPublic` other public servers (a tunable on the admin portal, 1 by default). With one game server in the pool, nobody can open a private one until this is 0.

**One each.** A merc has one private server. While the last one still finishes its run, they cannot open another.

**Getting ready.** The game server hears that it is private in the answer to its next heartbeat, within 30 seconds. Only then does the site show its address. If a merc walked in before that, they were first: the server stays public and the host is told to open another.

**Mercs who were on it without playing.** A merc in spectator does not count as on the server, so it can be taken. When its game server hears that it is private, it turns away everyone in the game who is not on the list, and tells them that the server has just become private. It does so only at that moment, only with a list, and only when nobody plays and no slot is held: an admin who makes a busy server private throws nobody out. A server that became private for a workshop mission turns nobody away either: that mission does not start with a stranger on.

**What the public sees.** Nothing of it from the moment it is taken: the server list, the live counts, the recent matches, the watch page and the queue leave it out, and its mercs and earlier matches with it.

**The list.** 64 mercs at most, the host among them, who cannot be removed. A change reaches the server within 30 seconds. A merc who is removed while they play stays until they leave. The host adds mercs by Steam ID or profile link, from their Steam friends, or their whole party at once.

**Closing.** The host closes it, or the Pass ends or runs out. With nobody on, it is public at once. With mercs on, it stays private with the same list until the run is over, the map or mission changes, everyone left, or 3 hours went by. The list is locked meanwhile, and a new Pass does not reopen it.

**Left alone.** An open server with nobody on for 15 minutes goes back by itself. So does one that stopped reporting for 3 minutes, when the host's page is read.

**Silent with mercs on.** When the last report had mercs on, or slots held for them, the server is kept for 10 minutes without a new one: after an API outage the page can ask before the game server reports again. Meanwhile the host's page shows the last count and no Join button. Close gives a silent server back at once.

**An admin's setting wins.** `POST /api/renown/admin/servers/:serverId/access` ends the host's claim, whichever way it sets the server.

**Servers on demand.** The fleet never puts a claimed server to sleep.

Known limit: the game server turns a merc away when Steam confirms who they are. A stranger who was still loading in when the server became private can still get in.

## Try it

- Preview: `MOCK_SIGNED_IN=1 MOCK_PRIVATE=holder|invited|none|closed bun tools/dev-mock-api.ts`, then open `/private`.
- On the live site: give the merc a Pass on `/admin/players`. When only one game server runs, set `privateServers.keepPublic` to 0 for the test and back to 1 after. The merc opens a server on `/private`, adds a friend, and both press Join. A merc who is not on the list is turned away. End the Pass during a run: the run goes on, and the server is public after it.
- Tests: `private-server-routes.test.ts`, `private-server-silent.test.ts` and `admin-pass-routes.test.ts` in `apps/server/src`, `private-server.test.tsx` on the web, and one way through in `tools/phone-drawers.ts`.
