// Timed missions: splits in chat.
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
