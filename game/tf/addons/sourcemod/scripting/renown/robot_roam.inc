#if defined _RENOWN_ROBOT_ROAM_INCLUDED
    #endinput
#endif
#define _RENOWN_ROBOT_ROAM_INCLUDED

// Expeditions and the Gauntlet: the robots roam the map in small groups and
// fight whoever they meet (#163), instead of all walking to one merc.
//
// With the bomb off a TF2 robot has nothing to walk to and stands at its
// spawn. No Bot attribute makes an MvM robot roam: TF2's wander behaviour is
// compiled out, IgnoreFlag leaves it standing, and with no flag it chases
// one random merc. But TF2's MvM already shares its robots out between the
// flags there are: a robot that spawns takes the flag with the fewest robots
// behind it (the nearest of those) and keeps it (CTFBot::GetFlagToFetch,
// SetFlagTarget; a squad follows its leader). So a few hidden markers, each
// at a random place on the nav mesh, split the robots into groups that walk
// their own ways. A marker moves on to another random place, away from where
// it was and from the other markers, once a robot reaches it or after a
// while. On the way the robots shoot whoever they see, as bomb walkers do.
// The markers are the same hidden flags as Raid's and Escort's one
// (modes_objectives.inc), which keep theirs on a merc or the Civilian.
// A side quest's Sentry Buster walked to a roam marker before it was one and
// keeps that marker, so while it is after its Engineer all of them are there
// (sidequest/kinds_robots.inc).
// Included from modes.inc.

#define RENOWN_ROAM_MARKERS 4
#define RENOWN_ROAM_MARKER_NAME "renown_expedition_roam"
// A robot this near its marker has reached it.
#define RENOWN_ROAM_REACHED 300.0
// A marker no robot reaches moves on after this long anyway.
#define RENOWN_ROAM_MIN_SECONDS 20.0
#define RENOWN_ROAM_MAX_SECONDS 40.0
// A new place at least this far from every marker, when one of the tries has it.
#define RENOWN_ROAM_STEP 1200.0
#define RENOWN_ROAM_TRIES 4
// Without any place, the next try.
#define RENOWN_ROAM_RETRY_SECONDS 5.0

int g_RenownRoamMarkers[RENOWN_ROAM_MARKERS] = { INVALID_ENT_REFERENCE, ... };
float g_RenownRoamMoveAt[RENOWN_ROAM_MARKERS];
float g_RenownRoamSpots[RENOWN_ROAM_MARKERS][3];
bool g_RenownRoamPlaced[RENOWN_ROAM_MARKERS];

// ---- Rules, no game state (robot_roam_tests.inc) ----------------------------

// Raid, Escort, Civilian and Fort keep their markers; every other Expedition roams.
bool RenownRobotsRoam(RenownObjective objective)
{
    return objective != RenownObjective_Raid && objective != RenownObjective_Escort && objective != RenownObjective_Civilian && objective != RenownObjective_Fort;
}

// A marker moves on when its time is up or a robot reached it; nearestRobot
// is -1 with no robot alive.
bool ShouldRenownRoamMarkerMove(float now, float moveAt, float nearestRobot)
{
    return now >= moveAt || (nearestRobot >= 0.0 && nearestRobot < RENOWN_ROAM_REACHED);
}

// ---- The markers ------------------------------------------------------------

int GetRenownRoamMarker(int index)
{
    if (g_RenownRoamMarkers[index] == INVALID_ENT_REFERENCE)
    {
        return -1;
    }
    int entity = EntRefToEntIndex(g_RenownRoamMarkers[index]);
    if (entity == INVALID_ENT_REFERENCE || !IsValidEntity(entity))
    {
        g_RenownRoamMarkers[index] = INVALID_ENT_REFERENCE;
        return -1;
    }
    return entity;
}

int FindRenownRoamMarker(int entity)
{
    if (entity <= 0)
    {
        return -1;
    }
    for (int index = 0; index < RENOWN_ROAM_MARKERS; index++)
    {
        if (GetRenownRoamMarker(index) == entity)
        {
            return index;
        }
    }
    return -1;
}

// Every second while an Expedition or Gauntlet wave runs
// (Timer_ExpeditionPressure).
void TickRenownRoamMarkers()
{
    float now = GetGameTime();
    float goal[3];
    bool buster = GetSideQuestBusterGoal(goal);
    for (int index = 0; index < RENOWN_ROAM_MARKERS; index++)
    {
        int marker = GetRenownRoamMarker(index);
        if (marker == -1)
        {
            marker = CreateRenownRobotMarker(RENOWN_ROAM_MARKER_NAME);
            if (marker == -1)
            {
                return;
            }
            g_RenownRoamMarkers[index] = EntIndexToEntRef(marker);
            g_RenownRoamPlaced[index] = false;
            g_RenownRoamMoveAt[index] = 0.0;
        }
        bool taken = HoldRenownRobotMarkerDropped(marker);
        if (buster)
        {
            PlaceRenownRoamMarker(marker, goal);
            // It moves on as soon as the Sentry Buster is gone.
            g_RenownRoamMoveAt[index] = 0.0;
            continue;
        }
        float nearest = g_RenownRoamPlaced[index] ? GetRenownNearestRobotGap(g_RenownRoamSpots[index]) : -1.0;
        if (taken || ShouldRenownRoamMarkerMove(now, g_RenownRoamMoveAt[index], nearest))
        {
            MoveRenownRoamMarker(index, marker, now);
        }
    }
}

// How far the nearest living robot is; -1 with none.
float GetRenownNearestRobotGap(const float point[3])
{
    float nearest = -1.0;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsClientInGame(client) || !IsPlayerAlive(client) || GetClientTeam(client) != RenownRobotTeam())
        {
            continue;
        }
        float origin[3];
        GetClientAbsOrigin(client, origin);
        float gap = GetVectorDistance(origin, point);
        if (nearest < 0.0 || gap < nearest)
        {
            nearest = gap;
        }
    }
    return nearest;
}

void MoveRenownRoamMarker(int index, int marker, float now)
{
    float spot[3];
    if (!PickRenownRoamSpot(spot))
    {
        g_RenownRoamMoveAt[index] = now + RENOWN_ROAM_RETRY_SECONDS;
        return;
    }
    for (int axis = 0; axis < 3; axis++)
    {
        g_RenownRoamSpots[index][axis] = spot[axis];
    }
    g_RenownRoamPlaced[index] = true;
    g_RenownRoamMoveAt[index] = now + GetRandomFloat(RENOWN_ROAM_MIN_SECONDS, RENOWN_ROAM_MAX_SECONDS);
    PlaceRenownRoamMarker(marker, spot);
    RenownTrace("roam_marker", "%d %.0f %.0f %.0f", index, spot[0], spot[1], spot[2]);
}

void PlaceRenownRoamMarker(int marker, const float spot[3])
{
    float place[3];
    place = spot;
    place[2] += 36.0;
    TeleportEntity(marker, place, NULL_VECTOR, NULL_VECTOR);
    SetEntityRenderMode(marker, RENDER_NONE);
    HoldRenownRobotMarkerDropped(marker);
}

// A random checked nav spot (spawn_spots.inc), the first of a few tries that
// is RENOWN_ROAM_STEP from every marker, else the farthest. On a map with no
// nav spot, where a merc stands: then at least the robots find the mercs.
bool PickRenownRoamSpot(float spot[3])
{
    float bestGap = -1.0;
    for (int attempt = 0; attempt < RENOWN_ROAM_TRIES; attempt++)
    {
        float candidate[3];
        if (!FindRandomRenownNavSpawnOrigin(candidate))
        {
            break;
        }
        // Not where robots can only get to through the mercs' spawn room.
        if (!IsRenownRobotSpotOpen(candidate))
        {
            continue;
        }
        float gap = GetRenownRoamGap(candidate);
        if (bestGap < 0.0 || gap < 0.0 || gap > bestGap)
        {
            spot[0] = candidate[0];
            spot[1] = candidate[1];
            spot[2] = candidate[2];
            bestGap = gap < 0.0 ? RENOWN_ROAM_STEP : gap;
        }
        if (bestGap >= RENOWN_ROAM_STEP)
        {
            return true;
        }
    }
    return bestGap >= 0.0 || FindRenownPlayerSpot(spot, view_as<TFTeam>(RenownMercTeam()));
}

// How far the nearest placed marker is; -1 with none.
float GetRenownRoamGap(const float point[3])
{
    float nearest = -1.0;
    for (int index = 0; index < RENOWN_ROAM_MARKERS; index++)
    {
        if (!g_RenownRoamPlaced[index] || GetRenownRoamMarker(index) == -1)
        {
            continue;
        }
        float gap = GetVectorDistance(g_RenownRoamSpots[index], point);
        if (nearest < 0.0 || gap < nearest)
        {
            nearest = gap;
        }
    }
    return nearest;
}

void RemoveRenownRoamMarkers()
{
    for (int index = 0; index < RENOWN_ROAM_MARKERS; index++)
    {
        int marker = GetRenownRoamMarker(index);
        if (marker != -1)
        {
            RemoveRenownRobotMarker(marker);
        }
        g_RenownRoamMarkers[index] = INVALID_ENT_REFERENCE;
        g_RenownRoamPlaced[index] = false;
    }
}
