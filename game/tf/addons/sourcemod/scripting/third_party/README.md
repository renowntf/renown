# Renown TF2 third-party integration manifest

This directory keeps the SourceMod integrations that Renown uses around its
server-authoritative game layer. The upstream link in the table is the source
of record. Local source paths are what `tools/compile-sourcemod.ps1` reads;
compiled `.smx` files are deployment artifacts and do not belong in this
manifest.

| Integration | Local source | Renown role | Upstream source |
| --- | --- | --- | --- |
| Ghost Mode | `ghostmode/ghostmode.sp` | Downed-player ghost presentation while the shared MvM grave handles revival. | [SM-TF2GhostMode](https://github.com/Jugheadbomb/SM-TF2GhostMode) |
| Trails Chroma | `trails-chroma/` | Cosmetic trails, auras, sheens, and color effects for the Locker. | [Trails-Chroma](https://github.com/Nickelony/Trails-Chroma) |
| Team Radar | `team-radar/team_radar.sp` | Teammate radar and elevation cues for the top-down/isometric view. | [TF2-Team-Radar](https://github.com/vexx-sm/TF2-Team-Radar) |
| DropWeapon | `dropweapon/` | Optional TF2 weapon drop/pickup plumbing. It does not grant Renown tokens or XP. | [TF2-DropWeapon](https://github.com/DosMike/TF2-DropWeapon) |
| Stamina | `stamina/stamina.sp` | Double-tap sprinting for Expeditions. | [xcalvinsz/stamina](https://github.com/xcalvinsz/stamina) |
| Chat Annotations | `chat-annotations/TF2Chat-Annotations.sp` | Short floating callouts above nearby mercs. | [TF2-Chat-Annotations](https://github.com/HowToPlayMeow/TF2-Chat-Annotations) |
| Defender TFBots | `defenderbots/source/` | Optional RED-side defender AI for protected Engineer objectives and populated MvM lobbies. | [TF2-MvM-Defender-TFBots](https://github.com/OfficerSpy/TF2-MvM-Defender-TFBots) |
| AllClassReviveMarker | `allclassrevivemarker/AllClassReviveMarker.sp` | Extends MvM revive-marker interaction to every class and supplies the native marker-heal SDK-call reference. | [AllClassReviveMarker](https://github.com/tsuza/AllClassReviveMarker) |
| EntControl navigation interface | `../include/entcontrol.inc` | Optional Titan-compatible map nav cache: stores navigation hiding spots once per map for playable-area threat arrivals. | [EntControl-Extension](https://github.com/LeGone/Entcontrol-Extension) |
| SourcePawn NavMesh | Fetched by `tools/compile-sourcemod.ps1` | Self-contained fallback nav cache when the Titan EntControl extension is unavailable; filters TF2 spawn-room and no-spawn nav attributes. | [sourcepawn-navmesh](https://github.com/KitRifty/sourcepawn-navmesh) |
| REST in Pawn | External include/runtime dependency | JSON HTTP transport for admin config, one-time MOTD tickets, activity heartbeats, and SQLite snapshot sync. | [sm-ripext](https://github.com/ErikMinekus/sm-ripext) |
| Jansson | External include/runtime dependency | Optional JSON primitives for companion SourceMod integrations. | [sm-jansson](https://github.com/rejchev/sm-jansson) |
| SourcePawn Stripper | `stripper/Stripper.sp` | 64-bit-safe entity-lump edits for AOT map spawns before the map creates its entities. | [sm-plugin-stripper](https://github.com/srcdslab/sm-plugin-stripper) |

The copied sources have their corresponding license records under
`third_party/licenses/`. Keep those records with the source when updating an
integration.

## Runtime notes

- Renown never creates fake enemy bots for threat variants. It reuses the MvM
  population's existing Blue bots, rolls Civilian → Freelance → Mercenary →
  Commando → Assassin → Elite on `player_spawn`, applies capped 2.0x size and
  combat attributes, then teleports the chosen bot to a random cached nav hiding
  spot outside the spawn-room volumes.
- The `teleporter_mvm_bot` particle is created at that destination for 1.15
  seconds and is removed immediately after the arrival cue.
- Human-side objective Engineers are separate RED defender bots and are not
  counted as enemy variants. The objective respawns another protector after a
  death and uses an extra-health melee escort loop.
- `tf2attributes` is an optional runtime dependency. When present, Renown uses
  the `enables seeing enemy health` attribute (the Solemn Vow behavior) on all
  merc weapons and applies tiered `fire rate bonus` / `move speed bonus` to
  enemy variants.
- Install the Defender TFBots dependency set only when its gamedata and runtime
  extensions are available on the server. The Renown core loads without it.
- Shared objective announcements use the native `game_text_tf` entity and
  `KeyHintText`; individual progress uses the normal SourceMod HintText HUD.

## Renown behavior contract

### Existing MvM bots only

Renown never creates a fake enemy to represent a threat tier. The MvM
population director spawns the normal Blue bot first. Renown rolls a variant
on that bot's `player_spawn` event, applies the configured health, size,
movement, and attack-speed tuning, then teleports the same entity to a random
cached nav hiding spot. The wave still owns its route, objective, death, and
cleanup.

The location picker samples Titan's cached navigation hiding spots once per map,
rejects points in `func_respawnroom` volumes, snaps candidates to ground, and
traces the complete scaled player hull against solid geometry and occupied
actors. If the optional EntControl navigation extension is unavailable, it
leaves the bot at the MvM director's original location. The teleport runs
after the MvM spawn event so the bot remains part of the original wave.

The arrival cue uses `teleporter_mvm_bot` for the spawn window only. The
particle is removed after arrival and is not a permanent tier aura.

### Six TF2 threat tiers

The public order and colors match the TF2 grade scheme:

| Tier | Color | Scale cap |
| --- | --- | ---: |
| Civilian | `#B0C3D9` | 0.90x |
| Freelance | `#5E98D9` | 1.00x |
| Mercenary | `#4B69FF` | 1.15x |
| Commando | `#8847FF` | 1.32x |
| Assassin | `#D32CE6` | 1.58x |
| Elite | `#EB4B4B` | 2.00x |

Higher tiers are rarer and have better loot. The model scale stays capped at
2.0x so the variant can still move through ordinary corridors.

### Revive and presentation boundaries

Ghost Mode handles the readable downed state. Renown keeps one shared grave
marker for the team. Living mercs revive a player by standing on that
marker, and each valid helper speeds the same revive progress like multiple
payload pushers. The revive uses the native TF2 MvM/Medic healing effect at the
grave. Renown does not add a replacement revive beam or custom healing
particle. The server closes the flow on the native `revive_player_complete`
event.

Trails Chroma, Team Radar, and Chat Annotations are presentation layers.
DropWeapon is item interaction plumbing. MvM money remains the XP pickup, and
generic tiered class/weapon tokens keep their own picker-only ledger.

The `enables seeing enemy health` TF2Attributes setting gives every merc the
Solemn Vow-style enemy health view. Stamina is enabled only for the configured
Expedition ruleset. Defender TFBots are optional and must not replace the
existing MvM enemy population.

### Build and install boundary

Install SourceMod 1.12 and the runtime dependencies before compiling Renown.
REST in Pawn is required for backend sync and secure MOTD auto-auth. Jansson
is available to companion plugins that need it. Defender TFBots also needs its
own gamedata and supported runtime extensions, so the Renown core must remain
usable when that optional package is absent.

The website records the active random 2x event, player activity, server slots,
wave records, and completed Mission records. The server remains the authority
for rewards, contracts, revive state, and progression.
