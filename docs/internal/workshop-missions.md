# Workshop missions on Renown servers

A party starts a shared Mission workshop mission on a Renown server from the mission's page, `/workshop/<id>`. One server is theirs for that run. The run pays nothing: no XP, drops, stats, contracts or records, because anyone can make an easy mission.

What a mission is, and how it becomes a popfile: [nav-and-population.mdx](./nav-and-population.mdx#mission-workshop).

## Where it lives

| Part | File |
| --- | --- |
| The run of a server, its steps and its end | `apps/server/src/workshop-run-store.ts`, collection `renown_workshop_runs` |
| Who may start, and which server is taken | `apps/server/src/workshop-run-start.ts` |
| What the page shows | `apps/server/src/workshop-run-answer.ts` |
| The refusal of everything such a run reports | `apps/server/src/workshop-run-guard.ts` |
| Routes | `apps/server/src/routes/player-mission-play.ts`, and the order in the answer of `routes/game-server-heartbeat.ts` |
| The file a server gets | `renderPlayerMissionServerPopfile` in `packages/game-data/src/player-mission-popfile.ts` |
| The start button | `apps/web/src/components/workshop/mission-play.tsx` |
| The game server's side | `renown/player_mission.inc`, `player_mission_load.inc`, `player_mission_pop.inc` |

There is one document per server. Its private flag (`server-access-store.ts`) follows it, with `workshop:<order>` as `owner`. All of it is in the database, so a refresh, another tab or a restart of the API shows the same run.

## Routes

| Route | Who | What |
| --- | --- | --- |
| `GET /api/renown/player-missions/:id/play` | signed in with Steam | `{ blocked, free, party, run }`: why this merc cannot start it, whether a server is free, the party's size, and the run. |
| `POST` on the same path | the party's leader | Starts it. Asked again, it answers the run there is. |
| `DELETE` on the same path | the merc who started it | Stops it. Asked again, nothing changes. |
| `GET /api/renown/server-workshop-mission?serverId=..&order=..` | a game server, with its token | The mission's file. 410 when the order is over or the mission is no longer shared. |

A merc can start 6 times a minute and 40 times an hour.

## The rules

**Which mission.** Only a shared one that staff did not take down, and the shared copy, never the draft. That is checked at the start, and again when the server fetches the file.

**Nothing the maker typed reaches a server.** The file has the map, the credits and the waves, and one comment line that the API writes. The game server checks the whole file before TF2 reads it.

**Which server is taken.** First the one the party is on, when nobody else is on it and the first wave has not started. The rest of the party may still walk in while it loads (#891). Else an empty public one, chosen as a [private server](./private-servers.md) is: no merc, no run, no held slot, no order or seat promised by the queue, no admin hold, not put to sleep since its last report, and `privateServers.keepPublic` other public servers must be left. With one game server in the pool, an empty server is taken only when that tunable is 0. A server is taken only when its plugin said in its heartbeat that it plays workshop missions, so an older plugin is never chosen.

**One each.** No merc is in two open runs; a unique index holds that. The party is the one at the start: a merc who joins it later is not on the server's list.

**The steps.** The next heartbeat is answered with the order, within 30 seconds. The game server changes to the map, fetches the file and has TF2 load it. Only when it says that TF2 plays the mission does the page show the way in. If a stranger was on the server first, it stays theirs and the page says so.

**The end.** Won, stopped by its starter, refused by the server, or out of time: 4 minutes to load, 10 minutes for the first merc, 3 minutes with everyone gone, or a server that stopped reporting for 3 minutes (10 when mercs were on it in its last report). The page tells why for 10 minutes. The server stays private until it is off the mission, 15 minutes at most, so the queue seats nobody in the rest of such a run.

**It pays nothing, twice.** The plugin pauses the whole map as with cheats on. Apart from that, the API answers 409 to every report that earns or records something, from the moment the server got the file, and as long as its heartbeat names a workshop mission. What mercs earned on that server before still counts.

**Loaded without an order.** The same pause starts when a workshop mission is loaded on a map some other way, before its first wave pays. What the mercs earned on that map until then is saved first. It holds until the next map, also when another mission is loaded in between. Once everyone has left, the server starts its map again.

**Older versions.** The plugin sends the fields of this feature only after an API answered with them, and stops when an API refuses them. The page shows no start section when the API does not know the route.

## Try it

- Preview: `MOCK_SIGNED_IN=1 MOCK_MISSION=free|party|member|full|closed bun tools/dev-mock-api.ts`, then open `/workshop/examplemiss1`.
- On the live site: share a mission, start it from its page, and read the game server's log. These lines follow each other:

```
Renown takes workshop mission <id> on <map> (order <order>, <n> mercs here)
Renown set workshop mission <id> on <map>, ready for its party (order <order>)
Renown loaded workshop mission <id> on <map>: TF2 plays <map>_workshop_<id>.pop, <n> waves (order <order>)
Renown workshop order <order> is done: <why>
```

- For a mission that was loaded without an order the log has this line:

```
Renown: workshop mission <map>_workshop_<id> was loaded on <map> without an order; no progress counts until the next map
```

- Tests: `workshop-run-routes.test.ts` and `workshop-run-life.test.ts` in `apps/server/src`, `mission-play.test.tsx` on the web, `player-mission.test.ts` in game-data, and the self-test in `player_mission_tests.inc`.
