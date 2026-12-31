#if defined _RENOWN_RUN_OBJECTIVE_INCLUDED
    #endinput
#endif
#define _RENOWN_RUN_OBJECTIVE_INCLUDED

// The timed objective of the Raid and Escort playlists. Both play by the
// Expedition rules (endless waves, the pressure marker, unlimited ammo,
// regen, charged robots) and add one objective that wins the run. Each is
// one wave and one mission (mission_end.inc): when the clock runs out, or
// the robots take the wave, the wave starts again with the objective, and
// the run goes on (#239). A won mission moves the playlist on.
//
//   raid    control points to capture in order (raid.inc)
//   escort  the Civilian to walk through its drop points (escort_vip.inc)
//   civilian  three Engineers to keep alive until the clock runs out
//           (sidequest/civilian.inc)
//   fort    a fort to keep standing until the clock runs out; it stands from
//           the setup on (sidequest/fort.inc)
//
// The playlist's answer names the objective ("objective"); renown_objective
// forces one, for an operator or a test. It starts a moment after wave 1
// starts. Its route comes from the nav mesh or, on a map without one, from
// the ground graph (ground_graph.inc), which grows as mercs and robots walk.
// When no plan fits (a Raid first takes the fallback points of
// raid_fallback.inc, and only holds when not one point fits):
//   - with a nav mesh, it is off for the map at once;
//   - without one, the standing Protect the Engineers objective stands in and
//     the plan runs again at the next wave start, up to
//     RENOWN_OBJECTIVE_GROUND_WAVES tries, then it is off for the map.
// Off, the run is a plain Expedition with the Courier escort of the
// Expeditions playlist (or the standing Engineers where that finds no route
// either). Only the server log says why; players see no error.

// Wave starts a map without a nav mesh tries to plan the objective before it
// is off for the map.
#define RENOWN_OBJECTIVE_GROUND_WAVES 3

ConVar g_CvarObjective;
// The objective this map could not hold.
RenownObjective g_RenownObjectiveOff = RenownObjective_None;
// Plans that found no route on this map, and whether Protect the Engineers
// stands in while the objective waits for one.
int g_RenownObjectiveWaits;
bool g_RenownObjectiveStandIn;
char g_RenownObjectiveBadValue[16];

void CreateRenownObjectiveConVars()
{
    g_CvarObjective = CreateConVar("renown_objective", "auto", "Run objective: auto (what the playlist says), none, raid, escort, gauntlet, civilian or fort", FCVAR_NOTIFY);
    CreateRenownRaidConVars();
    CreateRenownVipConVars();
    CreateRenownMissionEndConVars();
    InitRenownSideQuests();
    InitRenownLostWave();
    HookEventEx("mvm_begin_wave", Event_RenownObjectiveWaveBegin, EventHookMode_Post);
    HookEventEx("teamplay_round_win", Event_RenownObjectiveRoundEnd, EventHookMode_Post);
}

void RenownObjectiveMapStart()
{
    g_RenownObjectiveOff = RenownObjective_None;
    ClearRenownObjectiveHold();
    PrecacheRenownObjectiveClock();
    StopRenownObjectiveClock();
    RenownRaidMapStart();
    RenownVipMapStart();
    RenownMissionEndMapStart();
    RenownSideQuestMapStart();
}

// An unknown value is none.
RenownObjective ParseRenownObjectiveId(const char[] id)
{
    for (int index = 0; index < view_as<int>(RenownObjective_Count); index++)
    {
        if (StrEqual(id, g_RenownObjectiveIds[view_as<RenownObjective>(index)], false))
        {
            return view_as<RenownObjective>(index);
        }
    }
    return RenownObjective_None;
}

// renown_objective, or the playlist's answer for auto. An unknown value is
// logged once and read as auto.
RenownObjective GetRenownConfiguredObjective()
{
    if (g_CvarObjective != null)
    {
        char value[16];
        GetConVarString(g_CvarObjective, value, sizeof(value));
        TrimString(value);
        if (value[0] != '\0' && !StrEqual(value, "auto", false))
        {
            for (int index = 0; index < view_as<int>(RenownObjective_Count); index++)
            {
                if (StrEqual(value, g_RenownObjectiveIds[view_as<RenownObjective>(index)], false))
                {
                    return view_as<RenownObjective>(index);
                }
            }
            if (!StrEqual(value, g_RenownObjectiveBadValue))
            {
                strcopy(g_RenownObjectiveBadValue, sizeof(g_RenownObjectiveBadValue), value);
                LogError("renown_objective \"%s\" is not auto, none, raid, escort, gauntlet, civilian or fort. Using auto.", value);
            }
        }
    }
    if (g_PlaylistActive)
    {
        return view_as<RenownObjective>(g_Playlist.objective);
    }
    return RenownObjective_None;
}

// The objective this run plays for. Only an Expedition has one.
RenownObjective GetRenownRunObjective()
{
    if (g_Mode != Mode_Expedition)
    {
        return RenownObjective_None;
    }
    RenownObjective objective = GetRenownConfiguredObjective();
    return objective == g_RenownObjectiveOff ? RenownObjective_None : objective;
}

// The map cannot hold this objective. The run goes on as a plain Expedition.
// For the admins' log only: players just see the Expedition go on.
void SwitchOffRenownObjective(RenownObjective objective, const char[] reason)
{
    g_RenownObjectiveOff = objective;
    RenownTrace("objective_off", "%s: %s", g_RenownObjectiveIds[objective], reason);
    LogMessage("Renown %s is off on %s: %s. The run is a plain Expedition.", g_RenownObjectiveIds[objective], g_CurrentMap, reason);
}

// No plan fit this time. Without a nav mesh the ground graph may fit one
// after another wave of walking, so Protect the Engineers stands in and the
// objective tries again at the next wave start; with a nav mesh, or after
// RENOWN_OBJECTIVE_GROUND_WAVES tries, it is off for the map.
void HoldRenownObjective(RenownObjective objective, const char[] reason)
{
    g_RenownObjectiveWaits++;
    if (!ShouldRenownObjectiveWait(g_RenownObjectiveWaits, IsRenownEscortNavReady()))
    {
        g_RenownObjectiveStandIn = false;
        SwitchOffRenownObjective(objective, reason);
        return;
    }
    RenownTrace("objective_wait", "%s: %s (try %d of %d)", g_RenownObjectiveIds[objective], reason, g_RenownObjectiveWaits, RENOWN_OBJECTIVE_GROUND_WAVES);
    LogMessage("Renown %s on %s has no nav mesh and no ground route yet (try %d of %d): %s. Protect the Engineers stands in and the plan runs again next wave.", g_RenownObjectiveIds[objective], g_CurrentMap, g_RenownObjectiveWaits, RENOWN_OBJECTIVE_GROUND_WAVES, reason);
    if (!g_RenownObjectiveStandIn)
    {
        g_RenownObjectiveStandIn = true;
        ShowRenownAnnouncement("TEAM OBJECTIVE\nProtect the Engineers\nKeep the Civilian escort alive");
    }
}

// Waits for another try: only without a nav mesh, and only so many times.
bool ShouldRenownObjectiveWait(int tries, bool navReady)
{
    return !navReady && tries < RENOWN_OBJECTIVE_GROUND_WAVES;
}

void ClearRenownObjectiveHold()
{
    g_RenownObjectiveWaits = 0;
    g_RenownObjectiveStandIn = false;
}

// Protect the Engineers holds the run while the objective waits for a route.
bool IsRenownObjectiveStandingIn()
{
    return g_RenownObjectiveStandIn && GetRenownRunObjective() != RenownObjective_None;
}

public void Event_RenownObjectiveWaveBegin(Event event, const char[] name, bool dontBroadcast)
{
    QueueRenownRunObjective();
}

// At every wave start: the game's own event, and the endless batches that
// send none (events_waves.inc). Starts the objective unless one runs, so an
// objective still waiting for a route tries again with the next batch.
void QueueRenownRunObjective()
{
    if (GetRenownRunObjective() != RenownObjective_None)
    {
        // The same delay as the Courier: Renown's own wave handler has read
        // the wave and the wave announcement has had its moment.
        CreateTimer(RENOWN_ESCORT_START_DELAY, Timer_RenownObjectiveWaveBegin, _, TIMER_FLAG_NO_MAPCHANGE);
    }
}

public Action Timer_RenownObjectiveWaveBegin(Handle timer)
{
    // A restart vote in those seconds took the wave away: the next wave
    // starts its own objective.
    if (IsRenownLiveWaveRunning())
    {
        StartRenownRunObjective();
    }
    return Plugin_Stop;
}

// Starts this run's objective unless it runs already. False when there is
// none or it could not start.
bool StartRenownRunObjective()
{
    if (!g_RunActive)
    {
        return false;
    }
    switch (GetRenownRunObjective())
    {
        case RenownObjective_Raid:
        {
            return IsRenownRaidActive() || StartRenownRaid();
        }
        case RenownObjective_Escort:
        {
            return (g_EscortActive && g_EscortVip) || StartRenownVip();
        }
        case RenownObjective_Civilian:
        {
            return IsSideQuestCivilianActive() || StartSideQuestCivilian();
        }
        case RenownObjective_Fort:
        {
            return IsSideQuestFortActive() || StartSideQuestFort();
        }
    }
    return false;
}

// The round is over, won or lost: nothing of the objective stays.
public void Event_RenownObjectiveRoundEnd(Event event, const char[] name, bool dontBroadcast)
{
    StopRenownRaid();
    if (g_EscortVip)
    {
        StopRenownEscort(true);
    }
}
