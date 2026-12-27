#if defined _RENOWN_GAUNTLET_WAVE_END_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_GAUNTLET_WAVE_END_TESTS_INCLUDED

// Every Gauntlet wave ends (renowntf/renown#57): the rules of
// gauntlet_wave_end.inc. Test build only, included from gauntlet_tests.inc.

public void RenownTest_GauntletWaveEnd()
{
    // Nothing for 100 s, or a giant hurt 20 s ago.
    AssertEq("no robot down for 100 s", RoundToNearest(RenownGauntletQuietTime(1100.0, 1000.0, 1000.0, 180.0)), 100);
    AssertEq("a giant hurt 20 s ago", RoundToNearest(RenownGauntletQuietTime(1100.0, 1000.0, 1080.0, 180.0)), 20);
    AssertEq("a giant hurt before the last robot went", RoundToNearest(RenownGauntletQuietTime(1100.0, 1090.0, 1000.0, 180.0)), 10);
    // Giants hurt all the time hold the wave 3 times as long, no longer.
    AssertTrue("giants still hold it after 500 s", RenownGauntletQuietTime(1500.0, 1000.0, 1499.0, 180.0) < 180.0);
    AssertTrue("but not after 540 s", RenownGauntletQuietTime(1540.0, 1000.0, 1539.0, 180.0) >= 180.0);

    AssertEq("a wave on its way is left alone", RenownGauntletQuietStep(179.0, 180.0, RENOWN_GAUNTLET_QUIET_NONE), RENOWN_GAUNTLET_QUIET_NONE);
    AssertEq("first the robots are brought", RenownGauntletQuietStep(180.0, 180.0, RENOWN_GAUNTLET_QUIET_NONE), RENOWN_GAUNTLET_QUIET_BRING);
    AssertEq("and get a minute", RenownGauntletQuietStep(239.0, 180.0, RENOWN_GAUNTLET_QUIET_BRING), RENOWN_GAUNTLET_QUIET_NONE);
    AssertEq("then they are removed", RenownGauntletQuietStep(240.0, 180.0, RENOWN_GAUNTLET_QUIET_BRING), RENOWN_GAUNTLET_QUIET_CLEAR);
    AssertEq("the next robots get time to come", RenownGauntletQuietStep(269.0, 180.0, RENOWN_GAUNTLET_QUIET_CLEAR), RENOWN_GAUNTLET_QUIET_NONE);
    AssertEq("then the wave is ended", RenownGauntletQuietStep(270.0, 180.0, RENOWN_GAUNTLET_QUIET_CLEAR), RENOWN_GAUNTLET_QUIET_END);
    AssertEq("once", RenownGauntletQuietStep(900.0, 180.0, RENOWN_GAUNTLET_QUIET_END), RENOWN_GAUNTLET_QUIET_NONE);
    AssertEq("one step at a time", RenownGauntletQuietStep(900.0, 180.0, RENOWN_GAUNTLET_QUIET_NONE), RENOWN_GAUNTLET_QUIET_BRING);
    AssertEq("renown_gauntlet_wave_quiet_seconds 0: never", RenownGauntletQuietStep(9000.0, 0.0, RENOWN_GAUNTLET_QUIET_NONE), RENOWN_GAUNTLET_QUIET_NONE);

    AssertTrue("a robot that did not move stands still", RenownGauntletRobotStill(0.0, 125, 125));
    AssertTrue("a few steps on one spot too", RenownGauntletRobotStill(120.0, 125, 125));
    AssertFalse("one that walked does not", RenownGauntletRobotStill(400.0, 125, 125));
    AssertFalse("nor one that was hurt", RenownGauntletRobotStill(0.0, 125, 90));
}
