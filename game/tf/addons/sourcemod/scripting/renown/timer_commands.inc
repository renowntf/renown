// Timed missions: chat commands.
// Included from timer.inc.

// ---- Commands --------------------------------------------------------------

public Action CommandRenownTimerHud(int client, int args)
{
    if (client < 1 || !IsClientInGame(client))
    {
        RenownReply(client, "The run timer HUD only shows in game.");
        return Plugin_Handled;
    }
    g_TimerHudOn[client] = !g_TimerHudOn[client];
    if (g_CookieTimerHud != null && AreClientCookiesCached(client))
    {
        SetClientCookie(client, g_CookieTimerHud, g_TimerHudOn[client] ? "1" : "0");
    }
    if (!g_TimerHudOn[client] && g_TimerHudSync != null)
    {
        ClearSyncHud(client, g_TimerHudSync);
    }
    RenownReply(client, "Run timer HUD {value}%s{reset}. Type !hud to turn it %s.", g_TimerHudOn[client] ? "on" : "off", g_TimerHudOn[client] ? "off" : "back on");
    return Plugin_Handled;
}

public Action CommandRenownTimerRecordsLink(int client, int args)
{
    char web[256];
    GetRenownPortalUrl(web, sizeof(web));
    RenownReply(client, "Every record, board and season ranking: {value}%s/records{reset}", web);
    return Plugin_Handled;
}

public Action CommandRenownTimerRecord(int client, int args)
{
    char mission[RENOWN_MAX_RUN_MISSION], track[16];
    if (PrepareRenownTimerLookup(client, mission, sizeof(mission), track, sizeof(track)))
    {
#if defined _ripext_included_
        RequestRenownTimerBoard(client, mission, track, 3, RENOWN_TIMER_ASK_WR);
#endif
    }
    return Plugin_Handled;
}

public Action CommandRenownTimerTop(int client, int args)
{
    char mission[RENOWN_MAX_RUN_MISSION], track[16];
    if (PrepareRenownTimerLookup(client, mission, sizeof(mission), track, sizeof(track)))
    {
#if defined _ripext_included_
        RequestRenownTimerBoard(client, mission, track, 10, RENOWN_TIMER_ASK_TOP);
#endif
    }
    return Plugin_Handled;
}

public Action CommandRenownTimerPersonalBest(int client, int args)
{
    int subject = client;
    if (args >= 1)
    {
        char query[MAX_NAME_LENGTH];
        GetCmdArgString(query, sizeof(query));
        StripQuotes(query);
        TrimString(query);
        subject = FindRenownTimerMercByName(client, query);
        if (subject < 1)
        {
            return Plugin_Handled;
        }
    }
    else if (client < 1)
    {
        RenownReply(client, "Usage from the server console: sm_pb <name>");
        return Plugin_Handled;
    }
    char steamId[32];
    if (!GetClientAuthId(subject, AuthId_SteamID64, steamId, sizeof(steamId), true))
    {
        RenownReply(client, "{error}Steam has not confirmed that merc yet. Try again in a moment.");
        return Plugin_Handled;
    }
    char mission[RENOWN_MAX_RUN_MISSION], track[16];
    if (!PrepareRenownTimerLookup(client, mission, sizeof(mission), track, sizeof(track)))
    {
        return Plugin_Handled;
    }
    g_TimerPbSubject[client][0] = '\0';
    if (subject != client)
    {
        GetClientName(subject, g_TimerPbSubject[client], sizeof(g_TimerPbSubject[]));
        if (g_TimerPbSubject[client][0] == '\0')
        {
            strcopy(g_TimerPbSubject[client], sizeof(g_TimerPbSubject[]), "That merc");
        }
    }
#if defined _ripext_included_
    RequestRenownTimerCompareFor(client, mission, track, steamId, RENOWN_TIMER_ASK_PB);
#endif
    return Plugin_Handled;
}

public Action CommandRenownTimerSplits(int client, int args)
{
    if (client < 1)
    {
        RenownReply(client, "Use !splits in game.");
        return Plugin_Handled;
    }
    char steamId[32];
    if (!GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true))
    {
        RenownReply(client, "{error}Steam has not confirmed your account yet. Try again in a moment.");
        return Plugin_Handled;
    }
    // The run's compare answer already has them: no need to ask again.
    char track[16], mission[RENOWN_MAX_RUN_MISSION];
    int data[RENOWN_TIMER_MERC_SLOTS];
    if (g_TimerLive && g_TimerCompareValid && ResolveRenownTimerTrack(track, sizeof(track)) && ResolveRenownTimerMission(mission, sizeof(mission))
        && StrEqual(track, g_TimerTrack) && StrEqual(mission, g_TimerMission) && g_TimerMercs.GetArray(steamId, data, sizeof(data)))
    {
        int splits[RENOWN_TIMER_MAX_SPLITS];
        for (int index = 0; index < data[RENOWN_TIMER_MERC_COUNT]; index++)
        {
            splits[index] = data[RENOWN_TIMER_MERC_SPLITS + index];
        }
        ShowRenownTimerSplits(PackRenownTimerAsk(client, RENOWN_TIMER_ASK_SPLITS), g_TimerStartWave, data[RENOWN_TIMER_MERC_PB], splits, data[RENOWN_TIMER_MERC_COUNT], g_TimerRecordMs, g_TimerRecordName, g_TimerRecordSplits, g_TimerRecordSplitCount);
        return Plugin_Handled;
    }
    if (!PrepareRenownTimerLookup(client, mission, sizeof(mission), track, sizeof(track)))
    {
        return Plugin_Handled;
    }
#if defined _ripext_included_
    RequestRenownTimerCompareFor(client, mission, track, steamId, RENOWN_TIMER_ASK_SPLITS);
#endif
    return Plugin_Handled;
}

public Action CommandRenownTimerRank(int client, int args)
{
    if (client < 1)
    {
        RenownReply(client, "Use !rank in game.");
        return Plugin_Handled;
    }
    char steamId[32];
    if (!GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true))
    {
        RenownReply(client, "{error}Steam has not confirmed your account yet. Try again in a moment.");
        return Plugin_Handled;
    }
    if (!CheckRenownTimerApi(client) || !AllowRenownTimerAsk(client))
    {
        return Plugin_Handled;
    }
#if defined _ripext_included_
    RequestRenownTimerRanking(client, steamId);
#endif
    return Plugin_Handled;
}

// One merc in the server whose name contains the text. Tells the asker when
// there is nobody or more than one.
int FindRenownTimerMercByName(int client, const char[] query)
{
    if (query[0] == '\0')
    {
        return client;
    }
    int found = -1, matches = 0;
    char name[MAX_NAME_LENGTH];
    for (int other = 1; other <= MaxClients; other++)
    {
        if (!IsClientInGame(other) || IsFakeClient(other) || !GetClientName(other, name, sizeof(name)))
        {
            continue;
        }
        if (StrEqual(name, query, false))
        {
            return other;
        }
        if (StrContains(name, query, false) != -1)
        {
            found = other;
            matches++;
        }
    }
    if (matches == 1)
    {
        return found;
    }
    if (matches == 0)
    {
        RenownReply(client, "{error}No merc here has a name with \"%s\" in it.", query);
    }
    else
    {
        RenownReply(client, "{error}%d mercs match \"%s\". Type more of the name.", matches, query);
    }
    return -1;
}

bool CheckRenownTimerApi(int client)
{
#if defined _ripext_included_
    if (!IsRenownTimerApiReady())
    {
        RenownReply(client, "{error}Records need the web API, and this server is not linked to it.");
        return false;
    }
    return true;
#else
    RenownReply(client, "{error}Records need the web API. This server was built without REST in Pawn, so it keeps no records.");
    return false;
#endif
}

bool AllowRenownTimerAsk(int client)
{
    if (client < 1 || client > MaxClients)
    {
        return true;
    }
    float now = GetEngineTime();
    if (now < g_TimerNextAskAt[client])
    {
        int wait = RoundToCeil(g_TimerNextAskAt[client] - now);
        RenownReply(client, "{error}Wait %d more second%s before asking the records again.", wait, wait == 1 ? "" : "s");
        return false;
    }
    g_TimerNextAskAt[client] = now + RENOWN_TIMER_ASK_COOLDOWN;
    return true;
}

bool PrepareRenownTimerLookup(int client, char[] mission, int missionLength, char[] track, int trackLength)
{
    if (!CheckRenownTimerApi(client))
    {
        return false;
    }
    if (!ResolveRenownTimerTrack(track, trackLength) || !ResolveRenownTimerMission(mission, missionLength))
    {
        RenownReply(client, "Records are kept for Missions, Blitz and Elite Ops. This server is not running one right now. See them all with !records.");
        return false;
    }
    return AllowRenownTimerAsk(client);
}
