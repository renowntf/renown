#if defined _RENOWN_TIERS_INCLUDED
    #endinput
#endif
#define _RENOWN_TIERS_INCLUDED

// Charge classes (sizes, health, damage, the roll and the look) are in
// charge.inc, Chaos traits in chaos.inc.

// The id the queue and leave reports know this run by (shorthanded.inc). A
// mission started over keeps it: it is still the same match.
char g_RenownMatchRunId[sizeof(g_RunId)];

void StartRenownRun()
{
    // Before the new run id: heads taken since the last run ended.
    BankRenownLateHeadSacks();
    // A run can be started over without the old one ending first.
    OnRenownExtractionRunEnded(false);
    VoidRenownTimer("the run was restarted", true);
    g_RunActive = true;
    g_RollingWaveClearedAt = 0.0;
    g_Wave = 0;
    g_TotalWaves = 0;
    ResetRenownRunResult();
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
    strcopy(g_RenownMatchRunId, sizeof(g_RenownMatchRunId), g_RunId);
    OnRenownDutyRunStarted();
    OnRenownLiveRunStarted();
    OnRenownExpeditionRunStarted();

    if (g_Mode == Mode_Expedition)
    {
        StartTeamObjectives();
        DisableExpeditionBombObjective();
        ScheduleRenownStageDoors();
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
    StartNextRenownWave();
    bool charged = RenownRareGradesActive();
    RenownChatAll("%s started, {cmd}!renown{reset} for the menu", GetModeDisplayName());
    char startAnnouncement[192];
    FormatEx(startAnnouncement, sizeof(startAnnouncement), "%s ONLINE\nMap: %s%s", GetModeDisplayName(), g_CurrentMap, charged ? "\nWatch for charged robots" : "");
    ShowRenownAnnouncement(startAnnouncement);
}

// What a run has reached so far, all back to nothing.
void ResetRenownRunResult()
{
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
    ClearRenownRunMark();
}

// The mission starts over after cleared waves, by a vote or a mission reset
// (renowntf/renown#489, BeginRenownWave): the run so far is saved as not
// finished, and what is played from here is a run of its own. The match goes
// on: nothing is announced, and seats, playlist and match id stay.
void RestartRenownRun()
{
    char previous[sizeof(g_RunId)];
    strcopy(previous, sizeof(previous), g_RunId);
    // The try the reset cut off is not in the run's time.
    DropRenownRunPlayWave();
    // A run that ended has its record already (FinishRenownRun).
    if (g_RunActive)
    {
        int duration = GetRunDurationSeconds();
        for (int client = 1; client <= MaxClients; client++)
        {
            if (IsRenownPlayer(client) && g_StateLoaded[client])
            {
                RecordRenownMercRun(client, duration, false, 0, 0);
            }
        }
    }
    bool banner = IsRenownSquadBannerUp();
    ResetRenownRunResult();
    FormatEx(g_RunId, sizeof(g_RunId), "%s-%d", g_CurrentMap, GetTime());
    MoveRenownHeadSacks(previous, g_RunId);
    OnRenownDutyRunRestarted(banner);
    OnRenownLiveRunStarted();
    LogMessage("Renown run started over: %s is now %s", previous, g_RunId);
}

// Counts the next wave. TF2's population director makes its robots: Renown
// only decorates one when its player_spawn event arrives.
void StartNextRenownWave()
{
    g_Wave++;
    if (g_Wave > g_RunBestWave)
    {
        g_RunBestWave = g_Wave;
    }
}

void HandleExistingBotSpawn(int client)
{
    if (!g_RunActive || !IsClientInGame(client) || !IsFakeClient(client) || GetClientTeam(client) != RenownRobotTeam())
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

// A moment after TF2 placed the robot. Renown moves a robot only in the Expedition runs renown_random_spawns
// lists (Expeditions, Raid, Escort and Gauntlet by default), where robots
// come from every side (exp_spawns.inc), and only there shows the teleport-in
// effect. In a Mission and on an Attack on Teufort map the robot stays where
// the mission spawned it.
public Action Timer_PlaceThreatSpawn(Handle timer, any userid)
{
    int bot = GetClientOfUserId(userid);
    if (!IsThreatClient(bot) || !g_RunActive || !IsRenownExpeditionMode())
    {
        return Plugin_Stop;
    }

    if (!IsRenownRandomSpawnRun())
    {
        return Plugin_Stop;
    }
    // Moved, with the effect, in the next ticks (exp_spawns_search.inc).
    QueueRenownExpeditionRobot(bot);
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
