#if defined _RENOWN_ESCORT_TICK_INCLUDED
    #endinput
#endif
#define _RENOWN_ESCORT_TICK_INCLUDED

// Escort: the tick, the HUD line and the drop point markers.
// Included from escort.inc.

// ---- Every RENOWN_ESCORT_TICK seconds --------------------------------------------

public Action Timer_RenownEscortTick(Handle timer, any serial)
{
    if (serial != g_EscortSerial || !g_EscortActive)
    {
        return Plugin_Stop;
    }
    if (!IsRenownEscortStillWanted())
    {
        // The run ended or the escort was switched off.
        StopRenownEscort();
        return Plugin_Stop;
    }
    int courier = GetRenownEscortCourier();
    if (courier == 0)
    {
        LogError("Renown escort: the Courier left the server on %s; the escort is called off", g_CurrentMap);
        StopRenownEscort();
        return Plugin_Stop;
    }
    if (!g_EscortReady)
    {
        return Plugin_Continue;
    }
    // The Civilian's clock and its revive. False when the escort just ended.
    if (g_EscortVip && !TickRenownVip(courier))
    {
        return Plugin_Stop;
    }
    g_EscortSteerMode = ReadRenownEscortSteerMode();
    bool alive = IsPlayerAlive(courier);
    float origin[3];
    GetClientAbsOrigin(courier, origin);
    g_EscortMoving = alive && !g_VipDown && g_EscortWaveRunning && IsRenownEscortMercNear(origin);
    if (g_EscortVip && g_EscortMoving && !g_VipMet)
    {
        MeetRenownVip(courier);
    }
    g_EscortTicks++;
    // The drop point marker lives 11 seconds and is sent again every 10, so it
    // also reaches mercs who joined or respawned since.
    if (g_EscortTicks % 40 == 0)
    {
        ShowRenownEscortMarkers();
    }
    CheckRenownEscortSteering();
    // Down or dead is 0 on the bar.
    SetObjectiveHealth(g_EscortHealthBar, alive && !g_VipDown ? GetClientHealth(courier) : 0, g_EscortMaxHealth);
    if (g_EscortVip)
    {
        ShowRenownVipHud(courier, alive);
    }
    else
    {
        ShowRenownEscortHud(courier, alive);
    }
    return Plugin_Continue;
}

bool IsRenownEscortMercNear(const float origin[3])
{
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsRenownEscortMerc(client) || !IsPlayerAlive(client))
        {
            continue;
        }
        float position[3];
        GetClientAbsOrigin(client, position);
        if (GetVectorDistance(position, origin) <= RENOWN_ESCORT_FOLLOW_RADIUS)
        {
            return true;
        }
    }
    return false;
}

// Tells the server log when "cmd" steering is not reaching the bot, so the
// operator knows to switch renown_escort_steer.
void CheckRenownEscortSteering()
{
    if (g_EscortSteerMode != RENOWN_ESCORT_STEER_CMD || g_EscortCmdWarned || g_EscortCmdCount > 0 || GetGameTime() - g_EscortReadyAt < 3.0)
    {
        return;
    }
    g_EscortCmdWarned = true;
    LogError("Renown escort: OnPlayerRunCmd never ran for the Courier, so renown_escort_steer cmd cannot move it. Try renown_escort_steer velocity or teleport.");
}

int GetRenownEscortPercent()
{
    if (g_EscortWaypointCount < 2)
    {
        return 0;
    }
    float total = g_EscortCumulative[g_EscortWaypointCount - 1];
    if (total <= 0.0)
    {
        return 0;
    }
    int percent = RoundToFloor(g_EscortTraveled * 100.0 / total);
    if (percent < 0)
    {
        return 0;
    }
    return percent > 99 ? 99 : percent;
}

// One line at the top of the screen, in the Courier's gold. It has its own HUD
// channel, so it never pushes the XP and contract hints aside.
void ShowRenownEscortHud(int courier, bool alive)
{
    // After the end the mission-over line has the place (mission_end.inc).
    if (IsRenownMissionOver())
    {
        return;
    }
    char state[32];
    if (!alive)
    {
        strcopy(state, sizeof(state), "down");
    }
    else if (!g_EscortWaveRunning)
    {
        // One long wave: the words players read never count waves.
        strcopy(state, sizeof(state), IsRenownOneWaveRun() ? "waiting for the next robots" : "waiting for the next wave");
    }
    else if (g_EscortMoving)
    {
        strcopy(state, sizeof(state), "moving");
    }
    else
    {
        strcopy(state, sizeof(state), "waiting for mercs");
    }
    int health = alive ? GetClientHealth(courier) : 0;
    char line[96];
    FormatEx(line, sizeof(line), "Courier %d%% · %d HP · %s", GetRenownEscortPercent(), health, state);
    ShowRenownObjectiveHud(g_EscortHud, 219, 164, 65, RENOWN_ESCORT_TICK + 0.35, line);
}

// TF2's training annotation at the drop point, one per merc, with the
// distance, visible through walls.
void ShowRenownEscortMarkers()
{
    float marker[3];
    marker[0] = g_EscortDropPoint[0];
    marker[1] = g_EscortDropPoint[1];
    marker[2] = g_EscortDropPoint[2] + 72.0;
    char text[32];
    if (g_EscortVip)
    {
        FormatEx(text, sizeof(text), "Drop point %d of %d", g_VipLeg + 1, g_VipLegCount);
    }
    else
    {
        strcopy(text, sizeof(text), "Drop point");
    }
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownPlayer(client) && GetClientTeam(client) == RenownMercTeam())
        {
            ShowRenownWorldAnnotation(client, RENOWN_ESCORT_ANNOTATION_ID + client, marker, text, 11.0);
        }
    }
}

void HideRenownEscortMarkers()
{
    HideRenownWorldAnnotationFromAll(RENOWN_ESCORT_ANNOTATION_ID);
}
