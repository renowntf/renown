#if defined _RENOWN_ESCORT_PATH_INCLUDED
    #endinput
#endif
#define _RENOWN_ESCORT_PATH_INCLUDED

// Escort: the path between two ends and the scratch route a try builds
// before one is kept. On a nav mesh the path is A* with the Courier's costs;
// without one it is the ground graph's shortest walk (ground_graph.inc).
// Included from escort_route.inc.

// A route being tried. The one that is kept is copied into g_EscortWaypoints.
float g_EscortScratch[RENOWN_ESCORT_MAX_WAYPOINTS][3];
int g_EscortScratchCount;
float g_EscortScratchLength;

void KeepRenownEscortScratchRoute(const float goal[3])
{
    g_EscortWaypointCount = g_EscortScratchCount;
    float length = 0.0;
    for (int index = 0; index < g_EscortScratchCount; index++)
    {
        g_EscortWaypoints[index][0] = g_EscortScratch[index][0];
        g_EscortWaypoints[index][1] = g_EscortScratch[index][1];
        g_EscortWaypoints[index][2] = g_EscortScratch[index][2];
        if (index > 0)
        {
            length += GetVectorDistance(g_EscortScratch[index - 1], g_EscortScratch[index]);
        }
        g_EscortCumulative[index] = length;
    }
    g_EscortDropPoint[0] = goal[0];
    g_EscortDropPoint[1] = goal[1];
    g_EscortDropPoint[2] = goal[2];
}

// False when the route has more waypoints than fit.
bool AddRenownEscortScratchPoint(const float point[3], bool last = false)
{
    if (g_EscortScratchCount > 0 && GetVectorDistance(g_EscortScratch[g_EscortScratchCount - 1], point) < RENOWN_ESCORT_WAYPOINT_SPACING)
    {
        if (!last || g_EscortScratchCount < 2)
        {
            // Too close to the one before to be worth a waypoint.
            return true;
        }
        // The drop point replaces the waypoint right next to it.
        int previous = g_EscortScratchCount - 1;
        g_EscortScratchLength -= GetVectorDistance(g_EscortScratch[previous - 1], g_EscortScratch[previous]);
        g_EscortScratchCount--;
    }
    if (g_EscortScratchCount >= RENOWN_ESCORT_MAX_WAYPOINTS)
    {
        return false;
    }
    if (g_EscortScratchCount > 0)
    {
        g_EscortScratchLength += GetVectorDistance(g_EscortScratch[g_EscortScratchCount - 1], point);
    }
    g_EscortScratch[g_EscortScratchCount][0] = point[0];
    g_EscortScratch[g_EscortScratchCount][1] = point[1];
    g_EscortScratch[g_EscortScratchCount][2] = point[2];
    g_EscortScratchCount++;
    return true;
}

// The path from start to goal into the scratch route: over the nav mesh when
// there is one, else over the ground graph.
bool BuildRenownEscortPath(const float start[3], const float goal[3], float &length)
{
#if defined _navmesh_included
    if (IsRenownEscortNavReady())
    {
        return BuildRenownEscortNavPath(start, goal, length);
    }
#endif
    return BuildRenownGroundPath(start, goal, length);
}

#if defined _navmesh_included
// The library gets no length limit: it writes an area's length again for
// every way in, also a longer one it does not take, so good paths ran into the
// limit and no drop point was left (koth_fjord, #912). RenownEscortPathCost
// holds the search to RENOWN_ESCORT_SEARCH_COST instead.
//
// A* over the nav mesh, then one waypoint where the path crosses into each
// next area. The line between two crossings stays inside one area, so it
// never cuts through a wall.
bool BuildRenownEscortNavPath(const float start[3], const float goal[3], float &length)
{
    length = 0.0;
    CNavArea startArea = NavMesh_GetNearestArea(start, false, 300.0);
    CNavArea goalArea = NavMesh_GetNearestArea(goal, false, 300.0);
    if (startArea == INVALID_NAV_AREA || goalArea == INVALID_NAV_AREA || startArea == goalArea)
    {
        return false;
    }
    CNavArea closest = INVALID_NAV_AREA;
    if (!NavMesh_BuildPath(startArea, goalArea, goal, RenownEscortPathCost, 0, closest, 0.0, RENOWN_ESCORT_MAX_STEP))
    {
        return false;
    }
    int chain[RENOWN_ESCORT_MAX_AREAS];
    int count = 0;
    CNavArea area = goalArea;
    while (count < RENOWN_ESCORT_MAX_AREAS)
    {
        chain[count++] = area.Index;
        if (area == startArea)
        {
            break;
        }
        area = area.Parent;
        if (area == INVALID_NAV_AREA)
        {
            return false;
        }
    }
    if (chain[count - 1] != startArea.Index)
    {
        return false;
    }

    g_EscortScratchCount = 0;
    g_EscortScratchLength = 0.0;
    AddRenownEscortScratchPoint(start);
    for (int step = count - 1; step > 0; step--)
    {
        CNavArea from = CNavArea(chain[step]);
        CNavArea to = CNavArea(chain[step - 1]);
        int how = to.ParentHow;
        float point[3];
        if (how >= 0 && how < NAV_DIR_COUNT)
        {
            from.ComputeClosestPointInPortal(to, how, g_EscortScratch[g_EscortScratchCount - 1], point);
            point[2] = to.GetZFromXAndY(point[0], point[1]);
        }
        else
        {
            to.GetCenter(point);
        }
        if (!AddRenownEscortScratchPoint(point))
        {
            return false;
        }
    }
    if (!AddRenownEscortScratchPoint(goal, true) || g_EscortScratchCount < 2)
    {
        return false;
    }
    length = g_EscortScratchLength;
    return true;
}

// The library's shortest-path cost, without ladders and spawn rooms: the
// Courier cannot climb, and RED spawn doors or the robots' spawn are no road.
// TF2 marks spawn rooms at runtime, so the flags are only there when the nav
// file carries them; the drop point keeps its distance from the robots'
// spawn either way.
public int RenownEscortPathCost(CNavArea area, CNavArea from, CNavLadder ladder, any data)
{
    if (from == INVALID_NAV_AREA)
    {
        return 0;
    }
    if (ladder != INVALID_NAV_LADDER)
    {
        return -1;
    }
    if (view_as<CTFNavArea>(area).AttributeFlags & (TF_NAV_SPAWN_ROOM_RED | TF_NAV_SPAWN_ROOM_BLUE))
    {
        return -1;
    }
    float areaCenter[3];
    float fromCenter[3];
    area.GetCenter(areaCenter);
    from.GetCenter(fromCenter);
    int distance = RoundFloat(GetVectorDistance(areaCenter, fromCenter));
    int cost = distance + from.CostSoFar;
    int attributes = area.Attributes;
    if (attributes & NAV_MESH_CROUCH)
    {
        cost += 20;
    }
    if (attributes & NAV_MESH_JUMP)
    {
        cost += 5 * distance;
    }
    return cost > RENOWN_ESCORT_SEARCH_COST ? -1 : cost;
}
#endif
