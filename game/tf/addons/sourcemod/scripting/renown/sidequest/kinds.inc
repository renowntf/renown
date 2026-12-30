#if defined _RENOWN_SQ_KINDS_INCLUDED
    #endinput
#endif
#define _RENOWN_SQ_KINDS_INCLUDED

// What each side quest kind sets up, checks every tick and counts as done
// (director.inc runs them):
//
//   escort   Renown's own Courier escort (escort_run.inc), started now; it
//            pays renown_escort_xp and tells the mercs itself
//   protect  friendly Engineers to keep alive until the clock runs out
//   defend   a marked spot the robots are sent to; robots in it with no
//            merc there wear it down, and at 0 they took it
//   destroy  robots of the class most on the field now
//   capture  a marked spot to stand in, alone, for a while
//   extract  a marked extraction point every living merc must reach
//
// The kinds after those are in more.inc and the files it includes.

// The side quest that runs and its progress.
int g_SqKind = SQ_KIND_NONE;
int g_SqLastKind = SQ_KIND_NONE;
float g_SqEndsAt;
char g_SqGoalText[96];
char g_SqFailReason[64];
bool g_SqTellFail;
// destroy: the class, how many to destroy and how many are.
int g_SqTargetClass;
int g_SqGoal;
int g_SqDone;
// capture: seconds held; defend: what is left of the spot (100 to 0).
float g_SqProgress;
int g_SqCourierUserId;
bool g_SqCourierDown;
// The last side quest's end, for the live check: 1 done, -1 failed, 0 none.
int g_SqOutcome;

ConVar g_SqCvarRadius;
ConVar g_SqCvarCaptureHold;
ConVar g_SqCvarDefendDrain;
ConVar g_SqCvarDestroyCount;
ConVar g_SqCvarDestroyPerMerc;
ConVar g_SqCvarProtectEngineers;
ConVar g_SqCvarProtectHealth;

void CreateSqKindConVars()
{
    g_SqCvarRadius = CreateConVar("renown_sidequest_radius", "250", "Side quests: radius of a defend, capture or extraction spot", FCVAR_NOTIFY, true, 64.0, true, 1000.0);
    g_SqCvarCaptureHold = CreateConVar("renown_sidequest_capture_hold", "25", "Side quests: seconds the mercs hold the spot to capture it", FCVAR_NOTIFY, true, 1.0, true, 600.0);
    g_SqCvarDefendDrain = CreateConVar("renown_sidequest_defend_drain", "4", "Side quests: how much of the defended spot (100) each robot in it takes a second while no merc is there", FCVAR_NOTIFY, true, 0.1, true, 100.0);
    g_SqCvarDestroyCount = CreateConVar("renown_sidequest_destroy_count", "6", "Side quests: robots to destroy with one merc", FCVAR_NOTIFY, true, 1.0, true, 100.0);
    g_SqCvarDestroyPerMerc = CreateConVar("renown_sidequest_destroy_per_merc", "2", "Side quests: robots to destroy added for every merc past the first", FCVAR_NOTIFY, true, 0.0, true, 20.0);
    g_SqCvarProtectEngineers = CreateConVar("renown_sidequest_protect_engineers", "2", "Side quests: Engineers to protect", FCVAR_NOTIFY, true, 1.0, true, float(SQ_MAX_ENGINEERS));
    g_SqCvarProtectHealth = CreateConVar("renown_sidequest_protect_health", "400", "Side quests: each protected Engineer's health with one merc", FCVAR_NOTIFY, true, 125.0, true, 5000.0);
    CreateSqGuardConVars();
    CreateSqMoreConVars();
}

// Living robots by class (TFClassType).
void SqCountRobotClasses(int counts[10])
{
    for (int client = 1; client <= MaxClients; client++)
    {
        if (SqIsLivingRobot(client))
        {
            int cls = view_as<int>(TF2_GetPlayerClass(client));
            if (cls > 0 && cls < 10)
            {
                counts[cls]++;
            }
        }
    }
}

// Whether the map can host kind right now (a spot that cannot be found
// shows when it starts).
bool SqKindFeasible(int kind)
{
    if (kind == SQ_KIND_ESCORT)
    {
        return SqEscortStartable();
    }
    if (kind == SQ_KIND_DESTROY)
    {
        int counts[10];
        SqCountRobotClasses(counts);
        return SqMostCommonClass(counts) != 0;
    }
    if (kind >= SQ_KIND_MORE)
    {
        return SqMoreFeasible(kind);
    }
    return true;
}

// Sets kind up and writes its goal line. False when the map cannot host it.
bool SqStartKind(int kind, char[] goal, int maxlen)
{
    float spot[3];
    switch (kind)
    {
        case SQ_KIND_ESCORT:
        {
            g_SqCourierDown = false;
            g_SqCourierUserId = SqKindFeasible(kind) ? SqStartEscort() : 0;
            if (g_SqCourierUserId == 0)
            {
                return false;
            }
            SqGuardStart(SQ_GUARD_COURIER, GetClientOfUserId(g_SqCourierUserId), SqEscortHealth());
            strcopy(goal, maxlen, "Walk the Courier to the drop point");
        }
        case SQ_KIND_PROTECT:
        {
            int wanted = g_SqCvarProtectEngineers.IntValue;
            if (SqSpawnEngineers(wanted, SqScaledEngineerHealth(g_SqCvarProtectHealth.IntValue), true) < wanted)
            {
                return false;
            }
            FormatEx(goal, maxlen, "Keep %d Engineers alive", wanted);
        }
        case SQ_KIND_DEFEND:
        {
            if (!SqFindZoneSpot(spot))
            {
                return false;
            }
            SqZoneOpen(spot, g_SqCvarRadius.FloatValue, true, 207, 106, 50);
            g_SqProgress = 100.0;
            strcopy(goal, maxlen, "Keep the robots off the marked spot");
        }
        case SQ_KIND_DESTROY:
        {
            int counts[10];
            SqCountRobotClasses(counts);
            g_SqTargetClass = SqMostCommonClass(counts);
            if (g_SqTargetClass == 0)
            {
                return false;
            }
            g_SqGoal = SqScaledCount(g_SqCvarDestroyCount.IntValue, g_SqCvarDestroyPerMerc.IntValue, SqSquadSize());
            g_SqDone = 0;
            FormatEx(goal, maxlen, "Destroy %d %s", g_SqGoal, g_SqGoal == 1 ? g_SqClassNames[g_SqTargetClass] : g_SqClassPlurals[g_SqTargetClass]);
        }
        case SQ_KIND_CAPTURE:
        {
            if (!SqFindZoneSpot(spot))
            {
                return false;
            }
            SqZoneOpen(spot, g_SqCvarRadius.FloatValue, true, 153, 204, 255);
            g_SqProgress = 0.0;
            FormatEx(goal, maxlen, "Hold the marked spot for %d s", g_SqCvarCaptureHold.IntValue);
        }
        case SQ_KIND_EXTRACT:
        {
            if (!SqFindTripSpot(spot))
            {
                return false;
            }
            SqZoneOpen(spot, g_SqCvarRadius.FloatValue, false, 153, 204, 102);
            strcopy(goal, maxlen, "Get every merc to the extraction point");
        }
        default:
        {
            return SqStartMore(kind, goal, maxlen);
        }
    }
    return true;
}

void SqSetFail(const char[] reason, bool tell)
{
    strcopy(g_SqFailReason, sizeof(g_SqFailReason), reason);
    g_SqTellFail = tell;
}

// One tick of kind, after SqHudBegin: adds its HUD lines and refreshes its
// marker. 1 done, -1 failed (g_SqFailReason says why), 0 going on.
int SqTickKind(int kind, bool timeUp)
{
    if (kind >= SQ_KIND_MORE)
    {
        return SqTickMore(kind, timeUp);
    }
    char line[96];
    int mercs, robots, alive;
    switch (kind)
    {
        case SQ_KIND_ESCORT:
        {
            if (!SqEscortRunning())
            {
                if (g_SqCourierDown)
                {
                    SqGuardLogDown(SQ_GUARD_COURIER, "the Courier");
                    SqSetFail("The Courier is down", false);
                    return -1;
                }
                return 1;
            }
            if (timeUp)
            {
                SqStopEscort();
                SqSetFail("Time ran out", true);
                return -1;
            }
            // Its health is set a moment after it joins.
            g_SqGuardMost[SQ_GUARD_COURIER] = SqEscortHealth();
            TickSqGuard(SQ_GUARD_COURIER, "the Courier");
            return 0;
        }
        case SQ_KIND_PROTECT:
        {
            int fallen = SqTickEngineers();
            if (fallen != -1)
            {
                SqGuardLogDown(fallen, g_SqEngineerNames[fallen]);
                FormatEx(line, sizeof(line), "%s is down", g_SqEngineerNames[fallen]);
                SqSetFail(line, true);
                return -1;
            }
            for (int slot = 0; timeUp && slot < g_SqEngineerCount; slot++)
            {
                SqGuardLogStanding(slot, g_SqEngineerNames[slot]);
            }
            return timeUp ? 1 : 0;
        }
        case SQ_KIND_DEFEND:
        {
            SqCountZone(mercs, robots, alive);
            g_SqProgress = SqDefendStep(g_SqProgress, mercs, robots, g_SqCvarDefendDrain.FloatValue, SQ_TICK);
            FormatEx(line, sizeof(line), "Spot %d%%%s", RoundToCeil(g_SqProgress), robots > 0 && mercs == 0 ? "  robots in it" : "");
            SqHudLine(line);
            SqZoneRefresh("Defend");
            if (g_SqProgress <= 0.0)
            {
                SqSetFail("The robots took the spot", true);
                return -1;
            }
            return timeUp ? 1 : 0;
        }
        case SQ_KIND_DESTROY:
        {
            FormatEx(line, sizeof(line), "%s  %d / %d", g_SqClassPlurals[g_SqTargetClass], g_SqDone, g_SqGoal);
            SqHudLine(line);
            if (g_SqDone >= g_SqGoal)
            {
                return 1;
            }
        }
        case SQ_KIND_CAPTURE:
        {
            SqCountZone(mercs, robots, alive);
            g_SqProgress = SqCaptureStep(g_SqProgress, mercs, robots, SQ_TICK);
            int hold = g_SqCvarCaptureHold.IntValue;
            FormatEx(line, sizeof(line), "Held %d / %d s%s", RoundToFloor(g_SqProgress), hold, mercs > 0 && robots > 0 ? "  contested" : "");
            SqHudLine(line);
            SqZoneRefresh("Capture");
            if (g_SqProgress >= float(hold))
            {
                return 1;
            }
        }
        case SQ_KIND_EXTRACT:
        {
            SqCountZone(mercs, robots, alive);
            FormatEx(line, sizeof(line), "%d / %d mercs there", mercs, alive);
            SqHudLine(line);
            SqZoneRefresh("Extraction");
            if (SqSquadExtracted(mercs, alive))
            {
                return 1;
            }
        }
    }
    if (timeUp)
    {
        SqSetFail("Time ran out", true);
        return -1;
    }
    return 0;
}

// A death while a side quest runs: the Courier, or a robot to count.
void OnSqDeath(int victim, int attacker)
{
    if (g_SqKind == SQ_KIND_ESCORT && g_SqCourierUserId != 0 && GetClientUserId(victim) == g_SqCourierUserId)
    {
        g_SqCourierDown = true;
    }
    if (g_SqKind == SQ_KIND_DESTROY && SqMercKilledRobot(victim, attacker) && view_as<int>(TF2_GetPlayerClass(victim)) == g_SqTargetClass)
    {
        g_SqDone++;
    }
    OnSqMoreDeath(victim, attacker);
}

// A robot destroyed by a merc (or the mercs' buildings and bots, whose owner
// is on the mercs' team).
bool SqMercKilledRobot(int victim, int attacker)
{
    return attacker != victim && GetClientTeam(victim) == SqRobotTeam() && SqIsOnMercTeam(attacker);
}

bool SqIsOnMercTeam(int client)
{
    return client >= 1 && client <= MaxClients && IsClientInGame(client) && GetClientTeam(client) == SqMercTeam();
}
