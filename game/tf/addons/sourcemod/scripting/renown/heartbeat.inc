#if defined _RENOWN_HEARTBEAT_INCLUDED
    #endinput
#endif
#define _RENOWN_HEARTBEAT_INCLUDED

// The server's heartbeat to the API every 30 seconds: map, mode, players
// and status for the server list. The answer carries whether the server is
// private and the admin's live announcements.
//
// Two optional ConVars say where the server runs, for matchmaking by ping:
// renown_server_location is the Alchemy location id ("nbg1", "sin"), and
// renown_ping_url an https address on this host that answers 204, which
// browsers time for the exact ping. A value the API would refuse is left out
// of the heartbeat, so a typo never stops the server reporting.
// renown_honor_region names the region of a host on none of those locations,
// for the region Warlords only (#203): no ping limit reads it.

ConVar g_CvarServerLocation;
ConVar g_CvarPingUrl;
ConVar g_CvarHonorRegion;

void CreateRenownHeartbeatConVars()
{
    g_CvarServerLocation = CreateConVar("renown_server_location", "", "Alchemy location id this server runs in (nbg1, fsn1, hel1, ash, hil, sin); empty when unknown");
    g_CvarPingUrl = CreateConVar("renown_ping_url", "", "HTTPS URL on this host that answers 204 for browser ping timing; empty to use the location's metro probe");
    g_CvarHonorRegion = CreateConVar("renown_honor_region", "", "Region this server's runs count for with the Warlords when it has no location: eu-central, us-east, us-west or ap-southeast; empty for none");
}

// Lower case letters, digits and '-', 1 to 16 of them.
bool IsRenownLocationId(const char[] value)
{
    int length = strlen(value);
    if (length < 1 || length > 16)
    {
        return false;
    }
    for (int i = 0; i < length; i++)
    {
        int c = value[i];
        if (!((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '-'))
        {
            return false;
        }
    }
    return true;
}

// https://host[:port]/path with no query, fragment or spaces.
bool IsRenownPingUrl(const char[] value)
{
    int length = strlen(value);
    if (length < 10 || length > 256 || StrContains(value, "https://") != 0)
    {
        return false;
    }
    if (FindCharInString(value[8], '/') < 1)
    {
        return false;
    }
    for (int i = 8; i < length; i++)
    {
        int c = value[i];
        if (c == '?' || c == '#' || c == ' ' || c == '@')
        {
            return false;
        }
    }
    return true;
}

#if defined _ripext_included_
// Adds location and pingUrl to the heartbeat when they are set and sound.
void AddRenownServerPlace(JSONObject payload)
{
    char location[32], pingUrl[260];
    GetConVarString(g_CvarServerLocation, location, sizeof(location));
    TrimString(location);
    if (IsRenownLocationId(location))
    {
        payload.SetString("location", location);
    }
    else if (location[0] != '\0')
    {
        LogError("renown_server_location \"%s\" is not a location id; left out of the heartbeat", location);
    }
    char honorRegion[32];
    GetConVarString(g_CvarHonorRegion, honorRegion, sizeof(honorRegion));
    TrimString(honorRegion);
    if (IsRenownLocationId(honorRegion))
    {
        payload.SetString("honorRegion", honorRegion);
    }
    else if (honorRegion[0] != '\0')
    {
        LogError("renown_honor_region \"%s\" is not a region id; left out of the heartbeat", honorRegion);
    }
    GetConVarString(g_CvarPingUrl, pingUrl, sizeof(pingUrl));
    TrimString(pingUrl);
    if (IsRenownPingUrl(pingUrl))
    {
        payload.SetString("pingUrl", pingUrl);
    }
    else if (pingUrl[0] != '\0')
    {
        LogError("renown_ping_url \"%s\" is not an https address without a query; left out of the heartbeat", pingUrl);
    }
}
#endif

public Action Timer_RenownHeartbeat(Handle timer)
{
    SyncRenownServerHeartbeat();
    return Plugin_Continue;
}

// The players the last heartbeat counted (live_presence.inc sends one early
// when the count changes).
int g_HeartbeatPlayers;

// The people on the server: on a team or still on the team screen. Not
// spectators: they hold no seat, and a seat held for an AFK merc in
// spectator stays open for the queue (shorthanded.inc).
int CountRenownHeartbeatPlayers()
{
    int players;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsClientInGame(client) && !IsFakeClient(client) && GetClientTeam(client) != view_as<int>(TFTeam_Spectator))
        {
            players++;
        }
    }
    return players;
}

// People still loading in: connected, not in the game yet. An empty server is
// not let go while somebody is on the way (renowntf/renown#1196).
int CountRenownHeartbeatConnecting()
{
    int connecting;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsClientConnected(client) && !IsClientInGame(client) && !IsFakeClient(client))
        {
            connecting++;
        }
    }
    return connecting;
}

void SyncRenownServerHeartbeat()
{
#if defined _ripext_included_
    char url[256], token[256], serverId[64], publicAddress[128], map[PLATFORM_MAX_PATH];
    if (!GetRenownServerEndpoint("/server-heartbeat", url, sizeof(url), token, sizeof(token), serverId, sizeof(serverId)) || serverId[0] == '\0')
    {
        return;
    }
    GetConVarString(g_CvarPublicAddress, publicAddress, sizeof(publicAddress));
    GetRenownMapName(map, sizeof(map));

    int players = CountRenownHeartbeatPlayers();
    g_HeartbeatPlayers = players;

    char mission[RENOWN_MAX_RUN_MISSION];
    strcopy(mission, sizeof(mission), g_CurrentMission);
    if (!IsMvMMap())
    {
        // Off MvM: the mission aot.smx really runs, or none (#157).
        GetRenownAotHeartbeatMission(mission, sizeof(mission));
    }
    char mode[24];
    strcopy(mode, sizeof(mode), GetModeName());
    char status[16];
    if (players == 0)
    {
        strcopy(status, sizeof(status), "quiet");
    }
    else if (g_RunActive)
    {
        strcopy(status, sizeof(status), "live");
    }
    else
    {
        strcopy(status, sizeof(status), "starting");
    }

    JSONObject payload = new JSONObject();
    payload.SetString("serverId", serverId);
    payload.SetString("label", serverId);
    payload.SetString("map", map);
    payload.SetString("mode", mode);
    payload.SetString("missionId", mission);
    AddRenownAotSide(payload);
    payload.SetInt("players", players);
    payload.SetInt("connecting", CountRenownHeartbeatConnecting());
    payload.SetInt("maxPlayers", GetRenownMaxMercs());
    payload.SetString("status", status);
    payload.SetString("connectAddress", publicAddress);
    payload.SetString("syncedAt", GetIsoTimestamp());
    char playlistId[32];
    // Not on a workshop mission's map: nothing counts there until the next
    // map, so the queue sends nobody (player_mission.inc).
    if (!IsRenownPlayerMissionMap() && GetConfiguredRenownPlaylistId(playlistId, sizeof(playlistId)))
    {
        payload.SetString("playlistId", playlistId);
    }
    if (IsRenownPoolOn())
    {
        if (playlistId[0] == '\0' && IsRenownAotServerType())
        {
            // Attack on Teufort in the pool: the queue may move it (server_pool.inc).
            payload.SetString("serverType", "aot");
        }
        // The player slots it launched with: the API never moves a server to a
        // type that needs more. Only a server that sends them is moved unasked.
        payload.SetInt("slots", MaxClients);
        if (IsRenownModeAdminHeld())
        {
            // An admin's sm_renown_mode holds the mode: never moved unasked (#151).
            payload.SetBool("adminHeld", true);
        }
        // Whether it can run Attack on Teufort: the AOT build and an AOT map.
        payload.SetBool("aotReady", IsRenownAotReady());
        // The playlists this build runs: the API only moves it to a newer one
        // it names (playlist-support.ts).
        char runs[256];
        ListRenownPlaylistIds(runs, sizeof(runs));
        payload.SetString("playlists", runs);
    }
    // The workshop mission a party started here (player_mission.inc).
    AddRenownPlayerMissionReport(payload);
    AddRenownCrewHeld(payload);
    // In a run or not, its wave and the seats the queue may fill (shorthanded.inc).
    AddRenownRunFields(payload);
    AddRenownServerPlace(payload);
    // The plugin and AOT builds, for the staff list of server builds (version.inc).
    AddRenownBuildFields(payload);
    g_HeartbeatSequence++;
    payload.SetInt("sequence", g_HeartbeatSequence);

    HTTPRequest request = NewRenownServerRequest(url, token);
    // The answer knows which heartbeat it answers (queue_run.inc).
    request.Post(payload, OnRenownHeartbeatResponse, g_HeartbeatSequence);
    delete payload;
    NoteRenownHeartbeatSent();
#endif
}

#if defined _ripext_included_
// An API restart the heartbeat met (http.inc), and its quiet retry.
RenownApiOutage g_HeartbeatOutage;
bool g_HeartbeatRetryQueued;

// The next heartbeat sooner than the timer's, so matchmaking sees the
// server again as soon as the API is back. It outlives a map change.
void RetryRenownHeartbeatSoon()
{
    if (g_HeartbeatRetryQueued)
    {
        return;
    }
    g_HeartbeatRetryQueued = true;
    CreateTimer(GetRenownApiRetryDelay(g_HeartbeatOutage), Timer_RenownHeartbeatRetry);
}

public Action Timer_RenownHeartbeatRetry(Handle timer)
{
    g_HeartbeatRetryQueued = false;
    RequestRenownQueueHeartbeat();
    return Plugin_Stop;
}

public void OnRenownHeartbeatResponse(HTTPResponse response, any value)
{
    if (!IsRenownHttpSuccess(response))
    {
        if (NoteRenownApiRestart(g_HeartbeatOutage, response, "heartbeat"))
        {
            RetryRenownHeartbeatSoon();
            return;
        }
        LogError("Renown heartbeat failed with HTTP status %d", response.Status);
        NoteRenownPlayerMissionRefused(view_as<int>(response.Status));
        return;
    }
    NoteRenownApiBack(g_HeartbeatOutage, "heartbeat");
    // Private or public, and who may play here (private_server.inc).
    ApplyRenownServerAccessAnswer(view_as<JSONObject>(response.Data));
    // After the access list, which says who the mission is for.
    ApplyRenownPlayerMissionAnswer(view_as<JSONObject>(response.Data), value);
    // A private server leaves the browser, a public Expedition joins it.
    ApplyRenownExpeditionMode();
    // The admin's live announcements (notifications.inc).
    ApplyRenownNotificationAnnouncements(view_as<JSONObject>(response.Data));
    // The queue's roster here: the last ready-up waits for the mercs on
    // their way (inbound.inc), and a queue run starts the wave by itself
    // once they are in (auto_ready.inc).
    ApplyRenownInboundAnswer(view_as<JSONObject>(response.Data), value);
}
#endif
