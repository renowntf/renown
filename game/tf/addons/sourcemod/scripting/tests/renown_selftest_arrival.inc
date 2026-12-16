#if defined _RENOWN_SELFTEST_ARRIVAL_INCLUDED
    #endinput
#endif
#define _RENOWN_SELFTEST_ARRIVAL_INCLUDED

// AOT self-test: where Renown puts a robot it moves. Renown moves a robot
// only in an Expedition (renown/exp_spawns.inc), 0.05 s after its spawn. In a
// Mission and on an Attack on Teufort map the robot stays where the mission
// spawned it: robots thrown all over pl_upward was a player report
// (13 Dec 2026). Two checks per wave:
//   - outside Expeditions no robot was moved. TF2 itself moves one kind: an
//     Engineer of an MvM mission teleports from its spawn to its nest
//     (TeleportToHint, 0.1 s after it spawns): on cp_foundry the check failed
//     in just the waves with an Engineer (#169). An Engineer that lands on a
//     bot_hint_engineer_nest is TF2's move and is counted apart;
//   - in an Expedition every robot that was moved was put on the map's walk
//     network (renown/nav_network.inc). A robot put on a pocket, an island or
//     no nav area at all cannot walk out: on cp_foundry such robots could not
//     be hurt and wave 1 never ended (12 Dec 2026).
// Robots in a spawn room are AOT's (its forward spawns, stuck.inc) and are
// left out. Included from renown_aot_selftest.sp.

#include "renown/nav_network.inc"

// Each robot is looked at every 0.1 s from its spawn, ARRIVAL_WATCH_TICKS
// times. One that is further than ARRIVAL_MOVED from the last look was put
// there: no robot runs that far in 0.1 s. The distance from its spawn does not
// tell: a charging Demoknight or a fast giant Scout runs more than 400 units in
// 0.8 s (cp_foundry and koth_viaduct, 16 Dec 2026). The look runs in the same frame as Renown's move, so
// a moved robot is judged at the ground under the spot it was put on (it can
// be put a little above the ground). Where it goes after that is its own path:
// a scout put at the edge of the mesh runs past the edge before it lands.
#define ARRIVAL_MOVED 400.0
#define ARRIVAL_WATCH_TICKS 8
#define ARRIVAL_GROUND_DROP 256.0
// TF2 puts the Engineer 10 units above its nest; the look comes up to 0.1 s later.
#define ARRIVAL_NEST_NEAR 96.0

ArrayList g_NavNet;
int g_NavNetOpen;
int g_NavNetAreas;
int g_ArrivalMoved;
int g_ArrivalOff;
int g_ArrivalNests;
char g_ArrivalOffAt[400];
// Outside Expeditions: the first robots that were moved, from and to.
char g_ArrivalMovedAt[400];
float g_BirthPos[MAXPLAYERS + 1][3];
float g_ArrivalLast[MAXPLAYERS + 1][3];

// Map start: the walk network of the map's own nav file.
void LoadArrivalNetwork()
{
    delete g_NavNet;
    g_NavNetOpen = 0;
    g_NavNetAreas = 0;
    ArrayList areas;
    ArrayList links;
    char reason[192];
    if (!LoadNavFileAreas(g_Map, areas, links, reason, sizeof(reason)))
    {
        Info("%s robot-arrival not checked: %s", g_Map, reason);
        return;
    }
    g_NavNet = BuildRenownNavNetwork(areas, links, g_NavNetOpen);
    g_NavNetAreas = areas.Length;
    delete areas;
    delete links;
    Info("%s walk network: %d of %d nav areas", g_Map, g_NavNetOpen, g_NavNetAreas);
}

void ResetArrival()
{
    g_ArrivalMoved = 0;
    g_ArrivalOff = 0;
    g_ArrivalNests = 0;
    g_ArrivalOffAt[0] = '\0';
    g_ArrivalMovedAt[0] = '\0';
}

// A robot spawned: where the game put it.
void NoteRobotBirth(int client)
{
    GetClientAbsOrigin(client, g_BirthPos[client]);
    g_ArrivalLast[client] = g_BirthPos[client];
    CreateTimer(0.1, Timer_WatchArrival, GetClientUserId(client) << 6, TIMER_FLAG_NO_MAPCHANGE);
}

// data: the robot's userid, then 5 bits of ticks.
public Action Timer_WatchArrival(Handle timer, int data)
{
    int client = GetClientOfUserId(data >> 6);
    int ticks = (data & 31) + 1;
    if (g_NavNet == null || client <= 0 || !IsClientInGame(client) || !IsPlayerAlive(client) || GetClientTeam(client) != 3 || g_State != State_Wave)
    {
        return Plugin_Stop;
    }
    float pos[3];
    GetClientAbsOrigin(client, pos);
    if (GetVectorDistance(pos, g_ArrivalLast[client]) < ARRIVAL_MOVED || IsInRespawnRoom(client))
    {
        g_ArrivalLast[client] = pos;
        if (ticks < ARRIVAL_WATCH_TICKS)
        {
            CreateTimer(0.1, Timer_WatchArrival, (data & ~31) | ticks, TIMER_FLAG_NO_MAPCHANGE);
        }
        return Plugin_Stop;
    }
    if (!StrEqual(g_EntryMode, "expedition"))
    {
        if (IsAtEngineerNest(client, pos))
        {
            g_ArrivalNests++;
        }
        else
        {
            NoteRobotMoved(client, pos, ticks);
        }
        return Plugin_Stop;
    }
    g_ArrivalMoved++;
    GetArrivalGround(client, pos);
    int area = FindRenownNavNetworkArea(g_NavNet, pos);
    if (area != -1 && g_NavNet.Get(area, NavNet_Open) != 0)
    {
        return Plugin_Stop;
    }
    g_ArrivalOff++;
    if (g_ArrivalOff <= 3)
    {
        char part[32] = "no nav area";
        if (area != -1)
        {
            FormatEx(part, sizeof(part), "a part of %d nav areas", g_NavNet.Get(area, NavNet_PartSize));
        }
        char where[128];
        FormatEx(where, sizeof(where), "%s%.0f %.0f %.0f (%s; spawned at %.0f %.0f %.0f)", g_ArrivalOffAt[0] != '\0' ? "; " : "",
            pos[0], pos[1], pos[2], part, g_BirthPos[client][0], g_BirthPos[client][1], g_BirthPos[client][2]);
        StrCat(g_ArrivalOffAt, sizeof(g_ArrivalOffAt), where);
    }
    return Plugin_Stop;
}

// An Engineer on one of the map's Engineer nests.
bool IsAtEngineerNest(int client, const float pos[3])
{
    if (TF2_GetPlayerClass(client) != TFClass_Engineer)
    {
        return false;
    }
    int nest = -1;
    while ((nest = FindEntityByClassname(nest, "bot_hint_engineer_nest")) != -1)
    {
        float at[3];
        GetEntPropVector(nest, Prop_Data, "m_vecAbsOrigin", at);
        if (GetVectorDistance(at, pos) <= ARRIVAL_NEST_NEAR)
        {
            return true;
        }
    }
    return false;
}

void NoteRobotMoved(int client, const float pos[3], int ticks)
{
    g_ArrivalMoved++;
    if (g_ArrivalMoved > 3)
    {
        return;
    }
    char where[128];
    FormatEx(where, sizeof(where), "%s%N from %.0f %.0f %.0f to %.0f %.0f %.0f within %.1f s", g_ArrivalMovedAt[0] != '\0' ? "; " : "", client,
        g_ArrivalLast[client][0], g_ArrivalLast[client][1], g_ArrivalLast[client][2], pos[0], pos[1], pos[2], float(ticks) * 0.1);
    StrCat(g_ArrivalMovedAt, sizeof(g_ArrivalMovedAt), where);
}

// The ground under a spot, at most ARRIVAL_GROUND_DROP down; the spot itself
// when there is none.
void GetArrivalGround(int client, float pos[3])
{
    float start[3];
    float end[3];
    start = pos;
    start[2] += 2.0;
    end = pos;
    end[2] -= ARRIVAL_GROUND_DROP;
    TR_TraceRayFilter(start, end, MASK_PLAYERSOLID, RayType_EndPoint, ArrivalGroundFilter, client);
    if (TR_DidHit())
    {
        TR_GetEndPosition(pos);
    }
}

// Players are not ground.
public bool ArrivalGroundFilter(int entity, int contentsMask, any client)
{
    return entity > MaxClients;
}

// The robot touches a spawn room of any team.
bool IsInRespawnRoom(int client)
{
    float origin[3];
    float mins[3];
    float maxs[3];
    GetClientAbsOrigin(client, origin);
    GetClientMins(client, mins);
    GetClientMaxs(client, maxs);
    int room = -1;
    while ((room = FindEntityByClassname(room, "func_respawnroom")) != -1)
    {
        TR_ClipRayHullToEntity(origin, origin, mins, maxs, MASK_ALL, room);
        if (TR_StartSolid() || TR_DidHit())
        {
            return true;
        }
    }
    return false;
}

// Wave end (cleared, lost or given up).
void ArrivalResult()
{
    if (g_NavNet == null)
    {
        return;
    }
    char check[48];
    FormatEx(check, sizeof(check), "%s robot-arrival", g_WaveCheck);
    if (!StrEqual(g_EntryMode, "expedition"))
    {
        if (g_ArrivalMoved > 0)
        {
            Result("FAIL", check, "%d robots were moved after their spawn; Renown moves robots only in an Expedition: %s", g_ArrivalMoved, g_ArrivalMovedAt);
        }
        else
        {
            Result("PASS", check, "no robot was moved after its spawn (%d Engineers went to their nest, TF2's own teleport)", g_ArrivalNests);
        }
        return;
    }
    if (g_ArrivalOff > 0)
    {
        Result("FAIL", check, "%d of %d robots moved after their spawn were put off the walk network (%d of %d nav areas), where they cannot walk out: %s",
            g_ArrivalOff, g_ArrivalMoved, g_NavNetOpen, g_NavNetAreas, g_ArrivalOffAt);
    }
    else
    {
        Result("PASS", check, "%d robots moved after their spawn, all on the walk network (%d of %d nav areas)", g_ArrivalMoved, g_NavNetOpen, g_NavNetAreas);
    }
}
