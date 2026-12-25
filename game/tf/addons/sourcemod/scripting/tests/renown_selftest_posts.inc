// Self-test modes: doors, ground and where the merc stands.
// Included from renown_selftest_modes.inc.

// ---------------------------------------------------------------- map flow

void ClearModesTraces()
{
    g_TraceMap.Clear();
    g_TraceWave.Clear();
    g_RunStartDetail[0] = '\0';
    g_RunEndDetail[0] = '\0';
    g_TraceNotes[0] = '\0';
    g_ModifierBits = -1;
    g_StuckRemoved = 0;
}

// The doors near a robot that never left its spawn room, and whether they
// are shut: a normal map keeps its setup gates shut until the round timer's
// setup ends, and Mann vs. Machine has no setup.
void NoteDoors(const float near[3])
{
    char list[400];
    int shut;
    int total;
    int door = -1;
    while ((door = FindEntityByClassname(door, "func_door")) != -1)
    {
        float mins[3];
        float maxs[3];
        float origin[3];
        GetEntPropVector(door, Prop_Data, "m_vecAbsOrigin", origin);
        GetEntPropVector(door, Prop_Send, "m_vecMins", mins);
        GetEntPropVector(door, Prop_Send, "m_vecMaxs", maxs);
        for (int axis = 0; axis < 3; axis++)
        {
            origin[axis] += (mins[axis] + maxs[axis]) * 0.5;
        }
        float distance = GetVectorDistance(origin, near);
        if (distance > 2000.0)
        {
            continue;
        }
        total++;
        // 0 is open (at the top), 1 shut, 2 opening, 3 closing.
        int state = GetEntProp(door, Prop_Data, "m_toggle_state");
        if (state == 1 || state == 3)
        {
            shut++;
        }
        char doorName[64];
        GetEntPropString(door, Prop_Data, "m_iName", doorName, sizeof(doorName));
        if (strlen(list) < sizeof(list) - 90)
        {
            Format(list, sizeof(list), "%s%s%s %s (%.0f units)", list, list[0] != '\0' ? ", " : "", doorName[0] != '\0' ? doorName : "unnamed", state == 0 ? "open" : state == 1 ? "shut" : state == 2 ? "opening" : "closing", distance);
        }
    }
    Info("doors within 2000 units of it: %d, %d shut: %s", total, shut, total > 0 ? list : "none");
}

// In an Expedition the merc stands at the bomb hatch, in the open, as a
// defender does. A merc who never leaves the spawn room is out of the robots'
// reach: they cannot plan a route into it.
bool GroundBelow(const float from[3], float ground[3])
{
    float down[3] = { 90.0, 0.0, 0.0 };
    Handle trace = TR_TraceRayFilterEx(from, down, MASK_PLAYERSOLID, RayType_Infinite, TraceWorldOnly);
    bool hit = TR_DidHit(trace);
    if (hit)
    {
        TR_GetEndPosition(ground, trace);
        ground[2] += 8.0;
    }
    delete trace;
    return hit;
}

// How far beside the intel the merc stands, and how much lower the floor must
// be to count as beside a stand: more than a step, less than a storey.
#define STAND_ASIDE 128.0
#define STAND_MIN_DROP 18.0
#define STAND_MAX_DROP 120.0

// RED's intel can lie on a stand that no nav area leads off (ctf_2fort). TF2
// puts a Spy near a merc by the nav areas a walk from the merc reaches, so
// with the merc up there no Spy left its spawn room (#337). The merc stands on
// the floor beside it, as a defender does. No stand: the post stays.
void StepOffStand(float post[3])
{
    float mins[3] = { -24.0, -24.0, 0.0 };
    float maxs[3] = { 24.0, 24.0, 82.0 };
    float from[3];
    from = post;
    from[2] += 40.0;
    for (int step = 0; step < 8; step++)
    {
        float angle = DegToRad(45.0 * float(step));
        float side[3];
        side[0] = from[0] + Cosine(angle) * STAND_ASIDE;
        side[1] = from[1] + Sine(angle) * STAND_ASIDE;
        side[2] = from[2];
        Handle trace = TR_TraceRayFilterEx(from, side, MASK_PLAYERSOLID, RayType_EndPoint, TraceWorldOnly);
        bool wall = TR_DidHit(trace);
        delete trace;
        float ground[3];
        if (wall || !GroundBelow(side, ground))
        {
            continue;
        }
        float drop = post[2] - ground[2];
        if (drop <= STAND_MIN_DROP || drop > STAND_MAX_DROP)
        {
            continue;
        }
        trace = TR_TraceHullFilterEx(ground, ground, mins, maxs, MASK_PLAYERSOLID, TraceWorldOnly);
        bool blocked = TR_DidHit(trace);
        delete trace;
        if (!blocked)
        {
            post = ground;
            return;
        }
    }
}

// On a normal map run as AOT: the control point nearest to RED's spawns,
// which is the one RED holds last, or RED's intel on a CTF map.
bool FindAotPost()
{
    float center[3];
    int spawns;
    int entity = -1;
    while ((entity = FindEntityByClassname(entity, "info_player_teamspawn")) != -1)
    {
        if (GetEntProp(entity, Prop_Send, "m_iTeamNum") == 2)
        {
            float origin[3];
            GetEntPropVector(entity, Prop_Data, "m_vecAbsOrigin", origin);
            AddVectors(center, origin, center);
            spawns++;
        }
    }
    if (spawns == 0)
    {
        return false;
    }
    ScaleVector(center, 1.0 / float(spawns));
    float best = -1.0;
    float spot[3];
    char what[32];
    entity = -1;
    while ((entity = FindEntityByClassname(entity, "team_control_point")) != -1)
    {
        float origin[3];
        GetEntPropVector(entity, Prop_Data, "m_vecAbsOrigin", origin);
        float gap = GetVectorDistance(origin, center);
        if (best < 0.0 || gap < best)
        {
            best = gap;
            spot = origin;
            strcopy(what, sizeof(what), "the control point nearest to RED");
        }
    }
    if (best < 0.0)
    {
        entity = -1;
        while ((entity = FindEntityByClassname(entity, "item_teamflag")) != -1)
        {
            if (GetEntProp(entity, Prop_Send, "m_iTeamNum") == 2)
            {
                GetEntPropVector(entity, Prop_Data, "m_vecAbsOrigin", spot);
                best = 0.0;
                strcopy(what, sizeof(what), "RED's intel");
            }
        }
    }
    if (best < 0.0)
    {
        return false;
    }
    spot[2] += 48.0;
    if (!GroundBelow(spot, g_PostPos))
    {
        return false;
    }
    if (StrEqual(what, "RED's intel"))
    {
        StepOffStand(g_PostPos);
    }
    Info("the merc's post is %s at %.0f %.0f %.0f", what, g_PostPos[0], g_PostPos[1], g_PostPos[2]);
    return true;
}

void FindMercPost()
{
    g_Post = false;
    if (StrEqual(g_EntryMode, "aot"))
    {
        g_Post = FindAotPost();
        if (!g_Post)
        {
            Info("no control point or RED intel found; the merc stays in the spawn room, where robots cannot reach it");
        }
        return;
    }
    if (!StrEqual(g_EntryMode, "expedition"))
    {
        return;
    }
    int zone = -1;
    while ((zone = FindEntityByClassname(zone, "func_capturezone")) != -1)
    {
        float origin[3];
        float mins[3];
        float maxs[3];
        GetEntPropVector(zone, Prop_Data, "m_vecAbsOrigin", origin);
        GetEntPropVector(zone, Prop_Send, "m_vecMins", mins);
        GetEntPropVector(zone, Prop_Send, "m_vecMaxs", maxs);
        float top[3];
        top[0] = origin[0] + (mins[0] + maxs[0]) * 0.5;
        top[1] = origin[1] + (mins[1] + maxs[1]) * 0.5;
        top[2] = origin[2] + maxs[2] + 16.0;
        float down[3] = { 90.0, 0.0, 0.0 };
        Handle trace = TR_TraceRayFilterEx(top, down, MASK_PLAYERSOLID, RayType_Infinite, TraceWorldOnly);
        bool hit = TR_DidHit(trace);
        if (hit)
        {
            TR_GetEndPosition(g_PostPos, trace);
            g_PostPos[2] += 8.0;
        }
        delete trace;
        if (hit)
        {
            g_Post = true;
            Info("the merc's post is the bomb hatch at %.0f %.0f %.0f", g_PostPos[0], g_PostPos[1], g_PostPos[2]);
            return;
        }
    }
    Info("no bomb hatch found; the merc stays in the spawn room, where robots cannot reach it");
}

public bool TraceWorldOnly(int entity, int contentsMask)
{
    return entity == 0;
}
