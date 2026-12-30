# Rotations and maps: internal notes

Moved out of the player guide (docs.renown.tf) on 7 Dec 2026. Not built into the site.

## Introduction (original opening paragraph)

The portal always answers one practical question first: where are we going today? Season 0 starts with the stock TF2 MvM map and mission pool described in the [Mann vs. Machine mission reference](https://wiki.teamfortress.com/wiki/Mann_vs._Machine_mission), then adds workshop candidates only after they have been installed and tested. Renown rotates maps by UTC date and attaches the matching mode and contract to that map. The same map ID is used by the server, contract board, and website, so a player never accepts a job for one map and loads into another.

## Rotation cadence

Original table and paragraphs (the public page now follows the playlist schedule in `playlists.ts` and the admin config defaults: `dailyExpeditionCount` 2, `weeklyMissionCount` 5, `rotationPool` `mixed`; weeks start Tuesday 00:00 UTC, `packages/game-data/src/lib/rotation-calendar.ts`):

| Cadence | What changes | Player-facing result |
| --- | --- | --- |
| Daily | One Mission route plus one or two Expedition routes | A compact job board that always has multiple ways to play. |
| Weekly | Five distinct Mission routes, including AOT routes when selected | A reason to return to several different maps and finish longer contracts. |
| Season | The season contract catalog, level track, titles, and pass rewards | Persistent goals that outlast one daily map. |
| Live 2x event | A random, time-limited multiplier scoped to a server, mode, or map | The portal and MOTD mark the active event and its remaining time. |

Daily selection uses the UTC calendar, not the server's local clock. A reconnect does not reroll the map. Weekly Mission data resets on Tuesday in the portal schedule. A live 2x event is an independent server event, so it can occur during a daily or weekly rotation without changing the selected map. AOT is a map/route family inside both queues, not a separate player-facing mode.

The seeded finite routes use real MvM mission names rather than generated labels:
the current stock examples include **Machine Massacre** on Mannworks and **Bone
Shaker** on BigRock. Normal-map AOT routes keep their breach objectives and
names, but are offered by the same Missions and Expeditions pool as MvM routes.

The mission catalog covers 29 stock `tf_mvm_popfile` routes. Each route carries
its own clear, final-wave, and signature-objective contracts; the active map and
popfile are detected server-side, so two missions on the same map never share
progress accidentally. The detector follows Titan's proven MvM pattern: it uses
the live popfile cvar first, then `tf_objective_resource` as the replication-safe
fallback. That same resource supplies the current and maximum wave counters for
wave records and completion thresholds.

The menu presentation also follows the UTC holiday calendar automatically. The
Foundry MvM scene is the default; Scream Fortress takes over from October 1
through November 7, Smissmas runs from December 1 through January 7, and the
summer operation runs from July 1 through August 14. These are presentation
themes based on TF2's holiday conventions; the server still enables the Renown
spell system on every map and does not gate combat power behind a holiday.

## Rotation rounds and clears

The API strikes the payout when a game server reports the won run (collection `renown_rotation_clears`, key `steamId:entryId:roundKey`) and hands it to the next sync of that merc as a `contractXp` item of kind `clear`. The game pays it like contract XP and says so in chat. A run won after its mission rotated out counts for the round it began in (`firstSeenAt` in `renown_run_sessions`). The party answer lists `cleared` (this round) for the merc and each member, and `clearedBefore` (earlier rounds only) for the signed-in merc. Rules: game-data `rotation-clears.ts`; server `rotation-clear-store.ts`, `party-rules.ts`.

## Current map catalog

### MvM maps

The Season 0 MvM rotation starts with stock TF2 content and supports Missions and Expeditions:

- Workshop maps: the Workshop catalog in `packages/game-data/src/workshop.ts` (written by `tools/workshop-import.ts`). Only a map there can be switched on.

Workshop maps must be installed on the dedicated server, along with every asset they require. The [TF2 MvM Workshop](https://steamcommunity.com/workshop/browse/?appid=440&browsesort=toprated&section=readytouseitems&requiredtags%5B%5D=Mann+vs.+Machine) is a source of candidates, not a guarantee that a map is balanced or ready for a live rotation.

### AOT maps

The seeded normal-map AOT route pool is:

New maps join the rotation only after the server has a valid spawn plan, a tested objective, and contracts that use the map's real events. A map name in the portal is not enough.

## What a map-specific contract means

Every contract carries a `mapId` and a `mode` as well as its goal and stat key. The event adapter checks those filters before it advances progress. A daily job for `mvm_rottenburg` therefore cannot progress on `mvm_bigrock`, even if both maps produce the same MvM event.

The portal also shows the map's current live event, if one is active. The
event record includes its scope, start and end time, effective multiplier, and
the run records that earned it. Players can see whether the bonus applies to
the server they are about to join.

## Map presentation assets

The web portal keeps local 1920×1080 in-map views for the Season 0 stock MvM
rotation under apps/web/public/assets/maps/. The map card uses those views as
the scenic layer, then applies a left-to-right matchmaking fade and compact
map metadata. This keeps the portal usable when the wiki is
unavailable and prevents a missing remote image from becoming a blank card.

The menu's progression and economy art is local as well: Casual badge shells,
class and slot tokens, the MvM cash mark used for XP, the Australium Bar
premium-currency art, and the spellbook art are under
apps/web/public/assets/tf2/. Source links and ownership notes are recorded in
the asset README.

This separation also makes Workshop maps safe to add. Map content can change without rewriting the contract engine. Operators register the map, add a contract definition, and let the same event pipeline do the accounting.

## Rotation checklist for operators

1. Install the map and its dependencies on every server that can receive the rotation.
2. Register the map ID, origin, mode list, and threat notes.
3. Add daily, weekly, or season contracts with the same map ID.
4. Run a full wave and pickup pass before making the map visible in the portal.

For the contract schema and event filters, read [contracts](./contracts). For the server-side persistence behind the rotation, read [telemetry and sync](./telemetry-and-sync).
