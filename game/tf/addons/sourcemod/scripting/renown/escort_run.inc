#if defined _RENOWN_ESCORT_RUN_INCLUDED
    #endinput
#endif
#define _RENOWN_ESCORT_RUN_INCLUDED

// Escort: starting and stopping the Courier, the delivery and the loss.
// Included from escort.inc.

// ---- Start and stop ------------------------------------------------------------

// False when no route was found or the Courier could not join. Also the
// entry point for other modes later: it only needs a running wave.
bool StartRenownEscort()
{
    if (g_EscortActive)
    {
        return false;
    }
    if (!PlanRenownEscortRoute())
    {
        if (IsRenownEscortNavReady())
        {
            LogError("Renown escort found no route on %s; it tries again next wave", g_CurrentMap);
        }
        else
        {
            LogMessage("Renown escort found no ground route on %s yet (%d nodes); the standing Engineers hold and it tries again next wave", g_CurrentMap, GetRenownGroundNodeCount());
        }
        return false;
    }
    LogRenownRouteSource("Courier escort");
    g_EscortVip = false;
    return LaunchRenownEscortCourier();
}

// Brings the Courier in on the route in g_EscortWaypoints: the Courier of
// the Expeditions playlist or, with g_EscortVip, the Escort playlist's
// Civilian. False when the bot could not join.
bool LaunchRenownEscortCourier()
{
    int bot = CreateFakeClient(g_EscortVip ? RENOWN_VIP_NAME : RENOWN_ESCORT_NAME);
    if (bot <= 0 || bot > MaxClients)
    {
        LogError("Renown escort could not add the Courier bot on %s", g_CurrentMap);
        return false;
    }
    g_EscortSerial++;
    int serial = g_EscortSerial;
    g_EscortActive = true;
    g_EscortReady = false;
    g_EscortCourierUserId = GetClientUserId(bot);
    g_EscortWaveRunning = true;
    g_EscortMoving = false;
    g_EscortWantMove = false;
    g_EscortDriven = false;
    g_EscortSteerMode = ReadRenownEscortSteerMode();
    g_EscortJumpUntil = 0.0;
    g_EscortNextJumpAt = 0.0;
    g_EscortCmdCount = 0;
    g_EscortCmdWarned = false;
    g_EscortTicks = 0;
    g_EscortTraveled = 0.0;
    g_EscortWaypointIndex = 1;
    g_EscortBestDistance = 1000000.0;

    g_DefenderBot[bot] = true;
    ChangeClientTeam(bot, view_as<int>(TFTeam_Red));
    TF2_SetPlayerClass(bot, TFClass_Engineer, false, true);
    TF2_RespawnPlayer(bot);
    CreateTimer(0.1, Timer_RenownEscortSetup, serial, TIMER_FLAG_NO_MAPCHANGE);
    CreateTimer(RENOWN_ESCORT_TICK, Timer_RenownEscortTick, serial, TIMER_REPEAT | TIMER_FLAG_NO_MAPCHANGE);
    RequestFrame(Frame_RenownEscort, serial);

    EmitSoundToAll(RENOWN_ESCORT_SOUND_START);
    if (g_EscortVip)
    {
        AnnounceRenownVipStart();
    }
    else
    {
        RenownChatAll("Walk the {value}Mann Co. Courier{reset} to the drop point");
        ShowRenownAnnouncement("ESCORT\nGet the Courier to the drop point\nStay close to keep it moving");
    }
    LogMessage("Renown escort started on %s: %d waypoints, %.0f units", g_CurrentMap, g_EscortWaypointCount, g_EscortCumulative[g_EscortWaypointCount - 1]);
    return true;
}

public Action Timer_RenownEscortSetup(Handle timer, any serial)
{
    if (serial != g_EscortSerial)
    {
        return Plugin_Stop;
    }
    int courier = GetRenownEscortCourier();
    if (courier == 0)
    {
        StopRenownEscort(true);
        return Plugin_Stop;
    }
    if (!IsPlayerAlive(courier))
    {
        TF2_RespawnPlayer(courier);
    }
    DressRenownEscortCourier(courier);
    ClearObjectiveHealth(g_EscortHealthBar);
    g_EscortHealthBar = RegisterObjectiveHealth(g_EscortVip ? RENOWN_VIP_NAME : RENOWN_ESCORT_NAME, ObjectiveHealth_Protect, g_EscortMaxHealth);
    if (g_EscortVip)
    {
        // The Civilian cannot die (escort_vip_down.inc).
        SDKHook(courier, SDKHook_OnTakeDamageAlive, OnRenownVipTakeDamage);
        // Ubered until a merc reaches it, then RENOWN_VIP_HEAD_START more
        // seconds (MeetRenownVip, #285).
        TF2_AddCondition(courier, TFCond_UberchargedCanteen, TFCondDuration_Infinite);
        LogMessage("Renown escort on %s: the Civilian waits ubered for a merc, %d HP", g_CurrentMap, g_EscortMaxHealth);
    }
    float angles[3];
    angles[1] = GetRenownEscortYaw(g_EscortWaypoints[0], g_EscortWaypoints[1]);
    float origin[3];
    origin[0] = g_EscortWaypoints[0][0];
    origin[1] = g_EscortWaypoints[0][1];
    origin[2] = g_EscortWaypoints[0][2];
    float safe[3];
    if (g_EscortVip && FindRenownSafeSpawnCandidate(origin, safe, courier, RENOWN_VIP_SCALE))
    {
        // Room for its bigger hull.
        origin = safe;
    }
    TeleportEntity(courier, origin, angles, g_EscortStill);
    g_EscortYaw = angles[1];
    float now = GetGameTime();
    g_EscortReady = true;
    g_EscortReadyAt = now;
    g_EscortProgressAt = now;
    ShowRenownEscortMarkers();
    return Plugin_Stop;
}

// Takes the Courier, its markers and its HUD line away without a word.
// deferKick leaves the kick to the next frame, for a Courier that is being
// killed right now.
void StopRenownEscort(bool deferKick = false)
{
    if (!g_EscortActive)
    {
        return;
    }
    int courier = GetRenownEscortCourier();
    g_EscortSerial++;
    g_EscortActive = false;
    g_EscortReady = false;
    g_EscortMoving = false;
    g_EscortWantMove = false;
    g_EscortCourierUserId = 0;
    HideRenownEscortMarkers();
    ClearRenownObjectiveHud(g_EscortHud);
    ClearObjectiveHealth(g_EscortHealthBar);
    g_EscortHealthBar = 0;
    if (g_EscortVip)
    {
        StopRenownVip(courier);
    }
    if (courier == 0 || !IsFakeClient(courier))
    {
        return;
    }
    if (deferKick)
    {
        RequestFrame(Frame_KickRenownEscortCourier, GetClientUserId(courier));
        return;
    }
    KickClient(courier, "Renown escort ended");
}

public void Frame_KickRenownEscortCourier(any userId)
{
    int courier = GetClientOfUserId(userId);
    if (courier >= 1 && courier <= MaxClients && IsClientInGame(courier) && IsFakeClient(courier))
    {
        KickClient(courier, "Renown escort ended");
    }
}

// The Courier made it: every merc on RED is paid.
void CompleteRenownEscort(int courier)
{
    float origin[3];
    GetClientAbsOrigin(courier, origin);
    SpawnRenownExtractionFlash(origin);
    if (g_EscortVip)
    {
        // The Escort playlist's Civilian walks on to its next leg.
        DeliverRenownVipLeg(courier);
        return;
    }
    RenownTrace("escort_done", "wave=%d", g_Wave);
    StopRenownEscort(true);
    int xp = PayRenownRedTeamXp(GetConVarInt(g_CvarEscortXp), RENOWN_ESCORT_SOUND_DELIVERED);
    AdvanceTeamObjectiveContracts("escort-courier", 1);
    char announcement[160];
    if (xp > 0)
    {
        RenownChatAll("{value}Courier delivered{reset}, {xp}+%d XP{reset} each", xp);
        FormatEx(announcement, sizeof(announcement), "ESCORT COMPLETE\nThe Courier reached the drop point\n+%d XP for every merc", xp);
    }
    else
    {
        RenownChatAll("{value}Courier delivered{reset}");
        strcopy(announcement, sizeof(announcement), "ESCORT COMPLETE\nThe Courier reached the drop point");
    }
    ShowRenownAnnouncement(announcement);
    LogMessage("Renown escort completed on %s", g_CurrentMap);
}

void FailRenownEscort()
{
    RenownTrace("escort_fail", "wave=%d", g_Wave);
    StopRenownEscort(true);
    EmitSoundToAll(RENOWN_ESCORT_SOUND_FAILED);
    RenownChatAll("{error}The Courier is down{reset}, escort failed");
    ShowRenownAnnouncement("ESCORT FAILED\nThe Courier is down. Escort failed.\nThe run goes on");
    LogMessage("Renown escort failed on %s", g_CurrentMap);
}

