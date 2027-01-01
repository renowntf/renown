#if defined _RENOWN_MODES_INCLUDED
    #endinput
#endif
#define _RENOWN_MODES_INCLUDED

void CreateRenownModeConVars()
{
    g_CvarMode = CreateConVar("renown_mode", "rift", "rift, expedition, or aot", FCVAR_NOTIFY);
    g_CvarApiUrl = CreateConVar("renown_api_url", "https://api.renown.tf", "Public Renown backend base URL");
    g_CvarPublicMotdUrl = CreateConVar("renown_motd_url", "https://renown.tf", "Renown portal URL opened by MOTD commands");
    g_CvarSyncUrl = CreateConVar("renown_sync_url", "https://api.renown.tf/api/renown/server-sync", "Backend endpoint for SQLite snapshots");
    g_CvarSyncToken = CreateConVar("renown_sync_token", "", "Bearer token shared with the Renown backend", FCVAR_PROTECTED);
    // Defender Bots' shopping (bot_shop.inc). Before squad fill, whose
    // listener can block a bot's ready: the cash it held comes back first.
    InitRenownBotShop();
    // Its convar and listeners, once at plugin start (squad_fill.inc).
    InitRenownSquadFill();
    g_CvarServerId = CreateConVar("renown_server_id", "teufort-01", "Safe server identifier used in sync payloads");
    g_CvarPublicAddress = CreateConVar("renown_public_address", "", "Public server address shown in the Renown operation browser");
    g_CvarMissionId = CreateConVar("renown_mission_id", "auto", "Current Mission/run ID; auto derives it from map and mode");
    g_CvarExpeditionAutostart = CreateConVar("renown_expedition_autostart", "1", "Start Expedition waves on non-MvM maps", FCVAR_NOTIFY);
    g_CvarExpeditionUnlimitedAmmo = CreateConVar("renown_expedition_unlimited_ammo", "1", "Expedition mercs never run out of reserve ammo and metal", FCVAR_NOTIFY);
    g_CvarExpeditionAutoReady = CreateConVar("renown_expedition_auto_ready", "1", "Automatically ready all human players when an Expedition MvM run is waiting to start", FCVAR_NOTIFY);
    g_CvarExpeditionRegenDelay = CreateConVar("renown_expedition_regen_delay", "4.0", "Seconds without damage before Expedition regen begins");
    g_CvarExpeditionRegenRate = CreateConVar("renown_expedition_regen_rate", "18.0", "Expedition health regenerated per second");
    g_CvarExpeditionPressureInterval = CreateConVar("renown_expedition_pressure_interval", "25.0", "Raid and Escort: seconds between hidden pressure flag moves to a random merc");
    g_CvarReviveSeconds = CreateConVar("renown_revive_seconds", "4.0", "Base seconds for one living merc to revive a dead player");
    g_CvarReviveRadius = CreateConVar("renown_revive_radius", "96.0", "Radius around a grave/revive marker where mercs contribute");
    g_CvarMvmPlayerSlots = CreateConVar("renown_mvm_player_slots", "6", "Human MvM defender slots requested by Renown", FCVAR_NOTIFY);
    g_CvarMvmMaxConnected = CreateConVar("renown_mvm_max_connected", "6", "Maximum real players allowed in a Renown match", FCVAR_NOTIFY);
    CreateRenownPlaylistConVars();
    CreateRenownBarDropConVars();
    CreateRenownExtractionConVars();
    CreateRenownBossConVars();
    InitObjectiveHealth();
    CreateRenownEscortConVars();
    CreateRenownObjectiveConVars();
    CreateRenownWaveParConVars();
    CreateRenownPlayXpConVars();
    CreateRenownTimerConVars();
    CreateRenownEndScreenConVars();
    CreateRenownHeartbeatConVars();
    CreateRenownExpeditionConVars();
    CreateRenownRobotScaleConVars();
    CreateRenownGauntletConVars();
    // The workshop mission a party started here (player_mission.inc).
    CreateRenownPlayerMissionConVars();
    // No progress counts with sv_cheats on (cheats_guard.inc).
    InitRenownCheatsGuard();
    // Expeditions are one endless wave (one_wave.inc).
    InitRenownOneWave();
    // Plain Expeditions on MvM maps send every robot (exp_roster.inc).
    InitRenownExpRoster();
    // A carried Sentry Gun in the spawn room (sentry_spawn.inc).
    CreateRenownSentrySpawnConVars();
    // A SourceTV recording of every run (demos.inc).
    CreateRenownDemoConVars();
    AutoExecConfig(true, "renown");

    g_CvarMvmDefenders = FindConVar("tf_mvm_defenders_team_size");
    g_CvarMvmMaxConnectedPlayers = FindConVar("tf_mvm_max_connected_players");
    g_CvarMvmMinPlayers = FindConVar("tf_mvm_min_players_to_start");
    g_CvarMvmEndless = FindConVar("tf_mvm_endless_force_on");
    g_CvarMvmPopfile = FindConVar("tf_mvm_popfile");
}

void ResolveRenownMission(char[] mission, int maxlen)
{
    if (IsMvMMap() && ReadRenownMvmPopfile(mission, maxlen))
    {
        // The Full Roster runs under the playlist's mission name.
        RestoreRenownRosterMissionName(mission, maxlen);
        // So does a generated Gauntlet mission.
        RestoreRenownGauntletMissionName(mission, maxlen);
        return;
    }
    if (!IsMvMMap() && g_RenownAotRuntime && g_RenownAotPopfile[0] != '\0')
    {
        strcopy(mission, maxlen, g_RenownAotPopfile);
        return;
    }
    if (IsMvMMap())
    {
        strcopy(mission, maxlen, g_CurrentMap);
        return;
    }
    FormatEx(mission, maxlen, "%s-%s", GetModeName(), g_CurrentMap);
}

void RenownMapStart()
{
    KeepRenownTraceMap();
    RenownCheatsMapStart();
    RenownOneWaveMapStart();
    PrecacheRenownSounds();
    PrecacheRenownSeasonalModels();
    RenownReviveMapStart();
    GetRenownMapName(g_CurrentMap, sizeof(g_CurrentMap));
    InitializeRenownSpawnCache();
    RenownSentrySpawnMapStart();
    RenownSpellsMapStart();
    RenownSkeletonsMapStart();
    RenownExtractionMapStart();
    RenownBossesMapStart();
    ObjectiveHealthMapStart();
    RenownEscortMapStart();
    RenownObjectiveMapStart();
    RenownExpeditionMapStart();
    RenownGauntletMapStart();
    RenownStoryMapStart();
    g_Wave = 0;
    g_TotalWaves = 0;
    g_RenownAotRuntime = false;
    g_RenownAotPopfile[0] = '\0';
    g_RunActive = false;
    g_NextPressureAt = GetGameTime() + 5.0;
    // Game time starts again with every map: a time kept from the last map
    // would stop these checks for as long as that map ran.
    g_NextStuckRobotCheckAt = 0.0;
    g_LastTimeSample = 0.0;
    ResetRenownRobotWalls();
    for (int client = 1; client <= MaxClients; client++)
    {
        g_RobotInSpawnSince[client] = 0.0;
    }

    if (g_SpawnTimer != null)
    {
        KillTimer(g_SpawnTimer);
        g_SpawnTimer = null;
    }
    if (g_ObjectiveTimer != null)
    {
        KillTimer(g_ObjectiveTimer);
        g_ObjectiveTimer = null;
    }
    if (g_SpawnCacheTimer != null)
    {
        KillTimer(g_SpawnCacheTimer);
        g_SpawnCacheTimer = null;
    }

    RemoveRenownRobotMarkers();
    RestoreExpeditionBombObjective();
    if (g_Drops != null)
    {
        g_Drops.Clear();
    }
    if (g_ReviveMarkers != null)
    {
        g_ReviveMarkers.Clear();
    }
    PrecacheRenownGemModels();
    ShowRenownSeasonalAnnouncement();
    g_SpawnCacheTimer = CreateTimer(5.0, Timer_RenownSpawnCache, _, TIMER_REPEAT | TIMER_FLAG_NO_MAPCHANGE);

    char configuredMode[24];
    GetRenownConfiguredMode(configuredMode, sizeof(configuredMode));
    if (!SetModeFromString(configuredMode) || (StrEqual(configuredMode, "rift", false) && !IsMvMMap()))
    {
        SetMode(IsMvMMap() ? Mode_Rift : Mode_Aot);
    }

    StartRenownAotRuntime();
    ApplyMvMPlayerLimits();
    RegisterExistingReviveMarkers();
    if (g_Mode == Mode_Expedition && (IsMvMMap() || GetConVarBool(g_CvarExpeditionAutostart)))
    {
        StartRenownRun();
    }
    else
    {
        StartRenownRun();
    }
}

// renown_mode, except that Attack on Teufort in the pool runs its maps as
// AOT whatever the profile says, and a workshop mission is a plain mission.
void GetRenownConfiguredMode(char[] mode, int maxlen)
{
    GetConVarString(g_CvarMode, mode, maxlen);
    if (IsRenownAotServerType() || IsRenownPlayerMissionMap())
    {
        strcopy(mode, maxlen, "rift");
    }
}

void ApplyRenownConfiguration()
{
    char configuredMode[24];
    GetRenownConfiguredMode(configuredMode, sizeof(configuredMode));
    if (!SetModeFromString(configuredMode) || (StrEqual(configuredMode, "rift", false) && !IsMvMMap()))
    {
        SetMode(IsMvMMap() ? Mode_Rift : Mode_Aot);
    }
    StartRenownAotRuntime();
    ApplyMvMPlayerLimits();
    RegisterExistingReviveMarkers();
    if (g_Mode == Mode_Expedition && !IsMvMMap() && GetConVarBool(g_CvarExpeditionAutostart) && !g_RunActive)
    {
        StartRenownRun();
    }
}

void CreateRenownTimers()
{
    if (g_SyncTimer == null) g_SyncTimer = CreateTimer(120.0, Timer_RenownSync, _, TIMER_REPEAT | TIMER_FLAG_NO_MAPCHANGE);
    if (g_HeartbeatTimer == null) g_HeartbeatTimer = CreateTimer(30.0, Timer_RenownHeartbeat, _, TIMER_REPEAT | TIMER_FLAG_NO_MAPCHANGE);
    if (g_LiveTimer == null) g_LiveTimer = CreateTimer(5.0, Timer_RenownLive, _, TIMER_REPEAT | TIMER_FLAG_NO_MAPCHANGE);
    // Joins and team changes report early (live_presence.inc).
    StartRenownLivePresence();
    if (g_RadarTimer == null) g_RadarTimer = CreateTimer(0.5, Timer_RenownRadar, _, TIMER_REPEAT | TIMER_FLAG_NO_MAPCHANGE);
    if (g_RulesTimer == null) g_RulesTimer = CreateTimer(RENOWN_HEALTH_TICK, Timer_ExpeditionRules, _, TIMER_REPEAT | TIMER_FLAG_NO_MAPCHANGE);
    if (g_PressureTimer == null) g_PressureTimer = CreateTimer(1.0, Timer_ExpeditionPressure, _, TIMER_REPEAT | TIMER_FLAG_NO_MAPCHANGE);
    if (g_ReviveTimer == null) g_ReviveTimer = CreateTimer(RENOWN_HEALTH_TICK, Timer_ReviveMarkers, _, TIMER_REPEAT | TIMER_FLAG_NO_MAPCHANGE);
    if (g_ObjectiveBotTimer == null) g_ObjectiveBotTimer = CreateTimer(1.0, Timer_TeamObjectiveTick, _, TIMER_REPEAT | TIMER_FLAG_NO_MAPCHANGE);
    if (g_SpellTimer == null) g_SpellTimer = CreateTimer(1.0, Timer_RenownSpellCharges, _, TIMER_REPEAT | TIMER_FLAG_NO_MAPCHANGE);
    if (g_SkeletonTimer == null) g_SkeletonTimer = CreateTimer(45.0, Timer_RenownSkeletonSpawn, _, TIMER_REPEAT | TIMER_FLAG_NO_MAPCHANGE);
    // Surge events, the same on every server (surges.inc).
    StartRenownSurgeTimer();
    StartRenownLastRobotsTimer();
    StartRenownVppAdsTimer();
    StartRenownBarDropTimer();
    // A map that starts just before 00:00 UTC (sync_day_end.inc).
    StartRenownDayEndTimer(GetTime());
}

void ResetRenownMapTimerHandles()
{
    // SourceMod closes TIMER_FLAG_NO_MAPCHANGE handles during a map change.
    // Clear the globals so the next map never calls KillTimer on a stale handle.
    g_SpawnTimer = null;
    g_SpawnCacheTimer = null;
    g_SyncTimer = null;
    g_HeartbeatTimer = null;
    g_LiveTimer = null;
    g_RadarTimer = null;
    g_RulesTimer = null;
    g_VppAdsTimer = null;
    g_PressureTimer = null;
    g_ObjectiveTimer = null;
    g_ReviveTimer = null;
    g_ObjectiveBotTimer = null;
    g_SpellTimer = null;
    g_SkeletonTimer = null;
    ForgetRenownSurgeTimer();
    ForgetRenownLastRobotsTimer();
    ForgetRenownBarDropTimer();
    ForgetRenownDayEndTimer();
    // The run's recording ends with the map (demos.inc).
    RenownDemoMapEnd();
    // Defender Bots play RED again (squad_fill_blu.inc).
    ResetRenownSquadFillBlu();
}

void KillRenownModeTimers()
{
    // The fort leaves the map with the plugin (sidequest/fort.inc).
    StopSideQuestFort();
    // Nobody is left to end the run's recording (demos.inc).
    StopRenownDemo("the plugin stopped");
    // Nobody is left to follow the squad (robot_scale.inc).
    ResetRenownRobotScale();
    // Defender Bots play RED again (squad_fill_blu.inc).
    ResetRenownSquadFillBlu();
    if (g_SyncTimer != null)
    {
        KillTimer(g_SyncTimer);
        g_SyncTimer = null;
    }
    if (g_HeartbeatTimer != null)
    {
        KillTimer(g_HeartbeatTimer);
        g_HeartbeatTimer = null;
    }
    if (g_LiveTimer != null)
    {
        KillTimer(g_LiveTimer);
        g_LiveTimer = null;
    }
    if (g_RadarTimer != null)
    {
        KillTimer(g_RadarTimer);
        g_RadarTimer = null;
    }
    if (g_RulesTimer != null)
    {
        KillTimer(g_RulesTimer);
        g_RulesTimer = null;
    }
    if (g_PressureTimer != null)
    {
        KillTimer(g_PressureTimer);
        g_PressureTimer = null;
    }
    if (g_ReviveTimer != null)
    {
        KillTimer(g_ReviveTimer);
        g_ReviveTimer = null;
    }
    if (g_ObjectiveTimer != null)
    {
        KillTimer(g_ObjectiveTimer);
        g_ObjectiveTimer = null;
    }
    if (g_SpawnCacheTimer != null)
    {
        KillTimer(g_SpawnCacheTimer);
        g_SpawnCacheTimer = null;
    }
    if (g_ObjectiveBotTimer != null)
    {
        KillTimer(g_ObjectiveBotTimer);
        g_ObjectiveBotTimer = null;
    }
    StopTeamObjectives();
    StopRenownSpells();
    StopRenownSkeletons();
    if (g_SpellTimer != null)
    {
        KillTimer(g_SpellTimer);
        g_SpellTimer = null;
    }
    if (g_SkeletonTimer != null)
    {
        KillTimer(g_SkeletonTimer);
        g_SkeletonTimer = null;
    }
    StopRenownSurgeTimer();
    StopRenownBarDropTimer();
    StopRenownDayEndTimer();
    StopRenownLastRobotsTimer();
    StopRenownVppAdsTimer();
}

#include "renown/modes_expedition.inc"
#include "renown/surges.inc"
#include "renown/cheats_guard.inc"
#include "renown/one_wave.inc"
#include "renown/exp_roster.inc"

#include "renown/modes_players.inc"
#include "renown/demos.inc"
#include "renown/robot_walls.inc"

#include "renown/modes_objectives.inc"
#include "renown/robot_roam.inc"

#include "renown/modes_names.inc"

// ---- A new run on a running map starts the game's mission over ------------
//
// MvM upgrades live in three places: attributes on the merc, attributes on
// his weapons, and the population manager's history per Steam ID (upgrades
// and cash spent), which TF2 applies again on every respawn. Cash is
// acquired credits + the mission's StartingCurrency - cash spent. A map
// change and a new popfile (tf_mvm_popfile) reset all of it in TF2 itself,
// but a new run on the same map (sm_renown_start, a mode switch) left the
// game's mission as it was: the mercs kept every upgrade and all their cash.

// Until this game time an mvm_wave_failed is the reset Renown ordered (TF2
// sends one when it restarts the round), not a lost wave.
#define RENOWN_MVM_RESET_SECONDS 20.0
float g_RenownMvmResetUntil;

bool IsRenownMvmResetPending()
{
    // A time from the last map is further ahead than a reset takes.
    float left = g_RenownMvmResetUntil - GetGameTime();
    return left > 0.0 && left <= RENOWN_MVM_RESET_SECONDS;
}

// Takes every merc's upgrades off (player and weapon attributes and the
// game's history of them) and reloads the mission, which TF2 starts at wave
// 1 with the popfile's starting cash. Works without tf2attributes: both are
// TF2's own (VScript and the tf_mvm_popfile command). Robots are not touched.
// Returns false when there is nothing to reset or a wave is being played.
bool ResetRenownMvmMission(const char[] reason)
{
    if (!IsRenownMvmRuntime())
    {
        return false;
    }
    if (IsRenownMvmWaveRunning())
    {
        LogMessage("Renown keeps the mission on %s for %s: a wave is being played", g_CurrentMap, reason);
        return false;
    }
    int stripped;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsClientInGame(client) || GetClientTeam(client) != RenownMercTeam())
        {
            continue;
        }
        // Renown's own RED bots (Courier, defender stand-ins) bought nothing.
        if (IsFakeClient(client) && !IsRenownPlayer(client))
        {
            continue;
        }
        // A respec: TF2 removes the bought attributes from the merc and his
        // items and drops them from its history (no cheats needed to remove).
        SetVariantString("self.GrantOrRemoveAllUpgrades(true, true)");
        AcceptEntityInput(client, "RunScriptCode");
        stripped++;
    }
    char popfile[RENOWN_MAX_RUN_MISSION];
    if (!ReadRenownMvmPopfile(popfile, sizeof(popfile)))
    {
        LogMessage("Renown took the upgrades off %d mercs for %s; no popfile to reload on %s", stripped, reason, g_CurrentMap);
        return stripped > 0;
    }
    if (!IsRenownGauntletRun())
    {
        // A Gauntlet's generated mission is no other mode's mission.
        RestoreRenownGauntletMissionName(popfile, sizeof(popfile));
    }
    // TF2 answers with mvm_wave_failed now and again at the round restart.
    g_RenownMvmResetUntil = GetGameTime() + RENOWN_MVM_RESET_SECONDS;
    char file[RENOWN_MAX_RUN_MISSION];
    GetRenownMissionFile(popfile, file, sizeof(file));
    KeepRenownLoadedBots(file, sizeof(file));
    ServerCommand("tf_mvm_popfile %s", file);
    RenownTrace("mission_reset", "popfile=%s mercs=%d reason=%s", popfile, stripped, reason);
    LogMessage("Renown starts %s over on %s for %s: upgrades and cash reset for %d mercs", popfile, g_CurrentMap, reason, stripped);
    return true;
}
