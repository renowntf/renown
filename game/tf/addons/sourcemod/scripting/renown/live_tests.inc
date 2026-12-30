#if defined _RENOWN_LIVE_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_LIVE_TESTS_INCLUDED

// The in-game checks (test build, tools/plugin-test.ts --live <check>): their
// commands and how long each may run. New ones join here.

// MONOCULUS! as a boss wave brings it in.
#include "renown/bosses_live_tests.inc"
// Every menu screen drawn for a stand-in merc.
#include "renown/menu_live_tests.inc"
// A generated Gauntlet mission, loaded and taken off again.
#include "renown/gauntlet_mission_live_tests.inc"
#include "renown/gauntlet_play_live_tests.inc"
// The story prototype, played by a stand-in merc.
#include "renown/story_live_tests.inc"

// SourceTV's seat at the door and one recorded run.
#include "renown/demos_live_tests.inc"

// From InitRenownTests.
void InitRenownLiveTests()
{
    // The live radar's objective on a real map (radar_live_tests.inc).
    InitRenownRadarLiveTests();
    // A stand-in Defender Bot at the station (bot_shop_tests.inc).
    InitRenownBotShopLiveTests();
    InitRenownMenuLiveTests();
    InitRenownGauntletMissionLiveTests();
    InitRenownStoryLiveTests();
    InitRenownDemosLiveTests();
}

// Seconds a live check may run before the server quits.
float GetRenownLiveBackstop(const char[] live)
{
    if (StrEqual(live, "sm_renown_test_spells") || StrEqual(live, "sm_renown_test_sidequest"))
    {
        return 180.0;
    }
    if (StrEqual(live, "sm_renown_test_roster") || StrEqual(live, "sm_renown_test_gauntlet") || StrEqual(live, "sm_renown_test_story") || StrEqual(live, "sm_renown_test_demos"))
    {
        return 120.0;
    }
    return StrEqual(live, "sm_renown_test_revive") ? 90.0 : 10.0;
}
