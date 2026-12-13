// Timed missions: web API answers to record, board and rank lookups.
// Included from timer.inc inside its #if defined _ripext_included_ block.

// The answer of a record lookup, or null after telling the asker why not.
JSONObject ReadRenownTimerLookup(HTTPResponse response, const char[] error, int value, const char[] what)
{
    if (response.Status != HTTPStatus_OK)
    {
        char reason[192];
        DescribeRenownTimerFailure(response, error, reason, sizeof(reason));
        LogRenownTimerFailure(what, reason);
        RenownTimerTell(value, "{error}The records could not be reached right now.{reset} Try again in a moment.");
        return null;
    }
    JSONObject root = ReadRenownTimerJson(response);
    if (root == null)
    {
        LogRenownTimerFailure(what, "the answer is not JSON");
        RenownTimerTell(value, "{error}The records answered, but not in a way this server understands.");
    }
    return root;
}

public void OnRenownTimerBoardResponse(HTTPResponse response, any value, const char[] error)
{
    bool colored;
    int client = ResolveRenownTimerAsker(value, colored);
    if (client < 0)
    {
        return;
    }
    JSONObject root = ReadRenownTimerLookup(response, error, value, "board lookup");
    if (root == null)
    {
        return;
    }
    char title[RENOWN_PLAYLIST_TITLE_LENGTH], track[16], suffix[24], label[24];
    GetRenownTimerTitle(title, sizeof(title));
    if (!ResolveRenownTimerTrack(track, sizeof(track)))
    {
        strcopy(track, sizeof(track), "mission");
    }
    GetRenownTimerTrackSuffix(track, suffix, sizeof(suffix));
    GetRenownTimerTrackLabel(track, label, sizeof(label));
    int finishersTotal = ReadRenownJsonInt(root, "finishers", 0);
    JSONArray rows = GetRenownJsonList(root, "rows");
    int count = rows != null ? rows.Length : 0;
    if (count == 0)
    {
        delete rows;
        RenownTimerTell(value, "Nobody has finished {value}%s{reset}%s yet. Be the first.", title, suffix);
        return;
    }
    bool top = GetRenownTimerAskPurpose(value) == RENOWN_TIMER_ASK_TOP;
    bool usePanel = top && client > 0 && colored;
    Panel panel = null;
    if (usePanel)
    {
        panel = new Panel();
        char heading[192];
        FormatEx(heading, sizeof(heading), "Top %d: %s\n%s, any squad, all time\n ", count, title, label);
        panel.SetTitle(heading);
    }
    else if (top)
    {
        RenownTimerTell(value, "Top %d on %s%s:", count, title, suffix);
    }
    char time[24], gapText[32], names[160], line[192];
    for (int index = 0; index < count; index++)
    {
        JSONObject row = view_as<JSONObject>(rows.Get(index));
        if (row == null)
        {
            continue;
        }
        int place = ReadRenownJsonInt(row, "place", index + 1);
        int timeMs = ReadRenownJsonInt(row, "timeMs", 0);
        int gapMs = ReadRenownJsonInt(row, "gapMs", 0);
        FormatRenownRunTime(timeMs, time, sizeof(time));
        JoinRenownTimerSquad(row, names, sizeof(names));
        delete row;
        if (gapMs > 0)
        {
            FormatRenownTimeDelta(gapMs, gapText, sizeof(gapText));
        }
        else
        {
            gapText[0] = '\0';
        }
        if (usePanel)
        {
            if (gapText[0] != '\0')
            {
                FormatEx(line, sizeof(line), "%d. %s (%s) %s", place, time, gapText, names);
            }
            else
            {
                FormatEx(line, sizeof(line), "%d. %s %s", place, time, names);
            }
            panel.DrawText(line);
        }
        else if (!top && index == 0)
        {
            RenownTimerTell(value, "Record on {value}%s{reset}%s: {value}%s{reset} by %s", title, suffix, time, names);
        }
        else if (gapText[0] != '\0')
        {
            RenownTimerTell(value, "%d. {value}%s{reset} (%s) %s", place, time, gapText, names);
        }
        else
        {
            RenownTimerTell(value, "%d. {value}%s{reset} %s", place, time, names);
        }
    }
    delete rows;
    if (usePanel)
    {
        panel.DrawText(" ");
        DrawRenownPanelLine(panel, "%d merc%s have a time here", finishersTotal, finishersTotal == 1 ? "" : "s");
        DrawRenownPanelFooter(panel);
        // Back leads to Records, where !wr, !top, !pb, !splits and !rank sit.
        panel.Send(client, RenownRecordsPanelHandler, MENU_TIME_FOREVER);
        delete panel;
    }
    else if (finishersTotal > 0)
    {
        RenownTimerTell(value, "%d merc%s have a time here. Type !top for the top 10.", finishersTotal, finishersTotal == 1 ? "" : "s");
    }
}

public void OnRenownTimerLookupCompareResponse(HTTPResponse response, any value, const char[] error)
{
    bool colored;
    int client = ResolveRenownTimerAsker(value, colored);
    if (client < 0)
    {
        return;
    }
    JSONObject root = ReadRenownTimerLookup(response, error, value, "compare lookup");
    if (root == null)
    {
        return;
    }
    int recordMs, recordCount;
    char recordName[MAX_NAME_LENGTH];
    int recordSplits[RENOWN_TIMER_MAX_SPLITS];
    ReadRenownTimerCompareRecord(root, "record", recordMs, recordName, sizeof(recordName), recordSplits, recordCount);
    int data[RENOWN_TIMER_MERC_SLOTS];
    data[RENOWN_TIMER_MERC_PB] = -1;
    data[RENOWN_TIMER_MERC_SEASON] = -1;
    data[RENOWN_TIMER_MERC_PLACE] = -1;
    data[RENOWN_TIMER_MERC_COUNT] = 0;
    JSONArray mercs = GetRenownJsonList(root, "mercs");
    if (mercs != null)
    {
        if (mercs.Length > 0)
        {
            JSONObject merc = view_as<JSONObject>(mercs.Get(0));
            if (merc != null)
            {
                char steamId[32];
                ReadRenownTimerCompareMerc(merc, steamId, sizeof(steamId), data);
                delete merc;
            }
        }
        delete mercs;
    }

    if (GetRenownTimerAskPurpose(value) == RENOWN_TIMER_ASK_SPLITS)
    {
        int splits[RENOWN_TIMER_MAX_SPLITS];
        for (int index = 0; index < data[RENOWN_TIMER_MERC_COUNT]; index++)
        {
            splits[index] = data[RENOWN_TIMER_MERC_SPLITS + index];
        }
        ShowRenownTimerSplits(value, GetRenownTimerStartWave(), data[RENOWN_TIMER_MERC_PB], splits, data[RENOWN_TIMER_MERC_COUNT], recordMs, recordName, recordSplits, recordCount);
        return;
    }

    char title[RENOWN_PLAYLIST_TITLE_LENGTH], track[16], suffix[24], subject[MAX_NAME_LENGTH + 4];
    GetRenownTimerTitle(title, sizeof(title));
    if (!ResolveRenownTimerTrack(track, sizeof(track)))
    {
        strcopy(track, sizeof(track), "mission");
    }
    GetRenownTimerTrackSuffix(track, suffix, sizeof(suffix));
    bool self = g_TimerPbSubject[client][0] == '\0';
    if (self)
    {
        strcopy(subject, sizeof(subject), "You");
    }
    else
    {
        strcopy(subject, sizeof(subject), g_TimerPbSubject[client]);
    }
    if (data[RENOWN_TIMER_MERC_PB] <= 0)
    {
        RenownTimerTell(value, "%s %s no time on {value}%s{reset}%s yet.", subject, self ? "have" : "has", title, suffix);
    }
    else
    {
        char best[24], place[32], season[64];
        FormatRenownRunTime(data[RENOWN_TIMER_MERC_PB], best, sizeof(best));
        if (data[RENOWN_TIMER_MERC_PLACE] > 0)
        {
            FormatEx(place, sizeof(place), ", rank %d", data[RENOWN_TIMER_MERC_PLACE]);
        }
        else
        {
            place[0] = '\0';
        }
        if (data[RENOWN_TIMER_MERC_SEASON] > 0)
        {
            char seasonTime[24];
            FormatRenownRunTime(data[RENOWN_TIMER_MERC_SEASON], seasonTime, sizeof(seasonTime));
            FormatEx(season, sizeof(season), " Season best %s.", seasonTime);
        }
        else
        {
            strcopy(season, sizeof(season), " No time this season yet.");
        }
        if (self)
        {
            RenownTimerTell(value, "Your best on {value}%s{reset}%s: {value}%s{reset}%s.%s", title, suffix, best, place, season);
        }
        else
        {
            RenownTimerTell(value, "%s's best on {value}%s{reset}%s: {value}%s{reset}%s.%s", subject, title, suffix, best, place, season);
        }
    }
    if (recordMs > 0)
    {
        char record[24];
        FormatRenownRunTime(recordMs, record, sizeof(record));
        if (data[RENOWN_TIMER_MERC_PB] > 0)
        {
            char delta[40];
            FormatRenownTimeDeltaChat(data[RENOWN_TIMER_MERC_PB] - recordMs, delta, sizeof(delta), IsRenownTimerAskColored(value));
            RenownTimerTell(value, "Record {value}%s{reset} by %s (%s).", record, recordName[0] != '\0' ? recordName : "a squad", delta);
        }
        else
        {
            RenownTimerTell(value, "Record {value}%s{reset} by %s.", record, recordName[0] != '\0' ? recordName : "a squad");
        }
    }
}

public void OnRenownTimerRankingResponse(HTTPResponse response, any value, const char[] error)
{
    bool colored;
    int client = ResolveRenownTimerAsker(value, colored);
    if (client < 1)
    {
        return;
    }
    if (response.Status == HTTPStatus_NotFound)
    {
        RenownTimerTell(value, "You have no timed runs yet. Clear a mission to get on the ranking. See it all with !records.");
        return;
    }
    JSONObject root = ReadRenownTimerLookup(response, error, value, "rank lookup");
    if (root == null)
    {
        return;
    }
    char tier[24];
    int place, points, records, runs;
    if (ReadRenownTimerRankingRow(root, "seasonRanking", place, points, records, runs, tier, sizeof(tier)))
    {
        RenownTimerTell(value, "Season rank {value}%d{reset}: {value}%s{reset}. %d points, %d record%s, %d board%s.", place, tier, points, records, records == 1 ? "" : "s", runs, runs == 1 ? "" : "s");
    }
    else
    {
        RenownTimerTell(value, "You have no season points yet. Finish a timed mission this season to get on the ranking.");
    }
    if (ReadRenownTimerRankingRow(root, "ranking", place, points, records, runs, tier, sizeof(tier)))
    {
        RenownTimerTell(value, "All time: rank {value}%d{reset}, %s, %d points.", place, tier, points);
    }
}

// One TimerRankingRow of a player answer. False when it is missing or null.
bool ReadRenownTimerRankingRow(JSONObject root, const char[] key, int &place, int &points, int &records, int &runs, char[] tier, int tierLength)
{
    if (!HasRenownJsonValue(root, key))
    {
        return false;
    }
    JSONObject row = view_as<JSONObject>(root.Get(key));
    if (row == null)
    {
        return false;
    }
    place = ReadRenownJsonInt(row, "place", 0);
    points = ReadRenownJsonInt(row, "points", 0);
    records = ReadRenownJsonInt(row, "records", 0);
    runs = ReadRenownJsonInt(row, "runs", 0);
    char tierId[24];
    ReadRenownJsonString(row, "tierId", tierId, sizeof(tierId));
    delete row;
    GetRenownTimerTierLabel(tierId, tier, tierLength);
    return place > 0;
}
