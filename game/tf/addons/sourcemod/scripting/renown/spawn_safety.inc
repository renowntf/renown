#if defined _RENOWN_SPAWN_SAFETY_INCLUDED
    #endinput
#endif
#define _RENOWN_SPAWN_SAFETY_INCLUDED

#define RENOWN_SPAWN_POINT_LIMIT 128
#define RENOWN_SPAWN_GROUND_UP 12.0
#define RENOWN_SPAWN_GROUND_DOWN 128.0
#define RENOWN_SPAWN_CLEARANCE 2.0
#define RENOWN_NAV_SPAWN_ATTEMPTS 24

void InitializeRenownSpawnCache()
{
    g_RenownNavCacheReady = false;
    g_RenownEntControlNavReady = false;
    g_RenownSourcePawnNavReady = false;
    LoadRenownSpawnLocations();
#if defined _entcontrol_included
    if (GetExtensionFileStatus("entcontrol.ext") == 1 && EC_Nav_Load() && EC_Nav_CachePositions())
    {
        g_RenownEntControlNavReady = true;
        g_RenownNavCacheReady = true;
        LogMessage("Renown cached map hiding spots through Titan's EntControl navigation interface");
    }
#endif
#if defined _navmesh_included
    if (!g_RenownNavCacheReady && LibraryExists("navmesh") && NavMesh_Exists())
    {
        g_RenownSourcePawnNavReady = true;
        g_RenownNavCacheReady = true;
        LogMessage("Renown loaded the SourcePawn navmesh cache for random threat arrivals");
    }
#endif
    if (!g_RenownNavCacheReady)
    {
        LogError("Renown could not load a navigation cache; random threat teleports will stay at the MvM director's spawn");
    }
}

void LoadRenownSpawnLocations()
{
    if (g_RenownSpawnLocations == null)
    {
        return;
    }
    g_RenownSpawnLocations.Clear();
    g_RenownSpawnPersistedCount = 0;
    if (g_Database == null || g_CurrentMap[0] == '\0')
    {
        return;
    }

    char escapedMap[PLATFORM_MAX_PATH * 2];
    SQL_EscapeString(g_Database, g_CurrentMap, escapedMap, sizeof(escapedMap));
    char query[512];
    FormatEx(query, sizeof(query), "SELECT x, y, z FROM renown_spawn_locations WHERE map = '%s' ORDER BY updated_at DESC LIMIT %d;", escapedMap, RENOWN_MAX_SPAWN_LOCATIONS);
    DBResultSet result = SQL_Query(g_Database, query);
    if (result == null)
    {
        return;
    }
    while (SQL_FetchRow(result))
    {
        int point[4];
        point[0] = SQL_FetchInt(result, 0);
        point[1] = SQL_FetchInt(result, 1);
        point[2] = SQL_FetchInt(result, 2);
        point[3] = 0;
        if (!HasRenownSpawnLocation(point))
        {
            g_RenownSpawnLocations.PushArray(point, sizeof(point));
        }
    }
    delete result;
    g_RenownSpawnPersistedCount = g_RenownSpawnLocations.Length;
    if (g_RenownSpawnLocations.Length > 0)
    {
        g_RenownNavCacheReady = true;
        LogMessage("Renown loaded %d persisted playable spawn locations for %s", g_RenownSpawnLocations.Length, g_CurrentMap);
    }
}

void PersistRenownSpawnLocations()
{
    if (g_Database == null || g_RenownSpawnLocations == null || g_CurrentMap[0] == '\0')
    {
        return;
    }
    if (g_RenownSpawnPersistedCount >= g_RenownSpawnLocations.Length)
    {
        return;
    }

    char escapedMap[PLATFORM_MAX_PATH * 2];
    SQL_EscapeString(g_Database, g_CurrentMap, escapedMap, sizeof(escapedMap));
    char query[512];
    for (int index = g_RenownSpawnPersistedCount; index < g_RenownSpawnLocations.Length; index++)
    {
        int point[4];
        g_RenownSpawnLocations.GetArray(index, point, sizeof(point));
        FormatEx(query, sizeof(query), "INSERT OR IGNORE INTO renown_spawn_locations (map, x, y, z) VALUES ('%s', %d, %d, %d);", escapedMap, point[0], point[1], point[2]);
        SQL_FastQuery(g_Database, query);
    }
    g_RenownSpawnPersistedCount = g_RenownSpawnLocations.Length;
}

bool HasRenownSpawnLocation(const int point[4])
{
    if (g_RenownSpawnLocations == null)
    {
        return false;
    }
    for (int index = 0; index < g_RenownSpawnLocations.Length; index++)
    {
        int existing[4];
        g_RenownSpawnLocations.GetArray(index, existing, sizeof(existing));
        if (existing[0] == point[0] && existing[1] == point[1] && existing[2] == point[2])
        {
            return true;
        }
    }
    return false;
}

bool AddRenownSpawnLocation(const float origin[3])
{
    if (g_RenownSpawnLocations == null || g_RenownSpawnLocations.Length >= RENOWN_MAX_SPAWN_LOCATIONS)
    {
        return false;
    }
    int point[4];
    point[0] = RoundToNearest(origin[0] / 8.0);
    point[1] = RoundToNearest(origin[1] / 8.0);
    point[2] = RoundToNearest(origin[2] / 8.0);
    point[3] = 0;
    if (HasRenownSpawnLocation(point))
    {
        return false;
    }
    g_RenownSpawnLocations.PushArray(point, sizeof(point));
    return true;
}

void GetRenownSpawnLocation(int index, float origin[3])
{
    int point[4];
    g_RenownSpawnLocations.GetArray(index, point, sizeof(point));
    origin[0] = float(point[0]) * 8.0;
    origin[1] = float(point[1]) * 8.0;
    origin[2] = float(point[2]) * 8.0;
}

/**
 * Chooses a map-authored team spawn and verifies that a scaled player hull
 * can stand there. The map owns the anchors; the traces only accept or reject
 * them, so a bot is never teleported to an arbitrary guessed coordinate.
 */
bool FindRenownSafeSpawnOrigin(float origin[3], int team, int ignoreEntity = -1, float scale = 1.0)
{
    int spawns[RENOWN_SPAWN_POINT_LIMIT];
    int count = 0;
    int entity = -1;
    while ((entity = FindEntityByClassname(entity, "info_player_teamspawn")) != -1 && count < sizeof(spawns))
    {
        if (!IsRenownTeamSpawn(entity, team))
        {
            continue;
        }
        spawns[count++] = entity;
    }

    if (count == 0)
    {
        entity = -1;
        while ((entity = FindEntityByClassname(entity, "info_player_start")) != -1 && count < sizeof(spawns))
        {
            spawns[count++] = entity;
        }
    }

    if (count == 0)
    {
        return false;
    }

    int first = GetRandomInt(0, count - 1);
    for (int offset = 0; offset < count; offset++)
    {
        int selected = spawns[(first + offset) % count];
        float candidate[3];
        if (!GetRenownSpawnEntityOrigin(selected, candidate))
        {
            continue;
        }
        if (!FindRenownSafeSpawnCandidate(candidate, origin, ignoreEntity, scale))
        {
            continue;
        }
        return true;
    }
    return false;
}

/**
 * Reuses Titan's EC_Nav_CachePositions/EC_Nav_GetNextHidingSpot flow. Those
 * cached hiding spots are spread through the playable nav mesh rather than
 * the team's staging-room spawn entities.
 */
bool FindRandomRenownNavSpawnOrigin(float origin[3], int ignoreEntity = -1, float scale = 1.0)
{
    if (g_RenownSpawnLocations != null && g_RenownSpawnLocations.Length > 0)
    {
        int attempts = g_RenownSpawnLocations.Length;
        if (attempts > RENOWN_NAV_SPAWN_ATTEMPTS)
        {
            attempts = RENOWN_NAV_SPAWN_ATTEMPTS;
        }
        int first = GetRandomInt(0, g_RenownSpawnLocations.Length - 1);
        for (int offset = 0; offset < attempts; offset++)
        {
            float candidate[3];
            GetRenownSpawnLocation((first + offset) % g_RenownSpawnLocations.Length, candidate);
            if (FindRenownSafeSpawnCandidate(candidate, origin, ignoreEntity, scale))
            {
                return true;
            }
        }
    }

    if (!g_RenownNavCacheReady)
    {
        return false;
    }
    for (int attempt = 0; attempt < RENOWN_NAV_SPAWN_ATTEMPTS; attempt++)
    {
        float candidate[3];
        if (!GetRandomRenownRawNavPosition(candidate))
        {
            break;
        }
        if (!FindRenownSafeSpawnCandidate(candidate, origin, ignoreEntity, scale))
        {
            continue;
        }
        AddRenownSpawnLocation(origin);
        PersistRenownSpawnLocations();
        return true;
    }
    return false;
}

public Action Timer_RenownSpawnCache(Handle timer)
{
    if (!g_RenownEntControlNavReady && !g_RenownSourcePawnNavReady)
    {
        TryInitializeRenownSpawnProvider();
    }
    if (!g_RenownEntControlNavReady && !g_RenownSourcePawnNavReady)
    {
        return Plugin_Continue;
    }
    for (int sample = 0; sample < 8; sample++)
    {
        float candidate[3], safeOrigin[3];
        if (!GetRandomRenownRawNavPosition(candidate))
        {
            break;
        }
        if (FindRenownSafeSpawnCandidate(candidate, safeOrigin, -1, 1.0))
        {
            AddRenownSpawnLocation(safeOrigin);
        }
    }
    PersistRenownSpawnLocations();
    return Plugin_Continue;
}

bool GetRandomRenownRawNavPosition(float origin[3])
{
#if defined _entcontrol_included
    if (g_RenownEntControlNavReady)
    {
        return EC_Nav_GetNextHidingSpot(origin);
    }
#endif
#if defined _navmesh_included
    if (g_RenownSourcePawnNavReady)
    {
        HidingSpot spot = NavMesh_GetRandomHidingSpot();
        if (spot == INVALID_NAV_HIDING_SPOT)
        {
            return false;
        }
        CNavArea area = spot.GetArea();
        if (area == INVALID_NAV_AREA)
        {
            return false;
        }
        int attributes = view_as<CTFNavArea>(area).AttributeFlags;
        if (attributes & (TF_NAV_SPAWN_ROOM_RED | TF_NAV_SPAWN_ROOM_BLUE | TF_NAV_NO_SPAWNING))
        {
            return false;
        }
        spot.GetPosition(origin);
        return true;
    }
#endif
    return false;
}

void TryInitializeRenownSpawnProvider()
{
#if defined _entcontrol_included
    if (GetExtensionFileStatus("entcontrol.ext") == 1 && EC_Nav_Load() && EC_Nav_CachePositions())
    {
        g_RenownEntControlNavReady = true;
        g_RenownNavCacheReady = true;
        LogMessage("Renown cached map hiding spots through Titan's EntControl navigation interface");
        return;
    }
#endif
#if defined _navmesh_included
    if (LibraryExists("navmesh") && NavMesh_Exists())
    {
        g_RenownSourcePawnNavReady = true;
        g_RenownNavCacheReady = true;
        LogMessage("Renown loaded the SourcePawn navmesh cache for random threat arrivals");
    }
#endif
}

bool IsRenownTeamSpawn(int entity, int team)
{
    int spawnTeam = 0;
    if (HasEntProp(entity, Prop_Data, "m_iInitialTeamNum"))
    {
        spawnTeam = GetEntProp(entity, Prop_Data, "m_iInitialTeamNum");
    }
    if (spawnTeam == 0 && HasEntProp(entity, Prop_Send, "m_iTeamNum"))
    {
        spawnTeam = GetEntProp(entity, Prop_Send, "m_iTeamNum");
    }
    return spawnTeam == 0 || spawnTeam == team;
}

bool GetRenownSpawnEntityOrigin(int entity, float origin[3])
{
    if (HasEntProp(entity, Prop_Send, "m_vecOrigin"))
    {
        GetEntPropVector(entity, Prop_Send, "m_vecOrigin", origin);
        return true;
    }
    if (HasEntProp(entity, Prop_Data, "m_vecOrigin"))
    {
        GetEntPropVector(entity, Prop_Data, "m_vecOrigin", origin);
        return true;
    }
    return false;
}

bool FindRenownSafeSpawnCandidate(const float source[3], float destination[3], int ignoreEntity, float scale)
{
    if (scale < 0.75)
    {
        scale = 0.75;
    }
    if (scale > 2.0)
    {
        scale = 2.0;
    }

    float hullMins[3] = { -24.0, -24.0, 0.0 };
    float hullMaxs[3] = { 24.0, 24.0, 82.0 };
    ScaleVector(hullMins, scale);
    ScaleVector(hullMaxs, scale);
    if (IsRenownSpawnRoomPosition(source, hullMins, hullMaxs))
    {
        return false;
    }

    float rayStart[3];
    rayStart[0] = source[0];
    rayStart[1] = source[1];
    rayStart[2] = source[2] + RENOWN_SPAWN_GROUND_UP;
    float rayEnd[3];
    rayEnd[0] = source[0];
    rayEnd[1] = source[1];
    rayEnd[2] = source[2] - RENOWN_SPAWN_GROUND_DOWN;
    Handle groundTrace = TR_TraceRayFilterEx(rayStart, rayEnd, MASK_PLAYERSOLID, RayType_EndPoint, RenownSpawnTraceFilter, ignoreEntity);
    bool hasGround = TR_DidHit(groundTrace);
    if (hasGround)
    {
        TR_GetEndPosition(destination, groundTrace);
    }
    delete groundTrace;
    if (!hasGround)
    {
        return false;
    }

    destination[2] += RENOWN_SPAWN_CLEARANCE;
    if (IsRenownSpawnRoomPosition(destination, hullMins, hullMaxs))
    {
        return false;
    }

    Handle hullTrace = TR_TraceHullFilterEx(destination, destination, hullMins, hullMaxs, MASK_PLAYERSOLID, RenownSpawnTraceFilter, ignoreEntity);
    bool clear = !TR_DidHit(hullTrace);
    delete hullTrace;
    return clear;
}

bool IsRenownSpawnRoomPosition(const float origin[3], const float hullMins[3], const float hullMaxs[3])
{
    int room = -1;
    while ((room = FindEntityByClassname(room, "func_respawnroom")) != -1)
    {
        Handle roomTrace = TR_ClipRayHullToEntityEx(origin, origin, hullMins, hullMaxs, MASK_ALL, room);
        bool inside = TR_DidHit(roomTrace);
        delete roomTrace;
        if (inside)
        {
            return true;
        }
    }
    return false;
}

public bool RenownSpawnTraceFilter(int entity, int contentsMask, any data)
{
    return entity != data;
}
