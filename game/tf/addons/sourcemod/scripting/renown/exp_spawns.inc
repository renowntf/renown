#if defined _RENOWN_EXP_SPAWNS_INCLUDED
    #endinput
#endif
#define _RENOWN_EXP_SPAWNS_INCLUDED

// Free-for-all Expeditions: robots spawn anywhere, on MvM maps and on normal
// (AOT) maps alike. TF2 spawns each robot at the mission's spawn as usual;
// a moment later it is moved to a place picked from the map's own nav mesh
// (include/navfile.inc). Distance to mercs is GetRenownNearestMercDistance
// (extraction_point.inc):
//   - a walkable area: not crouch, jump or stop only, wide enough for the
//     robot, and not marked no-spawn by the nav's author
//   - never inside a spawn room (func_respawnroom) or a trigger_hurt
//   - at least renown_expedition_spawn_distance from every living merc
//   - out of sight: no merc's eyes see its head or its middle
//   - spread out: away from the last places robots came
//   - groups of 2 to 5 robots arrive together around one place
//   - giants, stock or made by threat, need room for their size
// When nothing passes, the robot stays where the map spawned it.
// Tanks are not moved: they drive the map's track and would leave it.

#define RENOWN_EXP_SPAWN_SAMPLES 64
#define RENOWN_EXP_SPAWN_RECENT 6
#define RENOWN_EXP_SPAWN_SPREAD 1000.0
#define RENOWN_EXP_GROUP_SECONDS 4.0
#define RENOWN_EXP_GROUP_MIN 2
#define RENOWN_EXP_GROUP_MAX 5
#define RENOWN_EXP_GROUP_RING_MIN 64.0
#define RENOWN_EXP_GROUP_RING_MAX 180.0
#define RENOWN_EXP_HULL_WIDTH 48.0
#define RENOWN_EXP_SIGHT_RANGE 6000.0

ConVar g_CvarExpSpawnDistance;

// Candidate places: [x, y, z, width], filled once per map.
ArrayList g_ExpSpawnPlaces;
bool g_ExpSpawnLoaded;
// The last places robots came, for spreading: [x, y, z].
ArrayList g_ExpSpawnRecent;
float g_ExpGroupAnchor[3];
float g_ExpGroupUntil;
int g_ExpGroupLeft;
int g_ExpGroupSize;

void CreateRenownExpeditionSpawnConVars()
{
    g_CvarExpSpawnDistance = CreateConVar("renown_expedition_spawn_distance", "1500", "Expedition robots spawn at least this far from every merc", FCVAR_NOTIFY, true, 0.0, true, 20000.0);
}

// Map start: the places are found again for the new map, on first need.
void ResetRenownExpeditionSpawns()
{
    delete g_ExpSpawnPlaces;
    delete g_ExpSpawnRecent;
    g_ExpSpawnLoaded = false;
    g_ExpGroupUntil = 0.0;
    g_ExpGroupLeft = 0;
}

bool IsRenownHurtPosition(const float origin[3], const float hullMins[3], const float hullMaxs[3])
{
    return IsRenownPositionInside("trigger_hurt", origin, hullMins, hullMaxs);
}

// Reads the nav mesh and keeps every area a robot could stand on.
void LoadRenownExpeditionSpawns()
{
    g_ExpSpawnLoaded = true;
    g_ExpSpawnPlaces = new ArrayList(4);
    g_ExpSpawnRecent = new ArrayList(3);
    ArrayList areas, links;
    char reason[192];
    if (!LoadNavFileAreas(g_CurrentMap, areas, links, reason, sizeof(reason)))
    {
        LogError("Renown Expedition spawns use the map's own spawns on %s: %s", g_CurrentMap, reason);
        return;
    }
    float hullMins[3] = { -24.0, -24.0, 0.0 };
    float hullMaxs[3] = { 24.0, 24.0, 82.0 };
    int skipped;
    for (int area = 0; area < areas.Length; area++)
    {
        float width = GetNavFileWidth(areas, area);
        if ((areas.Get(area, NavArea_Flags) & (NAVFILE_MESH_CROUCH | NAVFILE_MESH_JUMP | NAVFILE_MESH_NO_JUMP | NAVFILE_MESH_STOP)) != 0
            || (areas.Get(area, NavArea_TfFlags) & NAVFILE_TF_NO_SPAWNING) != 0 || width < RENOWN_EXP_HULL_WIDTH)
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
        g_ExpSpawnPlaces.PushArray(place, 4);
    }
    LogMessage("Renown Expedition spawns: %d places on %s from %d nav areas (%d left out)", g_ExpSpawnPlaces.Length, g_CurrentMap, areas.Length, skipped);
    delete areas;
    delete links;
}

public bool RenownWorldOnlyFilter(int entity, int contentsMask, any data)
{
    return entity == 0 || entity > MaxClients;
}

// True when a living merc in range sees the robot's head or middle.
bool IsRenownSeenByMerc(const float feet[3], float scale)
{
    float spots[2][3];
    for (int spot = 0; spot < 2; spot++)
    {
        spots[spot] = feet;
        spots[spot][2] += (spot == 0 ? 72.0 : 40.0) * scale;
    }
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsRenownRobotMerc(client) || !IsPlayerAlive(client))
        {
            continue;
        }
        float eyes[3];
        GetClientEyePosition(client, eyes);
        for (int spot = 0; spot < 2; spot++)
        {
            if (GetVectorDistance(eyes, spots[spot]) > RENOWN_EXP_SIGHT_RANGE)
            {
                continue;
            }
            TR_TraceRayFilter(eyes, spots[spot], MASK_VISIBLE, RayType_EndPoint, RenownWorldOnlyFilter);
            if (!TR_DidHit())
            {
                return true;
            }
        }
    }
    return false;
}

// Every rule but the spread, for one point. `dest` is where the robot stands.
bool IsRenownExpeditionSpawnOk(const float point[3], float dest[3], int bot, float scale)
{
    float nearest = GetRenownNearestMercDistance(point);
    if (nearest >= 0.0 && nearest < g_CvarExpSpawnDistance.FloatValue)
    {
        return false;
    }
    if (!FindRenownSafeSpawnCandidate(point, dest, bot, scale))
    {
        return false;
    }
    float hullMins[3] = { -24.0, -24.0, 0.0 };
    float hullMaxs[3] = { 24.0, 24.0, 82.0 };
    ScaleVector(hullMins, scale);
    ScaleVector(hullMaxs, scale);
    return !IsRenownHurtPosition(dest, hullMins, hullMaxs) && !IsRenownSeenByMerc(dest, scale);
}

float GetRenownSpawnSpread(const float point[3])
{
    float closest = -1.0;
    for (int index = 0; index < g_ExpSpawnRecent.Length; index++)
    {
        float recent[3];
        g_ExpSpawnRecent.GetArray(index, recent, 3);
        float distance = GetVectorDistance(recent, point);
        if (closest < 0.0 || distance < closest)
        {
            closest = distance;
        }
    }
    return closest < 0.0 ? 999999.0 : closest;
}

// A fresh place for a new group: the first that passes every rule and is
// far from the recent places, else the best spread of those that pass.
bool PickRenownExpeditionPlace(float dest[3], int bot, float scale)
{
    if (g_ExpSpawnPlaces == null || g_ExpSpawnPlaces.Length == 0)
    {
        return false;
    }
    bool found;
    float bestSpread = -1.0;
    int count = g_ExpSpawnPlaces.Length;
    for (int sample = 0; sample < RENOWN_EXP_SPAWN_SAMPLES; sample++)
    {
        float place[4], point[3], stand[3];
        g_ExpSpawnPlaces.GetArray(GetRandomInt(0, count - 1), place, 4);
        point[0] = place[0];
        point[1] = place[1];
        point[2] = place[2];
        if (place[3] < RENOWN_EXP_HULL_WIDTH * scale || !IsRenownExpeditionSpawnOk(point, stand, bot, scale))
        {
            continue;
        }
        float spread = GetRenownSpawnSpread(stand);
        if (spread > bestSpread)
        {
            bestSpread = spread;
            dest = stand;
            found = true;
        }
        if (spread >= RENOWN_EXP_SPAWN_SPREAD)
        {
            break;
        }
    }
    return found;
}

// A place in the ring around the group's place.
bool PickRenownGroupPlace(float dest[3], int bot, float scale)
{
    for (int attempt = 0; attempt < 8; attempt++)
    {
        float angle = GetRandomFloat(0.0, 6.2831853);
        float radius = GetRandomFloat(RENOWN_EXP_GROUP_RING_MIN, RENOWN_EXP_GROUP_RING_MAX) * scale;
        float point[3];
        point[0] = g_ExpGroupAnchor[0] + Cosine(angle) * radius;
        point[1] = g_ExpGroupAnchor[1] + Sine(angle) * radius;
        point[2] = g_ExpGroupAnchor[2];
        if (IsRenownExpeditionSpawnOk(point, dest, bot, scale))
        {
            return true;
        }
    }
    return false;
}

void RememberRenownSpawnPlace(const float place[3])
{
    g_ExpSpawnRecent.PushArray(place, 3);
    while (g_ExpSpawnRecent.Length > RENOWN_EXP_SPAWN_RECENT)
    {
        g_ExpSpawnRecent.Erase(0);
    }
}

// The robot's spawn, a moment after TF2 placed it: maybe a giant, then moved.
void PlaceRenownExpeditionRobot(int bot)
{
    if (!g_ExpSpawnLoaded)
    {
        LoadRenownExpeditionSpawns();
    }
    RollRenownThreatGiant(bot);
    bool giant = IsRenownGiantRobot(bot);
    float scale = giant ? RENOWN_TIER_MAX_GIANT_SCALE : RENOWN_TIER_MAX_SCALE;
    float now = GetGameTime();
    float dest[3];
    bool grouped = g_ExpGroupLeft > 0 && now < g_ExpGroupUntil && PickRenownGroupPlace(dest, bot, scale);
    if (!grouped)
    {
        if (!PickRenownExpeditionPlace(dest, bot, scale))
        {
            RenownTrace("exp_spawn_fallback", "bot=%d giant=%d places=%d", bot, giant, g_ExpSpawnPlaces != null ? g_ExpSpawnPlaces.Length : 0);
            return;
        }
        g_ExpGroupAnchor = dest;
        g_ExpGroupSize = GetRandomInt(RENOWN_EXP_GROUP_MIN, RENOWN_EXP_GROUP_MAX);
        g_ExpGroupLeft = g_ExpGroupSize;
        g_ExpGroupUntil = now + RENOWN_EXP_GROUP_SECONDS;
        RememberRenownSpawnPlace(dest);
    }
    g_ExpGroupLeft--;
    TeleportEntity(bot, dest, NULL_VECTOR, NULL_VECTOR);
    RenownTrace("exp_spawn", "bot=%d dist=%.0f group=%d/%d giant=%d pos=%.0f,%.0f,%.0f", bot, GetRenownNearestMercDistance(dest), g_ExpGroupSize - g_ExpGroupLeft, g_ExpGroupSize, giant, dest[0], dest[1], dest[2]);
}
