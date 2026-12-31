#if defined _RENOWN_SQ_FORT_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_SQ_FORT_TESTS_INCLUDED

// Tests of Defend the Fort (sidequest/fort.inc): its rules alone, and its two
// steps of the live check. Run from sidequest_tests.inc.

void RunRenownFortTests()
{
    RunRenownTestSuite("fort rules", RenownTest_FortRules);
    RunRenownTestSuite("fort run", RenownTest_FortRun);
}

public void RenownTest_FortRules()
{
    AssertEq("one merc and stock robots: the base", SqFortHealthFor(6000, 1500, 1, 30000, 1.0), 6000);
    AssertEq("each merc past the first adds", SqFortHealthFor(6000, 1500, 6, 30000, 1.0), 13500);
    AssertEq("robots that hit twice as hard: twice the health", SqFortHealthFor(6000, 1500, 6, 30000, 2.0), 27000);
    AssertEq("the cap is the squad's, before the robots' damage", SqFortHealthFor(6000, 1500, 32, 30000, 2.0), 60000);
    AssertEq("a cap of 0 is no cap", SqFortHealthFor(6000, 1500, 32, 0, 1.0), 52500);
    AssertEq("never under 1", SqFortHealthFor(0, 0, 1, 0, 0.5), 1);

    AssertEq("nobody at the fort: no damage", RoundToNearest(SqFortWear(0, 0, 0, 12.0, 4.0, 150.0, 1.0, 0.5)), 0);
    AssertEq("five robots for a second", RoundToNearest(SqFortWear(5, 0, 0, 12.0, 4.0, 150.0, 1.0, 1.0)), 60);
    AssertEq("a giant counts as four", RoundToNearest(SqFortWear(0, 1, 0, 12.0, 4.0, 150.0, 1.0, 1.0)), 48);
    AssertEq("a Tank on top", RoundToNearest(SqFortWear(1, 0, 1, 12.0, 4.0, 150.0, 1.0, 1.0)), 162);
    AssertEq("robots that hit twice as hard", RoundToNearest(SqFortWear(5, 0, 0, 12.0, 4.0, 150.0, 2.0, 1.0)), 120);

    AssertEq("full health: four quarters", SqFortQuarters(13500.0, 13500), 4);
    AssertEq("a scratch is no warning", SqFortQuarters(13000.0, 13500), 4);
    AssertEq("half", SqFortQuarters(6750.0, 13500), 2);
    AssertEq("the last health is still a quarter", SqFortQuarters(1.0, 13500), 1);
    AssertEq("fallen", SqFortQuarters(-5.0, 13500), 0);

    AssertTrue("a gun in range hits it", SqFortInReach(700.0, 900.0, -1.0, 250.0));
    AssertFalse("out of range does not", SqFortInReach(1000.0, 900.0, -1.0, 250.0));
    AssertFalse("a robot without a reach never does", SqFortInReach(50.0, 0.0, -1.0, 250.0));
    AssertFalse("a merc close by keeps it busy", SqFortInReach(700.0, 900.0, 200.0, 250.0));
    AssertTrue("a merc far off does not", SqFortInReach(700.0, 900.0, 600.0, 250.0));
    AssertTrue("nor one behind the fort", SqFortInReach(150.0, 220.0, 200.0, 250.0));

    AssertEq("the fort stands: going on", SqFortResult(500.0, false), 0);
    AssertEq("the clock ran out: won", SqFortResult(500.0, true), 1);
    AssertEq("it fell: lost", SqFortResult(0.0, false), -1);
    AssertEq("it fell in the last second: still lost", SqFortResult(-20.0, true), -1);
}

public void RenownTest_FortRun()
{
    AssertEq("the objective id", view_as<int>(ParseRenownObjectiveId("fort")), view_as<int>(RenownObjective_Fort));
    AssertStrEq("its name on the wire", g_RenownObjectiveIds[RenownObjective_Fort], "fort");
    AssertStrEq("the last playlist", g_RenownPlaylistIds[RENOWN_PLAYLIST_COUNT - 1], "fort");
    AssertStrEq("after the Civilian", g_RenownPlaylistIds[RENOWN_PLAYLIST_COUNT - 2], "civilian");
    AssertTrue("a playlist index fits the request's 4 bits", RENOWN_PLAYLIST_COUNT <= 16);
    AssertTrue("a Fort plays the Full Roster", RenownPlaysRoster(true, RenownObjective_Fort));
    AssertTrue("a plain Expedition still does", RenownPlaysRoster(true, RenownObjective_None));
    AssertFalse("a Gauntlet has its own mission", RenownPlaysRoster(true, RenownObjective_Gauntlet));
    AssertFalse("and so do Missions", RenownPlaysRoster(false, RenownObjective_None));
    AssertTrue("the Full Roster's Tank drives by the fort", RenownRosterTankFits(false, RenownObjective_Fort, true));
    AssertFalse("and stays out of a Civilian run", RenownRosterTankFits(true, RenownObjective_Civilian, true));

    // A robot walking north that turns to look east walks to its left.
    float ahead = 300.0;
    float side = 0.0;
    SqTurnWalk(90.0, ahead, side);
    AssertEq("turned walk: nothing ahead", RoundToNearest(ahead), 0);
    AssertEq("turned walk: all to the left", RoundToNearest(side), -300);
    SqTurnWalk(-90.0, ahead, side);
    AssertEq("turned back: ahead again", RoundToNearest(ahead), 300);
    AssertEq("turned back: nothing aside", RoundToNearest(side), 0);
}

// ---- The live check (sm_renown_test_sidequest) --------------------------------

void SetUpSqLiveFort()
{
    g_SqFortOutcome = 0;
    g_SqTestRun = SQ_TEST_FORT;
    bool started = StartSideQuestFort();
    NoteSqLive("Fort: it starts", started);
    NoteSqLive("Fort: it stands", g_SqFortUp && IsSqFortPart(g_SqFortRefs[0]));
    NoteSqLive("Fort: it has the squad's health", RoundToNearest(g_SqFortHealth) == SqScaledFortHealth());
    NoteSqLive("Fort: it is on TF2's boss bar", g_SqFortBar != 0);
}

// 1 the step passed, -1 it failed, 0 not yet. To lose, a robot with a gun
// stands by a fort that has 1 health left.
int CheckSqLiveFort(bool lose, int merc, int robot, float elapsed)
{
    if (lose && !g_SqLiveActed && elapsed >= 1.0 && robot > 0)
    {
        g_SqLiveActed = true;
        SqLiveKill(merc, robot);
        float spot[3];
        spot = g_SqFortSpot;
        spot[0] += SQ_FORT_CLEAR;
        TeleportEntity(robot, spot, NULL_VECTOR, NULL_VECTOR);
        g_SqFortHealth = 1.0;
    }
    if (g_SqFortOutcome == 0)
    {
        return 0;
    }
    return (g_SqFortOutcome < 0) == lose && !g_SqFortActive ? 1 : -1;
}

// For the in-game roster check (exp_roster_tests.inc): what a Fort's map start
// asks for. The file it leaves is the one TF2 reads next.
void CheckRenownFortRosterLive(const char[] mission, const char[] loadName)
{
    RenownMode mode = g_Mode;
    char objective[16], roster[RENOWN_MAX_RUN_MISSION];
    g_CvarObjective.GetString(objective, sizeof(objective));
    g_Mode = Mode_Expedition;
    g_CvarObjective.SetString("fort");
    bool written = PrepareRenownRoster(mission, loadName, roster, sizeof(roster));
    NoteRenownRosterLive("Defend the Fort plays the roster (#993)", written);
    NoteRenownRosterLive("Defend the Fort has its Tank (#993)", g_RenownRosterTank);
    g_CvarObjective.SetString(objective);
    g_Mode = mode;
}
