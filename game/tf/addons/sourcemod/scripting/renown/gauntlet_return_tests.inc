#if defined _RENOWN_GAUNTLET_RETURN_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_GAUNTLET_RETURN_TESTS_INCLUDED

// A merc who comes back to a Gauntlet run goes on from what they left with
// (renowntf/renown#466): gauntlet_return.inc. Slot 0 stands in for the merc,
// so no player is needed. Test build only, included from gauntlet_tests.inc.

#define RENOWN_RETURN_TEST_RUN "renown-test-return-1"
#define RENOWN_RETURN_TEST_MERC "76561190000000001"

// A new connection in slot 0 begins a session of `runId`.
bool JoinRenownReturnTestRun(const char[] runId, const char[] key, int now)
{
    ClearRenownSession(0);
    g_ExpSessionStartedAt[0] = now;
    strcopy(g_ExpSessionRunId[0], sizeof(g_ExpSessionRunId[]), runId);
    return RestoreRenownGauntletReturn(0, key, now);
}

public void RenownTest_GauntletReturn()
{
    float savedMultiplier = g_RenownPlaylistXpMultiplier;
    g_RenownPlaylistXpMultiplier = 1.0;
    ForgetRenownGauntletReturns();

    // 10 waves with 2 boss waves in 600 s, then the connection is lost.
    bool firstJoin = JoinRenownReturnTestRun(RENOWN_RETURN_TEST_RUN, RENOWN_RETURN_TEST_MERC, 1000);
    g_ExpSessionWaves[0] = 10;
    g_GauntletMercBossWaves[0] = 2;
    g_ExpSessionDucksPaid[0] = RenownGauntletStars(10);
    int firstXp = ClaimRenownGauntletXp(0, 10, 120, 400);
    bool firstCount = ClaimRenownGauntletRunCount(0);
    SaveRenownGauntletReturn(0, RENOWN_RETURN_TEST_MERC, 600);

    // Back 3400 s later.
    bool back = JoinRenownReturnTestRun(RENOWN_RETURN_TEST_RUN, RENOWN_RETURN_TEST_MERC, 5000);
    int waves = g_ExpSessionWaves[0];
    int bossWaves = g_GauntletMercBossWaves[0];
    int ducks = g_ExpSessionDucksPaid[0];
    int played = 5000 - g_ExpSessionStartedAt[0];
    int nothingNewXp = ClaimRenownGauntletXp(0, waves, 120, 400);
    bool secondCount = ClaimRenownGauntletRunCount(0);

    // 5 more waves, the last a boss wave, in 300 s. They leave and return again.
    g_ExpSessionWaves[0] = 15;
    g_GauntletMercBossWaves[0] = 3;
    int secondXp = ClaimRenownGauntletXp(0, 15, 120, 400);
    SaveRenownGauntletReturn(0, RENOWN_RETURN_TEST_MERC, 900);
    JoinRenownReturnTestRun(RENOWN_RETURN_TEST_RUN, RENOWN_RETURN_TEST_MERC, 9000);
    int laterWaves = g_ExpSessionWaves[0];
    int laterPlayed = 9000 - g_ExpSessionStartedAt[0];
    int laterXp = ClaimRenownGauntletXp(0, laterWaves, 120, 400);

    // Another merc in the same slot, and one with no Steam ID.
    bool other = JoinRenownReturnTestRun(RENOWN_RETURN_TEST_RUN, "76561190000000002", 9000);
    int otherWaves = g_ExpSessionWaves[0];
    int otherBossWaves = g_GauntletMercBossWaves[0];
    int otherXp = ClaimRenownGauntletXp(0, 1, 120, 400);
    bool otherCount = ClaimRenownGauntletRunCount(0);
    SaveRenownGauntletReturn(0, "", 60);
    bool nobody = JoinRenownReturnTestRun(RENOWN_RETURN_TEST_RUN, "", 9000);

    // The next run starts from nothing, and drops what the last one kept.
    bool nextRun = JoinRenownReturnTestRun("renown-test-return-2", RENOWN_RETURN_TEST_MERC, 9000);
    int nextWaves = g_ExpSessionWaves[0];
    SaveRenownGauntletReturn(0, RENOWN_RETURN_TEST_MERC, 10);
    bool oldRun = JoinRenownReturnTestRun(RENOWN_RETURN_TEST_RUN, RENOWN_RETURN_TEST_MERC, 9000);
    bool keptRun = JoinRenownReturnTestRun("renown-test-return-2", RENOWN_RETURN_TEST_MERC, 9000);
    ForgetRenownGauntletReturns();
    bool overRun = JoinRenownReturnTestRun("renown-test-return-2", RENOWN_RETURN_TEST_MERC, 9000);

    // Rounding: 1 XP a wave at x1.5 is 1, then 3 for two waves.
    g_RenownPlaylistXpMultiplier = 1.5;
    int roundedFirst = RenownGauntletNewXp(1, 0, 0, 0, 1, 0);
    int roundedSecond = RenownGauntletNewXp(2, 0, 1, 0, 1, 0);
    int roundedWhole = RenownGauntletNewXp(2, 0, 0, 0, 1, 0);
    // The multiplier changed while they were away.
    g_RenownPlaylistXpMultiplier = 2.0;
    int raised = RenownGauntletNewXp(11, 2, 10, 2, 120, 400);
    g_RenownPlaylistXpMultiplier = 0.5;
    int lowered = RenownGauntletNewXp(11, 2, 10, 2, 120, 400);
    int never = RenownGauntletNewXp(4, 0, 10, 2, 120, 400);

    g_RenownPlaylistXpMultiplier = savedMultiplier;
    ClearRenownSession(0);
    RestoreRenownGauntletReturn(0, "", 0);

    AssertFalse("a first join has nothing to go on from", firstJoin);
    AssertEq("10 waves and 2 boss waves are paid", firstXp, 2000);
    AssertTrue("the run counts", firstCount);
    AssertTrue("the merc is back in the same run", back);
    AssertEq("with their 10 waves", waves, 10);
    AssertEq("and 2 boss waves", bossWaves, 2);
    AssertEq("the ducks for them are paid already", ducks, 2);
    AssertEq("the time away is not played", played, 600);
    AssertEq("no new wave, no XP", nothingNewXp, 0);
    AssertFalse("the run does not count again", secondCount);
    AssertEq("5 new waves with a boss wave are paid", secondXp, 1000);
    AssertEq("a second return has all 15 waves", laterWaves, 15);
    AssertEq("and the time of both stays", laterPlayed, 900);
    AssertEq("and nothing left to pay", laterXp, 0);
    AssertFalse("another merc gets none of it", other);
    AssertEq("no waves", otherWaves, 0);
    AssertEq("no boss waves", otherBossWaves, 0);
    AssertEq("their own wave is paid in full", otherXp, 120);
    AssertTrue("the run counts for them", otherCount);
    AssertFalse("without a Steam ID nothing is kept", nobody);
    AssertFalse("another run starts over", nextRun);
    AssertEq("at no waves", nextWaves, 0);
    AssertFalse("the run before it is gone", oldRun);
    AssertTrue("the new one is kept", keptRun);
    AssertFalse("until it ends", overRun);
    AssertEq("x1.5: the first part rounds down", roundedFirst, 1);
    AssertEq("x1.5: the second makes up for it", roundedSecond, 2);
    AssertEq("x1.5: together, what one payment is", roundedFirst + roundedSecond, roundedWhole);
    AssertEq("a higher multiplier is for the new wave only", raised, 240);
    AssertEq("a lower one still pays the new wave", lowered, 60);
    AssertEq("never less than nothing", never, 0);
}
