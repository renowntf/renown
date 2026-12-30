#if defined _RENOWN_SQ_THINGS_INCLUDED
    #endinput
#endif
#define _RENOWN_SQ_THINGS_INCLUDED

// What the side quests of more.inc put on the map: props and their outlines,
// one of them with health for the mercs to shoot down (the target), and one
// that drives along a route. Every entity is on one list, so SqRemoveThings
// leaves nothing behind. Also where such a thing may stand.

#define SQ_MAX_THINGS 64
#define SQ_SPOT_SAMPLES 32
// Away from the robots' spawn, from the bomb hatch and from control points.
#define SQ_THING_FROM_ROBOTS 1000.0
#define SQ_THING_FROM_HATCH 500.0
#define SQ_THING_FROM_POINT 400.0
#define SQ_ROUTE_TRIES 6

#define SQ_GLOW_GOLD "219 164 65 255"
#define SQ_GLOW_RED "207 106 50 255"
#define SQ_GLOW_GREEN "153 204 102 255"

// Shots and rockets hit it, players walk through it (PUSHAWAY).
#define SQ_TARGET_COLLISION 17

int g_SqThings[SQ_MAX_THINGS] = { INVALID_ENT_REFERENCE, ... };

int g_SqTargetRef = INVALID_ENT_REFERENCE;
int g_SqTargetHealth;
int g_SqTargetMost;
int g_SqTargetBar;

float g_SqRoute[SQ_ROUTE_POINTS][3];
int g_SqRouteCount;
float g_SqRouteLength;

void SqForgetThings()
{
    for (int index = 0; index < SQ_MAX_THINGS; index++)
    {
        g_SqThings[index] = INVALID_ENT_REFERENCE;
    }
    g_SqTargetRef = INVALID_ENT_REFERENCE;
    g_SqTargetHealth = 0;
    g_SqTargetMost = 0;
    g_SqTargetBar = 0;
    g_SqRouteCount = 0;
}

void SqRemoveThings()
{
    SqBarClear(g_SqTargetBar);
    for (int index = 0; index < SQ_MAX_THINGS; index++)
    {
        RemoveSqFortEntity(g_SqThings[index]);
    }
    SqForgetThings();
}

// The entity a reference still names, -1 for none.
int SqThing(int ref)
{
    int entity = ref == INVALID_ENT_REFERENCE ? -1 : EntRefToEntIndex(ref);
    return entity > MaxClients && IsValidEntity(entity) ? entity : -1;
}

// Puts an entity on the list; without room for it, it goes away at once.
bool SqKeepThing(int entity)
{
    for (int index = 0; index < SQ_MAX_THINGS; index++)
    {
        if (SqThing(g_SqThings[index]) == -1)
        {
            g_SqThings[index] = EntIndexToEntRef(entity);
            return true;
        }
    }
    RemoveEntity(entity);
    return false;
}

// A prop with an outline seen through walls (glow "": none). A solid one
// stops shots, not players. Returns its reference, or INVALID_ENT_REFERENCE.
int SqAddThing(const char[] model, const float origin[3], const float angles[3], const char[] scale, bool solid, const char[] glow, const char[] anim = "")
{
    int prop = CreateEntityByName("prop_dynamic_override");
    if (prop == -1)
    {
        return INVALID_ENT_REFERENCE;
    }
    DispatchKeyValue(prop, "targetname", "renown_sidequest_thing");
    DispatchKeyValue(prop, "model", model);
    DispatchKeyValue(prop, "modelscale", scale);
    DispatchKeyValue(prop, "solid", solid ? "2" : "0");
    if (anim[0] != '\0')
    {
        DispatchKeyValue(prop, "DefaultAnim", anim);
    }
    TeleportEntity(prop, origin, angles, NULL_VECTOR);
    if (!DispatchSpawn(prop) || !IsValidEntity(prop))
    {
        if (IsValidEntity(prop))
        {
            RemoveEntity(prop);
        }
        return INVALID_ENT_REFERENCE;
    }
    if (!SqKeepThing(prop))
    {
        return INVALID_ENT_REFERENCE;
    }
    if (anim[0] != '\0')
    {
        SetVariantString(anim);
        AcceptEntityInput(prop, "SetAnimation");
    }
    int outline = glow[0] != '\0' ? SqThing(SqOutline(prop, glow)) : -1;
    if (outline != -1)
    {
        SqKeepThing(outline);
    }
    return EntIndexToEntRef(prop);
}

void SqThingOrigin(int entity, float origin[3])
{
    GetEntPropVector(entity, Prop_Data, "m_vecAbsOrigin", origin);
}

// ---- The target: a prop the mercs destroy -----------------------------------------

// Gives a solid prop health of its own and TF2's boss bar.
void SqTargetStart(int ref, int health, const char[] name)
{
    int prop = SqThing(ref);
    if (prop == -1)
    {
        return;
    }
    g_SqTargetRef = ref;
    g_SqTargetHealth = health;
    g_SqTargetMost = health;
    g_SqTargetBar = SqBarAddFoe(name, health);
    SetEntProp(prop, Prop_Data, "m_takedamage", 2);
    SetEntProp(prop, Prop_Send, "m_CollisionGroup", SQ_TARGET_COLLISION);
    SDKHook(prop, SDKHook_OnTakeDamage, OnSqTargetTakeDamage);
}

// Only the mercs and what they own hurt it. The prop itself takes nothing, so
// TF2 never breaks it.
public Action OnSqTargetTakeDamage(int victim, int &attacker, int &inflictor, float &damage, int &damagetype)
{
    if (g_SqTargetHealth > 0 && damage > 0.0 && SqIsOnMercTeam(attacker) && SqThing(g_SqTargetRef) == victim)
    {
        g_SqTargetHealth -= RoundToCeil(damage);
        if (g_SqTargetHealth < 0)
        {
            g_SqTargetHealth = 0;
        }
    }
    return Plugin_Handled;
}

// Every tick: its health on the HUD and its marker. 1 destroyed (with an
// explosion), -1 gone some other way, 0 still up.
int SqTickTarget(const char[] name, float above)
{
    SqHudHealth(name, g_SqTargetHealth, g_SqTargetMost);
    SqBarSet(g_SqTargetBar, g_SqTargetHealth);
    int prop = SqThing(g_SqTargetRef);
    if (prop == -1)
    {
        return -1;
    }
    float origin[3];
    SqThingOrigin(prop, origin);
    if (g_SqTargetHealth <= 0)
    {
        SqShowBlast(origin, SQ_SOUND_TANK_BLAST);
        return 1;
    }
    if (SqLabelsDue())
    {
        origin[2] += above;
        SqShowSpotMarker(SQ_MORE_ANNOTATION, origin, name, SQ_LABEL_LIFETIME);
    }
    return 0;
}

// ---- The route: a prop that drives ------------------------------------------------

// A way of least to most units to goal that starts away from the mercs.
bool SqFindRouteTo(const float goal[3], float least, float most)
{
    int reads = 0;
    for (int attempt = 0; attempt < SQ_ROUTE_TRIES * 8 && reads < SQ_ROUTE_TRIES * 2; attempt++)
    {
        float start[3];
        if (!SqFindRouteSpot(start))
        {
            continue;
        }
        float direct = GetVectorDistance(start, goal);
        if (direct > most || direct < least * 0.5)
        {
            continue;
        }
        reads++;
        g_SqRouteCount = SqReadRoute(start, goal, g_SqRoute, g_SqRouteLength);
        if (g_SqRouteCount >= 2 && g_SqRouteLength >= least && g_SqRouteLength <= most)
        {
            return true;
        }
    }
    g_SqRouteCount = 0;
    return false;
}

// Puts the target where it should be now: it reaches the end of the route
// when the clock runs out.
void SqMoveTarget()
{
    int prop = SqThing(g_SqTargetRef);
    float point[3], yaw;
    if (prop == -1 || g_SqTargetHealth <= 0 || !SqRouteAt(g_SqRoute, g_SqRouteCount, SqRouteShare() * g_SqRouteLength, point, yaw))
    {
        return;
    }
    // TF2's own script moves it smoothly; a teleport shows as a jump.
    char code[160];
    FormatEx(code, sizeof(code), "self.SetAbsOrigin(Vector(%.1f, %.1f, %.1f)); self.SetAbsAngles(QAngle(0, %.1f, 0))", point[0], point[1], point[2], yaw);
    SetVariantString(code);
    AcceptEntityInput(prop, "RunScriptCode");
    float origin[3];
    SqThingOrigin(prop, origin);
    if (GetVectorDistance(origin, point) > 32.0)
    {
        float angles[3];
        angles[1] = yaw;
        TeleportEntity(prop, point, angles, NULL_VECTOR);
    }
}

// How far along its route the target is, 0.0 to 1.0.
float SqRouteShare()
{
    return SqShareOf(GetGameTime() - g_SqStartedAt, g_SqEndsAt - g_SqStartedAt);
}

// ---- Places -----------------------------------------------------------------------

// Clear of the map's own objectives: the bomb hatch or capture zone, and the
// control points.
bool SqClearOfObjectives(const float spot[3])
{
    float place[3];
    if (SqFindHatch(place) && GetVectorDistance(place, spot) < SQ_THING_FROM_HATCH)
    {
        return false;
    }
    int point = -1;
    while ((point = FindEntityByClassname(point, "team_control_point")) != -1)
    {
        SqThingOrigin(point, place);
        if (GetVectorDistance(place, spot) < SQ_THING_FROM_POINT)
        {
            return false;
        }
    }
    return true;
}

// Of a few open spots, the one closest to `walk` units from the nearest merc,
// clear of the map's objectives and, when the map allows, of the robots'
// spawn and (hidden) out of the mercs' sight. routed: a route can end there.
bool SqPickSpot(float origin[3], float walk, bool hidden = false, bool routed = false)
{
    SqReadRobotSpawns();
    float best = -1.0;
    for (int sample = 0; sample < SQ_SPOT_SAMPLES; sample++)
    {
        float spot[3];
        if (!(routed ? SqFindRouteSpot(spot) : SqFindSpot(spot)) || !SqClearOfObjectives(spot))
        {
            continue;
        }
        float score = SqGuardSpotScore(SqNearestMercDistance(spot), -1.0, walk, 0.0);
        if (!SqSpotFits(SqDistanceFromRobotSpawn(spot), -1.0, SQ_THING_FROM_ROBOTS, 0.0))
        {
            score += 20000.0;
        }
        if (hidden && SqIsSpotSeen(spot))
        {
            score += 10000.0;
        }
        if (best < 0.0 || score < best)
        {
            best = score;
            origin = spot;
        }
    }
    return best >= 0.0;
}

// A living merc sees this spot now.
bool SqIsSpotSeen(const float spot[3])
{
    float aim[3];
    aim = spot;
    aim[2] += 40.0;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!SqIsLivingMerc(client))
        {
            continue;
        }
        float eye[3];
        GetClientEyePosition(client, eye);
        if (IsSqFortSeenFrom(eye, aim))
        {
            return true;
        }
    }
    return false;
}

// The living merc nearest to origin within reach, 0 for none.
int SqMercAt(const float origin[3], float reach)
{
    int nearest = 0;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!SqIsLivingMerc(client))
        {
            continue;
        }
        float place[3];
        GetClientAbsOrigin(client, place);
        float distance = GetVectorDistance(place, origin);
        if (distance <= reach)
        {
            nearest = client;
            reach = distance;
        }
    }
    return nearest;
}
