#if defined _RENOWN_CONTRACTS_SAVED_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_CONTRACTS_SAVED_TESTS_INCLUDED

// Self-tests for contracts_saved.inc (#140): every contract counts for every
// merc, a save writes only the contracts that changed, counts come back from
// SQLite after a map change or a restart, and they follow their contract when
// the list changes. The cost suite prints the numbers for a full server.
// They use the last player slot, which TF2 never gives a client, and steam ids
// no merc can have; their rows are deleted again.

#define RENOWN_SAVE_TEST_ID "renown-test-saves"
#define RENOWN_SAVE_TEST_MERCS 32

void RunRenownContractStoreTests()
{
    // Defined in contracts_share_tests.inc.
    RunRenownTestSuite("contract counts carry across servers", RenownTest_ContractShare);
    RunRenownTestSuite("contract saves write only what changed", RenownTest_ContractSaves);
    RunRenownTestSuite("contract save and list costs", RenownTest_ContractSaveCost);
}

static void ClearRenownSaveTestRows()
{
    SQL_FastQuery(g_Database, "DELETE FROM contract_progress WHERE steam_id LIKE 'renown-test-%' OR steam_id LIKE 'renown-bench-%';");
    SQL_FastQuery(g_Database, "DROP TABLE IF EXISTS contract_definitions_bench;");
}

static void EmptyRenownSaveTestSlot(int client)
{
    for (int contract = 0; contract < RENOWN_MAX_CONTRACTS; contract++)
    {
        g_ContractProgress[client][contract] = 0;
        g_ContractPeriod[client][contract] = 0;
        g_ContractCompleted[client][contract] = false;
        g_ContractShareBase[client][contract] = 0;
        g_LiveBaseContract[client][contract] = 0;
    }
    ForgetRenownContractSaves(client);
}

// One save of the contract rows, in its own transaction as SavePlayerState
// does. Returns the rows written.
static int SaveRenownTestRows(int client, const char[] steamId)
{
    SQL_FastQuery(g_Database, "BEGIN;");
    int written = WriteRenownContractRows(client, steamId);
    SQL_FastQuery(g_Database, "COMMIT;");
    return written;
}

// The stored count of a contract, or -1 when it has no row.
static int ReadRenownTestRow(const char[] steamId, int contract)
{
    char escapedId[RENOWN_CONTRACT_ID_LENGTH * 2 + 1], query[512];
    SQL_EscapeString(g_Database, g_ContractIds[contract], escapedId, sizeof(escapedId));
    FormatEx(query, sizeof(query), "SELECT progress FROM contract_progress WHERE steam_id = '%s' AND contract_id = '%s';", steamId, escapedId);
    DBResultSet result = SQL_Query(g_Database, query);
    int progress = -1;
    if (result != null)
    {
        if (SQL_FetchRow(result))
        {
            progress = SQL_FetchInt(result, 0);
        }
        delete result;
    }
    return progress;
}

public void RenownTest_ContractSaves()
{
    AssertTrue("a database", g_Database != null);
    AssertTrue("contracts loaded", g_ContractCount >= 3 && g_ContractCount < RENOWN_MAX_CONTRACTS);
    int client = MAXPLAYERS;
    int first = 0, second = 1, last = g_ContractCount - 1;
    ClearRenownSaveTestRows();
    EmptyRenownSaveTestSlot(client);

    AssertEq("a new merc writes no rows", SaveRenownTestRows(client, RENOWN_SAVE_TEST_ID), 0);
    g_ContractProgress[client][first] = 3;
    AssertEq("one count, one row", SaveRenownTestRows(client, RENOWN_SAVE_TEST_ID), 1);
    AssertEq("the row holds the count", ReadRenownTestRow(RENOWN_SAVE_TEST_ID, first), 3);
    AssertEq("nothing changed, nothing written", SaveRenownTestRows(client, RENOWN_SAVE_TEST_ID), 0);
    g_ContractProgress[client][first] = 4;
    g_ContractProgress[client][second] = 1;
    AssertEq("two counts, two rows", SaveRenownTestRows(client, RENOWN_SAVE_TEST_ID), 2);
    AssertEq("the second row holds its count", ReadRenownTestRow(RENOWN_SAVE_TEST_ID, second), 1);
    AssertEq("a contract with no count has no row", ReadRenownTestRow(RENOWN_SAVE_TEST_ID, last), -1);
    DoubtRenownContractSaves(client);
    AssertEq("after a failed commit every row is written", SaveRenownTestRows(client, RENOWN_SAVE_TEST_ID), g_ContractCount);
    AssertEq("then nothing again", SaveRenownTestRows(client, RENOWN_SAVE_TEST_ID), 0);

    // A map change and a restart both start from empty memory and read the
    // store, as here.
    EmptyRenownSaveTestSlot(client);
    LoadRenownContractRows(client, RENOWN_SAVE_TEST_ID);
    AssertEq("the first count comes back", g_ContractProgress[client][first], 4);
    AssertEq("the second count comes back", g_ContractProgress[client][second], 1);
    AssertEq("an empty contract stays empty", g_ContractProgress[client][last], 0);
    AssertEq("loading writes nothing", SaveRenownTestRows(client, RENOWN_SAVE_TEST_ID), 0);

    // A contract added at the top of the list moves every other one down.
    int moves[RENOWN_MAX_CONTRACTS];
    for (int contract = 0; contract < g_ContractCount; contract++)
    {
        moves[contract] = contract + 1;
    }
    MoveRenownClientContracts(client, moves, g_ContractCount);
    AssertEq("the count moved with its contract", g_ContractProgress[client][first + 1], 4);
    AssertEq("the new contract starts empty", g_ContractProgress[client][0], 0);
    AssertFalse("a moved count stays saved", IsRenownContractUnsaved(client, first + 1));
    // And it leaves again: the counts go back where they were.
    for (int contract = 0; contract <= g_ContractCount; contract++)
    {
        moves[contract] = contract - 1;
    }
    MoveRenownClientContracts(client, moves, g_ContractCount + 1);
    AssertEq("the first count is back", g_ContractProgress[client][first], 4);
    AssertEq("the second count is back", g_ContractProgress[client][second], 1);

    // The first contract comes back to the list while the merc plays: its
    // stored count is read, the others keep the count they have now.
    moves[first] = -1;
    for (int contract = 1; contract < g_ContractCount; contract++)
    {
        moves[contract] = contract;
    }
    g_ContractProgress[client][second] = 2;
    MoveRenownClientContracts(client, moves, g_ContractCount);
    MarkRenownJoinedContracts(moves, g_ContractCount);
    AssertEq("a contract that left has no count in memory", g_ContractProgress[client][first], 0);
    LoadRenownContractRows(client, RENOWN_SAVE_TEST_ID, true);
    AssertEq("back on the list, its stored count is back", g_ContractProgress[client][first], 4);
    AssertEq("the others keep their count", g_ContractProgress[client][second], 2);
    AssertEq("only the changed one is written", SaveRenownTestRows(client, RENOWN_SAVE_TEST_ID), 1);

    ClearRenownSaveTestRows();
    EmptyRenownSaveTestSlot(client);
}

static float TimeRenownTestSaves(int client, int bump, int &written)
{
    char steamId[32];
    written = 0;
    float started = GetEngineTime();
    for (int merc = 1; merc <= RENOWN_SAVE_TEST_MERCS; merc++)
    {
        FormatEx(steamId, sizeof(steamId), "renown-bench-%d", merc);
        if (bump == -1)
        {
            DoubtRenownContractSaves(client);
        }
        else if (bump > 0)
        {
            g_ContractProgress[client][0] += bump;
            g_ContractProgress[client][1] += bump;
        }
        written += SaveRenownTestRows(client, steamId);
    }
    return (GetEngineTime() - started) * 1000.0;
}

static float TimeRenownTestDefinitions(bool oneTransaction)
{
    char escapedId[RENOWN_CONTRACT_ID_LENGTH * 2 + 1], query[512];
    SQL_FastQuery(g_Database, "DELETE FROM contract_definitions_bench;");
    float started = GetEngineTime();
    if (oneTransaction)
    {
        SQL_FastQuery(g_Database, "BEGIN;");
    }
    for (int contract = 0; contract < g_ContractCount; contract++)
    {
        SQL_EscapeString(g_Database, g_ContractIds[contract], escapedId, sizeof(escapedId));
        FormatEx(query, sizeof(query), "INSERT INTO contract_definitions_bench SELECT * FROM contract_definitions WHERE id = '%s';", escapedId);
        SQL_FastQuery(g_Database, query);
    }
    if (oneTransaction)
    {
        SQL_FastQuery(g_Database, "COMMIT;");
    }
    return (GetEngineTime() - started) * 1000.0;
}

// The costs before and after #140 for a full server, printed for the log.
// Only the row counts are checked: times depend on the machine.
public void RenownTest_ContractSaveCost()
{
    AssertTrue("a database", g_Database != null);
    AssertTrue("contracts loaded", g_ContractCount >= 2);
    int client = MAXPLAYERS;
    ClearRenownSaveTestRows();
    EmptyRenownSaveTestSlot(client);
    for (int contract = 0; contract < g_ContractCount; contract++)
    {
        EnsureContractPeriod(client, contract);
        g_ContractProgress[client][contract] = contract % 7 + 1;
    }

    int everyRows, changedRows, idleRows;
    float every = TimeRenownTestSaves(client, -1, everyRows);
    float changed = TimeRenownTestSaves(client, 1, changedRows);
    float idle = TimeRenownTestSaves(client, 0, idleRows);
    AssertEq("before: every row of every merc", everyRows, RENOWN_SAVE_TEST_MERCS * g_ContractCount);
    AssertEq("now: two rows per merc", changedRows, RENOWN_SAVE_TEST_MERCS * 2);
    AssertEq("now: no rows when nothing changed", idleRows, 0);
    PrintToServer("%s BENCH saves of %d mercs x %d contracts: every row (before) %.1f ms, two changed rows each (now) %.1f ms, nothing changed (now) %.1f ms", RENOWN_TEST_TAG, RENOWN_SAVE_TEST_MERCS, g_ContractCount, every, changed, idle);

    SQL_FastQuery(g_Database, "CREATE TABLE contract_definitions_bench AS SELECT * FROM contract_definitions WHERE 0;");
    float perRow = TimeRenownTestDefinitions(false);
    float batched = TimeRenownTestDefinitions(true);
    float started = GetEngineTime();
    LoadContracts();
    RegisterContractEventHooks();
    float reload = (GetEngineTime() - started) * 1000.0;
    PrintToServer("%s BENCH contract list of %d: write with a commit per row (before) %.1f ms, in one transaction (now, on a change) %.1f ms, reload and hooks %.1f ms; an unchanged list is skipped", RENOWN_TEST_TAG, g_ContractCount, perRow, batched, reload);

    ClearRenownSaveTestRows();
    EmptyRenownSaveTestSlot(client);
}
