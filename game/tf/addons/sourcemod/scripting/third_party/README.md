# Renown TF2 third-party integration manifest

This directory keeps the SourceMod integrations that Renown uses around its
server-authoritative game layer. The upstream link in the table is the source
of record. Local source paths are what `tools/compile-sourcemod.ps1` reads;
compiled `.smx` files are deployment artifacts and do not belong in this
manifest.

| Integration | Local source | Renown role | Upstream source | Licence |
| --- | --- | --- | --- | --- |
| Trails Chroma | `trails-chroma/` | Cosmetic trails, auras, sheens, and color effects for the Locker. | [Trails-Chroma](https://github.com/Nickelony/Trails-Chroma) | GPL-3.0, `licenses/Trails-Chroma.LICENSE` |
| Team Radar | `team-radar/team_radar.sp` | Teammate radar and elevation cues in TF2's first-person view. | [TF2-Team-Radar](https://github.com/vexx-sm/TF2-Team-Radar) | MIT, `licenses/TF2-Team-Radar.LICENSE` |
| DropWeapon | `dropweapon/` | Optional TF2 weapon drop/pickup plumbing. It does not grant Renown tokens or XP. | [TF2-DropWeapon](https://github.com/DosMike/TF2-DropWeapon) | MIT, `licenses/TF2-DropWeapon.LICENSE` |
| Defender TFBots | `defenderbots/` | Optional RED-side defender AI for protected Engineer objectives and populated MvM lobbies. The server runs the release binary (`tools/fetch-sourcemod-runtime.ps1`). | [TF2-MvM-Defender-TFBots](https://github.com/OfficerSpy/TF2-MvM-Defender-TFBots) | GPL-3.0, `licenses/TF2-MvM-Defender-TFBots.LICENSE` |
| Be With Robots: Expanded & Enhanced | `bwree/` | Humans on BLU as robots. The server runs the release binary (`tools/fetch-sourcemod-runtime.ps1`); the source and configs here are its reference. | [TF2-Be-With-Robots-Expanded-Enhanced](https://github.com/OfficerSpy/TF2-Be-With-Robots-Expanded-Enhanced) | GPL-3.0, `licenses/TF2-Be_With_Robots_Expanded_Enhanced.LICENSE` |
| TF2 Utils | `dependencies/tf2utils.sp` | Library plugin Defender TFBots and BWREE need. The server runs the release binary. | [SM-TFUtils](https://github.com/nosoop/SM-TFUtils) | GPL-3.0, `licenses/SM-TFUtils.LICENSE` |
| TF Econ Data | `dependencies/tf_econ_data.sp` | Library plugin Defender TFBots and BWREE need. The server runs the release binary. | [SM-TFEconData](https://github.com/nosoop/SM-TFEconData) | GPL-3.0, `licenses/SM-TFEconData.LICENSE` |
| PlayerClassDataHook | `dependencies/tf2playerclassdata.sp` | Library plugin DropWeapon needs. The server runs the release binary. | [TF2-PlayerClassDataHook](https://github.com/DosMike/TF2-PlayerClassDataHook) | MIT, `licenses/TF2-PlayerClassDataHook.LICENSE` |
| GraviHands | `dependencies/tf2gravihands*.sp` | Optional DropWeapon companion, source only. | [TF2-GraviHands](https://github.com/DosMike/TF2-GraviHands) | MIT, `licenses/TF2-GraviHands.LICENSE` |
| EntControl navigation interface | `../include/entcontrol.inc` | Optional Titan-compatible map nav cache: stores navigation hiding spots once per map for random nav spots (bosses, the Extraction Teleporter). | [EntControl-Extension](https://github.com/LeGone/Entcontrol-Extension) | GPL-3.0 |
| SourcePawn NavMesh | Fetched by `tools/compile-sourcemod.ps1` | Self-contained fallback nav cache when the Titan EntControl extension is unavailable; filters TF2 spawn-room and no-spawn nav attributes. | [sourcepawn-navmesh](https://github.com/KitRifty/sourcepawn-navmesh) | GPL-3.0, `licenses/SourcePawn-NavMesh.LICENSE` |
| StAC (Steph's AntiCheat) | Release binary only (`tools/fetch-sourcemod-runtime.ps1`, v6.4.0 with its Connect, Conplex and SourceTV Manager extensions) | Server-side anticheat on every Renown server. Settings in `cfg/sourcemod/stac.cfg`; bots are never checked. | [StAC-tf2](https://github.com/sapphonie/StAC-tf2) | GPL-3.0 |
| REST in Pawn | External include/runtime dependency | JSON HTTP transport for admin config, one-time MOTD tickets, activity heartbeats, and SQLite snapshot sync. | [sm-ripext](https://github.com/ErikMinekus/sm-ripext) | GPL-3.0 |
| Jansson | External include/runtime dependency | Optional JSON primitives for companion SourceMod integrations. | [sm-jansson](https://github.com/rejchev/sm-jansson) | GPL-3.0 |

Every copied source has its upstream licence text under `third_party/licenses/`
(the Licence column names the file). Keep the record with the source when
updating an integration, and copy nothing whose upstream has no licence.

Revives are Renown's own code (`renown/revives*.inc`) with Renown's own
gamedata (`gamedata/renown.revivemarker.txt`: windows, windows64, linux,
linux64). No third-party revive plugin runs on the server.

## Runtime notes

- Renown never creates fake enemy bots for threat variants. It reuses the MvM
  population's existing Blue bots, rolls a charge class (stock, Overcharged,
  Megacharged, Chaos) on `player_spawn` in Expeditions, applies capped size and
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
- Defender TFBots reads its sniper spots from
  `configs/defenderbots/map/<map>.cfg`, where `<map>` is TF2's own map name. A
  Steam Workshop map runs as `workshop/<name>.ugc<id>`, so its file goes in
  `configs/defenderbots/map/workshop/` (Underworld and Waterfront do). A map
  with no file gets no sniper spots and logs an error at each round start.
- Shared objective announcements use the native `game_text_tf` entity and
  `KeyHintText`; individual progress uses the normal SourceMod HintText HUD.

## Renown behavior contract

### Existing MvM bots only

Renown never creates a fake enemy to represent a charged robot. The MvM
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
particle is removed after arrival. A charged robot keeps its own Unusual
effect and outline while it lives (charge.inc).

### Charged robots

| Class | Outline | Size |
| --- | --- | ---: |
| Overcharged | `#5E98D9` | 1.3x |
| Megacharged | `#FFD700` | 1.65x |
| Chaos | `#8650AC` | 1.65x |

Higher classes are rarer and have better loot. Size stays capped at 1.9x
(2.2x for a giant) so the robot can still move through ordinary corridors.

### Revive and presentation boundaries

Renown keeps one shared grave marker for the team. A downed player watches as
a normal TF2 spectator. Living mercs revive a player by standing on that
marker, and each valid helper speeds the same revive progress like multiple
payload pushers. The revive uses the native TF2 MvM/Medic healing effect at the
grave. Renown does not add a replacement revive beam or custom healing
particle. The server closes the flow on the native `revive_player_complete`
event.

Trails Chroma and Team Radar are presentation layers.
DropWeapon is item interaction plumbing. MvM money remains the XP pickup, and
generic tiered class/weapon tokens keep their own picker-only ledger.

The `enables seeing enemy health` TF2Attributes setting gives every merc the
Solemn Vow-style enemy health view. Defender TFBots are optional and must not replace the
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
