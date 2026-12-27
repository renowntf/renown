#if defined _RENOWN_BOT_MULTIPLIER_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_BOT_MULTIPLIER_TESTS_INCLUDED

// Tests: the Bot Multiplier (bot_multiplier.inc) and the count of each wave
// (wave_counts.inc). Included from playlist_modifiers_tests.inc.

#define RENOWN_BOTS_TEST_FILE "renown_bots_selftest"

// A mission in small: every kind of group, and the numbers of a level of 3.
char g_RenownBotsTestIn[][] =
{
    "#base robot_giant.pop",
    "WaveSchedule // the root",
    "{",
    "\tTemplates { T_Chief { Class Heavyweapons Attributes UseBossHealthBar } T_Child { Template T_Chief } }",
    "\tMission { Objective DestroySentries DesiredCount 1 TFBot { Class Demoman TotalCount 1 } }",
    "\tWave",
    "\t{",
    "\t\tWaveSpawn { Name \"a\" TotalCount 10 MaxActive 4 SpawnCount 2 TotalCurrency 100 TFBot { Class Scout } }",
    "\t\tWaveSpawn",
    "\t\t{",
    "\t\t\tWaitForAllDead \"a\" // TotalCount 7",
    "\t\t\t\"TotalCount\"\t\"5\"",
    "\t\t\tTFBot { Class Soldier }",
    "\t\t}",
    "\t\tWaveSpawn { TotalCount 6 MaxActive 99 Support Limited TFBot { Class Spy } }",
    "\t\tWaveSpawn { TotalCount 8 MaxActive 3 Support 1 TFBot { Class Sniper } }",
    "\t\tWaveSpawn { TotalCount 2 MaxActive 2 Tank { Health 100 } }",
    "\t}",
    "\tWave { WaveSpawn { TotalCount 1 Squad { TFBot { Template T_Child } } } }",
    "}"
};
char g_RenownBotsTestOut[][] =
{
    "#base robot_giant.pop",
    "WaveSchedule // the root",
    "{",
    "\tTemplates { T_Chief { Class Heavyweapons Attributes UseBossHealthBar } T_Child { Template T_Chief } }",
    "\tMission { Objective DestroySentries DesiredCount 1 TFBot { Class Demoman TotalCount 1 } }",
    "\tWave",
    "\t{",
    "\t\tWaveSpawn { Name \"a\" TotalCount 30 MaxActive 4 SpawnCount 2 TotalCurrency 100 TFBot { Class Scout } }",
    "\t\tWaveSpawn",
    "\t\t{ MaxActive 5 ",
    "\t\t\tWaitForAllDead \"a\" // TotalCount 7",
    "\t\t\t\"TotalCount\"\t\"15\"",
    "\t\t\tTFBot { Class Soldier }",
    "\t\t}",
    "\t\tWaveSpawn { TotalCount 18 MaxActive 6 Support Limited TFBot { Class Spy } }",
    "\t\tWaveSpawn { TotalCount 8 MaxActive 3 Support 1 TFBot { Class Sniper } }",
    "\t\tWaveSpawn { TotalCount 2 MaxActive 2 Tank { Health 100 } }",
    "\t}",
    "\tWave { WaveSpawn { TotalCount 1 Squad { TFBot { Template T_Child } } } }",
    "}"
};

void RunRenownBotMultiplierTests()
{
    RunRenownTestSuite("bot multiplier level", RenownTest_BotsLevel);
    RunRenownTestSuite("bot multiplier rules", RenownTest_BotsRules);
    RunRenownTestSuite("bot multiplier file", RenownTest_BotsFile);
}

public void RenownTest_BotsLevel()
{
    int fog = ParseRenownModifierCsv("fog");
    int both = ParseRenownModifierCsv("fog,bots_3x");
    AssertEq("no level", RenownBotsLevel(fog), 1);
    AssertEq("bots_3x is level 3", RenownBotsLevel(both), 3);
    AssertEq("bots_10x is level 10", RenownBotsLevel(ParseRenownModifierCsv("bots_10x")), 10);
    AssertEq("bots_11x is not known", ParseRenownModifierCsv("bots_11x"), 0);
    AssertEq("bots_1x is not known", ParseRenownModifierCsv("bots_1x"), 0);
    AssertEq("the other modifiers stay", WithRenownBotsLevel(both, 1), fog);
    AssertEq("the clash check keeps the level", CleanRenownModifierBits(both), both);
    char list[128];
    FormatRenownModifierList(both, list, sizeof(list));
    AssertStrEq("the list names it", list, "Fog, 3x Bots");
    FormatRenownModifierList(WithRenownBotsLevel(0, 2), list, sizeof(list));
    AssertStrEq("alone in the list", list, "2x Bots");

    bool saved = g_CvarBots.BoolValue;
    char runs[512];
    ImplodeStrings(g_RenownModifierIds, RENOWN_MODIFIER_COUNT, ",", runs, sizeof(runs));
    int without = strlen(runs);
    g_CvarBots.BoolValue = false;
    AppendRenownBotsIds(runs, sizeof(runs));
    int off = strlen(runs);
    g_CvarBots.BoolValue = true;
    AppendRenownBotsIds(runs, sizeof(runs));
    g_CvarBots.BoolValue = saved;
    AssertEq("off: the API hears of no level", off, without);
    AssertTrue("on: the first level is named", StrContains(runs, ",bots_2x,") != -1);
    AssertTrue("on: the last one is not cut off", StrEqual(runs[strlen(runs) - 9], ",bots_10x"));

    char name[RENOWN_MAX_RUN_MISSION];
    FormatRenownBotsName("mvm_decoy_advanced", 10, name, sizeof(name));
    AssertStrEq("the scaled file", name, "mvm_decoy_advanced_renown_bots10x");
    AssertEq("its level", StripRenownBotsName(name), 10);
    AssertStrEq("and its mission", name, "mvm_decoy_advanced");
    AssertEq("a plain mission has none", StripRenownBotsName(name), 1);
    AssertStrEq("and keeps its name", name, "mvm_decoy_advanced");
}

public void RenownTest_BotsRules()
{
    AssertEq("at once: the group's own limit", RenownBotsMaxActive(4, 10, 2), 4);
    AssertEq("at once: no limit is the whole group", RenownBotsMaxActive(-1, 5, 1), 5);
    AssertEq("at once: a limit above the group", RenownBotsMaxActive(99, 6, 1), 6);
    AssertEq("at once: room for one whole spawn", RenownBotsMaxActive(2, 12, 6), 6);
    AssertEq("tick rate", RoundToNearest(RenownTickRate(333, 5.0)), 67);
    AssertEq("tick rate without time", RoundToNearest(RenownTickRate(10, 0.0)), 0);
}

public void RenownTest_BotsFile()
{
    char path[PLATFORM_MAX_PATH], scaled[RENOWN_MAX_RUN_MISSION], scaledPath[PLATFORM_MAX_PATH];
    FormatEx(path, sizeof(path), "scripts/population/%s.pop", RENOWN_BOTS_TEST_FILE);
    FormatRenownBotsName(RENOWN_BOTS_TEST_FILE, 3, scaled, sizeof(scaled));
    FormatEx(scaledPath, sizeof(scaledPath), "scripts/population/%s.pop", scaled);
    if (!DirExists("scripts/population"))
    {
        CreateDirectory("scripts/population", 511);
    }
    File file = OpenFile(path, "w");
    AssertTrue("the test mission is written", file != null);
    if (file == null)
    {
        return;
    }
    for (int line = 0; line < sizeof(g_RenownBotsTestIn); line++)
    {
        file.WriteLine("%s", g_RenownBotsTestIn[line]);
    }
    delete file;

    // Wave 1 multiplies 21 robots and keeps 2 Tanks: 65 at 3x.
    AssertEq("a level that fits stays", PlanRenownBots(RENOWN_BOTS_TEST_FILE, 3, 65), 3);
    AssertEq("too big a wave steps down", PlanRenownBots(RENOWN_BOTS_TEST_FILE, 10, 64), 2);
    AssertEq("no level fits", PlanRenownBots(RENOWN_BOTS_TEST_FILE, 3, 40), 1);
    AssertEq("a mission that is not there", PlanRenownBots("renown_bots_missing", 3, 2500), 1);
    AssertEq("planned again", PlanRenownBots(RENOWN_BOTS_TEST_FILE, 3, 2500), 3);
    AssertEq("two waves", CountRenownBotsPlanWaves(), 2);
    AssertEq("robots before", SumRenownBotsPlan(1), 24);
    AssertEq("robots at 3x", SumRenownBotsPlan(3), 66);
    bool written = WriteRenownBotsFile(RENOWN_BOTS_TEST_FILE, scaled, 3);
    FreeRenownBotsPlan();
    AssertTrue("the copy is written", written);

    file = OpenFile(scaledPath, "r");
    AssertTrue("the copy is there", file != null);
    if (file != null)
    {
        char line[256];
        // The first line says who wrote it.
        file.ReadLine(line, sizeof(line));
        for (int index = 0; index < sizeof(g_RenownBotsTestOut); index++)
        {
            line[0] = '\0';
            file.ReadLine(line, sizeof(line));
            ReplaceString(line, sizeof(line), "\r", "");
            ReplaceString(line, sizeof(line), "\n", "");
            AssertStrEq("a line of the copy", line, g_RenownBotsTestOut[index]);
        }
        delete file;
    }
    DeleteFile(path);
    DeleteFile(scaledPath);
}

// ---- On a real map (test build) --------------------------------------------

// sm_renown_test_bots <2-10>: the running mission again at that level, as the
// playlist loads it, without the API. 1 puts its own counts back. Play it and
// read the "Renown wave ..." lines in the log.
public Action Command_RenownTestBots(int args)
{
    char text[16], popfile[RENOWN_MAX_RUN_MISSION];
    GetCmdArg(1, text, sizeof(text));
    int level = StringToInt(text);
    if (args < 1 || level < 1 || level > RENOWN_BOTS_MAX || !ReadRenownMvmPopfile(popfile, sizeof(popfile)))
    {
        PrintToServer("%s bots: needs a running mission and a level from 1 to %d", RENOWN_TEST_TAG, RENOWN_BOTS_MAX);
        return Plugin_Handled;
    }
    RestoreRenownRosterMissionName(popfile, sizeof(popfile));
    bool changed = ApplyRenownPlaylistPopfile(popfile, level);
    SetRenownModifiers(RenownBitsWithLoadedBots(g_RenownModifierBits), g_RenownPlaylistXpMultiplier);
    PrintToServer("%s bots: %s at %dx (%dx asked), %s", RENOWN_TEST_TAG, popfile, g_RenownBotsRun, level, changed ? "loading" : "not changed");
    return Plugin_Handled;
}
