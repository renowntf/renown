// Test server only: makes the bot nav mesh of the map that is up, for
// tools/nav-make.ts, and quits. Never on a live server.
//
//   srcds ... +map cp_outpost -renown_navmake
//
// It uses the engine's own nav_generate, which starts from the map's first
// info_player_start. Most TF2 maps have none (their spawns are
// info_player_teamspawn), so on a dedicated server it stops with "No valid
// walkable seed positions". Here an info_player_start is put on a RED and a
// BLU spawn, one after the other, with a nav_generate for each: the engine
// keeps the start points until the mesh is saved, and starts over each time.
//
// The engine saves maps/<map>.nav and then loads a map: not always the same
// one, on 27 Dec 2026 it was the first of the map cycle. The plugin goes back
// to its own map before it looks at the mesh. A mesh that lacks
// some team spawn (a base with no way out on foot) is made again from that
// spawn too. The mesh with the most team spawns on it is kept.

#pragma semicolon 1
#pragma newdecls required

#include <sourcemod>
#include <sdktools>
#include <navfile>

#include "renown/nav_network.inc"

#define TAG "[NAV MAKE]"
// Seconds after map start before the first look: entities have settled.
#define NAV_MAKE_SETTLE 5.0
// Looks for the saved mesh, NAV_MAKE_SETTLE apart, before giving up on it.
#define NAV_MAKE_LOOKS 12
// Meshes made at most; each one takes minutes.
#define NAV_MAKE_PASSES 5
// Units a spawn is lifted before the search for its ground, and how far down
// that ground may be.
#define NAV_MAKE_LIFT 16.0
#define NAV_MAKE_DROP 512.0
#define NAV_MAKE_TEAMS 2
#define NAV_MAKE_FIRST_TEAM 2

public Plugin myinfo =
{
    name = "Renown nav make",
    author = "Renown",
    description = "Test server only: makes one map's nav mesh for tools/nav-make.ts",
    version = "1.0.0",
    url = "https://renown.tf"
};

// Kept over the map reloads: the start points, the passes made, the best mesh.
ArrayList g_Seeds;
char g_MakeMap[PLATFORM_MAX_PATH];
int g_Passes;
int g_Looks;
int g_BestPass;
int g_BestSpawns;
int g_BestAreas;
int g_BestWalk;
int g_SpawnTotal;

public void OnPluginStart()
{
    g_Seeds = new ArrayList(3);
}

public void OnMapStart()
{
    if (FindCommandLineParam("-renown_navmake"))
    {
        CreateTimer(NAV_MAKE_SETTLE, Timer_Settled, _, TIMER_FLAG_NO_MAPCHANGE);
    }
}

public Action Timer_Settled(Handle timer)
{
    char map[PLATFORM_MAX_PATH];
    GetCurrentMap(map, sizeof(map));
    if (g_Passes == 0)
    {
        g_MakeMap = map;
    }
    else if (!StrEqual(map, g_MakeMap))
    {
        PrintToServer("%s pass %d: the server went to %s, back to %s", TAG, g_Passes, map, g_MakeMap);
        ForceChangeLevel(g_MakeMap, "its nav mesh is being made");
        return Plugin_Stop;
    }
    ArrayList spawns = new ArrayList(4);
    CollectTeamSpawns(spawns);
    g_SpawnTotal = spawns.Length;
    if (g_SpawnTotal == 0)
    {
        PrintToServer("%s FAILED: the map has no team spawns", TAG);
        ServerCommand("quit");
    }
    else if (g_Passes == 0)
    {
        for (int team = NAV_MAKE_FIRST_TEAM; team < NAV_MAKE_FIRST_TEAM + NAV_MAKE_TEAMS; team++)
        {
            AddTeamSeed(spawns, team);
        }
        MakeMesh();
    }
    else if (!HasMesh() && g_Looks < NAV_MAKE_LOOKS)
    {
        if (g_Looks++ == 0)
        {
            PrintToServer("%s pass %d: no file yet, waiting for it", TAG, g_Passes);
        }
        CreateTimer(NAV_MAKE_SETTLE, Timer_Settled, _, TIMER_FLAG_NO_MAPCHANGE);
    }
    else if (ReadMesh(spawns) && g_Passes < NAV_MAKE_PASSES)
    {
        MakeMesh();
    }
    else
    {
        FinishMesh();
    }
    delete spawns;
    return Plugin_Stop;
}

void NavPath(char[] path, int maxlen, const char[] ending)
{
    char map[PLATFORM_MAX_PATH];
    GetCurrentMap(map, sizeof(map));
    FormatEx(path, maxlen, "maps/%s.nav%s", map, ending);
}

bool HasMesh()
{
    char path[PLATFORM_MAX_PATH];
    NavPath(path, sizeof(path), "");
    return FileExists(path);
}

// Every team spawn on its ground, as x, y, z and team.
void CollectTeamSpawns(ArrayList spawns)
{
    int entity = -1;
    while ((entity = FindEntityByClassname(entity, "info_player_teamspawn")) != -1)
    {
        float origin[3];
        GetEntPropVector(entity, Prop_Data, "m_vecAbsOrigin", origin);
        float from[3];
        float to[3];
        from = origin;
        to = origin;
        from[2] += NAV_MAKE_LIFT;
        to[2] -= NAV_MAKE_DROP;
        Handle trace = TR_TraceRayFilterEx(from, to, MASK_PLAYERSOLID_BRUSHONLY, RayType_EndPoint, TraceWorldOnly);
        if (TR_DidHit(trace) && !TR_StartSolid(trace))
        {
            TR_GetEndPosition(origin, trace);
        }
        delete trace;
        int row = spawns.PushArray(origin, 3);
        spawns.Set(row, GetEntProp(entity, Prop_Data, "m_iTeamNum"), 3);
    }
}

public bool TraceWorldOnly(int entity, int contentsMask)
{
    return entity == 0;
}

void AddTeamSeed(ArrayList spawns, int team)
{
    for (int row = 0; row < spawns.Length; row++)
    {
        if (spawns.Get(row, 3) == team)
        {
            AddSeed(spawns, row, false);
            return;
        }
    }
}

// first: the engine stops at a start point the mesh already reached, so one
// that was off the last mesh goes before the others.
void AddSeed(ArrayList spawns, int row, bool first)
{
    float point[3];
    spawns.GetArray(row, point, sizeof(point));
    if (first && g_Seeds.Length > 0)
    {
        g_Seeds.ShiftUp(0);
        g_Seeds.SetArray(0, point, sizeof(point));
        return;
    }
    g_Seeds.PushArray(point, sizeof(point));
}

bool IsSeed(ArrayList spawns, int row)
{
    float point[3];
    float seed[3];
    spawns.GetArray(row, point, sizeof(point));
    for (int index = 0; index < g_Seeds.Length; index++)
    {
        g_Seeds.GetArray(index, seed, sizeof(seed));
        if (GetVectorDistance(point, seed) < 1.0)
        {
            return true;
        }
    }
    return false;
}

void MakeMesh()
{
    int start = FindEntityByClassname(-1, "info_player_start");
    if (start == -1)
    {
        start = CreateEntityByName("info_player_start");
        if (start == -1)
        {
            PrintToServer("%s FAILED: no info_player_start could be made", TAG);
            ServerCommand("quit");
            return;
        }
        DispatchSpawn(start);
    }
    // So the file that is there after the reload is this pass's own.
    char path[PLATFORM_MAX_PATH];
    NavPath(path, sizeof(path), "");
    if (FileExists(path))
    {
        DeleteFile(path);
    }
    g_Passes++;
    g_Looks = 0;
    PrintToServer("%s pass %d from %d start points", TAG, g_Passes, g_Seeds.Length);
    // No map end while it works. nav_quicksave 1 is the engine's own default:
    // no slow sniper and encounter spot steps.
    ServerCommand("sv_cheats 1; mp_timelimit 0; nav_quicksave 1; nextlevel %s", g_MakeMap);
    ServerExecute();
    for (int index = 0; index < g_Seeds.Length; index++)
    {
        float point[3];
        g_Seeds.GetArray(index, point, sizeof(point));
        point[2] += NAV_MAKE_LIFT;
        TeleportEntity(start, point, NULL_VECTOR, NULL_VECTOR);
        ServerCommand("nav_generate");
        ServerExecute();
    }
}

// Counts the team spawns on the mesh the last pass saved and keeps the mesh
// when it is the best yet. True when another pass can add a spawn.
bool ReadMesh(ArrayList spawns)
{
    char map[PLATFORM_MAX_PATH];
    char path[PLATFORM_MAX_PATH];
    char best[PLATFORM_MAX_PATH];
    GetCurrentMap(map, sizeof(map));
    NavPath(path, sizeof(path), "");
    NavPath(best, sizeof(best), ".best");
    ArrayList areas;
    ArrayList links;
    char reason[192];
    if (!FileExists(path) || !LoadNavFileAreas(map, areas, links, reason, sizeof(reason)))
    {
        PrintToServer("%s pass %d left no mesh on %s: file=%d size=%d game file=%d looks=%d %s", TAG, g_Passes, map, FileExists(path), FileSize(path), FileExists(path, true), g_Looks, reason);
        return false;
    }
    int walk;
    ArrayList net = BuildRenownNavNetwork(areas, links, walk);
    int count = areas.Length;
    delete areas;
    delete links;
    int found;
    int missed = -1;
    for (int row = 0; row < spawns.Length; row++)
    {
        float point[3];
        spawns.GetArray(row, point, sizeof(point));
        if (FindRenownNavNetworkArea(net, point) != -1)
        {
            found++;
        }
        else if (missed == -1 && !IsSeed(spawns, row))
        {
            missed = row;
        }
    }
    delete net;
    PrintToServer("%s pass %d: areas=%d walk=%d spawns=%d/%d", TAG, g_Passes, count, walk, found, spawns.Length);
    if (g_BestPass == 0 || found > g_BestSpawns || (found == g_BestSpawns && walk > g_BestWalk))
    {
        g_BestPass = g_Passes;
        g_BestSpawns = found;
        g_BestAreas = count;
        g_BestWalk = walk;
        if (FileExists(best))
        {
            DeleteFile(best);
        }
        RenameFile(best, path);
    }
    if (missed == -1)
    {
        return false;
    }
    AddSeed(spawns, missed, true);
    return true;
}

void FinishMesh()
{
    char path[PLATFORM_MAX_PATH];
    char best[PLATFORM_MAX_PATH];
    NavPath(path, sizeof(path), "");
    NavPath(best, sizeof(best), ".best");
    if (g_BestPass == 0)
    {
        PrintToServer("%s FAILED: no mesh was made", TAG);
    }
    else
    {
        if (FileExists(path))
        {
            DeleteFile(path);
        }
        RenameFile(path, best);
        PrintToServer("%s DONE areas=%d walk=%d spawns=%d/%d passes=%d", TAG, g_BestAreas, g_BestWalk, g_BestSpawns, g_SpawnTotal, g_Passes);
    }
    ServerCommand("quit");
}
