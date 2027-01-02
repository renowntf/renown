#if defined _RENOWN_CANTEENS_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_CANTEENS_TESTS_INCLUDED

// Self-tests for the canteens by kind (canteens.inc), through TF2's own events
// into the counting and out of the sync's run report. Test build only,
// included from mvm_stats_tests.inc.

#define RENOWN_CANTEEN_TEST_RUN "renown-test-canteens"

void RunRenownCanteenTests()
{
    RunRenownTestSuite("canteen kinds of the game event", RenownTest_CanteenKinds);
    RunRenownTestSuite("canteens counted by kind and wave", RenownTest_CanteensCounted);
#if defined _ripext_included_
    RunRenownTestSuite("canteens in the sync payload", RenownTest_CanteensSyncPayload);
#endif
}

public void RenownTest_CanteenKinds()
{
    AssertEq("type 0 is no canteen", GetRenownCanteenKind(0), -1);
    AssertEq("type 1 is Crits", GetRenownCanteenKind(1), RenownCanteen_Crits);
    AssertEq("type 2 is an UberCharge", GetRenownCanteenKind(2), RenownCanteen_Uber);
    AssertEq("type 3 is Return to Base", GetRenownCanteenKind(3), RenownCanteen_Recall);
    AssertEq("type 4 is an Ammo Refill", GetRenownCanteenKind(4), RenownCanteen_Ammo);
    AssertEq("type 5 is a Building Upgrade", GetRenownCanteenKind(5), RenownCanteen_Building);
    AssertEq("a type of a later TF2 is unknown", GetRenownCanteenKind(6), -1);
}

// The event as TF2 sends it, handed to the counting only.
void SendRenownCanteenUsed(int client, int type)
{
    Event event = CreateEvent("player_used_powerup_bottle", true);
    event.SetInt("player", client);
    event.SetInt("type", type);
    Event_RenownMvmStat(event, "player_used_powerup_bottle", false);
    event.Cancel();
}

void SendRenownCanteenShared(int client)
{
    Event event = CreateEvent("mvm_medic_powerup_shared", true);
    event.SetInt("player", client);
    Event_RenownMvmStat(event, "mvm_medic_powerup_shared", false);
    event.Cancel();
}

// A count of a merc in the test run, -1 with no row of that wave.
int GetRenownCanteenTestCount(const char[] key, bool bots, int wave, int kind, bool isShared)
{
    int index = g_RenownCanteenRows == null ? -1 : FindRenownCanteenRow(RENOWN_CANTEEN_TEST_RUN, key, bots, wave);
    if (index < 0)
    {
        return -1;
    }
    RenownCanteenRow row;
    g_RenownCanteenRows.GetArray(index, row, sizeof(row));
    return isShared ? row.shared[kind] : row.used[kind];
}

public void RenownTest_CanteensCounted()
{
    FreeRenownWeaponJobSlots();
    int merc = CreateRenownExpTestMerc("Canteen");
    int robot = CreateRenownWeaponJobClient("Renown Test Robot Canteen", TFTeam_Red, TFClass_Medic);
    bool ready = merc > 0 && robot > 0 && IsRenownPlayer(merc) && !IsRenownPlayer(robot);
    ArrayList savedRows = g_RenownCanteenRows;
    RenownMode savedMode = g_Mode;
    int savedWave = g_Wave;
    char savedRun[sizeof(g_RunId)];
    strcopy(savedRun, sizeof(savedRun), g_RunId);
    g_RenownCanteenRows = null;
    g_Mode = Mode_Rift;
    strcopy(g_RunId, sizeof(g_RunId), RENOWN_CANTEEN_TEST_RUN);
    // A failed check throws, so they wait until everything is put back.
    int got[14];
    char key[32];
    if (ready)
    {
        FormatEx(key, sizeof(key), "test-%d", merc);
        ResetRenownMvmStats(merc);
        // Two in the setup of wave 1, one in wave 3.
        g_Wave = 0;
        SendRenownCanteenUsed(merc, 1);
        SendRenownCanteenUsed(merc, 1);
        g_Wave = 3;
        SendRenownCanteenUsed(merc, 2);
        got[0] = GetRenownCanteenTestCount(key, false, 1, RenownCanteen_Crits, false);
        got[1] = GetRenownCanteenTestCount(key, false, 3, RenownCanteen_Uber, false);
        // The share belongs to the use of its tick, and to one use alone.
        SendRenownCanteenShared(merc);
        SendRenownCanteenShared(merc);
        got[2] = GetRenownCanteenTestCount(key, false, 3, RenownCanteen_Uber, true);
        // The second share came first: the next use of this tick is its own.
        SendRenownCanteenUsed(merc, 4);
        got[3] = GetRenownCanteenTestCount(key, false, 3, RenownCanteen_Ammo, true);
        // A share ticks after the last use: no kind, only the total.
        SendRenownCanteenUsed(merc, 5);
        g_RenownCanteenUsedTick[merc]--;
        SendRenownCanteenShared(merc);
        g_RenownCanteenShareTick[merc]--;
        got[4] = GetRenownCanteenTestCount(key, false, 3, RenownCanteen_Building, true);
        // A type this plugin does not know: only the total.
        SendRenownCanteenUsed(merc, 9);
        got[5] = g_MvmStats[merc][MvmStat_CanteensUsed];
        got[6] = g_MvmStats[merc][MvmStat_CanteensShared];
        // A bot of the team stands apart and adds nothing to the merc.
        SendRenownCanteenUsed(robot, 1);
        got[7] = GetRenownCanteenTestCount(key, true, 0, RenownCanteen_Crits, false);
        got[8] = GetRenownCanteenTestCount(key, false, 3, RenownCanteen_Crits, false);
        got[9] = g_MvmStats[merc][MvmStat_CanteensUsed];
        // Another merc is another row; a merc who comes back has the old one.
        AddRenownCanteen(RENOWN_CANTEEN_TEST_RUN, "76561190000000002", false, 3, RenownCanteen_Crits, false);
        got[10] = GetRenownCanteenTestCount(key, false, 3, RenownCanteen_Crits, false);
        AddRenownCanteen(RENOWN_CANTEEN_TEST_RUN, "76561190000000002", false, 3, RenownCanteen_Crits, false);
        got[11] = GetRenownCanteenTestCount("76561190000000002", false, 3, RenownCanteen_Crits, false);
        // The next run lets go of this one.
        strcopy(g_RunId, sizeof(g_RunId), "renown-test-canteens-next");
        g_Wave = 1;
        SendRenownCanteenUsed(merc, 1);
        got[12] = GetRenownCanteenTestCount(key, false, 1, RenownCanteen_Crits, false);
        got[13] = g_RenownCanteenRows.Length;
        ResetRenownMvmStats(merc);
    }
    delete g_RenownCanteenRows;
    g_RenownCanteenRows = savedRows;
    g_Mode = savedMode;
    g_Wave = savedWave;
    strcopy(g_RunId, sizeof(g_RunId), savedRun);
    // Off the server at once: the Expedition suites count who stands on RED.
    DropRenownExpTestMerc(merc);
    DropRenownExpTestMerc(robot);

    AssertTrue("a merc and a bot stand", ready);
    AssertEq("two Crits in the first wave", got[0], 2);
    AssertEq("one UberCharge in wave 3", got[1], 1);
    AssertEq("one use is shared once", got[2], 1);
    AssertEq("a share that came before its use", got[3], 1);
    AssertEq("a share without a use has no kind", got[4], 0);
    AssertEq("the total has every canteen", got[5], 6);
    AssertEq("the total has every share", got[6], 3);
    AssertEq("a bot's canteen is the bots'", got[7], 1);
    AssertEq("and not the merc's", got[8], 0);
    AssertEq("nor in the merc's total", got[9], 6);
    AssertEq("another merc's canteen is not the merc's", got[10], 0);
    AssertEq("a merc who comes back goes on", got[11], 2);
    AssertEq("the old run is let go", got[12], -1);
    AssertEq("only the new run is kept", got[13], 1);
}

#if defined _ripext_included_
int ReadRenownCanteenTestCount(JSONObject part, const char[] name, const char[] kind)
{
    if (!part.HasKey(name))
    {
        return -1;
    }
    JSONObject kinds = view_as<JSONObject>(part.Get(name));
    int count = kinds.HasKey(kind) ? kinds.GetInt(kind) : 0;
    delete kinds;
    return count;
}

public void RenownTest_CanteensSyncPayload()
{
    ArrayList savedRows = g_RenownCanteenRows;
    bool savedTaken = g_RenownCanteenKindsTaken;
    char savedRun[sizeof(g_RunId)];
    strcopy(savedRun, sizeof(savedRun), g_RunId);
    g_RenownCanteenRows = null;
    strcopy(g_RunId, sizeof(g_RunId), RENOWN_CANTEEN_TEST_RUN);
    char key[] = "76561190000000001";
    int got[10];

    // A run without a canteen still says that it counts them.
    JSONObject empty = new JSONObject();
    FillRenownRunCanteens(RENOWN_CANTEEN_TEST_RUN, key, empty);
    bool isSaid = empty.HasKey("canteens");
    delete empty;

    AddRenownCanteen(RENOWN_CANTEEN_TEST_RUN, key, false, 1, RenownCanteen_Crits, false);
    AddRenownCanteen(RENOWN_CANTEEN_TEST_RUN, key, false, 2, RenownCanteen_Crits, false);
    AddRenownCanteen(RENOWN_CANTEEN_TEST_RUN, key, false, 2, RenownCanteen_Crits, true);
    AddRenownCanteen(RENOWN_CANTEEN_TEST_RUN, key, true, 0, RenownCanteen_Ammo, false);
    AddRenownCanteen(RENOWN_CANTEEN_TEST_RUN, "76561190000000002", false, 1, RenownCanteen_Uber, false);
    JSONObject run = new JSONObject();
    FillRenownRunCanteens(RENOWN_CANTEEN_TEST_RUN, key, run);
    JSONObject canteens = view_as<JSONObject>(run.Get("canteens"));
    got[0] = ReadRenownCanteenTestCount(canteens, "used", "crits");
    got[1] = ReadRenownCanteenTestCount(canteens, "shared", "crits");
    got[2] = ReadRenownCanteenTestCount(canteens, "used", "uber");
    got[3] = ReadRenownCanteenTestCount(canteens, "used", "ammo");
    JSONObject bots = view_as<JSONObject>(canteens.Get("bots"));
    got[4] = ReadRenownCanteenTestCount(bots, "used", "ammo");
    delete bots;
    JSONArray waves = view_as<JSONArray>(canteens.Get("waves"));
    got[5] = waves.Length;
    JSONObject wave = view_as<JSONObject>(waves.Get(1));
    got[6] = wave.GetInt("wave");
    got[7] = ReadRenownCanteenTestCount(wave, "used", "crits");
    delete wave;
    delete waves;
    delete canteens;
    delete run;

    // A run longer than a report: the last waves, and every canteen in the
    // totals.
    for (int late = 3; late <= RENOWN_MAX_WAVE_RECORDS + 2; late++)
    {
        AddRenownCanteen(RENOWN_CANTEEN_TEST_RUN, key, false, late, RenownCanteen_Recall, false);
    }
    run = new JSONObject();
    FillRenownRunCanteens(RENOWN_CANTEEN_TEST_RUN, key, run);
    canteens = view_as<JSONObject>(run.Get("canteens"));
    got[8] = ReadRenownCanteenTestCount(canteens, "used", "crits");
    waves = view_as<JSONArray>(canteens.Get("waves"));
    got[9] = waves.Length;
    delete waves;
    delete canteens;
    delete run;

    // An API that has not said it takes the kinds gets none.
    g_RenownCanteenKindsTaken = true;
    ForgetRenownCanteenKindsTaken();
    bool isForgotten = !g_RenownCanteenKindsTaken;
    JSONObject older = new JSONObject();
    AddRenownRunCanteens(1, older);
    bool isHeldBack = !older.HasKey("canteens");
    delete older;

    delete g_RenownCanteenRows;
    g_RenownCanteenRows = savedRows;
    g_RenownCanteenKindsTaken = savedTaken;
    strcopy(g_RunId, sizeof(g_RunId), savedRun);

    AssertTrue("a run without canteens says so", isSaid);
    AssertEq("Crits used in the run", got[0], 2);
    AssertEq("Crits shared in the run", got[1], 1);
    AssertEq("another merc's UberCharge is not in it", got[2], 0);
    AssertEq("nor the bots' ammo", got[3], 0);
    AssertEq("the bots have their own", got[4], 1);
    AssertEq("one entry per wave with a canteen", got[5], 2);
    AssertEq("in the order of the waves", got[6], 2);
    AssertEq("a wave has its own count", got[7], 1);
    AssertEq("a long run keeps its totals", got[8], 2);
    AssertEq("and sends its last waves", got[9], RENOWN_MAX_WAVE_RECORDS);
    AssertTrue("a failed sync forgets what the API takes", isForgotten);
    AssertTrue("an older API gets no kinds", isHeldBack);
}
#endif
