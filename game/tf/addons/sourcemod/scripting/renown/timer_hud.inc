// Timed missions: splits in chat and the HUD.
// Included from timer.inc.

// ---- Splits in chat --------------------------------------------------------

bool GetRenownTimerMercData(int client, int data[RENOWN_TIMER_MERC_SLOTS])
{
    char steamId[32];
    if (!g_TimerCompareValid || !IsRenownChatTarget(client) || !GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true))
    {
        return false;
    }
    return g_TimerMercs.GetArray(steamId, data, sizeof(data));
}

void RefreshRenownTimerHudDelta(int client)
{
    if (client < 1 || client > MaxClients)
    {
        return;
    }
    g_TimerHudHasDelta[client] = false;
    if (!g_TimerLive || g_TimerSplitCount < 1)
    {
        return;
    }
    int data[RENOWN_TIMER_MERC_SLOTS];
    int index = g_TimerSplitCount - 1;
    if (!GetRenownTimerMercData(client, data) || index >= data[RENOWN_TIMER_MERC_COUNT])
    {
        return;
    }
    g_TimerHudDelta[client] = g_TimerSplits[index] - data[RENOWN_TIMER_MERC_SPLITS + index];
    g_TimerHudHasDelta[client] = true;
}

// "Wave 3 split 6:12.340 (PB -0:03.211 | WR +0:21.004)", to each merc only.
void AnnounceRenownTimerSplit(int wave)
{
    int index = g_TimerSplitCount - 1;
    int split = g_TimerSplits[index];
    char time[24];
    FormatRenownRunTime(split, time, sizeof(time));
    char record[48];
    record[0] = '\0';
    // A run that does not count is not held against the record.
    bool counts = !IsRenownRunInvalid();
    if (counts && g_TimerCompareValid && index < g_TimerRecordSplitCount)
    {
        FormatRenownTimeDeltaChat(split - g_TimerRecordSplits[index], record, sizeof(record), true);
    }
    int data[RENOWN_TIMER_MERC_SLOTS];
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsRenownTimerMerc(client))
        {
            continue;
        }
        char personal[48], extra[128];
        personal[0] = '\0';
        if (counts && GetRenownTimerMercData(client, data) && index < data[RENOWN_TIMER_MERC_COUNT])
        {
            FormatRenownTimeDeltaChat(split - data[RENOWN_TIMER_MERC_SPLITS + index], personal, sizeof(personal), true);
        }
        if (personal[0] != '\0' && record[0] != '\0')
        {
            FormatEx(extra, sizeof(extra), " (PB %s | WR %s)", personal, record);
        }
        else if (personal[0] != '\0')
        {
            FormatEx(extra, sizeof(extra), " (PB %s)", personal);
        }
        else if (record[0] != '\0')
        {
            FormatEx(extra, sizeof(extra), " (WR %s)", record);
        }
        else
        {
            extra[0] = '\0';
        }
        RenownChat(client, "Wave %d split {value}%s{reset}%s", wave, time, extra);
    }
}

// ---- HUD -------------------------------------------------------------------

void StartRenownTimerHud()
{
    if (g_TimerHudTimer == null)
    {
        g_TimerHudTimer = CreateTimer(RENOWN_TIMER_HUD_INTERVAL, Timer_RenownTimerHud, _, TIMER_REPEAT | TIMER_FLAG_NO_MAPCHANGE);
    }
}

void StopRenownTimerHud(bool clear)
{
    if (g_TimerHudTimer != null)
    {
        KillTimer(g_TimerHudTimer);
        g_TimerHudTimer = null;
    }
    if (!clear || g_TimerHudSync == null)
    {
        return;
    }
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownChatTarget(client))
        {
            ClearSyncHud(client, g_TimerHudSync);
        }
    }
}

public Action Timer_RenownTimerHud(Handle timer)
{
    if (timer != g_TimerHudTimer)
    {
        return Plugin_Stop;
    }
    if (!g_TimerLive)
    {
        g_TimerHudTimer = null;
        return Plugin_Stop;
    }
    int ms = GetRenownTimerLiveMs();
    if (ms > RENOWN_TIMER_MAX_RUN_MS)
    {
        // This timer stops by returning; the void must not kill it again.
        g_TimerHudTimer = null;
        VoidRenownTimer("the run went past 4 hours", true);
        return Plugin_Stop;
    }
    if (g_TimerHudSync == null)
    {
        return Plugin_Continue;
    }
    // The run time to the millisecond. No wave: TF2's own wave bar at the
    // top of the screen already shows it.
    char time[24];
    FormatRenownRunTime(ms, time, sizeof(time));
    bool invalid = IsRenownRunInvalid();
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!g_TimerHudOn[client] || !IsRenownPlayer(client))
        {
            continue;
        }
        if (g_TimerHudHasDelta[client] && !invalid)
        {
            char delta[24];
            FormatRenownTimeDelta(g_TimerHudDelta[client], delta, sizeof(delta));
            if (g_TimerHudDelta[client] < 0)
            {
                SetHudTextParams(RENOWN_TIMER_HUD_X, RENOWN_TIMER_HUD_Y, RENOWN_TIMER_HUD_HOLD, 90, 255, 120, 255, 0, 0.0, 0.0, 0.0);
            }
            else if (g_TimerHudDelta[client] > 0)
            {
                SetHudTextParams(RENOWN_TIMER_HUD_X, RENOWN_TIMER_HUD_Y, RENOWN_TIMER_HUD_HOLD, 255, 110, 110, 255, 0, 0.0, 0.0, 0.0);
            }
            else
            {
                SetHudTextParams(RENOWN_TIMER_HUD_X, RENOWN_TIMER_HUD_Y, RENOWN_TIMER_HUD_HOLD, 255, 255, 255, 255, 0, 0.0, 0.0, 0.0);
            }
            ShowSyncHudText(client, g_TimerHudSync, "%s   PB %s", time, delta);
        }
        else
        {
            SetHudTextParams(RENOWN_TIMER_HUD_X, RENOWN_TIMER_HUD_Y, RENOWN_TIMER_HUD_HOLD, 255, 255, 255, 255, 0, 0.0, 0.0, 0.0);
            ShowSyncHudText(client, g_TimerHudSync, "%s%s", time, invalid ? " (invalid)" : "");
        }
    }
    return Plugin_Continue;
}

void ShowRenownTimerFinishHud(const char[] time)
{
    if (g_TimerHudSync == null)
    {
        return;
    }
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!g_TimerHudOn[client] || !IsRenownPlayer(client))
        {
            continue;
        }
        SetHudTextParams(RENOWN_TIMER_HUD_X, RENOWN_TIMER_HUD_Y, RENOWN_TIMER_FINISH_HOLD, 255, 215, 0, 255, 0, 0.0, 0.0, 0.5);
        ShowSyncHudText(client, g_TimerHudSync, "Finished %s%s", time, IsRenownRunInvalid() ? " (invalid)" : "");
    }
}
