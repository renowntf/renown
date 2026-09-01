# renown.tf SourceMod 1.12 package

This folder is the server-authoritative TF2 game layer. It reuses the map's
existing MvM population and wave resources; the Renown plugin never creates a
fake enemy for a threat tier. On `player_spawn`, it rolls a Civilian →
Freelance → Mercenary → Commando → Assassin → Elite variant, applies the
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

Normal-map AOT routes are part of the same Missions/Expeditions pool. Renown
loads the selected AOT population file, bridges the normal map into MvM rules,
and uses the SourcePawn Stripper replacement to inject `spawnbot` entities at
map initialization. The archived native Stripper binaries are not deployed;
they predate current 64-bit TF2 support.

The default Renown camera is a server-side shoulder third-person follow view
(`renown_topdown_camera 1`) built with `point_viewcontrol`, `SetClientViewEntity`,
and the `m_nForceTauntCam` third-person flag; the positive right-side shoulder
offset keeps the character to the left of the reticle. It is not the TF2 taunt
camera. Set the cvar to `0` when a server wants the normal TF2 camera. Civilian escort bots use
`models/player/civilian/civilian.mdl`, with its Titan-server material/model
downloads precached at map start.

## Required runtime

- Team Fortress 2 dedicated server with MetaMod:Source and SourceMod 1.12.
- SDKHooks, SDKTools, TF2, TF2 Stocks, ClientPrefs, and DBI (bundled with SM).
- MvM maps and any subscribed Workshop dependencies for the rotations.
- `tf2attributes` for the Solemn Vow enemy-health view and tier combat
  attributes.
- LeGone's EntControl navigation extension (optional preferred provider for
  Renown's random playable-area threat arrivals; it supplies the
  Titan-compatible `EC_Nav_*` cache natives).
- The build also ships the GPL-3.0 SourcePawn NavMesh parser as `navmesh.smx`
  so random playable-area arrivals still work when EntControl is not installed.
- `sm-ripext` (REST in Pawn) for signed JSON sync, server contract config, and
  secure MOTD auto-auth. Without it, SQLite tracking still works.

The full optional integration list, source URLs, and licenses are in
`addons/sourcemod/scripting/third_party/README.md`.

## Compile

From the repository root, run:

```powershell
bun run compile:tf2
```

The script compiles `renown.smx`, AllClassReviveMarker, Ghost Mode, Trails
Chroma, Team Radar, Stamina, Chat Annotations, and the DropWeapon library plus
its config module against SourceMod 1.12. Generated `.smx` files go to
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

The repository includes 120 checked-in TF2 navigation meshes under `maps/` from
the Renown Navs package. For maps that are added later, a root admin can run
`sm_renown_generate_missing_navs` on an empty staging server. The command
changes maps one at a time, invokes the engine's `nav_generate`, waits for the
reload, and skips any map that now has a matching `.nav`. It is opt-in because
the engine can make a server unresponsive while building a mesh; set
`renown_navgen_auto 1` only when that interruption is intentional.

The archived AOT batch generator is reproduced as the repeatable Bun command
`bun run generate:aot-popfiles -- --source <AOT checkout>`. It expands all AOT
templates across the `.bsp`/`.nav` map stems, skips existing files, and supports
`--dry-run`, `--limit`, and `--overwrite`. The normal CI artifact keeps the
runtime bundle small; a workflow-dispatch build can explicitly request the
full expansion.

## Modes and attribution

- **Missions** (`rift` compatibility ID): the loaded MvM population's wave
  count, weekly map, boss cache, and Mission leaderboard.
- **Expedition**: infinite MvM waves, no bomb/hatch objective, unlimited ammo,
  combat-delay health regeneration, hidden Game Type 6 pressure flag, looping
  team objectives, and random 2x credit events.
- **AOT routes** (`aot` internal route ID): PvE populations on standard TF2 maps
  offered through the Mission or Expedition queue, not a separate public mode.

MvM credits remain normal physical money drops. The picker gets 100% of the
credit value as XP and `creditsCollected`; living teammates get separate 10%
support XP. Token drops are generic, tiered class/weapon pickups and are
picker-only. Australium Bars never come from play and are premium shop
currency only.

The plugin uses HintText for individual contract progress, `KeyHintText` and
`game_text_tf` for shared objective announcements, and the native MvM revive
marker / Medic healing path for standing revives. In Expeditions, a respawned
merc is returned to their grave location instead of the room.

Seasonal announcements, model precaches, and holiday pickup models are
selected automatically for Foundry, Halloween, Summer, and Smissmas periods.

## 10-player MvM

`cfg/sourcemod/renown.cfg` requests ten human defenders with
`tf_mvm_defenders_team_size` and the official `tf_mvm_max_connected_players`
cvar when present. Launch the server with enough `+maxplayers` capacity; Renown
does not overwrite an existing server installation during deployment.
