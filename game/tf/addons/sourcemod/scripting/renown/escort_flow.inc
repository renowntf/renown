#if defined _RENOWN_ESCORT_FLOW_INCLUDED
    #endinput
#endif
#define _RENOWN_ESCORT_FLOW_INCLUDED

// Escort: when an escort starts and stops with the waves, the Courier's
// death, and the admin command. Included from escort.inc.

// ---- Wave flow ---------------------------------------------------------------

public void Event_RenownEscortWaveBegin(Event event, const char[] name, bool dontBroadcast)
{
    if (IsRenownEscortWanted())
    {
        CreateTimer(RENOWN_ESCORT_START_DELAY, Timer_RenownEscortWaveBegin, _, TIMER_FLAG_NO_MAPCHANGE);
    }
}

public Action Timer_RenownEscortWaveBegin(Handle timer)
{
    OnRenownEscortWaveStarted();
    return Plugin_Stop;
}

void OnRenownEscortWaveStarted()
{
    if (!g_RunActive || !IsRenownEscortEnabled())
    {
        if (g_RunActive && g_Mode == Mode_Expedition)
        {
            RenownTrace("escort_off", "wanted=%d nav=%d", IsRenownEscortWanted(), IsRenownEscortNavReady());
        }
        return;
    }
    SyncRenownEscortRun();
    // TF2 can announce one wave twice. It counts once.
    float now = GetGameTime();
    if (g_Wave == g_EscortCountedWave && now >= g_EscortCountedAt && now - g_EscortCountedAt < 30.0)
    {
        return;
    }
    g_EscortCountedWave = g_Wave;
    g_EscortCountedAt = now;
    g_EscortWavesSince++;
    if (g_EscortActive)
    {
        // A Courier that waited out the break sets off again.
        g_EscortWaveRunning = true;
        if (IsRenownEscortCourierAlive())
        {
            RenownChatAll("The {value}Courier{reset} is back on the road. Stay close to keep it moving.");
        }
        return;
    }
    if (g_EscortWavesSince < GetConVarInt(g_CvarEscortEvery))
    {
        return;
    }
    // The Teleporter has this wave. The Courier comes with the next one.
    if (IsRenownExtractionOpen())
    {
        return;
    }
    if (StartRenownEscort())
    {
        RenownTrace("escort_start", "wave=%d", g_Wave);
        g_EscortWavesSince = 0;
    }
    else
    {
        RenownTrace("escort_none", "wave=%d no route or no Courier", g_Wave);
    }
}

public void Event_RenownEscortWaveComplete(Event event, const char[] name, bool dontBroadcast)
{
    // The Civilian of the Escort playlist does not wait: waves are endless.
    if (!g_EscortActive || !g_EscortWaveRunning || g_EscortVip)
    {
        return;
    }
    g_EscortWaveRunning = false;
    g_EscortMoving = false;
    int courier = GetRenownEscortCourier();
    if (courier != 0 && IsPlayerAlive(courier))
    {
        // A RED player who is not ready must never hold up the next wave.
        FakeClientCommand(courier, "tournament_player_readystate 1");
        RenownChatAll("Wave clear. The {value}Courier{reset} waits here and sets off again with the next wave.");
    }
}

public void Event_RenownEscortWaveFailed(Event event, const char[] name, bool dontBroadcast)
{
    // The wave was lost: the Courier leaves quietly with it.
    StopRenownEscort(true);
}

public void Event_RenownEscortPlayerDeath(Event event, const char[] name, bool dontBroadcast)
{
    if (!g_EscortActive)
    {
        return;
    }
    int victim = GetClientOfUserId(event.GetInt("userid"));
    if (victim < 1 || victim != GetRenownEscortCourier())
    {
        return;
    }
    if (!IsRenownEscortStillWanted())
    {
        StopRenownEscort(true);
        return;
    }
    if (g_EscortVip)
    {
        // The Civilian cannot die. Something the damage hook cannot stop
        // (a map's kill trigger) brings it back down where it fell.
        RespawnRenownVipDown(victim);
        return;
    }
    FailRenownEscort();
}

// ---- Admin command ---------------------------------------------------------------

public Action CommandRenownEscort(int client, int args)
{
    char argument[16];
    if (args >= 1)
    {
        GetCmdArg(1, argument, sizeof(argument));
    }
    if (StrEqual(argument, "stop", false))
    {
        if (!g_EscortActive)
        {
            RenownReply(client, "No escort is running.");
            return Plugin_Handled;
        }
        StopRenownEscort();
        RenownReply(client, "The escort was called off.");
        return Plugin_Handled;
    }
    if (g_EscortActive)
    {
        RenownReply(client, "An escort is already running. Use sm_renown_escort stop first.");
        return Plugin_Handled;
    }
    if (g_RunActive && IsRenownVipWanted())
    {
        // The Escort playlist: the Civilian, with its legs and its clock.
        if (!StartRenownVip())
        {
            RenownReply(client, "{error}The Civilian could not set off on this map. The server log has the details.");
            return Plugin_Handled;
        }
        RenownReply(client, "The Civilian set off: %d legs.", g_VipLegCount);
        return Plugin_Handled;
    }
    if (!g_RunActive || !IsRenownEscortWanted())
    {
        RenownReply(client, "{error}The escort needs a running Expedition with renown_escort 1.");
        return Plugin_Handled;
    }
    if (!IsRenownEscortNavReady())
    {
        RenownReply(client, "{error}The escort needs the navmesh plugin and a nav mesh for this map.");
        return Plugin_Handled;
    }
    if (!StartRenownEscort())
    {
        RenownReply(client, "{error}No route was found on this map. The server log has the details.");
        return Plugin_Handled;
    }
    RenownReply(client, "Escort started: %d waypoints, %.0f units, steering %s.", g_EscortWaypointCount, g_EscortCumulative[g_EscortWaypointCount - 1], g_EscortSteerMode == RENOWN_ESCORT_STEER_VELOCITY ? "velocity" : (g_EscortSteerMode == RENOWN_ESCORT_STEER_TELEPORT ? "teleport" : "cmd"));
    return Plugin_Handled;
}
