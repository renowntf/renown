#if defined _RENOWN_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_TESTS_INCLUDED

// Unit tests of the plugin's own rules. Only a test build has them:
// spcomp ... RENOWN_TESTS=1. Never ship a test build.
//
// The checks use SourceMod's testing.inc: each one prints
// "[n] <suite>: ... OK" or "[n] <suite> FAIL: ..." to the server console, and
// a failed check ends its suite with an error. Each suite runs as its own
// call, so one failure does not stop the others.
//
//   sm_renown_test        (server console or RCON) run every suite now
//   -renown_test          (srcds command line) run once the server is up
//   -renown_test_quit     (srcds command line) and quit after
//   -renown_test_live <command>  (srcds command line, with -renown_test) run
//                         one in-game check (sm_renown_test_weaponlooks,
//                         sm_renown_test_tfloadout, sm_renown_test_heads)
//                         instead of every suite
//
// The last line is "[RENOWN TEST] DONE suites=<n> failed=<n>".
// tools/plugin-test.ts compiles the test build, runs it on a local TF2
// server and reads the results; docs in plugin-tests.mdx.
//
// Rules the plugin shares with game-data (robot ids, casual XP levels, UTC
// dates, modifier names) are checked against data/renown_test_fixtures.cfg,
// which the runner writes from the TypeScript rules, so the plugin and the
// API cannot drift apart without a failing test.

#include <testing>

#define RENOWN_TEST_TAG "[RENOWN TEST]"
#define RENOWN_TEST_FIXTURES "data/renown_test_fixtures.cfg"
#define RENOWN_TEST_EXPECTED_FAILURE "harness (expected failure)"

int g_RenownTestSuites;
int g_RenownTestFailed;
char g_RenownTestFailedNames[1024];
KeyValues g_RenownTestFixtures;

// The self-test (tests/renown_aot_selftest.sp) plays with one RED bot by this
// name. A test build treats it as a merc whose progress is loaded, so XP,
// hauls and contracts are paid to it like to a player.
#define RENOWN_TEST_MERC_NAME "Renown Test Merc"

bool IsRenownTestMerc(int client)
{
    if (client < 1 || client > MaxClients || !IsClientInGame(client) || !IsFakeClient(client))
    {
        return false;
    }
    char name[MAX_NAME_LENGTH];
    GetClientName(client, name, sizeof(name));
    // "Renown Test Merc Helper" is the second stand-in of sm_renown_test_revive;
    // "Renown Test Merc 12" and the like are Expedition stand-ins (exp_tests.inc).
    return StrContains(name, RENOWN_TEST_MERC_NAME) == 0;
}

public Action Timer_RenownTestMercs(Handle timer, any value)
{
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownTestMerc(client) && !g_StateLoaded[client])
        {
            g_StateLoaded[client] = true;
            RenownTrace("test_merc", "client=%d", client);
        }
    }
    return Plugin_Continue;
}

// sm_renown_test_modifiers <id,id,...|none> [xp multiplier]: what a playlist
// sets from the API, for a server without it.
public Action Command_RenownTestModifiers(int args)
{
    char csv[256];
    GetCmdArg(1, csv, sizeof(csv));
    float xp = args >= 2 ? GetCmdArgFloat(2) : 1.0;
    int bits = StrEqual(csv, "none", false) ? 0 : ParseRenownModifierCsv(csv);
    SetRenownModifiers(bits, xp);
    char list[256];
    FormatRenownModifierList(bits, list, sizeof(list));
    PrintToServer("%s modifiers now: %s", RENOWN_TEST_TAG, list);
    return Plugin_Handled;
}

// sm_renown_test_pending <map> <popfile>: what the playlist remembers before
// it changes the map, for a server without the API. Change the map after it.
public Action Command_RenownTestPending(int args)
{
    GetCmdArg(1, g_PlaylistPendingMap, sizeof(g_PlaylistPendingMap));
    GetCmdArg(2, g_PlaylistPendingPopfile, sizeof(g_PlaylistPendingPopfile));
    PrintToServer("%s pending mission: %s on %s", RENOWN_TEST_TAG, g_PlaylistPendingPopfile, g_PlaylistPendingMap);
    return Plugin_Handled;
}

// sm_renown_test_popfile <popfile>: the playlist's mission switch on the map
// that is up, for a server without the API.
public Action Command_RenownTestPopfile(int args)
{
    char popfile[RENOWN_MAX_RUN_MISSION];
    GetCmdArg(1, popfile, sizeof(popfile));
    bool changed = ApplyRenownPlaylistPopfile(popfile);
    PrintToServer("%s mission switch to %s: %s", RENOWN_TEST_TAG, popfile, changed ? "loading" : "not changed");
    return Plugin_Handled;
}

void InitRenownTests()
{
    RegServerCmd("sm_renown_test", Command_RenownTest, "Run the Renown plugin unit tests");
    RegServerCmd("sm_renown_test_pending", Command_RenownTestPending, "Test build: set the playlist's pending map and mission without the API");
    RegServerCmd("sm_renown_test_popfile", Command_RenownTestPopfile, "Test build: switch the mission as the playlist does, without the API");
    RegServerCmd("sm_renown_test_modifiers", Command_RenownTestModifiers, "Test build: set playlist modifiers without the API");
    RegServerCmd("sm_renown_test_tier", Command_RenownTestTier, "Test build: charge every live robot that has no charge (sm_renown_test_tier <1-3>)");
    RegServerCmd("sm_renown_test_tierlist", Command_RenownTestTierList, "Test build: list every live robot's tier, scale and health");
    CreateTimer(1.0, Timer_RenownTestMercs, 0, TIMER_REPEAT);
    // The queue the self-test plays (queue_ready_tests.inc).
    InitRenownQueueReadyTests();
    // The commands of the in-game checks (live_tests.inc).
    InitRenownLiveTests();
    if (FindCommandLineParam("-renown_test"))
    {
        // Late enough for the map and every config to be up. No map-change
        // flag: the playlist may change the map at start.
        CreateTimer(5.0, Timer_RenownTestAutorun, 0);
    }
}

public Action Command_RenownTest(int args)
{
    RunRenownTests();
    return Plugin_Handled;
}

public Action Timer_RenownTestAutorun(Handle timer, any value)
{
    char live[64];
    GetCommandLineParam("-renown_test_live", live, sizeof(live), "");
    if (StrContains(live, "sm_renown_test_") == 0)
    {
        // An in-game check: it spawns its stand-ins and reports a second
        // later, so the server quits once it has had time to finish.
        LoadRenownTestFixtures();
        PrintToServer("%s START live %s", RENOWN_TEST_TAG, live);
        PrintRenownTestServerGuard();
        ServerCommand("%s", live);
        if (FindCommandLineParam("-renown_test_quit"))
        {
            // Long checks quit by themselves when done; this is only
            // their backstop.
            CreateTimer(GetRenownLiveBackstop(live), Timer_RenownTestQuit, 0);
        }
        return Plugin_Stop;
    }
    RunRenownTests(FindCommandLineParam("-renown_test_quit"));
    return Plugin_Stop;
}

public Action Timer_RenownTestQuit(Handle timer, any value)
{
    ServerCommand("quit");
    return Plugin_Stop;
}

// A test server stays on the LAN with no voice and no uploads
// (tools/plugin-test-server.ts sets them); the runner shows this line.
void PrintRenownTestServerGuard()
{
    PrintToServer("%s server guard: sv_lan %d, sv_voiceenable %d, sv_allowupload %d", RENOWN_TEST_TAG,
        FindConVar("sv_lan").IntValue, FindConVar("sv_voiceenable").IntValue, FindConVar("sv_allowupload").IntValue);
}

// Reads the fixtures tools/plugin-test.ts wrote, for the parity suites.
void LoadRenownTestFixtures()
{
    delete g_RenownTestFixtures;
    char path[PLATFORM_MAX_PATH];
    BuildPath(Path_SM, path, sizeof(path), RENOWN_TEST_FIXTURES);
    g_RenownTestFixtures = new KeyValues("renown_test_fixtures");
    if (!g_RenownTestFixtures.ImportFromFile(path))
    {
        delete g_RenownTestFixtures;
        PrintToServer("%s no fixtures at %s: run tools/plugin-test.ts to write them", RENOWN_TEST_TAG, path);
    }
}

// Every suite, in three parts, each in a frame of its own (#991): SourceMod
// stops a script that is busy for more than 8 seconds in one go
// (SlowScriptTimeout in core.cfg), and stand-ins kicked in one part leave
// before the next. With quit the server quits after the last part.
void RunRenownTests(bool quit = false)
{
    g_RenownTestSuites = 0;
    g_RenownTestFailed = 0;
    g_RenownTestFailedNames[0] = '\0';
    PrintToServer("%s START", RENOWN_TEST_TAG);
    PrintRenownTestServerGuard();
    LoadRenownTestFixtures();

    CheckRenownTestHarness();
    RunRenownTestSuite("robot names", RenownTest_RobotNames);
    RunRenownTestSuite("robot ids match game-data", RenownTest_RobotIdParity);
    RunRenownTestSuite("bounty robot ids match game-data", RenownTest_BountyIdParity);
    RunRenownTestSuite("utc dates", RenownTest_UtcDates);
    RunRenownTestSuite("utc dates match game-data", RenownTest_UtcDateParity);
    RunRenownTestSuite("birthday boost", RenownTest_BirthdayBoost);
    RunRenownTestSuite("daily duty boost", RenownTest_DutyBoost);
    RunRenownTestSuite("squad banner", RenownTest_SquadBanner);
    RunRenownTestSuite("tf birthday party", RenownTest_TfBirthdayParty);
    RunRenownTestSuite("casual levels", RenownTest_CasualLevels);
    RunRenownTestSuite("casual levels match game-data", RenownTest_CasualLevelParity);
    RunRenownTestSuite("contract matching", RenownTest_ContractMatching);
    RunRenownTestSuite("event players", RenownTest_EventPlayers);
    // Defined in tests_playlists.inc.
    RunRenownPlaylistTests();
    // Defined in wave_pars_tests.inc: Mission star times.
    RunRenownTestSuite("star times", RenownTest_StarTimes);
    RunRenownTestSuite("star times match game-data", RenownTest_StarTimeParity);
    RunRenownTestSuite("mission files", RenownTest_MissionFiles);
    // Defined in gauntlet_tests.inc: the Gauntlet and its game-data parity.
    // Pure rules, so they run before the suites that make bots.
    RunRenownGauntletTests();
    // Defined in story_tests.inc: the story prototype's rules.
    RunRenownStoryTests();
    // Defined in heads_tests.inc: robot heads and their game-data parity.
    RunRenownHeadTests();
    // Defined in mvm_stats_tests.inc: MvM stats and their game-data parity.
    RunRenownMvmStatsTests();
    // Defined in live_presence.inc: who the live report names.
    RunRenownLivePresenceTests();
    // Defined in trace.inc.
    RunRenownTestSuite("trace map", RenownTest_TraceMap);
    RunRenownTestSuite("report id", RenownTest_ReportId);
    // Defined in server_browser.inc.
    RunRenownTestSuite("server browser tags", RenownTest_ServerBrowserTags);
    // Defined in adverts.inc.
    RunRenownTestSuite("chat adverts", RenownTest_Adverts);
    // Defined in chat_filter_tests.inc.
    RunRenownTestSuite("chat filter", RenownTest_ChatFilter);
    // Defined in chat_colours_tests.inc: reward and token lines in TF2 colours.
    RunRenownTestSuite("chat colours", RenownTest_ChatColours);
    RunRenownTestSuite("cookie names load back", RenownTest_CookieNames);
    // Defined in join_motd.inc and motd.inc.
    RunRenownTestSuite("join MOTD", RenownTest_JoinMotd);
    RunRenownTestSuite("MOTD sign-in", RenownTest_MotdSignIn);
    RunRenownTestSuite("Expedition extras", RenownTest_ExpeditionExtras);
    // Defined in server_pool.inc: Attack on Teufort in the pool.
    RunRenownTestSuite("server pool", RenownTest_ServerPool);
    RunRenownTestSuite("AOT mission side", RenownTest_AotSide);
    // Defined in spells.inc, spellshop.inc, bars_tests.inc, bar_drops_tests.inc.
    RunRenownTestSuite("spell book", RenownTest_SpellBook);
    RunRenownTestSuite("spell equip", RenownTest_SpellEquip);
    RunRenownTestSuite("spell modifiers", RenownTest_SpellModifiers);
    RunRenownTestSuite("spell respawn", RenownTest_SpellRespawn);
    RunRenownTestSuite("spell purchase", RenownTest_SpellPurchase);
    RunRenownTestSuite("Australium bars", RenownTest_Bars);
    RunRenownBarGrantTests();
    RunRenownTestSuite("payout ids", RenownTest_PayoutIds);
    // Defined in global_chat_tests.inc.
    RunRenownTestSuite("global chat", RenownTest_GlobalChat);
    RunRenownTestSuite("chat cosmetics", RenownTest_Cosmetics);
    RunRenownTestSuite("daily honours", RenownTest_Honors);
    // Defined in weapon_looks_tests.inc: sheens, Australium and their parity.
    RunRenownWeaponLooksTests();
    // Defined in smissmas.inc.
    RunRenownTestSuite("smissmas theme", RenownTest_SmissmasTheme);
    RunRenownTestSuite("smissmas hat gate", RenownTest_SmissmasHatGate);
    RunRenownTestSuite("smissmas festive weapons", RenownTest_SmissmasFestive);
    RunRenownTestSuite("smissmas festive live robot", RenownTest_SmissmasFestiveLive);
    // Defined in weapons.inc.
    RunRenownTestSuite("weapon mastery", RenownTest_WeaponMastery);
    RunRenownTestSuite("weapon jobs", RenownTest_WeaponJobs);
    RunRenownTestSuite("robot tiers", RenownTest_RobotTiers);
    // Defined in tf_loadout_tests.inc.
    RunRenownTestSuite("tf loadout reports", RenownTest_TfLoadout);
    RunRenownTestSuite("saved trails", RenownTest_SavedTrails);
    // Defined in charge_tests.inc.
    RunRenownTestSuite("charge classes", RenownTest_ChargeClasses);
    RunRenownTestSuite("charge roll", RenownTest_ChargeRoll);
    RunRenownTestSuite("charged robot look and reset", RenownTest_ChargeLook);
    RunRenownTestSuite("Cursed bar crystal", RenownTest_BarCrystal);
    RunRenownTestSuite("last robots markers", RenownTest_LastRobots);
    RunRenownTestSuite("guide and Free armory", RenownTest_HelpAndArmory);
    RunRenownTestSuite("menu screens", RenownTest_MenuScreens);
    RunRenownTestSuite("menu screens: every command", RenownTest_MenuScreensMore);
    RunRenownTestSuite("curses", RenownTest_ChaosTraits);
    // Defined in wave_credit, wave_afk_tests, run_clock_tests, private_server.
    RunRenownTestSuite("wave credit", RenownTest_WaveCredit);
    RunRenownTestSuite("AFK time in a wave", RenownTest_WaveAfk);
    RunRenownTestSuite("run clocks", RenownTest_RunClock);
    RunRenownTestSuite("lost waves on the run timer", RenownTest_TimerLoss);
    RunRenownTestSuite("private server", RenownTest_PrivateServer);
    // Defined in surges_tests.inc: surge events on every server.
    RunRenownTestSuite("surge effects", RenownTest_SurgeEffects);
    RunRenownTestSuite("surge plan", RenownTest_SurgePlan);
    RunRenownTestSuite("surge reports", RenownTest_SurgeClaims);
    // Defined in cheats_guard.inc: nothing counts with sv_cheats on.
    RunRenownTestSuite("cheats pause progress", RenownTest_CheatsGuard);
    RunRenownTestSuite("expeditions are one wave", RenownTest_OneWave);
    // Defined in mission_end.inc: a Raid or an Escort ends once.
    RunRenownTestSuite("one mission ends", RenownTest_MissionEnd);
    // Defined in exp_roster_tests.inc: the roster, steady money (exp_cash.inc).
    RunRenownTestSuite("expeditions run the full roster", RenownTest_ExpRoster);
    RunRenownTestSuite("expeditions pay steady cash", RenownTest_ExpCash);
    // Defined in contracts_saved_tests.inc: sharing, saving and costs.
    RunRenownContractStoreTests();
    // Defined in class_mastery_tests.inc.
    RunRenownTestSuite("class mastery ranks go in order", RenownTest_ClassMasteryOrder);
    // Defined in radar_tests.inc.
    RunRenownTestSuite("live radar rules", RenownTest_RadarRules);
    RunRenownTestSuite("live radar objective rules", RenownTest_RadarObjectiveRules);
    // Defined in bot_shop_tests.inc.
    RunRenownTestSuite("bot shop rules", RenownTest_BotShopRules);
    RunRenownTestSuite("bot shop reads the station's upgrades", RenownTest_BotShopUpgrades);
    // Defined in levels.inc.
    RunRenownTestSuite("levels and season overtime", RenownTest_Levels);
    RunRenownTestSuite("season name", RenownTest_SeasonName);
    // Defined in tests_end_screen.inc.
    RunRenownTestSuite("end screen", RenownTest_EndScreen);
    // Defined in wave_loss_tests.inc: a lost wave never ends the run.
    RunRenownTestSuite("wave loss", RenownTest_WaveLoss);
    // Defined in squad_fill_tests.inc: bots in the empty seats.
    RunRenownSquadFillTests();
    // Defined in robot_walls_tests.inc: a giant that spawned inside a wall.
    RunRenownTestSuite("robot in a wall", RenownTest_RobotInWall);
    RunRenownTestSuite("escort fight", RenownTest_EscortFight);
    RunRenownTestSuite("objective health bar", RenownTest_ObjectiveHealth);
    RunRenownTestSuite("robot roam", RenownTest_RobotRoam);
    RunRenownSideQuestTests();
    // Defined in robot_scale_tests.inc: robots by squad size and modifiers.
    RunRenownTestSuite("robot scale rules", RenownTest_RobotScaleRules);
    // Defined in revives_tests.inc: the stand revive's progress line.
    RunRenownTestSuite("revive progress line", RenownTest_ReviveHud);
    RequestFrame(Frame_RenownTestsSecond, quit);
}

public void Frame_RenownTestsSecond(any quit)
{
    // Defined in exp_tests.inc: free-for-all Expeditions.
    RunRenownTestSuite("expedition rules", RenownTest_ExpeditionRules);
    RunRenownTestSuite("expedition TF2 settings", RenownTest_ExpeditionSettings);
    RunRenownTestSuite("expedition endless waves", RenownTest_ExpeditionEndlessStaysOn);
    RunRenownTestSuite("expedition sessions", RenownTest_ExpeditionSessions);
    RunRenownExpeditionSpawnTests();
    RunRenownTestSuite("expedition drop-in", RenownTest_ExpeditionDropIn);
    // Defined in spawn_spots_tests.inc: the shared spot rules.
    RunRenownTestSuite("spawn spot order", RenownTest_SpawnSpotOrder);
    RunRenownTestSuite("spawn spots", RenownTest_SpawnSpots);
    // Defined in spawn_spots_checks_tests.inc: the stuck checks.
    RunRenownTestSuite("spawn spot floors", RenownTest_SpawnSpotFloors);
    RunRenownTestSuite("spawn spot checks", RenownTest_SpawnSpotChecks);
    RunRenownTestSuite("Workshop nav name", RenownTest_WorkshopNavName);
    // Defined in ground_tests.inc: routes and the objective fallback without
    // a nav mesh.
    RunRenownTestSuite("ground route rules", RenownTest_GroundRules);
    RunRenownTestSuite("ground route graph", RenownTest_GroundGraph);
    // Defined in objective_ground_tests.inc: Escort and Raid without a nav
    // mesh, on the map's own ground.
    RunRenownTestSuite("no nav mesh objective hold", RenownTest_NoNavObjectiveHold);
    RunRenownTestSuite("no nav mesh objective anchors", RenownTest_NoNavObjectiveAnchors);
    // Defined in raid_fallback_tests.inc: every raid gets its points (#100).
    RunRenownTestSuite("raid fallback points", RenownTest_RaidFallbackPoints);
    RunRenownTestSuite("raid fallback on the map", RenownTest_RaidFallbackOnMap);
    // Defined in raid_cp_tests.inc: the raid on TF2's control points (#99).
    RunRenownTestSuite("raid real control points", RenownTest_RaidRealControlPoints);
    RunRenownTestSuite("raid real capture time", RenownTest_RaidRealCaptureTime);
    // Defined in seat_hold_tests.inc: reconnects, open seats, the ready-up hold.
    RunRenownSeatHoldTests();
    // Defined in api_outage_tests.inc: an API restart is tried again quietly (#265).
    RunRenownTestSuite("API restart grace", RenownTest_ApiOutage);
    RunRenownTestSuite("last report sent again", RenownTest_SyncAgain);
    RunRenownTestSuite("live totals over the run", RenownTest_LiveTotals);
    RunRenownTestSuite("play counts only in a wave", RenownTest_WaveCounting);
    // Defined in motd_hud.inc. Late: a kicked stand-in stays for the rest of
    // the run, which the suites that count mercs would see.
    RunRenownTestSuite("health after a web window", RenownTest_MotdHud);
    // Defined in live_ready.inc: who is ready and when the wave starts.
    RunRenownTestSuite("live ready", RenownTest_LiveReady);
    // Defined in play_xp_tests.inc: the XP suites.
    RunRenownXpTests();
    // Defined in queue_ready_tests.inc: the queue run's ready. Late: it
    // readies a stand-in.
    RunRenownQueueReadyTests();
    RequestFrame(Frame_RenownTestsLast, quit);
}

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

// Runs one suite as its own call: a failed check throws, which ends that
// call only, and Call_Finish reports it.
bool CallRenownTestSuite(const char[] name, Function suite)
{
    SetTestContext(name);
    Call_StartFunction(null, suite);
    return Call_Finish() == SP_ERROR_NONE;
}

void RunRenownTestSuite(const char[] name, Function suite)
{
    g_RenownTestSuites++;
    if (CallRenownTestSuite(name, suite))
    {
        PrintToServer("%s PASS %s", RENOWN_TEST_TAG, name);
        return;
    }
    g_RenownTestFailed++;
    if (g_RenownTestFailedNames[0] != '\0')
    {
        StrCat(g_RenownTestFailedNames, sizeof(g_RenownTestFailedNames), ", ");
    }
    StrCat(g_RenownTestFailedNames, sizeof(g_RenownTestFailedNames), name);
    PrintToServer("%s FAIL %s", RENOWN_TEST_TAG, name);
}

// Proves on every run that a failed check is caught, so a green run means
// something. Its FAIL line is expected; the runner skips it.
void CheckRenownTestHarness()
{
    g_RenownTestSuites++;
    if (CallRenownTestSuite(RENOWN_TEST_EXPECTED_FAILURE, RenownTest_MustFail))
    {
        g_RenownTestFailed++;
        StrCat(g_RenownTestFailedNames, sizeof(g_RenownTestFailedNames), "harness");
        PrintToServer("%s FAIL harness: a failed check was not caught", RENOWN_TEST_TAG);
        return;
    }
    PrintToServer("%s PASS harness: a failed check is caught", RENOWN_TEST_TAG);
}

public void RenownTest_MustFail()
{
    AssertTrue("this check fails on purpose", false);
}

// Jumps to a fixture section, or fails the suite when the runner did not
// write it.
void RequireRenownTestFixture(const char[] section)
{
    AssertTrue("fixtures file was written by tools/plugin-test.ts", g_RenownTestFixtures != null);
    g_RenownTestFixtures.Rewind();
    char text[96];
    FormatEx(text, sizeof(text), "fixture section %s", section);
    AssertTrue(text, g_RenownTestFixtures.JumpToKey(section));
}

#include "renown/tests_robots.inc"
#include "renown/tests_progress.inc"
#include "renown/tests_playlists.inc"
#include "renown/tests_tiers.inc"
#include "renown/tests_end_screen.inc"
#include "renown/wave_loss_tests.inc"
#include "renown/run_carry_tests.inc"
#include "renown/squad_fill_tests.inc"
#include "renown/robot_walls_tests.inc"
#include "renown/exp_tests.inc"

#include "renown/spawn_spots_tests.inc"
#include "renown/spawn_spots_checks_tests.inc"

#include "renown/ground_tests.inc"
#include "renown/objective_ground_tests.inc"
#include "renown/raid_fallback_tests.inc"
#include "renown/raid_cp_tests.inc"
#include "renown/escort_fight_tests.inc"
#include "renown/objective_hud_tests.inc"
#include "renown/robot_roam_tests.inc"
#include "renown/robot_scale_tests.inc"
#include "renown/mission_files_tests.inc"
#include "renown/wave_pars_tests.inc"
#include "renown/seat_hold_tests.inc"
#include "renown/api_outage_tests.inc"

#include "renown/queue_ready_tests.inc"
#include "renown/exp_roster_tests.inc"
#include "renown/contracts_share_tests.inc"
#include "renown/class_mastery_tests.inc"
#include "renown/radar_live_tests.inc"
#include "renown/bot_shop_tests.inc"
#include "renown/trails_tests.inc"
// Defined in aot_side_tests.inc: the side of an AOT mission (#177).
#include "renown/aot_side_tests.inc"
