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
    g_CvarServerId = CreateConVar("renown_server_id", "teufort-01", "Safe server identifier used in sync payloads");
    g_CvarPublicAddress = CreateConVar("renown_public_address", "", "Public server address shown in the Renown operation browser");
    g_CvarMissionId = CreateConVar("renown_mission_id", "auto", "Current Mission/run ID; auto derives it from map and mode");
    g_CvarExpeditionAutostart = CreateConVar("renown_expedition_autostart", "1", "Start Expedition pressure waves on non-MvM maps", FCVAR_NOTIFY);
    g_CvarExpeditionUnlimitedAmmo = CreateConVar("renown_expedition_unlimited_ammo", "1", "Give Expedition players unlimited ammo", FCVAR_NOTIFY);
    g_CvarExpeditionAutoReady = CreateConVar("renown_expedition_auto_ready", "1", "Automatically ready all human players when an Expedition MvM run is waiting to start", FCVAR_NOTIFY);
    g_CvarExpeditionRegenDelay = CreateConVar("renown_expedition_regen_delay", "4.0", "Seconds without damage before Expedition regen begins");
    g_CvarExpeditionRegenRate = CreateConVar("renown_expedition_regen_rate", "18.0", "Expedition health regenerated per second");
    g_CvarExpeditionPressureInterval = CreateConVar("renown_expedition_pressure_interval", "25.0", "Seconds between hidden GameType 6 pressure flag teleports");
    g_CvarRandomizeVariantSpawns = CreateConVar("renown_randomize_variant_spawns", "1", "Teleport tiered existing bots to a random valid team spawn after they enter the map");
    g_CvarReviveSeconds = CreateConVar("renown_revive_seconds", "4.0", "Base seconds for one living merc to revive a dead player");
    g_CvarReviveRadius = CreateConVar("renown_revive_radius", "96.0", "Radius around a grave/revive marker where mercs contribute");
    g_CvarMvmPlayerSlots = CreateConVar("renown_mvm_player_slots", "10", "Human MvM defender slots requested by Renown", FCVAR_NOTIFY);
    g_CvarMvmMaxConnected = CreateConVar("renown_mvm_max_connected", "10", "Maximum real players allowed in a Renown MvM match", FCVAR_NOTIFY);
    g_CvarTopdownCamera = CreateConVar("renown_topdown_camera", "1", "Enable the server-side Fortnite-style shoulder third-person camera; set to 0 for the normal TF2 view", FCVAR_NOTIFY);
    CreateRenownPlaylistConVars();
    CreateRenownExtractionConVars();
    CreateRenownEscortConVars();
    CreateRenownTimerConVars();
    AutoExecConfig(true, "renown");

    g_CvarMvmDefenders = FindConVar("tf_mvm_defenders_team_size");
    g_CvarMvmMaxConnectedPlayers = FindConVar("tf_mvm_max_connected_players");
    g_CvarMvmMinPlayers = FindConVar("tf_mvm_min_players_to_start");
    g_CvarMvmEndless = FindConVar("tf_mvm_endless_force_on");
    g_CvarMvmPopfile = FindConVar("tf_mvm_popfile");
    g_CvarAotEnabled = CreateConVar("renown_aot_enabled", "1", "Enable AOT map support inside the Missions/Expeditions pool", FCVAR_NOTIFY);
    g_CvarAotPopfile = CreateConVar("renown_aot_popfile", "auto", "AOT population file override; auto reads configs/renown_aot_popfiles.cfg", FCVAR_PROTECTED);
}

void ResolveRenownMission(char[] mission, int maxlen)
{
    if (IsMvMMap() && ReadRenownMvmPopfile(mission, maxlen))
    {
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
    PrecacheRenownSounds();
    PrecacheRenownSeasonalModels();
    RenownReviveMapStart();
    GetRenownMapName(g_CurrentMap, sizeof(g_CurrentMap));
    InitializeRenownSpawnCache();
    RenownSpellsMapStart();
    RenownSkeletonsMapStart();
    RenownExtractionMapStart();
    RenownEscortMapStart();
    g_Wave = 0;
    g_TotalWaves = 0;
    g_RenownAotRuntime = false;
    g_RenownAotPopfile[0] = '\0';
    g_RunActive = false;
    g_CustomThreatLoop = false;
    g_NextPressureAt = GetGameTime() + 5.0;
    g_NextRandomEventAt = GetGameTime() + GetRandomFloat(90.0, 180.0);
    g_RandomEventEndsAt = 0.0;
    g_RandomEventMultiplier = 1;
    g_RandomEventName[0] = '\0';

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

    RemovePressureFlag();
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
    GetConVarString(g_CvarMode, configuredMode, sizeof(configuredMode));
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

void ApplyRenownConfiguration()
{
    char configuredMode[24];
    GetConVarString(g_CvarMode, configuredMode, sizeof(configuredMode));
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
    if (g_RulesTimer == null) g_RulesTimer = CreateTimer(RENOWN_HEALTH_TICK, Timer_ExpeditionRules, _, TIMER_REPEAT | TIMER_FLAG_NO_MAPCHANGE);
    if (g_PressureTimer == null) g_PressureTimer = CreateTimer(1.0, Timer_ExpeditionPressure, _, TIMER_REPEAT | TIMER_FLAG_NO_MAPCHANGE);
    if (g_ReviveTimer == null) g_ReviveTimer = CreateTimer(RENOWN_HEALTH_TICK, Timer_ReviveMarkers, _, TIMER_REPEAT | TIMER_FLAG_NO_MAPCHANGE);
    if (g_ObjectiveBotTimer == null) g_ObjectiveBotTimer = CreateTimer(1.0, Timer_TeamObjectiveTick, _, TIMER_REPEAT | TIMER_FLAG_NO_MAPCHANGE);
    if (g_SpellTimer == null) g_SpellTimer = CreateTimer(75.0, Timer_RenownSpellPickup, _, TIMER_REPEAT | TIMER_FLAG_NO_MAPCHANGE);
    if (g_SkeletonTimer == null) g_SkeletonTimer = CreateTimer(45.0, Timer_RenownSkeletonSpawn, _, TIMER_REPEAT | TIMER_FLAG_NO_MAPCHANGE);
    if (g_RandomEventTimer == null) g_RandomEventTimer = CreateTimer(5.0, Timer_RandomBonusEvent, _, TIMER_REPEAT | TIMER_FLAG_NO_MAPCHANGE);
    StartRenownVppAdsTimer();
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
    g_RulesTimer = null;
    g_VppAdsTimer = null;
    g_PressureTimer = null;
    g_ObjectiveTimer = null;
    g_ReviveTimer = null;
    g_ObjectiveBotTimer = null;
    g_SpellTimer = null;
    g_SkeletonTimer = null;
    g_RandomEventTimer = null;
}

void KillRenownModeTimers()
{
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
    if (g_RandomEventTimer != null)
    {
        KillTimer(g_RandomEventTimer);
        g_RandomEventTimer = null;
    }
    StopRenownVppAdsTimer();
}

public Action Timer_ExpeditionRules(Handle timer)
{
    TickRenownTimePlayed();
    TickRenownHardcoreLock();
    TickRenownExtraction();
    if (g_Mode != Mode_Expedition)
    {
        return Plugin_Continue;
    }

    float now = GetGameTime();
    float delay = GetConVarFloat(g_CvarExpeditionRegenDelay);
    float rate = GetConVarFloat(g_CvarExpeditionRegenRate);
    // Read once per tick instead of once per player per tick.
    bool unlimitedAmmo = GetConVarBool(g_CvarExpeditionUnlimitedAmmo);
    // Bloodlust replaces passive regen with healing on every robot kill.
    bool regen = !RenownModifierActive(Modifier_Bloodlust);
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsRenownPlayer(client) || !IsPlayerAlive(client))
        {
            continue;
        }
        if (unlimitedAmmo)
        {
            ApplyExpeditionAmmoRegen(client);
            RefillPlayerAmmo(client);
        }
        if (!regen || now - g_LastDamageTime[client] < delay)
        {
            continue;
        }

        int currentHealth = GetClientHealth(client);
        int maxHealth = currentHealth;
        if (HasEntProp(client, Prop_Data, "m_iMaxHealth"))
        {
            maxHealth = GetEntProp(client, Prop_Data, "m_iMaxHealth");
        }
        if (maxHealth <= 0 || currentHealth >= maxHealth)
        {
            continue;
        }

        int heal = RoundToCeil(rate * RENOWN_HEALTH_TICK);
        if (heal < 1)
        {
            heal = 1;
        }
        int nextHealth = currentHealth + heal;
        if (nextHealth > maxHealth)
        {
            nextHealth = maxHealth;
        }
        SetEntityHealth(client, nextHealth);
    }
    return Plugin_Continue;
}

public Action Timer_ExpeditionPressure(Handle timer)
{
    if (g_Mode != Mode_Expedition || !g_RunActive)
    {
        return Plugin_Continue;
    }

    float now = GetGameTime();
    if (now < g_NextPressureAt)
    {
        return Plugin_Continue;
    }

    float interval = GetConVarFloat(g_CvarExpeditionPressureInterval);
    if (interval < 5.0)
    {
        interval = 5.0;
    }
    g_NextPressureAt = now + interval;
    TeleportPressureFlagToRandomPlayer(-1);
    return Plugin_Continue;
}

public Action Timer_ApplyExpeditionObjective(Handle timer)
{
    if (g_Mode == Mode_Expedition)
    {
        DisableExpeditionBombObjective();
    }
    g_ObjectiveTimer = null;
    return Plugin_Stop;
}

public Action Timer_RandomBonusEvent(Handle timer)
{
    if (!g_RunActive)
    {
        return Plugin_Continue;
    }
    float now = GetGameTime();
    if (g_RandomEventMultiplier > 1 && now >= g_RandomEventEndsAt)
    {
        g_RandomEventMultiplier = 1;
        g_RandomEventName[0] = '\0';
        RenownChatAll("Credit Surge is over. XP is back to normal.");
        ShowRenownAnnouncement("BONUS EVENT ENDED\nCredit Surge is offline\nReturn to the normal XP rate");
        g_NextRandomEventAt = now + GetRandomFloat(240.0, 420.0);
    }
    if (g_RandomEventMultiplier == 1 && now >= g_NextRandomEventAt && GetRandomInt(0, 100) <= 35)
    {
        g_RandomEventMultiplier = 2;
        g_RandomEventEndsAt = now + GetRandomFloat(150.0, 300.0);
        strcopy(g_RandomEventName, sizeof(g_RandomEventName), "Credit Surge");
        RenownChatAll("{value}Credit Surge{reset}. Credits are worth {value}2x XP{reset} for the next few minutes.");
        ShowRenownAnnouncement("RANDOM EVENT\nCREDIT SURGE · 2x XP\nPick up MvM credits now");
    }
    return Plugin_Continue;
}

void RefillPlayerAmmo(int client)
{
    if (!HasEntProp(client, Prop_Send, "m_iAmmo"))
    {
        return;
    }
    int ammoCount = GetEntPropArraySize(client, Prop_Send, "m_iAmmo");
    if (ammoCount < 1)
    {
        return;
    }
    if (ammoCount > 64)
    {
        ammoCount = 64;
    }
    for (int ammo = 0; ammo < ammoCount; ammo++)
    {
        SetEntProp(client, Prop_Send, "m_iAmmo", 999, 4, ammo);
    }
}

void ApplyExpeditionAmmoRegen(int client)
{
#if defined _tf2attributes_included
    if (!IsRenownPlayer(client) || !IsPlayerAlive(client))
    {
        return;
    }

    // Attribute 112 is an on-wearer percentage that replenishes reserved ammo
    // every five seconds. 100% plus the server refill loop makes the Expedition
    // rule reliable even for weapons whose client ammo HUD lags behind.
    Address current = TF2Attrib_GetByDefIndex(client, RENOWN_EXPEDITION_AMMO_REGEN_ATTRIBUTE);
    if (current == Address_Null || FloatAbs(TF2Attrib_GetValue(current) - RENOWN_EXPEDITION_AMMO_REGEN_VALUE) > 0.01)
    {
        if (TF2Attrib_SetByDefIndex(client, RENOWN_EXPEDITION_AMMO_REGEN_ATTRIBUTE, RENOWN_EXPEDITION_AMMO_REGEN_VALUE))
        {
            TF2Attrib_ClearCache(client);
        }
    }
#endif
}

void ApplyMvMPlayerLimits()
{
    if (g_CvarMvmMinPlayers != null)
    {
        SetConVarInt(g_CvarMvmMinPlayers, 1, true, true);
    }
    if (!IsRenownMvmRuntime())
    {
        return;
    }

    int players = GetConVarInt(g_CvarMvmPlayerSlots);
    if (players < 1)
    {
        players = RENOWN_MVM_PLAYER_SLOTS;
    }
    if (players > 10)
    {
        players = 10;
    }

    int maxConnected = GetConVarInt(g_CvarMvmMaxConnected);
    if (maxConnected < players)
    {
        maxConnected = players;
    }
    if (maxConnected > 32)
    {
        maxConnected = 32;
    }
    if (g_CvarMvmDefenders != null)
    {
        SetConVarInt(g_CvarMvmDefenders, players);
    }
    if (g_CvarMvmMaxConnectedPlayers != null)
    {
        SetConVarInt(g_CvarMvmMaxConnectedPlayers, maxConnected);
    }
    if (MaxClients < players)
    {
        LogError("Renown requested %d MvM players but MaxClients=%d; launch the server with +maxplayers 32 or higher", players, MaxClients);
    }
}

void QueueExpeditionAutoReady(int client)
{
    if (!GetConVarBool(g_CvarExpeditionAutoReady) || g_Mode != Mode_Expedition || !IsRenownMvmRuntime() || !IsRenownPlayer(client) || GetClientTeam(client) != view_as<int>(TFTeam_Red))
    {
        return;
    }
    CreateTimer(1.0, Timer_AutoReadyExpeditionPlayer, GetClientUserId(client), TIMER_FLAG_NO_MAPCHANGE);
}

void QueueExpeditionAutoReadyAll()
{
    if (!GetConVarBool(g_CvarExpeditionAutoReady) || g_Mode != Mode_Expedition || !IsRenownMvmRuntime())
    {
        return;
    }
    for (int client = 1; client <= MaxClients; client++)
    {
        QueueExpeditionAutoReady(client);
    }
}

public Action Timer_AutoReadyExpeditionPlayer(Handle timer, any userid)
{
    int client = GetClientOfUserId(userid);
    if (!GetConVarBool(g_CvarExpeditionAutoReady) || g_Mode != Mode_Expedition || !IsRenownMvmRuntime() || !IsRenownPlayer(client))
    {
        return Plugin_Stop;
    }

    int required = 1;
    if (g_CvarMvmMinPlayers != null)
    {
        required = GetConVarInt(g_CvarMvmMinPlayers);
        if (required < 1)
        {
            required = 1;
        }
    }
    int readyPlayers = 0;
    for (int player = 1; player <= MaxClients; player++)
    {
        if (IsRenownPlayer(player) && GetClientTeam(player) == view_as<int>(TFTeam_Red))
        {
            readyPlayers++;
        }
    }
    if (readyPlayers < required)
    {
        return Plugin_Stop;
    }

    FakeClientCommand(client, "tournament_player_readystate 1");
    return Plugin_Stop;
}

void DisableExpeditionBombObjective()
{
    if (g_Mode != Mode_Expedition)
    {
        return;
    }
    DisableObjectiveClass("item_teamflag");
    DisableObjectiveClass("tf_generic_bomb");
}

void DisableObjectiveClass(const char[] classname)
{
    int entity = -1;
    while ((entity = FindEntityByClassname(entity, classname)) != -1)
    {
        if (entity == g_ExpeditionPressureFlag || FindDropRecord(entity) != -1)
        {
            continue;
        }
        if (FindDisabledObjective(entity) == -1)
        {
            g_DisabledObjectiveFlags.Push(EntIndexToEntRef(entity));
        }
        AcceptEntityInput(entity, "Disable");
        SetEntityRenderMode(entity, RENDER_NONE);
    }
}

void RestoreExpeditionBombObjective()
{
    if (g_DisabledObjectiveFlags == null)
    {
        return;
    }
    for (int index = 0; index < g_DisabledObjectiveFlags.Length; index++)
    {
        int entity = EntRefToEntIndex(g_DisabledObjectiveFlags.Get(index));
        if (entity != INVALID_ENT_REFERENCE && IsValidEntity(entity))
        {
            AcceptEntityInput(entity, "Enable");
            SetEntityRenderMode(entity, RENDER_NORMAL);
        }
    }
    g_DisabledObjectiveFlags.Clear();
}

int FindDisabledObjective(int entity)
{
    if (g_DisabledObjectiveFlags == null)
    {
        return -1;
    }
    for (int index = 0; index < g_DisabledObjectiveFlags.Length; index++)
    {
        if (EntRefToEntIndex(g_DisabledObjectiveFlags.Get(index)) == entity)
        {
            return index;
        }
    }
    return -1;
}

void ScheduleExpeditionObjectiveDisable()
{
    if (g_ObjectiveTimer != null)
    {
        KillTimer(g_ObjectiveTimer);
    }
    g_ObjectiveTimer = CreateTimer(1.0, Timer_ApplyExpeditionObjective, _, TIMER_FLAG_NO_MAPCHANGE);
}

void CreatePressureFlag()
{
    if (g_ExpeditionPressureFlag != -1 && IsValidEntity(g_ExpeditionPressureFlag))
    {
        return;
    }
    int entity = CreateRenownPickup("item_teamflag", "renown_expedition_pressure");
    if (entity == -1)
    {
        LogError("Renown Expedition could not create the GameType 6 pressure flag");
        return;
    }
    SetEntityRenderMode(entity, RENDER_NONE);
    if (HasEntProp(entity, Prop_Send, "m_iTeamNum"))
    {
        SetEntProp(entity, Prop_Send, "m_iTeamNum", 0);
    }
    SDKHook(entity, SDKHook_StartTouch, OnPressureFlagStartTouch);
    g_ExpeditionPressureFlag = entity;
}

void TeleportPressureFlagToRandomPlayer(int exclude)
{
    if (g_Mode != Mode_Expedition || !g_RunActive)
    {
        return;
    }
    CreatePressureFlag();
    if (g_ExpeditionPressureFlag == -1 || !IsValidEntity(g_ExpeditionPressureFlag))
    {
        return;
    }

    int target = FindRandomRenownPlayer(exclude);
    if (target == -1)
    {
        return;
    }
    AcceptEntityInput(g_ExpeditionPressureFlag, "ForceDrop");
    float origin[3];
    GetClientAbsOrigin(target, origin);
    origin[2] += 36.0;
    TeleportEntity(g_ExpeditionPressureFlag, origin, NULL_VECTOR, NULL_VECTOR);
    SetEntityRenderMode(g_ExpeditionPressureFlag, RENDER_NONE);
    PlayRenownPressureSound(g_ExpeditionPressureFlag);
    PrintHintText(target, "Expedition pressure shifted to you");
}

public Action OnPressureFlagStartTouch(int entity, int other)
{
    // The flag is intentionally invisible and has no pickup reward. It is an
    // Expedition pressure marker that keeps the team moving between waves.
    return Plugin_Continue;
}

void RemovePressureFlag()
{
    if (g_ExpeditionPressureFlag != -1 && IsValidEntity(g_ExpeditionPressureFlag))
    {
        AcceptEntityInput(g_ExpeditionPressureFlag, "Kill");
    }
    g_ExpeditionPressureFlag = -1;
}

bool IsMvMMap()
{
    if (g_CurrentMap[0] == '\0')
    {
        char map[PLATFORM_MAX_PATH];
        GetRenownMapName(map, sizeof(map));
        return StrContains(map, "mvm_", false) == 0;
    }
    return StrContains(g_CurrentMap, "mvm_", false) == 0;
}

char[] GetModeDisplayName()
{
    static char name[32];
    switch (g_Mode)
    {
        case Mode_Rift: strcopy(name, sizeof(name), "Mission");
        case Mode_Expedition: strcopy(name, sizeof(name), "Expedition");
        case Mode_Aot: strcopy(name, sizeof(name), "Attack on Teufort");
    }
    return name;
}

void SetMode(RenownMode mode)
{
    g_Mode = mode;
    if (g_CvarMode != null)
    {
        SetConVarString(g_CvarMode, GetModeName());
    }
    if (mode == Mode_Expedition)
    {
        ScheduleExpeditionObjectiveDisable();
        g_NextPressureAt = GetGameTime() + 5.0;
        if (g_CvarMvmEndless != null && IsRenownMvmRuntime())
        {
            SetConVarInt(g_CvarMvmEndless, 1);
        }
    }
    else
    {
        RestoreExpeditionBombObjective();
        if (g_CvarMvmEndless != null && IsRenownMvmRuntime())
        {
            SetConVarInt(g_CvarMvmEndless, 0);
        }
    }
    ApplyMvMPlayerLimits();
}

bool SetModeFromString(const char[] mode)
{
    if (StrEqual(mode, "rift", false))
    {
        SetMode(Mode_Rift);
        return true;
    }
    if (StrEqual(mode, "expedition", false))
    {
        SetMode(Mode_Expedition);
        return true;
    }
    if (StrEqual(mode, "aot", false))
    {
        SetMode(Mode_Aot);
        return true;
    }
    return false;
}

char[] GetModeName()
{
    static char name[24];
    switch (g_Mode)
    {
        case Mode_Rift: strcopy(name, sizeof(name), "rift");
        case Mode_Expedition: strcopy(name, sizeof(name), "expedition");
        // AOT is a normal-map route family inside Missions, not a public
        // third queue. Keep the internal enum while reporting the Mission
        // contract namespace to the server/backend.
        case Mode_Aot: strcopy(name, sizeof(name), "rift");
    }
    return name;
}

bool IsRenownPlayer(int client)
{
    return client >= 1 && client <= MaxClients && IsClientInGame(client) && !IsFakeClient(client) && GetClientTeam(client) >= view_as<int>(TFTeam_Spectator);
}

int FindRandomRenownPlayer(int exclude)
{
    int players[MAXPLAYERS + 1];
    int count = 0;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (client != exclude && IsRenownPlayer(client))
        {
            players[count++] = client;
        }
    }
    if (count == 0)
    {
        return -1;
    }
    return players[GetRandomInt(0, count - 1)];
}

int FillAllRenownPlayers(int actors[MAXPLAYERS + 1], int maxActors)
{
    int count = 0;
    for (int client = 1; client <= MaxClients && count < maxActors; client++)
    {
        if (IsRenownPlayer(client))
        {
            actors[count++] = client;
        }
    }
    return count;
}
