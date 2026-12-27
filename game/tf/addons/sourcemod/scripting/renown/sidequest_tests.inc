#if defined _RENOWN_SIDEQUEST_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_SIDEQUEST_TESTS_INCLUDED

// Tests of the side quests (sidequest.inc): the rules alone
// (sidequest/rules.inc), and sm_renown_test_sidequest, which plays the
// Civilian and every side quest kind on a real map with stand-ins
// (tools/plugin-test.ts --live sidequest).

#include "renown/sidequest_guard_tests.inc"

void RunRenownSideQuestTests()
{
    RunRenownSideQuestGuardTests();
    RunRenownFortTests();
    RunRenownTestSuite("side quest rules", RenownTest_SideQuestRules);
    RunRenownTestSuite("side quest picks", RenownTest_SideQuestPicks);
}

public void RenownTest_SideQuestRules()
{
    AssertEq("a kind id reads back", SqKindFromId("capture"), SQ_KIND_CAPTURE);
    AssertEq("kind ids ignore case", SqKindFromId("Destroy"), SQ_KIND_DESTROY);
    AssertEq("an unknown kind is none", SqKindFromId("payload"), SQ_KIND_NONE);
    AssertEq("a kind list reads to one bit a kind", SqParseKinds("escort, defend"), (1 << SQ_KIND_ESCORT) | (1 << SQ_KIND_DEFEND));
    AssertEq("unknown names are left out", SqParseKinds("defend,payload"), 1 << SQ_KIND_DEFEND);
    AssertEq("an empty list allows none", SqParseKinds(""), 0);

    AssertEq("a squad of one gets the base", SqScaledCount(6, 2, 1), 6);
    AssertEq("each merc past the first adds", SqScaledCount(6, 2, 4), 12);
    AssertEq("a count is never below one", SqScaledCount(0, 0, 3), 1);
    AssertEq("Engineer health grows with the squad", SqEngineerHealth(500, 100, 3, 1200), 700);
    AssertEq("and stops at the cap", SqEngineerHealth(500, 100, 10, 1200), 1200);
    AssertEq("a cap of 0 is no cap", SqEngineerHealth(500, 100, 10, 0), 1400);

    AssertTrue("a spot far from the robots and the others fits", SqSpotFits(1500.0, 900.0, 1000.0, 700.0));
    AssertFalse("a spot near the robots' spawn does not", SqSpotFits(400.0, 900.0, 1000.0, 700.0));
    AssertFalse("nor one near another Engineer", SqSpotFits(1500.0, 200.0, 1000.0, 700.0));
    AssertTrue("with nothing to keep away from, any spot fits", SqSpotFits(-1.0, -1.0, 1000.0, 700.0));

    AssertTrue("capture: the hold grows with mercs alone in it", SqCaptureStep(3.0, 2, 0, 0.5) == 3.5);
    AssertTrue("capture: contested, the hold stays", SqCaptureStep(3.0, 1, 1, 0.5) == 3.0);
    AssertTrue("capture: empty, it slips back at half speed", SqCaptureStep(3.0, 0, 0, 1.0) == 2.5);
    AssertTrue("capture: never below 0", SqCaptureStep(0.2, 0, 0, 1.0) == 0.0);
    AssertTrue("defend: robots alone wear the spot down", SqDefendStep(100.0, 0, 2, 4.0, 0.5) == 96.0);
    AssertTrue("defend: a merc in it stops them", SqDefendStep(100.0, 1, 3, 4.0, 0.5) == 100.0);
    AssertTrue("defend: the spot stops at 0", SqDefendStep(1.0, 0, 5, 4.0, 1.0) == 0.0);
    AssertTrue("extract: every living merc in the zone", SqSquadExtracted(3, 3));
    AssertFalse("extract: one missing is not enough", SqSquadExtracted(2, 3));
    AssertFalse("extract: nobody alive is not", SqSquadExtracted(0, 0));

    AssertEq("Civilian: going on", SqCivilianOutcome(3, 3, false), 0);
    AssertEq("Civilian: the clock ran out with all up, won", SqCivilianOutcome(3, 3, true), 1);
    AssertEq("Civilian: one down, lost", SqCivilianOutcome(2, 3, false), -1);
    AssertEq("Civilian: one down in the last second, still lost", SqCivilianOutcome(2, 3, true), -1);

    AssertTrue("a roll under the chance brings a side quest", SqChanceHits(75, 74));
    AssertFalse("a roll at the chance does not", SqChanceHits(75, 75));
    AssertFalse("chance 0 never does", SqChanceHits(0, 0));
    AssertTrue("chance 100 always does", SqChanceHits(100, 99));

    char clock[16];
    SqFormatClock(247, clock, sizeof(clock));
    AssertStrEq("the clock reads minutes and seconds", clock, "4:07");
    SqFormatClock(-3, clock, sizeof(clock));
    AssertStrEq("a clock past zero reads 0:00", clock, "0:00");
}

public void RenownTest_SideQuestPicks()
{
    int all = (1 << SQ_KIND_COUNT) - 1;
    bool repeats = false;
    bool none = false;
    int seen = 0;
    for (int last = SQ_KIND_NONE; last < SQ_KIND_COUNT; last++)
    {
        for (int roll = 0; roll < 3 * SQ_KIND_COUNT; roll++)
        {
            int kind = SqPickKind(all, last, roll);
            repeats = repeats || kind == last;
            none = none || kind == SQ_KIND_NONE;
            if (last == SQ_KIND_NONE && kind != SQ_KIND_NONE)
            {
                seen |= 1 << kind;
            }
        }
    }
    AssertFalse("the same kind never comes twice in a row", repeats);
    AssertFalse("with kinds to pick, one always comes", none);
    AssertEq("every kind can come", seen, all);

    int noEscort = all & ~(1 << SQ_KIND_ESCORT);
    bool escort = false;
    for (int roll = 0; roll < 20; roll++)
    {
        escort = escort || SqPickKind(noEscort, SQ_KIND_NONE, roll) == SQ_KIND_ESCORT;
    }
    AssertFalse("a kind the map cannot host never comes", escort);
    AssertEq("of two, the other one comes", SqPickKind((1 << SQ_KIND_DEFEND) | (1 << SQ_KIND_CAPTURE), SQ_KIND_DEFEND, 7), SQ_KIND_CAPTURE);
    AssertEq("only the last kind fits: none comes", SqPickKind(1 << SQ_KIND_DEFEND, SQ_KIND_DEFEND, 3), SQ_KIND_NONE);
    AssertEq("nothing fits: none comes", SqPickKind(0, SQ_KIND_NONE, 3), SQ_KIND_NONE);
    AssertTrue("a negative roll still picks", SqPickKind(all, SQ_KIND_NONE, -7) != SQ_KIND_NONE);

    int counts[10];
    AssertEq("no robots, no class to destroy", SqMostCommonClass(counts), 0);
    counts[view_as<int>(TFClass_Scout)] = 1;
    counts[view_as<int>(TFClass_Heavy)] = 3;
    AssertEq("the class most on the field", SqMostCommonClass(counts), view_as<int>(TFClass_Heavy));
    counts[view_as<int>(TFClass_Scout)] = 3;
    AssertEq("a tie goes to the first class", SqMostCommonClass(counts), view_as<int>(TFClass_Scout));
}

// ---- sm_renown_test_sidequest -------------------------------------------------
//
// Plays, on the map the server runs, with short clocks: the Civilian won and
// lost, then each side quest kind done and failed, the escort when the map
// can host it, the director's pick (never the last kind) and a chance of 0.
// A stand-in merc and a stand-in robot (puppets, no AI) stand, walk in and
// die where a step needs them. It prints "sidequest live: PASS|FAIL <check>"
// and "sidequest live: DONE failed=<n>"; the side quests log their own
// "Renown side quest <kind> started|succeeded|failed" lines.

#define SQ_LIVE_MERC "Renown Test Merc SQ"
#define SQ_LIVE_ROBOT "Side Quest Test Robot"
#define SQ_LIVE_STEP_LIMIT 14.0

enum
{
    SqLive_CivilianWon,
    SqLive_CivilianLost,
    SqLive_FortWon,
    SqLive_FortLost,
    SqLive_ProtectDone,
    SqLive_ProtectFailed,
    SqLive_DefendDone,
    SqLive_DefendFailed,
    SqLive_DestroyDone,
    SqLive_DestroyFailed,
    SqLive_CaptureDone,
    SqLive_CaptureFailed,
    SqLive_ExtractDone,
    SqLive_ExtractFailed,
    SqLive_Escort,
    SqLive_DirectorPick,
    SqLive_DirectorChance,
    SqLive_Count
};

char g_SqLiveNames[SqLive_Count][] = {
    "the Civilian is won when the clock runs out with every Engineer up",
    "the Civilian is lost when an Engineer goes down",
    "the fort is won when it stands as the clock runs out",
    "the fort is lost when a robot brings it down",
    "protect: done when the clock runs out with the Engineers up",
    "protect: failed when an Engineer goes down",
    "defend: done when a merc holds the spot to the end",
    "defend: failed when a robot takes the spot alone",
    "destroy: done when the mercs destroy the robots of the class",
    "destroy: failed when the clock runs out first",
    "capture: done when a merc holds the spot long enough",
    "capture: failed when nobody holds it",
    "extract: done when every living merc reaches the point",
    "extract: failed when nobody gets there",
    "escort: the Courier sets off as a side quest",
    "the director picks a kind the map can host, never the last one",
    "with chance 0 no side quest comes"
};

int g_SqLiveStep;
bool g_SqLiveSetUp;
bool g_SqLiveActed;
float g_SqLiveStepAt;
int g_SqLiveFailed;
int g_SqLiveMercId;
int g_SqLiveRobotId;

#include "renown/sidequest/fort_tests.inc"

void InitRenownSideQuestLiveTests()
{
    RegServerCmd("sm_renown_test_sidequest", Command_RenownTestSideQuest, "Test build: play the Civilian and every side quest kind on this map with stand-ins");
}

void NoteSqLive(const char[] check, bool passed)
{
    PrintToServer("%s sidequest live: %s %s", RENOWN_TEST_TAG, passed ? "PASS" : "FAIL", check);
    g_SqLiveFailed += passed ? 0 : 1;
}

int SqLivePuppet(const char[] name, int team, TFClassType cls)
{
    int bot = CreateFakeClient(name);
    if (bot <= 0 || bot > MaxClients)
    {
        return 0;
    }
    ChangeClientTeam(bot, team);
    TF2_SetPlayerClass(bot, cls, false, true);
    TF2_RespawnPlayer(bot);
    return GetClientUserId(bot);
}

// The stand-in, alive (respawned when it died).
int SqLiveAlive(int userId)
{
    int client = GetClientOfUserId(userId);
    if (client > 0 && IsClientInGame(client) && !IsPlayerAlive(client))
    {
        TF2_RespawnPlayer(client);
    }
    return client;
}

// Mann vs. Machine moves the stand-in robot off the robots' team; put it
// back, as a Heavy, and alive.
int SqLiveRobotAlive(int userId)
{
    int client = GetClientOfUserId(userId);
    if (client > 0 && IsClientInGame(client) && (GetClientTeam(client) != SqRobotTeam() || !IsPlayerAlive(client)))
    {
        PutRenownTestClientOnTeam(client, SqRobotTeam());
        TF2_SetPlayerClass(client, TFClass_Heavy);
        TF2_RespawnPlayer(client);
    }
    return client;
}

void SqLiveKill(int victim, int attacker)
{
    if (victim <= 0 || !IsClientInGame(victim) || !IsPlayerAlive(victim))
    {
        return;
    }
    if (attacker > 0 && IsClientInGame(attacker))
    {
        SDKHooks_TakeDamage(victim, attacker, attacker, 100000.0, DMG_BULLET);
    }
    if (IsPlayerAlive(victim))
    {
        ForcePlayerSuicide(victim);
    }
}

void SqLiveMoveIntoZone(int client)
{
    if (client <= 0 || !IsClientInGame(client) || !IsPlayerAlive(client) || !g_SqZoneActive)
    {
        return;
    }
    float spot[3];
    spot[0] = g_SqZoneOrigin[0];
    spot[1] = g_SqZoneOrigin[1];
    spot[2] = g_SqZoneOrigin[2] + 8.0;
    float still[3];
    TeleportEntity(client, spot, NULL_VECTOR, still);
}

public Action Command_RenownTestSideQuest(int args)
{
    g_SqLiveFailed = 0;
    g_SqLiveStep = 0;
    g_SqLiveSetUp = false;
    g_SqCvarEnabled.IntValue = 0;
    g_SqCvarCivilianSeconds.IntValue = 5;
    g_SqCvarFortSeconds.IntValue = 5;
    for (int kind = 0; kind < SQ_KIND_COUNT; kind++)
    {
        g_SqCvarSeconds[kind].IntValue = 5;
    }
    g_SqCvarCaptureHold.IntValue = 2;
    g_SqCvarDestroyCount.IntValue = 1;
    g_SqCvarDestroyPerMerc.IntValue = 0;
    g_SqCvarDefendDrain.IntValue = 100;
    g_SqLiveMercId = SqLivePuppet(SQ_LIVE_MERC, SqMercTeam(), TFClass_Soldier);
    g_SqLiveRobotId = SqLivePuppet(SQ_LIVE_ROBOT, SqRobotTeam(), TFClass_Heavy);
    PrintToServer("%s sidequest live: map %s, merc team %d, robot team %d, nav spots %s", RENOWN_TEST_TAG, g_CurrentMap, SqMercTeam(), SqRobotTeam(), g_SqLiveMercId != 0 && g_SqLiveRobotId != 0 ? "asked" : "no stand-ins");
    NoteSqLive("a stand-in merc and a stand-in robot joined", g_SqLiveMercId != 0 && g_SqLiveRobotId != 0);
    CreateTimer(1.0, Timer_SqLive, 0, TIMER_REPEAT | TIMER_FLAG_NO_MAPCHANGE);
    return Plugin_Handled;
}

public Action Timer_SqLive(Handle timer)
{
    int merc = SqLiveAlive(g_SqLiveMercId);
    int robot = SqLiveRobotAlive(g_SqLiveRobotId);
    if (!g_SqLiveSetUp)
    {
        g_SqLiveSetUp = true;
        g_SqLiveActed = false;
        g_SqLiveStepAt = GetGameTime();
        SetUpSqLiveStep(g_SqLiveStep, merc, robot);
        return Plugin_Continue;
    }
    float elapsed = GetGameTime() - g_SqLiveStepAt;
    int result = CheckSqLiveStep(g_SqLiveStep, merc, robot, elapsed);
    if (result == 0 && elapsed < SQ_LIVE_STEP_LIMIT)
    {
        return Plugin_Continue;
    }
    NoteSqLive(g_SqLiveNames[g_SqLiveStep], result > 0);
    // Off first: a cancel lets the director start the next one at once.
    g_SqCvarEnabled.IntValue = 0;
    if (g_SqKind == SQ_KIND_ESCORT)
    {
        SqStopEscort();
    }
    CancelSideQuest("the live check moved on");
    StopSideQuestCivilian();
    g_SqLiveStep++;
    g_SqLiveSetUp = false;
    if (g_SqLiveStep < SqLive_Count)
    {
        return Plugin_Continue;
    }
    g_SqTestRun = SQ_TEST_OFF;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (client == GetClientOfUserId(g_SqLiveMercId) || client == GetClientOfUserId(g_SqLiveRobotId))
        {
            KickClient(client, "Side quest check: done");
        }
    }
    PrintToServer("%s sidequest live: DONE failed=%d", RENOWN_TEST_TAG, g_SqLiveFailed);
    if (FindCommandLineParam("-renown_test_quit"))
    {
        CreateTimer(1.0, Timer_RenownTestQuit, 0);
    }
    return Plugin_Stop;
}

// The kind a step plays, SQ_KIND_NONE for the Civilian and the director.
int SqLiveKind(int step)
{
    switch (step)
    {
        case SqLive_ProtectDone, SqLive_ProtectFailed: return SQ_KIND_PROTECT;
        case SqLive_DefendDone, SqLive_DefendFailed: return SQ_KIND_DEFEND;
        case SqLive_DestroyDone, SqLive_DestroyFailed: return SQ_KIND_DESTROY;
        case SqLive_CaptureDone, SqLive_CaptureFailed: return SQ_KIND_CAPTURE;
        case SqLive_ExtractDone, SqLive_ExtractFailed: return SQ_KIND_EXTRACT;
        case SqLive_Escort: return SQ_KIND_ESCORT;
    }
    return SQ_KIND_NONE;
}

void SetUpSqLiveStep(int step, int merc, int robot)
{
    g_SqOutcome = 0;
    g_SqCivilianOutcome = 0;
    if (step == SqLive_CivilianWon || step == SqLive_CivilianLost)
    {
        g_SqTestRun = SQ_TEST_CIVILIAN;
        bool started = StartSideQuestCivilian();
        int wanted = g_SqCvarCivilianEngineers.IntValue;
        int health = SqScaledEngineerHealth(g_SqCvarCivilianHealth.IntValue);
        int first = GetSqEngineer(0);
        NoteSqLive("Civilian: it starts", started);
        NoteSqLive("Civilian: every Engineer stands", CountSqEngineersStanding() == wanted);
        NoteSqLive("Civilian: they are on the mercs' team", first > 0 && GetClientTeam(first) == SqMercTeam());
        NoteSqLive("Civilian: each has the squad's Engineer health", first > 0 && GetClientHealth(first) == health);
        NoteSqLive("Civilian: they are on TF2's boss bar", wanted > 0 && wanted <= SQ_MAX_ENGINEERS && g_SqEngineerBar[0] != 0 && g_SqEngineerBar[wanted - 1] != 0);
        PrintToServer("%s sidequest live: %d Engineers, %d health, first %.0f from the robots' spawn", RENOWN_TEST_TAG, CountSqEngineersStanding(), first > 0 ? GetClientHealth(first) : 0, SqLiveFromRobots(first));
        return;
    }
    if (step == SqLive_FortWon || step == SqLive_FortLost)
    {
        SetUpSqLiveFort();
        return;
    }
    g_SqTestRun = SQ_TEST_PLAIN;
    if (step == SqLive_DirectorPick || step == SqLive_DirectorChance)
    {
        g_SqCvarKinds.SetString("defend,capture");
        g_SqCvarFirst.IntValue = 0;
        g_SqCvarGap.IntValue = 1;
        g_SqCvarChance.IntValue = step == SqLive_DirectorPick ? 100 : 0;
        g_SqLastKind = SQ_KIND_DEFEND;
        g_SqNextAt = 0.0;
        g_SqCvarEnabled.IntValue = 1;
        return;
    }
    int kind = SqLiveKind(step);
    if (kind == SQ_KIND_ESCORT && !SqKindFeasible(kind))
    {
        PrintToServer("%s sidequest live: NOTE the Courier escort cannot set off on %s now (escort wanted %d, nav ready %d), so the director leaves it out there", RENOWN_TEST_TAG, g_CurrentMap, IsRenownEscortWanted(), IsRenownEscortNavReady());
        return;
    }
    if (step == SqLive_DefendFailed || step == SqLive_CaptureFailed || step == SqLive_ExtractFailed)
    {
        // Nobody holds the spot or reaches the point.
        SqLiveKill(merc, robot);
    }
    bool started = StartSideQuest(kind);
    char check[96];
    FormatEx(check, sizeof(check), "%s: it starts (%s)", g_SqKindIds[kind], started ? g_SqGoalText : "no");
    NoteSqLive(check, started);
}

float SqLiveFromRobots(int client)
{
    if (client <= 0)
    {
        return -1.0;
    }
    float origin[3];
    GetClientAbsOrigin(client, origin);
    return SqDistanceFromRobotSpawn(origin);
}

// 1 the step passed, -1 it failed, 0 not yet.
int CheckSqLiveStep(int step, int merc, int robot, float elapsed)
{
    switch (step)
    {
        case SqLive_CivilianWon:
        {
            if (g_SqCivilianOutcome == 0) return 0;
            return g_SqCivilianOutcome > 0 && CountSqEngineersStanding() == 0 ? 1 : -1;
        }
        case SqLive_CivilianLost:
        {
            if (!g_SqLiveActed && elapsed >= 1.0)
            {
                g_SqLiveActed = true;
                SqLiveKill(GetSqEngineer(1), robot);
            }
            if (g_SqCivilianOutcome == 0) return 0;
            return g_SqCivilianOutcome < 0 && !IsSideQuestCivilianActive() ? 1 : -1;
        }
        case SqLive_FortWon, SqLive_FortLost: return CheckSqLiveFort(step == SqLive_FortLost, merc, robot, elapsed);
        case SqLive_ProtectFailed:
        {
            if (!g_SqLiveActed && elapsed >= 1.0)
            {
                g_SqLiveActed = true;
                SqLiveKill(GetSqEngineer(0), robot);
            }
        }
        case SqLive_DefendDone, SqLive_CaptureDone, SqLive_ExtractDone:
        {
            SqLiveMoveIntoZone(merc);
        }
        case SqLive_DefendFailed:
        {
            SqLiveKill(merc, robot);
            SqLiveMoveIntoZone(robot);
        }
        case SqLive_DestroyDone:
        {
            if (!g_SqLiveActed && elapsed >= 1.0)
            {
                g_SqLiveActed = true;
                int counts[10];
                SqCountRobotClasses(counts);
                PrintToServer("%s sidequest live: robots by class %d %d %d %d %d %d %d %d %d, the stand-in a %d", RENOWN_TEST_TAG, counts[1], counts[2], counts[3], counts[4], counts[5], counts[6], counts[7], counts[8], counts[9], robot > 0 ? view_as<int>(TF2_GetPlayerClass(robot)) : 0);
                NoteSqLive("destroy: the class is the one most on the field", g_SqTargetClass == SqMostCommonClass(counts));
                // Out of the robots' spawn, where Mann vs. Machine keeps them
                // invulnerable, then down by the merc's hand.
                float spot[3];
                for (int client = 1; client <= MaxClients; client++)
                {
                    if (SqIsLivingRobot(client) && view_as<int>(TF2_GetPlayerClass(client)) == g_SqTargetClass && SqFindSpot(spot))
                    {
                        TeleportEntity(client, spot, NULL_VECTOR, NULL_VECTOR);
                        TF2_RemoveCondition(client, TFCond_Ubercharged);
                        TF2_RemoveCondition(client, TFCond_UberchargedHidden);
                        TF2_RemoveCondition(client, TFCond_UberchargedCanteen);
                        SqLiveKill(client, merc);
                    }
                }
            }
        }
        case SqLive_Escort:
        {
            if (!SqKindFeasible(SQ_KIND_ESCORT) && g_SqKind == SQ_KIND_NONE)
            {
                return 1;
            }
            return g_SqKind == SQ_KIND_ESCORT && SqEscortRunning() ? 1 : -1;
        }
        case SqLive_DirectorPick:
        {
            if (g_SqKind == SQ_KIND_NONE) return 0;
            return g_SqKind == SQ_KIND_CAPTURE ? 1 : -1;
        }
        case SqLive_DirectorChance:
        {
            if (g_SqKind != SQ_KIND_NONE) return -1;
            return elapsed >= 4.0 ? 1 : 0;
        }
    }
    if (g_SqOutcome == 0) return 0;
    bool wantDone = step == SqLive_ProtectDone || step == SqLive_DefendDone || step == SqLive_DestroyDone || step == SqLive_CaptureDone || step == SqLive_ExtractDone;
    return (g_SqOutcome > 0) == wantDone ? 1 : -1;
}
