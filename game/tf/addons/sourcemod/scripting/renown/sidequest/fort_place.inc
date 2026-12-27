#if defined _RENOWN_SQ_FORT_PLACE_INCLUDED
    #endinput
#endif
#define _RENOWN_SQ_FORT_PLACE_INCLUDED

// The fort's place and its props (sidequest/fort.inc). The place is open,
// level ground by the bomb hatch that the robots can walk to, with room for
// the whole fort and nobody on it: rings around the hatch from the inside
// out, then any open spot away from the robots' spawn.

#define SQ_FORT_MODEL "models/props_mvm/barrel_crate.mdl"
#define SQ_FORT_WALL_MODEL "models/props_mvm/sack_stack.mdl"
#define SQ_FORT_TARGETNAME "renown_fort"
#define SQ_FORT_GLOW "219 164 65 255"
#define SQ_FORT_MARKER_SLOT 4
#define SQ_FORT_ANNOTATION (SQ_ANNOTATION_BASE + 5 * (MAXPLAYERS + 1))
// The crates, then the walls.
#define SQ_FORT_WALLS 4
#define SQ_FORT_PARTS (SQ_FORT_WALLS + 1)
// The walls stand this far out on the diagonals.
#define SQ_FORT_WALL_RADIUS 95.0
// Level ground: no wall further than this above or below the crates.
#define SQ_FORT_STEP 24.0
#define SQ_FORT_RING_STEPS 12
#define SQ_FORT_RANDOM_TRIES 24
#define SQ_FORT_FROM_ROBOTS 1200.0
// Nobody is this near when it comes back at the same place.
#define SQ_FORT_CLEAR 170.0
#define SQ_FORT_AIM_HEIGHT 55.0
#define SQ_FORT_LABEL_HEIGHT 140.0
// A map with no place: the next look during the setup. Also how long a lost
// round has to end before a new fort may come.
#define SQ_FORT_RETRY 5.0

float g_SqFortRings[] = { 320.0, 420.0, 540.0, 700.0, 900.0, 1200.0 };
// The hatch's middle can be under the floor around it.
float g_SqFortLifts[] = { 0.0, 96.0 };

bool g_SqFortUp;
// This map has a place, kept for the next fort (renown_fort_moves 0).
bool g_SqFortHasSpot;
float g_SqFortSpot[3];
float g_SqFortWallSpots[SQ_FORT_WALLS][3];
float g_SqFortNextTry;
int g_SqFortRefs[SQ_FORT_PARTS] = { INVALID_ENT_REFERENCE, ... };
int g_SqFortGlow = INVALID_ENT_REFERENCE;
// A blocked hit of a merc is logged once a fort.
bool g_SqFortBlockTold;

void SqFortPlaceMapStart()
{
    PrecacheModel(SQ_FORT_MODEL, true);
    PrecacheModel(SQ_FORT_WALL_MODEL, true);
    ForgetSqFortParts();
    g_SqFortUp = false;
    g_SqFortHasSpot = false;
    g_SqFortNextTry = 0.0;
}

void ForgetSqFortParts()
{
    for (int part = 0; part < SQ_FORT_PARTS; part++)
    {
        g_SqFortRefs[part] = INVALID_ENT_REFERENCE;
    }
    g_SqFortGlow = INVALID_ENT_REFERENCE;
}

// Every tick of a Fort run: places the fort once a merc plays, and puts it
// back when TF2 cleared the round's entities. False while none stands.
bool KeepSqFortStanding()
{
    if (g_SqFortUp)
    {
        return IsSqFortPart(g_SqFortRefs[0]) || BuildSqFort();
    }
    float now = GetGameTime();
    if (now < g_SqFortNextTry || !SqAnyLivingMerc())
    {
        return false;
    }
    if (!PlaceSqFort())
    {
        g_SqFortNextTry = now + SQ_FORT_RETRY;
        return false;
    }
    char clock[16], announcement[160];
    SqFormatClock(g_SqCvarFortSeconds.IntValue, clock, sizeof(clock));
    RenownChatAll("{value}The fort{reset} is marked, keep it standing for %s", clock);
    FormatEx(announcement, sizeof(announcement), "DEFEND THE FORT\nIt is marked, go and look\nKeep it standing for %s", clock);
    ShowRenownAnnouncement(announcement);
    return true;
}

bool SqAnyLivingMerc()
{
    for (int client = 1; client <= MaxClients; client++)
    {
        if (SqIsLivingMerc(client))
        {
            return true;
        }
    }
    return false;
}

// A new fort, at the last place unless it moves or somebody stands there.
bool PlaceSqFort()
{
    bool kept = g_SqFortHasSpot && !g_SqCvarFortMoves.BoolValue && IsSqFortSpotClear();
    if (!kept && !FindSqFortSpot())
    {
        return false;
    }
    g_SqFortHasSpot = true;
    g_SqFortBlockTold = false;
    if (!BuildSqFort())
    {
        return false;
    }
    g_SqFortUp = true;
    float hatch[3];
    int fromHatch = SqFindHatch(hatch) ? RoundToNearest(GetVectorDistance(hatch, g_SqFortSpot)) : -1;
    RenownTrace("fort_placed", "from_hatch=%d kept=%d", fromHatch, kept);
    SqLog("fort placed", "%d units from the hatch, at %s place", fromHatch, kept ? "the same" : "a new");
    return true;
}

bool IsSqFortSpotClear()
{
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsClientInGame(client) || !IsPlayerAlive(client))
        {
            continue;
        }
        float origin[3];
        GetClientAbsOrigin(client, origin);
        if (GetVectorDistance(origin, g_SqFortSpot) < SQ_FORT_CLEAR)
        {
            return false;
        }
    }
    return true;
}

// ---- The place ----------------------------------------------------------------

bool FindSqFortSpot()
{
    SqReadRobotSpawns();
    float hatch[3], point[3];
    if (SqFindHatch(hatch))
    {
        float turn = GetRandomFloat(0.0, 360.0);
        for (int ring = 0; ring < sizeof(g_SqFortRings); ring++)
        {
            for (int step = 0; step < SQ_FORT_RING_STEPS * sizeof(g_SqFortLifts); step++)
            {
                float angle = DegToRad(turn + 360.0 * float(step % SQ_FORT_RING_STEPS) / float(SQ_FORT_RING_STEPS));
                point[0] = hatch[0] + Cosine(angle) * g_SqFortRings[ring];
                point[1] = hatch[1] + Sine(angle) * g_SqFortRings[ring];
                point[2] = hatch[2] + g_SqFortLifts[step / SQ_FORT_RING_STEPS];
                if (FitSqFort(point))
                {
                    return true;
                }
            }
        }
    }
    for (int attempt = 0; attempt < SQ_FORT_RANDOM_TRIES; attempt++)
    {
        if (SqFindSpot(point) && FitSqFort(point))
        {
            return true;
        }
    }
    return false;
}

// Room for the crates and every wall on level ground here: keeps the place.
bool FitSqFort(const float point[3])
{
    float ground[3], walls[SQ_FORT_WALLS][3];
    if (!SqGroundAt(point, ground) || !SqGroundReachable(ground) || !SqSpotFits(SqDistanceFromRobotSpawn(ground), -1.0, SQ_FORT_FROM_ROBOTS, 0.0))
    {
        return false;
    }
    for (int wall = 0; wall < SQ_FORT_WALLS; wall++)
    {
        float corner[3];
        float angle = DegToRad(GetSqFortWallYaw(wall));
        corner[0] = ground[0] + Cosine(angle) * SQ_FORT_WALL_RADIUS;
        corner[1] = ground[1] + Sine(angle) * SQ_FORT_WALL_RADIUS;
        corner[2] = ground[2] + SQ_FORT_STEP;
        if (!SqGroundAt(corner, walls[wall]) || FloatAbs(walls[wall][2] - ground[2]) > SQ_FORT_STEP)
        {
            return false;
        }
    }
    g_SqFortSpot = ground;
    for (int wall = 0; wall < SQ_FORT_WALLS; wall++)
    {
        g_SqFortWallSpots[wall] = walls[wall];
    }
    return true;
}

float GetSqFortWallYaw(int wall)
{
    return 45.0 + 90.0 * float(wall);
}

// ---- The props ----------------------------------------------------------------

bool BuildSqFort()
{
    RemoveSqFortParts();
    float flat[3];
    int core = SpawnSqFortPart(SQ_FORT_TARGETNAME, SQ_FORT_MODEL, g_SqFortSpot, flat);
    if (core == INVALID_ENT_REFERENCE)
    {
        LogError("Renown could not build the fort on %s", g_CurrentMap);
        return false;
    }
    g_SqFortRefs[0] = core;
    for (int wall = 0; wall < SQ_FORT_WALLS; wall++)
    {
        float angles[3];
        angles[1] = GetSqFortWallYaw(wall);
        g_SqFortRefs[wall + 1] = SpawnSqFortPart("renown_fort_wall", SQ_FORT_WALL_MODEL, g_SqFortWallSpots[wall], angles);
    }
    g_SqFortGlow = CreateRenownOutline(SQ_FORT_TARGETNAME, SQ_FORT_GLOW);
    return true;
}

int SpawnSqFortPart(const char[] targetname, const char[] model, const float origin[3], const float angles[3])
{
    int prop = CreateEntityByName("prop_dynamic_override");
    if (prop == -1)
    {
        return INVALID_ENT_REFERENCE;
    }
    DispatchKeyValue(prop, "targetname", targetname);
    DispatchKeyValue(prop, "model", model);
    // The model's own shape: players and shots stop at it.
    DispatchKeyValue(prop, "solid", "6");
    TeleportEntity(prop, origin, angles, NULL_VECTOR);
    if (!DispatchSpawn(prop) || !IsValidEntity(prop))
    {
        if (IsValidEntity(prop))
        {
            RemoveEntity(prop);
        }
        return INVALID_ENT_REFERENCE;
    }
    SDKHook(prop, SDKHook_OnTakeDamage, OnSqFortTakeDamage);
    return EntIndexToEntRef(prop);
}

// No hit of TF2's own touches the fort: fort.inc alone counts what the
// robots do to it, so a merc, a Sentry Gun or one huge blow never hurts it.
public Action OnSqFortTakeDamage(int victim, int &attacker, int &inflictor, float &damage, int &damagetype)
{
    if (!g_SqFortBlockTold && SqIsLivingMerc(attacker))
    {
        g_SqFortBlockTold = true;
        SqLog("fort", "a merc's hit did nothing to it");
    }
    return Plugin_Handled;
}

void RemoveSqFortParts()
{
    for (int part = 0; part < SQ_FORT_PARTS; part++)
    {
        RemoveSqFortEntity(g_SqFortRefs[part]);
    }
    RemoveSqFortEntity(g_SqFortGlow);
    ForgetSqFortParts();
}

void RemoveSqFortEntity(int ref)
{
    int entity = ref == INVALID_ENT_REFERENCE ? -1 : EntRefToEntIndex(ref);
    if (entity > MaxClients && IsValidEntity(entity))
    {
        RemoveEntity(entity);
    }
}

void RemoveSqFort()
{
    if (!g_SqFortUp)
    {
        return;
    }
    g_SqFortUp = false;
    g_SqFortNextTry = 0.0;
    RemoveSqFortParts();
    SqHideMarker(SQ_FORT_ANNOTATION);
}

// ref still names a part of the fort in the world.
bool IsSqFortPart(int ref)
{
    int entity = ref == INVALID_ENT_REFERENCE ? -1 : EntRefToEntIndex(ref);
    return entity > MaxClients && IsValidEntity(entity);
}

// ---- Seen by players and robots --------------------------------------------------

// The floating marker with the distance: from the setup on, with the health
// left once the wave runs (percent 0: not yet).
void LabelSqFort(int percent)
{
    char text[64];
    if (percent > 0)
    {
        FormatEx(text, sizeof(text), "The fort\n%d%% health", percent);
    }
    else
    {
        strcopy(text, sizeof(text), "Defend the fort");
    }
    float above[3];
    above = g_SqFortSpot;
    above[2] += SQ_FORT_LABEL_HEIGHT;
    SqShowSpotMarker(SQ_FORT_ANNOTATION, above, text, SQ_LABEL_LIFETIME);
}

void GetSqFortAim(float aim[3])
{
    aim = g_SqFortSpot;
    aim[2] += SQ_FORT_AIM_HEIGHT;
}

// Nothing of the world or a building stands between them.
bool IsSqFortSeenFrom(const float eye[3], const float aim[3])
{
    Handle trace = TR_TraceRayFilterEx(eye, aim, MASK_SHOT, RayType_EndPoint, SqFortTraceFilter);
    bool blocked = TR_DidHit(trace);
    delete trace;
    return !blocked;
}

public bool SqFortTraceFilter(int entity, int contentsMask)
{
    if (entity >= 1 && entity <= MaxClients)
    {
        return false;
    }
    for (int part = 0; part < SQ_FORT_PARTS; part++)
    {
        if (entity > 0 && EntRefToEntIndex(g_SqFortRefs[part]) == entity)
        {
            return false;
        }
    }
    return true;
}
