#if defined _RENOWN_EXP_TESTS_SPAWNS_INCLUDED
    #endinput
#endif
#define _RENOWN_EXP_TESTS_SPAWNS_INCLUDED

// Free-for-all Expeditions: the spawn picker on the map that is up. Needs the
// map's nav mesh. Included from exp_tests.inc. The shared spot rules
// (items, player spots) are spawn_spots_tests.inc.

public void RenownTest_ExpeditionSpawns()
{
    RenownMode savedMode = g_Mode;
    float savedDistance = g_CvarExpSpawnDistance.FloatValue;
    g_Mode = Mode_Expedition;
    ResetRenownExpeditionSpawns();
    LoadRenownNavPlaces();
    int places = g_RenownNavPlaces.Length;
    int merc = CreateRenownExpTestMerc("P1");
    float home[3];
    if (merc > 0)
    {
        GetClientAbsOrigin(merc, home);
    }
    float dest[3], place[3];
    bool nearRefused = !IsRenownExpeditionSpawnOk(home, dest, -1, 1.0);
    bool picked = PickRenownExpeditionPlace(place, -1, RENOWN_TIER_MAX_SCALE);
    float pickedDistance = GetRenownNearestMercDistance(place);
    bool pickedSeen = IsRenownSeenByMerc(place, RENOWN_TIER_MAX_SCALE);
    float hullMins[3] = { -24.0, -24.0, 0.0 };
    float hullMaxs[3] = { 24.0, 24.0, 82.0 };
    bool pickedInRoom = IsRenownSpawnRoomPosition(place, hullMins, hullMaxs) || IsRenownHurtPosition(place, hullMins, hullMaxs);
    // The second look, at half the distance, still keeps away and hidden.
    float nearPlace[3];
    bool nearHalfRefused = !IsRenownExpeditionSpawnOk(home, dest, -1, 1.0, RENOWN_EXP_SPAWN_NEAR_SHARE);
    bool nearPicked = PickRenownExpeditionPlace(nearPlace, -1, RENOWN_TIER_MAX_SCALE, RENOWN_EXP_SPAWN_NEAR_SHARE);
    float nearDistance = GetRenownNearestMercDistance(nearPlace);
    bool nearSeen = IsRenownSeenByMerc(nearPlace, RENOWN_TIER_MAX_SCALE);

    // Ambush range first: when a place within 2.5 times the distance passes
    // and the picker can check every such place, the pick is one of them.
    int ambushTried, ambushOk;
    // The mercs the picker reads once give the distance asked from the game.
    ReadRenownSpawnMercs();
    int mercsRead = g_ExpSpawnMercCount;
    float readGap;
    for (int index = 0; index < places; index++)
    {
        float row[4], point[3], stand[3];
        g_RenownNavPlaces.GetArray(index, row, 4);
        point[0] = row[0];
        point[1] = row[1];
        point[2] = row[2];
        float gap = FloatAbs(GetRenownReadMercDistance(point) - GetRenownNearestMercDistance(point));
        readGap = gap > readGap ? gap : readGap;
        if (row[3] < RENOWN_SPOT_HULL_WIDTH * RENOWN_TIER_MAX_SCALE || !IsRenownAmbushRange(GetRenownNearestMercDistance(point)))
        {
            continue;
        }
        ambushTried++;
        if (IsRenownExpeditionSpawnOk(point, stand, -1, RENOWN_TIER_MAX_SCALE))
        {
            ambushOk++;
        }
    }
    g_ExpSpawnMercCount = 0;
    float noMercs = GetRenownReadMercDistance(home);
    float ambushPlace[3];
    delete g_ExpSpawnRecent;
    bool ambushPicked = PickRenownExpeditionPlace(ambushPlace, -1, RENOWN_TIER_MAX_SCALE);
    float ambushDistance = GetRenownNearestMercDistance(ambushPlace);
    bool ambushExpected = ambushOk > 0 && ambushTried <= RENOWN_EXP_SPAWN_SAMPLES;
    float minDistance = g_CvarExpSpawnDistance.FloatValue;
    float ambushMax = minDistance * RENOWN_EXP_AMBUSH_SHARE;
    // The step visits every place once, whatever the count.
    bool stepsCover = true;
    int counts[5] = { 1, 7, 97, 476, 8633 };
    for (int test = 0; test < sizeof(counts); test++)
    {
        int step = GetRenownPlaceStep(counts[test]);
        int seen;
        int at;
        for (int visit = 0; visit < counts[test]; visit++)
        {
            at = (at + step) % counts[test];
            if (at == 0)
            {
                seen = visit + 1;
                break;
            }
        }
        stepsCover = stepsCover && seen == counts[test];
    }

    // The group: the next robots come around the same place. Each pick tries
    // 8 random points in the ring, and a place on a ledge can have no room
    // around it; the game then starts a new group elsewhere, so the test
    // tries a few places the same way.
    float buddy[3];
    float anchor[3];
    anchor = place;
    bool grouped;
    for (int round = 0; round < 6 && !grouped; round++)
    {
        if (round > 0 && !PickRenownExpeditionPlace(anchor, -1, RENOWN_TIER_MAX_SCALE))
        {
            continue;
        }
        g_ExpGroupAnchor = anchor;
        grouped = PickRenownGroupPlace(buddy, -1, 1.0);
    }
    float groupGap = GetVectorDistance(buddy, anchor);

    // Without the distance rule: a merc standing there sees it, and the RED
    // spawn room is still refused.
    g_CvarExpSpawnDistance.SetFloat(0.0);
    TeleportEntity(merc, place, NULL_VECTOR, NULL_VECTOR);
    bool seenRefused = !IsRenownExpeditionSpawnOk(place, dest, -1, 1.0);
    bool roomRefused = !IsRenownExpeditionSpawnOk(home, dest, -1, 1.0);
    g_CvarExpSpawnDistance.SetFloat(savedDistance);

    // Giants need wider places.
    int wide;
    for (int index = 0; index < places; index++)
    {
        if (view_as<float>(g_RenownNavPlaces.Get(index, 3)) >= RENOWN_SPOT_HULL_WIDTH * RENOWN_TIER_MAX_GIANT_SCALE)
        {
            wide++;
        }
    }
    // A spawn is counted for the wave's log line, and the robot is moved.
    float movedTo[3];
    TeleportEntity(merc, home, NULL_VECTOR, NULL_VECTOR);
    g_ExpGroupLeft = 0;
    g_ExpSpawnMoved = 0;
    g_ExpSpawnKept = 0;
    PlaceRenownExpeditionRobot(merc);
    GetClientAbsOrigin(merc, movedTo);
    int movedCount = g_ExpSpawnMoved;
    bool movedAway = GetVectorDistance(movedTo, home) > 1.0;
    // The same a part each tick, as a robot the game just spawned gets it.
    TeleportEntity(merc, home, NULL_VECTOR, NULL_VECTOR);
    g_ExpGroupLeft = 0;
    g_ExpSearching = false;
    int ticks = 1;
    while (!TickRenownExpeditionRobot(merc) && ticks < 100)
    {
        ticks++;
    }
    g_ExpSearching = false;
    GetClientAbsOrigin(merc, movedTo);
    bool tickedAway = GetVectorDistance(movedTo, home) > 1.0;
    int tickedCount = g_ExpSpawnMoved;
    // No places at all: the robot stays at the map's own spawn.
    ArrayList kept = g_RenownNavPlaces;
    g_RenownNavPlaces = new ArrayList(4);
    bool fallback = !PickRenownExpeditionPlace(dest, -1, 1.0);
    g_ExpGroupLeft = 0;
    PlaceRenownExpeditionRobot(merc);
    int keptCount = g_ExpSpawnKept;
    delete g_RenownNavPlaces;
    g_RenownNavPlaces = kept;
    PrintToServer("%s spawn picker on %s: %d places, %d wide enough for giants, picked %.0f units from the merc, %d of %d places in ambush range pass, ambush pick %.0f units", RENOWN_TEST_TAG, g_CurrentMap, places, wide, pickedDistance, ambushOk, ambushTried, ambushDistance);

    // Gone at once, not next frame: this merc stands out on the map, and the
    // spot tests that run next take the 4 RED mercs nearest a spot.
    if (merc > 0 && IsClientInGame(merc))
    {
        ClearRenownSession(merc);
        KickClientEx(merc, "Renown test");
    }
    ResetRenownExpeditionSpawns();
    g_Mode = savedMode;

    AssertTrue("the map's nav mesh gives spawn places", places > 0);
    AssertTrue("a stand-in merc is alive on RED", merc > 0);
    AssertTrue("next to a merc: refused", nearRefused);
    AssertTrue("a place was picked", picked);
    AssertEq("the spawn distance is 900 units", RoundToNearest(minDistance), 900);
    AssertTrue("the picked place is 900 units or more from every merc", pickedDistance >= minDistance);
    AssertFalse("no merc sees the picked place", pickedSeen);
    AssertFalse("the picked place is in no spawn room or trigger_hurt", pickedInRoom);
    AssertTrue("the second look still refuses a merc's own spot", nearHalfRefused);
    AssertTrue("the second look picks a place", nearPicked);
    AssertTrue("and it is 450 units or more from every merc", nearDistance >= minDistance * RENOWN_EXP_SPAWN_NEAR_SHARE);
    AssertTrue("the picker reads the stand-in merc", mercsRead > 0);
    AssertTrue("the read mercs are as near as the game's own, at every place", readGap < 0.5);
    AssertTrue("no merc read: no distance", noMercs < 0.0);
    AssertTrue("ambush range: a place was picked", ambushPicked);
    AssertTrue("ambush range: still 900 units or more from every merc", ambushDistance >= minDistance);
    AssertTrue("ambush range: within 2,250 units of a merc when such a place passes", !ambushExpected || ambushDistance <= ambushMax);
    AssertTrue("ambush range: no merc, anywhere is in range", IsRenownAmbushRange(-1.0));
    AssertFalse("ambush range: 3,000 units from the nearest merc is out of range", IsRenownAmbushRange(3000.0));
    AssertTrue("ambush range: the place walk visits every place once", stepsCover);
    AssertFalse("and no merc sees it", nearSeen);
    AssertTrue("a group's next robot finds room near the first", grouped);
    AssertTrue("and comes within the group's ring", groupGap <= RENOWN_EXP_GROUP_RING_MAX + 32.0);
    AssertTrue("in sight of a merc: refused", seenRefused);
    AssertTrue("in the RED spawn room: refused", roomRefused);
    AssertTrue("giants have fewer places than the rest", wide <= places);
    AssertTrue("no place passes: the map's own spawn stays", fallback);
    AssertEq("a moved robot counts once", movedCount, 1);
    AssertTrue("and stands somewhere else", movedAway);
    AssertEq("over several ticks: it counts once too", tickedCount, 2);
    AssertTrue("and stands somewhere else too", tickedAway);
    AssertTrue("within 10 ticks", ticks <= 10);
    AssertEq("a robot left at the map's spawn counts once", keptCount, 1);
}
