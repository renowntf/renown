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
    if (g_RaidReal)
    {
        // TF2 captures (raid_cp.inc); its HUD shows the progress.
        StepRenownRaidRealCapture();
    }
    else
    {
        StepRenownRaidCapture();
    }
    if (!g_RaidActive)
    {
        // The last point fell and the run is won.
        return Plugin_Stop;
    }
    // A ring every second without TF2's points; the annotation lives 11
    // seconds and is sent again every 10, so it also reaches players who
    // joined or respawned since.
    if (!g_RaidReal && g_RaidTicks % 4 == 0)
    {
        DrawRenownRaidRing();
    }
    if (g_RaidTicks % 40 == 0)
    {
        ShowRenownRaidMarkers();
        KeepRenownRaidPointShown();
    }
    ShowRenownRaidHud();
    SetObjectiveHealth(g_RaidHealthBar, GetRenownRaidHold(g_RaidPointCount, g_RaidCurrent, g_RaidProgress));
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
        // Nobody on it: a full bar drains in renown_raid_decay_seconds.
        g_RaidProgress -= RENOWN_RAID_TICK / GetConVarFloat(g_CvarRaidDecaySeconds);
        if (g_RaidProgress < 0.0)
        {
            g_RaidProgress = 0.0;
        }
        return;
    }
    g_RaidProgress += step * GetRenownRaidCaptureRate(mercs);
    if (g_RaidProgress >= 1.0)
    {
        AddRenownRaidCaptureStats();
        CaptureRenownRaidPoint();
        return;
    }
    PrintRenownRaidZoneText("Capturing point %s: %d%%", name, RoundToFloor(g_RaidProgress * 100.0));
}

// The plugin's own capture sends no teamplay_point_captured, which counts the
// captures on TF2's points (events.inc): the mercs in the zone get it here.
void AddRenownRaidCaptureStats()
{
    float radius = GetConVarFloat(g_CvarRaidRadius);
    float point[3];
    point[0] = g_RaidPoints[g_RaidCurrent][0];
    point[1] = g_RaidPoints[g_RaidCurrent][1];
    point[2] = g_RaidPoints[g_RaidCurrent][2];
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownPlayer(client) && IsPlayerAlive(client) && GetClientTeam(client) == RenownMercTeam() && IsRenownRaidInZone(client, point, radius))
        {
            AddStat(client, Stat_Captures, 1);
        }
    }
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
        if (IsRenownPlayer(client) && IsPlayerAlive(client) && GetClientTeam(client) == RenownMercTeam() && IsRenownRaidInZone(client, point, radius))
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
        RenownChatAll("Point %s taken, %d to go, {xp}+%d XP{reset}", name, left, xp);
    }
    else
    {
        RenownChatAll("Point %s taken, %d to go", name, left);
    }
    g_RaidCurrent++;
    g_RaidProgress = 0.0;
    ShowRenownRaidPoint();
}

// Every point captured before the clock: the raid is won, and a new one
// starts (objective_endless.inc).
void WinRenownRaid()
{
    int xp = PayRenownRedTeamXp(GetConVarInt(g_CvarRaidClearXp), RENOWN_RAID_SOUND_CAPTURED);
    AdvanceTeamObjectiveContracts("raid-clear", 1);
    int left = GetRenownObjectiveSecondsLeft();
    RenownTrace("raid_clear", "points=%d seconds_left=%d", g_RaidPointCount, left);
    if (xp > 0)
    {
        RenownChatAll("{value}Raid cleared{reset}, %d:%02d left, {xp}+%d XP{reset}", left / 60, left % 60, xp);
    }
    else
    {
        RenownChatAll("{value}Raid cleared{reset}, %d:%02d left", left / 60, left % 60);
    }
    ShowRenownObjectiveEnd("RAID CLEARED\nEvery point is yours", "raid", "The robots lose this round");
    StopRenownRaid();
    if (!RepeatRenownRunObjective("raid", "every raid point was captured"))
    {
        EndRenownRunAsWin("every raid point was captured");
    }
}

// The clock ran out: the raid fails, with no clear reward, and a new one
// starts (objective_endless.inc).
void LoseRenownRaid()
{
    char name[4];
    GetRenownRaidPointName(g_RaidCurrent, name, sizeof(name));
    RenownTrace("raid_clock_out", "point=%s", name);
    EmitSoundToAll(RENOWN_SOUND_MISSION_FAIL);
    RenownChatAll("{error}Time is up{reset} at point %s of %d", name, g_RaidPointCount);
    ShowRenownObjectiveEnd("RAID FAILED\nThe clock ran out", "raid", "The wave starts again");
    StopRenownRaid();
    if (!RepeatRenownRunObjective("raid", "the raid clock ran out"))
    {
        EndRenownRunAsLoss("the raid clock ran out");
    }
}

// The robots' hold for the objective health bar: what is left of the points
// to capture, the live one counted by its capture progress (0 to 1).
int GetRenownRaidHold(int points, int captured, float progress)
{
    float left = float(points - captured) - progress;
    if (left <= 0.0)
    {
        return 0;
    }
    return RoundToCeil(left * float(RENOWN_RAID_HOLD_PER_POINT));
}
