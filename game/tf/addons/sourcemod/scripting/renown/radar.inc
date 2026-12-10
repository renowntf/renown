#if defined _RENOWN_RADAR_INCLUDED
    #endinput
#endif
#define _RENOWN_RADAR_INCLUDED

// The live radar for the website (game-data live-radar.ts): where the mercs
// stand, for the map from above on the live board. Included from live.inc.
//
// It costs nothing while nobody looks. The answer to the live report says
// whether somebody follows this match on the website; only then does the
// timer (g_RadarTimer, every second) look at the mercs, and it sends where they all
// stand only when one of them moved a few steps, turned, died, came back,
// changed class, joined or left. One report is on its way at a time.

// A merc counts as moved after this many Hammer units (a merc is 48 wide).
#define RENOWN_RADAR_MOVE 48.0
// And as turned after this many degrees.
#define RENOWN_RADAR_TURN 30.0
// A report with no answer after this long no longer holds the next one back.
#define RENOWN_RADAR_STUCK_SECONDS 10

bool g_RadarWatched;
bool g_RadarBusy;
int g_RadarBusyAt;

// What the last report said about each slot. A user ID of 0: nothing.
int g_RadarSentUserId[MAXPLAYERS + 1];
float g_RadarSentX[MAXPLAYERS + 1];
float g_RadarSentY[MAXPLAYERS + 1];
float g_RadarSentYaw[MAXPLAYERS + 1];
int g_RadarSentState[MAXPLAYERS + 1];

public Action Timer_RenownRadar(Handle timer)
{
    SendRenownRadarIfChanged();
    return Plugin_Continue;
}

// The next report has every merc, moved or not.
void ForgetRenownRadarSent()
{
    for (int client = 0; client <= MaxClients; client++)
    {
        g_RadarSentUserId[client] = 0;
    }
}

// Whether somebody follows the match, from an API answer.
void SetRenownRadarWatched(bool watched)
{
    if (watched && !g_RadarWatched)
    {
        // A new watcher gets the whole squad at once.
        ForgetRenownRadarSent();
    }
    g_RadarWatched = watched;
}

// The class and whether the merc is alive, as one number.
int GetRenownRadarState(int client)
{
    return view_as<int>(TF2_GetPlayerClass(client)) * 2 + (IsPlayerAlive(client) ? 1 : 0);
}

// The way a merc looks, in degrees from -180 to 180.
float GetRenownRadarYaw(int client)
{
    float angles[3];
    GetClientEyeAngles(client, angles);
    float yaw = angles[1];
    while (yaw > 180.0) yaw -= 360.0;
    while (yaw < -180.0) yaw += 360.0;
    return yaw;
}

// True when a merc is not where the last report put them.
bool HasRenownRadarChanged(int client)
{
    if (g_RadarSentUserId[client] != GetClientUserId(client) || g_RadarSentState[client] != GetRenownRadarState(client))
    {
        return true;
    }
    // A dead merc's camera moves; the radar keeps where they fell.
    if (!IsPlayerAlive(client))
    {
        return false;
    }
    float origin[3];
    GetClientAbsOrigin(client, origin);
    float dx = origin[0] - g_RadarSentX[client];
    float dy = origin[1] - g_RadarSentY[client];
    if (dx * dx + dy * dy >= RENOWN_RADAR_MOVE * RENOWN_RADAR_MOVE)
    {
        return true;
    }
    float turn = FloatAbs(GetRenownRadarYaw(client) - g_RadarSentYaw[client]);
    if (turn > 180.0)
    {
        turn = 360.0 - turn;
    }
    return turn >= RENOWN_RADAR_TURN;
}

void SendRenownRadarIfChanged()
{
#if defined _ripext_included_
    if (!g_RadarWatched)
    {
        return;
    }
    int now = GetTime();
    if (g_RadarBusy && now - g_RadarBusyAt < RENOWN_RADAR_STUCK_SECONDS)
    {
        return;
    }
    bool changed = false;
    for (int client = 1; client <= MaxClients && !changed; client++)
    {
        changed = IsRenownLiveMerc(client) ? HasRenownRadarChanged(client) : g_RadarSentUserId[client] != 0;
    }
    if (!changed)
    {
        return;
    }
    char url[256], token[256], serverId[64], map[PLATFORM_MAX_PATH];
    if (!GetRenownServerEndpoint("/server-live/radar", url, sizeof(url), token, sizeof(token), serverId, sizeof(serverId)) || serverId[0] == '\0')
    {
        return;
    }
    GetRenownMapName(map, sizeof(map));

    JSONArray players = new JSONArray();
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsRenownLiveMerc(client))
        {
            g_RadarSentUserId[client] = 0;
            continue;
        }
        bool alive = IsPlayerAlive(client);
        // A dead merc stays where the last report put them.
        bool known = g_RadarSentUserId[client] == GetClientUserId(client);
        if (alive || !known)
        {
            float origin[3];
            GetClientAbsOrigin(client, origin);
            g_RadarSentX[client] = origin[0];
            g_RadarSentY[client] = origin[1];
            g_RadarSentYaw[client] = GetRenownRadarYaw(client);
        }
        g_RadarSentUserId[client] = GetClientUserId(client);
        g_RadarSentState[client] = GetRenownRadarState(client);

        JSONObject player = new JSONObject();
        player.SetInt("uid", g_RadarSentUserId[client]);
        player.SetBool("alive", alive);
        char classId[16];
        if (GetRenownClassId(client, classId, sizeof(classId)))
        {
            player.SetString("classId", classId);
        }
        player.SetInt("x", RoundToNearest(g_RadarSentX[client]));
        player.SetInt("y", RoundToNearest(g_RadarSentY[client]));
        player.SetInt("yaw", RoundToNearest(g_RadarSentYaw[client]));
        players.Push(player);
        delete player;
    }

    JSONObject payload = new JSONObject();
    payload.SetString("serverId", serverId);
    payload.SetString("map", map);
    payload.Set("players", players);
    delete players;

    g_RadarBusy = true;
    g_RadarBusyAt = now;
    HTTPRequest request = NewRenownServerRequest(url, token);
    request.ConnectTimeout = 5;
    request.Timeout = 5;
    request.Post(payload, OnRenownRadarResponse, 0);
    delete payload;
#endif
}

#if defined _ripext_included_
// A true `key` in a JSON answer of the API.
bool ReadRenownRadarFlag(HTTPResponse response, const char[] key)
{
    char contentType[64];
    if (response.Data == null || !IsRenownJsonContent(response, contentType, sizeof(contentType)))
    {
        return false;
    }
    return GetRenownJsonBool(view_as<JSONObject>(response.Data), key);
}

public void OnRenownRadarResponse(HTTPResponse response, any value)
{
    g_RadarBusy = false;
    if (!IsRenownHttpSuccess(response))
    {
        // Quiet until the next live report says somebody watches; then the
        // whole squad goes again.
        g_RadarWatched = false;
        ForgetRenownRadarSent();
        return;
    }
    SetRenownRadarWatched(ReadRenownRadarFlag(response, "watched"));
}
#endif
