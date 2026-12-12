#if defined _RENOWN_ESCORT_GOAL_INCLUDED
    #endinput
#endif
#define _RENOWN_ESCORT_GOAL_INCLUDED

// How many picks a leg's far end gets, the band scaled again after each.
#define RENOWN_ROUTE_GOAL_PASSES 3

// Escort: choosing the far end of a route leg, over the nav mesh or the
// ground graph (BuildRenownEscortPath picks). The Courier's drop point, the
// Civilian's legs and the raid's control points all come from here, with the
// same rules either way. Included from escort_route.inc.

// How long a leg's walk should be and where its far end may lie.
enum struct RenownRouteBand
{
    // The path length aimed for, and the looser one accepted when nothing on
    // the map fits it.
    float minLength;
    float maxLength;
    float idealLength;
    float looseMin;
    float looseMax;
    // The straight-line distance a candidate may have from the start. Paths
    // wind, so a walk of the ideal length is a shorter straight line.
    float straightMin;
    float straightMax;
    float straightIdeal;
    // How close a candidate may come to a point it must avoid.
    float spacing;
}

void GetRenownEscortBand(RenownRouteBand band)
{
    band.minLength = RENOWN_ESCORT_ROUTE_MIN;
    band.maxLength = RENOWN_ESCORT_ROUTE_MAX;
    band.idealLength = RENOWN_ESCORT_ROUTE_IDEAL;
    band.looseMin = RENOWN_ESCORT_ROUTE_LOOSE_MIN;
    band.looseMax = RENOWN_ESCORT_ROUTE_LOOSE_MAX;
    band.straightMin = RENOWN_ESCORT_STRAIGHT_MIN;
    band.straightMax = RENOWN_ESCORT_STRAIGHT_MAX;
    band.straightIdeal = RENOWN_ESCORT_STRAIGHT_IDEAL;
    band.spacing = RENOWN_ESCORT_LEG_SPACING;
}

// Builds the path from start to goal and keeps it as the Courier's route.
bool KeepRenownEscortRouteTo(const float start[3], const float goal[3])
{
    float length;
    if (!BuildRenownEscortPath(start, goal, length))
    {
        return false;
    }
    KeepRenownEscortScratchRoute(goal);
    return true;
}

bool IsRenownRouteSpotAvoided(const float spot[3], ArrayList avoid, float spacing)
{
    if (avoid == null)
    {
        return false;
    }
    float point[3];
    for (int index = 0; index < avoid.Length; index++)
    {
        avoid.GetArray(index, point, 3);
        if (GetVectorDistance(spot, point) < spacing)
        {
            return true;
        }
    }
    return false;
}

// The far end of a leg from start: a checked ground spot whose walk fits the
// band, as far toward the robots' spawn as the length allows and at least
// band.spacing from every point in avoid (or null). goal and length get the
// pick; tried says how many candidates had a path tried.
//
// The straight band is a guess at how far a walk of the right length goes,
// and paths wind more on some maps than others. When no walk fits, the band
// is scaled by how much the tried paths wound and the pick runs again.
bool FindRenownRouteGoal(ArrayList spots, const float start[3], RenownRouteBand band, ArrayList avoid, float goal[3], float &length, int &tried)
{
    tried = 0;
    float scale = 1.0;
    for (int pass = 0; pass < RENOWN_ROUTE_GOAL_PASSES; pass++)
    {
        int passTried;
        float winding;
        bool found = TryRenownRouteGoal(spots, start, band, scale, avoid, goal, length, passTried, winding);
        tried += passTried;
        if (found)
        {
            return true;
        }
        if (winding <= 0.0)
        {
            // No path was built: another band would not help.
            return false;
        }
        float next = band.idealLength / (winding * band.straightIdeal);
        if (FloatAbs(next - scale) < 0.05)
        {
            return false;
        }
        scale = next;
    }
    return false;
}

// One pick with the straight band times scale. winding gets how many times
// longer than the straight line the built paths were on average (0 when none
// was built).
bool TryRenownRouteGoal(ArrayList spots, const float start[3], RenownRouteBand band, float scale, ArrayList avoid, float goal[3], float &length, int &tried, float &winding)
{
    winding = 0.0;
    float straightMin = band.straightMin * scale;
    float straightMax = band.straightMax * scale;
    float straightIdeal = band.straightIdeal * scale;
    float blues[RENOWN_ESCORT_MAX_SPAWNS][3];
    int blueCount = CollectRenownEscortTeamSpawns(view_as<int>(TFTeam_Blue), blues);
    float startBlue = blueCount > 0 ? GetRenownEscortNearestSpawn(start, blues, blueCount) : 0.0;
    // Over the ground graph one search from the start shows every spot it
    // can reach; a pick it cannot would only use up a try.
    bool ground = !IsRenownEscortNavReady() && !g_GroundStraight;
    int groundFrom = ground ? FindRenownGroundNode(start) : -1;

    // The best few candidates by how far they lead toward the robots and how
    // well their distance fits, with a little chance mixed in so the route
    // changes from one plan to the next.
    int picks[RENOWN_ESCORT_ROUTE_TRIES];
    float scores[RENOWN_ESCORT_ROUTE_TRIES];
    int pickCount = 0;
    float spot[3];
    for (int index = 0; index < spots.Length; index++)
    {
        spots.GetArray(index, spot, 3);
        float straight = GetVectorDistance(spot, start);
        if (straight < straightMin || straight > straightMax || IsRenownRouteSpotAvoided(spot, avoid, band.spacing))
        {
            continue;
        }
        if (ground && !IsRenownGroundReachable(groundFrom, spot))
        {
            continue;
        }
        float score = GetRandomFloat(0.0, 400.0) - FloatAbs(straight - straightIdeal) * 0.5;
        if (blueCount > 0)
        {
            float spotBlue = GetRenownEscortNearestSpawn(spot, blues, blueCount);
            if (spotBlue < RENOWN_ESCORT_BLUE_CLEARANCE)
            {
                continue;
            }
            score += startBlue - spotBlue;
        }
        int slot = pickCount;
        while (slot > 0 && scores[slot - 1] < score)
        {
            if (slot < RENOWN_ESCORT_ROUTE_TRIES)
            {
                picks[slot] = picks[slot - 1];
                scores[slot] = scores[slot - 1];
            }
            slot--;
        }
        if (slot < RENOWN_ESCORT_ROUTE_TRIES)
        {
            picks[slot] = index;
            scores[slot] = score;
            if (pickCount < RENOWN_ESCORT_ROUTE_TRIES)
            {
                pickCount++;
            }
        }
    }

    tried = pickCount;
    bool found = false;
    float bestDiff = 0.0;
    float windingSum = 0.0;
    int built = 0;
    for (int pick = 0; pick < pickCount; pick++)
    {
        spots.GetArray(picks[pick], spot, 3);
        float candidate[3];
        float walk;
        if (!FindRenownSafeSpawnCandidate(spot, candidate, -1, 1.0) || !BuildRenownEscortPath(start, candidate, walk))
        {
            continue;
        }
        float straight = GetVectorDistance(candidate, start);
        if (straight > 1.0)
        {
            windingSum += walk / straight;
            built++;
            winding = windingSum / float(built);
        }
        bool strict = walk >= band.minLength && walk <= band.maxLength;
        float diff = FloatAbs(walk - band.idealLength);
        if (strict || (walk >= band.looseMin && walk <= band.looseMax && (!found || diff < bestDiff)))
        {
            found = true;
            bestDiff = diff;
            length = walk;
            goal[0] = candidate[0];
            goal[1] = candidate[1];
            goal[2] = candidate[2];
            if (strict)
            {
                return true;
            }
        }
    }
    return found;
}

// A chain of up to `wanted` leg ends from free ground beside the RED spawn
// (into start): each leg starts where the last ended, heads on toward the
// robots' spawn and ends clear of the start and every earlier end. ends and
// walks get each end and its walk. Returns how many fit; `what` names them
// in the log.
int PlanRenownRouteChain(int wanted, RenownRouteBand band, float start[3], float[][] ends, float[] walks, const char[] what)
{
    ArrayList spots = CollectRenownEscortSpots(RENOWN_ESCORT_CHAIN_SAMPLES, RENOWN_ESCORT_CHAIN_SPOTS, true);
    int count = 0;
    if (FindRenownEscortStart(spots, start))
    {
        ArrayList avoid = new ArrayList(3);
        avoid.PushArray(start, 3);
        float from[3];
        from = start;
        while (count < wanted)
        {
            float goal[3];
            float length;
            int tried;
            if (!FindRenownRouteGoal(spots, from, band, avoid, goal, length, tried))
            {
                LogMessage("Renown found no %s %d on %s: %d candidates had a path tried, none %.0f to %.0f units of walking on", what, count + 1, g_CurrentMap, tried, band.looseMin, band.looseMax);
                break;
            }
            ends[count][0] = goal[0];
            ends[count][1] = goal[1];
            ends[count][2] = goal[2];
            walks[count] = length;
            count++;
            avoid.PushArray(goal, 3);
            from = goal;
        }
        delete avoid;
    }
    delete spots;
    return count;
}
