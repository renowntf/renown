// Timed missions: web API requests (REST in Pawn).
// Included from timer.inc.

// ---- Web API (REST in Pawn) ------------------------------------------------

bool IsRenownTimerApiReady()
{
#if defined _ripext_included_
    if (GetExtensionFileStatus("rip.ext") != 1)
    {
        return false;
    }
    char token[8], url[384];
    GetConVarString(g_CvarSyncToken, token, sizeof(token));
    if (token[0] == '\0')
    {
        return false;
    }
    return BuildRenownTimerUrl("runs", url, sizeof(url));
#else
    return false;
#endif
}

#if defined _ripext_included_
void RequestRenownTimerCompare(const char[] steamIds)
{
    HTTPRequest request = NewRenownTimerRequest("compare");
    if (request == null)
    {
        return;
    }
    request.AppendQueryParam("missionId", "%s", g_TimerMission);
    request.AppendQueryParam("track", "%s", g_TimerTrack);
    request.AppendQueryParam("steamIds", "%s", steamIds);
    request.Get(OnRenownTimerCompareResponse, g_TimerSerial);
}
#endif

void SubmitRenownTimedRun()
{
#if defined _ripext_included_
    HTTPRequest request = NewRenownTimerRequest("runs");
    if (request == null)
    {
        RenownChatAll("Records need the web API, so this time was not saved.");
        return;
    }
    char serverId[64], map[PLATFORM_MAX_PATH];
    GetConVarString(g_CvarServerId, serverId, sizeof(serverId));
    GetRenownMapName(map, sizeof(map));

    JSONObject body = new JSONObject();
    body.SetString("runId", g_TimerRunId);
    body.SetString("serverId", serverId);
    body.SetString("missionId", g_TimerMission);
    body.SetString("mapId", map);
    body.SetString("track", g_TimerTrack);
    body.SetInt("startWave", g_TimerStartWave);
    body.SetInt("durationMs", g_TimerFinishedMs);
    JSONArray splits = new JSONArray();
    for (int index = 0; index < g_TimerSplitCount; index++)
    {
        splits.PushInt(g_TimerSplits[index]);
    }
    body.Set("splitsMs", splits);
    delete splits;
    body.SetString("finishedAt", GetIsoTimestamp());
    JSONArray squad = new JSONArray();
    for (int index = 0; index < g_TimerFinishedCount; index++)
    {
        JSONObject merc = new JSONObject();
        merc.SetString("steamId", g_TimerFinishedSteamIds[index]);
        // A name that is not valid UTF-8 is refused by the JSON library.
        if (!merc.SetString("displayName", g_TimerFinishedNames[index]))
        {
            merc.SetString("displayName", "Merc");
        }
        if (g_TimerFinishedClasses[index][0] != '\0')
        {
            merc.SetString("className", g_TimerFinishedClasses[index]);
        }
        else
        {
            merc.SetNull("className");
        }
        merc.SetBool("fromStart", g_TimerFinishedFromStart[index]);
        squad.Push(merc);
        delete merc;
    }
    body.Set("squad", squad);
    delete squad;

    strcopy(g_TimerLastSentRunId, sizeof(g_TimerLastSentRunId), g_RunId);
    request.SetHeader("Content-Type", "application/json");
    request.Timeout = 15;
    request.Post(body, OnRenownTimerSubmitResponse, g_TimerFinishSerial);
    delete body;
#else
    RenownChatAll("Records need the web API, so this time was not saved.");
#endif
}

#if defined _ripext_included_
void RequestRenownTimerBoard(int client, const char[] mission, const char[] track, int limit, int purpose)
{
    HTTPRequest request = NewRenownTimerRequest("board");
    if (request == null)
    {
        RenownReply(client, "{error}Records need the web API, and this server is not linked to it.");
        return;
    }
    request.AppendQueryParam("missionId", "%s", mission);
    request.AppendQueryParam("track", "%s", track);
    request.AppendQueryParam("category", "any");
    request.AppendQueryParam("period", "all");
    request.AppendQueryParam("limit", "%d", limit);
    request.Get(OnRenownTimerBoardResponse, PackRenownTimerAsk(client, purpose));
}
#endif

#if defined _ripext_included_
void RequestRenownTimerCompareFor(int client, const char[] mission, const char[] track, const char[] steamId, int purpose)
{
    HTTPRequest request = NewRenownTimerRequest("compare");
    if (request == null)
    {
        RenownReply(client, "{error}Records need the web API, and this server is not linked to it.");
        return;
    }
    request.AppendQueryParam("missionId", "%s", mission);
    request.AppendQueryParam("track", "%s", track);
    request.AppendQueryParam("steamIds", "%s", steamId);
    request.Get(OnRenownTimerLookupCompareResponse, PackRenownTimerAsk(client, purpose));
}
#endif

#if defined _ripext_included_
void RequestRenownTimerRanking(int client, const char[] steamId)
{
    // The player answer holds the merc's own season and all-time ranking
    // rows, wherever they place, so no ranking page has to be searched.
    char endpoint[64];
    FormatEx(endpoint, sizeof(endpoint), "players/%s", steamId);
    HTTPRequest request = NewRenownTimerRequest(endpoint);
    if (request == null)
    {
        RenownReply(client, "{error}Records need the web API, and this server is not linked to it.");
        return;
    }
    request.Get(OnRenownTimerRankingResponse, PackRenownTimerAsk(client, RENOWN_TIMER_ASK_RANK));
}
#endif
