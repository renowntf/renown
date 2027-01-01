#if defined _RENOWN_HEADS_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_HEADS_TESTS_INCLUDED

// Robot heads: unit tests (RENOWN_TESTS builds only), run from tests.inc.
// The rules the plugin mirrors are checked against the "robot_heads" section
// of the fixtures, which tools/plugin-test-fixtures-heads.ts writes from
// game-data's robot-heads.ts.

#define RENOWN_HEADS_TEST_RUN_A "renown-test-heads-1"
#define RENOWN_HEADS_TEST_RUN_B "renown-test-heads-2"

#include "renown/heads_reach_tests.inc"

void RunRenownHeadTests()
{
    // Defined in tests_robots.inc: the robot log the heads are read from.
    RunRenownTestSuite("robots met", RenownTest_RobotsMet);
    RunRenownTestSuite("robots met after a map change", RenownTest_RobotsMetNextMap);
    RunRenownTestSuite("robots destroyed out of a wave", RenownTest_RobotsOutOfWave);
    RunRenownTestSuite("two Tanks at once", RenownTest_RobotsTwoTanks);
    // Defined in robots_kept.inc.
    RunRenownTestSuite("robot reports of mercs who left", RenownTest_RobotReportsKept);
    RunRenownTestSuite("robot head rules", RenownTest_HeadRules);
    RunRenownTestSuite("robot head sack", RenownTest_HeadSack);
    RunRenownTestSuite("robot head takers", RenownTest_HeadTakers);
    RunRenownTestSuite("robot head sacks kept until the API answers", RenownTest_HeadStore);
    RunRenownTestSuite("robot head rules match game-data", RenownTest_HeadParity);
    RunRenownTestSuite("a charged robot's head", RenownTest_HeadCharged);
    RunRenownTestSuite("robot heads within reach", RenownTest_HeadReach);
    RunRenownTestSuite("robot heads of a merc who leaves an Expedition", RenownTest_HeadExpeditionLeave);
}

// How many of this many rolls drop a head.
int CountRenownHeadTestDrops(int size, RenownTier tier, int rolls)
{
    int drops = 0;
    for (int roll = 0; roll < rolls; roll++)
    {
        if (RollRenownHeadDrop(size, tier))
        {
            drops++;
        }
    }
    return drops;
}

int CountRenownLiveHeads()
{
    int live = 0;
    for (int slot = 0; slot < RENOWN_HEAD_MAX_LIVE; slot++)
    {
        if (EntRefToEntIndex(g_HeadRef[slot]) != INVALID_ENT_REFERENCE)
        {
            live++;
        }
    }
    return live;
}

public void RenownTest_HeadRules()
{
    AssertEq("a Sentry Buster drops a buster head", GetRenownHeadSize("sentry_buster", true, false), RENOWN_HEAD_SIZE_BUSTER);
    AssertEq("a boss bar makes a boss head", GetRenownHeadSize("heavy_chief", true, true), RENOWN_HEAD_SIZE_BOSS);
    AssertEq("a giant drops a giant head", GetRenownHeadSize("soldier_spammer", true, false), RENOWN_HEAD_SIZE_GIANT);
    AssertEq("a robot drops a robot head", GetRenownHeadSize("scout", false, false), RENOWN_HEAD_SIZE_ROBOT);
    // The Collector's Book has both Steel Gauntlets as giants.
    AssertEq("Steel Gauntlet drops a giant head", GetRenownHeadSize("heavy_steelfist", false, false, "steel-gauntlet"), RENOWN_HEAD_SIZE_GIANT);
    AssertEq("Steel Gauntlet Pusher too", GetRenownHeadSize("heavy_steelfist", false, false, "steel-gauntlet-pusher"), RENOWN_HEAD_SIZE_GIANT);
    AssertEq("a Steel Gauntlet with a boss bar is a boss", GetRenownHeadSize("heavy_steelfist", false, true, "steel-gauntlet"), RENOWN_HEAD_SIZE_BOSS);
    AssertEq("another Heavy stays a robot", GetRenownHeadSize("heavy", false, false, "heavy"), RENOWN_HEAD_SIZE_ROBOT);

    float saved = GetConVarFloat(g_CvarHeadsDropChance);
    SetConVarFloat(g_CvarHeadsDropChance, -1.0);
    AssertEq("a robot head drops 6% of the time", GetRenownHeadDropPermille(RENOWN_HEAD_SIZE_ROBOT), 60);
    AssertEq("a boss always drops its head", GetRenownHeadDropPermille(RENOWN_HEAD_SIZE_BOSS), 1000);
    // A charged robot gets a second roll: 6% and 20%, 6% and 70%, 40% and 20%.
    AssertEq("a stock robot keeps its size's chance", GetRenownHeadDropPermille(RENOWN_HEAD_SIZE_ROBOT, Tier_Civilian), 60);
    AssertEq("an Overcharged robot drops its head 24.8% of the time", GetRenownHeadDropPermille(RENOWN_HEAD_SIZE_ROBOT, Tier_Overcharged), 248);
    AssertEq("an Australium robot 71.8%", GetRenownHeadDropPermille(RENOWN_HEAD_SIZE_ROBOT, Tier_Megacharged), 718);
    AssertEq("a Cursed robot always", GetRenownHeadDropPermille(RENOWN_HEAD_SIZE_ROBOT, Tier_Chaos), 1000);
    AssertEq("an Overcharged giant 52%", GetRenownHeadDropPermille(RENOWN_HEAD_SIZE_GIANT, Tier_Overcharged), 520);
    AssertEq("an Australium giant 82%", GetRenownHeadDropPermille(RENOWN_HEAD_SIZE_GIANT, Tier_Megacharged), 820);
    AssertEq("a Cursed giant always", GetRenownHeadDropPermille(RENOWN_HEAD_SIZE_GIANT, Tier_Chaos), 1000);
    AssertEq("a charge class that is none is stock", GetRenownHeadDropPermille(RENOWN_HEAD_SIZE_ROBOT, view_as<RenownTier>(-1)), 60);
    // The rolls themselves, 4000 each: 6% is 240 of them, 24.8% is 992,
    // 71.8% is 2872. The ranges are more than four deviations wide.
    int plain = CountRenownHeadTestDrops(RENOWN_HEAD_SIZE_ROBOT, Tier_Civilian, 4000);
    int over = CountRenownHeadTestDrops(RENOWN_HEAD_SIZE_ROBOT, Tier_Overcharged, 4000);
    int megacharged = CountRenownHeadTestDrops(RENOWN_HEAD_SIZE_ROBOT, Tier_Megacharged, 4000);
    AssertTrue("stock robots drop about 6% of their heads", plain >= 170 && plain <= 310);
    AssertTrue("Overcharged robots about a quarter", over >= 870 && over <= 1115);
    AssertTrue("Australium robots about 7 in 10", megacharged >= 2740 && megacharged <= 3000);
    AssertEq("Cursed robots every one", CountRenownHeadTestDrops(RENOWN_HEAD_SIZE_ROBOT, Tier_Chaos, 4000), 4000);
    SetConVarFloat(g_CvarHeadsDropChance, 1.0);
    AssertEq("the test override drops every head", GetRenownHeadDropPermille(RENOWN_HEAD_SIZE_ROBOT), 1000);
    AssertTrue("the override always rolls a drop", RollRenownHeadDrop(RENOWN_HEAD_SIZE_ROBOT));
    SetConVarFloat(g_CvarHeadsDropChance, 0.0);
    AssertFalse("an override of 0 never drops", RollRenownHeadDrop(RENOWN_HEAD_SIZE_BOSS));
    AssertFalse("not a Cursed robot's either", RollRenownHeadDrop(RENOWN_HEAD_SIZE_ROBOT, Tier_Chaos));
    SetConVarFloat(g_CvarHeadsDropChance, saved);

    char model[PLATFORM_MAX_PATH];
    float scale;
    GetRenownHeadLook(view_as<int>(TFClass_Soldier), RENOWN_HEAD_SIZE_GIANT, model, sizeof(model), scale);
    AssertStrEq("a giant Soldier wears TF2's giant head gib", model, "models/bots/gibs/soldierbot_gib_boss_head.mdl");
    AssertTrue("a giant head gib is not scaled", scale == 1.0);
    GetRenownHeadLook(view_as<int>(TFClass_Medic), RENOWN_HEAD_SIZE_BOSS, model, sizeof(model), scale);
    AssertStrEq("a giant Medic wears the Medic head", model, "models/bots/gibs/medicbot_gib_head.mdl");
    AssertTrue("scaled up like a giant", scale == RENOWN_HEAD_GIANT_SCALE);
    GetRenownHeadLook(view_as<int>(TFClass_Scout), RENOWN_HEAD_SIZE_ROBOT, model, sizeof(model), scale);
    AssertStrEq("a Scout wears the Scout head gib", model, "models/bots/gibs/scoutbot_gib_head.mdl");
    GetRenownHeadLook(view_as<int>(TFClass_Engineer), RENOWN_HEAD_SIZE_ROBOT, model, sizeof(model), scale);
    AssertStrEq("an Engineer, with no head gib, wears the worker robot's head", model, RENOWN_HEAD_MODEL_ENGINEER);
    GetRenownHeadLook(view_as<int>(TFClass_DemoMan), RENOWN_HEAD_SIZE_BUSTER, model, sizeof(model), scale);
    AssertStrEq("a Sentry Buster is a small Buster", model, RENOWN_HEAD_MODEL_BUSTER);
    AssertTrue("at a third of its size", scale == RENOWN_HEAD_BUSTER_SCALE);
    AssertEq("a robot head shows its BLU skin", GetRenownHeadSkin(RENOWN_HEAD_SIZE_ROBOT), 1);
    AssertEq("a giant head too", GetRenownHeadSkin(RENOWN_HEAD_SIZE_GIANT), 1);
    AssertEq("a boss head too", GetRenownHeadSkin(RENOWN_HEAD_SIZE_BOSS), 1);
    AssertEq("the Buster has only its BLU skin, 0", GetRenownHeadSkin(RENOWN_HEAD_SIZE_BUSTER), 0);
}

// A slot with nobody in it, for a stand-in sack.
int FindRenownHeadTestSlot()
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

public void RenownTest_HeadSack()
{
    int merc = FindRenownHeadTestSlot();
    AssertTrue("a free slot for a stand-in sack", merc != 0);
    char savedRunId[64];
    strcopy(savedRunId, sizeof(savedRunId), g_RunId);
    ResetRenownHeadClient(merc);

    strcopy(g_RunId, sizeof(g_RunId), RENOWN_HEADS_TEST_RUN_A);
    AssertEq("the first head", AddRenownHeadToSack(merc, "giant-rapid-fire-soldier", RENOWN_HEAD_SIZE_GIANT), 1);
    AssertEq("the same head stacks", AddRenownHeadToSack(merc, "giant-rapid-fire-soldier", RENOWN_HEAD_SIZE_GIANT), 2);
    AssertEq("a Soldier head", AddRenownHeadToSack(merc, "soldier", RENOWN_HEAD_SIZE_ROBOT), 3);
    AssertEq("an unnamed giant Soldier is its own kind", AddRenownHeadToSack(merc, "soldier", RENOWN_HEAD_SIZE_GIANT), 4);
    AssertEq("three kinds", g_HeadSackKinds[merc], 3);
    char json[RENOWN_HEAD_JSON_LENGTH];
    FormatRenownHeadSackJson(merc, RENOWN_HEADS_TEST_RUN_A, json, sizeof(json));
    AssertStrEq("the sync's heads JSON", json, "{\"runId\":\"renown-test-heads-1\",\"sack\":[{\"robot\":\"giant-rapid-fire-soldier\",\"size\":\"giant\",\"count\":2},{\"robot\":\"soldier\",\"size\":\"robot\",\"count\":1},{\"robot\":\"soldier\",\"size\":\"giant\",\"count\":1}]}");

    // At most 64 kinds: a new kind past that is refused, a known one stacks.
    for (int kind = g_HeadSackKinds[merc]; kind < RENOWN_HEAD_SACK_KINDS; kind++)
    {
        char robotId[32];
        FormatEx(robotId, sizeof(robotId), "test-robot-%d", kind);
        AddRenownHeadToSack(merc, robotId, RENOWN_HEAD_SIZE_ROBOT);
    }
    AssertEq("the sack holds 64 kinds", g_HeadSackKinds[merc], RENOWN_HEAD_SACK_KINDS);
    AssertFalse("a full sack takes no new kind", CanRenownSackTake(merc, "major-league", RENOWN_HEAD_SIZE_ROBOT));
    AssertTrue("but takes a kind it holds", CanRenownSackTake(merc, "soldier", RENOWN_HEAD_SIZE_ROBOT));
    AssertEq("a 65th kind does not fit", AddRenownHeadToSack(merc, "major-league", RENOWN_HEAD_SIZE_ROBOT), 0);
    int total = GetRenownHeadSackTotal(merc);
    AssertEq("a known kind still stacks", AddRenownHeadToSack(merc, "soldier", RENOWN_HEAD_SIZE_ROBOT), total + 1);
    FormatRenownHeadSackJson(merc, RENOWN_HEADS_TEST_RUN_A, json, sizeof(json));
    AssertTrue("a full sack's JSON is whole", StrContains(json, "\"test-robot-63\",\"size\":\"robot\",\"count\":1}]}") != -1);

    // A run started over without ending: the old sack is dropped.
    strcopy(g_RunId, sizeof(g_RunId), RENOWN_HEADS_TEST_RUN_B);
    AssertEq("a new run starts a new sack", AddRenownHeadToSack(merc, "sentry-buster", RENOWN_HEAD_SIZE_BUSTER), 1);
    AssertEq("one kind in it", g_HeadSackKinds[merc], 1);

    // The run ends with the merc in it: the sack closes for the sync.
    BankRenownHeadSack(merc);
    AssertEq("the open sack is empty after banking", g_HeadSackKinds[merc], 0);
    AssertStrEq("the closed sack waits for the API", g_HeadPending[merc], "{\"runId\":\"renown-test-heads-2\",\"sack\":[{\"robot\":\"sentry-buster\",\"size\":\"buster\",\"count\":1}]}");
    AssertStrEq("under its run", g_HeadPendingRun[merc], RENOWN_HEADS_TEST_RUN_B);
    BankRenownHeadSack(merc);
    AssertStrEq("banking an empty sack changes nothing", g_HeadPendingRun[merc], RENOWN_HEADS_TEST_RUN_B);

    // A sack from a run that is not the one ending is dropped, not banked.
    AddRenownHeadToSack(merc, "scout", RENOWN_HEAD_SIZE_ROBOT);
    strcopy(g_RunId, sizeof(g_RunId), RENOWN_HEADS_TEST_RUN_A);
    BankRenownHeadSack(merc);
    AssertEq("the stale sack is gone", g_HeadSackKinds[merc], 0);
    AssertStrEq("and not banked", g_HeadPendingRun[merc], RENOWN_HEADS_TEST_RUN_B);

    // Leaving mid-run banks the sack under a run id of its own.
    AddRenownHeadToSack(merc, "scout", RENOWN_HEAD_SIZE_ROBOT);
    AddRenownHeadToSack(merc, "scout", RENOWN_HEAD_SIZE_ROBOT);
    BankRenownLeavingHeadSack(merc);
    AssertEq("leaving closes the open sack", g_HeadSackKinds[merc], 0);
    AssertTrue("under the run's leaving id", StrContains(g_HeadPendingRun[merc], "renown-test-heads-1-left-") == 0);
    AssertTrue("with the heads picked up so far", StrContains(g_HeadPending[merc], "\"sack\":[{\"robot\":\"scout\",\"size\":\"robot\",\"count\":2}]}") != -1);
    char leftId[RENOWN_HEAD_RUN_LENGTH];
    FormatRenownLeavingHeadRunId(RENOWN_HEADS_TEST_RUN_A, 1765600000, leftId, sizeof(leftId));
    AssertStrEq("the leaving id", leftId, "renown-test-heads-1-left-1765600000");
    FormatRenownLeavingHeadRunId("mvm_a_very_long_map_name_that_goes_on_and_on-1765590000", 1765600000, leftId, sizeof(leftId));
    AssertEq("a long run is cut to fit 63 characters", strlen(leftId), RENOWN_HEAD_RUN_LENGTH - 1);
    AssertTrue("and still ends in its leaving time", StrContains(leftId, "-left-1765600000") == RENOWN_HEAD_RUN_LENGTH - 1 - 16);
    BankRenownLeavingHeadSack(merc);
    AssertTrue("leaving with an empty sack changes nothing", StrContains(g_HeadPendingRun[merc], "renown-test-heads-1-left-") == 0);

    // Heads picked up after the run ended bank too, whatever run is next.
    AddRenownHeadToSack(merc, "medic", RENOWN_HEAD_SIZE_ROBOT);
    strcopy(g_RunId, sizeof(g_RunId), RENOWN_HEADS_TEST_RUN_B);
    BankRenownLateHeadSack(merc, false);
    AssertEq("a late sack closes", g_HeadSackKinds[merc], 0);
    AssertTrue("under the run it is from", StrContains(g_HeadPendingRun[merc], "renown-test-heads-1-left-") == 0);
    AssertTrue("with the late head", StrContains(g_HeadPending[merc], "\"sack\":[{\"robot\":\"medic\",\"size\":\"robot\",\"count\":1}]}") != -1);
    ResetRenownHeadClient(merc);
    BankRenownLateHeadSack(merc, false);
    AssertStrEq("without late heads nothing banks", g_HeadPending[merc], "");

    // The slot's next merc starts with nothing.
    AddRenownHeadToSack(merc, "scout", RENOWN_HEAD_SIZE_ROBOT);
    ResetRenownHeadClient(merc);
    AssertEq("a free slot has no sack", GetRenownHeadSackTotal(merc), 0);
    AssertStrEq("and no closed one", g_HeadPending[merc], "");

    strcopy(g_RunId, sizeof(g_RunId), savedRunId);
}

// A merc who comes back while a head still lies there has had their copy.
public void RenownTest_HeadTakers()
{
    int slot = RENOWN_HEAD_MAX_LIVE - 1;
    ClearRenownHeadTaken(slot);
    AssertFalse("a new head has no takers", IsRenownHeadTaker(slot, 1001));
    AddRenownHeadTaker(slot, 1001);
    AddRenownHeadTaker(slot, 0);
    ForgetRenownHeadsTakenBy(1);
    AssertTrue("a leave does not forget the account", IsRenownHeadTaker(slot, 1001));
    AssertFalse("another merc may take it", IsRenownHeadTaker(slot, 1002));
    AssertFalse("a bot is nobody's account", IsRenownHeadTaker(slot, 0));
    for (int account = 2000; account < 2000 + RENOWN_HEAD_TAKERS; account++)
    {
        AddRenownHeadTaker(slot, account);
    }
    AssertEq("the list stops when it is full", g_HeadTakerCount[slot], RENOWN_HEAD_TAKERS);
    ClearRenownHeadTaken(slot);
    AssertFalse("the next head in the slot starts over", IsRenownHeadTaker(slot, 1001));
}

int CountRenownHeadTestRows()
{
    DBResultSet result = SQL_Query(g_Database, "SELECT COUNT(*) FROM head_sacks WHERE steam_id = '76561190000000003';");
    int rows = result != null && SQL_FetchRow(result) ? SQL_FetchInt(result, 0) : -1;
    delete result;
    return rows;
}

// A sack whose sync failed goes out again after the merc is back, each run
// once. An example Steam ID, deleted after.
public void RenownTest_HeadStore()
{
    int slot = FindRenownHeadTestSlot();
    AssertTrue("a free slot for the kept sacks", slot != 0);
    AssertTrue("the table for kept sacks", IsRenownHeadStoreReady());
    if (slot == 0 || !IsRenownHeadStoreReady())
    {
        return;
    }
    char example[] = "76561190000000003";
    char clean[] = "DELETE FROM head_sacks WHERE steam_id = '76561190000000003';";
    char sackA[] = "{\"runId\":\"renown-test-heads-1\",\"sack\":[{\"robot\":\"scout\",\"size\":\"robot\",\"count\":2}]}";
    char sackB[] = "{\"runId\":\"renown-test-heads-2\",\"sack\":[{\"robot\":\"soldier\",\"size\":\"giant\",\"count\":1}]}";
    int now = GetTime();
    SQL_FastQuery(g_Database, clean);
    ResetRenownHeadClient(slot);

    AssertTrue("the first run's sack is stored", StoreRenownHeadSack(example, RENOWN_HEADS_TEST_RUN_A, sackA, now - 60));
    AssertTrue("the second run's too", StoreRenownHeadSack(example, RENOWN_HEADS_TEST_RUN_B, sackB, now));
    AssertTrue("the same run again", StoreRenownHeadSack(example, RENOWN_HEADS_TEST_RUN_B, sackA, now));
    AssertEq("is one row", CountRenownHeadTestRows(), 2);
    AssertFalse("nothing is stored without a Steam ID", StoreRenownHeadSack("", RENOWN_HEADS_TEST_RUN_A, sackA, now));

    LoadRenownHeadSack(slot, example);
    AssertStrEq("the newest sack goes out first", g_HeadPending[slot], sackB);
    AssertStrEq("under its run", g_HeadPendingRun[slot], RENOWN_HEADS_TEST_RUN_B);
    // They leave before an answer, and come back.
    ResetRenownHeadClient(slot);
    AssertStrEq("the slot is empty after a leave", g_HeadPending[slot], "");
    LoadRenownHeadSack(slot, example);
    AssertStrEq("the sack goes out again after a rejoin", g_HeadPending[slot], sackB);
#if defined _ripext_included_
    JSONObject payload = new JSONObject();
    AddRenownHeadsSync(slot, payload);
    AssertTrue("with the merc's sync", payload.HasKey("heads"));
    delete payload;
    HoldRenownRefusedHeadSack(slot, HTTPStatus_ServiceUnavailable);
    AssertFalse("an API that is down refuses nothing", g_HeadPendingRefused[slot]);
    HoldRenownRefusedHeadSack(slot, HTTPStatus_BadRequest);
    payload = new JSONObject();
    AddRenownHeadsSync(slot, payload);
    AssertFalse("a refused sack does not hold up the next sync", payload.HasKey("heads"));
    delete payload;
    AssertEq("and is still kept", CountRenownHeadTestRows(), 2);
#endif

    // The answer for the older run comes while the newer one waits.
    SettleRenownHeadSack(slot, RENOWN_HEADS_TEST_RUN_A, example);
    AssertStrEq("a late answer leaves the newer sack", g_HeadPending[slot], sackB);
    AssertEq("and takes its own row", CountRenownHeadTestRows(), 1);
    StoreRenownHeadSack(example, RENOWN_HEADS_TEST_RUN_A, sackA, now - 60);
    SettleRenownHeadSack(slot, RENOWN_HEADS_TEST_RUN_B, example);
    AssertStrEq("the next kept sack follows an answer", g_HeadPending[slot], sackA);
    SettleRenownHeadSack(slot, RENOWN_HEADS_TEST_RUN_A, example);
    AssertStrEq("then none", g_HeadPending[slot], "");
    AssertEq("and no row is left", CountRenownHeadTestRows(), 0);

    // Too old: not sent, and gone with the next sack that is stored.
    StoreRenownHeadSack(example, RENOWN_HEADS_TEST_RUN_A, sackA, now - RENOWN_HEAD_STORE_SECONDS - 60);
    LoadRenownHeadSack(slot, example);
    AssertStrEq("a sack that is too old stays home", g_HeadPending[slot], "");
    StoreRenownHeadSack(example, RENOWN_HEADS_TEST_RUN_B, sackB, now);
    AssertEq("and is dropped", CountRenownHeadTestRows(), 1);

    SQL_FastQuery(g_Database, clean);
    ResetRenownHeadClient(slot);
}

public void RenownTest_HeadParity()
{
    RequireRenownTestFixture("robot_heads");
    AssertTrue("fixture drop chances", g_RenownTestFixtures.JumpToKey("drop_permille"));
    for (int size = 0; size < RENOWN_HEAD_SIZE_COUNT; size++)
    {
        char text[96];
        FormatEx(text, sizeof(text), "%s head drop chance in thousandths", g_RenownHeadSizeIds[size]);
        AssertEq(text, g_RenownHeadDropPermille[size], g_RenownTestFixtures.GetNum(g_RenownHeadSizeIds[size], -1));
    }
    g_RenownTestFixtures.GoBack();
    // Every size at every charge class, as game-data's headDropChance has it.
    float saved = GetConVarFloat(g_CvarHeadsDropChance);
    SetConVarFloat(g_CvarHeadsDropChance, -1.0);
    AssertTrue("fixture charged drop chances", g_RenownTestFixtures.JumpToKey("charged_drop_permille"));
    for (int size = 0; size < RENOWN_HEAD_SIZE_COUNT; size++)
    {
        for (int tier = 0; tier < view_as<int>(Tier_Count); tier++)
        {
            char key[32];
            FormatEx(key, sizeof(key), "%s_%d", g_RenownHeadSizeIds[size], tier);
            char text[96];
            FormatEx(text, sizeof(text), "%s head drop chance at charge class %d", g_RenownHeadSizeIds[size], tier);
            AssertEq(text, GetRenownHeadDropPermille(size, view_as<RenownTier>(tier)), g_RenownTestFixtures.GetNum(key, -1));
        }
    }
    g_RenownTestFixtures.GoBack();
    SetConVarFloat(g_CvarHeadsDropChance, saved);
    AssertEq("pickup seconds", RoundToNearest(RENOWN_HEAD_PICKUP_SECONDS), g_RenownTestFixtures.GetNum("pickup_seconds", -1));
    AssertEq("sack kinds", RENOWN_HEAD_SACK_KINDS, g_RenownTestFixtures.GetNum("sack_kinds", -1));
    char eventName[64];
    g_RenownTestFixtures.GetString("event", eventName, sizeof(eventName));
    AssertStrEq("pickup contract event", RENOWN_HEAD_EVENT, eventName);
    AssertTrue("pickup event is the plugin's own, not hooked from the game", IsRenownOwnEvent(eventName));
    AssertTrue("a game event is hooked", !IsRenownOwnEvent("player_death"));
    char sizes[64];
    g_RenownTestFixtures.GetString("sizes", sizes, sizeof(sizes));
    char mine[64];
    FormatEx(mine, sizeof(mine), "%s,%s,%s,%s", g_RenownHeadSizeIds[0], g_RenownHeadSizeIds[1], g_RenownHeadSizeIds[2], g_RenownHeadSizeIds[3]);
    AssertStrEq("head sizes in order", mine, sizes);
}

// A charged robot's death, on a stand-in: the death handler rolls the head
// with the robot's charge class, and the head is the robot's own kind. The
// checks are noted first and asserted after the stand-in is gone.
public void RenownTest_HeadCharged()
{
    int bot = CreateRenownTestRobot("Renown Test Head Robot", false, 1.0);
    bool savedRun = g_RunActive;
    bool savedHeads = GetConVarBool(g_CvarHeads);
    float savedChance = GetConVarFloat(g_CvarHeadsDropChance);
    g_RunActive = true;
    SetConVarBool(g_CvarHeads, true);
    SetConVarFloat(g_CvarHeadsDropChance, -1.0);
    int robot = bot > 0 ? IdentifyRenownRobot(bot) : -1;
    NoteChargeCheck("a robot stand-in joined and the robot log knows it", bot > 0 && robot != -1);
    if (bot > 0 && robot != -1)
    {
        NoteChargeCheck("heads are on for the run", AreRenownHeadsOn());
        ApplyThreatVariant(bot, Tier_Chaos);
        int before = CountRenownLiveHeads();
        OnRenownHeadRobotDeath(bot, robot, false);
        NoteChargeCheck("a Cursed robot the mercs did not destroy drops nothing", CountRenownLiveHeads() == before);
        OnRenownHeadRobotDeath(bot, robot, true);
        NoteChargeCheck("a Cursed robot the mercs destroyed always drops its head", CountRenownLiveHeads() == before + 1);
        bool ownKind = false;
        for (int slot = 0; slot < RENOWN_HEAD_MAX_LIVE; slot++)
        {
            if (EntRefToEntIndex(g_HeadRef[slot]) != INVALID_ENT_REFERENCE && g_HeadRobot[slot] == robot)
            {
                ownKind = g_HeadSize[slot] == RENOWN_HEAD_SIZE_ROBOT;
            }
        }
        NoteChargeCheck("the head is the robot's own kind and size", ownKind);
        // The test override still wins over the charge.
        SetConVarFloat(g_CvarHeadsDropChance, 0.0);
        OnRenownHeadRobotDeath(bot, robot, true);
        NoteChargeCheck("with the drop chance forced to 0 not even Cursed drops", CountRenownLiveHeads() == before + 1);
    }
    for (int slot = 0; slot < RENOWN_HEAD_MAX_LIVE; slot++)
    {
        RemoveRenownHead(slot);
    }
    SetConVarFloat(g_CvarHeadsDropChance, savedChance);
    SetConVarBool(g_CvarHeads, savedHeads);
    g_RunActive = savedRun;
    KickRenownChargeTestClient(bot);
    AssertChargeChecks(bot > 0 && robot != -1 ? 6 : 1);
}
