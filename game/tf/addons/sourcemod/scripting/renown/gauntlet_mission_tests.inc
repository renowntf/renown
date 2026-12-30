#if defined _RENOWN_GAUNTLET_MISSION_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_GAUNTLET_MISSION_TESTS_INCLUDED

// Generated Gauntlet missions (gauntlet_mission.inc, renowntf/renown#13):
// their names, seeds and the check of the file. No call to the API here. Test
// build only, included from gauntlet_tests.inc.

#define RENOWN_GAUNTLET_TEST_SEED "0A1B2C3D"
#define RENOWN_GAUNTLET_TEST_HEADER "// renown-gauntlet v1 0A1B2C3D mvm_decoy 2"

// A short mission, the way the API writes one.
char g_RenownGauntletTestPop[][] =
{
    "// Renown Gauntlet: seed 0A1B-2C3D on mvm_decoy, Normal, 3 mercs.",
    "#base robot_standard.pop",
    "#base robot_giant.pop",
    "",
    "WaveSchedule",
    "{",
    "\tStartingCurrency 600",
    "\tMission",
    "\t{",
    "\t\tObjective Sniper",
    "\t}",
    "\tWave",
    "\t{",
    "\t\tWaveSpawn",
    "\t\t{",
    "\t\t\tName \"wave01a\"",
    "\t\t}",
    "\t}",
    "\tWave",
    "\t{",
    "\t}",
    "}"
};

public void RenownTest_GauntletMissionNames()
{
    AssertTrue("a seed", IsRenownGauntletSeed("0A1B2C3D"));
    AssertFalse("small letters are not one", IsRenownGauntletSeed("0a1b2c3d"));
    AssertFalse("nor I, L, O or U", IsRenownGauntletSeed("0A1B2C3U"));
    AssertFalse("nor seven characters", IsRenownGauntletSeed("0A1B2C3"));
    AssertFalse("nor nothing", IsRenownGauntletSeed(""));

    char text[RENOWN_MAX_RUN_MISSION], seed[RENOWN_GAUNTLET_SEED_LENGTH + 1];
    FormatRenownGauntletSeed(RENOWN_GAUNTLET_TEST_SEED, text, sizeof(text));
    AssertStrEq("as the site shows it", text, "0A1B-2C3D");
    FormatRenownGauntletMissionName("mvm_decoy", RENOWN_GAUNTLET_TEST_SEED, text, sizeof(text));
    AssertStrEq("the file's name", text, "mvm_decoy_gauntlet_0a1b2c3d");
    AssertEq("the map's name ends there", ReadRenownGauntletMissionName(text, seed, sizeof(seed)), 9);
    AssertStrEq("its seed again", seed, RENOWN_GAUNTLET_TEST_SEED);
    AssertEq("a stock mission has none", ReadRenownGauntletMissionName("mvm_decoy_advanced", seed, sizeof(seed)), -1);
    AssertStrEq("and no seed", seed, "");
    AssertEq("a name without a map is no mission", ReadRenownGauntletMissionName("_gauntlet_0a1b2c3d", seed, sizeof(seed)), -1);
    AssertEq("nor a short one", ReadRenownGauntletMissionName("mvm", seed, sizeof(seed)), -1);

    AssertTrue("a generated file", IsRenownGauntletMissionFile("mvm_decoy_gauntlet_0a1b2c3d.pop", text, sizeof(text)));
    AssertStrEq("its mission", text, "mvm_decoy_gauntlet_0a1b2c3d");
    AssertTrue("its copy with more robots", IsRenownGauntletMissionFile("mvm_decoy_gauntlet_0a1b2c3d_renown_bots3x.pop", text, sizeof(text)));
    AssertStrEq("of the same mission", text, "mvm_decoy_gauntlet_0a1b2c3d");
    AssertTrue("a download nobody took", IsRenownGauntletMissionFile("renown_gauntlet.27015.4.tmp", text, sizeof(text)));
    AssertFalse("a stock mission stays", IsRenownGauntletMissionFile("mvm_decoy_advanced.pop", text, sizeof(text)));
    AssertFalse("the Full Roster stays", IsRenownGauntletMissionFile("mvm_decoy_renown_roster.pop", text, sizeof(text)));
    AssertFalse("another feature's download stays", IsRenownGauntletMissionFile("mvm_decoy_renown_roster.pop.27015.tmp", text, sizeof(text)));

    char map[64];
    int waves;
    AssertTrue("the first line", ReadRenownGauntletMissionHeader("// renown-gauntlet v1 0A1B2C3D mvm_decoy 30\n", seed, sizeof(seed), map, sizeof(map), waves));
    AssertStrEq("its seed", seed, RENOWN_GAUNTLET_TEST_SEED);
    AssertStrEq("its map", map, "mvm_decoy");
    AssertEq("its waves", waves, 30);
    AssertFalse("another version", ReadRenownGauntletMissionHeader("// renown-gauntlet v2 0A1B2C3D mvm_decoy 30", seed, sizeof(seed), map, sizeof(map), waves));
    AssertFalse("no waves", ReadRenownGauntletMissionHeader("// renown-gauntlet v1 0A1B2C3D mvm_decoy 0", seed, sizeof(seed), map, sizeof(map), waves));
    AssertFalse("a bad seed", ReadRenownGauntletMissionHeader("// renown-gauntlet v1 ../../cf mvm_decoy 30", seed, sizeof(seed), map, sizeof(map), waves));
    AssertFalse("an error page", ReadRenownGauntletMissionHeader("<html>", seed, sizeof(seed), map, sizeof(map), waves));
}

// Writes the first `lines` lines of the test mission, and `last` when it is
// not empty.
bool WriteRenownGauntletTestPop(const char[] path, const char[] header, int lines, const char[] last = "")
{
    File file = OpenFile(path, "w");
    if (file == null)
    {
        return false;
    }
    file.WriteLine("%s", header);
    for (int line = 0; line < lines; line++)
    {
        file.WriteLine("%s", g_RenownGauntletTestPop[line]);
    }
    if (last[0] != '\0')
    {
        file.WriteLine("%s", last);
    }
    delete file;
    return true;
}

public void RenownTest_GauntletMissionFile()
{
    char path[PLATFORM_MAX_PATH], moved[PLATFORM_MAX_PATH], seed[RENOWN_GAUNTLET_SEED_LENGTH + 1];
    if (!DirExists("scripts/population"))
    {
        CreateDirectory("scripts/population", 511);
    }
    // A serial no real call has.
    FormatRenownGauntletMissionTemp(-1, path, sizeof(path));
    int all = sizeof(g_RenownGauntletTestPop);
    AssertTrue("the test mission is written", WriteRenownGauntletTestPop(path, RENOWN_GAUNTLET_TEST_HEADER, all));
    AssertTrue("a whole mission passes", CheckRenownGauntletMissionFile(path, "mvm_decoy", seed, sizeof(seed)));
    AssertStrEq("with its seed", seed, RENOWN_GAUNTLET_TEST_SEED);
    AssertFalse("not on another map", CheckRenownGauntletMissionFile(path, "mvm_coaltown", seed, sizeof(seed)));

    WriteRenownGauntletTestPop(path, "// renown-gauntlet v1 0A1B2C3D mvm_decoy 3", all);
    AssertFalse("a wave is missing", CheckRenownGauntletMissionFile(path, "mvm_decoy", seed, sizeof(seed)));
    WriteRenownGauntletTestPop(path, RENOWN_GAUNTLET_TEST_HEADER, all - 1);
    AssertFalse("the end is missing", CheckRenownGauntletMissionFile(path, "mvm_decoy", seed, sizeof(seed)));
    WriteRenownGauntletTestPop(path, RENOWN_GAUNTLET_TEST_HEADER, all, "}");
    AssertFalse("one brace too many", CheckRenownGauntletMissionFile(path, "mvm_decoy", seed, sizeof(seed)));
    WriteRenownGauntletTestPop(path, RENOWN_GAUNTLET_TEST_HEADER, 0);
    AssertFalse("only the first line", CheckRenownGauntletMissionFile(path, "mvm_decoy", seed, sizeof(seed)));
    WriteRenownGauntletTestPop(path, "{\"error\":\"no\"}", 0);
    AssertFalse("an API error", CheckRenownGauntletMissionFile(path, "mvm_decoy", seed, sizeof(seed)));

    WriteRenownGauntletTestPop(path, RENOWN_GAUNTLET_TEST_HEADER, all);
    FormatEx(moved, sizeof(moved), "scripts/population/renown_test_gauntlet_0a1b2c3d.pop");
    AssertTrue("it is moved in place", MoveRenownGauntletMission(path, "renown_test_gauntlet_0a1b2c3d"));
    AssertFalse("nothing is left behind", FileExists(path));
    AssertTrue("the mission is there", CheckRenownGauntletMissionFile(moved, "mvm_decoy", seed, sizeof(seed)));
    AssertTrue("and known as Renown's", IsRenownGauntletMissionOurs(moved));
    RemoveOldRenownGauntletMissions("");
    AssertTrue("a new one is not cleaned up", FileExists(moved));
    DeleteFile(moved);

    AssertFalse("a missing file", CheckRenownGauntletMissionFile(moved, "mvm_decoy", seed, sizeof(seed)));
}
