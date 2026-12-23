#if defined _RENOWN_EXP_ROSTER_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_EXP_ROSTER_TESTS_INCLUDED

// Checks for the Full Roster (exp_roster.inc): the unit suite "expeditions
// run the full roster", and the in-game check sm_renown_test_roster, which
// writes this map's roster, loads it in TF2 and prints "roster live:
// PASS|FAIL <check>" lines and "roster live: DONE failed=<n>"
// (tools/plugin-test.ts --live roster).

#if defined RENOWN_TESTS

// A small stock mission, the way TF2's files write them.
char g_RenownRosterTestPop[][] =
{
    "#base robot_giant.pop",
    "WaveSchedule",
    "{",
    "\tStartingCurrency 900 // cash",
    "\tRespawnWaveTime\t\"8\"",
    "\tTemplates { T_Test { Class Scout Where not_a_spawn } }",
    "\tMission { Objective Sniper Where spawnbot_mission_sniper0 Where spawnbot_mission_sniper1 TFBot { Template T_TFBot_Sniper } }",
    "\tMission { Where spawnbot_mission_spy Objective Spy }",
    "\tWave",
    "\t{",
    "\t\tStartWaveOutput { Target wave_start_relay Action Trigger }",
    "\t\tWaveSpawn { Where spawnbot_main0 Where spawnbot_main1 [$X360] TFBot { Class Scout } }",
    "\t\tWaveSpawn { Where \"spawnbot_main0\" Where spawnbot_mission_sniper0 }",
    "\t}",
    "\tWave { StartWaveOutput { Target other_relay Action Trigger } WaveSpawn { Where spawnbot_main2 } }",
    "}"
};

public void RenownTest_ExpRoster()
{
    AssertTrue("roster: a plain Expedition on an MvM map", RenownWantsRoster(true, false, true, true));
    AssertFalse("roster: off by the setting", RenownWantsRoster(false, false, true, true));
    AssertFalse("roster: AOT keeps its routes", RenownWantsRoster(true, true, false, true));
    AssertFalse("roster: Raids and Missions keep theirs", RenownWantsRoster(true, false, true, false));
    AssertEq("roster: every robot but the Tank", CountRenownRosterRobots(), 77);

    ResetRenownRosterMap();
    for (int line = 0; line < sizeof(g_RenownRosterTestPop); line++)
    {
        ReadRenownRosterLine(g_RenownRosterTestPop[line]);
    }
    AssertEq("roster: the reader ends at the top", g_RenownRosterDepth, 0);
    AssertEq("roster: robot spawns, once each", g_RenownRosterSpotCount[RENOWN_ROSTER_MAIN], 3);
    AssertStrEq("roster: first robot spawn", g_RenownRosterSpots[RENOWN_ROSTER_MAIN][0], "spawnbot_main0");
    AssertStrEq("roster: spawn from a later wave", g_RenownRosterSpots[RENOWN_ROSTER_MAIN][2], "spawnbot_main2");
    AssertEq("roster: sniper spots", g_RenownRosterSpotCount[RENOWN_ROSTER_SNIPER], 2);
    AssertEq("roster: spy spot named before its objective", g_RenownRosterSpotCount[RENOWN_ROSTER_SPY], 1);
    AssertEq("roster: settings kept", g_RenownRosterSettingCount, 2);
    AssertStrEq("roster: cash without its comment", g_RenownRosterSettings[0], "StartingCurrency \"900\"");
    AssertEq("roster: the stock cash read back", ReadRenownRosterStartingCurrency(g_RenownRosterSettings[0]), 900);
    AssertEq("roster: another setting is no cash", ReadRenownRosterStartingCurrency(g_RenownRosterSettings[1]), -1);
    AssertEq("roster: endless survival starts with 2000", RenownRosterStartingCurrency(900), 2000);
    AssertEq("roster: a richer stock mission keeps its cash", RenownRosterStartingCurrency(5000), 5000);
    AssertStrEq("roster: the first wave's relay", g_RenownRosterOutputs[0], " \"Target\" \"wave_start_relay\" \"Action\" \"Trigger\"");
    AssertStrEq("roster: no done relay", g_RenownRosterOutputs[1], "");

    // The written file: 8 batches and 4 missions, read back line by line.
    char name[64], path[PLATFORM_MAX_PATH];
    strcopy(name, sizeof(name), "renown_test_roster");
    FormatEx(path, sizeof(path), "scripts/population/%s.pop", name);
    AssertTrue("roster: file written", WriteRenownRoster(name));
    int waves, missions, bots, opened, closed;
    CountRenownRosterFile(path, waves, missions, bots, opened, closed);
    AssertEq("roster: 8 batches", waves, RENOWN_ROSTER_BATCHES);
    AssertEq("roster: 4 missions", missions, 4);
    int robotCrits = CountRenownRosterCritBots(g_RenownRosterRobots, sizeof(g_RenownRosterRobots));
    int giantCrits = CountRenownRosterCritBots(g_RenownRosterGiants, sizeof(g_RenownRosterGiants));
    AssertEq("roster: always-crit normal robots", robotCrits, 6);
    AssertEq("roster: always-crit giants", giantCrits, 1);
    AssertFalse("roster: no crit robot in the first batch", RenownRosterBotFits("Class Scout Attributes AlwaysCrit", 1));
    AssertFalse("roster: none in the last calm batch", RenownRosterBotFits("Class Scout Attributes AlwaysCrit", RENOWN_ROSTER_CALM_BATCHES));
    AssertTrue("roster: crit robots after the calm batches", RenownRosterBotFits("Class Scout Attributes AlwaysCrit", RENOWN_ROSTER_CALM_BATCHES + 1));
    AssertTrue("roster: other robots from the first", RenownRosterBotFits("Class Scout", 1));
    AssertEq("roster: every robot written once per batch, bosses once, crit robots after the calm batches", bots, RENOWN_ROSTER_BATCHES * (sizeof(g_RenownRosterRobots) + sizeof(g_RenownRosterGiants)) - RENOWN_ROSTER_CALM_BATCHES * (robotCrits + giantCrits) + sizeof(g_RenownRosterBosses) + sizeof(g_RenownRosterSnipers) + 3);
    AssertEq("roster: braces balance", opened, closed);
    DeleteFile(path);

    // Every template is in TF2's robot files on this server.
    AssertEq("roster: templates TF2 does not have", CountRenownRosterMissingTemplates(), 0);

    // This map's own mission names where its robots spawn.
    if (IsMvMMap() && !g_RenownAotRuntime)
    {
        AssertTrue("roster: this map's stock mission read", ReadRenownRosterMap(g_CurrentMap));
    }
    ResetRenownRosterMap();

    char saved[RENOWN_MAX_RUN_MISSION], popfile[RENOWN_MAX_RUN_MISSION];
    strcopy(saved, sizeof(saved), g_RenownRosterFor);
    strcopy(g_RenownRosterFor, sizeof(g_RenownRosterFor), "mvm_test_advanced");
    FormatRenownRosterName(g_CurrentMap, popfile, sizeof(popfile));
    RestoreRenownRosterMissionName(popfile, sizeof(popfile));
    AssertStrEq("roster: reported as the playlist's mission", popfile, "mvm_test_advanced");
    strcopy(popfile, sizeof(popfile), "mvm_other");
    RestoreRenownRosterMissionName(popfile, sizeof(popfile));
    AssertStrEq("roster: another popfile keeps its name", popfile, "mvm_other");
    strcopy(g_RenownRosterFor, sizeof(g_RenownRosterFor), saved);
}

// Steady money (exp_cash.inc, #145).
public void RenownTest_ExpCash()
{
    AssertTrue("cash: an Expedition run that is live pays", RenownCashRegenLive(true, true, true, true, 25));
    AssertFalse("cash: not in another mode", RenownCashRegenLive(false, true, true, true, 25));
    AssertFalse("cash: not on a map with no upgrade station", RenownCashRegenLive(true, false, true, true, 25));
    AssertFalse("cash: not before the run", RenownCashRegenLive(true, true, false, true, 25));
    AssertFalse("cash: not in setup or between waves", RenownCashRegenLive(true, true, true, false, 25));
    AssertFalse("cash: off at 0", RenownCashRegenLive(true, true, true, true, 0));
    AssertEq("cash: one payout", RenownCashRegenNext(2000, 25), 2025);
    AssertEq("cash: stops at TF2's cap", RenownCashRegenNext(29990, 25), RENOWN_CASH_REGEN_CAP);
    AssertEq("cash: never takes cash away", RenownCashRegenNext(31000, 25), 31000);
    AssertEq("cash: nothing for no pay", RenownCashRegenNext(500, 0), 500);
    AssertEq("cash: x10 Cash pays ten times", RenownCashRegenPay(25, true), 250);
    AssertEq("cash: a plain payout", RenownCashRegenPay(25, false), 25);
    AssertEq("cash: the default payout", GetConVarInt(g_CvarExpCashRegen), 25);
    AssertEq("cash: the default seconds", RoundToNearest(GetConVarFloat(g_CvarExpCashRegenEvery)), 10);
}

void CountRenownRosterFile(const char[] path, int &waves, int &missions, int &bots, int &opened, int &closed)
{
    waves = 0;
    missions = 0;
    bots = 0;
    opened = 0;
    closed = 0;
    File file = OpenFile(path, "r");
    if (file == null)
    {
        return;
    }
    char line[1024];
    while (!file.EndOfFile() && file.ReadLine(line, sizeof(line)))
    {
        TrimString(line);
        waves += StrEqual(line, "Wave") ? 1 : 0;
        missions += StrEqual(line, "Mission") ? 1 : 0;
        bots += StrContains(line, "TFBot {") == 0 ? 1 : 0;
        for (int at = 0; line[at] != '\0'; at++)
        {
            opened += line[at] == '{' ? 1 : 0;
            closed += line[at] == '}' ? 1 : 0;
        }
    }
    delete file;
}

int CountRenownRosterMissingTemplates()
{
    StringMap known = new StringMap();
    ReadRenownRosterTemplateNames("scripts/population/robot_standard.pop", known);
    ReadRenownRosterTemplateNames("scripts/population/robot_giant.pop", known);
    int missing = 0;
    for (int bot = 0; bot < sizeof(g_RenownRosterRobots); bot++)
    {
        missing += IsRenownRosterTemplateKnown(g_RenownRosterRobots[bot], known) ? 0 : 1;
    }
    for (int bot = 0; bot < sizeof(g_RenownRosterGiants); bot++)
    {
        missing += IsRenownRosterTemplateKnown(g_RenownRosterGiants[bot], known) ? 0 : 1;
    }
    for (int bot = 0; bot < sizeof(g_RenownRosterBosses); bot++)
    {
        missing += IsRenownRosterTemplateKnown(g_RenownRosterBosses[bot], known) ? 0 : 1;
    }
    for (int bot = 0; bot < sizeof(g_RenownRosterSnipers); bot++)
    {
        missing += IsRenownRosterTemplateKnown(g_RenownRosterSnipers[bot], known) ? 0 : 1;
    }
    missing += IsRenownRosterTemplateKnown(RENOWN_ROSTER_BUSTER_BOT, known) ? 0 : 1;
    missing += IsRenownRosterTemplateKnown(RENOWN_ROSTER_SPY_BOT, known) ? 0 : 1;
    missing += IsRenownRosterTemplateKnown(RENOWN_ROSTER_ENGINEER_BOT, known) ? 0 : 1;
    delete known;
    return missing;
}

// Template names are the lines that start with T_TFBot.
void ReadRenownRosterTemplateNames(const char[] path, StringMap known)
{
    File file = OpenFile(path, "r", true, NULL_STRING);
    if (file == null)
    {
        return;
    }
    char line[512];
    while (!file.EndOfFile() && file.ReadLine(line, sizeof(line)))
    {
        TrimString(line);
        if (strncmp(line, "T_TFBot", 7) != 0)
        {
            continue;
        }
        int end = 0;
        while (line[end] != '\0' && line[end] != ' ' && line[end] != '\t' && line[end] != '/')
        {
            end++;
        }
        line[end] = '\0';
        known.SetValue(line, 1);
    }
    delete file;
}

// An entry without a template names nothing to look up.
bool IsRenownRosterTemplateKnown(const char[] entry, StringMap known)
{
    if (strncmp(entry, "Template ", 9) != 0)
    {
        return true;
    }
    char name[96];
    strcopy(name, sizeof(name), entry[9]);
    int space = FindCharInString(name, ' ');
    if (space != -1)
    {
        name[space] = '\0';
    }
    int value;
    if (known.GetValue(name, value))
    {
        return true;
    }
    PrintToServer("%s roster: no template %s", RENOWN_TEST_TAG, name);
    return false;
}

// ---- In game: TF2 reads the roster -----------------------------------------

int g_RenownRosterLiveFailed;
char g_RenownRosterLiveStock[RENOWN_MAX_RUN_MISSION];

void NoteRenownRosterLive(const char[] check, bool passed)
{
    PrintToServer("%s roster live: %s %s", RENOWN_TEST_TAG, passed ? "PASS" : "FAIL", check);
    if (!passed)
    {
        g_RenownRosterLiveFailed++;
    }
}

public Action Command_RenownTestRoster(int args)
{
    g_RenownRosterLiveFailed = 0;
    char mission[RENOWN_MAX_RUN_MISSION];
    if (!ReadRenownMvmPopfile(mission, sizeof(mission)))
    {
        strcopy(mission, sizeof(mission), g_CurrentMap);
    }
    GetRenownMissionFile(mission, g_RenownRosterLiveStock, sizeof(g_RenownRosterLiveStock));
    NoteRenownRosterLive("the stock mission names its robot spawns", ReadRenownRosterMap(g_RenownRosterLiveStock));
    char name[RENOWN_MAX_RUN_MISSION];
    FormatRenownRosterName(g_CurrentMap, name, sizeof(name));
    NoteRenownRosterLive("the roster is written", WriteRenownRoster(name));
    NoteRenownRosterLive("its #base files are there", AOT_ArePopfileBasesPresent(name));
    ServerCommand("tf_mvm_popfile %s", name);
    CreateTimer(4.0, Timer_RenownRosterLive, 0, TIMER_FLAG_NO_MAPCHANGE);
    return Plugin_Handled;
}

public Action Timer_RenownRosterLive(Handle timer)
{
    char name[RENOWN_MAX_RUN_MISSION], loaded[PLATFORM_MAX_PATH];
    FormatRenownRosterName(g_CurrentMap, name, sizeof(name));
    // The objective resource names the file TF2 really parsed.
    int objective = FindRenownObjectiveResource();
    if (objective != -1)
    {
        GetEntPropString(objective, Prop_Send, "m_iszMvMPopfileName", loaded, sizeof(loaded));
        NormalizeRenownPopfile(loaded, sizeof(loaded));
    }
    NoteRenownRosterLive("TF2 loaded the roster", StrEqual(loaded, name, false));
    int batches = objective != -1 ? GetEntProp(objective, Prop_Send, "m_nMannVsMachineMaxWaveCount") : -1;
    // While an Expedition holds TF2's bar full, its total reads from Renown.
    int robots = objective != -1 ? ReadRenownWaveEnemyCount() : -1;
    ConVar endless = FindConVar("tf_mvm_endless_force_on");
    bool looped = endless != null && endless.BoolValue;
    PrintToServer("%s roster live: %s has %d batches, %d robots in the first (endless %d)", RENOWN_TEST_TAG, loaded, batches, robots, looped ? 1 : 0);
    // Endless MvM shows no wave total, so TF2 reports 0 batches then.
    NoteRenownRosterLive("TF2 read every batch", batches == (looped ? 0 : RENOWN_ROSTER_BATCHES));
    NoteRenownRosterLive("TF2 counts the first batch's robots", robots >= g_RenownRosterRobotCount[0]);
    ServerCommand("tf_mvm_popfile %s", g_RenownRosterLiveStock);
    PrintToServer("%s roster live: DONE failed=%d", RENOWN_TEST_TAG, g_RenownRosterLiveFailed);
    return Plugin_Stop;
}

#endif
