#if defined _RENOWN_ESCORT_ROUTE_INCLUDED
    #endinput
#endif
#define _RENOWN_ESCORT_ROUTE_INCLUDED

// Escort: planning the route, over the nav mesh or, on a map without one,
// over the ground graph of map anchors and breadcrumbs (ground_graph.inc).
// Included from escort.inc.

// ---- Route --------------------------------------------------------------------

// The two ends and the path between them, into g_EscortWaypoints. The start
// is the checked ground spot nearest a RED spawn but outside the spawn room;
// the drop point is a checked ground spot about RENOWN_ESCORT_ROUTE_IDEAL
// units of path away, as far toward the robots' spawn as the length allows.
bool PlanRenownEscortRoute()
{
    ArrayList spots = CollectRenownEscortSpots();
    float start[3];
    bool planned = FindRenownEscortStart(spots, start) && FindRenownEscortDestination(spots, start);
    delete spots;
    return planned;
}

#include "renown/escort_path.inc"

#include "renown/ground_graph.inc"

#include "renown/escort_goal.inc"

#include "renown/escort_vip_legs.inc"

// Known-good ground spots: the persisted spawn cache, topped up with fresh
// samples of the nav mesh itself. A sample through the cache gives the same
// few spots back, and on a new map the Courier had no drop point (#912).
// Every other sample takes a nav place (spawn_spots.inc) first, the rest a
// hiding spot first: many nav meshes have hiding spots in few places or none.
// Every spot must be on the walk network, or no path leads there (#164).
// Without a nav mesh the spots are the ground graph's nodes.
ArrayList CollectRenownEscortSpots(int extraSamples = RENOWN_ESCORT_EXTRA_SAMPLES)
{
    ArrayList spots = new ArrayList(3);
    if (!IsRenownEscortNavReady())
    {
        CollectRenownGroundSpots(spots);
        return spots;
    }
    float spot[3];
    if (g_RenownSpawnLocations != null)
    {
        for (int index = 0; index < g_RenownSpawnLocations.Length; index++)
        {
            GetRenownSpawnLocation(index, spot);
            spots.PushArray(spot, 3);
        }
    }
    for (int sample = 0; sample < extraSamples && spots.Length < RENOWN_ESCORT_CHAIN_SPOTS; sample++)
    {
        bool placeFirst = sample % 2 == 0;
        if (SampleRenownEscortSpot(placeFirst, spot) || SampleRenownEscortSpot(!placeFirst, spot))
        {
            spots.PushArray(spot, 3);
        }
    }
    return spots;
}

// One checked spot from the nav mesh: a nav place or a hiding spot.
static bool SampleRenownEscortSpot(bool place, float spot[3])
{
    float raw[3];
    bool found = place ? GetRandomRenownNavPlace(raw) : GetRandomRenownRawNavPosition(raw);
    return found && FindRenownSafeSpawnCandidate(raw, spot, -1, 1.0) && IsRenownNavSpotOpen(spot);
}

int CollectRenownEscortTeamSpawns(int team, float origins[RENOWN_ESCORT_MAX_SPAWNS][3])
{
    int count = 0;
    int entity = -1;
    while ((entity = FindEntityByClassname(entity, "info_player_teamspawn")) != -1 && count < RENOWN_ESCORT_MAX_SPAWNS)
    {
        if (GetRenownSpawnPointTeam(entity) != team)
        {
            continue;
        }
        if (GetRenownSpawnEntityOrigin(entity, origins[count]))
        {
            count++;
        }
    }
    return count;
}

float GetRenownEscortNearestSpawn(const float origin[3], float spawns[RENOWN_ESCORT_MAX_SPAWNS][3], int count)
{
    float nearest = -1.0;
    for (int index = 0; index < count; index++)
    {
        float distance = GetVectorDistance(origin, spawns[index]);
        if (nearest < 0.0 || distance < nearest)
        {
            nearest = distance;
        }
    }
    return nearest;
}

bool GetRenownEscortMercCenter(float center[3])
{
    int count = 0;
    center[0] = 0.0;
    center[1] = 0.0;
    center[2] = 0.0;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsRenownEscortMerc(client) || !IsPlayerAlive(client))
        {
            continue;
        }
        float position[3];
        GetClientAbsOrigin(client, position);
        AddVectors(center, position, center);
        count++;
    }
    if (count == 0)
    {
        return false;
    }
    ScaleVector(center, 1.0 / float(count));
    return true;
}

bool FindRenownEscortStart(ArrayList spots, float start[3])
{
    float reds[RENOWN_ESCORT_MAX_SPAWNS][3];
    int redCount = CollectRenownEscortTeamSpawns(view_as<int>(TFTeam_Red), reds);
    float anchor[3];
    if (redCount > 0)
    {
        int pick = GetRandomInt(0, redCount - 1);
        anchor[0] = reds[pick][0];
        anchor[1] = reds[pick][1];
        anchor[2] = reds[pick][2];
    }
    else if (!GetRenownEscortMercCenter(anchor))
    {
        LogError("Renown escort found no RED spawn and no merc on %s", g_CurrentMap);
        return false;
    }
    for (int attempt = 0; attempt < 8; attempt++)
    {
        int best = -1;
        float bestDistance = 0.0;
        float spot[3];
        for (int index = 0; index < spots.Length; index++)
        {
            spots.GetArray(index, spot, 3);
            float distance = GetVectorDistance(spot, anchor);
            if (distance < RENOWN_ESCORT_START_CLEARANCE)
            {
                continue;
            }
            if (best == -1 || distance < bestDistance)
            {
                best = index;
                bestDistance = distance;
            }
        }
        if (best == -1)
        {
            break;
        }
        spots.GetArray(best, spot, 3);
        spots.Erase(best);
        if (FindRenownSafeSpawnCandidate(spot, start, -1, 1.0) && IsRenownRouteGroundAt(start))
        {
            return true;
        }
    }
    LogError("Renown escort found no free ground near the RED spawn on %s", g_CurrentMap);
    return false;
}

bool FindRenownEscortDestination(ArrayList spots, const float start[3])
{
    RenownRouteBand band;
    GetRenownEscortBand(band);
    float goal[3];
    float length;
    int tried;
    if (!FindRenownRouteGoal(spots, start, band, null, goal, length, tried) || !KeepRenownEscortRouteTo(start, goal))
    {
        LogError("Renown escort found no drop point %.0f to %.0f units of path from the start on %s (%d candidates tried)", RENOWN_ESCORT_ROUTE_LOOSE_MIN, RENOWN_ESCORT_ROUTE_LOOSE_MAX, g_CurrentMap, tried);
        return false;
    }
    return true;
}

// A route can start here: on the nav mesh, or on a linked ground graph node.
bool IsRenownRouteGroundAt(const float spot[3])
{
#if defined _navmesh_included
    if (IsRenownEscortNavReady())
    {
        return NavMesh_GetNearestArea(spot, false, 300.0) != INVALID_NAV_AREA;
    }
#endif
    return IsRenownGroundSpotLinked(spot);
}
