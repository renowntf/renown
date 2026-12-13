// Timed missions: answers to whoever asked, and the splits table.
// Included from timer.inc.

// ---- Answers to whoever asked ----------------------------------------------

int PackRenownTimerAsk(int client, int purpose)
{
    int userId = client >= 1 && client <= MaxClients && IsClientInGame(client) ? GetClientUserId(client) : 0;
    bool console = userId != 0 && GetCmdReplySource() == SM_REPLY_TO_CONSOLE;
    return (userId << 4) | (purpose << 1) | (console ? 1 : 0);
}

// Only the web API answers use this.
stock int GetRenownTimerAskPurpose(int value)
{
    return (value >> 1) & 7;
}

// The asker's client index, 0 for the server console, or -1 when they left.
int ResolveRenownTimerAsker(int value, bool &colored)
{
    int userId = value >> 4;
    if (userId == 0)
    {
        colored = false;
        return 0;
    }
    int client = GetClientOfUserId(userId);
    if (!IsRenownChatTarget(client))
    {
        return -1;
    }
    colored = (value & 1) == 0;
    return client;
}

void RenownTimerTell(int value, const char[] format, any ...)
{
    bool colored;
    int client = ResolveRenownTimerAsker(value, colored);
    if (client < 0)
    {
        return;
    }
    char prepared[RENOWN_CHAT_LENGTH], text[RENOWN_CHAT_LENGTH];
    RenownChatPrepareFormat(format, prepared, sizeof(prepared), colored);
    SetGlobalTransTarget(client > 0 ? client : LANG_SERVER);
    VFormat(text, sizeof(text), prepared, 3);
    if (client == 0)
    {
        PrintToServer("%s%s", RENOWN_CHAT_PLAIN_PREFIX, text);
    }
    else if (colored)
    {
        PrintToChat(client, "%s%s", RENOWN_CHAT_PREFIX, text);
    }
    else
    {
        PrintToConsole(client, "%s%s", RENOWN_CHAT_PLAIN_PREFIX, text);
    }
}

// Only the web API answers use this.
stock bool IsRenownTimerAskColored(int value)
{
    bool colored;
    return ResolveRenownTimerAsker(value, colored) >= 0 && colored;
}

// !splits: a merc's personal best splits next to the record, wave by wave.
void ShowRenownTimerSplits(int value, int startWave, int personalBestMs, const int[] splits, int splitCount, int recordMs, const char[] recordName, const int[] recordSplits, int recordCount)
{
    bool colored;
    int client = ResolveRenownTimerAsker(value, colored);
    if (client < 0)
    {
        return;
    }
    char title[RENOWN_PLAYLIST_TITLE_LENGTH], track[16], label[24];
    GetRenownTimerTitle(title, sizeof(title));
    if (!ResolveRenownTimerTrack(track, sizeof(track)))
    {
        strcopy(track, sizeof(track), "mission");
    }
    GetRenownTimerTrackLabel(track, label, sizeof(label));
    int rows = splitCount > recordCount ? splitCount : recordCount;
    if (rows == 0)
    {
        RenownTimerTell(value, "No splits yet on {value}%s{reset} (%s)", title, label);
        return;
    }
    bool usePanel = client > 0 && colored;
    Panel panel = null;
    if (usePanel)
    {
        panel = new Panel();
        char heading[192];
        FormatEx(heading, sizeof(heading), "Your splits: %s\n%s\n ", title, label);
        panel.SetTitle(heading);
    }
    else
    {
        RenownTimerTell(value, "Your splits on %s (%s), against the record:", title, label);
    }
    char line[192], mine[24], theirs[24], delta[24];
    for (int index = 0; index < rows && index < RENOWN_TIMER_MAX_SPLITS; index++)
    {
        if (index < splitCount)
        {
            FormatRenownRunTime(splits[index], mine, sizeof(mine));
        }
        else
        {
            strcopy(mine, sizeof(mine), "no time");
        }
        if (index < recordCount)
        {
            FormatRenownRunTime(recordSplits[index], theirs, sizeof(theirs));
            if (index < splitCount)
            {
                FormatRenownTimeDelta(splits[index] - recordSplits[index], delta, sizeof(delta));
                FormatEx(line, sizeof(line), "Wave %d: %s  WR %s (%s)", startWave + index, mine, theirs, delta);
            }
            else
            {
                FormatEx(line, sizeof(line), "Wave %d: %s  WR %s", startWave + index, mine, theirs);
            }
        }
        else
        {
            FormatEx(line, sizeof(line), "Wave %d: %s", startWave + index, mine);
        }
        if (usePanel)
        {
            panel.DrawText(line);
        }
        else
        {
            RenownTimerTell(value, "%s", line);
        }
    }
    char best[24], record[24];
    FormatRenownRunTime(personalBestMs, best, sizeof(best));
    FormatRenownRunTime(recordMs, record, sizeof(record));
    if (personalBestMs > 0)
    {
        FormatEx(line, sizeof(line), "Your best: %s", best);
    }
    else
    {
        strcopy(line, sizeof(line), "You have no time here yet");
    }
    if (recordMs > 0)
    {
        Format(line, sizeof(line), "%s. Record: %s by %s", line, record, recordName[0] != '\0' ? recordName : "a squad");
    }
    if (usePanel)
    {
        panel.DrawText(" ");
        panel.DrawText(line);
        DrawRenownPanelFooter(panel);
        // Back leads to Records, where !wr, !top, !pb, !splits and !rank sit.
        panel.Send(client, RenownRecordsPanelHandler, MENU_TIME_FOREVER);
        delete panel;
    }
    else
    {
        RenownTimerTell(value, "%s.", line);
    }
}
