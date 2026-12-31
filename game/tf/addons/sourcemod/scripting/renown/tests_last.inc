#if defined _RENOWN_TESTS_LAST_INCLUDED
    #endinput
#endif
#define _RENOWN_TESTS_LAST_INCLUDED

// The last part of RunRenownTests (tests.inc): the suites that need free
// slots for their stand-ins, and the result line.
public void Frame_RenownTestsLast(any quit)
{
    // Defined in teammate_glow.inc. Late: it frees every kicked stand-in's
    // slot first.
    RunRenownTestSuite("teammate glow", RenownTest_TeammateGlow);
    // Its stand-in mercs leave after this frame, so no suite that counts
    // mercs may follow.
    RunRenownTestSuite("robot scale on the server", RenownTest_RobotScaleLive);
    // aot_win_tests.inc (#268). Late: it frees every kicked stand-in's slot first.
    RunRenownTestSuite("AOT Attack win", RenownTest_AotAttackWin);
    // Defined in weapons_jobs_server_tests.inc. Late, the same way.
    RunRenownTestSuite("weapon jobs on the server", RenownTest_WeaponJobsLive);
    // Defined in mvm_stats_tests.inc (#460, #461). Late, the same way.
    RunRenownTestSuite("a hit and a kill count once", RenownTest_StatsOnce);
    // Defined in upgrade_list.inc. Late, the same way.
    RunRenownTestSuite("upgrade list of a merc who comes back", RenownTest_UpgradeList);
    // Defined in run_carry_tests.inc: what a merc carries through a run. Late too.
    RunRenownRunCarryTests();

    delete g_RenownTestFixtures;
    if (g_RenownTestFailed > 0)
    {
        PrintToServer("%s DONE suites=%d failed=%d (%s)", RENOWN_TEST_TAG, g_RenownTestSuites, g_RenownTestFailed, g_RenownTestFailedNames);
    }
    else
    {
        PrintToServer("%s DONE suites=%d failed=0", RENOWN_TEST_TAG, g_RenownTestSuites);
    }
    if (quit)
    {
        ServerCommand("quit");
    }
}
