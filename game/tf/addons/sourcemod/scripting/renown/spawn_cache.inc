#if defined _RENOWN_SPAWN_CACHE_INCLUDED
    #endinput
#endif
#define _RENOWN_SPAWN_CACHE_INCLUDED

// Spawn safety: the nav providers (EntControl or the SourcePawn navmesh) and
// the cache of nav positions found safe, kept in SQLite per map and topped
// up by a timer. Picking a spot from them is spawn_spots.inc.
// Included from spawn_safety.inc.

// The cache was checked against the map's walk network (PruneRenownClosedSpawnLocations).
bool g_RenownSpawnLocationsPruned;
// ReportRenownNavWithoutProvider wrote its line for this map.
bool g_RenownNavReported;

void InitializeRenownSpawnCache()
{
    g_RenownNavCacheReady = false;
    g_RenownEntControlNavReady = false;
    g_RenownSourcePawnNavReady = false;
    g_RenownNavReported = false;
    g_RenownNavHidingSpots = -1;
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
        LogMessage("Renown loaded the SourcePawn navmesh cache for random nav spots");
    }
#endif
}

// Once per map, when no nav provider loaded its mesh. navmesh.smx sees only
// a loose maps/<map>.nav, so that is every Workshop map with its mesh packed
// inside: spawn_spots.inc still reads that one, and robots land on random
// places (mvm_spacepost_rc1b, #328). An error only when there is no spot at all.
void ReportRenownNavWithoutProvider()
{
    if (g_RenownNavReported)
    {
        return;
    }
    g_RenownNavReported = true;
    if (HasRenownNavSpots())
    {
        LogMessage("Renown has no nav provider on %s; random spots come from the map's own mesh (%d nav places, %d cached spots)", g_CurrentMap, GetRenownNavPlaces().Length, g_RenownSpawnLocations == null ? 0 : g_RenownSpawnLocations.Length);
        return;
    }
    LogError("Renown found no navigation data for %s; random threat teleports will stay at the MvM director's spawn", g_CurrentMap);
}

// A random spot can be picked without a nav provider.
bool HasRenownNavSpots()
{
    return GetRenownNavPlaces().Length > 0 || (g_RenownSpawnLocations != null && g_RenownSpawnLocations.Length > 0);
}

void LoadRenownSpawnLocations()
{
    if (g_RenownSpawnLocations == null)
    {
        return;
    }
    g_RenownSpawnLocations.Clear();
    g_RenownSpawnPersistedCount = 0;
    g_RenownSpawnLocationsPruned = false;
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

// Once per map, on first use: the cached spots off the walk network
// (spawn_spots.inc) leave the cache and the database. Spots cached before
// that check could hold robots on a roof or ledge they cannot leave
// (cp_foundry kept 24 such spots).
void PruneRenownClosedSpawnLocations()
{
    if (g_RenownSpawnLocationsPruned || g_RenownSpawnLocations == null)
    {
        return;
    }
    g_RenownSpawnLocationsPruned = true;
    char escapedMap[PLATFORM_MAX_PATH * 2];
    if (g_Database != null)
    {
        SQL_EscapeString(g_Database, g_CurrentMap, escapedMap, sizeof(escapedMap));
    }
    int removed;
    for (int index = g_RenownSpawnLocations.Length - 1; index >= 0; index--)
    {
        float origin[3];
        GetRenownSpawnLocation(index, origin);
        if (IsRenownNavSpotOpen(origin))
        {
            continue;
        }
        int point[4];
        g_RenownSpawnLocations.GetArray(index, point, sizeof(point));
        g_RenownSpawnLocations.Erase(index);
        removed++;
        if (index >= g_RenownSpawnPersistedCount)
        {
            continue;
        }
        g_RenownSpawnPersistedCount--;
        if (g_Database != null)
        {
            char query[512];
            FormatEx(query, sizeof(query), "DELETE FROM renown_spawn_locations WHERE map = '%s' AND x = %d AND y = %d AND z = %d;", escapedMap, point[0], point[1], point[2]);
            SQL_FastQuery(g_Database, query);
        }
    }
    if (removed > 0)
    {
        LogMessage("Renown dropped %d cached spawn locations on %s that are off the walk network (%d left)", removed, g_CurrentMap, g_RenownSpawnLocations.Length);
    }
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
        ReportRenownNavWithoutProvider();
        return Plugin_Continue;
    }
    for (int sample = 0; sample < 8; sample++)
    {
        float candidate[3], safeOrigin[3];
        if (!GetRandomRenownRawNavPosition(candidate))
        {
            break;
        }
        if (FindRenownSafeSpawnCandidate(candidate, safeOrigin, -1, 1.0) && IsRenownNavSpotOpen(safeOrigin))
        {
            AddRenownSpawnLocation(safeOrigin);
        }
    }
    PersistRenownSpawnLocations();
    return Plugin_Continue;
}

#if defined _navmesh_included
// The navmesh plugin throws on a random hiding spot when the mesh has none,
// as on zi_murky (#164). Looked up once per map.
bool HasRenownNavHidingSpots()
{
    if (g_RenownNavHidingSpots != -1)
    {
        return g_RenownNavHidingSpots == 1;
    }
    g_RenownNavHidingSpots = 0;
    ArrayStack areas = new ArrayStack();
    ArrayStack spots = new ArrayStack();
    int sizeX = NavMesh_GetGridSizeX();
    int sizeY = NavMesh_GetGridSizeY();
    for (int cell = 0; cell < sizeX * sizeY && g_RenownNavHidingSpots == 0; cell++)
    {
        NavMesh_GetAreasOnGrid(areas, cell % sizeX, cell / sizeX);
        while (!areas.Empty)
        {
            CNavArea area = areas.Pop();
            area.GetHidingSpots(spots);
            if (!spots.Empty)
            {
                g_RenownNavHidingSpots = 1;
                break;
            }
        }
    }
    delete areas;
    delete spots;
    return g_RenownNavHidingSpots == 1;
}
#endif

bool GetRandomRenownRawNavPosition(float origin[3])
{
#if defined _entcontrol_included
    if (g_RenownEntControlNavReady)
    {
        return EC_Nav_GetNextHidingSpot(origin);
    }
#endif
#if defined _navmesh_included
    if (g_RenownSourcePawnNavReady && HasRenownNavHidingSpots())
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

// A random nav place (spawn_spots.inc), unchecked since the map start. False without one.
bool GetRandomRenownNavPlace(float point[3])
{
    ArrayList places = GetRenownNavPlaces();
    if (places == null || places.Length == 0)
    {
        return false;
    }
    GetRenownNavPlace(places, GetRandomInt(0, places.Length - 1), point);
    return true;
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
        LogMessage("Renown loaded the SourcePawn navmesh cache for random nav spots");
    }
#endif
}
