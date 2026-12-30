#if defined _RENOWN_CONTRACTS_DONE_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_CONTRACTS_DONE_TESTS_INCLUDED

// Self-tests for contracts_done.inc (#477) and for looping contracts (#479,
// #481). The contract is made up and sits past the loaded list; the rows and
// counts it leaves are cleared again.
// Included from contracts_saved_tests.inc.

#define RENOWN_OWED_TEST_ID "renown-test-owed"
#define RENOWN_OWED_TEST_GOAL 5

// Puts the made-up contract at the end of the list and returns its index, or
// -1 when the list is full.
static int AddRenownDoneTestContract(const char[] cadence, int target)
{
    int contract = g_ContractCount;
    if (contract >= RENOWN_MAX_CONTRACTS)
    {
        return -1;
    }
    strcopy(g_ContractIds[contract], sizeof(g_ContractIds[]), "renown-done-test");
    strcopy(g_ContractDisplayNames[contract], sizeof(g_ContractDisplayNames[]), "Renown done test");
    strcopy(g_ContractCadence[contract], sizeof(g_ContractCadence[]), cadence);
    strcopy(g_ContractMode[contract], sizeof(g_ContractMode[]), "any");
    strcopy(g_ContractMap[contract], sizeof(g_ContractMap[]), "any");
    strcopy(g_ContractEvent[contract], sizeof(g_ContractEvent[]), "renown_team_objective");
    g_ContractRewardCosmetic[contract][0] = '\0';
    for (int filter = 0; filter < RENOWN_MAX_CONTRACT_FILTERS; filter++)
    {
        g_ContractFilterFields[contract][filter][0] = '\0';
        g_ContractFilterValues[contract][filter][0] = '\0';
    }
    strcopy(g_ContractFilterFields[contract][0], sizeof(g_ContractFilterFields[][]), "objective");
    strcopy(g_ContractFilterValues[contract][0], sizeof(g_ContractFilterValues[][]), "renown-done-test");
    g_ContractTarget[contract] = target;
    g_ContractPoints[contract] = 1;
    g_ContractParent[contract] = RENOWN_CONTRACT_NO_PARENT;
    g_ContractCount = contract + 1;
    BuildContractIndex();
    return contract;
}

static void RemoveRenownDoneTestContract(int contract)
{
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        g_ContractProgress[client][contract] = 0;
        g_ContractPeriod[client][contract] = 0;
        g_ContractCompleted[client][contract] = false;
        g_ContractShareBase[client][contract] = 0;
        g_ContractOwedPeriod[client][contract] = 0;
        g_ContractOwedSent[client][contract] = 0;
    }
    g_ContractIds[contract][0] = '\0';
    g_ContractCount = contract;
    BuildContractIndex();
}

static void EmptyRenownOwedTestSlot(int client)
{
    for (int contract = 0; contract < RENOWN_MAX_CONTRACTS; contract++)
    {
        g_ContractProgress[client][contract] = 0;
        g_ContractPeriod[client][contract] = 0;
        g_ContractCompleted[client][contract] = false;
        g_ContractShareBase[client][contract] = 0;
    }
    ForgetRenownContractSaves(client);
}

static void ClearRenownOwedTestRows()
{
    SQL_FastQuery(g_Database, "DELETE FROM contract_progress WHERE steam_id = 'renown-test-owed';");
    SQL_FastQuery(g_Database, "DELETE FROM contract_owed WHERE steam_id = 'renown-test-owed';");
}

static void SaveRenownOwedTestRows(int client)
{
    SQL_FastQuery(g_Database, "BEGIN;");
    WriteRenownContractRows(client, RENOWN_OWED_TEST_ID);
    SQL_FastQuery(g_Database, "COMMIT;");
}

static int CountRenownOwedTestRows()
{
    DBResultSet result = SQL_Query(g_Database, "SELECT COUNT(*) FROM contract_owed WHERE steam_id = 'renown-test-owed';");
    int rows = -1;
    if (result != null)
    {
        if (SQL_FetchRow(result))
        {
            rows = SQL_FetchInt(result, 0);
        }
        delete result;
    }
    return rows;
}

// One sync of the test merc: its number goes up, and this is the period it
// reports the contract for. 0 when that is not a finished one at its goal.
static int SyncRenownOwedTest(int client, int contract)
{
    g_RenownSyncNumber[client]++;
    int progress, period;
    bool completed;
    GetRenownContractReport(client, contract, progress, completed, period);
    return completed && progress == RENOWN_OWED_TEST_GOAL ? period : 0;
}

public void RenownTest_ContractsOwed()
{
    AssertTrue("a database", g_Database != null);
    int contract = AddRenownDoneTestContract("daily", RENOWN_OWED_TEST_GOAL);
    AssertTrue("room for a test contract", contract != -1);
    int client = MAXPLAYERS;
    int savedNumber = g_RenownSyncNumber[client];
    g_RenownSyncNumber[client] = 0;
    int today = GetTime() / 86400;
    ClearRenownOwedTestRows();
    EmptyRenownOwedTestSlot(client);

    // Finished today: owed from then on, in the store too.
    int points = RENOWN_OWED_TEST_GOAL;
    int counted = CountContractPoints(client, contract, points);
    SaveRenownOwedTestRows(client);
    int rowsDone = CountRenownOwedTestRows();
    int reportToday = SyncRenownOwedTest(client, contract);
    AnswerRenownOwedContracts(client, RENOWN_OWED_TEST_ID, 0);
    int owedAfterOlder = g_ContractOwedPeriod[client][contract];

    // Midnight before any answer: the count is empty, the report is not.
    g_ContractPeriod[client][contract]--;
    g_ContractOwedPeriod[client][contract]--;
    int reportMidnight = SyncRenownOwedTest(client, contract);
    int countMidnight = g_ContractProgress[client][contract];

    // The same after a rejoin or a restart: memory starts empty.
    SQL_FastQuery(g_Database, "UPDATE contract_progress SET period_key = period_key - 1 WHERE steam_id = 'renown-test-owed';");
    SQL_FastQuery(g_Database, "UPDATE contract_owed SET period_key = period_key - 1 WHERE steam_id = 'renown-test-owed';");
    EmptyRenownOwedTestSlot(client);
    LoadRenownContractRows(client, RENOWN_OWED_TEST_ID);
    int countRejoin = g_ContractProgress[client][contract];
    int reportRejoin = SyncRenownOwedTest(client, contract);
    int sentRejoin = g_RenownSyncNumber[client];

    // Today's is finished as well: yesterday's still goes first.
    points = RENOWN_OWED_TEST_GOAL;
    CountContractPoints(client, contract, points);
    SaveRenownOwedTestRows(client);
    int rowsBoth = CountRenownOwedTestRows();
    int reportBoth = SyncRenownOwedTest(client, contract);

    // An answer to a sync from before the rejoin settles nothing.
    bool olderMore = AnswerRenownOwedContracts(client, RENOWN_OWED_TEST_ID, sentRejoin - 1);
    int rowsOlder = CountRenownOwedTestRows();
    bool firstMore = AnswerRenownOwedContracts(client, RENOWN_OWED_TEST_ID, sentRejoin);
    int rowsFirst = CountRenownOwedTestRows();
    int reportNext = SyncRenownOwedTest(client, contract);
    bool lastMore = AnswerRenownOwedContracts(client, RENOWN_OWED_TEST_ID, g_RenownSyncNumber[client]);
    int rowsLast = CountRenownOwedTestRows();
    int owedLast = g_ContractOwedPeriod[client][contract];
    SaveRenownOwedTestRows(client);
    int rowsAnswered = CountRenownOwedTestRows();

    // Two days late the API pays it no more: today's count goes again.
    g_ContractProgress[client][contract] = 1;
    g_ContractCompleted[client][contract] = false;
    g_ContractOwedPeriod[client][contract] = today - 2;
    g_ContractOwedSent[client][contract] = 0;
    int progress, period;
    bool completed;
    GetRenownContractReport(client, contract, progress, completed, period);
    int owedTooLate = g_ContractOwedPeriod[client][contract];

    // The target changed after the merc counted: the report fits the new one.
    int raised, lowered;
    bool raisedDone, loweredDone;
    g_ContractProgress[client][contract] = RENOWN_OWED_TEST_GOAL - 2;
    g_ContractCompleted[client][contract] = true;
    GetRenownContractReport(client, contract, raised, raisedDone, period);
    g_ContractProgress[client][contract] = RENOWN_OWED_TEST_GOAL + 2;
    g_ContractCompleted[client][contract] = false;
    GetRenownContractReport(client, contract, lowered, loweredDone, period);

    // The answer brings back 8 bits of the number.
    g_RenownSyncNumber[client] = 300;
    int answeredNow = GetRenownAnsweredSync(client, ((300 & 0xFF) << 23) | 7);
    int answeredBefore = GetRenownAnsweredSync(client, ((250 & 0xFF) << 23) | (3 << 16) | 7);

    ClearRenownOwedTestRows();
    EmptyRenownOwedTestSlot(client);
    RemoveRenownDoneTestContract(contract);
    g_RenownSyncNumber[client] = savedNumber;

    AssertEq("the contract is finished", counted, RENOWN_POINTS_DONE);
    AssertEq("it is in the store until answered", rowsDone, 1);
    AssertEq("reported for today", reportToday, today);
    AssertEq("an answer to an earlier sync settles nothing", owedAfterOlder, today);
    AssertEq("after midnight still reported, for its own day", reportMidnight, today - 1);
    AssertEq("while the new day starts empty", countMidnight, 0);
    AssertEq("a rejoin starts the new day empty", countRejoin, 0);
    AssertEq("a rejoin still reports yesterday's", reportRejoin, today - 1);
    AssertEq("both days are in the store", rowsBoth, 2);
    AssertEq("yesterday's goes first", reportBoth, today - 1);
    AssertFalse("an old answer brings nothing on", olderMore);
    AssertEq("an old answer keeps both", rowsOlder, 2);
    AssertTrue("answered: today's waits for the next sync", firstMore);
    AssertEq("yesterday's row is gone", rowsFirst, 1);
    AssertEq("then today's is reported", reportNext, today);
    AssertFalse("nothing waits after it", lastMore);
    AssertEq("no row is left", rowsLast, 0);
    AssertEq("nothing is owed", owedLast, 0);
    AssertEq("a later save brings no row back", rowsAnswered, 0);
    AssertEq("too late: today's period", period, today);
    AssertEq("too late: today's count", progress, 1);
    AssertFalse("too late: not done", completed);
    AssertEq("too late: owed no more", owedTooLate, 0);
    AssertTrue("target raised: still done", raisedDone);
    AssertEq("target raised: reported at the target", raised, RENOWN_OWED_TEST_GOAL);
    AssertFalse("target lowered: not done", loweredDone);
    AssertEq("target lowered: reported just below it", lowered, RENOWN_OWED_TEST_GOAL - 1);
    AssertEq("the number of this sync", answeredNow, 300);
    AssertEq("the number of an earlier one", answeredBefore, 250);
}

// "Stop 3 bomb carriers" counts a carrier that is still on its way, once, and
// only in the contract's own mission.
public void RenownTest_ContractBombCarrier()
{
    int contract = AddRenownDoneTestContract("loop", 3);
    AssertTrue("room for a test contract", contract != -1);
    strcopy(g_ContractEvent[contract], sizeof(g_ContractEvent[]), "mvm_kill_robot_delivering_bomb");
    g_ContractFilterFields[contract][0][0] = '\0';
    g_ContractFilterValues[contract][0][0] = '\0';
    strcopy(g_ContractMission[contract], sizeof(g_ContractMission[]), "any");
    BuildContractIndex();
    int merc = CreateRenownExpTestMerc("Carrier 1");
    int robot = CreateRenownExpTestMerc("Carrier 2");
    Event death = CreateEvent("player_death", true);
    bool ready = merc > 0 && robot > 0 && death != null;
    int carrier = -1, plain = -1, elsewhere = -1;
    if (ready)
    {
        g_MvmBombCarrier[robot] = true;
        CountRenownMvmRobotKill(merc, robot, death);
        carrier = g_ContractProgress[merc][contract];
        CountRenownMvmRobotKill(merc, robot, death);
        plain = g_ContractProgress[merc][contract];
        strcopy(g_ContractMission[contract], sizeof(g_ContractMission[]), "renown_no_such_mission");
        g_MvmBombCarrier[robot] = true;
        CountRenownMvmRobotKill(merc, robot, death);
        elsewhere = g_ContractProgress[merc][contract];
    }
    if (death != null)
    {
        death.Cancel();
    }
    DropRenownExpTestMerc(merc);
    DropRenownExpTestMerc(robot);
    g_ContractMission[contract][0] = '\0';
    RemoveRenownDoneTestContract(contract);

    AssertTrue("two stand-ins and the event", ready);
    AssertEq("a carrier counts", carrier, 1);
    AssertEq("a robot without the bomb does not", plain, 1);
    AssertEq("nor a carrier in another mission", elsewhere, 1);
}

// Two stand-in mercs on one looping contract: the one who finished it starts
// over, the other keeps their count, for a team objective and for any other
// event.
public void RenownTest_LoopContracts()
{
    int contract = AddRenownDoneTestContract("loop", 3);
    AssertTrue("room for a test contract", contract != -1);
    int first = CreateRenownExpTestMerc("Loop 1");
    int second = CreateRenownExpTestMerc("Loop 2");
    bool joined = first > 0 && second > 0;
    int teamFirst = -1, teamSecond = -1, eventFirst = -1, finished = -1;
    bool teamDone = true;
    if (joined)
    {
        g_ContractProgress[first][contract] = 3;
        g_ContractCompleted[first][contract] = true;
        g_ContractProgress[second][contract] = 1;
        AdvanceTeamObjectiveContracts("renown-done-test", 1);
        teamFirst = g_ContractProgress[first][contract];
        teamDone = g_ContractCompleted[first][contract];
        teamSecond = g_ContractProgress[second][contract];

        // As any event of the game counts.
        g_ContractProgress[first][contract] = 3;
        g_ContractCompleted[first][contract] = true;
        ApplyContractProgress(first, contract, 2);
        eventFirst = g_ContractProgress[first][contract];
        ApplyContractProgress(first, contract, 1);
        finished = g_ContractCompleted[first][contract] ? g_ContractProgress[first][contract] : -1;
    }
    DropRenownExpTestMerc(first);
    DropRenownExpTestMerc(second);
    RemoveRenownDoneTestContract(contract);

    AssertTrue("two stand-in mercs", joined);
    AssertEq("the merc who finished starts over at 1", teamFirst, 1);
    AssertFalse("and is not done", teamDone);
    AssertEq("the other merc keeps their count", teamSecond, 2);
    AssertEq("another event starts it over too", eventFirst, 2);
    AssertEq("and it can be finished again", finished, 3);
}
