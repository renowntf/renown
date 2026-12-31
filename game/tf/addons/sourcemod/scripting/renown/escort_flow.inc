#if defined _RENOWN_ESCORT_FLOW_INCLUDED
    #endinput
#endif
#define _RENOWN_ESCORT_FLOW_INCLUDED

// Escort: when an escort starts and stops with the waves, the Courier's
// death, and the admin command. Included from escort.inc.

// What a Courier does that waits for its wave (RenownCourierTurn).
#define RENOWN_COURIER_NOT_DUE 0
#define RENOWN_COURIER_HELD 1
#define RENOWN_COURIER_GO 2

// Seconds between two looks at the side quest that holds the Courier.
#define RENOWN_ESCORT_HELD_CHECK 3.0

// The pure rule: the Teleporter has its whole wave, so the Courier comes with
// the next one. A side quest only holds the Courier until it is over: one
// merc cannot do both, and the Courier's line hides the side quest's clock.
int RenownCourierTurn(int waves, int every, bool teleporterOpen, bool sideQuest)
{
    if (waves < every || teleporterOpen)
    {
        return RENOWN_COURIER_NOT_DUE;
    }
    return sideQuest ? RENOWN_COURIER_HELD : RENOWN_COURIER_GO;
}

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
    // A restart vote in those seconds took the wave away: it is not counted,
    // and a Courier that is due comes with the next wave.
    if (IsRenownLiveWaveRunning())
    {
        OnRenownEscortWaveStarted();
    }
    return Plugin_Stop;
}

void OnRenownEscortWaveStarted()
{
    if (!g_RunActive || !IsRenownEscortWanted())
    {
        if (g_RunActive && g_Mode == Mode_Expedition)
        {
            RenownTrace("escort_off", "wanted=%d nav=%d", IsRenownEscortWanted(), IsRenownEscortNavReady());
        }
        return;
    }
    // Logs once per map when the Courier plans without a nav mesh.
    IsRenownEscortEnabled();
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
            RenownChatAll("The {value}Courier{reset} is moving again, stay close");
        }
        return;
    }
    StartDueRenownCourier();
}

public Action Timer_RenownCourierHeld(Handle timer, any wave)
{
    // A later wave looks for itself. With no wave running, the next one does.
    if (g_RunActive && g_EscortCountedWave == wave && !g_EscortActive && IsRenownEscortWanted() && SqWaveRunning())
    {
        StartDueRenownCourier();
    }
    return Plugin_Stop;
}

// Sends the Courier off when enough waves went by, or looks again shortly
// while a side quest runs.
void StartDueRenownCourier()
{
    int turn = RenownCourierTurn(g_EscortWavesSince, GetConVarInt(g_CvarEscortEvery), IsRenownExtractionOpen(), IsSideQuestRunning());
    if (turn == RENOWN_COURIER_HELD)
    {
        CreateTimer(RENOWN_ESCORT_HELD_CHECK, Timer_RenownCourierHeld, g_EscortCountedWave, TIMER_FLAG_NO_MAPCHANGE);
    }
    if (turn != RENOWN_COURIER_GO)
    {
        return;
    }
    if (StartRenownEscort())
    {
        // The test build names the Courier's client: the self-test's merc
        // follows that bot, not the standing Engineers that leave with it.
        RenownTrace("escort_start", "wave=%d courier=%d", g_Wave, GetRenownEscortCourier());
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
        RenownChatAll(IsRenownOneWaveRun() ? "The {value}Courier{reset} waits for the next robots" : "Wave clear, the {value}Courier{reset} waits for the next");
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
            RenownReply(client, "No escort is running");
            return Plugin_Handled;
        }
        StopRenownEscort();
        LogAction(client, -1, "\"%L\" called off the escort", client);
        RenownReply(client, "Escort called off");
        return Plugin_Handled;
    }
    if (g_EscortActive)
    {
        RenownReply(client, "{error}Already running{reset}, {cmd}sm_renown_escort stop{reset} first");
        return Plugin_Handled;
    }
    if (g_RunActive && IsRenownVipWanted())
    {
        // The Escort playlist: the Civilian, with its legs and its clock.
        if (!StartRenownVip())
        {
            RenownReply(client, "{error}Civilian could not start here{reset}, see server log");
            return Plugin_Handled;
        }
        LogAction(client, -1, "\"%L\" sent the Civilian off", client);
        RenownReply(client, "The Civilian set off: {value}%d{reset} legs", g_VipLegCount);
        return Plugin_Handled;
    }
    if (!g_RunActive || !IsRenownEscortWanted())
    {
        RenownReply(client, "{error}Needs an Expedition with renown_escort 1");
        return Plugin_Handled;
    }
    if (!StartRenownEscort())
    {
        RenownReply(client, "{error}No route on this map{reset}, see server log");
        return Plugin_Handled;
    }
    LogAction(client, -1, "\"%L\" started an escort", client);
    RenownReply(client, "Escort started: {value}%d{reset} waypoints", g_EscortWaypointCount);
    RenownConsole(client, "Escort route: %d waypoints, %.0f units, steering %s", g_EscortWaypointCount, g_EscortCumulative[g_EscortWaypointCount - 1], g_EscortSteerMode == RENOWN_ESCORT_STEER_VELOCITY ? "velocity" : (g_EscortSteerMode == RENOWN_ESCORT_STEER_TELEPORT ? "teleport" : "cmd"));
    return Plugin_Handled;
}
