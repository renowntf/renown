#if defined _RENOWN_SQ_KINDS_THINGS_INCLUDED
    #endinput
#endif
#define _RENOWN_SQ_KINDS_THINGS_INCLUDED

// Side quests with things to stop, carry or pick up (more.inc runs them):
//
//   tank     a small Tank drives a short way to a supply cache and gets there
//            when the clock runs out
//   supply   a briefcase to carry to a drop zone; the robots hunt its carrier
//   gold     Australium bars around the map, enough of them in time
//   magnet   the next robots drop marked credits, none may expire
//
// Bars and marked credits are props that give no Australium and no credits:
// the reward is the side quest's XP, so its cap holds.

#define SQ_TANK_MODEL "models/bots/boss_bot/boss_tank.mdl"
#define SQ_TANK_TRACK_LEFT "models/bots/boss_bot/tank_track_l.mdl"
#define SQ_TANK_TRACK_RIGHT "models/bots/boss_bot/tank_track_r.mdl"
#define SQ_CACHE_MODEL "models/props_gameplay/resupply_locker.mdl"
#define SQ_CASE_MODEL "models/flag/briefcase.mdl"
#define SQ_CASH_MODEL "models/items/currencypack_medium.mdl"
#define SQ_TANK_NAME "Rogue Tank"
#define SQ_TANK_SCALE "0.5"
#define SQ_TANK_CACHE_WALK 800.0
#define SQ_TANK_LEAST_ROUTE 1200.0
#define SQ_TANK_MOST_ROUTE 5000.0
#define SQ_CASE_WALK 900.0
#define SQ_CASE_TRIP 1800.0
#define SQ_CASE_LEAST_TRIP 700.0
#define SQ_CASE_REACH 90.0
#define SQ_PICKUP_REACH 90.0
#define SQ_MAX_PICKUPS 24
#define SQ_GOLD_APART 350.0
#define SQ_GOLD_TRIES 120

#define SQ_EF_BONEMERGE 0x001
#define SQ_EF_BONEMERGE_FASTCULL 0x080

ConVar g_SqCvarTankHealth;
ConVar g_SqCvarTankHealthPerMerc;
ConVar g_SqCvarGoldCount;
ConVar g_SqCvarGoldPerMerc;
ConVar g_SqCvarGoldSpare;
ConVar g_SqCvarMagnetCount;
ConVar g_SqCvarMagnetPerMerc;
ConVar g_SqCvarMagnetLife;

int g_SqCaseRef = INVALID_ENT_REFERENCE;
int g_SqCarrierUserId;
// Where the briefcase is, or was last.
float g_SqCaseSpot[3];

int g_SqPickups[SQ_MAX_PICKUPS] = { INVALID_ENT_REFERENCE, ... };
// When each one expires, 0.0 for never.
float g_SqPickupEnds[SQ_MAX_PICKUPS];
int g_SqPickupCount;

void CreateSqThingConVars()
{
    g_SqCvarTankHealth = CreateConVar("renown_sidequest_tank_health", "2000", "Side quests: the rogue Tank's health with one merc", FCVAR_NOTIFY, true, 1.0, true, 100000.0);
    g_SqCvarTankHealthPerMerc = CreateConVar("renown_sidequest_tank_health_per_merc", "750", "Side quests: health the rogue Tank gets for every merc past the first", FCVAR_NOTIFY, true, 0.0, true, 20000.0);
    g_SqCvarGoldCount = CreateConVar("renown_sidequest_gold_count", "4", "Side quests: Australium bars to pick up with one merc", FCVAR_NOTIFY, true, 1.0, true, float(SQ_MAX_PICKUPS));
    g_SqCvarGoldPerMerc = CreateConVar("renown_sidequest_gold_per_merc", "1", "Side quests: bars to pick up added for every merc past the first", FCVAR_NOTIFY, true, 0.0, true, 10.0);
    g_SqCvarGoldSpare = CreateConVar("renown_sidequest_gold_spare", "3", "Side quests: bars on the map beyond those needed", FCVAR_NOTIFY, true, 0.0, true, 20.0);
    g_SqCvarMagnetCount = CreateConVar("renown_sidequest_magnet_count", "5", "Side quests: robots that drop marked credits with one merc", FCVAR_NOTIFY, true, 1.0, true, float(SQ_MAX_PICKUPS));
    g_SqCvarMagnetPerMerc = CreateConVar("renown_sidequest_magnet_per_merc", "1", "Side quests: robots that drop marked credits added for every merc past the first", FCVAR_NOTIFY, true, 0.0, true, 10.0);
    g_SqCvarMagnetLife = CreateConVar("renown_sidequest_magnet_life", "20", "Side quests: seconds before marked credits expire", FCVAR_NOTIFY, true, 3.0, true, 300.0);
}

void SqForgetPickups()
{
    g_SqCaseRef = INVALID_ENT_REFERENCE;
    g_SqCarrierUserId = 0;
    for (int index = 0; index < SQ_MAX_PICKUPS; index++)
    {
        g_SqPickups[index] = INVALID_ENT_REFERENCE;
        g_SqPickupEnds[index] = 0.0;
    }
    g_SqPickupCount = 0;
}

// ---- Rogue Tank ------------------------------------------------------------------

bool SqStartTank(char[] goal, int maxlen)
{
    float cache[3], start[3], angles[3], flat[3];
    if (!SqPickSpot(cache, SQ_TANK_CACHE_WALK, false, true) || !SqFindRouteTo(cache, SQ_TANK_LEAST_ROUTE, SQ_TANK_MOST_ROUTE))
    {
        return false;
    }
    if (!SqRouteAt(g_SqRoute, g_SqRouteCount, 0.0, start, angles[1]))
    {
        return false;
    }
    int tank = SqAddThing(SQ_TANK_MODEL, start, angles, SQ_TANK_SCALE, true, SQ_GLOW_RED, "movement");
    if (tank == INVALID_ENT_REFERENCE || SqAddThing(SQ_CACHE_MODEL, cache, flat, "1.0", false, SQ_GLOW_GREEN) == INVALID_ENT_REFERENCE)
    {
        return false;
    }
    SqAddTankTrack(tank, SQ_TANK_TRACK_LEFT);
    SqAddTankTrack(tank, SQ_TANK_TRACK_RIGHT);
    SqTargetStart(tank, SqScaledCount(g_SqCvarTankHealth.IntValue, g_SqCvarTankHealthPerMerc.IntValue, SqSquadSize()), SQ_TANK_NAME);
    SqLog("side quest tank", "%.0f units to the supply cache", g_SqRouteLength);
    strcopy(goal, maxlen, "Destroy the rogue Tank before it reaches the supply cache");
    return true;
}

// The Tank's tracks are models of their own that follow its bones.
void SqAddTankTrack(int tankRef, const char[] model)
{
    float place[3], flat[3];
    int tank = SqThing(tankRef);
    if (tank == -1)
    {
        return;
    }
    SqThingOrigin(tank, place);
    int track = SqThing(SqAddThing(model, place, flat, SQ_TANK_SCALE, false, "", "forward"));
    if (track == -1)
    {
        return;
    }
    SetVariantString("!activator");
    AcceptEntityInput(track, "SetParent", tank, track);
    TeleportEntity(track, flat, flat, NULL_VECTOR);
    SetEntProp(track, Prop_Send, "m_fEffects", GetEntProp(track, Prop_Send, "m_fEffects") | SQ_EF_BONEMERGE | SQ_EF_BONEMERGE_FASTCULL);
}

int SqTickTank(bool timeUp)
{
    int state = SqTickTarget(SQ_TANK_NAME, 100.0);
    if (state > 0)
    {
        return 1;
    }
    if (state < 0)
    {
        SqSetFail("The Tank is gone", true);
        return -1;
    }
    char line[64];
    FormatEx(line, sizeof(line), "%d%% of the way", RoundToFloor(SqRouteShare() * 100.0));
    SqHudLine(line);
    if (SqLabelsDue())
    {
        float cache[3];
        cache = g_SqRoute[g_SqRouteCount - 1];
        cache[2] += 96.0;
        SqShowSpotMarker(SQ_MORE_ANNOTATION_SECOND, cache, "Supply cache", SQ_LABEL_LIFETIME);
    }
    if (!timeUp)
    {
        return 0;
    }
    SqShowBlast(g_SqRoute[g_SqRouteCount - 1], SQ_SOUND_BOMB_BLAST);
    SqSetFail("The Tank reached the supply cache", true);
    return -1;
}

// ---- Supply run --------------------------------------------------------------------

bool SqStartSupply(char[] goal, int maxlen)
{
    float zone[3];
    if (!SqPickSpot(g_SqCaseSpot, SQ_CASE_WALK) || !SqPickDropZone(g_SqCaseSpot, zone) || !SqPlaceCase())
    {
        return false;
    }
    SqZoneOpen(zone, g_SqCvarRadius.FloatValue, false, 153, 204, 102);
    strcopy(goal, maxlen, "Carry the briefcase to the drop zone");
    return true;
}

// Of a few open spots, the one closest to SQ_CASE_TRIP units from the
// briefcase that robots and mercs can walk to.
bool SqPickDropZone(const float from[3], float zone[3])
{
    float best = -1.0;
    for (int sample = 0; sample < SQ_SPOT_SAMPLES; sample++)
    {
        float spot[3];
        if (!SqFindSpot(spot) || !SqClearOfObjectives(spot))
        {
            continue;
        }
        float distance = GetVectorDistance(from, spot);
        float score = FloatAbs(distance - SQ_CASE_TRIP);
        if (distance >= SQ_CASE_LEAST_TRIP && (best < 0.0 || score < best))
        {
            best = score;
            zone = spot;
        }
    }
    return best >= 0.0;
}

// Puts the briefcase down at g_SqCaseSpot.
bool SqPlaceCase()
{
    float place[3], flat[3];
    place = g_SqCaseSpot;
    place[2] += 12.0;
    g_SqCarrierUserId = 0;
    g_SqCaseRef = SqAddThing(SQ_CASE_MODEL, place, flat, "1.0", false, SQ_GLOW_GOLD);
    return g_SqCaseRef != INVALID_ENT_REFERENCE;
}

// The living merc with the briefcase, 0 for none.
int SqCarrier()
{
    int client = g_SqCarrierUserId != 0 ? GetClientOfUserId(g_SqCarrierUserId) : 0;
    return SqIsLivingMerc(client) ? client : 0;
}

// Who picks it up, and where it falls when its carrier goes down or leaves.
void SqWatchCase()
{
    int carrier = SqCarrier();
    if (carrier != 0)
    {
        GetClientAbsOrigin(carrier, g_SqCaseSpot);
        return;
    }
    int prop = SqThing(g_SqCaseRef);
    if (g_SqCarrierUserId != 0 || prop == -1)
    {
        // It fell, or went away with its carrier: a new one lies there.
        if (prop != -1)
        {
            RemoveEntity(prop);
        }
        float spot[3];
        if (SqFindThingSpot(g_SqCaseSpot, spot))
        {
            g_SqCaseSpot = spot;
        }
        SqPlaceCase();
        return;
    }
    int merc = SqMercAt(g_SqCaseSpot, SQ_CASE_REACH);
    if (merc == 0)
    {
        return;
    }
    g_SqCarrierUserId = GetClientUserId(merc);
    SetVariantString("!activator");
    AcceptEntityInput(prop, "SetParent", merc, prop);
    SetVariantString("flag");
    AcceptEntityInput(prop, "SetParentAttachment", merc, prop);
    EmitSoundToAll(SQ_SOUND_PICKUP, merc);
    RenownChatAll("{value}%N{reset} has the briefcase, the robots know", merc);
}

int SqTickSupply(bool timeUp)
{
    char line[96];
    int carrier = SqCarrier();
    SqZoneRefresh("Drop zone");
    if (carrier != 0)
    {
        float origin[3];
        GetClientAbsOrigin(carrier, origin);
        if (SqInZone(carrier))
        {
            return 1;
        }
        SqHoldRobotMarker(SQ_MORE_MARKER_SLOT, origin);
        FormatEx(line, sizeof(line), "%N has the briefcase", carrier);
        if (SqLabelsDue())
        {
            SqShowFollowMarker(SQ_MORE_ANNOTATION, carrier, "Briefcase", SQ_LABEL_LIFETIME);
        }
    }
    else
    {
        SqReleaseRobotMarker(SQ_MORE_MARKER_SLOT);
        strcopy(line, sizeof(line), "Pick up the briefcase");
        if (SqLabelsDue())
        {
            float above[3];
            above = g_SqCaseSpot;
            above[2] += 48.0;
            SqShowSpotMarker(SQ_MORE_ANNOTATION, above, "Briefcase", SQ_LABEL_LIFETIME);
        }
    }
    SqHudLine(line);
    return timeUp ? -1 : 0;
}

// ---- Pickups: Gold rush and Money magnet ---------------------------------------

// Puts one pickup down; life 0.0 stays. False when it cannot.
bool SqAddPickup(const char[] model, const float spot[3], const char[] scale, float life)
{
    if (g_SqPickupCount >= SQ_MAX_PICKUPS || !SqHasEntityRoom())
    {
        return false;
    }
    float place[3], angles[3];
    place = spot;
    place[2] += 12.0;
    angles[1] = GetRandomFloat(0.0, 360.0);
    int ref = SqAddThing(model, place, angles, scale, false, SQ_GLOW_GOLD);
    if (ref == INVALID_ENT_REFERENCE)
    {
        return false;
    }
    g_SqPickups[g_SqPickupCount] = ref;
    g_SqPickupEnds[g_SqPickupCount] = life > 0.0 ? GetGameTime() + life : 0.0;
    g_SqPickupCount++;
    return true;
}

// Every pickup a merc touches counts. One that went away with no merc near is
// not their fault, so it counts too.
void SqWatchPickups()
{
    for (int index = 0; index < g_SqPickupCount; index++)
    {
        if (g_SqPickups[index] == INVALID_ENT_REFERENCE)
        {
            continue;
        }
        int prop = SqThing(g_SqPickups[index]);
        if (prop != -1)
        {
            float origin[3];
            SqThingOrigin(prop, origin);
            int merc = SqMercAt(origin, SQ_PICKUP_REACH);
            if (merc == 0)
            {
                continue;
            }
            EmitSoundToAll(SQ_SOUND_PICKUP, merc);
            RemoveEntity(prop);
        }
        g_SqPickups[index] = INVALID_ENT_REFERENCE;
        g_SqDone++;
    }
}

// Seconds until the next pickup expires (below 0: one did); a big number when
// none will.
float SqNextExpiry()
{
    float left = 99999.0;
    for (int index = 0; index < g_SqPickupCount; index++)
    {
        if (g_SqPickups[index] == INVALID_ENT_REFERENCE || g_SqPickupEnds[index] <= 0.0)
        {
            continue;
        }
        float seconds = g_SqPickupEnds[index] - GetGameTime();
        left = seconds < left ? seconds : left;
    }
    return left;
}

// Every player gets a marker on the pickup nearest to them.
void SqLabelPickups(const char[] text)
{
    if (!SqLabelsDue())
    {
        return;
    }
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!SqSeesMarkers(client))
        {
            continue;
        }
        float eye[3], spot[3];
        GetClientAbsOrigin(client, eye);
        float best = -1.0;
        for (int index = 0; index < g_SqPickupCount; index++)
        {
            int prop = SqThing(g_SqPickups[index]);
            if (prop == -1)
            {
                continue;
            }
            float origin[3];
            SqThingOrigin(prop, origin);
            float distance = GetVectorDistance(eye, origin);
            if (best < 0.0 || distance < best)
            {
                best = distance;
                spot = origin;
            }
        }
        if (best >= 0.0)
        {
            spot[2] += 32.0;
            SqShowSpotMarkerTo(client, SQ_MORE_ANNOTATION, spot, text, SQ_LABEL_LIFETIME);
        }
    }
}

int SqPickupGoal(ConVar base, ConVar perMerc)
{
    int wanted = SqScaledCount(base.IntValue, perMerc.IntValue, SqSquadSize());
    return wanted > SQ_MAX_PICKUPS ? SQ_MAX_PICKUPS : wanted;
}

bool SqStartGold(char[] goal, int maxlen)
{
    g_SqGoal = SqPickupGoal(g_SqCvarGoldCount, g_SqCvarGoldPerMerc);
    int wanted = g_SqGoal + g_SqCvarGoldSpare.IntValue;
    wanted = wanted > SQ_MAX_PICKUPS ? SQ_MAX_PICKUPS : wanted;
    for (int attempt = 0; attempt < SQ_GOLD_TRIES && g_SqPickupCount < wanted; attempt++)
    {
        float spot[3];
        if (SqFindSpot(spot) && SqClearOfObjectives(spot) && SqClearOfPickups(spot, SQ_GOLD_APART) && !SqAddPickup(SQ_GOLD_MODEL, spot, "2.0", 0.0))
        {
            break;
        }
    }
    if (g_SqPickupCount < g_SqGoal)
    {
        return false;
    }
    FormatEx(goal, maxlen, "Pick up %d Australium bars", g_SqGoal);
    return true;
}

bool SqClearOfPickups(const float spot[3], float apart)
{
    for (int index = 0; index < g_SqPickupCount; index++)
    {
        int prop = SqThing(g_SqPickups[index]);
        float origin[3];
        if (prop == -1)
        {
            continue;
        }
        SqThingOrigin(prop, origin);
        if (GetVectorDistance(origin, spot) < apart)
        {
            return false;
        }
    }
    return true;
}

int SqTickGold(bool timeUp)
{
    char line[64];
    FormatEx(line, sizeof(line), "Australium  %d / %d", g_SqDone, g_SqGoal);
    SqHudLine(line);
    SqLabelPickups("Australium");
    return SqGoalResult(g_SqDone, g_SqGoal, false, timeUp);
}

bool SqStartMagnet(char[] goal, int maxlen)
{
    g_SqGoal = SqPickupGoal(g_SqCvarMagnetCount, g_SqCvarMagnetPerMerc);
    FormatEx(goal, maxlen, "Pick up the marked credits of the next %d robots", g_SqGoal);
    return true;
}

// A robot of the group fell. Where no merc could reach its credits, the next
// robot drops them.
void SqDropMarkedCash(int robot)
{
    float origin[3], spot[3];
    GetClientAbsOrigin(robot, origin);
    if (g_SqPickupCount < g_SqGoal && SqFindThingSpot(origin, spot))
    {
        SqAddPickup(SQ_CASH_MODEL, spot, "1.0", g_SqCvarMagnetLife.FloatValue);
    }
}

int SqTickMagnet(bool timeUp)
{
    char line[96];
    float left = SqNextExpiry();
    FormatEx(line, sizeof(line), "Marked credits  %d / %d", g_SqDone, g_SqGoal);
    SqHudLine(line);
    if (left < 9999.0)
    {
        FormatEx(line, sizeof(line), "Next expires in %d s", left > 0.0 ? RoundToCeil(left) : 0);
        SqHudLine(line);
    }
    SqLabelPickups("Marked credits");
    if (left <= 0.0)
    {
        SqSetFail("Marked credits expired", true);
    }
    return SqGoalResult(g_SqDone, g_SqGoal, left <= 0.0, timeUp);
}
