#if defined _RENOWN_EXP_SPAWNS_INCLUDED
    #endinput
#endif
#define _RENOWN_EXP_SPAWNS_INCLUDED

// Free-for-all Expeditions: robots spawn anywhere, on MvM maps and on normal
// (AOT) maps alike. TF2 spawns each robot at the mission's spawn as usual;
// a moment later it is moved to one of the map's nav places (spawn_spots.inc,
// read from the map's own nav mesh). Distance to mercs is
// GetRenownNearestMercDistance (extraction_point.inc):
//   - a walkable area: not crouch, jump or stop only, wide enough for the
//     robot, and not marked no-spawn by the nav's author
//   - never inside a spawn room (func_respawnroom) or a trigger_hurt, nor
//     where the only way out is through the mercs' spawn room (nav_open.inc)
//   - at least renown_expedition_spawn_min (900) from every living merc, and
//     from the escort's Courier or Civilian, which the robots walk to
//   - near the mercs first: a place in ambush range (up to 2.5 times that
//     distance from the nearest merc), so robots come from every side and
//     not mostly from the far end of an MvM map, by the robots' own spawn
//   - out of sight: no merc's (or the Courier's) eyes see its head or its
//     middle
//   - spread out: away from the last places robots came
//   - groups of 2 to 5 robots arrive together around one place
//   - giants need room for their size
// When nothing passes, a second look takes places at half that distance
// (still out of sight), so crowded maps still spread their robots. Only when
// that finds nothing too does the robot stay where the map spawned it.
// Plain Expeditions have no Tanks (exp_tanks.inc).
//
// Which runs move their robots: renown_random_spawns lists them by kind,
// "expeditions" (no objective), "raid", "escort" and "gauntlet"; all four by
// default. A run kind not listed keeps the mission's own spawns, as Missions
// and Attack on Teufort maps always do (robots thrown behind the mercs on
// pl_upward, 13 Dec 2026). An objective switched off for the map runs as a
// plain Expedition and follows "expeditions".

#define RENOWN_EXP_SPAWN_SAMPLES 64
#define RENOWN_EXP_SPAWN_RECENT 6
#define RENOWN_EXP_SPAWN_SPREAD 1000.0
#define RENOWN_EXP_GROUP_SECONDS 4.0
#define RENOWN_EXP_GROUP_MIN 2
#define RENOWN_EXP_GROUP_MAX 5
#define RENOWN_EXP_GROUP_RING_MIN 64.0
#define RENOWN_EXP_GROUP_RING_MAX 180.0
#define RENOWN_EXP_SIGHT_RANGE 6000.0
// The second look's share of renown_expedition_spawn_min.
#define RENOWN_EXP_SPAWN_NEAR_SHARE 0.5
// Ambush range: up to this many times the spawn distance from the nearest
// merc. On 13 Dec on Decoy, with mercs at the hatch, robots came 94% of the
// time from the half of the map by the robots' spawn and never from the
// hatch's end: every far place passed, and the far end has the most.
#define RENOWN_EXP_AMBUSH_SHARE 2.5

// A new name for the old renown_expedition_spawn_distance (1500): a settings
// file a server generated (AutoExecConfig) holds every setting at the value
// it had when the file was written, so a new default under the old name would
// not reach that server.
ConVar g_CvarExpSpawnDistance;
ConVar g_CvarRandomSpawns;

// renown_random_spawns names for each objective, RenownObjective order.
char g_RenownRandomSpawnKinds[RenownObjective_Count][] = { "expeditions", "raid", "escort", "gauntlet", "civilian", "fort" };

// The last places robots came, for spreading: [x, y, z].
ArrayList g_ExpSpawnRecent;
float g_ExpGroupAnchor[3];
float g_ExpGroupUntil;
int g_ExpGroupLeft;
int g_ExpGroupSize;
// Robots put at a random place, and those left where the map spawned them,
// since the last line in the server log.
int g_ExpSpawnMoved;
int g_ExpSpawnKept;

void CreateRenownExpeditionSpawnConVars()
{
    g_CvarExpSpawnDistance = CreateConVar("renown_expedition_spawn_min", "900", "Expedition robots spawn at least this far from every merc, and first try places up to 2.5 times this far", FCVAR_NOTIFY, true, 0.0, true, 20000.0);
    g_CvarRandomSpawns = CreateConVar("renown_random_spawns", "expeditions raid escort gauntlet", "Expedition runs whose robots spawn at random nav-checked places: any of expeditions, raid, escort, gauntlet, civilian, fort, apart by spaces or commas. Others keep the mission's spawns", FCVAR_NOTIFY);
}

// The pure rule: an Expedition whose kind is on the list. Missions and
// Attack on Teufort maps never move their robots.
bool RenownRandomSpawnsOn(bool expedition, RenownObjective objective, const char[] list)
{
    if (!expedition || objective < RenownObjective_None || objective >= RenownObjective_Count)
    {
        return false;
    }
    if (g_RenownRandomSpawnKinds[objective][0] == '\0')
    {
        return false;
    }
    char spaced[128];
    strcopy(spaced, sizeof(spaced), list);
    ReplaceString(spaced, sizeof(spaced), ",", " ");
    char words[8][16];
    int count = ExplodeString(spaced, " ", words, sizeof(words), sizeof(words[]));
    for (int index = 0; index < count; index++)
    {
        TrimString(words[index]);
        if (StrEqual(words[index], g_RenownRandomSpawnKinds[objective], false))
        {
            return true;
        }
    }
    return false;
}

// This run moves its robots to random places (renown_random_spawns).
bool IsRenownRandomSpawnRun()
{
    char list[128];
    if (g_CvarRandomSpawns != null)
    {
        g_CvarRandomSpawns.GetString(list, sizeof(list));
    }
    return RenownRandomSpawnsOn(g_Mode == Mode_Expedition, GetRenownRunObjective(), list);
}

// Map start: no recent places and no group. The nav places themselves are
// reset at map start by spawn_cache.inc.
void ResetRenownExpeditionSpawns()
{
    delete g_ExpSpawnRecent;
    g_ExpGroupUntil = 0.0;
    g_ExpGroupLeft = 0;
    g_ExpSpawnMoved = 0;
    g_ExpSpawnKept = 0;
}

// A wave clear: one line in the server log, the proof that this map's robots
// came at random places. None when no robot was to be moved.
void LogRenownRandomSpawns(int wave)
{
    if (g_ExpSpawnMoved + g_ExpSpawnKept > 0)
    {
        LogMessage("Renown random spawns on %s, wave %d: %d robots at random places, %d left at the map's own spawn", g_CurrentMap, wave, g_ExpSpawnMoved, g_ExpSpawnKept);
    }
    g_ExpSpawnMoved = 0;
    g_ExpSpawnKept = 0;
}

public bool RenownWorldOnlyFilter(int entity, int contentsMask, any data)
{
    return entity == 0 || entity > MaxClients;
}

// The pure rule: the nearer of two distances, where one below 0 means none.
float RenownNearerDistance(float first, float second)
{
    if (first < 0.0)
    {
        return second;
    }
    if (second < 0.0)
    {
        return first;
    }
    return first < second ? first : second;
}

// The escort's Courier or Civilian, standing, or 0. The robots walk to it
// (escort_fight.inc), so a robot keeps the same distance from it and stays
// out of its sight as for a merc. It is a bot, so the merc checks miss it:
// on 18 Dec robots came round a corner the merc in the spawn room could
// not see and had the Civilian down 10 s into every run (#285).
int GetRenownGuardedCourier()
{
    int courier = GetRenownEscortCourier();
    return courier != 0 && IsPlayerAlive(courier) ? courier : 0;
}

// Distance to the nearest living merc, the standing Courier or an Engineer to
// protect (sidequest/guard.inc); -1 for none.
float GetRenownNearestGuardDistance(const float point[3])
{
    float nearest = GetRenownNearestMercDistance(point);
    int courier = GetRenownGuardedCourier();
    for (int client = 1; client <= MaxClients; client++)
    {
        if (client != courier && !IsSideQuestGuarded(client))
        {
            continue;
        }
        float position[3];
        GetClientAbsOrigin(client, position);
        nearest = RenownNearerDistance(nearest, GetVectorDistance(position, point));
    }
    return nearest;
}

// True when a living merc, the Courier or an Engineer to protect in range
// sees the robot's head or middle.
bool IsRenownSeenByMerc(const float feet[3], float scale)
{
    float spots[2][3];
    for (int spot = 0; spot < 2; spot++)
    {
        spots[spot] = feet;
        spots[spot][2] += (spot == 0 ? 72.0 : 40.0) * scale;
    }
    int courier = GetRenownGuardedCourier();
    for (int client = 1; client <= MaxClients; client++)
    {
        if ((client != courier && !IsRenownRobotMerc(client) && !IsSideQuestGuarded(client)) || !IsPlayerAlive(client))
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

// Every rule but the spread, for one point. `dest` is where the robot stands,
// on the robots' network (it can walk out without the mercs' spawn room). `share` scales the distance
// from mercs (the second look's RENOWN_EXP_SPAWN_NEAR_SHARE).
bool IsRenownExpeditionSpawnOk(const float point[3], float dest[3], int bot, float scale, float share = 1.0)
{
    float nearest = GetRenownNearestGuardDistance(point);
    if (nearest >= 0.0 && nearest < g_CvarExpSpawnDistance.FloatValue * share)
    {
        return false;
    }
    return FindRenownSpotAt(point, dest, bot, scale) && IsRenownRobotSpotOpen(dest) && !IsRenownSeenByMerc(dest, scale);
}

float GetRenownSpawnSpread(const float point[3])
{
    float closest = -1.0;
    for (int index = 0; g_ExpSpawnRecent != null && index < g_ExpSpawnRecent.Length; index++)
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

// In ambush range of the mercs: no farther than RENOWN_EXP_AMBUSH_SHARE times
// the spawn distance from the nearest living merc. Without a merc, anywhere.
bool IsRenownAmbushRange(float nearest, float share = 1.0)
{
    return nearest < 0.0 || nearest <= g_CvarExpSpawnDistance.FloatValue * share * RENOWN_EXP_AMBUSH_SHARE;
}

// One candidate for PickRenownExpeditionPlace: when it passes every rule,
// kept if it spreads out more than the best so far. True once one is spread
// far enough to stop looking.
bool TryRenownExpeditionPlace(const float place[4], float dest[3], int bot, float scale, float share, float &bestSpread, bool &found)
{
    float point[3], stand[3];
    point[0] = place[0];
    point[1] = place[1];
    point[2] = place[2];
    if (!IsRenownExpeditionSpawnOk(point, stand, bot, scale, share))
    {
        return false;
    }
    float spread = GetRenownSpawnSpread(stand);
    if (spread > bestSpread)
    {
        bestSpread = spread;
        dest = stand;
        found = true;
    }
    return spread >= RENOWN_EXP_SPAWN_SPREAD;
}

// A fresh place for a new group. First the places in ambush range: every
// place is walked from a random start, and up to RENOWN_EXP_SPAWN_SAMPLES
// of those in range get the full checks. Only when none passes, random
// places anywhere, as far as they lie. Of those that pass, the first far
// from the recent places, else the best spread.
bool PickRenownExpeditionPlace(float dest[3], int bot, float scale, float share = 1.0)
{
    ArrayList places = GetRenownNavPlaces();
    if (places == null || places.Length == 0)
    {
        return false;
    }
    bool found;
    float bestSpread = -1.0;
    int count = places.Length;
    int step = GetRenownPlaceStep(count);
    int index = GetRandomInt(0, count - 1);
    int checked;
    for (int visit = 0; visit < count && checked < RENOWN_EXP_SPAWN_SAMPLES; visit++)
    {
        float place[4], point[3];
        places.GetArray(index, place, 4);
        index = (index + step) % count;
        point[0] = place[0];
        point[1] = place[1];
        point[2] = place[2];
        if (place[3] < RENOWN_SPOT_HULL_WIDTH * scale || !IsRenownAmbushRange(GetRenownNearestMercDistance(point), share))
        {
            continue;
        }
        checked++;
        if (TryRenownExpeditionPlace(place, dest, bot, scale, share, bestSpread, found))
        {
            return true;
        }
    }
    if (found)
    {
        return true;
    }
    for (int sample = 0; sample < RENOWN_EXP_SPAWN_SAMPLES; sample++)
    {
        float place[4];
        places.GetArray(GetRandomInt(0, count - 1), place, 4);
        if (place[3] < RENOWN_SPOT_HULL_WIDTH * scale)
        {
            continue;
        }
        if (TryRenownExpeditionPlace(place, dest, bot, scale, share, bestSpread, found))
        {
            break;
        }
    }
    return found;
}

// A step that visits every one of `count` places once: a prime that does
// not divide it, so neighbours in the nav file (often neighbours on the
// map) are not checked one after another.
int GetRenownPlaceStep(int count)
{
    int primes[4] = { 97, 89, 83, 79 };
    for (int index = 0; index < sizeof(primes); index++)
    {
        if (count % primes[index] != 0)
        {
            return primes[index] % count == 0 ? 1 : primes[index] % count;
        }
    }
    return 1;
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
    if (g_ExpSpawnRecent == null)
    {
        g_ExpSpawnRecent = new ArrayList(3);
    }
    g_ExpSpawnRecent.PushArray(place, 3);
    while (g_ExpSpawnRecent.Length > RENOWN_EXP_SPAWN_RECENT)
    {
        g_ExpSpawnRecent.Erase(0);
    }
}

// The robot's spawn, a moment after TF2 placed it: moved to a random place.
void PlaceRenownExpeditionRobot(int bot)
{
    bool giant = IsRenownGiantRobot(bot);
    float scale = giant ? RENOWN_TIER_MAX_GIANT_SCALE : RENOWN_TIER_MAX_SCALE;
    float now = GetGameTime();
    float dest[3];
    bool grouped = g_ExpGroupLeft > 0 && now < g_ExpGroupUntil && PickRenownGroupPlace(dest, bot, scale);
    if (!grouped)
    {
        if (!PickRenownExpeditionPlace(dest, bot, scale) && !PickRenownExpeditionPlace(dest, bot, scale, RENOWN_EXP_SPAWN_NEAR_SHARE))
        {
            g_ExpSpawnKept++;
            RenownTrace("exp_spawn_fallback", "bot=%d giant=%d places=%d", bot, giant, GetRenownNavPlaces().Length);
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
    g_ExpSpawnMoved++;
    RenownTrace("exp_spawn", "bot=%d dist=%.0f guard=%.0f group=%d/%d giant=%d pos=%.0f,%.0f,%.0f", bot, GetRenownNearestMercDistance(dest), GetRenownNearestGuardDistance(dest), g_ExpGroupSize - g_ExpGroupLeft, g_ExpGroupSize, giant, dest[0], dest[1], dest[2]);
}
