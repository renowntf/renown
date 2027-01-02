#if defined _RENOWN_MVM_STATS_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_MVM_STATS_TESTS_INCLUDED

// Self-tests for the MvM stats (mvm_stats.inc, mvm_stats_store.inc): the
// scoreboard arithmetic, upgrade and bomb counting, flawless runs and the
// keys the API takes, against game-data's MVM_STAT_KEYS and RUN_STAT_KEYS
// (the "mvm_stat_keys" and "run_stat_keys" fixtures of tools/plugin-test.ts).

// Here and not with the weapon jobs that run it: it reads the counters, which
// mvm_stats.inc declares after the weapons.
#include "renown/class_stats_tests.inc"
#include "renown/canteens_tests.inc"
#include "renown/session_totals_tests.inc"

void RunRenownMvmStatsTests()
{
    RunRenownTestSuite("mvm stats scoreboard and events", RenownTest_MvmStats);
    RunRenownTestSuite("mvm stat keys match game-data", RenownTest_MvmStatKeyParity);
    RunRenownTestSuite("class stats", RenownTest_ClassStats);
    RunRenownCanteenTests();
    RunRenownTestSuite("run totals after a reconnect", RenownTest_RunTotalsReconnect);
    RunRenownTestSuite("contracts of the run after a reconnect", RenownTest_RunContractsReconnect);
    RunRenownTestSuite("totals of an expedition session", RenownTest_ExpeditionSessionTotals);
    RunRenownTestSuite("totals of a gauntlet session", RenownTest_GauntletSessionTotals);
#if defined _ripext_included_
    RunRenownTestSuite("mvm stats in the sync payload", RenownTest_MvmStatsSyncPayload);
#endif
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
    // A new map: the slot's next robot has no bomb, and dropped none.
    bool carriers[MAXPLAYERS + 1];
    float drops[MAXPLAYERS + 1];
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        carriers[client] = g_MvmBombCarrier[client];
        drops[client] = g_MvmBombDroppedAt[client];
    }
    g_MvmBombCarrier[robot] = true;
    g_MvmBombDroppedAt[robot] = GetGameTime() + 50.0;
    ResetRenownMvmBombs();
    bool carriesOn = WasRenownMvmBombCarrier(robot);
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        g_MvmBombCarrier[client] = carriers[client];
        g_MvmBombDroppedAt[client] = drops[client];
    }
    AssertFalse("a bomb carried on the last map is forgotten", carriesOn);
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

void ClearRenownStatsOnce(int merc)
{
    for (RenownStat stat = Stat_Kills; stat < Stat_Count; stat++)
    {
        g_Stats[merc][stat] = 0;
    }
}

// A real hit through the plugin's damage hook (bypassHooks false), so TF2
// sends its own player_hurt. How much health it took.
int HitRenownStatsOnce(int victim, int attacker)
{
    // Spawn rooms shield whoever stands in them.
    StripRenownTestShields(victim, RENOWN_TEST_TAG);
    SetEntProp(victim, Prop_Data, "m_takedamage", 2);
    int before = GetClientHealth(victim);
    SDKHooks_TakeDamage(victim, attacker, attacker, 20.0, DMG_BULLET, -1, NULL_VECTOR, NULL_VECTOR, false);
    return before - GetClientHealth(victim);
}

// The event as TF2 sends it, handed to the plugin only.
bool SendRenownStatsOnce(const char[] name, const char[] field, int value, const char[] otherField = "", int otherValue = 0)
{
    Event event = CreateEvent(name, true);
    if (event == null)
    {
        return false;
    }
    event.SetInt(field, value);
    if (otherField[0] != '\0')
    {
        event.SetInt(otherField, otherValue);
    }
    HandleRenownGameEvent(event, name);
    event.Cancel();
    return true;
}

// One hit adds its damage once (#460), the bomb events add no second kill and
// a building that broke by itself is nobody's (#461).
public void RenownTest_StatsOnce()
{
    int savedWave = g_RenownWaveCountingTest;
    int savedCounted = g_RenownPlayCounted;
    int savedLeftOut = g_RenownPlayLeftOut;
    FreeRenownWeaponJobSlots();
    int merc = CreateRenownWeaponJobClient("Renown Test Merc Stats", TFTeam_Red, TFClass_Soldier);
    int robot = CreateRenownWeaponJobClient("Renown Test Robot Stats", TFTeam_Blue, TFClass_Heavy);
    bool ready = merc > 0 && robot > 0 && IsPlayerAlive(merc) && IsPlayerAlive(robot);
    int dealt, damage, bossDamage, takenRobot, countedRobot, takenWorld, countedWorld;
    int bombKills = -1, bombRobots = -1, ownBuilding = -1, enemyBuilding = -1;
    bool sent;
    if (ready)
    {
        g_RenownWaveCountingTest = 1;
        g_BotTier[robot] = view_as<int>(Tier_Megacharged);

        ClearRenownStatsOnce(merc);
        dealt = HitRenownStatsOnce(robot, merc);
        damage = g_Stats[merc][Stat_Damage];
        bossDamage = g_Stats[merc][Stat_BossDamage];

        ClearRenownStatsOnce(merc);
        takenRobot = HitRenownStatsOnce(merc, robot);
        countedRobot = g_Stats[merc][Stat_DamageTaken];

        ClearRenownStatsOnce(merc);
        takenWorld = HitRenownStatsOnce(merc, 0);
        countedWorld = g_Stats[merc][Stat_DamageTaken];

        ClearRenownStatsOnce(merc);
        sent = SendRenownStatsOnce("mvm_kill_robot_delivering_bomb", "player", merc);
        sent = SendRenownStatsOnce("mvm_bomb_carrier_killed", "level", 1) && sent;
        bombKills = g_Stats[merc][Stat_Kills];
        bombRobots = g_Stats[merc][Stat_RobotsKilled];
        sent = SendRenownStatsOnce("object_destroyed", "userid", GetClientUserId(merc), "attacker", 0) && sent;
        ownBuilding = g_Stats[merc][Stat_BuildingsDestroyed];
        sent = SendRenownStatsOnce("object_destroyed", "userid", GetClientUserId(robot), "attacker", GetClientUserId(merc)) && sent;
        enemyBuilding = g_Stats[merc][Stat_BuildingsDestroyed];

        ClearRenownStatsOnce(merc);
        g_BotTier[robot] = -1;
    }
    KickRenownWeaponJobClient(merc);
    KickRenownWeaponJobClient(robot);
    g_RenownWaveCountingTest = savedWave;
    g_RenownPlayCounted = savedCounted;
    g_RenownPlayLeftOut = savedLeftOut;

    AssertTrue("a merc and a robot stand", ready);
    AssertTrue("the merc's hit landed", dealt > 0);
    AssertEq("damage dealt counts once", damage, dealt);
    AssertEq("damage to a charged robot counts once", bossDamage, dealt);
    AssertTrue("the robot's hit landed", takenRobot > 0);
    AssertEq("damage taken from a robot counts once", countedRobot, takenRobot);
    AssertTrue("the world's hit landed", takenWorld > 0);
    AssertEq("damage taken from the world counts once", countedWorld, takenWorld);
    AssertTrue("the events were made", sent);
    AssertEq("the bomb events add no kill", bombKills, 0);
    AssertEq("the bomb events add no robot", bombRobots, 0);
    AssertEq("an own building lost to nobody is not destroyed by its owner", ownBuilding, 0);
    AssertEq("a building the merc destroyed counts", enemyBuilding, 1);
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

// A slot's merc with these saved totals.
void SetRenownRunTotalsTestStats(int client, int value)
{
    g_Stats[client][Stat_Damage] = value;
    g_MvmStats[client][MvmStat_TankDamage] = value;
}

// The merc's damage in the run: the live report's fallback, the debrief's
// damage and its tank damage, which this test keeps the same. -1 when not.
int GetRenownRunTotalsTestDamage(int client)
{
    int live = g_Stats[client][Stat_Damage] - g_LiveBaseStats[client][LiveBase_Damage];
    int tanks = RenownMvmGrown(g_MvmRunBase[client][MvmStat_TankDamage], g_MvmStats[client][MvmStat_TankDamage]);
    int debrief = -1;
    for (int index = 0; index < RENOWN_MVM_RUN_OLD_STATS; index++)
    {
        if (g_MvmRunOldStats[index] == Stat_Damage)
        {
            debrief = RenownMvmGrown(g_MvmRunBaseOld[client][index], g_Stats[client][Stat_Damage]);
        }
    }
    return live == tanks && live == debrief ? live : -1;
}

// A merc who leaves and returns in the same run goes on from their numbers;
// nobody else gets them, and a new run starts at 0 (#492).
public void RenownTest_RunTotalsReconnect()
{
    bool slots = PickRenownWaveCreditTestSlots();
    AssertTrue("two empty slots for the run totals", slots);
    if (!slots)
    {
        return;
    }
    int first = g_WaveCreditTestSlots[0];
    int second = g_WaveCreditTestSlots[1];
    char merc[] = "76561190000000001";
    char other[] = "76561190000000002";
    StringMap savedAway = g_RunTotalsAway;
    int savedAwaySerial = g_RunTotalsSerial;
    int savedRunSerial = g_LiveRunSerial;
    int savedDamage[2];
    int savedTanks[2];
    for (int index = 0; index < 2; index++)
    {
        savedDamage[index] = g_Stats[g_WaveCreditTestSlots[index]][Stat_Damage];
        savedTanks[index] = g_MvmStats[g_WaveCreditTestSlots[index]][MvmStat_TankDamage];
    }
    // A failed check throws, so they wait until everything is put back.
    int got[17];
    g_RunTotalsAway = null;

    // The merc plays two waves with 1000 damage and 500 XP from before.
    SetRenownRunTotalsTestStats(first, 1000);
    StartRenownLiveBaseline(first, 900001, merc, 500);
    StartRenownMvmRunBase(first, 900001, merc);
    AddUpRenownSlotScore(first, 900001, merc, LiveScore_Damage, 100);
    got[0] = AddUpRenownSlotScore(first, 900001, merc, LiveScore_Damage, 40);
    SetRenownRunTotalsTestStats(first, 1300);
    got[1] = GetRenownRunTotalsTestDamage(first);
    KeepRenownLiveScores(first, 900001, merc);
    KeepRenownLiveBaseline(first, 900001, merc, 560);
    KeepRenownMvmRunBase(first, 900001, merc);

    // Another merc takes the slot, and their own numbers start at 0.
    SetRenownRunTotalsTestStats(first, 2000);
    StartRenownLiveBaseline(first, 900002, other, 50);
    StartRenownMvmRunBase(first, 900002, other);
    got[2] = GetRenownRunTotalsTestDamage(first);
    got[3] = g_LiveBaseXp[first];
    got[4] = AddUpRenownSlotScore(first, 900002, other, LiveScore_Damage, 10);

    // The merc is back in another slot. The scoreboard is read once before
    // Steam has confirmed them.
    got[5] = AddUpRenownSlotScore(second, 900003, "", LiveScore_Damage, 5);
    got[6] = AddUpRenownSlotScore(second, 900003, merc, LiveScore_Damage, 7);
    got[7] = AddUpRenownSlotScore(second, 900003, merc, LiveScore_Damage, 7);
    SetRenownRunTotalsTestStats(second, 1300);
    StartRenownLiveBaseline(second, 900003, merc, 560);
    StartRenownMvmRunBase(second, 900003, merc);
    got[8] = GetRenownRunTotalsTestDamage(second);
    SetRenownRunTotalsTestStats(second, 1350);
    got[9] = GetRenownRunTotalsTestDamage(second);
    got[10] = 560 - g_LiveBaseXp[second];

    // They leave and return once more; the saved state can load twice.
    KeepRenownLiveScores(second, 900003, merc);
    KeepRenownLiveBaseline(second, 900003, merc, 570);
    KeepRenownMvmRunBase(second, 900003, merc);
    for (int load = 0; load < 2; load++)
    {
        StartRenownLiveBaseline(second, 900004, merc, 570);
        StartRenownMvmRunBase(second, 900004, merc);
        got[11] = GetRenownRunTotalsTestDamage(second);
        got[12] = 570 - g_LiveBaseXp[second];
    }
    got[13] = AddUpRenownSlotScore(second, 900004, merc, LiveScore_Damage, 0);

    // A new run: everybody starts at 0.
    g_LiveRunSerial++;
    StartRenownLiveBaseline(second, 900004, merc, 570);
    StartRenownMvmRunBase(second, 900004, merc);
    got[14] = GetRenownRunTotalsTestDamage(second);
    got[15] = g_LiveBaseXp[second];
    got[16] = AddUpRenownSlotScore(second, 900004, merc, LiveScore_Damage, 12);

    delete g_RunTotalsAway;
    g_RunTotalsAway = savedAway;
    g_RunTotalsSerial = savedAwaySerial;
    g_LiveRunSerial = savedRunSerial;
    for (int index = 0; index < 2; index++)
    {
        int client = g_WaveCreditTestSlots[index];
        g_Stats[client][Stat_Damage] = savedDamage[index];
        g_MvmStats[client][MvmStat_TankDamage] = savedTanks[index];
        // An empty slot holds nobody's numbers.
        g_LiveBaseUserId[client] = 0;
        g_LiveScoreUserId[client] = 0;
        g_MvmRunBaseUserId[client] = 0;
    }

    AssertEq("the scoreboard over two waves", got[0], 140);
    AssertEq("the run's damage before leaving", got[1], 300);
    AssertEq("the slot's next merc starts at 0", got[2], 0);
    AssertEq("and with no XP", got[3], 50);
    AssertEq("and with their own scoreboard", got[4], 10);
    AssertEq("not confirmed yet", got[5], 5);
    AssertEq("the scoreboard goes on", got[6], 147);
    AssertEq("given back once", got[7], 147);
    AssertEq("the run's damage goes on", got[8], 300);
    AssertEq("and adds up", got[9], 350);
    AssertEq("the run's XP goes on", got[10], 60);
    AssertEq("a second return", got[11], 350);
    AssertEq("a second return's XP", got[12], 70);
    AssertEq("a second return's scoreboard", got[13], 147);
    AssertEq("a new run starts at 0", got[14], 0);
    AssertEq("a new run starts with no XP", got[15], 570);
    AssertEq("a new run's scoreboard starts at 0", got[16], 12);
}

#if defined _ripext_included_
// The sync's "stats" and "run.scoreboard" as the plugin builds them, for a
// merc in an empty slot with set totals and run bases. The file is the
// recorded payload the API replays (apps/server/src/mvm-stats-sync-routes.test.ts).
#define RENOWN_TEST_SYNC_STATS_FILE "data/renown_test_sync_stats.json"

int FindRenownEmptySlot()
{
    for (int client = MaxClients; client >= 1; client--)
    {
        if (!IsClientConnected(client))
        {
            return client;
        }
    }
    return 0;
}

public void RenownTest_MvmStatsSyncPayload()
{
    int client = FindRenownEmptySlot();
    AssertTrue("an empty slot for the sync payload", client > 0);
    if (client <= 0)
    {
        return;
    }
    int savedStats[Stat_Count];
    int savedMvm[MvmStat_Count];
    int savedBase[MvmStat_Count];
    int savedBaseOld[RENOWN_MVM_RUN_OLD_STATS];
    for (RenownStat stat = Stat_Kills; stat < Stat_Count; stat++)
    {
        savedStats[stat] = g_Stats[client][stat];
        g_Stats[client][stat] = 40 * (view_as<int>(stat) + 1);
    }
    for (RenownMvmStat stat = MvmStat_TankDamage; stat < MvmStat_Count; stat++)
    {
        savedMvm[stat] = g_MvmStats[client][stat];
        savedBase[stat] = g_MvmRunBase[client][stat];
        g_MvmStats[client][stat] = 500 * (view_as<int>(stat) + 1);
        g_MvmRunBase[client][stat] = 200 * (view_as<int>(stat) + 1);
    }
    for (int index = 0; index < RENOWN_MVM_RUN_OLD_STATS; index++)
    {
        savedBaseOld[index] = g_MvmRunBaseOld[client][index];
        g_MvmRunBaseOld[client][index] = 10 * (view_as<int>(g_MvmRunOldStats[index]) + 1);
    }

    // An API that does not know the class stats gets none of them.
    bool savedTaken = g_RenownClassStatsTaken;
    g_RenownClassStatsTaken = false;
    JSONObject older = new JSONObject();
    AddRenownMvmStatsSync(client, older);
    AssertTrue("an older API gets the older stats", older.HasKey("healthOnHit"));
    AssertFalse("an older API gets no class stat", older.HasKey("robotsMilked"));
    delete older;
    g_RenownClassStatsTaken = true;

    JSONObject payload = new JSONObject();
    AddRenownStatsSync(client, payload);
    JSONObject scoreboard = new JSONObject();
    FillRenownMvmRunScoreboard(client, scoreboard);
    g_RenownClassStatsTaken = savedTaken;
    JSONObject run = new JSONObject();
    run.Set("scoreboard", scoreboard);
    payload.Set("run", run);

    JSONObject stats = view_as<JSONObject>(payload.Get("stats"));
    bool every = true;
    for (RenownStat stat = Stat_Kills; stat < Stat_Count; stat++)
    {
        every = every && stats.HasKey(g_StatJsonNames[stat]);
    }
    for (RenownMvmStat stat = MvmStat_TankDamage; stat < MvmStat_Count; stat++)
    {
        every = every && stats.HasKey(g_MvmStatJsonNames[stat]);
    }
    AssertTrue("the sync stats carry every stat", every);
    AssertEq("the sync stats carry the merc's tank damage", stats.GetInt("tankDamage"), 500);
    delete stats;
    AssertEq("the run scoreboard has the tank damage of the run", scoreboard.GetInt("tankDamage"), 300);
    AssertEq("the run scoreboard has the damage of the run", scoreboard.GetInt("damage"), 30 * (view_as<int>(Stat_Damage) + 1));
    AssertEq("the run scoreboard has the healing of the run", scoreboard.GetInt("healing"), 30 * (view_as<int>(Stat_Healing) + 1));
    AssertTrue("the run scoreboard has the class stats", scoreboard.HasKey("robotsSapped"));
    AssertFalse("a run scoreboard has no flawless victories", scoreboard.HasKey("flawlessVictories"));

    char path[PLATFORM_MAX_PATH];
    BuildPath(Path_SM, path, sizeof(path), RENOWN_TEST_SYNC_STATS_FILE);
    AssertTrue("the sync payload is written", payload.ToFile(path));
    PrintToServer("%s mvm stats sync payload written to %s", RENOWN_TEST_TAG, path);
    delete run;
    delete scoreboard;
    delete payload;

    for (RenownStat stat = Stat_Kills; stat < Stat_Count; stat++)
    {
        g_Stats[client][stat] = savedStats[stat];
    }
    for (RenownMvmStat stat = MvmStat_TankDamage; stat < MvmStat_Count; stat++)
    {
        g_MvmStats[client][stat] = savedMvm[stat];
        g_MvmRunBase[client][stat] = savedBase[stat];
    }
    for (int index = 0; index < RENOWN_MVM_RUN_OLD_STATS; index++)
    {
        g_MvmRunBaseOld[client][index] = savedBaseOld[index];
    }
}
#endif
