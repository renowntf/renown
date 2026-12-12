#if defined _RENOWN_GROUND_GRAPH_INCLUDED
    #endinput
#endif
#define _RENOWN_GROUND_GRAPH_INCLUDED

// Routes without a nav mesh: the ground graph.
//
// The SourcePawn navmesh plugin reads maps/<map>.nav and nothing else, so a
// map without that file (every workshop map: their nav is packed in the BSP,
// which the plugin never sees) has no nav mesh for Renown even when the
// robots walk it fine. Renown still sees walkable ground there:
//   - map anchors (ground_anchors.inc): path_track chains (tank and payload
//     paths), control points, health and ammo pickups, snapped to the ground
//     outside the spawn rooms;
//   - breadcrumbs (ground_crumbs.inc): where living mercs and robots stood on
//     the ground, sampled twice a second.
// Each is a node. Two nodes up to RENOWN_GROUND_LINK_RADIUS apart are linked
// when a hull of about the Courier's size clears the way at step height and
// there is ground under all of it. A link climbs no steeper than a walkable
// slope plus a step, so a ledge the robots dropped from is one way.
//
// BuildRenownEscortPath (escort_path.inc) walks this graph with Dijkstra when
// there is no nav mesh, and CollectRenownEscortSpots hands the nodes to the
// route planner (escort_goal.inc) as candidate ends, so the Courier, the
// Civilian and the raid keep the nav planner's distance rules. With a nav
// mesh none of this runs. Included from escort_route.inc.

#define RENOWN_GROUND_MAX_NODES 768
#define RENOWN_GROUND_MAX_LINKS 16
// Nodes this close (and links this long) are tried as neighbours.
#define RENOWN_GROUND_LINK_RADIUS 192.0
// A breadcrumb is kept only this far from every node, sideways or up.
#define RENOWN_GROUND_SPACING 64.0
#define RENOWN_GROUND_SPACING_HEIGHT 48.0
// How far a route end may be from the node it starts or ends on.
#define RENOWN_GROUND_SNAP 128.0
// Ground is checked under a link every this many units.
#define RENOWN_GROUND_SAMPLE_STEP 48.0
// A link may drop this far (TF2's fall damage starts a little higher).
#define RENOWN_GROUND_FALL 240.0
// The raid may count a walk the graph cannot see as the straight line times
// this (walks wind about this much on the stock maps).
#define RENOWN_GROUND_STRAIGHT_WINDING 1.25

float g_GroundNodes[RENOWN_GROUND_MAX_NODES][3];
int g_GroundLinks[RENOWN_GROUND_MAX_NODES][RENOWN_GROUND_MAX_LINKS];
int g_GroundLinkCount[RENOWN_GROUND_MAX_NODES];
int g_GroundNodeCount;
int g_GroundCrumbCount;
int g_GroundAnchorCount;
bool g_GroundAnchorsDone;
// Bumped with every node, so a cached search knows the graph changed.
int g_GroundVersion;
// The last search: from which node, on which version of the graph.
int g_GroundSearchFrom = -1;
int g_GroundSearchVersion;
float g_GroundDistance[RENOWN_GROUND_MAX_NODES];
int g_GroundPrevious[RENOWN_GROUND_MAX_NODES];
// Work arrays of the search and the chain, global to keep them off the
// plugin's small stack.
bool g_GroundDone[RENOWN_GROUND_MAX_NODES];
int g_GroundChain[RENOWN_GROUND_MAX_NODES];
// Set only while the raid plans: a walk the graph cannot see counts as the
// straight line times RENOWN_GROUND_STRAIGHT_WINDING. Capture points only
// need ground, not a route the Courier can walk.
bool g_GroundStraight;

void ResetRenownGround()
{
    g_GroundNodeCount = 0;
    g_GroundCrumbCount = 0;
    g_GroundAnchorCount = 0;
    g_GroundAnchorsDone = false;
    g_GroundVersion++;
    g_GroundSearchFrom = -1;
    g_GroundStraight = false;
}

// For files included before this one, which cannot see its globals.
int GetRenownGroundNodeCount()
{
    return g_GroundNodeCount;
}

// A link from `from` to `to` climbs no steeper than a walkable slope plus a
// step, and drops no further than RENOWN_GROUND_FALL.
bool IsRenownGroundRiseWalkable(const float from[3], const float to[3])
{
    float dx = to[0] - from[0];
    float dy = to[1] - from[1];
    float across = SquareRoot(dx * dx + dy * dy);
    float rise = to[2] - from[2];
    return rise <= RENOWN_ESCORT_MAX_STEP + across && -rise <= RENOWN_GROUND_FALL;
}

public bool RenownGroundTraceFilter(int entity, int contentsMask, any data)
{
    // The world and solid map entities block; players never do.
    return entity == 0 || entity > MaxClients;
}

// A hull of about the Courier's size clears the way from `from` to `to` at
// step height, with ground under it all the way. A drop walks level to the
// edge, then falls.
bool IsRenownGroundWayClear(const float from[3], const float to[3])
{
    float hullMins[3] = { -20.0, -20.0, 0.0 };
    float hullMaxs[3] = { 20.0, 20.0, 62.0 };
    bool drop = to[2] - from[2] < -RENOWN_ESCORT_MAX_STEP;
    float dx = to[0] - from[0];
    float dy = to[1] - from[1];
    int steps = RoundToCeil(SquareRoot(dx * dx + dy * dy) / RENOWN_GROUND_SAMPLE_STEP);
    if (steps < 1)
    {
        steps = 1;
    }
    float lowest = (from[2] < to[2] ? from[2] : to[2]) - RENOWN_ESCORT_MAX_STEP;
    float previous[3];
    previous[0] = from[0];
    previous[1] = from[1];
    previous[2] = from[2] + RENOWN_ESCORT_MAX_STEP;
    for (int step = 1; step <= steps; step++)
    {
        float t = float(step) / float(steps);
        float point[3];
        point[0] = from[0] + dx * t;
        point[1] = from[1] + dy * t;
        point[2] = (drop ? from[2] : from[2] + (to[2] - from[2]) * t) + RENOWN_ESCORT_MAX_STEP;
        if (!IsRenownGroundHullClear(previous, point, hullMins, hullMaxs))
        {
            return false;
        }
        if (step < steps && !HasRenownGroundUnder(point, lowest))
        {
            return false;
        }
        previous = point;
    }
    if (drop)
    {
        float landing[3];
        landing[0] = to[0];
        landing[1] = to[1];
        landing[2] = to[2] + RENOWN_ESCORT_MAX_STEP;
        return IsRenownGroundHullClear(previous, landing, hullMins, hullMaxs);
    }
    return true;
}

bool IsRenownGroundHullClear(const float from[3], const float to[3], const float hullMins[3], const float hullMaxs[3])
{
    Handle trace = TR_TraceHullFilterEx(from, to, hullMins, hullMaxs, MASK_PLAYERSOLID, RenownGroundTraceFilter);
    bool hit = TR_DidHit(trace);
    delete trace;
    return !hit;
}

bool HasRenownGroundUnder(const float point[3], float lowest)
{
    float bottom[3];
    bottom[0] = point[0];
    bottom[1] = point[1];
    bottom[2] = lowest;
    Handle trace = TR_TraceRayFilterEx(point, bottom, MASK_PLAYERSOLID, RayType_EndPoint, RenownGroundTraceFilter);
    bool hit = TR_DidHit(trace);
    delete trace;
    return hit;
}

// No node within RENOWN_GROUND_SPACING sideways and
// RENOWN_GROUND_SPACING_HEIGHT up or down.
bool IsRenownGroundNodeNew(const float spot[3])
{
    for (int index = 0; index < g_GroundNodeCount; index++)
    {
        float dx = g_GroundNodes[index][0] - spot[0];
        float dy = g_GroundNodes[index][1] - spot[1];
        if (dx * dx + dy * dy < RENOWN_GROUND_SPACING * RENOWN_GROUND_SPACING && FloatAbs(g_GroundNodes[index][2] - spot[2]) < RENOWN_GROUND_SPACING_HEIGHT)
        {
            return false;
        }
    }
    return true;
}

// Adds a node and links it both ways to its nearest neighbours where the way
// is clear. checked false skips the traces (unit tests link by hand). The new
// index, or -1 when the graph is full.
int AddRenownGroundNode(const float spot[3], bool crumb, bool checked = true)
{
    if (g_GroundNodeCount >= RENOWN_GROUND_MAX_NODES)
    {
        return -1;
    }
    int node = g_GroundNodeCount++;
    g_GroundNodes[node][0] = spot[0];
    g_GroundNodes[node][1] = spot[1];
    g_GroundNodes[node][2] = spot[2];
    g_GroundLinkCount[node] = 0;
    g_GroundVersion++;
    if (crumb)
    {
        g_GroundCrumbCount++;
    }
    else
    {
        g_GroundAnchorCount++;
    }
    if (checked)
    {
        LinkRenownGroundNeighbours(node);
    }
    return node;
}

// Nearest first, so a node with more neighbours than links keeps the close
// ones.
void LinkRenownGroundNeighbours(int node)
{
    int near[RENOWN_GROUND_MAX_LINKS * 2];
    float nearDistance[RENOWN_GROUND_MAX_LINKS * 2];
    int nearCount = 0;
    for (int other = 0; other < node; other++)
    {
        float distance = GetVectorDistance(g_GroundNodes[node], g_GroundNodes[other]);
        if (distance > RENOWN_GROUND_LINK_RADIUS || distance < 1.0)
        {
            continue;
        }
        int slot = nearCount;
        while (slot > 0 && nearDistance[slot - 1] > distance)
        {
            if (slot < sizeof(near))
            {
                near[slot] = near[slot - 1];
                nearDistance[slot] = nearDistance[slot - 1];
            }
            slot--;
        }
        if (slot < sizeof(near))
        {
            near[slot] = other;
            nearDistance[slot] = distance;
            if (nearCount < sizeof(near))
            {
                nearCount++;
            }
        }
    }
    for (int index = 0; index < nearCount; index++)
    {
        int other = near[index];
        bool out = g_GroundLinkCount[node] < RENOWN_GROUND_MAX_LINKS && IsRenownGroundRiseWalkable(g_GroundNodes[node], g_GroundNodes[other]);
        bool back = g_GroundLinkCount[other] < RENOWN_GROUND_MAX_LINKS && IsRenownGroundRiseWalkable(g_GroundNodes[other], g_GroundNodes[node]);
        bool outClear = out && IsRenownGroundWayClear(g_GroundNodes[node], g_GroundNodes[other]);
        bool backClear = false;
        if (back)
        {
            // Without a drop either way the way is the same both ways, so one
            // check does for both.
            bool level = FloatAbs(g_GroundNodes[node][2] - g_GroundNodes[other][2]) <= RENOWN_ESCORT_MAX_STEP;
            backClear = level && out ? outClear : IsRenownGroundWayClear(g_GroundNodes[other], g_GroundNodes[node]);
        }
        if (outClear)
        {
            LinkRenownGroundNodes(node, other);
        }
        if (backClear)
        {
            LinkRenownGroundNodes(other, node);
        }
    }
}

// A one-way link. False when `from` has no room for another.
bool LinkRenownGroundNodes(int from, int to)
{
    if (g_GroundLinkCount[from] >= RENOWN_GROUND_MAX_LINKS)
    {
        return false;
    }
    g_GroundLinks[from][g_GroundLinkCount[from]++] = to;
    g_GroundVersion++;
    return true;
}

// The nearest node within maxDistance, or -1.
int FindRenownGroundNode(const float spot[3], float maxDistance = RENOWN_GROUND_SNAP)
{
    int best = -1;
    float bestDistance = maxDistance;
    for (int index = 0; index < g_GroundNodeCount; index++)
    {
        float distance = GetVectorDistance(spot, g_GroundNodes[index]);
        if (distance <= bestDistance)
        {
            best = index;
            bestDistance = distance;
        }
    }
    return best;
}

// A route can start or end here: a linked node is close, or the raid counts
// straight lines.
bool IsRenownGroundSpotLinked(const float spot[3])
{
    if (g_GroundStraight)
    {
        return true;
    }
    int node = FindRenownGroundNode(spot);
    return node != -1 && g_GroundLinkCount[node] > 0;
}

// Dijkstra from `from` over the links, kept until the graph changes.
void SearchRenownGround(int from)
{
    if (from == g_GroundSearchFrom && g_GroundSearchVersion == g_GroundVersion)
    {
        return;
    }
    g_GroundSearchFrom = from;
    g_GroundSearchVersion = g_GroundVersion;
    for (int index = 0; index < g_GroundNodeCount; index++)
    {
        g_GroundDistance[index] = -1.0;
        g_GroundPrevious[index] = -1;
        g_GroundDone[index] = false;
    }
    g_GroundDistance[from] = 0.0;
    for (;;)
    {
        int current = -1;
        for (int index = 0; index < g_GroundNodeCount; index++)
        {
            if (!g_GroundDone[index] && g_GroundDistance[index] >= 0.0 && (current == -1 || g_GroundDistance[index] < g_GroundDistance[current]))
            {
                current = index;
            }
        }
        if (current == -1)
        {
            return;
        }
        g_GroundDone[current] = true;
        for (int link = 0; link < g_GroundLinkCount[current]; link++)
        {
            int next = g_GroundLinks[current][link];
            float distance = g_GroundDistance[current] + GetVectorDistance(g_GroundNodes[current], g_GroundNodes[next]);
            if (!g_GroundDone[next] && (g_GroundDistance[next] < 0.0 || distance < g_GroundDistance[next]))
            {
                g_GroundDistance[next] = distance;
                g_GroundPrevious[next] = current;
            }
        }
    }
}

// The links lead from node `from` to the node spot snaps to (a different
// one). Without a nav mesh the route planner keeps only such ends, so its
// few path tries are not spent on spots the graph cannot reach: breadcrumbs
// a robot dropped from a ledge to, or an island the start does not join.
bool IsRenownGroundReachable(int from, const float spot[3])
{
    int node = FindRenownGroundNode(spot);
    if (from == -1 || node == -1 || node == from)
    {
        return false;
    }
    SearchRenownGround(from);
    return g_GroundDistance[node] >= 0.0;
}

// The shortest walk from start to goal over the graph, into the scratch
// route (escort_path.inc). False when no walk links them; while the raid
// plans, the straight line times RENOWN_GROUND_STRAIGHT_WINDING instead.
bool BuildRenownGroundPath(const float start[3], const float goal[3], float &length)
{
    length = 0.0;
    int first = FindRenownGroundNode(start);
    int last = FindRenownGroundNode(goal);
    if (first != -1 && last != -1 && first != last)
    {
        SearchRenownGround(first);
        if (g_GroundDistance[last] >= 0.0 && KeepRenownGroundChain(start, goal, first, last))
        {
            length = g_EscortScratchLength;
            return true;
        }
    }
    if (!g_GroundStraight)
    {
        return false;
    }
    g_EscortScratchCount = 0;
    g_EscortScratchLength = 0.0;
    AddRenownEscortScratchPoint(start);
    AddRenownEscortScratchPoint(goal, true);
    length = GetVectorDistance(start, goal) * RENOWN_GROUND_STRAIGHT_WINDING;
    return true;
}

// start, the nodes from first to last, goal: into the scratch route.
bool KeepRenownGroundChain(const float start[3], const float goal[3], int first, int last)
{
    int count = 0;
    for (int node = last; node != -1 && count < RENOWN_GROUND_MAX_NODES; node = g_GroundPrevious[node])
    {
        g_GroundChain[count++] = node;
        if (node == first)
        {
            break;
        }
    }
    if (count == 0 || g_GroundChain[count - 1] != first)
    {
        return false;
    }
    g_EscortScratchCount = 0;
    g_EscortScratchLength = 0.0;
    AddRenownEscortScratchPoint(start);
    for (int step = count - 1; step >= 0; step--)
    {
        if (!AddRenownEscortScratchPoint(g_GroundNodes[g_GroundChain[step]]))
        {
            return false;
        }
    }
    return AddRenownEscortScratchPoint(goal, true) && g_EscortScratchCount >= 2;
}

// Every node a route may start or end on, for the planner's candidates.
void CollectRenownGroundSpots(ArrayList spots)
{
    EnsureRenownGroundAnchors();
    for (int index = 0; index < g_GroundNodeCount; index++)
    {
        if (g_GroundStraight || g_GroundLinkCount[index] > 0)
        {
            spots.PushArray(g_GroundNodes[index], 3);
        }
    }
}

// The admin log line naming where a plan's route came from.
void LogRenownRouteSource(const char[] what)
{
    if (IsRenownEscortNavReady())
    {
        RenownTrace("route_source", "%s nav", what);
        return;
    }
    RenownTrace("route_source", "%s ground nodes=%d anchors=%d crumbs=%d straight=%d", what, g_GroundNodeCount, g_GroundAnchorCount, g_GroundCrumbCount, g_GroundStraight);
    LogMessage("Renown %s on %s was planned without a nav mesh, over the ground graph: %d nodes (%d map anchors, %d breadcrumbs)%s", what, g_CurrentMap, g_GroundNodeCount, g_GroundAnchorCount, g_GroundCrumbCount, g_GroundStraight ? "; walks the graph does not link count as the straight line times 1.25" : "");
}

#include "renown/ground_anchors.inc"

#include "renown/ground_crumbs.inc"
