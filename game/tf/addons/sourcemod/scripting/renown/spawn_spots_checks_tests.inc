#if defined _RENOWN_SPAWN_SPOTS_CHECKS_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_SPAWN_SPOTS_CHECKS_TESTS_INCLUDED

// The stuck checks every spawn spot passes (spawn_spots.inc FindRenownSpotAt)
// on the map that is up: a nav pick passes, and a spot past the map's edge,
// in a wall or in a trigger_hurt is refused. Needs the map's nav mesh.
// Included from tests.inc.

public void RenownTest_SpawnSpotFloors()
{
    float flat[3] = { 0.0, 0.0, 1.0 };
    float ramp[3] = { 0.7071, 0.0, 0.7071 };
    float steep[3] = { 0.8, 0.0, 0.6 };
    float wall[3] = { 1.0, 0.0, 0.0 };
    AssertTrue("a flat floor is walkable", IsRenownFloorNormalWalkable(flat));
    AssertTrue("a 45 degree ramp is walkable", IsRenownFloorNormalWalkable(ramp));
    AssertFalse("a slope steeper than a merc walks is not", IsRenownFloorNormalWalkable(steep));
    AssertFalse("a wall is not", IsRenownFloorNormalWalkable(wall));
}

// A Workshop map's mesh is packed under the map's plain name (#240). The map
// that is up stands in for one: its mesh has its plain name only.
public void RenownTest_WorkshopNavName()
{
    ArrayList areas, links;
    char reason[192];
    bool plain = LoadRenownMapNavAreas("workshop/renown_test_no_map.ugc1", g_CurrentMap, areas, links, reason, sizeof(reason));
    int found = plain ? areas.Length : 0;
    bool none = LoadRenownMapNavAreas("workshop/renown_test_no_map.ugc1", "renown_test_no_map", areas, links, reason, sizeof(reason));
    bool leftNone = areas == null && links == null;
    delete areas;
    delete links;
    AssertTrue("a Workshop map's mesh is read under its plain name", plain);
    AssertTrue("and it has areas", found > 0);
    AssertFalse("no mesh under either name: not read", none);
    AssertTrue("and no lists are left", leftNone);
    AssertTrue("the reason names the full map", StrContains(reason, "ugc1") != -1);
    CheckRenownNavWithoutProvider();
}

// Without a nav provider the map's own nav places are enough (#328).
void CheckRenownNavWithoutProvider()
{
    LoadRenownNavPlaces();
    ArrayList places = g_RenownNavPlaces;
    ArrayList cached = g_RenownSpawnLocations;
    g_RenownSpawnLocations = null;
    bool own = HasRenownNavSpots();
    g_RenownNavPlaces = new ArrayList(4);
    bool none = HasRenownNavSpots();
    delete g_RenownNavPlaces;
    g_RenownNavPlaces = places;
    g_RenownSpawnLocations = cached;
    AssertTrue("the map's own nav places give random spots", own);
    AssertFalse("no places and no cached spots: none", none);
}

public void RenownTest_SpawnSpotChecks()
{
    LoadRenownNavPlaces();
    float good[3], spot[3];
    bool found = FindRenownNavPlaceSpot(good, -1, 1.0);
    bool goodPasses = found && FindRenownSpotAt(good, spot, -1, 1.0, true) && IsRenownSpotWalkable(spot) && !IsRenownSpotOutsideWorld(spot);

    // Out of bounds: high above the map, past its sky.
    float above[3];
    above[0] = good[0];
    above[1] = good[1];
    above[2] = 16000.0;
    bool outsideSeen = IsRenownSpotOutsideWorld(above);
    bool outsideRefused = !FindRenownSpotAt(above, spot, -1, 1.0, true);

    // In a wall: the first wall level with the nav pick, 24 units into it.
    float inWall[3];
    bool wallFound = found && FindRenownTestWallSpot(good, inWall);
    bool wallRefused = wallFound && !FindRenownSpotAt(inWall, spot, -1, 1.0, true);

    // In a trigger_hurt: the nav pick passes until one covers it.
    bool hurtBefore = found && IsRenownTestHurtAt(good);
    int hurt = found ? CreateRenownTestHurt(good) : -1;
    bool hurtSeen = hurt != -1 && IsRenownTestHurtAt(good);
    bool hurtRefused = hurt != -1 && !FindRenownSpotAt(good, spot, -1, 1.0, true);
    if (hurt != -1)
    {
        RemoveEntity(hurt);
    }
    PrintToServer("%s spot checks on %s: wall %.0f %.0f %.0f, trigger_hurt %d", RENOWN_TEST_TAG, g_CurrentMap, inWall[0], inWall[1], inWall[2], hurt);

    AssertTrue("a nav pick is found", found);
    AssertTrue("the nav pick passes every stuck check", goodPasses);
    AssertTrue("high above the sky is outside the world", outsideSeen);
    AssertTrue("a spot outside the world is refused", outsideRefused);
    AssertTrue("a wall is beside the nav pick", wallFound);
    AssertTrue("a spot in a wall is refused", wallRefused);
    AssertFalse("the nav pick is in no trigger_hurt", hurtBefore);
    AssertTrue("a test trigger_hurt is made", hurt != -1);
    AssertTrue("the hurt check sees it", hurtSeen);
    AssertTrue("a spot in a trigger_hurt is refused", hurtRefused);
}

bool IsRenownTestHurtAt(const float point[3])
{
    float hullMins[3] = { -24.0, -24.0, 0.0 };
    float hullMaxs[3] = { 24.0, 24.0, 82.0 };
    return IsRenownHurtPosition(point, hullMins, hullMaxs);
}

// Looks along the four sides from a merc's chest height for a wall within
// 2048 units; `inside` is 24 units into it, at the spot's height.
bool FindRenownTestWallSpot(const float from[3], float inside[3])
{
    static const float sides[4][2] = { { 1.0, 0.0 }, { -1.0, 0.0 }, { 0.0, 1.0 }, { 0.0, -1.0 } };
    float start[3];
    start[0] = from[0];
    start[1] = from[1];
    start[2] = from[2] + 40.0;
    for (int side = 0; side < sizeof(sides); side++)
    {
        float end[3];
        end[0] = start[0] + sides[side][0] * 2048.0;
        end[1] = start[1] + sides[side][1] * 2048.0;
        end[2] = start[2];
        Handle trace = TR_TraceRayFilterEx(start, end, MASK_PLAYERSOLID, RayType_EndPoint, RenownSpawnTraceFilter, RENOWN_SPAWN_IGNORE_PLAYERS);
        bool hit = TR_DidHit(trace) && !TR_StartSolid(trace);
        float wall[3];
        if (hit)
        {
            TR_GetEndPosition(wall, trace);
        }
        delete trace;
        if (hit)
        {
            inside[0] = wall[0] + sides[side][0] * 24.0;
            inside[1] = wall[1] + sides[side][1] * 24.0;
            inside[2] = from[2];
            return true;
        }
    }
    return false;
}

// A harmless trigger_hurt (no damage) as a 128 by 128 by 144 box around
// `center`, the way a map's pit or out-of-bounds hurt covers ground.
int CreateRenownTestHurt(const float center[3])
{
    int hurt = CreateEntityByName("trigger_hurt");
    if (hurt == -1)
    {
        return -1;
    }
    DispatchKeyValue(hurt, "targetname", "renown_test_hurt");
    DispatchKeyValue(hurt, "damage", "0");
    DispatchKeyValue(hurt, "spawnflags", "1");
    if (!DispatchSpawn(hurt))
    {
        RemoveEntity(hurt);
        return -1;
    }
    ActivateEntity(hurt);
    float mins[3] = { -64.0, -64.0, -16.0 };
    float maxs[3] = { 64.0, 64.0, 128.0 };
    SetEntPropVector(hurt, Prop_Send, "m_vecMins", mins);
    SetEntPropVector(hurt, Prop_Send, "m_vecMaxs", maxs);
    // A box (SOLID_BBOX) without a model, so a trace meets the box and no
    // studio hitboxes; drawn by nobody (EF_NODRAW).
    SetEntProp(hurt, Prop_Send, "m_nSolidType", 2);
    SetEntProp(hurt, Prop_Send, "m_fEffects", GetEntProp(hurt, Prop_Send, "m_fEffects") | 32);
    TeleportEntity(hurt, center, NULL_VECTOR, NULL_VECTOR);
    return hurt;
}
