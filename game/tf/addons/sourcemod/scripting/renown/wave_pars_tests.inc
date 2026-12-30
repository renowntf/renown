#if defined _RENOWN_WAVE_PARS_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_WAVE_PARS_TESTS_INCLUDED

// Star times (wave_pars.inc): the star steps, and every par the plugin gives
// against game-data's wavePar for the same popfile, wave, squad and enemy
// count (fixture section "wave_pars", written by tools/plugin-test.ts).
// Included from tests.inc.

public void RenownTest_StarTimes()
{
    AssertEq("at par: 5 stars", RenownStarsForTime(100, 100), 5);
    AssertEq("under par: 5 stars", RenownStarsForTime(0, 100), 5);
    AssertEq("1.25 x par: 4 stars", RenownStarsForTime(125, 100), 4);
    AssertEq("just over 1.25 x: 3 stars", RenownStarsForTime(126, 100), 3);
    AssertEq("1.5 x par: 3 stars", RenownStarsForTime(150, 100), 3);
    AssertEq("2 x par: 2 stars", RenownStarsForTime(200, 100), 2);
    AssertEq("past 2 x par a clear still earns 1", RenownStarsForTime(201, 100), 1);
    AssertEq("a very slow clear earns 1", RenownStarsForTime(5000, 100), 1);
    AssertEq("no par: the clear's 1 star", RenownStarsForTime(60, 0), 1);
    AssertEq("target for 4 stars", RenownStarTarget(120, 4), 150);
    AssertEq("target for 3 stars", RenownStarTarget(120, 3), 180);
    AssertEq("target for 2 stars", RenownStarTarget(120, 2), 240);
    AssertEq("squad under 1 counts as 1", ClampRenownParSquad(0), 1);
    AssertEq("squad over the cap counts as the cap", ClampRenownParSquad(64), RENOWN_PAR_MAX_SQUAD);
    int first, count;
    AssertTrue("mvm_decoy has star times", FindRenownParPopfile("mvm_decoy", first, count));
    AssertTrue("mvm_decoy has its waves", count >= 7);
    AssertFalse("an unknown popfile has none", FindRenownParPopfile("not_a_popfile", first, count));
    AssertTrue("a smaller squad gets a longer par", RenownWavePar("mvm_coaltown_advanced", 2, 1, 0) > RenownWavePar("mvm_coaltown_advanced", 2, 6, 0));
    AssertTrue("more robots than the popfile lengthen the par", RenownWavePar("mvm_coaltown_advanced", 2, 2, 400) > RenownWavePar("mvm_coaltown_advanced", 2, 2, 0));
    AssertTrue("an unknown popfile is estimated from its enemies", RenownWavePar("not_a_popfile", 1, 4, 80) > RenownWavePar("not_a_popfile", 1, 4, 20));
    AssertTrue("no wave is under the shortest par", RenownWavePar("not_a_popfile", 1, 6, 0) >= RENOWN_PAR_MIN);

    // The five-star time a timed run sends for its Elite XP.
    int saved[4];
    for (int index = 0; index < sizeof(saved); index++)
    {
        saved[index] = g_WavePars[index];
        g_WavePars[index] = index < 3 ? 100 + index : 0;
    }
    AssertEq("three waves", GetRenownFiveStarSeconds(1, 3), 303);
    AssertEq("a run from wave 2", GetRenownFiveStarSeconds(2, 2), 203);
    AssertEq("a wave without a par: none", GetRenownFiveStarSeconds(1, 4), 0);
    AssertEq("no waves: none", GetRenownFiveStarSeconds(1, 0), 0);
    AssertEq("past the last wave: none", GetRenownFiveStarSeconds(RENOWN_MAX_WAVE_RECORDS, 2), 0);
    for (int index = 0; index < sizeof(saved); index++)
    {
        g_WavePars[index] = saved[index];
    }
}

// Float rounding may differ by a second between SourcePawn's 32-bit floats
// and JavaScript's 64-bit ones, so a par one second off still matches.
public void RenownTest_StarTimeParity()
{
    RequireRenownTestFixture("wave_pars");
    AssertTrue("wave_pars has entries", g_RenownTestFixtures.GotoFirstSubKey());
    int count = 0;
    int exact = 0;
    do
    {
        char popfile[96];
        g_RenownTestFixtures.GetString("popfile", popfile, sizeof(popfile));
        int wave = g_RenownTestFixtures.GetNum("wave");
        int squad = g_RenownTestFixtures.GetNum("squad");
        int enemies = g_RenownTestFixtures.GetNum("enemies");
        int expected = g_RenownTestFixtures.GetNum("par");
        int par = RenownWavePar(popfile, wave, squad, enemies);
        int off = par > expected ? par - expected : expected - par;
        char text[192];
        FormatEx(text, sizeof(text), "par of %s wave %d, squad %d, %d enemies: %d (game-data %d)", popfile, wave, squad, enemies, par, expected);
        AssertTrue(text, off <= 1);
        if (off == 0) exact++;
        count++;
    }
    while (g_RenownTestFixtures.GotoNextKey());
    AssertTrue("every star time case checked", count > 100);
    PrintToServer("%s star times: %d of %d pars exact, the rest one second off", RENOWN_TEST_TAG, exact, count);
}
