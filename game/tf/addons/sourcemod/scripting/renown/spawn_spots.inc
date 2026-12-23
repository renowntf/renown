#if defined _RENOWN_SPAWN_SPOTS_INCLUDED
    #endinput
#endif
#define _RENOWN_SPAWN_SPOTS_INCLUDED

// The nav file reader and its NAVFILE_ flags, from AOT's include folder.
#include <navfile>
#include "nav_network.inc"

// Spawn spots: the one place that picks where something appears on the map.
//   - nav places: the map's own .nav file (AOT's include/navfile.inc), read once
//     per map: walkable areas wide enough for a merc, not marked no-spawn by
//     the nav's author, outside every spawn room and trigger_hurt.
//     Expedition robots (exp_spawns.inc) pick from them.
//   - nav spots: a random checked spot for Halloween bosses, skeletons,
//     the Extraction Teleporter and Escort routes (never a robot): the
//     spots found safe before (spawn_cache.inc), then the nav provider's
//     hiding spots, then the nav places.
//   - item spots: a dropped token or ammo pack lands where the robot fell
//     when a merc can stand there, else on the nearest nav place in reach,
//     else beside the nearest living merc.
//   - player spots: the old way, where a player stands right now. The
//     fallback when the map has no nav spots, and for an item with no nav
//     place in reach.
// Every spot passes the stuck checks (FindRenownSpotAt): inside the world, walkable
// ground (no wall or steep slope), room for the hull, outside every spawn room and
// trigger_hurt. Nav spots and places also stand on the walk network (nav_network.inc):
// no ledge or roof a bot cannot leave, an area hull-wide (no rail top). From spawn_safety.inc.

#define RENOWN_SPOT_HULL_WIDTH 48.0
#define RENOWN_ITEM_SPOT_REACH 600.0
#define RENOWN_ITEM_SPOT_TRIES 4
// The steepest walkable ground: the engine's floor normal (about 45 degrees).
#define RENOWN_SPOT_WALKABLE_NORMAL 0.7
// How far under a spot the walkable check looks for its floor.
#define RENOWN_SPOT_FLOOR_DEPTH 16.0

enum RenownSpotSource
{
    // Where it was asked for: the ground under that point passed.
    Spot_Here = 0,
    // A nav place or nav spot.
    Spot_Nav,
    // Beside a living merc: the fallback without a nav place.
    Spot_Player,
    // Nothing passed: where it fell, unchecked (the robot stood there).
    Spot_Fell
};

// Nav places: [x, y, z, width], read on first need for each map.
ArrayList g_RenownNavPlaces;
bool g_RenownNavPlacesLoaded;
// The walk network (nav_network.inc), read with the nav places; null if none.
ArrayList g_RenownNavNetwork;

// Map start: the places are read again for the new map, on first need.
void ResetRenownNavPlaces()
{
    delete g_RenownNavPlaces;
    delete g_RenownNavNetwork;
    g_RenownNavPlacesLoaded = false;
}

ArrayList GetRenownNavPlaces()
{
    if (!g_RenownNavPlacesLoaded)
    {
        LoadRenownNavPlaces();
    }
    return g_RenownNavPlaces;
}

// Reads the nav mesh TF2 reads (a Workshop map's has either of its names, nav_network.inc)
// and keeps every area a merc or robot could stand on; with no .nav, users fall back.
void LoadRenownNavPlaces()
{
    g_RenownNavPlacesLoaded = true;
    delete g_RenownNavPlaces;
    delete g_RenownNavNetwork;
    g_RenownNavPlaces = new ArrayList(4);
    ArrayList areas, links;
    char reason[192], navMap[PLATFORM_MAX_PATH];
    GetCurrentMap(navMap, sizeof(navMap));
    if (!LoadRenownMapNavAreas(navMap, g_CurrentMap, areas, links, reason, sizeof(reason)))
    {
        LogMessage("Renown spawn spots on %s use the nav cache and player positions: %s", g_CurrentMap, reason);
        return;
    }
    LoadRenownNavNetwork(areas, links);
    float hullMins[3] = { -24.0, -24.0, 0.0 };
    float hullMaxs[3] = { 24.0, 24.0, 82.0 };
    int skipped;
    for (int area = 0; area < areas.Length; area++)
    {
        float width = GetNavFileWidth(areas, area);
        if ((areas.Get(area, NavArea_Flags) & (NAVFILE_MESH_CROUCH | NAVFILE_MESH_JUMP | NAVFILE_MESH_NO_JUMP | NAVFILE_MESH_STOP)) != 0
            || (areas.Get(area, NavArea_TfFlags) & NAVFILE_TF_NO_SPAWNING) != 0 || width < RENOWN_SPOT_HULL_WIDTH
            || (g_RenownNavNetwork != null && g_RenownNavNetwork.Get(area, NavNet_Open) == 0))
        {
            skipped++;
            continue;
        }
        float center[3];
        GetNavFileCenter(areas, area, center);
        if (IsRenownSpawnRoomPosition(center, hullMins, hullMaxs) || IsRenownHurtPosition(center, hullMins, hullMaxs))
        {
            skipped++;
            continue;
        }
        float place[4];
        place[0] = center[0];
        place[1] = center[1];
        place[2] = center[2];
        place[3] = width;
        g_RenownNavPlaces.PushArray(place, 4);
    }
    LogMessage("Renown spawn spots: %d nav places on %s from %d nav areas (%d left out)", g_RenownNavPlaces.Length, g_CurrentMap, areas.Length, skipped);
    delete areas;
    delete links;
}

// The walk network, when it holds at least a quarter of the mesh; else the
// mesh is in pieces (ladders, a mesh made in parts) and holds no spot to it.
void LoadRenownNavNetwork(ArrayList areas, ArrayList links)
{
    int open;
    ArrayList net = BuildRenownNavNetwork(areas, links, open);
    if (open * 4 < areas.Length)
    {
        LogMessage("Renown spawn spots on %s: the biggest walk network has %d of %d nav areas, too few to hold spots to it", g_CurrentMap, open, areas.Length);
        delete net;
        return;
    }
    g_RenownNavNetwork = net;
    LogMessage("Renown spawn spots on %s: walk network of %d of %d nav areas", g_CurrentMap, open, areas.Length);
}

// On a nav area of the walk network with room for a robot (NavNet_Room);
// true without a walk network.
bool IsRenownNavSpotOpen(const float spot[3])
{
    GetRenownNavPlaces();
    if (g_RenownNavNetwork == null)
    {
        return true;
    }
    int area = FindRenownNavNetworkArea(g_RenownNavNetwork, spot);
    return area != -1 && g_RenownNavNetwork.Get(area, NavNet_Open) != 0
        && g_RenownNavNetwork.Get(area, NavNet_Room) != 0;
}

void GetRenownNavPlace(ArrayList places, int index, float point[3])
{
    float place[4];
    places.GetArray(index, place, 4);
    point[0] = place[0];
    point[1] = place[1];
    point[2] = place[2];
}

bool IsRenownHurtPosition(const float origin[3], const float hullMins[3], const float hullMaxs[3])
{
    return IsRenownPositionInside("trigger_hurt", origin, hullMins, hullMaxs);
}

// The stuck checks for one point: the ground under it, room for a hull of
// this scale, no spawn room and no trigger_hurt, inside the world on
// walkable ground. `spot` is where it stands. worldOnly leaves players out of
// the hull check: they walk away, the world does not.
bool FindRenownSpotAt(const float source[3], float spot[3], int ignoreEntity, float scale, bool worldOnly = false)
{
    if (IsRenownSpotOutsideWorld(source) || !FindRenownSafeSpawnCandidate(source, spot, ignoreEntity, scale, worldOnly))
    {
        return false;
    }
    float hullMins[3] = { -24.0, -24.0, 0.0 };
    float hullMaxs[3] = { 24.0, 24.0, 82.0 };
    ScaleVector(hullMins, scale);
    ScaleVector(hullMaxs, scale);
    return !IsRenownHurtPosition(spot, hullMins, hullMaxs) && IsRenownSpotWalkable(spot);
}

// Out of bounds: past the map's edge or in the void between its rooms.
bool IsRenownSpotOutsideWorld(const float point[3])
{
    float copy[3];
    copy[0] = point[0];
    copy[1] = point[1];
    copy[2] = point[2];
    return TR_PointOutsideWorld(copy);
}

// The floor right under the spot is inside the world and no steeper than a
// player can walk: a ledge of a wall or a roof slope is no spot.
bool IsRenownSpotWalkable(const float spot[3])
{
    if (IsRenownSpotOutsideWorld(spot))
    {
        return false;
    }
    float below[3];
    below[0] = spot[0];
    below[1] = spot[1];
    below[2] = spot[2] - RENOWN_SPAWN_CLEARANCE - RENOWN_SPOT_FLOOR_DEPTH;
    Handle trace = TR_TraceRayFilterEx(spot, below, MASK_PLAYERSOLID, RayType_EndPoint, RenownSpawnTraceFilter, RENOWN_SPAWN_IGNORE_PLAYERS);
    bool walkable = TR_DidHit(trace) && !TR_StartSolid(trace);
    if (walkable)
    {
        float normal[3];
        TR_GetPlaneNormal(trace, normal);
        walkable = IsRenownFloorNormalWalkable(normal);
    }
    delete trace;
    return walkable;
}

bool IsRenownFloorNormalWalkable(const float normal[3])
{
    return normal[2] >= RENOWN_SPOT_WALKABLE_NORMAL;
}

// ---- Nav spots ----------------------------------------------------------------

bool FindRandomRenownNavSpawnOrigin(float origin[3], int ignoreEntity = -1, float scale = 1.0)
{
    return FindRenownCachedNavSpot(origin, ignoreEntity, scale)
        || FindRenownProviderNavSpot(origin, ignoreEntity, scale)
        || FindRenownNavPlaceSpot(origin, ignoreEntity, scale);
}

// Spots found safe before, kept per map (spawn_cache.inc). Spots off the walk
// network (cached before the network check) leave the cache first.
bool FindRenownCachedNavSpot(float origin[3], int ignoreEntity, float scale)
{
    PruneRenownClosedSpawnLocations();
    if (g_RenownSpawnLocations == null || g_RenownSpawnLocations.Length == 0)
    {
        return false;
    }
    int attempts = g_RenownSpawnLocations.Length;
    if (attempts > RENOWN_NAV_SPAWN_ATTEMPTS)
    {
        attempts = RENOWN_NAV_SPAWN_ATTEMPTS;
    }
    int first = GetRandomInt(0, g_RenownSpawnLocations.Length - 1);
    for (int offset = 0; offset < attempts; offset++)
    {
        float candidate[3];
        GetRenownSpawnLocation((first + offset) % g_RenownSpawnLocations.Length, candidate);
        if (FindRenownSpotAt(candidate, origin, ignoreEntity, scale) && IsRenownNavSpotOpen(origin))
        {
            return true;
        }
    }
    return false;
}

// The nav provider's hiding spots (EntControl or the SourcePawn navmesh); a
// spot on the walk network that passes joins the cache.
bool FindRenownProviderNavSpot(float origin[3], int ignoreEntity, float scale)
{
    if (!g_RenownNavCacheReady)
    {
        return false;
    }
    for (int attempt = 0; attempt < RENOWN_NAV_SPAWN_ATTEMPTS; attempt++)
    {
        float candidate[3];
        if (!GetRandomRenownRawNavPosition(candidate))
        {
            return false;
        }
        if (FindRenownSpotAt(candidate, origin, ignoreEntity, scale) && IsRenownNavSpotOpen(origin))
        {
            AddRenownSpawnLocation(origin);
            PersistRenownSpawnLocations();
            return true;
        }
    }
    return false;
}

// A nav place wide enough for this scale: for a map whose .nav file is there
// while no nav provider loaded it. The ground under it can be another floor.
bool FindRenownNavPlaceSpot(float origin[3], int ignoreEntity, float scale)
{
    ArrayList places = GetRenownNavPlaces();
    if (places == null || places.Length == 0)
    {
        return false;
    }
    for (int attempt = 0; attempt < RENOWN_NAV_SPAWN_ATTEMPTS; attempt++)
    {
        int index = GetRandomInt(0, places.Length - 1);
        if (view_as<float>(places.Get(index, 3)) < RENOWN_SPOT_HULL_WIDTH * scale)
        {
            continue;
        }
        float candidate[3];
        GetRenownNavPlace(places, index, candidate);
        if (FindRenownSpotAt(candidate, origin, ignoreEntity, scale) && IsRenownNavSpotOpen(origin))
        {
            return true;
        }
    }
    return false;
}

// ---- Item spots ---------------------------------------------------------------

// Where a dropped item lands: where the robot fell when a merc can stand
// there; else the nearest nav place within reach that passes the checks;
// else (no nav mesh, or no nav place passed) where the nearest living merc
// stands; else where the robot fell, the old way. Players are left out of
// the hull check: a robot that falls among its group still drops at its feet.
RenownSpotSource FindRenownItemSpot(const float origin[3], float spot[3], float reach = RENOWN_ITEM_SPOT_REACH)
{
    RenownSpotSource source = FindRenownItemNavSpot(origin, spot, reach);
    if (source != Spot_Fell)
    {
        return source;
    }
    if (FindRenownNearestPlayerSpot(origin, spot, view_as<TFTeam>(RenownMercTeam())))
    {
        return Spot_Player;
    }
    spot[0] = origin[0];
    spot[1] = origin[1];
    spot[2] = origin[2];
    return Spot_Fell;
}

// Here or the nearest nav place in reach; Spot_Fell when neither passed.
RenownSpotSource FindRenownItemNavSpot(const float origin[3], float spot[3], float reach)
{
    if (FindRenownSpotAt(origin, spot, -1, 1.0, true))
    {
        return Spot_Here;
    }
    ArrayList places = GetRenownNavPlaces();
    int nearest[RENOWN_ITEM_SPOT_TRIES];
    float distances[RENOWN_ITEM_SPOT_TRIES];
    int count;
    for (int index = 0; places != null && index < places.Length; index++)
    {
        float point[3];
        GetRenownNavPlace(places, index, point);
        float distance = GetVectorDistance(origin, point);
        if (distance <= reach)
        {
            count = InsertRenownNearestPlace(nearest, distances, count, RENOWN_ITEM_SPOT_TRIES, index, distance);
        }
    }
    for (int rank = 0; rank < count; rank++)
    {
        float point[3];
        GetRenownNavPlace(places, nearest[rank], point);
        if (FindRenownSpotAt(point, spot, -1, 1.0, true))
        {
            return Spot_Nav;
        }
    }
    return Spot_Fell;
}

// A second item beside the first (a Chaos robot's extra token): 24 units to
// one side where that passes the stuck checks, else on the first one's spot.
void FindRenownSecondItemSpot(const float first[3], float spot[3])
{
    static const float sides[4][2] = { { 24.0, 0.0 }, { -24.0, 0.0 }, { 0.0, 24.0 }, { 0.0, -24.0 } };
    for (int side = 0; side < sizeof(sides); side++)
    {
        float beside[3];
        beside[0] = first[0] + sides[side][0];
        beside[1] = first[1] + sides[side][1];
        beside[2] = first[2];
        if (FindRenownSpotAt(beside, spot, -1, 1.0, true))
        {
            return;
        }
    }
    spot[0] = first[0];
    spot[1] = first[1];
    spot[2] = first[2];
}

// Keeps the `max` nearest places, nearest first. Returns the new count.
int InsertRenownNearestPlace(int[] indexes, float[] distances, int count, int max, int index, float distance)
{
    int slot = count;
    while (slot > 0 && distances[slot - 1] > distance)
    {
        slot--;
    }
    if (slot >= max)
    {
        return count;
    }
    int last = count < max ? count : max - 1;
    for (int move = last; move > slot; move--)
    {
        indexes[move] = indexes[move - 1];
        distances[move] = distances[move - 1];
    }
    indexes[slot] = index;
    distances[slot] = distance;
    return count < max ? count + 1 : max;
}

// ---- Player spots -------------------------------------------------------------

// The old way, kept as the fallback: where the players of a team stand right
// now, in random order, each with the stuck checks (that player left out of
// the hull check). Returns how many spots were added as [x, y, z].
int CollectRenownPlayerSpots(ArrayList spots, TFTeam team)
{
    int first = GetRandomInt(1, MaxClients);
    for (int offset = 0; offset < MaxClients; offset++)
    {
        int client = ((first + offset - 1) % MaxClients) + 1;
        if (IsRenownSpotPlayer(client, team))
        {
            AddRenownPlayerSpot(spots, client);
        }
    }
    return spots.Length;
}

// Alive on the team, on the ground and out of the spawn room (a robot still
// in its spawn has the hidden Uber). RED counts mercs only, never a
// spectator's camera.
// needGround false takes a merc in the air too: the stuck checks look for
// the ground under them anyway.
bool IsRenownSpotPlayer(int client, TFTeam team, bool needGround = true)
{
    if (!IsClientInGame(client) || !IsPlayerAlive(client) || GetClientTeam(client) != view_as<int>(team))
    {
        return false;
    }
    if (view_as<int>(team) == RenownMercTeam() && !IsRenownPlayer(client))
    {
        return false;
    }
    return (!needGround || (GetEntityFlags(client) & FL_ONGROUND) != 0) && !TF2_IsPlayerInCondition(client, TFCond_UberchargedHidden);
}

// The item fallback: the spot of the living player of the team nearest
// `origin` that passes the stuck checks, of the RENOWN_ITEM_SPOT_TRIES
// nearest. Players are left out of the hull check, as for item spots.
bool FindRenownNearestPlayerSpot(const float origin[3], float spot[3], TFTeam team)
{
    int nearest[RENOWN_ITEM_SPOT_TRIES];
    float distances[RENOWN_ITEM_SPOT_TRIES];
    int count;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownSpotPlayer(client, team, false))
        {
            float position[3];
            GetClientAbsOrigin(client, position);
            count = InsertRenownNearestPlace(nearest, distances, count, RENOWN_ITEM_SPOT_TRIES, client, GetVectorDistance(origin, position));
        }
    }
    for (int rank = 0; rank < count; rank++)
    {
        float position[3];
        GetClientAbsOrigin(nearest[rank], position);
        if (FindRenownSpotAt(position, spot, nearest[rank], 1.0, true))
        {
            return true;
        }
    }
    return false;
}

bool AddRenownPlayerSpot(ArrayList spots, int client)
{
    float position[3], spot[3];
    GetClientAbsOrigin(client, position);
    if (!FindRenownSpotAt(position, spot, client, 1.0))
    {
        return false;
    }
    spots.PushArray(spot, 3);
    return true;
}

// The first player spot of the team, in random order.
bool FindRenownPlayerSpot(float spot[3], TFTeam team)
{
    ArrayList spots = new ArrayList(3);
    bool found = CollectRenownPlayerSpots(spots, team) > 0;
    if (found)
    {
        spots.GetArray(0, spot, 3);
    }
    delete spots;
    return found;
}
