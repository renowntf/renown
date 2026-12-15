#if defined _RENOWN_TIERS_INCLUDED
    #endinput
#endif
#define _RENOWN_TIERS_INCLUDED

// Charge classes (sizes, health, damage, the roll and the look) are in
// charge.inc, Chaos traits in chaos.inc.

void StartRenownRun()
{
    // A run can be started over without the old one ending first.
    OnRenownExtractionRunEnded(false);
    VoidRenownTimer("the run was restarted", true);
    g_RunActive = true;
    g_RollingWaveClearedAt = 0.0;
    g_Wave = 0;
    g_TotalWaves = 0;
    g_RunBestWave = 0;
    g_RunCompleted = false;
    g_RunStars = 0;
    g_RunDucks = 0;
    for (int index = 0; index < RENOWN_MAX_WAVE_RECORDS; index++)
    {
        g_WaveStars[index] = 0;
    }
    ResetRenownWavePars();
    g_RunStartedAt = GetGameTime();
    g_WaveStartedAt = g_RunStartedAt;
    ResetRenownRunPlayClock();
    char configuredMission[RENOWN_MAX_RUN_MISSION];
    GetConVarString(g_CvarMissionId, configuredMission, sizeof(configuredMission));
    if (StrEqual(configuredMission, "auto", false) || configuredMission[0] == '\0')
    {
        ResolveRenownMission(g_CurrentMission, sizeof(g_CurrentMission));
    }
    else
    {
        strcopy(g_CurrentMission, sizeof(g_CurrentMission), configuredMission);
    }
    SanitizeRunIdentifier(g_CurrentMission, sizeof(g_CurrentMission));
    FormatEx(g_RunId, sizeof(g_RunId), "%s-%d", g_CurrentMap, GetTime());
    OnRenownDutyRunStarted();
    OnRenownLiveRunStarted();
    OnRenownExpeditionRunStarted();
    g_CustomThreatLoop = g_Mode == Mode_Expedition && !IsRenownMvmRuntime();

    if (g_Mode == Mode_Expedition)
    {
        StartTeamObjectives();
        DisableExpeditionBombObjective();
        if (g_CvarMvmEndless != null && IsRenownMvmRuntime())
        {
            SetConVarInt(g_CvarMvmEndless, 1);
        }
    }
    else
    {
        StopTeamObjectives();
    }
    RenownTrace("run_start", "mode=%s map=%s mission=%s", g_Mode == Mode_Expedition ? "expedition" : g_Mode == Mode_Aot ? "aot" : "rift", g_CurrentMap, g_CurrentMission);
    StartNextThreatWave();
    bool charged = RenownRareGradesActive();
    RenownChatAll("%s started, {cmd}!renown{reset} for the menu", GetModeDisplayName());
    char startAnnouncement[192];
    FormatEx(startAnnouncement, sizeof(startAnnouncement), "%s ONLINE\nMap: %s%s", GetModeDisplayName(), g_CurrentMap, charged ? "\nWatch for charged robots" : "");
    ShowRenownAnnouncement(startAnnouncement);
}

void StartNextThreatWave()
{
    g_Wave++;
    if (g_Wave > g_RunBestWave)
    {
        g_RunBestWave = g_Wave;
    }
    StartThreatWave(g_Wave);
}

void StartThreatWave(int wave)
{
    if (wave < 1)
    {
        return;
    }
    g_Wave = wave;
    g_RunBestWave = wave > g_RunBestWave ? wave : g_RunBestWave;
    // The MvM population director owns bot creation. Renown only decorates an
    // existing robot when its player_spawn event arrives; it never creates a
    // fake replacement that could bypass the map's population and nav logic.
}

public Action Timer_SpawnThreat(Handle timer)
{
    return Plugin_Stop;
}

public Action Timer_NextThreatWave(Handle timer)
{
    if (g_CustomThreatLoop && g_RunActive)
    {
        StartNextThreatWave();
    }
    return Plugin_Stop;
}

void HandleExistingBotSpawn(int client)
{
    if (!g_RunActive || !IsClientInGame(client) || !IsFakeClient(client) || GetClientTeam(client) != view_as<int>(TFTeam_Blue))
    {
        return;
    }

    // Stock until the roll below says otherwise. The roll waits a moment: TF2's
    // population spawner sets a robot's scale, health and attributes after
    // player_spawn, and would undo a tier applied now.
    g_BotTier[client] = view_as<int>(Tier_Civilian);
    g_BotBaseHealth[client] = 0;
    ClearRenownTierBonus(client);
    CreateTimer(0.05, Timer_PlaceThreatSpawn, GetClientUserId(client), TIMER_FLAG_NO_MAPCHANGE);
    CreateTimer(0.2, Timer_ApplyThreatTier, GetClientUserId(client), TIMER_FLAG_NO_MAPCHANGE);
}

// A moment after TF2 placed the robot. In an Expedition it may roll a threat
// giant. Renown moves a robot only in the Expedition runs renown_random_spawns
// lists (Expeditions, Raid, Escort and Gauntlet by default), where robots
// come from every side (exp_spawns.inc), and only there shows the teleport-in
// effect. In a Mission and on an Attack on Teufort map the robot stays where
// the mission spawned it.
public Action Timer_PlaceThreatSpawn(Handle timer, any userid)
{
    int bot = GetClientOfUserId(userid);
    if (!IsThreatClient(bot) || !g_RunActive || !IsRenownThreatActive())
    {
        return Plugin_Stop;
    }

    RollRenownThreatGiant(bot);
    if (!IsRenownRandomSpawnRun())
    {
        return Plugin_Stop;
    }
    PlaceRenownExpeditionRobot(bot);
    SpawnMvmTeleport(bot);
    return Plugin_Stop;
}

// A random checked nav spot for a Halloween boss, a skeleton or the Extraction
// Teleporter. Robots are not put on one.
bool FindRandomThreatSpawnOrigin(float origin[3], int ignoreEntity = -1)
{
    float scale = 1.0;
    if (ignoreEntity >= 1 && ignoreEntity <= MaxClients && IsClientInGame(ignoreEntity) && HasEntProp(ignoreEntity, Prop_Send, "m_flModelScale"))
    {
        scale = GetEntPropFloat(ignoreEntity, Prop_Send, "m_flModelScale");
    }
    return FindRandomRenownNavSpawnOrigin(origin, ignoreEntity, scale);
}

void SpawnMvmTeleport(int client)
{
    if (!IsClientInGame(client))
    {
        return;
    }
    int particle = CreateEntityByName("info_particle_system");
    if (particle == -1)
    {
        return;
    }
    DispatchKeyValue(particle, "effect_name", RENOWN_SPAWN_PARTICLE);
    if (!DispatchSpawn(particle) || !IsValidEntity(particle))
    {
        if (IsValidEntity(particle))
        {
            AcceptEntityInput(particle, "Kill");
        }
        return;
    }
    float origin[3];
    GetClientAbsOrigin(client, origin);
    TeleportEntity(particle, origin, NULL_VECTOR, NULL_VECTOR);
    ActivateEntity(particle);
    AcceptEntityInput(particle, "start");
    PlayRenownVariantSpawnSound(client);
    // This is a spawn cue only; it never stays attached to the robot.
    CreateTimer(1.15, Timer_RemoveEntity, EntIndexToEntRef(particle), TIMER_FLAG_NO_MAPCHANGE);
}

public Action Timer_RemoveEntity(Handle timer, any ref)
{
    int entity = EntRefToEntIndex(ref);
    if (entity != INVALID_ENT_REFERENCE && IsValidEntity(entity))
    {
        AcceptEntityInput(entity, "Kill");
    }
    return Plugin_Stop;
}

RenownTier GetThreatTier(int client)
{
    if (client < 1 || client > MaxClients)
    {
        return Tier_Civilian;
    }
    return view_as<RenownTier>(g_BotTier[client]);
}

bool IsThreatClient(int client)
{
    return client >= 1 && client <= MaxClients && IsClientInGame(client) && IsFakeClient(client) && g_BotTier[client] >= view_as<int>(Tier_Civilian) && g_BotTier[client] < view_as<int>(Tier_Count);
}
