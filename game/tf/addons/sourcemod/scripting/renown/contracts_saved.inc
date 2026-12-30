#if defined _RENOWN_CONTRACTS_SAVED_INCLUDED
    #endinput
#endif
#define _RENOWN_CONTRACTS_SAVED_INCLUDED

// Contract progress in SQLite, cheap enough to count every contract for every
// merc from the start (#140). Each merc's rows are kept here as the store last
// held them, so a save writes only the contracts whose count changed; a save
// used to write every contract, 436 rows per merc, about every two minutes.
// Included from live.inc, after the last of the arrays it moves.

// A saved count no contract can have: every row is written on the next save.
#define RENOWN_CONTRACT_SAVED_UNKNOWN -1

int g_ContractSavedProgress[MAXPLAYERS + 1][RENOWN_MAX_CONTRACTS];
int g_ContractSavedPeriod[MAXPLAYERS + 1][RENOWN_MAX_CONTRACTS];
bool g_ContractSavedCompleted[MAXPLAYERS + 1][RENOWN_MAX_CONTRACTS];

// The list order before a reload, and where each old contract went.
static char s_ContractOrder[RENOWN_MAX_CONTRACTS][RENOWN_CONTRACT_ID_LENGTH];
static int s_ContractOrderCount;
static int s_ContractMoves[RENOWN_MAX_CONTRACTS];
// The contracts that joined the list with this reload.
static bool s_ContractJoined[RENOWN_MAX_CONTRACTS];

// One merc's arrays while they move.
static int s_MoveProgress[RENOWN_MAX_CONTRACTS];
static int s_MovePeriod[RENOWN_MAX_CONTRACTS];
static bool s_MoveCompleted[RENOWN_MAX_CONTRACTS];
static int s_MoveShareBase[RENOWN_MAX_CONTRACTS];
static int s_MoveLiveBase[RENOWN_MAX_CONTRACTS];
static int s_MoveSavedProgress[RENOWN_MAX_CONTRACTS];
static int s_MoveSavedPeriod[RENOWN_MAX_CONTRACTS];
static bool s_MoveSavedCompleted[RENOWN_MAX_CONTRACTS];
static int s_MoveOwedPeriod[RENOWN_MAX_CONTRACTS];
static int s_MoveOwedSent[RENOWN_MAX_CONTRACTS];

// The store holds nothing for this merc yet: a contract with no count needs
// no row.
void ForgetRenownContractSaves(int client)
{
    for (int contract = 0; contract < RENOWN_MAX_CONTRACTS; contract++)
    {
        g_ContractSavedProgress[client][contract] = 0;
        g_ContractSavedPeriod[client][contract] = 0;
        g_ContractSavedCompleted[client][contract] = false;
    }
    ForgetRenownOwedContracts(client);
}

// What the store holds is not known, as after a failed commit.
void DoubtRenownContractSaves(int client)
{
    for (int contract = 0; contract < RENOWN_MAX_CONTRACTS; contract++)
    {
        g_ContractSavedProgress[client][contract] = RENOWN_CONTRACT_SAVED_UNKNOWN;
    }
}

void MarkRenownContractSaved(int client, int contract)
{
    g_ContractSavedProgress[client][contract] = g_ContractProgress[client][contract];
    g_ContractSavedPeriod[client][contract] = g_ContractPeriod[client][contract];
    g_ContractSavedCompleted[client][contract] = g_ContractCompleted[client][contract];
}

// A row is written when its count or completion changed. A new period alone
// writes nothing while the count is empty: an empty row from another period
// and no row at all load the same.
bool IsRenownContractUnsaved(int client, int contract)
{
    int progress = g_ContractProgress[client][contract];
    bool completed = g_ContractCompleted[client][contract];
    if (g_ContractSavedProgress[client][contract] != progress || g_ContractSavedCompleted[client][contract] != completed)
    {
        return true;
    }
    return g_ContractSavedPeriod[client][contract] != g_ContractPeriod[client][contract] && (progress > 0 || completed);
}

// A merc's contract rows, the same way on joining, after a map change and
// after a restart: memory starts empty each time, the store keeps the counts.
// "joinedOnly" reads only the contracts that joined the list with a reload.
void LoadRenownContractRows(int client, const char[] escapedSteamId, bool joinedOnly = false)
{
    if (!joinedOnly)
    {
        ForgetRenownContractSaves(client);
    }
    if (g_Database == null)
    {
        return;
    }
    // Finished ones the API has not answered for (contracts_done.inc).
    LoadRenownOwedContracts(client, escapedSteamId);
    char query[256];
    FormatEx(query, sizeof(query), "SELECT contract_id, period_key, progress, completed FROM contract_progress WHERE steam_id = '%s';", escapedSteamId);
    DBResultSet result = SQL_Query(g_Database, query);
    if (result == null)
    {
        return;
    }
    while (SQL_FetchRow(result))
    {
        char id[RENOWN_CONTRACT_ID_LENGTH];
        SQL_FetchString(result, 0, id, sizeof(id));
        int contract = FindContractIndex(id);
        if (joinedOnly && contract != -1 && !s_ContractJoined[contract])
        {
            continue;
        }
        // Before the API names the season, season progress loads as stored;
        // the season check runs once the season is known.
        if (contract != -1 && (SQL_FetchInt(result, 1) == GetContractPeriod(contract) || IsSeasonPeriodPending(contract)))
        {
            g_ContractPeriod[client][contract] = SQL_FetchInt(result, 1);
            g_ContractProgress[client][contract] = SQL_FetchInt(result, 2);
            g_ContractShareBase[client][contract] = g_ContractProgress[client][contract];
            g_ContractCompleted[client][contract] = SQL_FetchInt(result, 3) == 1;
            MarkRenownContractSaved(client, contract);
            if (joinedOnly)
            {
                // Counts from before are no progress of this run (live.inc).
                g_LiveBaseContract[client][contract] = g_ContractProgress[client][contract];
            }
        }
    }
    delete result;
}

// Writes the merc's changed contract rows inside the caller's transaction and
// returns how many. The period a count was earned in is the current one,
// except for season counts kept as stored until the season is known.
int WriteRenownContractRows(int client, const char[] escapedSteamId)
{
    char escapedId[RENOWN_CONTRACT_ID_LENGTH * 2 + 1], query[512];
    int written = 0;
    for (int contract = 0; contract < g_ContractCount; contract++)
    {
        EnsureContractPeriod(client, contract);
        if (!IsRenownContractUnsaved(client, contract))
        {
            continue;
        }
        SQL_EscapeString(g_Database, g_ContractIds[contract], escapedId, sizeof(escapedId));
        FormatEx(query, sizeof(query), "INSERT OR REPLACE INTO contract_progress (steam_id, contract_id, period_key, progress, completed, updated_at) VALUES ('%s', '%s', %d, %d, %d, strftime('%%s','now'));", escapedSteamId, escapedId, g_ContractPeriod[client][contract], g_ContractProgress[client][contract], g_ContractCompleted[client][contract] ? 1 : 0);
        if (SQL_FastQuery(g_Database, query))
        {
            MarkRenownContractSaved(client, contract);
            StoreRenownOwedContract(client, contract, escapedSteamId, escapedId);
            written++;
        }
    }
    return written;
}

// Before the contract list reloads: its order now. Counts not saved yet are
// saved first, so a contract that leaves the list keeps them.
void RememberRenownContractOrder()
{
    for (int client = 1; client <= MaxClients && g_ContractCount > 0; client++)
    {
        if (g_StateLoaded[client])
        {
            SavePlayerState(client);
        }
    }
    s_ContractOrderCount = g_ContractCount;
    for (int contract = 0; contract < g_ContractCount; contract++)
    {
        strcopy(s_ContractOrder[contract], sizeof(s_ContractOrder[]), g_ContractIds[contract]);
    }
}

// After it reloads: each merc's counts follow their contract by id, so a
// contract added in the middle of the list moves no count onto another one.
void MoveRenownContractState()
{
    // From an empty list every contract joins, and its counts are read.
    if (g_ContractCount == 0)
    {
        return;
    }
    bool moved = s_ContractOrderCount != g_ContractCount;
    for (int contract = 0; contract < s_ContractOrderCount && !moved; contract++)
    {
        moved = !StrEqual(s_ContractOrder[contract], g_ContractIds[contract]);
    }
    if (!moved)
    {
        return;
    }
    for (int contract = 0; contract < s_ContractOrderCount; contract++)
    {
        s_ContractMoves[contract] = FindContractIndex(s_ContractOrder[contract]);
    }
    MarkRenownJoinedContracts(s_ContractMoves, s_ContractOrderCount);
    char steamId[32], escapedSteamId[64];
    for (int client = 1; client <= MaxClients; client++)
    {
        MoveRenownClientContracts(client, s_ContractMoves, s_ContractOrderCount);
        // A contract back on the list, or one the seed files did not have,
        // may have counts in the store.
        if (g_Database != null && g_StateLoaded[client] && IsRenownPlayer(client) && GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true))
        {
            SQL_EscapeString(g_Database, steamId, escapedSteamId, sizeof(escapedSteamId));
            LoadRenownContractRows(client, escapedSteamId, true);
        }
    }
}

// A contract no old one moved to is new to the list.
void MarkRenownJoinedContracts(const int[] moves, int oldCount)
{
    for (int contract = 0; contract < RENOWN_MAX_CONTRACTS; contract++)
    {
        s_ContractJoined[contract] = true;
    }
    for (int old = 0; old < oldCount; old++)
    {
        if (moves[old] >= 0 && moves[old] < RENOWN_MAX_CONTRACTS)
        {
            s_ContractJoined[moves[old]] = false;
        }
    }
}

// moves[old] is the new index of old contract, or -1 when it left the list:
// its row stays in SQLite. A contract new to the list starts empty, and its
// stored count is read after (MoveRenownContractState).
void MoveRenownClientContracts(int client, const int[] moves, int oldCount)
{
    for (int contract = 0; contract < RENOWN_MAX_CONTRACTS; contract++)
    {
        s_MoveProgress[contract] = g_ContractProgress[client][contract];
        s_MovePeriod[contract] = g_ContractPeriod[client][contract];
        s_MoveCompleted[contract] = g_ContractCompleted[client][contract];
        s_MoveShareBase[contract] = g_ContractShareBase[client][contract];
        s_MoveLiveBase[contract] = g_LiveBaseContract[client][contract];
        s_MoveSavedProgress[contract] = g_ContractSavedProgress[client][contract];
        s_MoveSavedPeriod[contract] = g_ContractSavedPeriod[client][contract];
        s_MoveSavedCompleted[contract] = g_ContractSavedCompleted[client][contract];
        s_MoveOwedPeriod[contract] = g_ContractOwedPeriod[client][contract];
        s_MoveOwedSent[contract] = g_ContractOwedSent[client][contract];
        g_ContractProgress[client][contract] = 0;
        g_ContractPeriod[client][contract] = 0;
        g_ContractCompleted[client][contract] = false;
        g_ContractShareBase[client][contract] = 0;
        g_LiveBaseContract[client][contract] = 0;
        g_ContractSavedProgress[client][contract] = 0;
        g_ContractSavedPeriod[client][contract] = 0;
        g_ContractSavedCompleted[client][contract] = false;
        g_ContractOwedPeriod[client][contract] = 0;
        g_ContractOwedSent[client][contract] = 0;
    }
    for (int old = 0; old < oldCount; old++)
    {
        int contract = moves[old];
        if (contract < 0 || contract >= RENOWN_MAX_CONTRACTS)
        {
            continue;
        }
        g_ContractProgress[client][contract] = s_MoveProgress[old];
        g_ContractPeriod[client][contract] = s_MovePeriod[old];
        g_ContractCompleted[client][contract] = s_MoveCompleted[old];
        g_ContractShareBase[client][contract] = s_MoveShareBase[old];
        g_LiveBaseContract[client][contract] = s_MoveLiveBase[old];
        g_ContractSavedProgress[client][contract] = s_MoveSavedProgress[old];
        g_ContractSavedPeriod[client][contract] = s_MoveSavedPeriod[old];
        g_ContractSavedCompleted[client][contract] = s_MoveSavedCompleted[old];
        g_ContractOwedPeriod[client][contract] = s_MoveOwedPeriod[old];
        g_ContractOwedSent[client][contract] = s_MoveOwedSent[old];
    }
}
