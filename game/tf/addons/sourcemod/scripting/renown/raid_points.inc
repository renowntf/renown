#if defined _RENOWN_RAID_POINTS_INCLUDED
    #endinput
#endif
#define _RENOWN_RAID_POINTS_INCLUDED

// Raid: planning the control points with the Courier's route planner
// (escort_goal.inc), the same chain the Escort playlist's Civilian walks,
// with the raid's shorter walks. Included from raid.inc.

// Fills g_RaidPoints with up to `wanted` points. False when no start was
// found; g_RaidPointCount says how many fit. Without a nav mesh the points
// come from the ground graph, and a walk the graph cannot link yet counts as
// the straight line times RENOWN_GROUND_STRAIGHT_WINDING: a capture point
// only needs ground the mercs reach, not a route a bot can walk.
bool PlanRenownRaidRoute(int wanted)
{
    g_RaidPointCount = 0;
    RenownRouteBand band;
    band.minLength = RENOWN_RAID_WALK_MIN;
    band.maxLength = RENOWN_RAID_WALK_MAX;
    band.idealLength = RENOWN_RAID_WALK_IDEAL;
    band.looseMin = RENOWN_RAID_WALK_LOOSE_MIN;
    band.looseMax = RENOWN_RAID_WALK_LOOSE_MAX;
    band.straightMin = RENOWN_RAID_STRAIGHT_MIN;
    band.straightMax = RENOWN_RAID_STRAIGHT_MAX;
    band.straightIdeal = RENOWN_RAID_STRAIGHT_IDEAL;
    band.spacing = RENOWN_RAID_SPACING;
    g_GroundStraight = !IsRenownEscortNavReady();
    g_RaidPointCount = PlanRenownRouteChain(wanted < RENOWN_RAID_MAX_POINTS ? wanted : RENOWN_RAID_MAX_POINTS, band, g_RaidStart, g_RaidPoints, g_RaidWalk, "raid point");
    if (g_RaidPointCount >= RENOWN_RAID_MIN_POINTS)
    {
        LogRenownRouteSource("raid");
    }
    g_GroundStraight = false;
    return g_RaidPointCount > 0;
}

// How many mercs' worth of capture n mercs on the point give: TF2's rule
// for control points, 1 + 1/2 + ... + 1/n, counted up to
// RENOWN_RAID_RATE_PLAYERS.
float GetRenownRaidCaptureRate(int mercs)
{
    float rate = 0.0;
    int counted = mercs < RENOWN_RAID_RATE_PLAYERS ? mercs : RENOWN_RAID_RATE_PLAYERS;
    for (int merc = 1; merc <= counted; merc++)
    {
        rate += 1.0 / float(merc);
    }
    return rate;
}

// Living mercs and living robots inside the capture zone of the live point.
void CountRenownRaidZone(int &mercs, int &robots)
{
    mercs = 0;
    robots = 0;
    float radius = GetConVarFloat(g_CvarRaidRadius);
    float point[3];
    point[0] = g_RaidPoints[g_RaidCurrent][0];
    point[1] = g_RaidPoints[g_RaidCurrent][1];
    point[2] = g_RaidPoints[g_RaidCurrent][2];
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsClientInGame(client) || !IsPlayerAlive(client))
        {
            continue;
        }
        bool merc = IsRenownPlayer(client) && GetClientTeam(client) == view_as<int>(TFTeam_Red);
        bool robot = GetClientTeam(client) == view_as<int>(TFTeam_Blue);
        if ((!merc && !robot) || !IsRenownRaidInZone(client, point, radius))
        {
            continue;
        }
        if (merc)
        {
            mercs++;
        }
        else
        {
            robots++;
        }
    }
}

bool IsRenownRaidInZone(int client, const float point[3], float radius)
{
    float origin[3];
    GetClientAbsOrigin(client, origin);
    float dx = origin[0] - point[0];
    float dy = origin[1] - point[1];
    return dx * dx + dy * dy <= radius * radius && FloatAbs(origin[2] - point[2]) <= RENOWN_RAID_HEIGHT;
}
