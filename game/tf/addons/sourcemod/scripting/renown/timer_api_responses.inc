// Timed missions: web API answers to compare and submit, and the outcome announcements.
// Included from timer.inc inside its #if defined _ripext_included_ block.

public void OnRenownTimerCompareResponse(HTTPResponse response, any serial, const char[] error)
{
    if (serial != g_TimerSerial || !g_TimerLive)
    {
        return;
    }
    if (response.Status != HTTPStatus_OK)
    {
        char reason[192];
        DescribeRenownTimerFailure(response, error, reason, sizeof(reason));
        LogRenownTimerFailure("compare", reason);
        return;
    }
    JSONObject root = ReadRenownTimerJson(response);
    if (root == null)
    {
        LogRenownTimerFailure("compare", "the answer is not JSON");
        return;
    }
    ReadRenownTimerCompareRecord(root, "record", g_TimerRecordMs, g_TimerRecordName, sizeof(g_TimerRecordName), g_TimerRecordSplits, g_TimerRecordSplitCount);
    ReadRenownTimerCompareRecord(root, "seasonRecord", g_TimerSeasonRecordMs, g_TimerSeasonRecordName, sizeof(g_TimerSeasonRecordName), g_TimerSeasonRecordSplits, g_TimerSeasonRecordSplitCount);
    g_TimerMercs.Clear();
    JSONArray mercs = GetRenownJsonList(root, "mercs");
    if (mercs != null)
    {
        char steamId[32];
        int data[RENOWN_TIMER_MERC_SLOTS];
        for (int index = 0; index < mercs.Length; index++)
        {
            JSONObject merc = view_as<JSONObject>(mercs.Get(index));
            if (merc == null)
            {
                continue;
            }
            if (ReadRenownTimerCompareMerc(merc, steamId, sizeof(steamId), data))
            {
                g_TimerMercs.SetArray(steamId, data, sizeof(data));
            }
            delete merc;
        }
        delete mercs;
    }
    g_TimerCompareValid = true;

    // What each merc is chasing.
    char record[24], best[24];
    FormatRenownRunTime(g_TimerRecordMs, record, sizeof(record));
    int data[RENOWN_TIMER_MERC_SLOTS];
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsRenownTimerMerc(client))
        {
            continue;
        }
        bool hasBest = GetRenownTimerMercData(client, data) && data[RENOWN_TIMER_MERC_PB] > 0;
        if (hasBest)
        {
            FormatRenownRunTime(data[RENOWN_TIMER_MERC_PB], best, sizeof(best));
        }
        if (g_TimerRecordMs > 0 && hasBest)
        {
            RenownChat(client, "Record {value}%s{reset}, your best {value}%s{reset}", record, best);
        }
        else if (g_TimerRecordMs > 0)
        {
            RenownChat(client, "Record to beat: {value}%s{reset} by %s", record, g_TimerRecordName[0] != '\0' ? g_TimerRecordName : "a squad");
        }
        else
        {
            RenownChat(client, "No record on this mission yet");
        }
    }
}

public void OnRenownTimerSubmitResponse(HTTPResponse response, any value, const char[] error)
{
    DataPack run = view_as<DataPack>(value);
    if (!IsRenownHttpSuccess(response))
    {
        // The API restarts or does not answer: the run goes again.
        if (NoteRenownApiRestart(g_TimerSendOutage, response, "timed run") && SendRenownTimedRunLater(run))
        {
            return;
        }
        char reason[192];
        DescribeRenownTimerFailure(response, error, reason, sizeof(reason));
        GiveUpRenownTimedRun(run, reason);
        return;
    }
    // Another run finished meanwhile: the texts below are about that one.
    bool latest = GetRenownTimedRunSerial(run) == g_TimerFinishSerial;
    NoteRenownTimedRunSaved(run);
    DropRenownTimedRun(run);
    JSONObject root = ReadRenownTimerJson(response);
    if (root == null)
    {
        if (latest)
        {
            RenownChatAll("{error}Could not read the records answer");
        }
        return;
    }
    if (root.HasKey("accepted") && !ReadRenownJsonBool(root, "accepted"))
    {
        if (latest)
        {
            RenownChatAll("{error}The records did not accept this run");
        }
        return;
    }
    if (latest)
    {
        AnnounceRenownTimerOutcomes(root);
    }
    AnnounceRenownEliteXp(root);
    MarkRenownTimerBestsOld();
}

// Elite XP: the API pays each second faster than the five-star time, to the
// mercs of `steamIds`, with their next sync (game-data elite-xp.ts).
void AnnounceRenownEliteXp(JSONObject root)
{
    if (!HasRenownJsonValue(root, "eliteXp"))
    {
        return;
    }
    JSONObject elite = view_as<JSONObject>(root.Get("eliteXp"));
    int xp = ReadRenownJsonInt(elite, "xp", 0);
    int seconds = ReadRenownJsonInt(elite, "secondsSaved", 0);
    JSONArray steamIds = GetRenownJsonList(elite, "steamIds");
    char steamId[32], runId[128];
    ReadRenownJsonString(root, "runId", runId, sizeof(runId));
    for (int index = 0; steamIds != null && xp > 0 && index < steamIds.Length; index++)
    {
        steamIds.GetString(index, steamId, sizeof(steamId));
        LogMessage("elite xp: %s gets %d XP for %d s under the five-star time in run %s", steamId, xp, seconds, runId);
        int client = FindRenownTimerClientBySteamId(steamId);
        if (client > 0)
        {
            RenownChat(client, "{gold}Elite XP{reset} {xp}+%d{reset}: %d s faster than five stars. It is added in a moment", xp, seconds);
        }
    }
    delete steamIds;
    delete elite;
}

void AnnounceRenownTimerOutcomes(JSONObject root)
{
    if (g_TimerFinishedInvalid[0] != '\0')
    {
        char label[32];
        GetRenownInvalidLabel(g_TimerFinishedInvalid, label, sizeof(label));
        RenownChatAll("Saved as an invalid run: {value}%s{reset}. No record or personal best", label);
        return;
    }
    // Per merc in the squad: the "any" board, all time.
    bool has[RENOWN_TIMER_MAX_SQUAD], firstClear[RENOWN_TIMER_MAX_SQUAD], improved[RENOWN_TIMER_MAX_SQUAD];
    int gain[RENOWN_TIMER_MAX_SQUAD], place[RENOWN_TIMER_MAX_SQUAD], finishers[RENOWN_TIMER_MAX_SQUAD];
    bool record = false, seasonRecord = false, sizeRecord = false;
    int recordGain = -1, seasonGain = -1;
    char sizeCategory[16];
    sizeCategory[0] = '\0';

    JSONArray outcomes = GetRenownJsonList(root, "outcomes");
    int count = outcomes != null ? outcomes.Length : 0;
    char steamId[32], category[16], period[32];
    for (int index = 0; index < count; index++)
    {
        JSONObject outcome = view_as<JSONObject>(outcomes.Get(index));
        if (outcome == null)
        {
            continue;
        }
        ReadRenownJsonString(outcome, "steamId", steamId, sizeof(steamId));
        ReadRenownJsonString(outcome, "category", category, sizeof(category));
        ReadRenownJsonString(outcome, "period", period, sizeof(period));
        bool allTime = StrEqual(period, "all");
        bool any = StrEqual(category, "any");
        bool isRecord = ReadRenownJsonBool(outcome, "record");
        if (isRecord && any && allTime)
        {
            record = true;
            recordGain = ReadRenownJsonInt(outcome, "recordGainMs", -1);
        }
        else if (isRecord && any)
        {
            seasonRecord = true;
            seasonGain = ReadRenownJsonInt(outcome, "recordGainMs", -1);
        }
        else if (isRecord && allTime && category[0] != '\0')
        {
            sizeRecord = true;
            strcopy(sizeCategory, sizeof(sizeCategory), category);
        }
        if (any && allTime)
        {
            for (int slot = 0; slot < g_TimerFinishedCount; slot++)
            {
                if (StrEqual(g_TimerFinishedSteamIds[slot], steamId))
                {
                    has[slot] = true;
                    firstClear[slot] = ReadRenownJsonBool(outcome, "firstClear");
                    improved[slot] = ReadRenownJsonBool(outcome, "improvedPersonalBest");
                    gain[slot] = ReadRenownJsonInt(outcome, "personalBestGainMs", -1);
                    place[slot] = ReadRenownJsonInt(outcome, "place", 0);
                    finishers[slot] = ReadRenownJsonInt(outcome, "finishers", 0);
                    break;
                }
            }
        }
        delete outcome;
    }
    delete outcomes;

    char time[24], suffix[24], gainText[48];
    FormatRenownRunTime(g_TimerFinishedMs, time, sizeof(time));
    GetRenownTimerTrackSuffix(g_TimerFinishedTrack, suffix, sizeof(suffix));
    if (record)
    {
        gainText[0] = '\0';
        if (recordGain > 0)
        {
            char delta[40];
            FormatRenownTimeDeltaChat(-recordGain, delta, sizeof(delta), true);
            FormatEx(gainText, sizeof(gainText), " (%s)", delta);
        }
        RenownChatAll("{gold}New mission record{reset} {value}%s{reset}%s", time, gainText);
        EmitSoundToAll(RENOWN_SOUND_CONTRACT_COMPLETE);
    }
    else if (seasonRecord)
    {
        gainText[0] = '\0';
        if (seasonGain > 0)
        {
            char delta[40];
            FormatRenownTimeDeltaChat(-seasonGain, delta, sizeof(delta), true);
            FormatEx(gainText, sizeof(gainText), " (%s)", delta);
        }
        RenownChatAll("{gold}New season record{reset} {value}%s{reset}%s", time, gainText);
        EmitSoundToAll(RENOWN_SOUND_CONTRACT_COMPLETE);
    }
    if (sizeRecord)
    {
        char label[24];
        GetRenownTimerCategoryLabel(sizeCategory, label, sizeof(label));
        if (record || seasonRecord)
        {
            RenownChatAll("Also the {gold}%s{reset} record", label);
        }
        else
        {
            RenownChatAll("{gold}New %s record{reset} {value}%s{reset}", label, time);
            EmitSoundToAll(RENOWN_SOUND_CONTRACT_COMPLETE);
        }
    }

    for (int slot = 0; slot < g_TimerFinishedCount; slot++)
    {
        int client = FindRenownTimerClientBySteamId(g_TimerFinishedSteamIds[slot]);
        if (!g_TimerFinishedFromStart[slot])
        {
            if (client > 0)
            {
                RenownChat(client, "Joined mid-run, so {value}%s{reset} is not saved", time);
            }
            continue;
        }
        if (!has[slot])
        {
            continue;
        }
        char rank[48];
        if (place[slot] > 0 && finishers[slot] > 0)
        {
            FormatEx(rank, sizeof(rank), ", place {value}%d{reset} of %d", place[slot], finishers[slot]);
        }
        else
        {
            rank[0] = '\0';
        }
        if (firstClear[slot])
        {
            if (client > 0)
            {
                RenownChatFormatted(client, "{gold}First clear{reset} in {value}%s{reset}%s", time, rank);
                RenownPlayClientSound(client, RENOWN_SOUND_TOKEN_PICKUP);
            }
            if (!record)
            {
                RenownChatAll("First clear for {value}%s{reset}: {value}%s{reset}", g_TimerFinishedNames[slot], time);
            }
        }
        else if (improved[slot])
        {
            char delta[40];
            delta[0] = '\0';
            if (gain[slot] > 0)
            {
                FormatRenownTimeDeltaChat(-gain[slot], delta, sizeof(delta), true);
                Format(delta, sizeof(delta), " (%s)", delta);
            }
            if (client > 0)
            {
                RenownChatFormatted(client, "{ahead}Personal best{reset} {value}%s{reset}%s%s", time, delta, rank);
                RenownPlayClientSound(client, RENOWN_SOUND_TOKEN_PICKUP);
            }
            if (!record)
            {
                RenownChatAll("Personal best for {value}%s{reset}: {value}%s{reset}", g_TimerFinishedNames[slot], time);
            }
        }
        else if (client > 0)
        {
            char against[48];
            against[0] = '\0';
            if (g_TimerFinishedPbMs[slot] > 0)
            {
                char delta[40];
                FormatRenownTimeDeltaChat(g_TimerFinishedMs - g_TimerFinishedPbMs[slot], delta, sizeof(delta), true);
                FormatEx(against, sizeof(against), " (PB %s)", delta);
            }
            RenownChatFormatted(client, "Finished in {value}%s{reset}%s%s", time, against, rank);
        }
    }
    // The bests changed: the next !splits asks the API again. A late answer
    // leaves the splits of the run that goes on by now.
    if (!g_TimerLive)
    {
        g_TimerCompareValid = false;
    }
}

// RenownChat whose format was built at run time, so its own color tokens are
// read too. Only used with text this file wrote.
void RenownChatFormatted(int client, const char[] format, const char[] first, const char[] second, const char[] third = "")
{
    char built[RENOWN_CHAT_LENGTH];
    FormatEx(built, sizeof(built), format, first, second, third);
    char prepared[RENOWN_CHAT_LENGTH];
    RenownChatPrepareFormat(built, prepared, sizeof(prepared), true);
    if (IsRenownChatTarget(client))
    {
        PrintToChat(client, "%s%s", RENOWN_CHAT_PREFIX, prepared);
    }
}

int FindRenownTimerClientBySteamId(const char[] steamId)
{
    char other[32];
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsClientInGame(client) && !IsFakeClient(client) && GetClientAuthId(client, AuthId_SteamID64, other, sizeof(other), true) && StrEqual(other, steamId))
        {
            return client;
        }
    }
    return 0;
}

// The first merc of a board row's squad; answers how many others there are.
int GetRenownTimerSquadLead(JSONObject row, char[] lead, int maxlen)
{
    strcopy(lead, maxlen, "a squad");
    JSONArray squad = GetRenownJsonList(row, "squad");
    if (squad == null)
    {
        return 0;
    }
    int count = squad.Length;
    JSONObject merc = count > 0 ? view_as<JSONObject>(squad.Get(0)) : null;
    delete squad;
    if (merc == null)
    {
        return 0;
    }
    char steamId[24], name[MAX_NAME_LENGTH];
    ReadRenownJsonString(merc, "steamId", steamId, sizeof(steamId));
    if (ReadRenownJsonString(merc, "displayName", name, sizeof(name)))
    {
        FixRenownApiName(name, sizeof(name), steamId);
        strcopy(lead, maxlen, name);
    }
    delete merc;
    return count - 1;
}

// "A, B, C and 2 more" from a board row's squad.
void JoinRenownTimerSquad(JSONObject row, char[] buffer, int maxlen)
{
    buffer[0] = '\0';
    JSONArray squad = GetRenownJsonList(row, "squad");
    if (squad == null)
    {
        return;
    }
    int count = squad.Length;
    int shown = 0;
    char name[MAX_NAME_LENGTH];
    for (int index = 0; index < count && shown < 4; index++)
    {
        JSONObject merc = view_as<JSONObject>(squad.Get(index));
        if (merc == null)
        {
            continue;
        }
        char steamId[24];
        ReadRenownJsonString(merc, "steamId", steamId, sizeof(steamId));
        if (ReadRenownJsonString(merc, "displayName", name, sizeof(name)))
        {
            FixRenownApiName(name, sizeof(name), steamId);
            if (shown > 0)
            {
                StrCat(buffer, maxlen, ", ");
            }
            StrCat(buffer, maxlen, name);
            shown++;
        }
        delete merc;
    }
    delete squad;
    if (count > shown && shown > 0)
    {
        Format(buffer, maxlen, "%s and %d more", buffer, count - shown);
    }
    if (buffer[0] == '\0')
    {
        strcopy(buffer, maxlen, "a squad");
    }
}
