#if defined _RENOWN_OBJECTIVE_GROUND_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_OBJECTIVE_GROUND_TESTS_INCLUDED

// Escort and Raid on a map without a nav mesh, on the map that is up. The
// test build has no navmesh plugin, so the planners take the ground graph
// (ground_graph.inc), as on a workshop map with no .nav file:
//   - with no ground at all both refuse, and the round still has an
//     objective: Protect the Engineers stands in while the plan waits, then
//     the objective is off and the run is a plain Expedition;
//   - with the map's own anchors (pickups, control points, path_track) the
//     raid plans its points, and any Escort leg it plans is on the ground.
// The graph and the plans are cleared again after. Included from tests.inc.

// Plans the raid tries before it must have its points (the game tries
// again each wave; a plan scores its picks with a roll).
#define RENOWN_NO_NAV_RAID_TRIES 8

public void RenownTest_NoNavObjectiveHold()
{
    bool navReady = IsRenownEscortNavReady();
    ResetRenownGround();
    // No map anchors and no breadcrumbs: nothing to plan on.
    g_GroundAnchorsDone = true;
    ArrayList spots = CollectRenownEscortSpots();
    int emptySpots = spots.Length;
    delete spots;
    bool raidRefused = !PlanRenownRaidRoute(RENOWN_RAID_MIN_POINTS) && g_RaidPointCount == 0;
    bool escortRefused = !PlanRenownVipLegs(1) && g_VipLegCount == 0;
    bool courierRefused = !PlanRenownEscortRoute();

    // The objective's fallback, as StartRenownRaid and StartRenownVip run it.
    RenownObjective keptOff = g_RenownObjectiveOff;
    int keptWaits = g_RenownObjectiveWaits;
    bool keptStandIn = g_RenownObjectiveStandIn;
    g_RenownObjectiveOff = RenownObjective_None;
    ClearRenownObjectiveHold();
    bool standsIn = true;
    for (int tries = 1; tries < RENOWN_OBJECTIVE_GROUND_WAVES; tries++)
    {
        HoldRenownObjective(RenownObjective_Escort, "test: no ground route");
        standsIn = standsIn && g_RenownObjectiveStandIn && g_RenownObjectiveOff == RenownObjective_None;
    }
    HoldRenownObjective(RenownObjective_Escort, "test: no ground route");
    bool switchedOff = g_RenownObjectiveOff == RenownObjective_Escort && !g_RenownObjectiveStandIn;
    g_RenownObjectiveOff = keptOff;
    g_RenownObjectiveWaits = keptWaits;
    g_RenownObjectiveStandIn = keptStandIn;
    ClearRenownNoNavTestPlans();

    AssertFalse("the test build has no nav mesh, as a map without a .nav file", navReady);
    AssertEq("no ground: no route ends", emptySpots, 0);
    AssertTrue("no ground: the raid plans no points", raidRefused);
    AssertTrue("no ground: the Escort plans no leg", escortRefused);
    AssertTrue("no ground: the Courier plans no route", courierRefused);
    AssertTrue("Protect the Engineers stands in while the plan waits", standsIn);
    AssertTrue("after the last try the objective is off: a plain Expedition", switchedOff);
}

public void RenownTest_NoNavObjectiveAnchors()
{
    ResetRenownGround();
    EnsureRenownGroundAnchors();
    int anchors = g_GroundAnchorCount;
    ArrayList spots = CollectRenownEscortSpots();
    int groundSpots = spots.Length;
    delete spots;

    // The plan is random (escort_goal.inc scores its picks with a roll) and the
    // game plans again each wave, so a short plan is tried again here too.
    bool raidPlanned = false;
    bool raidOnGround = true;
    int raidPoints = 0;
    int raidTries = 0;
    while (!raidPlanned && raidTries < RENOWN_NO_NAV_RAID_TRIES)
    {
        raidTries++;
        raidPlanned = PlanRenownRaidRoute(RENOWN_RAID_MAX_POINTS) && g_RaidPointCount >= RENOWN_RAID_MIN_POINTS;
        raidPoints = g_RaidPointCount;
        for (int index = 0; index < raidPoints; index++)
        {
            raidOnGround = raidOnGround && IsRenownTestGroundSpot(g_RaidPoints[index]);
        }
    }

    bool escortPlanned = PlanRenownVipLegs(RENOWN_VIP_MAX_LEGS);
    int legs = g_VipLegCount;
    bool legsOnGround = true;
    for (int leg = 0; leg < legs; leg++)
    {
        legsOnGround = legsOnGround && IsRenownTestGroundSpot(g_VipLegEnds[leg])
            && g_VipLegWalk[leg] >= RENOWN_ESCORT_ROUTE_LOOSE_MIN && g_VipLegWalk[leg] <= RENOWN_ESCORT_ROUTE_LOOSE_MAX;
    }
    PrintToServer("%s no nav mesh on %s: %d map anchors, %d route ends, raid %d points in %d tries, escort %d legs", RENOWN_TEST_TAG, g_CurrentMap, anchors, groundSpots, raidPoints, raidTries, legs);
    ClearRenownNoNavTestPlans();

    AssertTrue("the map's pickups and tracks give ground anchors", anchors > 0);
    AssertTrue("the anchors give route ends", groundSpots > 0);
    AssertTrue("the raid plans its points on the anchors", raidPlanned);
    AssertTrue("every raid point stands on the ground inside the world", raidOnGround);
    AssertTrue("an Escort leg is planned or the objective holds", escortPlanned == (legs > 0));
    AssertTrue("every Escort drop point stands on the ground, a walk in the band", legsOnGround);
}

// The ground under the spot passes the spawn checks (a slim hull, as the
// graph's nodes), inside the world.
bool IsRenownTestGroundSpot(const float point[3])
{
    float ground[3];
    return !IsRenownSpotOutsideWorld(point) && FindRenownSafeSpawnCandidate(point, ground, -1, 0.75, true);
}

void ClearRenownNoNavTestPlans()
{
    ResetRenownGround();
    g_RaidPointCount = 0;
    g_VipLegCount = 0;
    g_EscortWaypointCount = 0;
}
