#if defined _RENOWN_RAID_FALLBACK_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_RAID_FALLBACK_TESTS_INCLUDED

// The raid's fallback points (raid_fallback.inc, #100): a raid whose walk
// bands fit fewer than 3 points still gets its points.
//   - On made-up spots: the picks lead toward the robots, keep their
//     spacing and clear the BLU spawn, take the looser pass when the strict
//     one finds nothing and keep the points the planner already placed.
//   - On the map that is up, without a nav mesh: with no ground the raid
//     waits, and on its last try it still gets one point; with the map's
//     anchors every fallback point stands on the ground.
// Included from tests.inc.

public void RenownTest_RaidFallbackPoints()
{
    float start[3] = { 0.0, 0.0, 0.0 };
    float blues[RENOWN_ESCORT_MAX_SPAWNS][3];
    blues[0][0] = 4000.0;
    float ends[RENOWN_RAID_MAX_POINTS][3];
    float walks[RENOWN_RAID_MAX_POINTS];

    ArrayList spots = new ArrayList(3);
    PushRenownTestSpot(spots, 300.0, 0.0);
    PushRenownTestSpot(spots, 1000.0, 0.0);
    PushRenownTestSpot(spots, 2000.0, 0.0);
    PushRenownTestSpot(spots, 1000.0, 800.0);
    PushRenownTestSpot(spots, 3500.0, 0.0);
    int count = AddRenownRaidFallbackPoints(spots, start, blues, 1, 0, 3, ends, walks);
    bool spaced = true;
    bool clear = true;
    for (int index = 0; index < count; index++)
    {
        spaced = spaced && GetVectorDistance(ends[index], start) >= RENOWN_RAID_SPACING;
        clear = clear && GetVectorDistance(ends[index], blues[0]) >= RENOWN_ESCORT_BLUE_CLEARANCE;
        for (int other = 0; other < index; other++)
        {
            spaced = spaced && GetVectorDistance(ends[index], ends[other]) >= RENOWN_RAID_SPACING;
        }
    }
    AssertEq("three spots fit: three points", count, 3);
    AssertTrue("the first point leads furthest toward the robots", ends[0][0] == 2000.0 && ends[0][1] == 0.0);
    AssertTrue("its walk is the straight line times the winding", FloatAbs(walks[0] - 2000.0 * RENOWN_GROUND_STRAIGHT_WINDING) < 0.5);
    AssertTrue("every point keeps the raid's spacing from the start and the others", spaced);
    AssertTrue("no point stands near the BLU spawn", clear);

    // Planned already: point A stays, the fallback adds after it.
    int kept = AddRenownRaidFallbackPoints(spots, start, blues, 1, 1, 2, ends, walks);
    AssertEq("a planned point is kept and one more added", kept, 2);
    AssertTrue("the planned point stays where it was", ends[0][0] == 2000.0 && ends[0][1] == 0.0);
    delete spots;

    // Only spots the strict pass refuses: too near the start or the BLU spawn.
    ArrayList tight = new ArrayList(3);
    PushRenownTestSpot(tight, 300.0, 0.0);
    PushRenownTestSpot(tight, 3500.0, 0.0);
    int loose = AddRenownRaidFallbackPoints(tight, start, blues, 1, 0, 3, ends, walks);
    AssertEq("the looser pass still finds a point", loose, 1);
    AssertTrue("it is the one clear of the start's ring", ends[0][0] == 3500.0);
    delete tight;

    ArrayList none = new ArrayList(3);
    AssertEq("no spots: no fallback point", AddRenownRaidFallbackPoints(none, start, blues, 1, 0, 3, ends, walks), 0);
    delete none;
}

void PushRenownTestSpot(ArrayList spots, float x, float y)
{
    float spot[3];
    spot[0] = x;
    spot[1] = y;
    spots.PushArray(spot, 3);
}

public void RenownTest_RaidFallbackOnMap()
{
    // No ground at all: the raid waits, then its last try gets a point.
    ResetRenownGround();
    g_GroundAnchorsDone = true;
    g_RaidPointCount = 0;
    int waiting = PlanRenownRaidFallback(RENOWN_RAID_MIN_POINTS, false);
    g_RaidPointCount = 0;
    int lastTry = PlanRenownRaidFallback(RENOWN_RAID_MIN_POINTS, true);
    float anchor[3];
    bool hasStart = GetRenownRaidFallbackStart(anchor);

    // The map's own anchors: every fallback point on the ground.
    ResetRenownGround();
    EnsureRenownGroundAnchors();
    g_RaidPointCount = 0;
    int placed = PlanRenownRaidFallback(RENOWN_RAID_MAX_POINTS, false);
    bool onGround = true;
    bool spaced = true;
    for (int index = 0; index < placed; index++)
    {
        onGround = onGround && IsRenownTestGroundSpot(g_RaidPoints[index]);
        for (int other = 0; other < index; other++)
        {
            spaced = spaced && GetVectorDistance(g_RaidPoints[index], g_RaidPoints[other]) >= RENOWN_RAID_FALLBACK_SPACING;
        }
    }
    PrintToServer("%s raid fallback on %s: no ground %d then %d (RED spawn or merc %d), anchors %d points", RENOWN_TEST_TAG, g_CurrentMap, waiting, lastTry, hasStart, placed);
    ClearRenownNoNavTestPlans();

    AssertEq("no ground: the raid waits for some", waiting, 0);
    AssertEq("no ground, last try: one point beside the RED spawn", lastTry, hasStart ? 1 : 0);
    AssertTrue("the map's anchors give fallback points", placed > 0);
    AssertTrue("every fallback point stands on the ground inside the world", onGround);
    AssertTrue("fallback points never share a capture ring", spaced);
}
