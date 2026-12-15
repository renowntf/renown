#if defined _RENOWN_RAID_FALLBACK_INCLUDED
    #endinput
#endif
#define _RENOWN_RAID_FALLBACK_INCLUDED

// Raid: the fallback when the walk bands fit fewer than
// RENOWN_RAID_MIN_POINTS control points (#100). Before it, such a raid was
// switched off for the map and the run went on with no point to capture.
// Now the missing points come from the known ground spots by straight line,
// still clear of each other and of the robots' spawn. With no spot at all
// the raid waits for ground like any objective (HoldRenownObjective); on
// its last try it gets one point on the free ground beside the RED spawn,
// so every raid has a point. Included from raid.inc.

// The spacing the fallback first asks of its points (RENOWN_RAID_SPACING),
// then this looser one: two capture rings never overlap.
#define RENOWN_RAID_FALLBACK_SPACING 350.0
// How close to a BLU spawn a point may come on the looser pass.
#define RENOWN_RAID_FALLBACK_BLUE_CLEARANCE 400.0

// Tops g_RaidPoints up to `wanted` points from what PlanRenownRaidRoute
// left there. lastTry says the objective would be off after this plan: one
// point beside the RED spawn then beats none. Returns the new point count.
int PlanRenownRaidFallback(int wanted, bool lastTry)
{
    if (wanted > RENOWN_RAID_MAX_POINTS)
    {
        wanted = RENOWN_RAID_MAX_POINTS;
    }
    bool navReady = IsRenownEscortNavReady();
    g_GroundStraight = !navReady;
    ArrayList spots = CollectRenownEscortSpots(RENOWN_ESCORT_CHAIN_SAMPLES, RENOWN_ESCORT_CHAIN_SPOTS, true);
    if (!navReady)
    {
        // The ground graph's nodes are pickups and footsteps: each is set on
        // free ground first, as the planner does with its picks.
        SnapRenownRaidFallbackSpots(spots);
    }
    int count = g_RaidPointCount;
    bool started = count > 0 || FindRenownEscortStart(spots, g_RaidStart) || GetRenownRaidFallbackStart(g_RaidStart);
    if (started)
    {
        float blues[RENOWN_ESCORT_MAX_SPAWNS][3];
        int blueCount = CollectRenownEscortTeamSpawns(view_as<int>(TFTeam_Blue), blues);
        count = AddRenownRaidFallbackPoints(spots, g_RaidStart, blues, blueCount, count, wanted, g_RaidPoints, g_RaidWalk);
        if (count == 0 && lastTry)
        {
            g_RaidPoints[0][0] = g_RaidStart[0];
            g_RaidPoints[0][1] = g_RaidStart[1];
            g_RaidPoints[0][2] = g_RaidStart[2];
            g_RaidWalk[0] = 0.0;
            count = 1;
            LogError("Renown raid on %s found no ground for a control point away from the RED spawn: point A stands beside it", g_CurrentMap);
        }
    }
    g_GroundStraight = false;
    int spotCount = spots.Length;
    delete spots;
    if (count > g_RaidPointCount)
    {
        RenownTrace("raid_fallback", "planned=%d points=%d spots=%d", g_RaidPointCount, count, spotCount);
        LogMessage("Renown raid on %s: the walk bands fit %d control points, the fallback brings the raid to %d by straight line", g_CurrentMap, g_RaidPointCount, count);
    }
    g_RaidPointCount = count;
    return count;
}

// Moves every spot onto free ground beside it and drops the ones with none.
void SnapRenownRaidFallbackSpots(ArrayList spots)
{
    float spot[3];
    float ground[3];
    for (int index = spots.Length - 1; index >= 0; index--)
    {
        spots.GetArray(index, spot, 3);
        if (FindRenownSafeSpawnCandidate(spot, ground, -1, 1.0))
        {
            spots.SetArray(index, ground, 3);
        }
        else
        {
            spots.Erase(index);
        }
    }
}

// Free ground at the first RED spawn, or where the mercs stand. False when
// the map has neither.
bool GetRenownRaidFallbackStart(float start[3])
{
    float reds[RENOWN_ESCORT_MAX_SPAWNS][3];
    float anchor[3];
    if (CollectRenownEscortTeamSpawns(view_as<int>(TFTeam_Red), reds) > 0)
    {
        anchor[0] = reds[0][0];
        anchor[1] = reds[0][1];
        anchor[2] = reds[0][2];
    }
    else if (!GetRenownEscortMercCenter(anchor))
    {
        return false;
    }
    if (!FindRenownSafeSpawnCandidate(anchor, start, -1, 1.0))
    {
        start[0] = anchor[0];
        start[1] = anchor[1];
        start[2] = anchor[2];
    }
    return true;
}

// Adds points from spots after the `count` already in ends, up to `wanted`:
// each the spot that leads furthest toward the robots' spawn at about
// RENOWN_RAID_STRAIGHT_IDEAL from the point before, at least the spacing from
// the start and every earlier point and clear of every BLU spawn. When none
// fits RENOWN_RAID_SPACING and RENOWN_ESCORT_BLUE_CLEARANCE, the looser
// RENOWN_RAID_FALLBACK_SPACING and RENOWN_RAID_FALLBACK_BLUE_CLEARANCE do.
// walks gets the straight line times RENOWN_GROUND_STRAIGHT_WINDING. No
// engine call and no roll, so a test can check it on made-up spots.
int AddRenownRaidFallbackPoints(ArrayList spots, const float start[3], float blues[RENOWN_ESCORT_MAX_SPAWNS][3], int blueCount, int count, int wanted, float[][] ends, float[] walks)
{
    bool loose = false;
    while (count < wanted)
    {
        float from[3];
        from[0] = count > 0 ? ends[count - 1][0] : start[0];
        from[1] = count > 0 ? ends[count - 1][1] : start[1];
        from[2] = count > 0 ? ends[count - 1][2] : start[2];
        float spacing = loose ? RENOWN_RAID_FALLBACK_SPACING : RENOWN_RAID_SPACING;
        float clearance = loose ? RENOWN_RAID_FALLBACK_BLUE_CLEARANCE : RENOWN_ESCORT_BLUE_CLEARANCE;
        int best = PickRenownRaidFallbackSpot(spots, start, from, blues, blueCount, count, ends, spacing, clearance);
        if (best == -1)
        {
            if (loose)
            {
                break;
            }
            loose = true;
            continue;
        }
        float spot[3];
        spots.GetArray(best, spot, 3);
        ends[count][0] = spot[0];
        ends[count][1] = spot[1];
        ends[count][2] = spot[2];
        walks[count] = GetVectorDistance(spot, from) * RENOWN_GROUND_STRAIGHT_WINDING;
        count++;
    }
    return count;
}

// The index of the best spot for the next point from `from`, or -1.
int PickRenownRaidFallbackSpot(ArrayList spots, const float start[3], const float from[3], float blues[RENOWN_ESCORT_MAX_SPAWNS][3], int blueCount, int count, float[][] ends, float spacing, float clearance)
{
    float fromBlue = blueCount > 0 ? GetRenownEscortNearestSpawn(from, blues, blueCount) : 0.0;
    int best = -1;
    float bestScore = 0.0;
    float spot[3];
    for (int index = 0; index < spots.Length; index++)
    {
        spots.GetArray(index, spot, 3);
        if (GetVectorDistance(spot, start) < spacing || IsRenownRaidFallbackCrowded(spot, count, ends, spacing))
        {
            continue;
        }
        float score = -FloatAbs(GetVectorDistance(spot, from) - RENOWN_RAID_STRAIGHT_IDEAL) * 0.5;
        if (blueCount > 0)
        {
            float spotBlue = GetRenownEscortNearestSpawn(spot, blues, blueCount);
            if (spotBlue < clearance)
            {
                continue;
            }
            score += fromBlue - spotBlue;
        }
        if (best == -1 || score > bestScore)
        {
            best = index;
            bestScore = score;
        }
    }
    return best;
}

bool IsRenownRaidFallbackCrowded(const float spot[3], int count, float[][] ends, float spacing)
{
    for (int index = 0; index < count; index++)
    {
        float point[3];
        point[0] = ends[index][0];
        point[1] = ends[index][1];
        point[2] = ends[index][2];
        if (GetVectorDistance(spot, point) < spacing)
        {
            return true;
        }
    }
    return false;
}
