#if defined _RENOWN_SQ_KINDS_PLACES_INCLUDED
    #endinput
#endif
#define _RENOWN_SQ_KINDS_PLACES_INCLUDED

// Side quests at a place (more.inc runs them):
//
//   defuse  a robot leaves a bomb where it stands; mercs alone in its zone
//           defuse it, robots in there hold that up
//   nest    a robot Engineer's hidden Teleporter with Sentry Guns around it;
//           when the clock runs out a giant comes through
//   line    no robot may cross a line over the narrowest part of the robots'
//           way to the hatch

#define SQ_BOMB_MODEL "models/props_td/atom_bomb.mdl"
#define SQ_NEST_MODEL "models/buildables/teleporter_light.mdl"
#define SQ_DEFUSE_WALK 900.0
#define SQ_NEST_WALK 1800.0
#define SQ_NEST_MAX_SENTRIES 4
// The Sentry Guns stand this far from the Teleporter, on level ground.
#define SQ_NEST_SENTRY_APART 130.0
#define SQ_NEST_SENTRY_STEP 40.0
#define SQ_LINE_REACH 500.0
#define SQ_LINE_HEIGHT 160.0
#define SQ_LINE_BEHIND 500.0
#define SQ_LINE_LEAST_ROUTE 900.0
#define SQ_LINE_TRIES 16

ConVar g_SqCvarDefuseHold;
ConVar g_SqCvarNestHealth;
ConVar g_SqCvarNestHealthPerMerc;
ConVar g_SqCvarNestSentries;
ConVar g_SqCvarLineReady;
ConVar g_SqCvarLineLeaks;

float g_SqNestSpot[3];

// The line: its middle, the robots' direction over it, half its length and
// where the robots are sent, behind it.
float g_SqLineMiddle[3];
float g_SqLineAhead[3];
float g_SqLineHalf;
float g_SqLineBehind[3];
// Where each robot stood at the last look.
float g_SqLineLast[MAXPLAYERS + 1][3];
bool g_SqLineSeen[MAXPLAYERS + 1];

void CreateSqPlaceConVars()
{
    g_SqCvarDefuseHold = CreateConVar("renown_sidequest_defuse_hold", "10", "Side quests: seconds the mercs stand by the bomb to defuse it", FCVAR_NOTIFY, true, 1.0, true, 300.0);
    g_SqCvarNestHealth = CreateConVar("renown_sidequest_nest_health", "600", "Side quests: health of the robot Engineer's Teleporter with one merc", FCVAR_NOTIFY, true, 1.0, true, 100000.0);
    g_SqCvarNestHealthPerMerc = CreateConVar("renown_sidequest_nest_health_per_merc", "200", "Side quests: health the Teleporter gets for every merc past the first", FCVAR_NOTIFY, true, 0.0, true, 20000.0);
    g_SqCvarNestSentries = CreateConVar("renown_sidequest_nest_sentries", "2", "Side quests: Sentry Guns around the robot Engineer's Teleporter", FCVAR_NOTIFY, true, 0.0, true, float(SQ_NEST_MAX_SENTRIES));
    g_SqCvarLineReady = CreateConVar("renown_sidequest_line_ready", "10", "Side quests: seconds before robots that cross the line count", FCVAR_NOTIFY, true, 0.0, true, 120.0);
    g_SqCvarLineLeaks = CreateConVar("renown_sidequest_line_leaks", "0", "Side quests: robots that may cross the line before it is lost", FCVAR_NOTIFY, true, 0.0, true, 50.0);
}

// ---- Bomb defusal --------------------------------------------------------------

bool SqStartDefuse(char[] goal, int maxlen)
{
    float spot[3], flat[3];
    int planter = SqFindPlanter(spot);
    if (planter == 0 && !SqPickSpot(spot, SQ_DEFUSE_WALK))
    {
        return false;
    }
    if (SqAddThing(SQ_BOMB_MODEL, spot, flat, "1.0", false, SQ_GLOW_RED) == INVALID_ENT_REFERENCE)
    {
        return false;
    }
    if (planter != 0)
    {
        SqLog("side quest bomb", "%N planted it", planter);
    }
    SqZoneOpen(spot, g_SqCvarRadius.FloatValue, true, 207, 106, 50);
    g_SqProgress = 0.0;
    EmitSoundToAll(SQ_SOUND_BOMB_WARNING);
    FormatEx(goal, maxlen, "Stand by the bomb for %d s to defuse it", g_SqCvarDefuseHold.IntValue);
    return true;
}

// A robot that walks where a bomb may lie, 0 for none: it plants the bomb.
int SqFindPlanter(float spot[3])
{
    SqReadRobotSpawns();
    int first = GetRandomInt(1, MaxClients);
    for (int step = 0; step < MaxClients; step++)
    {
        int robot = 1 + (first + step) % MaxClients;
        if (!SqIsOrdinaryRobot(robot) || !SqRobotGround(robot, spot))
        {
            continue;
        }
        if (SqClearOfObjectives(spot) && SqSpotFits(SqDistanceFromRobotSpawn(spot), -1.0, SQ_THING_FROM_ROBOTS, 0.0))
        {
            return robot;
        }
    }
    return 0;
}

int SqTickDefuse(bool timeUp)
{
    char line[96];
    int mercs, robots, alive;
    SqCountZone(mercs, robots, alive);
    g_SqProgress = SqCaptureStep(g_SqProgress, mercs, robots, SQ_TICK);
    int hold = g_SqCvarDefuseHold.IntValue;
    FormatEx(line, sizeof(line), "Defused %d / %d s%s", RoundToFloor(g_SqProgress), hold, mercs > 0 && robots > 0 ? "  robots in the way" : "");
    SqHudLine(line);
    SqZoneRefresh("Defuse the bomb");
    if (g_SqProgress >= float(hold))
    {
        return 1;
    }
    if (timeUp)
    {
        SqShowBlast(g_SqZoneOrigin, SQ_SOUND_BOMB_BLAST);
        SqSetFail("The bomb went off", true);
        return -1;
    }
    return 0;
}

// ---- Robot Engineer nest -------------------------------------------------------

bool SqStartNest(char[] goal, int maxlen)
{
    float flat[3];
    if (!SqPickSpot(g_SqNestSpot, SQ_NEST_WALK, true))
    {
        return false;
    }
    int teleporter = SqAddThing(SQ_NEST_MODEL, g_SqNestSpot, flat, "1.0", true, SQ_GLOW_RED, "running");
    if (teleporter == INVALID_ENT_REFERENCE)
    {
        return false;
    }
    SqTargetStart(teleporter, SqScaledCount(g_SqCvarNestHealth.IntValue, g_SqCvarNestHealthPerMerc.IntValue, SqSquadSize()), "Robot Teleporter");
    int sentries = SqBuildNestSentries(g_SqCvarNestSentries.IntValue);
    int engineer = SqFindRobotOfClass(TFClass_Engineer);
    float beside[3];
    if (engineer != 0 && SqNestGround(45.0, beside))
    {
        TeleportEntity(engineer, beside, NULL_VECTOR, NULL_VECTOR);
        SqShowRobotArrives(engineer);
    }
    SqLog("side quest nest", "%d Sentry Guns, %s", sentries, engineer != 0 ? "a robot Engineer" : "no robot Engineer on the field");
    strcopy(goal, maxlen, "Destroy the hidden robot Teleporter");
    return true;
}

// Level ground beside the Teleporter, turn degrees around it.
bool SqNestGround(float turn, float ground[3])
{
    float point[3];
    point[0] = g_SqNestSpot[0] + Cosine(DegToRad(turn)) * SQ_NEST_SENTRY_APART;
    point[1] = g_SqNestSpot[1] + Sine(DegToRad(turn)) * SQ_NEST_SENTRY_APART;
    point[2] = g_SqNestSpot[2] + 24.0;
    return SqGroundAt(point, ground) && FloatAbs(ground[2] - g_SqNestSpot[2]) <= SQ_NEST_SENTRY_STEP;
}

// Returns how many stand: a tight corner has room for fewer.
int SqBuildNestSentries(int wanted)
{
    int built = 0;
    for (int step = 0; step < 8 && built < wanted; step++)
    {
        // 90 degrees apart first, then the corners between.
        float turn = 90.0 * float(step % 4) + (step >= 4 ? 45.0 : 0.0);
        float ground[3];
        if (SqNestGround(turn, ground) && SqBuildSentry(ground, turn))
        {
            built++;
        }
    }
    return built;
}

// A Sentry Gun of the robots with no builder, as a map can place one.
bool SqBuildSentry(const float origin[3], float yaw)
{
    int sentry = CreateEntityByName("obj_sentrygun");
    if (sentry == -1)
    {
        return false;
    }
    char team[4];
    IntToString(SqRobotTeam(), team, sizeof(team));
    DispatchKeyValue(sentry, "TeamNum", team);
    DispatchKeyValue(sentry, "defaultupgrade", "0");
    float angles[3];
    angles[1] = yaw;
    TeleportEntity(sentry, origin, angles, NULL_VECTOR);
    if (!DispatchSpawn(sentry) || !IsValidEntity(sentry))
    {
        if (IsValidEntity(sentry))
        {
            RemoveEntity(sentry);
        }
        return false;
    }
    ActivateEntity(sentry);
    return SqKeepThing(sentry);
}

int SqTickNest(bool timeUp)
{
    int state = SqTickTarget("Robot Teleporter", 48.0);
    if (state > 0)
    {
        return 1;
    }
    if (state < 0)
    {
        SqSetFail("The Teleporter is gone", true);
        return -1;
    }
    if (!timeUp)
    {
        return 0;
    }
    SqSetFail(SqBringGiant() ? "A giant came through the Teleporter" : "The robot Engineer got away", true);
    return -1;
}

// One robot of the wave comes through the Teleporter as a giant.
bool SqBringGiant()
{
    int robot = SqFindOrdinaryRobot();
    if (robot == 0)
    {
        return false;
    }
    TeleportEntity(robot, g_SqNestSpot, NULL_VECTOR, NULL_VECTOR);
    SqPromoteToGiant(robot);
    SqShowRobotArrives(robot);
    EmitSoundToAll(SQ_SOUND_DELIVER);
    return true;
}

// ---- Hold the line -------------------------------------------------------------

bool SqStartLine(char[] goal, int maxlen)
{
    if (!SqFindLine())
    {
        return false;
    }
    for (int client = 1; client <= MaxClients; client++)
    {
        g_SqLineSeen[client] = false;
    }
    strcopy(goal, maxlen, "Let no robot cross the marked line");
    return true;
}

// The robots' way from one of their spawns to the hatch; on a map that
// shows none, a way between two open spots, robots' side first.
bool SqFindLine()
{
    SqReadRobotSpawns();
    float hatch[3];
    bool hasHatch = SqFindHatch(hatch);
    for (int attempt = 0; attempt < SQ_LINE_TRIES; attempt++)
    {
        float start[3], goal[3];
        if (attempt < SQ_LINE_TRIES / 2 && hasHatch && g_SqRobotSpawnCount > 0)
        {
            start = g_SqRobotSpawns[GetRandomInt(0, g_SqRobotSpawnCount - 1)];
            goal = hatch;
        }
        else
        {
            if (!SqFindRouteSpot(start) || !SqFindRouteSpot(goal))
            {
                continue;
            }
            float spare[3];
            spare = goal;
            if (SqDistanceFromRobotSpawn(start) > SqDistanceFromRobotSpawn(goal))
            {
                goal = start;
                start = spare;
            }
        }
        g_SqRouteCount = SqReadRoute(start, goal, g_SqRoute, g_SqRouteLength);
        if (g_SqRouteCount >= 2 && g_SqRouteLength >= SQ_LINE_LEAST_ROUTE && SqPlaceLine())
        {
            return true;
        }
    }
    g_SqRouteCount = 0;
    return false;
}

// Puts the line over the narrowest of a few places on the route.
bool SqPlaceLine()
{
    bool placed = false;
    for (int step = 0; step < 5; step++)
    {
        float travelled = g_SqRouteLength * (0.35 + 0.075 * float(step));
        float point[3], yaw;
        if (!SqRouteAt(g_SqRoute, g_SqRouteCount, travelled, point, yaw) || !SqClearOfObjectives(point))
        {
            continue;
        }
        float ahead[3], left[3], right[3];
        ahead[0] = Cosine(DegToRad(yaw));
        ahead[1] = Sine(DegToRad(yaw));
        SqWallBeside(point, -ahead[1], ahead[0], left);
        SqWallBeside(point, ahead[1], -ahead[0], right);
        float half = GetVectorDistance(left, right) * 0.5;
        if (placed && half >= g_SqLineHalf)
        {
            continue;
        }
        placed = true;
        g_SqLineHalf = half;
        g_SqLineAhead = ahead;
        for (int axis = 0; axis < 3; axis++)
        {
            g_SqLineMiddle[axis] = (left[axis] + right[axis]) * 0.5;
        }
        g_SqLineMiddle[2] = point[2];
        SqRouteAt(g_SqRoute, g_SqRouteCount, travelled + SQ_LINE_BEHIND, g_SqLineBehind, yaw);
    }
    return placed;
}

// Where the wall is in this flat direction, at most SQ_LINE_REACH away.
void SqWallBeside(const float point[3], float x, float y, float wall[3])
{
    float from[3];
    from = point;
    from[2] += 40.0;
    wall[0] = from[0] + x * SQ_LINE_REACH;
    wall[1] = from[1] + y * SQ_LINE_REACH;
    wall[2] = from[2];
    Handle trace = TR_TraceRayFilterEx(from, wall, MASK_PLAYERSOLID, RayType_EndPoint, SqFortTraceFilter);
    if (TR_DidHit(trace))
    {
        TR_GetEndPosition(wall, trace);
    }
    delete trace;
    wall[2] = point[2];
}

bool SqLineCounts()
{
    return GetGameTime() - g_SqStartedAt >= g_SqCvarLineReady.FloatValue;
}

// Ten times a second: who crossed since the last look.
void SqWatchLine()
{
    bool counts = SqLineCounts();
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!SqIsLivingRobot(client))
        {
            g_SqLineSeen[client] = false;
            continue;
        }
        float origin[3];
        GetClientAbsOrigin(client, origin);
        if (counts && g_SqLineSeen[client] && SqLinePassed(g_SqLineLast[client], origin, g_SqLineMiddle, g_SqLineAhead, g_SqLineHalf, SQ_LINE_HEIGHT))
        {
            g_SqDone++;
        }
        g_SqLineLast[client] = origin;
        g_SqLineSeen[client] = true;
    }
}

int SqTickLine(bool timeUp)
{
    char line[96];
    int leaks = g_SqCvarLineLeaks.IntValue;
    float readyIn = g_SqCvarLineReady.FloatValue - (GetGameTime() - g_SqStartedAt);
    if (readyIn > 0.0)
    {
        FormatEx(line, sizeof(line), "Get to the line, it counts in %d s", RoundToCeil(readyIn));
    }
    else if (leaks > 0)
    {
        FormatEx(line, sizeof(line), "Robots past the line  %d / %d", g_SqDone, leaks);
    }
    else
    {
        strcopy(line, sizeof(line), "No robot may cross");
    }
    SqHudLine(line);
    SqDrawLine();
    if (g_SqDone > leaks)
    {
        SqSetFail(leaks > 0 ? "Too many robots crossed the line" : "A robot crossed the line", true);
        return -1;
    }
    return timeUp ? 1 : 0;
}

// The line on the ground and its label; the robots are sent behind it.
void SqDrawLine()
{
    SqHoldRobotMarker(SQ_MORE_MARKER_SLOT, g_SqLineBehind);
    if (!SqLabelsDue())
    {
        return;
    }
    float above[3];
    above = g_SqLineMiddle;
    above[2] += 64.0;
    SqShowSpotMarker(SQ_MORE_ANNOTATION, above, "Hold this line", SQ_LABEL_LIFETIME);
    if (g_SqBeamSprite <= 0)
    {
        return;
    }
    int color[4] = { 207, 106, 50, 220 };
    for (int height = 0; height < 2; height++)
    {
        float left[3], right[3];
        left[0] = g_SqLineMiddle[0] - g_SqLineAhead[1] * g_SqLineHalf;
        left[1] = g_SqLineMiddle[1] + g_SqLineAhead[0] * g_SqLineHalf;
        left[2] = g_SqLineMiddle[2] + 12.0 + 40.0 * float(height);
        right[0] = g_SqLineMiddle[0] + g_SqLineAhead[1] * g_SqLineHalf;
        right[1] = g_SqLineMiddle[1] - g_SqLineAhead[0] * g_SqLineHalf;
        right[2] = left[2];
        TE_SetupBeamPoints(left, right, g_SqBeamSprite, g_SqHaloSprite, 0, 15, SQ_TICK * 2.0 + 0.1, 6.0, 6.0, 0, 0.0, color, 0);
        TE_SendToAll();
    }
}
