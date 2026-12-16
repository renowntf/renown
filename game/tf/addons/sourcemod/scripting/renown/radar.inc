#if defined _RENOWN_RADAR_INCLUDED
    #endinput
#endif
#define _RENOWN_RADAR_INCLUDED

// The live radar for the website (game-data live-radar.ts): where the mercs
// stand, for the map from above on the live board and the public watch page.
// Included from live.inc.
//
// It costs nothing while nobody looks. The answer to the live report says
// whether somebody follows this match on the website; only then does the
// timer (g_RadarTimer, twice a second) look at the match, and it sends where
// everything stands only when something changed: a merc or robot moved a few
// steps, turned, died, came back, changed class, lost or won health
// (radar_health.inc), joined or left; a Tank moved or lost health; the bomb
// moved or changed hands; the wave changed. One report is on its way at a
// time.
//
// On a Mann vs. Machine map the report also has the robots alive (BLU bots,
// giants flagged, each with the icon the wave bar draws for it), the Tanks
// with their health, the bomb and, once after each new watcher and each map,
// the bomb hatch. Positions only: everything here is read from entity
// properties, nothing is hooked and nothing is shown to the players in the
// game. An Attack on Teufort map shows its own objective instead of the bomb
// (radar_objective.inc); Renown's modes add their goals (radar_goals.inc).

// A merc counts as moved after this many Hammer units (a merc is 48 wide).
#define RENOWN_RADAR_MOVE 48.0
// And as turned after this many degrees.
#define RENOWN_RADAR_TURN 30.0
// A report with no answer after this long no longer holds the next one back.
#define RENOWN_RADAR_STUCK_SECONDS 10
// The most Tanks and robots one report carries (the API takes as many).
#define RENOWN_RADAR_MAX_TANKS 16
#define RENOWN_RADAR_MAX_ROBOTS 100
// A Tank's health counts as changed after this many thousandths.
#define RENOWN_RADAR_TANK_STEP 20
// A robot's icon name with its end (the API takes 47 characters).
#define RENOWN_RADAR_ICON_LENGTH 48

// What a client is on the radar.
#define RENOWN_RADAR_NONE 0
#define RENOWN_RADAR_MERC 1
#define RENOWN_RADAR_ROBOT 2

bool g_RadarWatched;
bool g_RadarBusy;
int g_RadarBusyAt;

// What the last report said about each slot. A user ID of 0: nothing.
int g_RadarSentUserId[MAXPLAYERS + 1];
float g_RadarSentX[MAXPLAYERS + 1];
float g_RadarSentY[MAXPLAYERS + 1];
float g_RadarSentYaw[MAXPLAYERS + 1];
int g_RadarSentState[MAXPLAYERS + 1];

// What it said about the rest. -1: not sent yet.
int g_RadarSentTankCount = -1;
int g_RadarSentTankRef[RENOWN_RADAR_MAX_TANKS];
float g_RadarSentTankX[RENOWN_RADAR_MAX_TANKS];
float g_RadarSentTankY[RENOWN_RADAR_MAX_TANKS];
int g_RadarSentTankHealth[RENOWN_RADAR_MAX_TANKS];
// -1 not sent, 0 no bomb, 1 a bomb.
int g_RadarSentBomb = -1;
int g_RadarSentBombCarrier;
float g_RadarSentBombX;
float g_RadarSentBombY;
int g_RadarSentWave = -1;
bool g_RadarHatchSent;

public Action Timer_RenownRadar(Handle timer)
{
    SendRenownRadarIfChanged();
    // A ready or a start timer sends the live report (live_ready.inc).
    LookRenownLiveReady();
    return Plugin_Continue;
}

// The next report has everything, moved or not, and the hatch again.
void ForgetRenownRadarSent()
{
    for (int client = 0; client <= MaxClients; client++)
    {
        g_RadarSentUserId[client] = 0;
    }
    g_RadarSentTankCount = -1;
    g_RadarSentBomb = -1;
    g_RadarSentWave = -1;
    g_RadarHatchSent = false;
    ForgetRenownRadarObjectiveSent();
}

// A new map: its hatch and its entities are new.
void RenownRadarMapStart()
{
    ForgetRenownRadarSent();
    g_RadarBusy = false;
}

// Whether somebody follows the match, from an API answer.
void SetRenownRadarWatched(bool watched)
{
    if (watched && !g_RadarWatched)
    {
        // A new watcher gets the whole match at once.
        ForgetRenownRadarSent();
    }
    g_RadarWatched = watched;
}

// ---------------------------------------------------------------- rules
// Pure, so the test build checks them (radar_tests.inc).

// A health as thousandths of the most, from 0 to 1000.
int RenownRadarPermille(int health, int maxHealth)
{
    if (health <= 0)
    {
        return 0;
    }
    if (maxHealth <= 0 || health >= maxHealth)
    {
        return 1000;
    }
    int permille = RoundToFloor(float(health) * 1000.0 / float(maxHealth));
    return permille < 0 ? 0 : permille;
}

// How far apart two ways of looking are, in degrees from 0 to 180.
float RenownRadarTurn(float from, float to)
{
    float turn = FloatAbs(to - from);
    while (turn > 360.0)
    {
        turn -= 360.0;
    }
    return turn > 180.0 ? 360.0 - turn : turn;
}

// Whether a spot is a few steps from where the last report put it.
bool HasRenownRadarMoved(float sentX, float sentY, float x, float y)
{
    float dx = x - sentX;
    float dy = y - sentY;
    return dx * dx + dy * dy >= RENOWN_RADAR_MOVE * RENOWN_RADAR_MOVE;
}

// The team's word on the website, or false for a team that does not play.
bool GetRenownRadarTeamName(int team, char[] name, int maxlen)
{
    if (team == view_as<int>(TFTeam_Red))
    {
        strcopy(name, maxlen, "red");
        return true;
    }
    if (team == view_as<int>(TFTeam_Blue))
    {
        strcopy(name, maxlen, "blu");
        return true;
    }
    name[0] = '\0';
    return false;
}

// The class, team and whether a merc is alive, or the class and whether a
// robot is a giant, as one number. A merc and a robot never share one.
int RenownRadarState(int kind, int team, int classIndex, bool flag)
{
    if (kind == RENOWN_RADAR_ROBOT)
    {
        return 1000 + classIndex * 2 + (flag ? 1 : 0);
    }
    return team * 20 + classIndex * 2 + (flag ? 1 : 0);
}

// Whether a Tank changed enough for a report.
bool HasRenownRadarTankChanged(int sentHealth, int health, float sentX, float sentY, float x, float y)
{
    int step = health - sentHealth;
    if (step < 0)
    {
        step = -step;
    }
    return step >= RENOWN_RADAR_TANK_STEP || (health == 0) != (sentHealth == 0) || HasRenownRadarMoved(sentX, sentY, x, y);
}

#include "renown/radar_health.inc"

// ---------------------------------------------------------------- reading

// A robot: a bot of the Mann vs. Machine horde (BLU), alive. In Invasion the
// players are the robots on BLU and count as mercs instead.
bool IsRenownRadarRobot(int client, bool mvm)
{
    return mvm && client >= 1 && client <= MaxClients && IsClientInGame(client) && IsFakeClient(client) && !IsClientSourceTV(client) && !IsClientReplay(client) && GetClientTeam(client) == view_as<int>(TFTeam_Blue) && RenownMercTeam() != view_as<int>(TFTeam_Blue) && IsPlayerAlive(client);
}

int GetRenownRadarKind(int client, bool mvm)
{
    if (IsRenownLiveMerc(client) && !IsRenownRadarGoalClient(client))
    {
        return RENOWN_RADAR_MERC;
    }
    return IsRenownRadarRobot(client, mvm) ? RENOWN_RADAR_ROBOT : RENOWN_RADAR_NONE;
}

bool IsRenownRadarGiant(int client)
{
    return HasEntProp(client, Prop_Send, "m_bIsMiniBoss") && GetEntProp(client, Prop_Send, "m_bIsMiniBoss") != 0;
}

// The icon the wave bar draws for a robot, such as "heavy_gru": the
// ClassIcon of its popfile, which the site draws on the robot's marker.
// Read only (writing it stops the server). False: the robot has none.
bool GetRenownRadarIcon(int client, char[] icon, int size)
{
    icon[0] = '\0';
    if (!HasEntProp(client, Prop_Send, "m_iszClassIcon"))
    {
        return false;
    }
    GetEntPropString(client, Prop_Send, "m_iszClassIcon", icon, size);
    CleanRenownRobotIcon(icon);
    return icon[0] != '\0';
}

int GetRenownRadarState(int client, int kind)
{
    int classIndex = view_as<int>(TF2_GetPlayerClass(client));
    bool flag = kind == RENOWN_RADAR_ROBOT ? IsRenownRadarGiant(client) : IsPlayerAlive(client);
    return RenownRadarState(kind, GetClientTeam(client), classIndex, flag);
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

// True when a merc or robot is not where the last report put them.
bool HasRenownRadarChanged(int client, int kind)
{
    if (g_RadarSentUserId[client] != GetClientUserId(client) || g_RadarSentState[client] != GetRenownRadarState(client, kind))
    {
        return true;
    }
    // A dead merc's camera moves; the radar keeps where they fell.
    if (!IsPlayerAlive(client))
    {
        return false;
    }
    if (HasRenownRadarHealthChanged(g_RadarSentHealth[client], GetRenownRadarHealth(client), GetRenownRadarMaxHealth(client)))
    {
        return true;
    }
    float origin[3];
    GetClientAbsOrigin(client, origin);
    if (HasRenownRadarMoved(g_RadarSentX[client], g_RadarSentY[client], origin[0], origin[1]))
    {
        return true;
    }
    return RenownRadarTurn(g_RadarSentYaw[client], GetRenownRadarYaw(client)) >= RENOWN_RADAR_TURN;
}

#include "renown/radar_mvm.inc"
#include "renown/radar_objective.inc"

// ---------------------------------------------------------------- sending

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
    bool mvm = IsRenownMvmRuntime();
    bool changed = false;
    for (int client = 1; client <= MaxClients && !changed; client++)
    {
        int kind = GetRenownRadarKind(client, mvm);
        changed = kind != RENOWN_RADAR_NONE ? HasRenownRadarChanged(client, kind) : g_RadarSentUserId[client] != 0;
    }
    int wave = GetRenownLiveWave(mvm);
    changed = changed || wave != g_RadarSentWave;

    int tankRefs[RENOWN_RADAR_MAX_TANKS], tankHealths[RENOWN_RADAR_MAX_TANKS];
    float tankXs[RENOWN_RADAR_MAX_TANKS], tankYs[RENOWN_RADAR_MAX_TANKS];
    int tanks = mvm ? ReadRenownRadarTanks(tankRefs, tankXs, tankYs, tankHealths) : 0;
    changed = changed || (mvm && HaveRenownRadarTanksChanged(tanks, tankRefs, tankXs, tankYs, tankHealths));

    int bombCarrier = 0;
    float bombX = 0.0, bombY = 0.0;
    bool bomb = mvm && ReadRenownRadarBomb(bombCarrier, bombX, bombY);
    changed = changed || (mvm && HasRenownRadarBombChanged(bomb, bombCarrier, bombX, bombY));

    // The hatch does not move: it goes once per watcher and map.
    bool hatchDue = mvm && !g_RadarHatchSent;
    changed = changed || hatchDue || HasRenownRadarObjectiveChanged();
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
    JSONArray robots = mvm ? new JSONArray() : null;
    int robotCount = 0;
    char classId[16], team[8], icon[RENOWN_RADAR_ICON_LENGTH];
    for (int client = 1; client <= MaxClients; client++)
    {
        int kind = GetRenownRadarKind(client, mvm);
        if (kind == RENOWN_RADAR_NONE || (kind == RENOWN_RADAR_ROBOT && robotCount >= RENOWN_RADAR_MAX_ROBOTS))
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
        g_RadarSentState[client] = GetRenownRadarState(client, kind);

        JSONObject entry = new JSONObject();
        entry.SetInt("uid", g_RadarSentUserId[client]);
        if (GetRenownClassId(client, classId, sizeof(classId)))
        {
            entry.SetString("classId", classId);
        }
        entry.SetInt("x", RoundToNearest(g_RadarSentX[client]));
        entry.SetInt("y", RoundToNearest(g_RadarSentY[client]));
        entry.SetInt("yaw", RoundToNearest(g_RadarSentYaw[client]));
        // Health goes only with its most: the site draws a bar from both.
        int maxHealth = GetRenownRadarMaxHealth(client);
        g_RadarSentHealth[client] = GetRenownRadarHealth(client);
        if (maxHealth > 0)
        {
            entry.SetInt("health", g_RadarSentHealth[client]);
            entry.SetInt("maxHealth", maxHealth);
        }
        if (kind == RENOWN_RADAR_ROBOT)
        {
            entry.SetBool("giant", IsRenownRadarGiant(client));
            if (GetRenownRadarIcon(client, icon, sizeof(icon)))
            {
                entry.SetString("icon", icon);
            }
            robots.Push(entry);
            robotCount++;
        }
        else
        {
            entry.SetBool("alive", alive);
            if (GetRenownRadarTeamName(GetClientTeam(client), team, sizeof(team)))
            {
                entry.SetString("team", team);
            }
            if (IsFakeClient(client))
            {
                entry.SetBool("bot", true);
            }
            players.Push(entry);
        }
        delete entry;
    }

    JSONObject payload = new JSONObject();
    payload.SetString("serverId", serverId);
    payload.SetString("map", map);
    payload.Set("players", players);
    delete players;
    payload.SetInt("wave", wave);
    g_RadarSentWave = wave;
    if (mvm)
    {
        payload.Set("robots", robots);
        delete robots;

        JSONArray tankList = new JSONArray();
        for (int index = 0; index < tanks; index++)
        {
            JSONObject tank = new JSONObject();
            int entity = EntRefToEntIndex(tankRefs[index]);
            tank.SetInt("id", entity > 0 ? entity : 0);
            tank.SetInt("health", tankHealths[index]);
            tank.SetInt("x", RoundToNearest(tankXs[index]));
            tank.SetInt("y", RoundToNearest(tankYs[index]));
            tankList.Push(tank);
            delete tank;
            g_RadarSentTankRef[index] = tankRefs[index];
            g_RadarSentTankX[index] = tankXs[index];
            g_RadarSentTankY[index] = tankYs[index];
            g_RadarSentTankHealth[index] = tankHealths[index];
        }
        g_RadarSentTankCount = tanks;
        payload.Set("tanks", tankList);
        delete tankList;

        g_RadarSentBomb = bomb ? 1 : 0;
        if (bomb)
        {
            JSONObject bombEntry = new JSONObject();
            if (bombCarrier > 0)
            {
                bombEntry.SetInt("carrier", bombCarrier);
            }
            bombEntry.SetInt("x", RoundToNearest(bombX));
            bombEntry.SetInt("y", RoundToNearest(bombY));
            payload.Set("bomb", bombEntry);
            delete bombEntry;
            g_RadarSentBombCarrier = bombCarrier;
            g_RadarSentBombX = bombX;
            g_RadarSentBombY = bombY;
        }

        float hatchX, hatchY;
        if (hatchDue && ReadRenownRadarHatch(hatchX, hatchY))
        {
            JSONObject hatch = new JSONObject();
            hatch.SetInt("x", RoundToNearest(hatchX));
            hatch.SetInt("y", RoundToNearest(hatchY));
            payload.Set("hatch", hatch);
            delete hatch;
        }
        g_RadarHatchSent = true;
    }

    AddRenownRadarObjective(payload);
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
        // whole match goes again.
        g_RadarWatched = false;
        ForgetRenownRadarSent();
        return;
    }
    SetRenownRadarWatched(ReadRenownRadarFlag(response, "watched"));
}
#endif

#include "renown/radar_tests.inc"
