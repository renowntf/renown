#if defined _RENOWN_MERC_SPAWNS_MAP_INCLUDED
    #endinput
#endif
#define _RENOWN_MERC_SPAWNS_MAP_INCLUDED

// What merc_spawns.inc needs to know of a map, read once at its first merc
// spawn: the bomb path, the robots' spawn points, and whether mercs can walk
// between a random spot, the bomb path and their base. Included from
// merc_spawns.inc.

// True when this map can start its mercs at random spots. A map that cannot
// is logged once, with the reason.
bool ReadRenownMercSpawnMap()
{
    if (g_MercSpawnMap != MercSpawnMap_Unread)
    {
        return g_MercSpawnMap == MercSpawnMap_Ok;
    }
    char reason[128];
    if (!CheckRenownMercSpawnMap(reason, sizeof(reason)))
    {
        g_MercSpawnMap = MercSpawnMap_Refused;
        LogMessage("Renown merc spawns on %s: mercs start at the map's own spawn, %s", g_CurrentMap, reason);
        return false;
    }
    g_MercSpawnMap = MercSpawnMap_Ok;
    LogMessage("Renown merc spawns on %s: random spots from %d nav places, %d points on the bomb path, %d robot spawn points", g_CurrentMap, g_RenownNavPlaces.Length, g_MercPathPoints.Length, g_MercRobotSpawns.Length);
    return true;
}

bool CheckRenownMercSpawnMap(char[] reason, int maxlen)
{
    delete g_MercPathPoints;
    delete g_MercRobotSpawns;
    g_MercPathPoints = new ArrayList(3);
    g_MercRobotSpawns = new ArrayList(3);
    ArrayList places = GetRenownNavPlaces();
    if (places == null || places.Length == 0 || g_RenownNavNetwork == null)
    {
        strcopy(reason, maxlen, "it has no walk network");
        return false;
    }
    ReadRenownMercRobotSpawns();
    bool found = AddRenownMercPathPoints("path_track");
    found = AddRenownMercPathPoints("func_capturezone") || found;
    found = AddRenownMercPathPoints("team_control_point") || found;
    if (found && g_MercPathPoints.Length == 0)
    {
        strcopy(reason, maxlen, "the bomb path is off the walk network");
        return false;
    }
    if (!CanRenownMercsReach("func_upgradestation"))
    {
        strcopy(reason, maxlen, "the Upgrade Station is off the walk network");
        return false;
    }
    if (!CanRenownMercsReach("func_regenerate"))
    {
        strcopy(reason, maxlen, "the resupply is off the walk network");
        return false;
    }
    return true;
}

void ReadRenownMercRobotSpawns()
{
    int entity = -1;
    while ((entity = FindEntityByClassname(entity, "info_player_teamspawn")) != -1)
    {
        float origin[3];
        if (GetRenownSpawnPointTeam(entity) == RenownRobotTeam() && GetRenownSpawnEntityOrigin(entity, origin))
        {
            AddRenownMercPoint(g_MercRobotSpawns, origin, RENOWN_MERC_ROBOT_SPAWN_GAP);
        }
    }
}

// The points of one class that mercs can walk to. True when the map has the
// class at all.
bool AddRenownMercPathPoints(const char[] classname)
{
    bool found;
    int entity = -1;
    while ((entity = FindEntityByClassname(entity, classname)) != -1)
    {
        float center[3];
        if (!GetRenownMercEntityCenter(entity, center))
        {
            continue;
        }
        found = true;
        if (!IsRenownMercPointNear(g_MercPathPoints, center, RENOWN_MERC_PATH_GAP) && IsRenownNearWalkNetwork(center))
        {
            AddRenownMercPoint(g_MercPathPoints, center, RENOWN_MERC_PATH_GAP);
        }
    }
    return found;
}

// One of the mercs' own (or either team's) of this class is by the walk
// network. A map without any has nothing to reach.
bool CanRenownMercsReach(const char[] classname)
{
    bool found;
    int entity = -1;
    while ((entity = FindEntityByClassname(entity, classname)) != -1)
    {
        int team = GetRenownSpawnPointTeam(entity);
        float center[3];
        if (team == RenownRobotTeam() || !GetRenownMercEntityCenter(entity, center))
        {
            continue;
        }
        if (IsRenownNearWalkNetwork(center))
        {
            return true;
        }
        found = true;
    }
    return !found;
}

// The middle of an entity. A brush entity's origin is often 0 0 0, so its
// bounds are added; a point entity's are 0.
bool GetRenownMercEntityCenter(int entity, float center[3])
{
    if (!HasEntProp(entity, Prop_Data, "m_vecAbsOrigin"))
    {
        return false;
    }
    GetEntPropVector(entity, Prop_Data, "m_vecAbsOrigin", center);
    if (HasEntProp(entity, Prop_Send, "m_vecMins") && HasEntProp(entity, Prop_Send, "m_vecMaxs"))
    {
        float mins[3], maxs[3];
        GetEntPropVector(entity, Prop_Send, "m_vecMins", mins);
        GetEntPropVector(entity, Prop_Send, "m_vecMaxs", maxs);
        for (int axis = 0; axis < 3; axis++)
        {
            center[axis] += (mins[axis] + maxs[axis]) / 2.0;
        }
    }
    return true;
}

void AddRenownMercPoint(ArrayList points, const float point[3], float gap)
{
    if (points.Length < RENOWN_MERC_POINT_LIMIT && !IsRenownMercPointNear(points, point, gap))
    {
        points.PushArray(point, 3);
    }
}

bool IsRenownMercPointNear(ArrayList points, const float point[3], float gap)
{
    float nearest = GetRenownNearestPoint(points, point);
    return nearest >= 0.0 && nearest < gap;
}

// Distance to the nearest of the points; -1 for none.
float GetRenownNearestPoint(ArrayList points, const float point[3])
{
    float nearest = -1.0;
    for (int index = 0; points != null && index < points.Length; index++)
    {
        float row[3];
        points.GetArray(index, row, 3);
        nearest = RenownNearerDistance(nearest, GetVectorDistance(row, point));
    }
    return nearest;
}

// An area of the walk network lies within RENOWN_MERC_ANCHOR_REACH.
bool IsRenownNearWalkNetwork(const float point[3])
{
    if (g_RenownNavNetwork == null)
    {
        return false;
    }
    int row[NavNet_Block];
    for (int area = 0; area < g_RenownNavNetwork.Length; area++)
    {
        g_RenownNavNetwork.GetArray(area, row, NavNet_Block);
        if (row[NavNet_Open] == 0)
        {
            continue;
        }
        float offset[3];
        offset[0] = GetRenownGapToRange(point[0], view_as<float>(row[NavNet_MinX]), view_as<float>(row[NavNet_MaxX]));
        offset[1] = GetRenownGapToRange(point[1], view_as<float>(row[NavNet_MinY]), view_as<float>(row[NavNet_MaxY]));
        offset[2] = GetRenownGapToRange(point[2], view_as<float>(row[NavNet_LowZ]), view_as<float>(row[NavNet_HighZ]));
        if (GetVectorLength(offset) <= RENOWN_MERC_ANCHOR_REACH)
        {
            return true;
        }
    }
    return false;
}

// The pure rule: how far a value lies outside a range, 0 inside it.
float GetRenownGapToRange(float value, float low, float high)
{
    if (value < low)
    {
        return low - value;
    }
    return value > high ? value - high : 0.0;
}
