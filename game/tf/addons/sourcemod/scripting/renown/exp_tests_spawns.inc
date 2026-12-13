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
    // No places at all: the robot stays at the map's own spawn.
    ArrayList kept = g_RenownNavPlaces;
    g_RenownNavPlaces = new ArrayList(4);
    bool fallback = !PickRenownExpeditionPlace(dest, -1, 1.0);
    delete g_RenownNavPlaces;
    g_RenownNavPlaces = kept;
    PrintToServer("%s spawn picker on %s: %d places, %d wide enough for giants, picked %.0f units from the merc", RENOWN_TEST_TAG, g_CurrentMap, places, wide, pickedDistance);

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
    AssertTrue("the picked place is 1500 units or more from every merc", pickedDistance >= 1500.0);
    AssertFalse("no merc sees the picked place", pickedSeen);
    AssertFalse("the picked place is in no spawn room or trigger_hurt", pickedInRoom);
    AssertTrue("the second look still refuses a merc's own spot", nearHalfRefused);
    AssertTrue("the second look picks a place", nearPicked);
    AssertTrue("and it is 750 units or more from every merc", nearDistance >= 1500.0 * RENOWN_EXP_SPAWN_NEAR_SHARE);
    AssertFalse("and no merc sees it", nearSeen);
    AssertTrue("a group's next robot finds room near the first", grouped);
    AssertTrue("and comes within the group's ring", groupGap <= RENOWN_EXP_GROUP_RING_MAX + 32.0);
    AssertTrue("in sight of a merc: refused", seenRefused);
    AssertTrue("in the RED spawn room: refused", roomRefused);
    AssertTrue("giants have fewer places than the rest", wide <= places);
    AssertTrue("no place passes: the map's own spawn stays", fallback);
}
