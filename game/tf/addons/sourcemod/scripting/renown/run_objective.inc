#if defined _RENOWN_RUN_OBJECTIVE_INCLUDED
    #endinput
#endif
#define _RENOWN_RUN_OBJECTIVE_INCLUDED

// The timed objective of the Raid and Escort playlists. Both play by the
// Expedition rules (endless waves, the pressure marker, unlimited ammo,
// regen, charged robots) and add one objective that wins the run. An
// Expedition is never lost: when the clock runs out the objective fails and
// a new one starts with the next wave.
//
//   raid    control points to capture in order (raid.inc)
//   escort  the Civilian to walk through its drop points (escort_vip.inc)
//
// The playlist's answer names the objective ("objective"); renown_objective
// forces one, for an operator or a test. It starts a moment after wave 1
// starts. A map that cannot hold it (no nav mesh, no room for the points or
// the route) switches it off for the map: the log says why and the run is a
// plain Expedition, with the Courier escort of the Expeditions playlist.

ConVar g_CvarObjective;
// The objective this map could not hold.
RenownObjective g_RenownObjectiveOff = RenownObjective_None;
char g_RenownObjectiveBadValue[16];

void CreateRenownObjectiveConVars()
{
    g_CvarObjective = CreateConVar("renown_objective", "auto", "Run objective: auto (what the playlist says), none, raid, escort, invasion or gauntlet", FCVAR_NOTIFY);
    CreateRenownRaidConVars();
    CreateRenownVipConVars();
    HookEventEx("mvm_begin_wave", Event_RenownObjectiveWaveBegin, EventHookMode_Post);
    HookEventEx("teamplay_round_win", Event_RenownObjectiveRoundEnd, EventHookMode_Post);
}

void RenownObjectiveMapStart()
{
    g_RenownObjectiveOff = RenownObjective_None;
    PrecacheRenownObjectiveClock();
    StopRenownObjectiveClock();
    RenownRaidMapStart();
    RenownVipMapStart();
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
                LogError("renown_objective \"%s\" is not auto, none, raid, escort, invasion or gauntlet. Using auto.", value);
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
void SwitchOffRenownObjective(RenownObjective objective, const char[] reason)
{
    g_RenownObjectiveOff = objective;
    RenownTrace("objective_off", "%s: %s", g_RenownObjectiveIds[objective], reason);
    LogMessage("Renown %s is off on %s: %s. The run is a plain Expedition.", g_RenownObjectiveIds[objective], g_CurrentMap, reason);
    RenownChatAll("{error}This map has no room for the %s.{reset} The run goes on as a plain Expedition.", objective == RenownObjective_Raid ? "raid" : "escort");
}

public void Event_RenownObjectiveWaveBegin(Event event, const char[] name, bool dontBroadcast)
{
    QueueRenownRunObjective();
}

// At every wave start: the game's own event, and the endless waves that
// send none (events_waves.inc). Starts the objective unless one runs, so a
// raid or escort that failed on the clock comes back with the next wave.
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
    StartRenownRunObjective();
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
