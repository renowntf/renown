#if defined _RENOWN_CONTRACTS_DONE_INCLUDED
    #endinput
#endif
#define _RENOWN_CONTRACTS_DONE_INCLUDED

// Finished daily and weekly contracts until the API has them (#477). The API
// pays a contract from the sync that reports it done, for its own period and
// the one before. A new day or week empties the count here, so a contract
// finished after the last sync of a period was never reported and never paid.
// A finished one is therefore owed, with its period, until a sync that
// reported it was answered: in memory, and in the SQLite table contract_owed
// for a merc who leaves or a server that restarts. The API refuses a contract
// that is twice in one sync, so an owed period goes in the place of the new
// one, whose count follows after the answer. A period reported again is paid
// once: the API keys the payout by merc, contract and period.
// Included from contracts_progress.inc.

// Longer than a weekly contract can be paid: its own week and the next.
#define RENOWN_OWED_KEEP_SECONDS 1296000
// Contracts finished together share one sync.
#define RENOWN_DONE_SYNC_DELAY 1.0

// The finished period not answered yet, the oldest first, or 0.
int g_ContractOwedPeriod[MAXPLAYERS + 1][RENOWN_MAX_CONTRACTS];
// The number of the first sync that reported it, or 0.
int g_ContractOwedSent[MAXPLAYERS + 1][RENOWN_MAX_CONTRACTS];
// Counts the syncs of a player slot. Never reset, so an answer from before a
// map change is never taken for a later sync's.
int g_RenownSyncNumber[MAXPLAYERS + 1];
static int s_DoneSyncAsked[MAXPLAYERS + 1];

void CreateRenownOwedContractTable()
{
    SQL_FastQuery(g_Database, "CREATE TABLE IF NOT EXISTS contract_owed (steam_id TEXT NOT NULL, contract_id TEXT NOT NULL, period_key INTEGER NOT NULL, created_at INTEGER NOT NULL DEFAULT (strftime('%s','now')), PRIMARY KEY (steam_id, contract_id, period_key));");
    char query[128];
    FormatEx(query, sizeof(query), "DELETE FROM contract_owed WHERE created_at < %d;", GetTime() - RENOWN_OWED_KEEP_SECONDS);
    SQL_FastQuery(g_Database, query);
}

void ForgetRenownOwedContracts(int client)
{
    for (int contract = 0; contract < RENOWN_MAX_CONTRACTS; contract++)
    {
        g_ContractOwedPeriod[client][contract] = 0;
        g_ContractOwedSent[client][contract] = 0;
    }
    s_DoneSyncAsked[client] = 0;
}

// The API pays a period while it is this one or the one before.
bool IsRenownOwedPeriodPayable(int contract, int period)
{
    int now = GetContractPeriod(contract);
    return period == now || period == now - 1;
}

void SetRenownOwedPeriod(int client, int contract, int period)
{
    g_ContractOwedPeriod[client][contract] = period;
    g_ContractOwedSent[client][contract] = 0;
}

// The merc finished it in its current period. An older period still owed
// goes first (AnswerRenownOwedContracts).
void NoteRenownContractDone(int client, int contract)
{
    if (g_ContractParent[contract] != RENOWN_CONTRACT_NO_PARENT
        || (!StrEqual(g_ContractCadence[contract], "daily", false) && !StrEqual(g_ContractCadence[contract], "weekly", false)))
    {
        return;
    }
    int owed = g_ContractOwedPeriod[client][contract];
    if (owed == 0 || !IsRenownOwedPeriodPayable(contract, owed))
    {
        SetRenownOwedPeriod(client, contract, g_ContractPeriod[client][contract]);
    }
}

// Right before a new period empties the count. An even older period that was
// owed is too old now, so the one that ends takes its place.
void KeepRenownOwedPeriod(int client, int contract)
{
    int owed = g_ContractOwedPeriod[client][contract];
    if (owed != 0 && owed != g_ContractPeriod[client][contract] && g_ContractCompleted[client][contract])
    {
        SetRenownOwedPeriod(client, contract, g_ContractPeriod[client][contract]);
    }
}

// What the merc's sync (g_RenownSyncNumber) says about one contract.
void GetRenownContractReport(int client, int contract, int &progress, bool &completed, int &period)
{
    EnsureContractPeriod(client, contract);
    progress = g_ContractProgress[client][contract];
    completed = g_ContractCompleted[client][contract];
    period = g_ContractPeriod[client][contract];
    // Staff changed the target since: the API refuses a whole sync with a
    // finished contract below its target or an open one at it. A mastery rank
    // done at an older target may stay below (#216).
    int target = g_ContractTarget[contract];
    if (completed && (progress > target || !IsRenownMasteryContract(contract)))
    {
        progress = target;
    }
    else if (!completed && target > 0 && progress >= target)
    {
        progress = target - 1;
    }
    int owed = g_ContractOwedPeriod[client][contract];
    if (owed == 0)
    {
        return;
    }
    if (!IsRenownOwedPeriodPayable(contract, owed))
    {
        owed = completed ? period : 0;
        SetRenownOwedPeriod(client, contract, owed);
        if (owed == 0)
        {
            return;
        }
    }
    if (g_ContractOwedSent[client][contract] == 0)
    {
        g_ContractOwedSent[client][contract] = g_RenownSyncNumber[client];
    }
    if (owed != period)
    {
        progress = g_ContractTarget[contract];
        completed = true;
        period = owed;
    }
}

// Inside the caller's transaction, with the contract's row
// (WriteRenownContractRows).
void StoreRenownOwedContract(int client, int contract, const char[] escapedSteamId, const char[] escapedId)
{
    if (!g_ContractCompleted[client][contract] || g_ContractOwedPeriod[client][contract] == 0)
    {
        return;
    }
    char query[512];
    FormatEx(query, sizeof(query), "INSERT OR IGNORE INTO contract_owed (steam_id, contract_id, period_key) VALUES ('%s', '%s', %d);", escapedSteamId, escapedId, g_ContractPeriod[client][contract]);
    SQL_FastQuery(g_Database, query);
}

// Adds what the store holds to what the merc is owed in memory, the oldest
// period that can still be paid first.
void LoadRenownOwedContracts(int client, const char[] escapedSteamId)
{
    char query[256];
    FormatEx(query, sizeof(query), "SELECT contract_id, period_key FROM contract_owed WHERE steam_id = '%s';", escapedSteamId);
    DBResultSet result = SQL_Query(g_Database, query);
    if (result == null)
    {
        return;
    }
    while (SQL_FetchRow(result))
    {
        char id[RENOWN_CONTRACT_ID_LENGTH];
        SQL_FetchString(result, 0, id, sizeof(id));
        int period = SQL_FetchInt(result, 1);
        int contract = FindContractIndex(id);
        if (contract == -1 || !IsRenownOwedPeriodPayable(contract, period))
        {
            continue;
        }
        int owed = g_ContractOwedPeriod[client][contract];
        if (owed == 0 || period < owed)
        {
            SetRenownOwedPeriod(client, contract, period);
        }
    }
    delete result;
}

// The API has every contract that sync number "answered", or an earlier one,
// reported. True when a newer finished period waits for the next sync.
bool AnswerRenownOwedContracts(int client, const char[] escapedSteamId, int answered)
{
    char escapedId[RENOWN_CONTRACT_ID_LENGTH * 2 + 1], query[512];
    bool open = false;
    bool more = false;
    for (int contract = 0; contract < g_ContractCount; contract++)
    {
        int owed = g_ContractOwedPeriod[client][contract];
        int sent = g_ContractOwedSent[client][contract];
        if (owed == 0 || sent == 0 || answered < sent)
        {
            continue;
        }
        if (g_Database != null)
        {
            if (!open)
            {
                open = true;
                SQL_FastQuery(g_Database, "BEGIN;");
            }
            SQL_EscapeString(g_Database, g_ContractIds[contract], escapedId, sizeof(escapedId));
            FormatEx(query, sizeof(query), "DELETE FROM contract_owed WHERE steam_id = '%s' AND contract_id = '%s' AND period_key = %d;", escapedSteamId, escapedId, owed);
            SQL_FastQuery(g_Database, query);
        }
        int period = g_ContractPeriod[client][contract];
        if (owed != period)
        {
            RenownTrace("contract_done", "client=%d contract=%s late_period=%d", client, g_ContractIds[contract], owed);
        }
        bool next = owed != period && g_ContractCompleted[client][contract];
        SetRenownOwedPeriod(client, contract, next ? period : 0);
        more = more || next;
    }
    // A row that stays is reported once more after a rejoin, and paid once.
    if (open && !SQL_FastQuery(g_Database, "COMMIT;"))
    {
        SQL_FastQuery(g_Database, "ROLLBACK;");
    }
    return more;
}

// The whole sync number from the low 8 bits an answer brings back
// (GetRenownSyncCaller): the newest one that ends in them.
int GetRenownAnsweredSync(int client, int caller)
{
    int last = g_RenownSyncNumber[client];
    return last - ((last - (caller >> 23)) & 0xFF);
}

#if defined _ripext_included_
// After a sync the API took. With "retry" it missed a part, perhaps the
// payouts: what is owed is reported again.
void AcknowledgeRenownOwedContracts(int client, HTTPResponse response, int caller)
{
    char steamId[32];
    if (response.Data == null || GetRenownJsonBool(view_as<JSONObject>(response.Data), "retry")
        || !GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true))
    {
        return;
    }
    if (AnswerRenownOwedContracts(client, steamId, GetRenownAnsweredSync(client, caller)))
    {
        AskRenownDoneSync(client);
    }
}
#endif

// A finished contract goes to the API at once, not at the next two-minute
// sync. Contracts finished in the same second share the sync.
void AskRenownDoneSync(int client)
{
    if (client < 1 || client > MaxClients || !IsClientInGame(client) || IsFakeClient(client))
    {
        return;
    }
    int now = GetTime();
    if (now - s_DoneSyncAsked[client] < 5)
    {
        return;
    }
    s_DoneSyncAsked[client] = now;
    CreateTimer(RENOWN_DONE_SYNC_DELAY, Timer_RenownDoneSync, GetClientUserId(client), TIMER_FLAG_NO_MAPCHANGE);
}

public Action Timer_RenownDoneSync(Handle timer, any userId)
{
    int client = GetClientOfUserId(userId);
    if (client != 0)
    {
        s_DoneSyncAsked[client] = 0;
        SyncPlayer(client);
    }
    return Plugin_Stop;
}
