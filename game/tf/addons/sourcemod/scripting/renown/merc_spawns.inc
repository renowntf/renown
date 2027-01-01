#if defined _RENOWN_MERC_SPAWNS_INCLUDED
    #endinput
#endif
#define _RENOWN_MERC_SPAWNS_INCLUDED

// Mercs start at random spots and the spawn room is no hiding place (#98), in
// the Expedition runs renown_merc_spawns lists: plain Expeditions and the
// Gauntlet. Included from exp.inc.
//
// TF2 spawns a merc in the spawn room as usual; a moment later, still there,
// they are moved to one of the map's nav places (spawn_spots.inc):
//   - room to stand, inside the world, no spawn room, no trigger_hurt, and on
//     the walk network, so every spot can walk to every other
//   - within renown_merc_spawns_path_max of the bomb path: the map's path
//     tracks, capture zones and control points
//   - away from the robots' spawn points and from living robots, and in
//     sight of neither
// A revive or a respawn at the grave (#88) puts the merc elsewhere first, so
// neither is touched. A class or loadout change at the base stays at the base.
//
// The merc stays at the map's own spawn when no place passes, and on a map
// without a walk network or where the bomb path, the Upgrade Station or the
// resupply is off it.
//
// The spawn room stays open for the Upgrade Station and the resupply. While
// a wave runs a merc has renown_spawn_room_limit seconds in it, more once
// they used the station, then they are moved out. Time outside gives the
// seconds back one for one. Bots are never moved.

#define RENOWN_MERC_SPAWN_SAMPLES 64
// After the respawn at the grave (0.05 s, revives_tick.inc).
#define RENOWN_MERC_SPAWN_DELAY 0.1
#define RENOWN_MERC_ROOM_EVERY 1.0
// This near a spawn point counts as at the base, for one outside any room.
#define RENOWN_MERC_HOME_REACH 64.0
// Points of the bomb path and of the robots' spawn this near another one add
// nothing.
#define RENOWN_MERC_PATH_GAP 512.0
#define RENOWN_MERC_ROBOT_SPAWN_GAP 128.0
#define RENOWN_MERC_POINT_LIMIT 64
// How far a hatch, a station or a locker can be from the area mercs reach it
// from.
#define RENOWN_MERC_ANCHOR_REACH 256.0
#define RENOWN_MERC_HEAD 75.0
#define RENOWN_MERC_MIDDLE 40.0
#define RENOWN_MERC_VIEW_RANGE 2000.0
#define RENOWN_MERC_VIEW_YAWS 8

enum RenownMercSpawnMap
{
    MercSpawnMap_Unread = 0,
    MercSpawnMap_Ok,
    MercSpawnMap_Refused
};

ConVar g_CvarMercSpawns;
ConVar g_CvarMercSpawnCover;
ConVar g_CvarMercSpawnBaseMin;
ConVar g_CvarMercSpawnRobotMin;
ConVar g_CvarMercSpawnPathMax;
ConVar g_CvarSpawnRoomLimit;
ConVar g_CvarSpawnRoomStation;
ConVar g_CvarSpawnRoomWarn;

RenownMercSpawnMap g_MercSpawnMap;
// [x, y, z] rows, read at the map's first merc spawn.
ArrayList g_MercPathPoints;
ArrayList g_MercRobotSpawns;

// The connection a slot last spawned for, whether they died since, and
// whether the last look found them at the base.
int g_MercSpawnUserId[MAXPLAYERS + 1];
bool g_MercDied[MAXPLAYERS + 1];
bool g_MercAtHome[MAXPLAYERS + 1];
// Seconds spent in the spawn room, and whether the station was used.
float g_MercRoomSpent[MAXPLAYERS + 1];
bool g_MercRoomStation[MAXPLAYERS + 1];
float g_MercRoomNextAt;
// Where the living robots stand, read once for each pick.
float g_MercRobots[MAXPLAYERS + 1][3];
int g_MercRobotCount;

void CreateRenownMercSpawnConVars()
{
    g_CvarMercSpawns = CreateConVar("renown_merc_spawns", "expeditions gauntlet", "Expedition runs whose mercs start at random safe spots and get no lasting shelter in the spawn room: any of expeditions, raid, escort, gauntlet, civilian, fort, apart by spaces or commas. Empty: none", FCVAR_NOTIFY);
    g_CvarMercSpawnCover = CreateConVar("renown_merc_spawns_cover", "2.0", "Seconds without damage for a merc who was put at a random spot (0: none)", _, true, 0.0, true, 30.0);
    g_CvarMercSpawnBaseMin = CreateConVar("renown_merc_spawns_base_min", "1200", "Mercs start at least this far from every robot spawn point, in units", _, true, 0.0, true, 20000.0);
    g_CvarMercSpawnRobotMin = CreateConVar("renown_merc_spawns_robot_min", "900", "Mercs start at least this far from every living robot, in units", _, true, 0.0, true, 20000.0);
    g_CvarMercSpawnPathMax = CreateConVar("renown_merc_spawns_path_max", "2500", "Mercs start at most this far from the bomb path, in units (0: anywhere)", _, true, 0.0, true, 65536.0);
    g_CvarSpawnRoomLimit = CreateConVar("renown_spawn_room_limit", "25", "Seconds a merc can stay in the spawn room while a wave runs, in the runs renown_merc_spawns lists (0: no limit)", _, true, 0.0, true, 3600.0);
    g_CvarSpawnRoomStation = CreateConVar("renown_spawn_room_station", "60", "The same limit for a merc who used the Upgrade Station on this visit", _, true, 0.0, true, 3600.0);
    g_CvarSpawnRoomWarn = CreateConVar("renown_spawn_room_warn", "10", "A merc in the spawn room is warned this many seconds before they are moved out", _, true, 1.0, true, 60.0);
}

// Map start: the points are read again and every slot is new.
void ResetRenownMercSpawns()
{
    ResetRenownMercSpawnPoints();
    g_MercRoomNextAt = 0.0;
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        g_MercSpawnUserId[client] = 0;
        g_MercDied[client] = false;
        g_MercAtHome[client] = false;
        ClearRenownMercRoomClock(client);
    }
}

void ResetRenownMercSpawnPoints()
{
    delete g_MercPathPoints;
    delete g_MercRobotSpawns;
    g_MercSpawnMap = MercSpawnMap_Unread;
}

void ClearRenownMercRoomClock(int client)
{
    g_MercRoomSpent[client] = 0.0;
    g_MercRoomStation[client] = false;
}

// This run starts its mercs at random spots (renown_merc_spawns).
bool IsRenownMercSpawnRun()
{
    if (g_CvarMercSpawns == null || !IsRenownMvmRuntime())
    {
        return false;
    }
    char list[128];
    g_CvarMercSpawns.GetString(list, sizeof(list));
    return RenownRandomSpawnsOn(g_Mode == Mode_Expedition, GetRenownRunObjective(), list);
}

// A living merc this file may move. The self-test's stand-ins are left where
// their suites put them; merc_spawns_tests.inc moves its own.
bool IsRenownMercSpawnPlayer(int client)
{
#if defined RENOWN_TESTS
    if (IsRenownTestMerc(client))
    {
        return false;
    }
#endif
    return IsRenownPlayer(client) && !IsFakeClient(client) && IsPlayerAlive(client) && GetClientTeam(client) == RenownMercTeam();
}

// ---- The spawn ----------------------------------------------------------------

// The pure rule: a spawn without a death by a merc who was at the base is a
// class or loadout change there, and stays there.
bool RenownMercSpawnStays(bool died, bool atHome)
{
    return !died && atHome;
}

// Every merc spawn (events_players.inc).
void OnRenownMercSpawnPlaced(int client)
{
    int userId = GetClientUserId(client);
    bool first = g_MercSpawnUserId[client] != userId;
    if (first)
    {
        g_MercSpawnUserId[client] = userId;
        g_MercAtHome[client] = false;
        ClearRenownMercRoomClock(client);
    }
    bool stays = RenownMercSpawnStays(g_MercDied[client], g_MercAtHome[client]);
    g_MercDied[client] = false;
    if (!stays && IsRenownMercSpawnRun())
    {
        CreateTimer(RENOWN_MERC_SPAWN_DELAY, Timer_RenownMercSpawn, userId, TIMER_FLAG_NO_MAPCHANGE);
    }
}

// A real death, not a Dead Ringer's (events_players.inc).
void OnRenownMercSpawnDeath(int client)
{
    g_MercDied[client] = true;
    g_MercAtHome[client] = false;
    ClearRenownMercRoomClock(client);
}

public Action Timer_RenownMercSpawn(Handle timer, any userId)
{
    QueueRenownMercSpawn(userId);
    return Plugin_Stop;
}

// One merc a tick (one_per_tick.inc): a new wave spawns all of them at once.
void StartRenownMercAtRandomSpot(int client)
{
    if (!IsRenownMercSpawnPlayer(client) || !IsRenownMercSpawnRun() || !IsRenownMercHome(client))
    {
        return;
    }
    if (MoveRenownMercToRandomSpot(client))
    {
        float spot[3];
        GetClientAbsOrigin(client, spot);
        LogMessage("Renown merc spawns on %s: a merc started at a random spot, %.0f units from the bomb path", g_CurrentMap, GetRenownNearestPoint(g_MercPathPoints, spot));
        PrintHintText(client, "You start at a random spot\nResupply and upgrades are at your base");
    }
    else if (g_MercSpawnMap == MercSpawnMap_Ok)
    {
        // A refused map was logged once, with the reason.
        LogMessage("Renown merc spawns on %s: a merc started at the map's own spawn, no safe spot was found", g_CurrentMap);
    }
}

// In their team's spawn room, or on one of its spawn points.
bool IsRenownMercHome(int client)
{
    float feet[3];
    GetClientAbsOrigin(client, feet);
    float mins[3] = { -1.0, -1.0, 0.0 };
    float maxs[3] = { 1.0, 1.0, 16.0 };
    int room = -1;
    while ((room = FindEntityByClassname(room, "func_respawnroom")) != -1)
    {
        // A stage map switches off the rooms of its other stages.
        if (GetRenownSpawnPointTeam(room) != RenownMercTeam() || IsRenownRadarDisabled(room, Prop_Data))
        {
            continue;
        }
        Handle trace = TR_ClipRayHullToEntityEx(feet, feet, mins, maxs, MASK_ALL, room);
        bool inside = TR_DidHit(trace);
        delete trace;
        if (inside)
        {
            return true;
        }
    }
    int entity = -1;
    while ((entity = FindEntityByClassname(entity, "info_player_teamspawn")) != -1)
    {
        float origin[3];
        if (GetRenownSpawnPointTeam(entity) == RenownMercTeam() && GetRenownSpawnEntityOrigin(entity, origin)
            && GetVectorDistance(origin, feet) <= RENOWN_MERC_HOME_REACH)
        {
            return true;
        }
    }
    return false;
}

bool MoveRenownMercToRandomSpot(int client)
{
    float spot[3];
    if (!PickRenownMercSpot(client, spot))
    {
        RenownTrace("merc_spawn_kept", "client=%d map=%d", client, g_MercSpawnMap);
        return false;
    }
    PutRenownMercAt(client, spot);
    return true;
}

void PutRenownMercAt(int client, const float spot[3])
{
    float angles[3], still[3];
    angles[1] = GetRenownOpenYaw(spot);
    TeleportEntity(client, spot, angles, still);
    g_MercAtHome[client] = false;
    float cover = g_CvarMercSpawnCover.FloatValue;
    if (cover > 0.0)
    {
        TF2_AddCondition(client, TFCond_UberchargedHidden, cover);
    }
    RenownTrace("merc_spawn", "client=%d pos=%.0f,%.0f,%.0f path=%.0f base=%.0f", client, spot[0], spot[1], spot[2], GetRenownNearestPoint(g_MercPathPoints, spot), GetRenownNearestPoint(g_MercRobotSpawns, spot));
}

// The yaw with the longest view, so nobody starts with their face to a wall.
float GetRenownOpenYaw(const float spot[3])
{
    float eyes[3];
    eyes = spot;
    eyes[2] += RENOWN_MERC_HEAD;
    float best = -1.0;
    float yaw;
    for (int turn = 0; turn < RENOWN_MERC_VIEW_YAWS; turn++)
    {
        float angle = 360.0 / float(RENOWN_MERC_VIEW_YAWS) * float(turn);
        float end[3];
        end[0] = eyes[0] + Cosine(DegToRad(angle)) * RENOWN_MERC_VIEW_RANGE;
        end[1] = eyes[1] + Sine(DegToRad(angle)) * RENOWN_MERC_VIEW_RANGE;
        end[2] = eyes[2];
        TR_TraceRayFilter(eyes, end, MASK_VISIBLE, RayType_EndPoint, RenownWorldOnlyFilter);
        float view = TR_GetFraction();
        if (view > best)
        {
            best = view;
            yaw = angle;
        }
    }
    return yaw;
}

// ---- The spot -----------------------------------------------------------------

// Every place is walked once from a random start; up to
// RENOWN_MERC_SPAWN_SAMPLES of those at the right distances get the traces.
// The first that passes is the spot.
bool PickRenownMercSpot(int client, float spot[3])
{
    if (!ReadRenownMercSpawnMap())
    {
        return false;
    }
    ArrayList places = GetRenownNavPlaces();
    int count = places.Length;
    float scale = GetEntPropFloat(client, Prop_Send, "m_flModelScale");
    int step = GetRenownPlaceStep(count);
    int index = GetRandomInt(0, count - 1);
    int checked;
    ReadRenownMercSpawnRobots();
    for (int visit = 0; visit < count && checked < RENOWN_MERC_SPAWN_SAMPLES; visit++)
    {
        float point[3];
        GetRenownNavPlace(places, index, point);
        float width = view_as<float>(places.Get(index, 3));
        index = (index + step) % count;
        if (width < RENOWN_SPOT_HULL_WIDTH * scale || !IsRenownMercSpotInRange(point))
        {
            continue;
        }
        checked++;
        if (FindRenownSpotAt(point, spot, client, scale) && !IsRenownMercSpotSeen(spot) && IsRenownNavSpotOpen(spot))
        {
            return true;
        }
    }
    return false;
}

// The walk asks for the distance to every robot at every place.
void ReadRenownMercSpawnRobots()
{
    g_MercRobotCount = 0;
    for (int robot = 1; robot <= MaxClients; robot++)
    {
        if (IsRenownMercSpawnRobot(robot))
        {
            GetClientAbsOrigin(robot, g_MercRobots[g_MercRobotCount++]);
        }
    }
}

// The distance rules, after ReadRenownMercSpawnRobots: near the bomb path, far from robots and their spawn.
bool IsRenownMercSpotInRange(const float point[3])
{
    float path = GetRenownNearestPoint(g_MercPathPoints, point);
    float most = g_CvarMercSpawnPathMax.FloatValue;
    if (most > 0.0 && path > most)
    {
        return false;
    }
    float base = GetRenownNearestPoint(g_MercRobotSpawns, point);
    if (base >= 0.0 && base < g_CvarMercSpawnBaseMin.FloatValue)
    {
        return false;
    }
    float robotMin = g_CvarMercSpawnRobotMin.FloatValue;
    for (int robot = 0; robot < g_MercRobotCount; robot++)
    {
        if (GetVectorDistance(g_MercRobots[robot], point) < robotMin)
        {
            return false;
        }
    }
    return true;
}

bool IsRenownMercSpawnRobot(int client)
{
    return IsClientInGame(client) && IsPlayerAlive(client) && GetClientTeam(client) == RenownRobotTeam();
}

// A robot at any of its spawn points, or a living one, sees the merc's head
// or middle.
bool IsRenownMercSpotSeen(const float spot[3])
{
    for (int index = 0; index < g_MercRobotSpawns.Length; index++)
    {
        float eyes[3];
        g_MercRobotSpawns.GetArray(index, eyes, 3);
        eyes[2] += RENOWN_MERC_HEAD;
        if (IsRenownMercSeenFrom(eyes, spot))
        {
            return true;
        }
    }
    for (int robot = 1; robot <= MaxClients; robot++)
    {
        if (!IsRenownMercSpawnRobot(robot))
        {
            continue;
        }
        float eyes[3];
        GetClientEyePosition(robot, eyes);
        if (IsRenownMercSeenFrom(eyes, spot))
        {
            return true;
        }
    }
    return false;
}

bool IsRenownMercSeenFrom(const float eyes[3], const float spot[3])
{
    float heights[2] = { RENOWN_MERC_HEAD, RENOWN_MERC_MIDDLE };
    for (int part = 0; part < sizeof(heights); part++)
    {
        float target[3];
        target = spot;
        target[2] += heights[part];
        if (GetVectorDistance(eyes, target) > RENOWN_EXP_SIGHT_RANGE)
        {
            continue;
        }
        TR_TraceRayFilter(eyes, target, MASK_VISIBLE, RayType_EndPoint, RenownWorldOnlyFilter);
        if (!TR_DidHit())
        {
            return true;
        }
    }
    return false;
}

#include "renown/merc_spawns_map.inc"
#include "renown/merc_spawns_room.inc"
