#if defined _RENOWN_MERC_SPAWNS_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_MERC_SPAWNS_TESTS_INCLUDED

// Mercs at random spots and the spawn room's limit (merc_spawns.inc, #98).
// Included from exp_tests.inc.

// The Expedition spawn suites: robots, then mercs. Called from tests.inc.
void RunRenownExpeditionSpawnTests()
{
    // Defined in exp_doors_tests.inc: the stages of a normal map.
    RunRenownTestSuite("expedition stage doors", RenownTest_ExpeditionStageDoors);
    RunRenownTestSuite("expedition spawns", RenownTest_ExpeditionSpawns);
    RunRenownTestSuite("merc spawn rules", RenownTest_MercSpawnRules);
    RunRenownTestSuite("merc spawns on the map", RenownTest_MercSpawnsLive);
}

public void RenownTest_MercSpawnRules()
{
    char defaults[128];
    g_CvarMercSpawns.GetDefault(defaults, sizeof(defaults));
    AssertTrue("random starts: a plain Expedition", RenownRandomSpawnsOn(true, RenownObjective_None, defaults));
    AssertTrue("random starts: a Gauntlet", RenownRandomSpawnsOn(true, RenownObjective_Gauntlet, defaults));
    AssertFalse("random starts: not a Raid", RenownRandomSpawnsOn(true, RenownObjective_Raid, defaults));
    AssertFalse("random starts: not an Escort", RenownRandomSpawnsOn(true, RenownObjective_Escort, defaults));
    AssertFalse("random starts: never in a Mission", RenownRandomSpawnsOn(false, RenownObjective_None, defaults));

    AssertTrue("a class change at the base stays there", RenownMercSpawnStays(false, true));
    AssertFalse("a respawn after a death does not", RenownMercSpawnStays(true, true));
    AssertFalse("a first spawn does not", RenownMercSpawnStays(false, false));

    AssertTrue("the room's clock goes up inside", RenownExpNear(RenownSpawnRoomSpent(4.0, true, 1.0), 5.0));
    AssertTrue("and down outside, one for one", RenownExpNear(RenownSpawnRoomSpent(4.0, false, 1.0), 3.0));
    AssertTrue("never under 0", RenownExpNear(RenownSpawnRoomSpent(0.5, false, 1.0), 0.0));
    AssertTrue("the limit", RenownExpNear(RenownSpawnRoomLimit(25.0, 60.0, false), 25.0));
    AssertTrue("the limit after using the station", RenownExpNear(RenownSpawnRoomLimit(25.0, 60.0, true), 60.0));
    AssertTrue("the station never shortens it", RenownExpNear(RenownSpawnRoomLimit(25.0, 10.0, true), 25.0));
    AssertTrue("0 is no limit, station or not", RenownExpNear(RenownSpawnRoomLimit(0.0, 60.0, true), 0.0));

    AssertTrue("under a range", RenownExpNear(GetRenownGapToRange(-5.0, 0.0, 10.0), 5.0));
    AssertTrue("in a range", RenownExpNear(GetRenownGapToRange(5.0, 0.0, 10.0), 0.0));
    AssertTrue("over a range", RenownExpNear(GetRenownGapToRange(12.0, 0.0, 10.0), 2.0));

    ArrayList points = new ArrayList(3);
    float here[3], beside[3], far[3];
    beside[0] = 100.0;
    far[0] = 1000.0;
    float none = GetRenownNearestPoint(points, here);
    AddRenownMercPoint(points, here, RENOWN_MERC_PATH_GAP);
    AddRenownMercPoint(points, beside, RENOWN_MERC_PATH_GAP);
    AddRenownMercPoint(points, far, RENOWN_MERC_PATH_GAP);
    int count = points.Length;
    float nearest = GetRenownNearestPoint(points, beside);
    delete points;
    AssertTrue("no points: no distance", none < 0.0);
    AssertEq("a point beside another adds nothing", count, 2);
    AssertTrue("the nearest point", RenownExpNear(nearest, 100.0));

    // The line of one_per_tick.inc, with a user ID nobody has.
    ArrayList line;
    QueueRenownTickWork(line, 999999);
    QueueRenownTickWork(line, 999999);
    int waiting = line.Length;
    int taken = TakeRenownTickWork(line);
    int left = line.Length;
    delete line;
    AssertEq("a merc waits in the line once", waiting, 1);
    AssertEq("one who left is passed over", taken, 0);
    AssertEq("and is off the line", left, 0);
}

// On the map that is up: a merc is moved to a spot that keeps every rule, or
// stays where TF2 put them.
public void RenownTest_MercSpawnsLive()
{
    RenownMode savedMode = g_Mode;
    g_Mode = Mode_Expedition;
    ResetRenownMercSpawnPoints();
    int merc = CreateRenownExpTestMerc("P2");
    if (merc <= 0)
    {
        g_Mode = savedMode;
        AssertTrue("a stand-in merc is on RED", false);
        return;
    }
    float home[3], spot[3];
    GetClientAbsOrigin(merc, home);
    bool startsHome = IsRenownMercHome(merc);
    bool suited = ReadRenownMercSpawnMap();
    bool moved = MoveRenownMercToRandomSpot(merc);
    GetClientAbsOrigin(merc, spot);
    float gone = GetVectorDistance(home, spot);
    bool stillHome = IsRenownMercHome(merc);
    bool open = IsRenownNavSpotOpen(spot);
    ReadRenownMercSpawnRobots();
    bool inRange = moved && IsRenownMercSpotInRange(spot);
    bool seen = moved && IsRenownMercSpotSeen(spot);
    float stand[3];
    bool stands = moved && FindRenownSpotAt(spot, stand, merc, 1.0);
    float path = GetRenownNearestPoint(g_MercPathPoints, spot);

    // Too long in the room: out, with only the warning's time for a way back.
    TeleportEntity(merc, home, NULL_VECTOR, NULL_VECTOR);
    float limit = g_CvarSpawnRoomLimit.FloatValue;
    g_MercRoomSpent[merc] = 0.0;
    TickRenownMercInRoom(merc, true);
    float counted = g_MercRoomSpent[merc];
    MoveRenownMercOutOfRoom(merc, limit);
    float left = limit - g_MercRoomSpent[merc];
    TickRenownMercInRoom(merc, false);
    float between = g_MercRoomSpent[merc];

    // No places: the merc stays at the map's own spawn.
    TeleportEntity(merc, home, NULL_VECTOR, NULL_VECTOR);
    g_MercSpawnMap = MercSpawnMap_Refused;
    bool refusedMoved = MoveRenownMercToRandomSpot(merc);

    PrintToServer("%s INFO merc spawns on %s: suited=%d moved=%d, %.0f units from the spawn, %.0f from the bomb path", RENOWN_TEST_TAG, g_CurrentMap, suited, moved, gone, path);
    if (IsClientInGame(merc))
    {
        ClearRenownSession(merc);
        KickClientEx(merc, "Renown test");
    }
    ResetRenownMercSpawns();
    g_Mode = savedMode;

    AssertTrue("TF2 spawns a merc at the base", startsHome);
    AssertTrue("a map that does not suit moves nobody", suited || !moved);
    AssertTrue("not moved: still where TF2 put them", moved || gone < 1.0);
    AssertTrue("moved: out of the base", !moved || !stillHome);
    AssertTrue("moved: on the walk network", !moved || open);
    // The spot is 2 units over the place that was checked.
    AssertTrue("moved: near the bomb path, far from robots", !moved || inRange || path <= g_CvarMercSpawnPathMax.FloatValue + 128.0);
    AssertFalse("moved: no robot or robot spawn point sees it", seen);
    AssertTrue("moved: room to stand", !moved || stands);
    AssertTrue("a second in the room counts", RenownExpNear(counted, RENOWN_MERC_ROOM_EVERY));
    AssertTrue("back in the room at once: the warning's time only", RenownExpNear(left, g_CvarSpawnRoomWarn.FloatValue));
    AssertTrue("between waves the clock is clear", RenownExpNear(between, 0.0));
    AssertFalse("a refused map moves nobody", refusedMoved);
}
