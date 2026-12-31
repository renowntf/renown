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
    RunRenownTestSuite("the team contract message", RenownTest_TeamContractMessage);
    RunRenownTestSuite("every contract counts from the start", RenownTest_ContractsAllCount);
    RunRenownTestSuite("contract saves write only what changed", RenownTest_ContractSaves);
    RunRenownTestSuite("contract save and list costs", RenownTest_ContractSaveCost);
    // Defined in contracts_done_tests.inc.
    RunRenownTestSuite("finished contracts wait for the API", RenownTest_ContractsOwed);
    RunRenownTestSuite("looping contracts start over per merc", RenownTest_LoopContracts);
    RunRenownTestSuite("a lowered contract goal", RenownTest_ContractGoalLowered);
    RunRenownTestSuite("a bomb carrier counts for contracts", RenownTest_ContractBombCarrier);
    RunRenownTestSuite("a sapper is no building", RenownTest_ContractSapper);
    RunRenownTestSuite("a merc's own death is no robot destroyed", RenownTest_ContractOwnDeath);
    // Defined in sync_day_end.inc.
    RunRenownTestSuite("the last sync of the UTC day", RenownTest_SyncDayEnd);
}

// How many contracts of a seed file are on the list, and how many it has.
static int CountRenownSeedContracts(const char[] file, int &total)
{
    char path[PLATFORM_MAX_PATH], id[RENOWN_CONTRACT_ID_LENGTH];
    BuildPath(Path_SM, path, sizeof(path), "configs/%s", file);
    KeyValues config = new KeyValues("RenownContracts");
    int found = 0;
    total = 0;
    if (config.ImportFromFile(path) && config.GotoFirstSubKey())
    {
        do
        {
            config.GetSectionName(id, sizeof(id));
            total++;
            if (FindContractIndex(id) != -1)
            {
                found++;
            }
        }
        while (config.GotoNextKey());
    }
    delete config;
    return found;
}

// How many contracts an event finds, through its name or a pattern.
static int CountRenownReachableContracts()
{
    int reachable = 0;
    for (int contract = 0; contract < g_ContractCount; contract++)
    {
        int slot = g_ContractEventSlot[contract];
        bool listed = false;
        if (slot != -1)
        {
            for (int at = g_EventSlotStart[slot]; at < g_EventSlotStart[slot + 1] && !listed; at++)
            {
                listed = g_EventContracts[at] == contract;
            }
        }
        for (int at = 0; at < g_PatternEventContractCount && !listed; at++)
        {
            listed = g_PatternEventContracts[at] == contract;
        }
        if (listed)
        {
            reachable++;
        }
    }
    return reachable;
}

// A fresh server counts every contract it has, with no step that turns one
// on. The list is emptied as on a new server, loaded from the seed files,
// checked, and put back as it was.
public void RenownTest_ContractsAllCount()
{
    AssertTrue("a database", g_Database != null);
    int before = g_ContractCount;
    AssertEq("an event finds every contract of the list now", CountRenownReachableContracts(), before);
    SQL_FastQuery(g_Database, "DROP TABLE IF EXISTS contract_definitions_fresh;");
    AssertTrue("the list is kept aside", SQL_FastQuery(g_Database, "CREATE TABLE contract_definitions_fresh AS SELECT * FROM contract_definitions;"));
    SQL_FastQuery(g_Database, "DELETE FROM contract_definitions;");
    LoadContracts();
    RegisterContractEventHooks();
    int fresh = g_ContractCount;
    int total, mvmTotal;
    int found = CountRenownSeedContracts("renown_contracts.seed.cfg", total);
    int mvmFound = CountRenownSeedContracts("renown_mvm_contracts.seed.cfg", mvmTotal);
    int reachable = CountRenownReachableContracts();
    AssertTrue("the seed file has contracts", total > 0);
    AssertEq("a fresh server has every seed contract", found, total);
    AssertTrue("the mission seed file has contracts", mvmTotal > 0);
    AssertEq("a fresh server has every mission and mastery contract", mvmFound, mvmTotal);
    AssertEq("an event finds every contract of a fresh server", reachable, fresh);

    SQL_FastQuery(g_Database, "DELETE FROM contract_definitions;");
    SQL_FastQuery(g_Database, "INSERT INTO contract_definitions SELECT * FROM contract_definitions_fresh;");
    SQL_FastQuery(g_Database, "DROP TABLE IF EXISTS contract_definitions_fresh;");
    LoadContracts();
    RegisterContractEventHooks();
    AssertEq("the list is back", g_ContractCount, before);
    PrintToServer("%s BENCH a fresh server counts %d of its %d contracts (%d of %d seed, %d of %d missions and masteries) with no enable step", RENOWN_TEST_TAG, reachable, fresh, found, total, mvmFound, mvmTotal);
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
    AssertEq("and is not progress of this run", g_LiveBaseContract[client][first], 4);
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

#include "renown/contracts_done_tests.inc"
