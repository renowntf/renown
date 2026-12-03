#if defined _RENOWN_RAID_CAPTURE_INCLUDED
    #endinput
#endif
#define _RENOWN_RAID_CAPTURE_INCLUDED

// Raid: the tick, the capture of the live point, the win and the loss.
// Included from raid.inc.

public Action Timer_RenownRaidTick(Handle timer, any serial)
{
    if (serial != g_RaidSerial || !g_RaidActive)
    {
        return Plugin_Stop;
    }
    if (!g_RunActive || GetRenownRunObjective() != RenownObjective_Raid)
    {
        // The run ended or the raid was switched off.
        StopRenownRaid();
        return Plugin_Stop;
    }
    if (TickRenownObjectiveClock("raid"))
    {
        LoseRenownRaid();
        return Plugin_Stop;
    }
    g_RaidTicks++;
    StepRenownRaidCapture();
    if (!g_RaidActive)
    {
        // The last point fell and the run is won.
        return Plugin_Stop;
    }
    // A ring every second; the annotation lives 11 seconds and is sent again
    // every 10, so it also reaches players who joined or respawned since.
    if (g_RaidTicks % 4 == 0)
    {
        DrawRenownRaidRing();
    }
    if (g_RaidTicks % 40 == 0)
    {
        ShowRenownRaidMarkers();
    }
    ShowRenownRaidHud();
    return Plugin_Continue;
}

// One tick of capture on the live point.
void StepRenownRaidCapture()
{
    int mercs, robots;
    CountRenownRaidZone(mercs, robots);
    float seconds = GetConVarFloat(g_CvarRaidCaptureSeconds);
    float step = RENOWN_RAID_TICK / seconds;
    char name[4];
    GetRenownRaidPointName(g_RaidCurrent, name, sizeof(name));
    if (g_RaidTicks % 4 == 0)
    {
        RenownTrace("raid_progress", "point=%s mercs=%d robots=%d progress=%.2f", name, mercs, robots, g_RaidProgress);
    }
    if (robots > 0)
    {
        // A robot on the point holds the progress, mercs or not.
        if (mercs > 0)
        {
            PrintRenownRaidZoneText("Point %s is contested", name);
        }
        return;
    }
    if (mercs == 0)
    {
        // Nobody on it: the progress drains at half speed.
        g_RaidProgress -= step * 0.5;
        if (g_RaidProgress < 0.0)
        {
            g_RaidProgress = 0.0;
        }
        return;
    }
    g_RaidProgress += step * GetRenownRaidCaptureRate(mercs);
    if (g_RaidProgress >= 1.0)
    {
        CaptureRenownRaidPoint();
        return;
    }
    PrintRenownRaidZoneText("Capturing point %s: %d%%", name, RoundToFloor(g_RaidProgress * 100.0));
}

// Center text for every merc in the capture zone.
void PrintRenownRaidZoneText(const char[] format, any ...)
{
    char text[64];
    VFormat(text, sizeof(text), format, 2);
    float radius = GetConVarFloat(g_CvarRaidRadius);
    float point[3];
    point[0] = g_RaidPoints[g_RaidCurrent][0];
    point[1] = g_RaidPoints[g_RaidCurrent][1];
    point[2] = g_RaidPoints[g_RaidCurrent][2];
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownPlayer(client) && IsPlayerAlive(client) && GetClientTeam(client) == view_as<int>(TFTeam_Red) && IsRenownRaidInZone(client, point, radius))
        {
            PrintCenterText(client, "%s", text);
        }
    }
}

void CaptureRenownRaidPoint()
{
    char name[4];
    GetRenownRaidPointName(g_RaidCurrent, name, sizeof(name));
    int left = g_RaidPointCount - g_RaidCurrent - 1;
    RenownTrace("raid_point", "point=%s left=%d", name, left);
    LogMessage("Renown raid on %s: point %s captured, %d to go, %d s left", g_CurrentMap, name, left, GetRenownObjectiveSecondsLeft());
    PrintRenownRaidZoneText("Point %s captured", name);
    EmitSoundToAll(RENOWN_RAID_SOUND_CAPTURED);
    EmitSoundToAll(RENOWN_RAID_SOUND_ANNOUNCER);
    int xp = PayRenownRedTeamXp(GetConVarInt(g_CvarRaidPointXp), RENOWN_RAID_SOUND_CAPTURED);
    AdvanceTeamObjectiveContracts("raid-point", 1);
    if (left <= 0)
    {
        WinRenownRaid();
        return;
    }
    if (xp > 0)
    {
        RenownChatAll("Point %s captured. %d to go. Every merc earns {value}+%d XP{reset}.", name, left, xp);
    }
    else
    {
        RenownChatAll("Point %s captured. %d to go.", name, left);
    }
    g_RaidCurrent++;
    g_RaidProgress = 0.0;
    ShowRenownRaidPoint();
}

// Every point captured before the clock: the run is won.
void WinRenownRaid()
{
    int xp = PayRenownRedTeamXp(GetConVarInt(g_CvarRaidClearXp), RENOWN_RAID_SOUND_CAPTURED);
    AdvanceTeamObjectiveContracts("raid-clear", 1);
    int left = GetRenownObjectiveSecondsLeft();
    RenownTrace("raid_clear", "points=%d seconds_left=%d", g_RaidPointCount, left);
    if (xp > 0)
    {
        RenownChatAll("{value}Raid cleared!{reset} Every point taken with %d:%02d to spare. Every merc earns {value}+%d XP{reset}.", left / 60, left % 60, xp);
    }
    else
    {
        RenownChatAll("{value}Raid cleared!{reset} Every point taken with %d:%02d to spare.", left / 60, left % 60);
    }
    ShowRenownAnnouncement("RAID CLEARED\nEvery point is yours\nThe robots lose this round");
    StopRenownRaid();
    EndRenownRunAsWin("every raid point was captured");
}

// The clock ran out: the raid fails, with no clear reward. An Expedition is
// never lost, so the run goes on and a new raid starts with the next wave
// (run_objective.inc).
void LoseRenownRaid()
{
    char name[4];
    GetRenownRaidPointName(g_RaidCurrent, name, sizeof(name));
    RenownTrace("raid_clock_out", "point=%s", name);
    EmitSoundToAll(RENOWN_SOUND_MISSION_FAIL);
    RenownChatAll("{error}Time is up.{reset} The raid stopped at point %s of %d. A new raid starts with the next wave.", name, g_RaidPointCount);
    ShowRenownAnnouncement("RAID FAILED\nThe clock ran out\nA new raid starts next wave");
    StopRenownRaid();
}
