#if defined _RENOWN_ROBOTS_REPORT_INCLUDED
    #endinput
#endif
#define _RENOWN_ROBOTS_REPORT_INCLUDED

// Robots: the robot log report to the API.
// Included from robots.inc.

#include "renown/robots_kept.inc"

void SendAllRenownRobotReports()
{
#if defined _ripext_included_
    SendRenownKeptRobotReports();
#endif
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsClientInGame(client) && !IsFakeClient(client))
        {
            SendRenownRobotReport(client, false);
        }
    }
    // Weapon mastery reports at the same moments: each wave's end, the
    // regular sync and the map's end.
    SendRenownWeaponReport();
}

// Moves up to RENOWN_ROBOT_BATCH robots from "not reported" to "in the
// report". Returns false when there is nothing to report.
bool StageRenownRobotBatch(int client)
{
    int staged = 0;
    for (int robot = 0; robot < g_RobotCount && staged < RENOWN_ROBOT_BATCH; robot++)
    {
        if (g_RobotSeen[client][robot] == 0 && g_RobotDestroyed[client][robot] == 0)
        {
            continue;
        }
        g_RobotSentSeen[client][robot] = g_RobotSeen[client][robot];
        g_RobotSentDestroyed[client][robot] = g_RobotDestroyed[client][robot];
        g_RobotSeen[client][robot] = 0;
        g_RobotDestroyed[client][robot] = 0;
        staged++;
    }
    if (staged == 0)
    {
        return false;
    }
    g_RobotBatchCounter[client]++;
    g_RobotBatchSerial[client] = g_RobotBatchCounter[client];
    // The mission the counts were made on, also when the report is sent
    // again after the map changed.
    strcopy(g_RobotBatchMission[client], sizeof(g_RobotBatchMission[]), g_CurrentMission);
    if (g_RobotBatchMission[client][0] == '\0')
    {
        ResolveRenownMission(g_RobotBatchMission[client], sizeof(g_RobotBatchMission[]));
        SanitizeRunIdentifier(g_RobotBatchMission[client], sizeof(g_RobotBatchMission[]));
    }
    LowercaseRenownString(g_RobotBatchMission[client]);
    if (strlen(g_RobotBatchMission[client]) > 64)
    {
        g_RobotBatchMission[client][64] = '\0';
    }
    return true;
}

void ClearRenownRobotBatch(int client)
{
    g_RobotBatchSerial[client] = 0;
    for (int robot = 0; robot < RENOWN_MAX_ROBOTS; robot++)
    {
        g_RobotSentSeen[client][robot] = 0;
        g_RobotSentDestroyed[client][robot] = 0;
    }
}

// Sends the report that waits for an answer again, or a new one. A merc who
// is leaving cannot wait for an answer, so everything goes out at once, and
// robots_kept.inc keeps it until the API has answered.
void SendRenownRobotReport(int client, bool leaving)
{
#if defined _ripext_included_
    bool muted = GetTime() < g_RobotMutedUntil;
    if (g_CvarRobotLog == null || !GetConVarBool(g_CvarRobotLog) || (muted && !leaving))
    {
        return;
    }
    char url[256], token[256], serverId[64], steamId[32];
    if (!GetRenownServerEndpoint("/server-robots", url, sizeof(url), token, sizeof(token), serverId, sizeof(serverId)) || serverId[0] == '\0' || !GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true))
    {
        return;
    }

    // A leaving merc sends at most this many reports: the one that waited,
    // and what was not reported yet.
    for (int round = 0; round < 6; round++)
    {
        if (g_RobotBatchSerial[client] == 0 && !StageRenownRobotBatch(client))
        {
            return;
        }
        JSONObject payload = BuildRenownRobotReport(client, serverId, steamId);
        if (!leaving)
        {
            // The answer is matched to the merc by user ID and to the report
            // by its number, because the slot can change hands while the
            // request is out.
            HTTPRequest request = NewRenownServerRequest(url, token);
            request.Post(payload, OnRenownRobotReportResponse, (GetClientUserId(client) << 12) | (g_RobotBatchSerial[client] & 0xFFF));
            delete payload;
            return;
        }
        int slot = KeepRenownRobotReport(payload);
        if (!muted)
        {
            PostRenownKeptRobotReport(slot, url, token);
        }
        ClearRenownRobotBatch(client);
    }
#else
    // Without REST in Pawn the counts stay on the game server and contracts
    // still progress.
    if (leaving)
    {
        ClearRenownRobotBatch(client);
    }
#endif
}

#if defined _ripext_included_
// The staged robots as the API reads them. The caller closes it.
JSONObject BuildRenownRobotReport(int client, const char[] serverId, const char[] steamId)
{
    char map[PLATFORM_MAX_PATH], batch[64];
    GetRenownMapName(map, sizeof(map));
    FormatEx(batch, sizeof(batch), "%d-%d-%d", g_RobotBootStamp, GetClientUserId(client), g_RobotBatchSerial[client]);

    JSONObject payload = new JSONObject();
    payload.SetString("serverId", serverId);
    payload.SetString("steamId", steamId);
    payload.SetString("map", map);
    payload.SetString("missionId", g_RobotBatchMission[client]);
    payload.SetString("batch", batch);
    payload.SetString("syncedAt", GetIsoTimestamp());
    JSONArray robots = new JSONArray();
    for (int robot = 0; robot < g_RobotCount; robot++)
    {
        if (g_RobotSentSeen[client][robot] == 0 && g_RobotSentDestroyed[client][robot] == 0)
        {
            continue;
        }
        JSONObject item = new JSONObject();
        item.SetString("id", g_RobotIds[robot]);
        item.SetString("name", g_RobotNames[robot]);
        item.SetString("class", g_RobotClassIds[g_RobotClass[robot]]);
        item.SetString("icon", g_RobotIcons[robot]);
        item.SetBool("giant", g_RobotGiant[robot]);
        item.SetBool("boss", g_RobotBoss[robot]);
        item.SetInt("seen", g_RobotSentSeen[client][robot]);
        item.SetInt("destroyed", g_RobotSentDestroyed[client][robot]);
        robots.Push(item);
        delete item;
    }
    payload.Set("robots", robots);
    delete robots;
    return payload;
}

// An API from before the robot log answers 404 or 405. The counts wait, and
// the next try is later, without a log line for every wave.
bool MuteRenownRobotReports(int status, int now)
{
    if (status != 404 && status != 405)
    {
        return false;
    }
    g_RobotMutedUntil = now + RENOWN_ROBOT_RETRY_SECONDS;
    LogMessage("Renown API has no robot log endpoint (HTTP %d). Asking again in %d seconds.", status, RENOWN_ROBOT_RETRY_SECONDS);
    return true;
}

public void OnRenownRobotReportResponse(HTTPResponse response, any data)
{
    int status = view_as<int>(response.Status);
    int now = GetTime();
    if (MuteRenownRobotReports(status, now))
    {
        return;
    }
    bool accepted = status >= 200 && status < 300;
    // The API will refuse this report every time, so sending it again is no use.
    bool refused = status == 400 || status == 413 || status == 422;
    if (!accepted && now - g_RobotErrorLoggedAt >= 60)
    {
        g_RobotErrorLoggedAt = now;
        LogError("Renown robot report failed with HTTP status %d%s", status, refused ? "; the report is dropped" : "; it is sent again later");
    }
    if (!accepted && !refused)
    {
        return;
    }
    int packed = data;
    int client = GetClientOfUserId(packed >> 12);
    if (client < 1 || client > MaxClients || g_RobotBatchSerial[client] == 0 || (g_RobotBatchSerial[client] & 0xFFF) != (packed & 0xFFF))
    {
        return;
    }
    ClearRenownRobotBatch(client);
    if (!accepted)
    {
        return;
    }
    AnnounceRenownRobotDiscoveries(client, response);
    // More than one report's worth was waiting.
    SendRenownRobotReport(client, false);
}

// The API answers with the robots this report put in the merc's log for the
// first time.
void AnnounceRenownRobotDiscoveries(int client, HTTPResponse response)
{
    if (!IsRenownPlayer(client))
    {
        return;
    }
    JSONArray discovered = GetRenownAnswerList(response, "discovered");
    if (discovered == null)
    {
        return;
    }
    int total = discovered.Length;
    char names[256];
    int listed = JoinRenownJsonStrings(discovered, RENOWN_ROBOT_NEWS_MAX, total, RENOWN_ROBOT_NAME_LENGTH, ", ", names, sizeof(names));
    delete discovered;
    if (listed == 0)
    {
        return;
    }
    LogMessage("Renown Collector's Book: %d new for a merc on %s: %s", total, g_CurrentMission, names);
    if (total > listed)
    {
        RenownChat(client, "New in Collector's Book: {collectors}%s{reset} +%d", names, total - listed);
    }
    else
    {
        RenownChat(client, "New in Collector's Book: {collectors}%s{reset}", names);
    }
}
#endif
