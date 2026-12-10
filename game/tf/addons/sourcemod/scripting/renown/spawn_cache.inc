#if defined _RENOWN_SPAWN_CACHE_INCLUDED
    #endinput
#endif
#define _RENOWN_SPAWN_CACHE_INCLUDED

// Spawn safety: the nav providers (EntControl or the SourcePawn navmesh) and
// the cache of nav positions found safe, kept in SQLite per map and topped
// up by a timer. Picking a spot from them is spawn_spots.inc.
// Included from spawn_safety.inc.

void InitializeRenownSpawnCache()
{
    g_RenownNavCacheReady = false;
    g_RenownEntControlNavReady = false;
    g_RenownSourcePawnNavReady = false;
    // The map's nav places are read again on first need (spawn_spots.inc).
    ResetRenownNavPlaces();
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
