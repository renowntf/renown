#if defined _RENOWN_SPAWN_SPOTS_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_SPAWN_SPOTS_TESTS_INCLUDED

// Spawn spots (spawn_spots.inc): the nearest place order, nav place widths,
// item spots with their nav and player fallbacks, and player spots, on the
// map that is up. Needs the map's nav mesh. Included from tests.inc.

public void RenownTest_SpawnSpotOrder()
{
    int indexes[3];
    float distances[3];
    int count;
    count = InsertRenownNearestPlace(indexes, distances, count, 3, 0, 300.0);
    count = InsertRenownNearestPlace(indexes, distances, count, 3, 1, 100.0);
    count = InsertRenownNearestPlace(indexes, distances, count, 3, 2, 500.0);
    count = InsertRenownNearestPlace(indexes, distances, count, 3, 3, 200.0);
    count = InsertRenownNearestPlace(indexes, distances, count, 3, 4, 50.0);
    count = InsertRenownNearestPlace(indexes, distances, count, 3, 5, 900.0);
    AssertEq("keeps the three nearest", count, 3);
    AssertEq("the nearest comes first", indexes[0], 4);
    AssertEq("then the second nearest", indexes[1], 1);
    AssertEq("then the third nearest", indexes[2], 3);
    AssertTrue("distances stay in order", distances[0] <= distances[1] && distances[1] <= distances[2]);
}

// One nav place [x, y, z, width] as the whole list.
ArrayList CreateRenownTestPlaces(const float point[3], float width)
{
    ArrayList places = new ArrayList(4);
    float place[4];
    place[0] = point[0];
    place[1] = point[1];
    place[2] = point[2];
    place[3] = width;
    places.PushArray(place, 4);
    return places;
}

bool RenownSpotNear(const float spot[3], const float expected[3])
{
    return GetVectorDistance(spot, expected) <= 64.0;
}

// Whether spot is the spot beside one of the RED mercs out on the map.
// Stand-ins of other suites may be out on the map too, nearer than the one
// of this suite, so any of them counts.
bool IsRenownTestSpotBesideMerc(const float spot[3])
{
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsRenownSpotPlayer(client, TFTeam_Red, false))
        {
            continue;
        }
        float position[3], beside[3];
        GetClientAbsOrigin(client, position);
        if (FindRenownSpotAt(position, beside, client, 1.0, true) && RenownSpotNear(spot, beside))
        {
            return true;
        }
    }
    return false;
}

public void RenownTest_SpawnSpots()
{
    LoadRenownNavPlaces();
    int places = g_RenownNavPlaces.Length;
    float good[3];
    bool found = FindRenownNavPlaceSpot(good, -1, 1.0);
    int merc = CreateRenownExpTestMerc("Spots");
    float home[3];
    if (merc > 0)
    {
        GetClientAbsOrigin(merc, home);
    }
    float reach = GetVectorDistance(home, good);

    // Item spots: here when a merc can stand there; else the nearest nav
    // place in reach; else beside the nearest merc out on the map; else
    // where it fell. The merc is in the RED spawn room here: no merc spot.
    float spot[3];
    bool here = FindRenownItemSpot(good, spot) == Spot_Here && RenownSpotNear(spot, good);
    ArrayList kept = g_RenownNavPlaces;
    g_RenownNavPlaces = CreateRenownTestPlaces(good, 200.0);
    bool navPlace = FindRenownItemSpot(home, spot, reach + 1.0) == Spot_Nav && RenownSpotNear(spot, good);
    bool outOfReach = FindRenownItemSpot(home, spot, reach - 1.0) == Spot_Fell && GetVectorDistance(spot, home) < 0.01;

    // Nav place widths: a place narrower than a merc's hull is skipped.
    bool wideFits = FindRenownNavPlaceSpot(spot, -1, 1.0);
    delete g_RenownNavPlaces;
    g_RenownNavPlaces = CreateRenownTestPlaces(good, RENOWN_SPOT_HULL_WIDTH - 1.0);
    bool narrowRefused = !FindRenownNavPlaceSpot(spot, -1, 1.0);
    delete g_RenownNavPlaces;
    g_RenownNavPlaces = new ArrayList(4);
    bool emptyRefused = !FindRenownNavPlaceSpot(spot, -1, 1.0);
    bool noPlaces = FindRenownItemSpot(home, spot) == Spot_Fell && GetVectorDistance(spot, home) < 0.01;
    delete g_RenownNavPlaces;
    g_RenownNavPlaces = kept;

    // Player spots, the old way: a merc in the spawn room gives none, the
    // same merc out on the map gives its spot.
    ArrayList spots = new ArrayList(3);
    bool roomRefused = merc > 0 && !AddRenownPlayerSpot(spots, merc);
    if (merc > 0)
    {
        TeleportEntity(merc, good, NULL_VECTOR, NULL_VECTOR);
    }
    bool outside = merc > 0 && AddRenownPlayerSpot(spots, merc);
    // The item fallback without nav places: beside the nearest merc out on
    // the map (a stand-in of another suite may be the nearest).
    kept = g_RenownNavPlaces;
    g_RenownNavPlaces = new ArrayList(4);
    bool besideMerc = merc > 0 && FindRenownItemSpot(home, spot) == Spot_Player && IsRenownTestSpotBesideMerc(spot);
    delete g_RenownNavPlaces;
    g_RenownNavPlaces = kept;
    float player[3];
    if (spots.Length > 0)
    {
        spots.GetArray(0, player, 3);
    }
    bool playerHere = spots.Length == 1 && RenownSpotNear(player, good);
    delete spots;
    bool blueRefused = merc > 0 && !IsRenownSpotPlayer(merc, TFTeam_Blue);
    PrintToServer("%s spawn spots on %s: %d nav places, test place %.0f units from the RED spawn", RENOWN_TEST_TAG, g_CurrentMap, places, reach);
    KickRenownExpTestMerc(merc);

    AssertTrue("the map's nav mesh gives spawn places", places > 0);
    AssertTrue("a nav place passes the stuck checks", found);
    AssertTrue("a stand-in merc is alive on RED", merc > 0);
    AssertTrue("an item lands where it fell when a merc can stand there", here);
    AssertTrue("an item that fell in a spawn room moves to the nav place in reach", navPlace);
    AssertTrue("with no nav place in reach and no merc spot it stays where it fell", outOfReach);
    AssertTrue("with no nav places and no merc spot it stays where it fell", noPlaces);
    AssertTrue("with no nav places it lands beside the merc out on the map", besideMerc);
    AssertTrue("a place wide enough for a merc is used", wideFits);
    AssertTrue("a place narrower than a merc is refused", narrowRefused);
    AssertTrue("no nav places: the nav place picker finds nothing", emptyRefused);
    AssertTrue("a merc in the spawn room gives no player spot", roomRefused);
    AssertTrue("the same merc out on the map gives one", outside);
    AssertTrue("the player spot is where the merc stands", playerHere);
    AssertTrue("a RED merc is no spot for BLU", blueRefused);
}
