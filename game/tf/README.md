# renown.tf SourceMod 1.12 package

This folder is the server-authoritative TF2 game layer. It reuses the map's
existing MvM population and wave resources; the Renown plugin never creates a
fake enemy for a threat tier. On `player_spawn`, it rolls a Civilian →
Freelance → Mercenary → Commando → Assassin → Elite variant, applies the
server-side health/size/movement/attack tuning, and can teleport that same MvM
bot to a randomly selected valid team spawn. The `teleporter_mvm_bot` particle
exists only during the arrival cue.

The default Renown camera is a server-side top-down/isometric follow view
(`renown_topdown_camera 1`) built with `SetClientViewEntity`; set the cvar to
`0` when a server wants the normal TF2 camera. Civilian escort bots use
`models/player/civilian/civilian.mdl`, with its Titan-server material/model
downloads precached at map start.

## Required runtime

- Team Fortress 2 dedicated server with MetaMod:Source and SourceMod 1.12.
- SDKHooks, SDKTools, TF2, TF2 Stocks, ClientPrefs, and DBI (bundled with SM).
- MvM maps and any subscribed Workshop dependencies for the rotations.
- `tf2attributes` for the Solemn Vow enemy-health view and tier combat
  attributes.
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
empty. It is not the live contract authority.

## Modes and attribution

- **Missions** (`rift` compatibility ID): eight MvM waves, weekly map, boss
  cache, and Mission leaderboard.
- **Expedition**: infinite MvM waves, no bomb/hatch objective, unlimited ammo,
  combat-delay health regeneration, hidden Game Type 6 pressure flag, looping
  team objectives, and random 2x credit events.
- **Attack on Teufort** (`aot`): PvE on standard TF2 maps.

MvM credits remain normal physical money drops. The picker gets 100% of the
credit value as XP and `creditsCollected`; living teammates get separate 10%
support XP. Token drops are generic, tiered class/weapon pickups and are
picker-only. Australium Bars never come from play and are premium shop
currency only.

The plugin uses HintText for individual contract progress, `KeyHintText` and
`game_text_tf` for shared objective announcements, and the native MvM revive
marker / Medic healing path for standing revives. In Expeditions, a respawned
hunter is returned to their grave location instead of the room.

Seasonal announcements, model precaches, and holiday pickup models are
selected automatically for Foundry, Halloween, Summer, and Smissmas periods.

## 10-player MvM

`cfg/sourcemod/renown.cfg` requests ten human defenders with
`tf_mvm_defenders_team_size` and the official `tf_mvm_max_connected_players`
cvar when present. Launch the server with enough `+maxplayers` capacity; Renown
does not overwrite an existing server installation during deployment.
