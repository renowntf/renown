#if defined _RENOWN_MVM_STATS_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_MVM_STATS_TESTS_INCLUDED

// Self-tests for the MvM stats (mvm_stats.inc, mvm_stats_store.inc): the
// scoreboard arithmetic, upgrade and bomb counting, flawless runs and the
// keys the API takes, against game-data's MVM_STAT_KEYS and RUN_STAT_KEYS
// (the "mvm_stat_keys" and "run_stat_keys" fixtures of tools/plugin-test.ts).

void RunRenownMvmStatsTests()
{
    RunRenownTestSuite("mvm stats scoreboard and events", RenownTest_MvmStats);
    RunRenownTestSuite("mvm stat keys match game-data", RenownTest_MvmStatKeyParity);
}

public void RenownTest_MvmStats()
{
    // A scoreboard number: growth, a start over, and a number not published.
    AssertEq("score grew", RenownMvmScoreDelta(10, 25), 15);
    AssertEq("score unchanged", RenownMvmScoreDelta(25, 25), 0);
    AssertEq("score started over", RenownMvmScoreDelta(25, 10), 10);
    AssertEq("score not published", RenownMvmScoreDelta(10, -1), 0);
    AssertEq("score at 0", RenownMvmScoreDelta(0, 0), 0);
    AssertEq("run grew", RenownMvmGrown(3, 8), 5);
    AssertEq("run never negative", RenownMvmGrown(10, 7), 0);

    // MVM_Upgrade: each Upgrade key with a count above 0.
    KeyValues kv = new KeyValues("MVM_Upgrade");
    AssertTrue("upgrade command parses", kv.ImportFromString("\"MVM_Upgrade\" { \"Upgrade\" { \"itemslot\" \"0\" \"Upgrade\" \"12\" \"count\" \"1\" } \"Upgrade\" { \"itemslot\" \"1\" \"Upgrade\" \"3\" \"count\" \"2\" } \"Upgrade\" { \"itemslot\" \"1\" \"Upgrade\" \"4\" \"count\" \"-1\" } }"));
    AssertEq("upgrades bought in one command", CountRenownMvmUpgrades(kv), 3);
    delete kv;
    kv = new KeyValues("MVM_Upgrade");
    AssertEq("cash spent with no upgrade key is one upgrade", CountRenownMvmUpgrades(kv), 1);
    delete kv;

    // The bomb: a robot that dropped it this frame still carried it.
    int robot = 1;
    bool savedCarrier = g_MvmBombCarrier[robot];
    float savedDropped = g_MvmBombDroppedAt[robot];
    NoteRenownMvmBombEvent(robot, 1);
    AssertTrue("pickup makes a carrier", WasRenownMvmBombCarrier(robot));
    NoteRenownMvmBombEvent(robot, 4);
    AssertFalse("drop ends the carry", g_MvmBombCarrier[robot]);
    AssertTrue("a drop in the same frame still counts", WasRenownMvmBombCarrier(robot));
    float oldDrop = GetGameTime() - 5.0;
    g_MvmBombDroppedAt[robot] = oldDrop;
    AssertFalse("an old drop does not count", WasRenownMvmBombCarrier(robot));
    NoteRenownMvmBombEvent(robot, 4);
    AssertTrue("a drop by a robot without the bomb sets no time", g_MvmBombDroppedAt[robot] == oldDrop);
    g_MvmBombCarrier[robot] = savedCarrier;
    g_MvmBombDroppedAt[robot] = savedDropped;

    // Flawless: only a run with no lost wave and no merc death.
    int savedFlawed = g_MvmFlawedRunSerial;
    g_MvmFlawedRunSerial = g_LiveRunSerial - 1;
    AssertTrue("a clean run is flawless", IsRenownMvmRunFlawless());
    g_MvmFlawedRunSerial = g_LiveRunSerial;
    AssertFalse("a run with a loss is not", IsRenownMvmRunFlawless());
    g_MvmFlawedRunSerial = savedFlawed;

    // A stat key is found by its API name, and nothing else is.
    AssertEq("tankDamage is found", FindRenownMvmStat("tankDamage"), view_as<int>(MvmStat_TankDamage));
    AssertEq("healthOnHit is found", FindRenownMvmStat("healthOnHit"), view_as<int>(MvmStat_HealthOnHit));
    AssertEq("an older stat is not an MvM stat", FindRenownMvmStat("kills"), -1);
}

bool IsRenownRunOldStatKey(const char[] key)
{
    for (int index = 0; index < RENOWN_MVM_RUN_OLD_STATS; index++)
    {
        if (StrEqual(g_StatJsonNames[g_MvmRunOldStats[index]], key))
        {
            return true;
        }
    }
    return false;
}

public void RenownTest_MvmStatKeyParity()
{
    // The same keys in the same order as MVM_STAT_KEYS.
    RequireRenownTestFixture("mvm_stat_keys");
    AssertTrue("mvm_stat_keys has entries", g_RenownTestFixtures.GotoFirstSubKey(false));
    int count = 0;
    do
    {
        char index[8], key[32], text[96];
        g_RenownTestFixtures.GetSectionName(index, sizeof(index));
        g_RenownTestFixtures.GetString(NULL_STRING, key, sizeof(key));
        FormatEx(text, sizeof(text), "MvM stat %s is number %s", key, index);
        AssertEq(text, FindRenownMvmStat(key), StringToInt(index));
        count++;
    }
    while (g_RenownTestFixtures.GotoNextKey(false));
    AssertEq("as many MvM stats as game-data", count, view_as<int>(MvmStat_Count));

    // Every key of a run's scoreboard is one the plugin sends.
    RequireRenownTestFixture("run_stat_keys");
    AssertTrue("run_stat_keys has entries", g_RenownTestFixtures.GotoFirstSubKey(false));
    count = 0;
    do
    {
        char key[32], text[96];
        g_RenownTestFixtures.GetString(NULL_STRING, key, sizeof(key));
        FormatEx(text, sizeof(text), "the run scoreboard sends %s", key);
        AssertTrue(text, IsRenownRunOldStatKey(key) || (FindRenownMvmStat(key) != -1 && !StrEqual(key, "flawlessVictories")));
        count++;
    }
    while (g_RenownTestFixtures.GotoNextKey(false));
    AssertEq("as many run stats as game-data", count, RENOWN_MVM_RUN_OLD_STATS + view_as<int>(MvmStat_Count) - 1);
}
