#if defined _RENOWN_ROBOT_WALLS_INCLUDED
    #endinput
#endif
#define _RENOWN_ROBOT_WALLS_INCLUDED

// A robot inside a wall gets out, or goes. Included from modes.inc.
//
// TF2 checks a robot's spawn spot at the size of a merc and makes it a giant
// afterwards, so a giant that spawns close to a wall ends up inside it. TF2
// removes a robot that stays inside something for 10 seconds, but that timer
// only starts on a tick where the robot is free: a giant in the wall from its
// first tick is never removed, and the wave never ends (Underworld, #153).
//
// Here such a robot is moved to the nearest spot it fits in, in the same
// room. It is removed only when there is no such spot or the moves did not
// help. On an AOT map aot.smx keeps its own watch (aot/stuck.inc).

#define RENOWN_WALL_CHECK 2.0
// Inside the wall for this long before it is moved, and before it is removed.
#define RENOWN_WALL_MOVE_AFTER 3.0
#define RENOWN_WALL_REMOVE_AFTER 10.0
#define RENOWN_WALL_MOVES 2
// How far out the search goes, and its steps.
#define RENOWN_WALL_REACH 288.0
#define RENOWN_WALL_STEP 24.0
#define RENOWN_WALL_ANGLES 16
#define RENOWN_WALL_RISE 18.0
#define RENOWN_WALL_RISES 3
#define RENOWN_WALL_DROP 160.0

float g_NextRenownWallCheckAt;
// Game time since which the robot has been inside a wall; 0 when it is not.
float g_RobotInWallSince[MAXPLAYERS + 1];
int g_RobotWallMoves[MAXPLAYERS + 1];

void ForgetRenownRobotWall(int client)
{
    g_RobotInWallSince[client] = 0.0;
    g_RobotWallMoves[client] = 0;
}

// Game time starts again with every map.
void ResetRenownRobotWalls()
{
    g_NextRenownWallCheckAt = 0.0;
    for (int client = 1; client <= MaxClients; client++)
    {
        ForgetRenownRobotWall(client);
    }
}

void TickRenownRobotsInWalls()
{
    float now = GetGameTime();
    if (now < g_NextRenownWallCheckAt)
    {
        return;
    }
    g_NextRenownWallCheckAt = now + RENOWN_WALL_CHECK;
    bool watch = g_RunActive && IsRenownMvmRuntime() && !g_RenownAotRuntime && GameRules_GetRoundState() == RoundState_RoundRunning;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!watch || !IsClientInGame(client) || !IsFakeClient(client) || GetClientTeam(client) != view_as<int>(TFTeam_Blue) || !IsPlayerAlive(client)
            || !IsRenownRobotInWall(client))
        {
            ForgetRenownRobotWall(client);
            continue;
        }
        if (g_RobotInWallSince[client] <= 0.0)
        {
            g_RobotInWallSince[client] = now;
            continue;
        }
        float stuckFor = now - g_RobotInWallSince[client];
        if (stuckFor >= RENOWN_WALL_MOVE_AFTER && g_RobotWallMoves[client] < RENOWN_WALL_MOVES)
        {
            g_RobotWallMoves[client]++;
            FreeRenownRobotFromWall(client);
        }
        else if (stuckFor >= RENOWN_WALL_REMOVE_AFTER)
        {
            float at[3];
            GetClientAbsOrigin(client, at);
            LogMessage("Renown: %N was inside a wall for %.0f seconds at %.0f %.0f %.0f on %s and was removed so the wave can end", client, stuckFor, at[0], at[1], at[2], g_CurrentMap);
            RenownTrace("robot_stuck", "client=%d x=%.0f y=%.0f z=%.0f", client, at[0], at[1], at[2]);
            ForgetRenownRobotWall(client);
            ForcePlayerSuicide(client);
        }
    }
}

// Puts the robot on the nearest spot it fits in. False when there is none.
bool FreeRenownRobotFromWall(int client)
{
    float from[3];
    float to[3];
    GetClientAbsOrigin(client, from);
    if (!FindRenownWallExit(client, to))
    {
        return false;
    }
    float still[3];
    TeleportEntity(client, to, NULL_VECTOR, still);
    LogMessage("Renown: %N was inside a wall on %s and was moved from %.0f %.0f %.0f to %.0f %.0f %.0f", client, g_CurrentMap, from[0], from[1], from[2], to[0], to[1], to[2]);
    RenownTrace("robot_unstuck", "client=%d from=%.0f,%.0f,%.0f to=%.0f,%.0f,%.0f", client, from[0], from[1], from[2], to[0], to[1], to[2]);
    return true;
}

// The hull TF2 moves this robot with: a merc's, times its size.
void GetRenownRobotHull(int client, float mins[3], float maxs[3])
{
    mins = { -24.0, -24.0, 0.0 };
    maxs = { 24.0, 24.0, 82.0 };
    if (GetEntityFlags(client) & FL_DUCKING)
    {
        maxs[2] = 62.0;
    }
    float scale = GetEntPropFloat(client, Prop_Send, "m_flModelScale");
    if (scale > 0.0)
    {
        ScaleVector(mins, scale);
        ScaleVector(maxs, scale);
    }
}

bool IsRenownRobotInWall(int client)
{
    MoveType move = GetEntityMoveType(client);
    if (move == MOVETYPE_NOCLIP || move == MOVETYPE_NONE)
    {
        return false;
    }
    float at[3];
    float mins[3];
    float maxs[3];
    GetClientAbsOrigin(client, at);
    GetRenownRobotHull(client, mins, maxs);
    return IsRenownHullInside(at, mins, maxs, RenownMapOnlyFilter);
}

// The map itself: its walls, floors and static props.
public bool RenownMapOnlyFilter(int entity, int contentsMask, any data)
{
    return entity == 0;
}

bool IsRenownHullInside(const float at[3], const float mins[3], const float maxs[3], TraceEntityFilter filter)
{
    Handle trace = TR_TraceHullFilterEx(at, at, mins, maxs, MASK_PLAYERSOLID, filter);
    bool inside = TR_StartSolid(trace);
    delete trace;
    return inside;
}

// The nearest spot with room for the robot and ground under it, in sight of
// the robot's middle, so the other side of a wall is never taken. The middle
// is that of a merc-size robot: that much was free when TF2 spawned it.
bool FindRenownWallExit(int client, float spot[3])
{
    float from[3];
    float mins[3];
    float maxs[3];
    GetClientAbsOrigin(client, from);
    GetRenownRobotHull(client, mins, maxs);
    float middle[3];
    middle = from;
    middle[2] += 41.0;
    if (TR_PointOutsideWorld(middle))
    {
        return false;
    }
    for (float reach = 0.0; reach <= RENOWN_WALL_REACH; reach += RENOWN_WALL_STEP)
    {
        int angles = reach > 0.0 ? RENOWN_WALL_ANGLES : 1;
        for (int index = 0; index < angles; index++)
        {
            float turn = float(index) * 2.0 * FLOAT_PI / float(RENOWN_WALL_ANGLES);
            float aside[3];
            aside[0] = middle[0] + Cosine(turn) * reach;
            aside[1] = middle[1] + Sine(turn) * reach;
            aside[2] = middle[2];
            if (reach > 0.0 && !IsRenownWallSightClear(middle, aside))
            {
                continue;
            }
            for (int rise = 0; rise < RENOWN_WALL_RISES; rise++)
            {
                float top[3];
                top = aside;
                top[2] = from[2] + 1.0 + float(rise) * RENOWN_WALL_RISE;
                if (GetRenownWallLanding(top, mins, maxs, spot))
                {
                    return true;
                }
            }
        }
    }
    return false;
}

bool IsRenownWallSightClear(const float from[3], const float to[3])
{
    Handle trace = TR_TraceRayFilterEx(from, to, MASK_PLAYERSOLID, RayType_EndPoint, RenownWorldOnlyFilter);
    bool clear = !TR_DidHit(trace);
    delete trace;
    return clear;
}

// The floor under a spot the whole robot fits in.
bool GetRenownWallLanding(const float top[3], const float mins[3], const float maxs[3], float spot[3])
{
    float bottom[3];
    bottom = top;
    bottom[2] -= RENOWN_WALL_DROP;
    Handle trace = TR_TraceHullFilterEx(top, bottom, mins, maxs, MASK_PLAYERSOLID, RenownWorldOnlyFilter);
    bool lands = TR_DidHit(trace) && !TR_StartSolid(trace);
    if (lands)
    {
        TR_GetEndPosition(spot, trace);
    }
    delete trace;
    // A hair above the floor, so the robot does not start in it.
    spot[2] += 1.0;
    return lands && !IsRenownHullInside(spot, mins, maxs, RenownWorldOnlyFilter);
}
