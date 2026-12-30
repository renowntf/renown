#if defined _RENOWN_DEMOS_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_DEMOS_TESTS_INCLUDED

// Unit tests of the run recordings (demos.inc). Test build only, included and
// run from seat_hold_tests.inc.

public void RenownTest_DemoSteps()
{
    char reason[32];
    AssertTrue("demo: a wave with mercs starts it", RenownDemoNextStep(true, false, 1, true, true, -1, reason, sizeof(reason)) == RenownDemo_Start);
    AssertTrue("demo: not before the first wave", RenownDemoNextStep(true, false, 6, false, true, -1, reason, sizeof(reason)) == RenownDemo_Wait);
    AssertTrue("demo: not on an empty server", RenownDemoNextStep(true, false, 0, true, true, -1, reason, sizeof(reason)) == RenownDemo_Wait);
    AssertTrue("demo: not while it is off", RenownDemoNextStep(false, false, 6, true, true, -1, reason, sizeof(reason)) == RenownDemo_Wait);

    AssertTrue("demo: it goes on between waves", RenownDemoNextStep(true, true, 6, false, false, -1, reason, sizeof(reason)) == RenownDemo_Wait);
    AssertTrue("demo: it keeps the end of the run", RenownDemoNextStep(true, true, 6, false, false, RENOWN_DEMO_TAIL - 1, reason, sizeof(reason)) == RenownDemo_Wait);
    AssertStrEq("demo: no reason while it goes on", reason, "");
    AssertTrue("demo: then it stops", RenownDemoNextStep(true, true, 6, false, false, RENOWN_DEMO_TAIL, reason, sizeof(reason)) == RenownDemo_Stop);
    AssertStrEq("demo: the run ended", reason, "the run ended");
    AssertTrue("demo: the last merc left", RenownDemoNextStep(true, true, 0, true, false, -1, reason, sizeof(reason)) == RenownDemo_Stop);
    AssertStrEq("demo: nobody is on", reason, "nobody is on");
    AssertTrue("demo: a new run is a new file", RenownDemoNextStep(true, true, 6, true, true, -1, reason, sizeof(reason)) == RenownDemo_Stop);
    AssertStrEq("demo: a new run", reason, "a new run");
    AssertTrue("demo: switched off", RenownDemoNextStep(false, true, 6, true, false, -1, reason, sizeof(reason)) == RenownDemo_Stop);
}

// infra/game-server/test/demo-store.test.sh uses the first name too.
public void RenownTest_DemoNames()
{
    char path[RENOWN_DEMO_MAX_PATH];
    BuildRenownDemoPath("20261230-201500", "missions-sg", "mvm_decoy", "mvm_decoy_advanced", path, sizeof(path));
    AssertStrEq("demo: name", path, "demos/renown-20261230-201500__missions-sg__mvm_decoy__mvm_decoy_advanced.dem");
    BuildRenownDemoPath("20261230-201500", "", "Koth_A.B/../c", "x\"; quit", path, sizeof(path));
    AssertStrEq("demo: only safe characters", path, "demos/renown-20261230-201500__none__koth_a-b----c__x---quit.dem");

    char longName[96];
    for (int index = 0; index < sizeof(longName) - 1; index++)
    {
        longName[index] = 'a';
    }
    BuildRenownDemoPath("20261230-201500", longName, longName, longName, path, sizeof(path));
    int length = strlen(path);
    AssertTrue("demo: the longest name fits", length < RENOWN_DEMO_MAX_PATH - 1);
    AssertStrEq("demo: the longest name is whole", path[length - 4], ".dem");
}

public void RenownTest_DemoSeat()
{
    AssertEq("demo seat: no SourceTV", RenownMercsOfLimit(6, 6, 0), 6);
    AssertEq("demo seat: SourceTV's seat is not a merc's", RenownMercsOfLimit(7, 7, 1), 6);
    AssertEq("demo seat: a cfg file wrote its own number", RenownMercsOfLimit(6, 7, 1), 6);

    if (g_CvarMvmMaxConnectedPlayers == null)
    {
        return;
    }
    int saved = GetConVarInt(g_CvarMvmMaxConnectedPlayers);
    SetRenownMaxMercs(6);
    AssertEq("demo seat: six mercs", GetRenownMaxMercs(), 6);
    AssertEq("demo seat: TF2 also lets SourceTV in", GetConVarInt(g_CvarMvmMaxConnectedPlayers), 6 + CountRenownTvSeats());
    SetRenownMaxMercs(10);
    RefreshRenownMaxMercs();
    AssertEq("demo seat: ten mercs", GetRenownMaxMercs(), 10);
    AssertEq("demo seat: the queue sees the same", GetRenownSeatCapacity(), 10);
    SetConVarInt(g_CvarMvmMaxConnectedPlayers, saved);
}
