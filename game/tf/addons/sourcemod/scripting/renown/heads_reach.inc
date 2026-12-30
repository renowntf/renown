#if defined _RENOWN_HEADS_REACH_INCLUDED
    #endinput
#endif
#define _RENOWN_HEADS_REACH_INCLUDED

// Robot heads within reach. Included from heads.inc.
//
//   - MEDIC: a merc who looks at a head in range and calls MEDIC picks up
//     their copy, like walking over it. That call is not shouted. With no
//     head to take, the call goes out as always.
//   - A HUD line tells a merc when the head they look at can be called.
//   - An explosion, or any other hit, never moves a head: its damage, which
//     carries the push, stops at the prop.
//   - A head that comes to rest out of bounds or where no merc can walk moves
//     to the nearest open nav place, else beside the nearest living merc. A
//     head that moves again later is checked again.
//   - A head that fell through the floor is held where it is moved to. Let go
//     over the same floor it fell through that too, three times in a second,
//     and was lost.
//
// ConVars: renown_heads_medic, renown_heads_medic_range,
// renown_heads_medic_aim, renown_heads_hud, renown_heads_move_reach and
// renown_heads_move_wait.

// TF2's voice menu entry for "MEDIC!".
#define RENOWN_HEAD_MEDIC_MENU "0"
#define RENOWN_HEAD_MEDIC_ITEM "0"
// The point of a head that is looked at and checked, over its origin: the
// origin itself can lie a little in the floor.
#define RENOWN_HEAD_LIFT 16.0
#define RENOWN_HEAD_HUD_EVERY 0.3
#define RENOWN_HEAD_HUD_HOLD 0.6
// Above the revive line (0.82, revives_hud.inc).
#define RENOWN_HEAD_HUD_Y 0.76
// A head rests once it stayed within this many units for this long.
#define RENOWN_HEAD_REST_UNITS 4.0
#define RENOWN_HEAD_REST_SECONDS 0.5
// Where a merc could stand to walk over a head: on it, or on one of eight
// points this far around it (inside RENOWN_HEAD_REACH).
#define RENOWN_HEAD_STAND_POINTS 9
#define RENOWN_HEAD_STAND_REACH 36.0
// The nearest nav places tried for a head, and how often one head moves.
#define RENOWN_HEAD_PLACE_TRIES 24
#define RENOWN_HEAD_MOVES 3
// A held head stands on the floor by its model's lowest point, never higher
// than this over it.
#define RENOWN_HEAD_HOLD_LIFT 32.0

ConVar g_CvarHeadsMedic;
ConVar g_CvarHeadsMedicRange;
ConVar g_CvarHeadsMedicAim;
ConVar g_CvarHeadsHud;
ConVar g_CvarHeadsMoveReach;
ConVar g_CvarHeadsMoveWait;

Handle g_HeadHud;
bool g_HeadHudShown[MAXPLAYERS + 1];
float g_HeadHudNextAt;

// Per head slot: where it lay last and since when, since when it waits for
// its check, whether it was checked there, how often it was moved, and
// whether its first explosion is in the log.
float g_HeadRestSpot[RENOWN_HEAD_MAX_LIVE][3];
float g_HeadRestSince[RENOWN_HEAD_MAX_LIVE];
float g_HeadCheckFrom[RENOWN_HEAD_MAX_LIVE];
bool g_HeadChecked[RENOWN_HEAD_MAX_LIVE];
int g_HeadMoves[RENOWN_HEAD_MAX_LIVE];
bool g_HeadBlastTold[RENOWN_HEAD_MAX_LIVE];

void InitRenownHeadReach()
{
    g_CvarHeadsMedic = CreateConVar("renown_heads_medic", "1", "A merc who looks at a robot head and calls MEDIC picks it up (0: only by walking over it)", _, true, 0.0, true, 1.0);
    g_CvarHeadsMedicRange = CreateConVar("renown_heads_medic_range", "250", "How far from their eyes a merc can pick up a robot head with a MEDIC call, in units", _, true, 0.0, true, 2000.0);
    g_CvarHeadsMedicAim = CreateConVar("renown_heads_medic_aim", "0.94", "How straight a merc must look at a robot head to call it: the cosine of the angle, 1 is dead on, 0.94 about 20 degrees", _, true, 0.0, true, 1.0);
    g_CvarHeadsHud = CreateConVar("renown_heads_hud", "1", "Show a HUD line when a merc can pick up a robot head with a MEDIC call", _, true, 0.0, true, 1.0);
    g_CvarHeadsMoveReach = CreateConVar("renown_heads_move_reach", "3000", "How far a robot head that no merc can walk to is moved to an open nav place, in units (0: heads are never moved)", _, true, 0.0, true, 65536.0);
    g_CvarHeadsMoveWait = CreateConVar("renown_heads_move_wait", "3", "A robot head that does not come to rest is checked after this many seconds", _, true, 0.5, true, 30.0);
    g_HeadHud = CreateHudSynchronizer();
    AddCommandListener(OnRenownHeadVoiceMenu, "voicemenu");
}

void RenownHeadReachMapStart()
{
    g_HeadHudNextAt = 0.0;
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        g_HeadHudShown[client] = false;
    }
}

// ---- The MEDIC call -----------------------------------------------------------

public Action OnRenownHeadVoiceMenu(int client, const char[] command, int args)
{
    if (args < 2)
    {
        return Plugin_Continue;
    }
    char menu[8], item[8];
    GetCmdArg(1, menu, sizeof(menu));
    GetCmdArg(2, item, sizeof(item));
    return AnswerRenownHeadCall(client, menu, item);
}

// Plugin_Handled, not Plugin_Stop: the call is not shouted, but the idle
// kick (afk_kick.inc) still hears that the merc is there.
Action AnswerRenownHeadCall(int client, const char[] menu, const char[] item)
{
    if (!StrEqual(menu, RENOWN_HEAD_MEDIC_MENU) || !StrEqual(item, RENOWN_HEAD_MEDIC_ITEM))
    {
        return Plugin_Continue;
    }
    int slot = FindRenownHeadToCall(client);
    if (slot == -1)
    {
        return Plugin_Continue;
    }
    g_HeadTaken[slot][client] = true;
    CollectRenownHead(client, slot);
    LogMessage("Renown heads: a merc collected a %s head (%s) with a MEDIC call", g_RobotIds[g_HeadRobot[slot]], g_RenownHeadSizeIds[g_HeadSize[slot]]);
    RenownTrace("head_called", "client=%d slot=%d robot=%s", client, slot, g_RobotIds[g_HeadRobot[slot]]);
    return Plugin_Handled;
}

// The slot of the head this living merc looks at most directly, in range, in
// sight and still theirs to take; -1 for none.
int FindRenownHeadToCall(int client)
{
    if (g_HeadTimer == null || !g_CvarHeadsMedic.BoolValue || !IsRenownPlayer(client) || !IsPlayerAlive(client))
    {
        return -1;
    }
    float eyes[3], angles[3], look[3];
    GetClientEyePosition(client, eyes);
    GetClientEyeAngles(client, angles);
    GetAngleVectors(angles, look, NULL_VECTOR, NULL_VECTOR);
    float range = g_CvarHeadsMedicRange.FloatValue;
    float best = g_CvarHeadsMedicAim.FloatValue;
    int found = -1;
    for (int slot = 0; slot < RENOWN_HEAD_MAX_LIVE; slot++)
    {
        int entity = EntRefToEntIndex(g_HeadRef[slot]);
        if (entity == INVALID_ENT_REFERENCE)
        {
            continue;
        }
        float head[3];
        GetRenownHeadPoint(entity, head);
        float aim = GetRenownHeadAim(eyes, look, head, range);
        if (aim < best || !CanRenownMercTakeHead(client, slot) || !IsRenownHeadInSight(eyes, head))
        {
            continue;
        }
        best = aim;
        found = slot;
    }
    return found;
}

// How straight `look` points from the eyes to the head: 1 is dead on. -1 when
// the head is out of range.
float GetRenownHeadAim(const float eyes[3], const float look[3], const float head[3], float range)
{
    float way[3];
    MakeVectorFromPoints(eyes, head, way);
    float distance = NormalizeVector(way, way);
    if (distance > range)
    {
        return -1.0;
    }
    return distance < 1.0 ? 1.0 : GetVectorDotProduct(look, way);
}

void GetRenownHeadPoint(int entity, float point[3])
{
    GetEntPropVector(entity, Prop_Data, "m_vecAbsOrigin", point);
    point[2] += RENOWN_HEAD_LIFT;
}

// Only the map itself hides a head: no player, prop or building does.
bool IsRenownHeadInSight(const float eyes[3], const float head[3])
{
    Handle trace = TR_TraceRayFilterEx(eyes, head, MASK_SOLID_BRUSHONLY, RayType_EndPoint, RenownHeadSightFilter);
    bool hidden = TR_DidHit(trace);
    delete trace;
    return !hidden;
}

public bool RenownHeadSightFilter(int entity, int contentsMask, any data)
{
    return entity == 0;
}

// ---- The HUD line -------------------------------------------------------------

// From the heads timer. `last` is its last tick, with no head left: the line
// goes at once.
void ShowRenownHeadCalls(float now, bool last)
{
    if (g_HeadHud == null || (!last && now < g_HeadHudNextAt))
    {
        return;
    }
    g_HeadHudNextAt = now + RENOWN_HEAD_HUD_EVERY;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsClientInGame(client) || IsFakeClient(client))
        {
            g_HeadHudShown[client] = false;
            continue;
        }
        int slot = g_CvarHeadsHud.BoolValue ? FindRenownHeadToCall(client) : -1;
        if (slot != -1)
        {
            char line[128];
            FormatRenownHeadCallLine(slot, line, sizeof(line));
            SetHudTextParams(-1.0, RENOWN_HEAD_HUD_Y, RENOWN_HEAD_HUD_HOLD, 235, 226, 202, 255, 0, 0.0, 0.0, 0.0);
            ShowSyncHudText(client, g_HeadHud, "%s", line);
        }
        else if (g_HeadHudShown[client])
        {
            ClearSyncHud(client, g_HeadHud);
        }
        g_HeadHudShown[client] = slot != -1;
    }
}

void FormatRenownHeadCallLine(int slot, char[] line, int maxlen)
{
    char label[96];
    GetRenownHeadLabel(g_HeadRobot[slot], g_HeadSize[slot], label, sizeof(label));
    FormatEx(line, maxlen, "Call MEDIC to collect: %s head", label);
}

// ---- Explosions ---------------------------------------------------------------

// The push of an explosion comes with its damage, so a head takes neither.
public Action OnRenownHeadDamage(int victim, int &attacker, int &inflictor, float &damage, int &damagetype)
{
    int slot = victim >= 0 && victim < sizeof(g_HeadSlotOfEntity) ? g_HeadSlotOfEntity[victim] - 1 : -1;
    if (slot >= 0 && !g_HeadBlastTold[slot] && (damagetype & DMG_BLAST) != 0)
    {
        g_HeadBlastTold[slot] = true;
        LogMessage("Renown heads: an explosion hit a %s head and did not move it", g_RobotIds[g_HeadRobot[slot]]);
    }
    return Plugin_Handled;
}

// ---- Out of reach -------------------------------------------------------------

// A new head in this slot (SpawnRenownHead).
void StartRenownHeadReach(int entity, int slot)
{
    GetEntPropVector(entity, Prop_Data, "m_vecAbsOrigin", g_HeadRestSpot[slot]);
    g_HeadRestSince[slot] = GetGameTime();
    g_HeadCheckFrom[slot] = g_HeadRestSince[slot];
    g_HeadChecked[slot] = false;
    g_HeadMoves[slot] = 0;
    g_HeadBlastTold[slot] = false;
    SDKHook(entity, SDKHook_OnTakeDamage, OnRenownHeadDamage);
}

// A head or its outline: players walk through it, so the spawn checks
// (RenownSpawnTraceFilter in spawn_safety.inc) leave it out.
bool IsRenownHeadEntity(int entity)
{
    return entity > MaxClients && entity < sizeof(g_HeadSlotOfEntity) && g_HeadSlotOfEntity[entity] != 0;
}

// Every heads tick: once the head rests, or at once when it is out of
// bounds, it is moved if no merc can walk to it.
void KeepRenownHeadReachable(int entity, int slot, float now)
{
    float reach = g_CvarHeadsMoveReach.FloatValue;
    if (reach <= 0.0 || g_HeadMoves[slot] >= RENOWN_HEAD_MOVES)
    {
        return;
    }
    float head[3];
    GetEntPropVector(entity, Prop_Data, "m_vecAbsOrigin", head);
    if (GetVectorDistance(head, g_HeadRestSpot[slot]) > RENOWN_HEAD_REST_UNITS)
    {
        g_HeadRestSpot[slot] = head;
        g_HeadRestSince[slot] = now;
        if (g_HeadChecked[slot])
        {
            g_HeadChecked[slot] = false;
            g_HeadCheckFrom[slot] = now;
        }
    }
    if (g_HeadChecked[slot])
    {
        return;
    }
    bool outside = IsRenownHeadOutsideWorld(head);
    bool rests = now - g_HeadRestSince[slot] >= RENOWN_HEAD_REST_SECONDS;
    if (!outside && !rests && now - g_HeadCheckFrom[slot] < g_CvarHeadsMoveWait.FloatValue)
    {
        return;
    }
    g_HeadChecked[slot] = true;
    if (outside || !IsRenownHeadReachable(head))
    {
        MoveRenownHeadBack(entity, slot, head, reach, outside);
    }
}

// A point in the floor also counts as outside the world, so both the origin
// and the point over it must be.
bool IsRenownHeadOutsideWorld(const float head[3])
{
    float over[3];
    over = head;
    over[2] += RENOWN_HEAD_LIFT;
    return IsRenownSpotOutsideWorld(head) && IsRenownSpotOutsideWorld(over);
}

// Whether a merc can walk over a head lying here: some place to stand within
// reach of it passes the stuck checks and is on the walk network. The mercs'
// own spawn room, which those checks refuse, is fine too.
bool IsRenownHeadReachable(const float head[3])
{
    if (IsRenownHeadInMercSpawn(head))
    {
        return true;
    }
    for (int index = 0; index < RENOWN_HEAD_STAND_POINTS; index++)
    {
        float point[3], spot[3];
        GetRenownHeadStandPoint(head, index, point);
        if (FindRenownSpotAt(point, spot, -1, 1.0, true) && IsRenownHeadAtFeet(spot, head) && IsRenownNavSpotOpen(spot))
        {
            return true;
        }
    }
    return false;
}

// Point 0 is over the head itself, the others are around it.
void GetRenownHeadStandPoint(const float head[3], int index, float point[3])
{
    point = head;
    point[2] += RENOWN_HEAD_LIFT;
    if (index > 0)
    {
        float angle = DegToRad(360.0 * float(index - 1) / float(RENOWN_HEAD_STAND_POINTS - 1));
        point[0] += Cosine(angle) * RENOWN_HEAD_STAND_REACH;
        point[1] += Sine(angle) * RENOWN_HEAD_STAND_REACH;
    }
}

bool IsRenownHeadInMercSpawn(const float head[3])
{
    float mins[3] = { -1.0, -1.0, 0.0 };
    float maxs[3] = { 1.0, 1.0, RENOWN_HEAD_LIFT };
    int room = -1;
    while ((room = FindEntityByClassname(room, "func_respawnroom")) != -1)
    {
        if (GetRenownSpawnPointTeam(room) != RenownMercTeam())
        {
            continue;
        }
        Handle trace = TR_ClipRayHullToEntityEx(head, head, mins, maxs, MASK_ALL, room);
        bool inside = TR_DidHit(trace);
        delete trace;
        if (inside)
        {
            return true;
        }
    }
    return false;
}

void MoveRenownHeadBack(int entity, int slot, const float head[3], float reach, bool outside)
{
    g_HeadMoves[slot]++;
    float spot[3], still[3];
    if (!FindRenownHeadPlace(head, reach, spot) && !FindRenownNearestPlayerSpot(head, spot, view_as<TFTeam>(RenownMercTeam())))
    {
        RenownTrace("head_stuck", "slot=%d at=%.0f,%.0f,%.0f", slot, head[0], head[1], head[2]);
        return;
    }
    if (outside)
    {
        HoldRenownHead(entity, spot);
    }
    else if (GetEntityMoveType(entity) == MOVETYPE_VPHYSICS)
    {
        // Let go over the floor, so it lands on it.
        spot[2] += RENOWN_HEAD_LIFT;
        TeleportEntity(entity, spot, NULL_VECTOR, still);
        AcceptEntityInput(entity, "Wake");
    }
    else
    {
        // The plain prop has no physics shape and could fall out again.
        SetEntityMoveType(entity, MOVETYPE_NONE);
        TeleportEntity(entity, spot, NULL_VECTOR, still);
    }
    LogMessage("Renown heads: a %s head %s and was moved %.0f units to where a merc can walk", g_RobotIds[g_HeadRobot[slot]], outside ? "fell out of bounds" : "lay out of reach", GetVectorDistance(head, spot));
    RenownTrace("head_moved", "slot=%d outside=%d to=%.0f,%.0f,%.0f", slot, outside, spot[0], spot[1], spot[2]);
}

// Stands the head upright on the floor under `spot` and keeps it there: its
// physics stop, and the entity no longer follows them.
void HoldRenownHead(int entity, float spot[3])
{
    float mins[3], angles[3], still[3];
    GetEntPropVector(entity, Prop_Send, "m_vecMins", mins);
    GetEntPropVector(entity, Prop_Data, "m_angAbsRotation", angles);
    angles[0] = 0.0;
    angles[2] = 0.0;
    spot[2] += GetRenownHeadHoldLift(mins[2], GetEntPropFloat(entity, Prop_Send, "m_flModelScale"));
    if (GetEntityMoveType(entity) == MOVETYPE_VPHYSICS)
    {
        AcceptEntityInput(entity, "DisableMotion");
    }
    SetEntityMoveType(entity, MOVETYPE_NONE);
    TeleportEntity(entity, spot, angles, still);
}

// How far the model reaches below its origin.
float GetRenownHeadHoldLift(float lowest, float scale)
{
    float lift = -lowest * scale;
    if (lift < 0.0)
    {
        return 0.0;
    }
    return lift > RENOWN_HEAD_HOLD_LIFT ? RENOWN_HEAD_HOLD_LIFT : lift;
}

// The nearest nav place within reach where a merc can stand and walk away.
bool FindRenownHeadPlace(const float head[3], float reach, float spot[3])
{
    ArrayList places = GetRenownNavPlaces();
    int nearest[RENOWN_HEAD_PLACE_TRIES];
    float distances[RENOWN_HEAD_PLACE_TRIES];
    int count = 0;
    for (int index = 0; places != null && index < places.Length; index++)
    {
        float point[3];
        GetRenownNavPlace(places, index, point);
        float distance = GetVectorDistance(head, point);
        if (distance <= reach)
        {
            count = InsertRenownNearestPlace(nearest, distances, count, RENOWN_HEAD_PLACE_TRIES, index, distance);
        }
    }
    for (int rank = 0; rank < count; rank++)
    {
        float point[3];
        GetRenownNavPlace(places, nearest[rank], point);
        if (FindRenownSpotAt(point, spot, -1, 1.0, true) && IsRenownNavSpotOpen(spot))
        {
            return true;
        }
    }
    return false;
}
