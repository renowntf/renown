#if defined _RENOWN_INVASION_INCLUDED
    #endinput
#endif
#define _RENOWN_INVASION_INCLUDED

// Invasion: reverse MvM. The players are the robots on BLU, carry the bomb
// and deploy it; RED is held by Defender Bots. The playlist sends objective
// "invasion" on a Mission (mode rift, the popfile's own waves);
// renown_objective invasion forces it for an operator or a test.
//
// Upstream Be With Robots: Expanded & Enhanced (robot players, the bomb) and
// Defender Bots (the RED bots) do the heavy lifting, unmodified. This module
// and the invasion_*.inc modules are Renown's glue:
//
//   invasion_config.inc          the upstream plugins' settings
//   invasion_teams.inc           humans to BLU as robots, RED filled with bots
//   invasion_inputs.inc          the map inputs Invasion listens to
//   invasion_waves.inc           deploy wins the wave, a cleared wave is lost
//   invasion_bomb.inc            the deploy: animation, Rapid Deploy, message
//   invasion_puppet.inc          the stand-in model that plays an animation
//   invasion_credits.inc         the credit ledger and the credits on the HUD
//   invasion_station.inc         the BLU upgrade station and the holograms
//   invasion_augments.inc        the augmentation menu and its price table
//   invasion_augment_effects.inc homing rockets and the hidden sniper laser
//   invasion_allies.inc          AI allies: boss bar, thrown food
//   invasion_food.inc            the robot eat animation
//   invasion_signs.inc           the robot hologram signs, turned round
//   invasion_notices.inc         map messages and wave times on screen
//   invasion_progress.inc        stats and contract events

#define RENOWN_INVASION_TICK 1.0

// True while this map plays Invasion. Refreshed at map start, when the
// playlist answers, when the mode or renown_objective changes and at every
// round start.
bool g_RenownInvasion;
Handle g_RenownInvasionTimer;

// The team the players (Renown's mercs) are on: BLU in Invasion, else RED.
int RenownMercTeam()
{
    return g_RenownInvasion ? view_as<int>(TFTeam_Blue) : view_as<int>(TFTeam_Red);
}

// Invasion plays on an MvM map with the popfile's own waves, and needs both
// upstream plugins.
bool ComputeRenownInvasion()
{
    return g_Mode == Mode_Rift && IsMvMMap() && GetRenownConfiguredObjective() == RenownObjective_Invasion && AreRenownInvasionDependenciesLoaded();
}

void RefreshRenownInvasion()
{
    bool active = ComputeRenownInvasion();
    if (active == g_RenownInvasion)
    {
        if (active)
        {
            // A round start: TF2 made the map's entities again.
            RefreshRenownInvasionMap();
        }
        return;
    }
    if (!active && GetRenownConfiguredObjective() == RenownObjective_Invasion && !AreRenownInvasionDependenciesLoaded())
    {
        LogError("Renown Invasion needs Be With Robots: Expanded & Enhanced and Defender Bots loaded; %s plays as a plain Mission", g_CurrentMap);
    }
    g_RenownInvasion = active;
    LogMessage("Renown Invasion is %s on %s", active ? "on" : "off", g_CurrentMap);
    RenownTrace("invasion_state", "on=%d map=%s", active, g_CurrentMap);
    if (active)
    {
        StartRenownInvasion();
    }
    else
    {
        StopRenownInvasion();
    }
}

void InitRenownInvasion()
{
    if (g_CvarObjective != null)
    {
        g_CvarObjective.AddChangeHook(OnRenownInvasionObjectiveChanged);
    }
    HookEventEx("teamplay_round_start", Event_RenownInvasionRoundStart, EventHookMode_Post);
    HookEventEx("player_spawn", Event_RenownInvasionSpawn, EventHookMode_Post);
    HookEventEx("player_hurt", Event_RenownInvasionAllyHurt, EventHookMode_Post);
    InitRenownInvasionTeams();
    InitRenownInvasionInputs();
    InitRenownInvasionBomb();
    InitRenownInvasionCredits();
    InitRenownInvasionStation();
    InitRenownInvasionAugments();
    InitRenownInvasionAugmentEffects();
    InitRenownInvasionSigns();
    InitRenownInvasionProgress();
}

public void OnRenownInvasionObjectiveChanged(ConVar convar, const char[] oldValue, const char[] newValue)
{
    RefreshRenownInvasion();
}

public void Event_RenownInvasionRoundStart(Event event, const char[] name, bool dontBroadcast)
{
    RefreshRenownInvasion();
}

// A new map starts off; the playlist answer or the convar turns it on.
void RenownInvasionMapStart()
{
    g_RenownInvasion = false;
    ResetRenownInvasionWaves();
    ResetRenownAugmentsAll();
    ClearRenownHomingRockets();
    // The map's entities are gone: forget every reference to them.
    ForgetRenownInvasionDeploys();
    ForgetRenownStationParts();
    ForgetRenownTurnedSigns();
    for (int client = 1; client <= MaxClients; client++)
    {
        RenownInvasionClientPutInServer(client);
    }
}

void StartRenownInvasion()
{
    ApplyRenownInvasionSettings();
    ApplyMvMPlayerLimits();
    ResetRenownInvasionWaves();
    ResetRenownInvasionCreditsAll();
    ResetRenownAugmentsAll();
    RefreshRenownInvasionMap();
    if (g_RenownInvasionTimer == null)
    {
        // Lives past a map change, so its handle is never a dead one: the next
        // map stops it here or in its own tick.
        g_RenownInvasionTimer = CreateTimer(RENOWN_INVASION_TICK, Timer_RenownInvasionTick, _, TIMER_REPEAT);
    }
    for (int client = 1; client <= MaxClients; client++)
    {
        SendRenownInvasionPlayerToBlu(client);
    }
}

void StopRenownInvasion()
{
    RestoreRenownInvasionSettings();
    ApplyMvMPlayerLimits();
    UnhookRenownInvasionCaptureZones();
    RemoveRenownInvasionStation();
    RestoreRenownInvasionSigns();
    HideRenownInvasionPuppetsAll();
    ClearRenownInvasionAllies();
    ClearRenownHomingRockets();
    delete g_RenownInvasionTimer;
}

// The plugin unloads: the server's settings, the BLU station and the signs
// go back as they were.
void RenownInvasionPluginEnd()
{
    if (g_RenownInvasion)
    {
        g_RenownInvasion = false;
        StopRenownInvasion();
    }
}

// What the map makes again at every round reset: the hatch to watch, the
// BLU station, RED's hidden hologram and the turned signs.
void RefreshRenownInvasionMap()
{
    HookRenownInvasionCaptureZones();
    BuildRenownInvasionStation();
    TurnRenownInvasionSigns();
}

public Action Timer_RenownInvasionTick(Handle timer)
{
    if (!g_RenownInvasion)
    {
        g_RenownInvasionTimer = null;
        return Plugin_Stop;
    }
    FillRenownInvasionDefenders();
    GateRenownInvasionDefendersReady();
    ShowRenownInvasionReadyHint();
    UpdateRenownInvasionBossBar();
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownInvasionRobotPlayer(client))
        {
            if (GetClientTeam(client) != view_as<int>(TFTeam_Blue))
            {
                SendRenownInvasionPlayerToBlu(client);
            }
            ShowRenownInvasionCredits(client);
        }
    }
    return Plugin_Continue;
}

public void Event_RenownInvasionSpawn(Event event, const char[] name, bool dontBroadcast)
{
    if (!g_RenownInvasion)
    {
        return;
    }
    int client = GetClientOfUserId(event.GetInt("userid"));
    if (client < 1)
    {
        return;
    }
    HideRenownInvasionPuppet(client);
    if (IsRenownInvasionBluPlayer(client))
    {
        int userId = GetClientUserId(client);
        // After Be With Robots has made the robot (template, loadout, the
        // drop value in m_nCurrency).
        CreateTimer(0.3, Timer_RenownInvasionMirrorCredits, userId, TIMER_FLAG_NO_MAPCHANGE);
        CreateTimer(0.4, Timer_RenownInvasionApplyAugments, userId, TIMER_FLAG_NO_MAPCHANGE);
        CreateTimer(0.5, Timer_RenownInvasionKeepClass, userId, TIMER_FLAG_NO_MAPCHANGE);
        return;
    }
    OnRenownInvasionAllySpawn(client);
}

public Action Timer_RenownInvasionKeepClass(Handle timer, any userId)
{
    int client = GetClientOfUserId(userId);
    if (client > 0)
    {
        KeepRenownInvasionClass(client);
    }
    return Plugin_Stop;
}

void HandleRenownInvasionEntityCreated(int entity, const char[] classname)
{
    HandleRenownInvasionInputEntityCreated(entity, classname);
    HandleRenownAugmentEntityCreated(entity, classname);
    HandleRenownAllyEntityCreated(entity, classname);
}

void RenownInvasionClientPutInServer(int client)
{
    ResetRenownInvasionCreditClient(client);
    ResetRenownAugmentClient(client);
    ResetRenownInvasionTeamClient(client);
    ResetRenownEatingClient(client);
    ForgetRenownInvasionPuppet(client);
    StopRenownInvasionDeploy(client);
}

void RenownInvasionClientDisconnect(int client)
{
    StopRenownInvasionDeploy(client);
    OnRenownInvasionPlayerDeath(client);
}

void TickRenownInvasionFrame()
{
    if (g_RenownInvasion)
    {
        TickRenownHomingRockets();
        // A deploying carrier stays in first person (invasion_puppet.inc).
        KeepRenownCarriersFirstPerson();
    }
}
