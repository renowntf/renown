#if defined _RENOWN_SELFTEST_ARRIVAL_INCLUDED
    #endinput
#endif
#define _RENOWN_SELFTEST_ARRIVAL_INCLUDED

// AOT self-test: where Renown puts a robot it moves. Renown moves a robot
// only in an Expedition (renown/exp_spawns.inc), 0.05 s after its spawn. In a
// Mission and on an Attack on Teufort map the robot stays where the mission
// spawned it: robots thrown all over pl_upward was a player report
// (13 Dec 2026). Two checks per wave:
//   - outside Expeditions no robot was moved, but for one move that is TF2's
//     own: a robot Engineer whose mission gives it "Attributes TeleportToHint"
//     is put at its nest (bot_hint_engineer_nest) 0.1 s after its spawn, once
//     (CTFBotMvMEngineerTeleportSpawn in Valve's Source SDK). It is counted
//     apart. Any other class, any other place and a second move still fail;
//   - in an Expedition every robot that was moved was put on the map's walk
//     network (renown/nav_network.inc). A robot put on a pocket, an island or
//     no nav area at all cannot walk out: on cp_foundry such robots could not
//     be hurt and wave 1 never ended (12 Dec 2026). Nor can one whose only way
//     out is RED's spawn room (mvm_decoy, 29 Dec 2026, #462).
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
// How near its nest an Engineer is seen: TF2 puts it 10 units above the nest,
// and it can fall and walk for up to 0.1 s before the look.
#define ARRIVAL_AT_NEST 100.0

// The mercs' team: only BLU robots are watched here.
#define ARRIVAL_MERC_TEAM 2

ArrayList g_NavNet;
// Areas of the robots' network, or of the walk network where that is too
// small (MarkRenownRobotNetwork).
int g_NavNetOpen;
int g_NavNetAreas;
int g_ArrivalMoved;
int g_ArrivalOff;
int g_ArrivalNests;
char g_ArrivalMovedAt[400];
bool g_ArrivalNested[MAXPLAYERS + 1];
char g_ArrivalOffAt[400];
float g_BirthPos[MAXPLAYERS + 1][3];
float g_ArrivalLast[MAXPLAYERS + 1][3];

// Map start: the robots' network of the map's own nav file.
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
    int walk, inRooms, cutOff;
    g_NavNet = BuildRenownNavNetwork(areas, links, walk);
    g_NavNetAreas = areas.Length;
    ArrayList rooms = CollectRenownNavRooms(ARRIVAL_MERC_TEAM);
    int robots = MarkRenownRobotNetwork(g_NavNet, areas, links, rooms, inRooms, cutOff);
    g_NavNetOpen = IsRenownNavNetworkBigEnough(robots, g_NavNetAreas) ? robots : walk;
    Info("%s walk network: %d of %d nav areas; %d for robots (%d in RED's %d spawn rooms, %d cut off by them)", g_Map, walk, g_NavNetAreas, g_NavNetOpen, inRooms, rooms.Length, cutOff);
    delete rooms;
    delete areas;
    delete links;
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
    g_ArrivalNested[client] = false;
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
    bool stayed = GetVectorDistance(pos, g_ArrivalLast[client]) < ARRIVAL_MOVED || IsInRespawnRoom(client);
    if (!stayed && IsNestTeleport(client, pos))
    {
        g_ArrivalNested[client] = true;
        g_ArrivalNests++;
        stayed = true;
    }
    if (stayed)
    {
        g_ArrivalLast[client] = pos;
        if (ticks < ARRIVAL_WATCH_TICKS)
        {
            CreateTimer(0.1, Timer_WatchArrival, (data & ~31) | ticks, TIMER_FLAG_NO_MAPCHANGE);
        }
        return Plugin_Stop;
    }
    g_ArrivalMoved++;
    if (g_ArrivalMoved <= 3)
    {
        char className[16];
        RobotClassName(TF2_GetPlayerClass(client), className, sizeof(className));
        char move[128];
        FormatEx(move, sizeof(move), "%s%s from %.0f %.0f %.0f to %.0f %.0f %.0f", g_ArrivalMovedAt[0] != '\0' ? "; " : "", className,
            g_ArrivalLast[client][0], g_ArrivalLast[client][1], g_ArrivalLast[client][2], pos[0], pos[1], pos[2]);
        StrCat(g_ArrivalMovedAt, sizeof(g_ArrivalMovedAt), move);
    }
    GetArrivalGround(client, pos);
    int area = FindRenownNavNetworkArea(g_NavNet, pos, NavNet_Robot);
    if (area != -1 && g_NavNet.Get(area, NavNet_Robot) != 0)
    {
        return Plugin_Stop;
    }
    g_ArrivalOff++;
    if (g_ArrivalOff <= 3)
    {
        char part[48] = "no nav area";
        if (area != -1 && g_NavNet.Get(area, NavNet_Open) != 0)
        {
            strcopy(part, sizeof(part), "no way out but RED's spawn room");
        }
        else if (area != -1)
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

// TF2 put this robot Engineer at its nest: outside Expeditions, once per spawn.
// In an Expedition Renown moves robots too, and every spot is judged there.
bool IsNestTeleport(int client, const float pos[3])
{
    if (g_ArrivalNested[client] || TF2_GetPlayerClass(client) != TFClass_Engineer || StrEqual(g_EntryMode, "expedition"))
    {
        return false;
    }
    float nest[3];
    int hint = -1;
    while ((hint = FindEntityByClassname(hint, "bot_hint_engineer_nest")) != -1)
    {
        GetEntPropVector(hint, Prop_Data, "m_vecAbsOrigin", nest);
        if (GetVectorDistance(pos, nest) < ARRIVAL_AT_NEST)
        {
            return true;
        }
    }
    return false;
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
            Result("PASS", check, "no robot was moved after its spawn (%d Engineers teleported to their nest, as TF2 does)", g_ArrivalNests);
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
