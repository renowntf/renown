#if defined _RENOWN_HEADS_STORE_INCLUDED
    #endinput
#endif
#define _RENOWN_HEADS_STORE_INCLUDED

// Closed head sacks the API has not answered for, in SQLite: none is lost
// when a merc leaves, the map changes, the plugin reloads or the API is down.
// Included from heads_sack.inc, whose g_HeadPending holds the one sack that
// goes with the merc's syncs; the next stored one follows once the API named
// its run. The API banks a merc's run once, so a sack sent twice is safe.
//
// Without the database only g_HeadPending holds a sack, as before.

// A sack no sync could bring home in this time is dropped.
#define RENOWN_HEAD_STORE_SECONDS (30 * 86400)

bool g_HeadStoreReady;
// The database was asked for this merc's sacks since they joined.
bool g_HeadStoreRead[MAXPLAYERS + 1];
// The sack in g_HeadPending is in the database as well.
bool g_HeadPendingStored[MAXPLAYERS + 1];
// The API refused a sync with this sack: it stays home until the merc's next
// join, so the syncs after it get through.
bool g_HeadPendingRefused[MAXPLAYERS + 1];

void ResetRenownHeadStoreClient(int client)
{
    g_HeadStoreRead[client] = false;
    g_HeadPendingStored[client] = false;
    g_HeadPendingRefused[client] = false;
}

bool IsRenownHeadStoreReady()
{
    if (g_Database == null)
    {
        g_HeadStoreReady = false;
        return false;
    }
    if (!g_HeadStoreReady)
    {
        g_HeadStoreReady = SQL_FastQuery(g_Database, "CREATE TABLE IF NOT EXISTS head_sacks (steam_id TEXT NOT NULL, run_id TEXT NOT NULL, sack TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (steam_id, run_id));");
    }
    return g_HeadStoreReady;
}

// True when the merc's sack of this run is in the database, also when it was
// already. Sacks that are too old go.
bool StoreRenownHeadSack(const char[] steamId, const char[] runId, const char[] sack, int createdAt)
{
    if (steamId[0] == '\0' || !IsRenownHeadStoreReady())
    {
        return false;
    }
    // Static: too big for the stack.
    static char safeSack[RENOWN_HEAD_JSON_LENGTH * 2 + 1];
    static char query[RENOWN_HEAD_JSON_LENGTH * 2 + 512];
    char safeSteamId[65], safeRunId[RENOWN_HEAD_RUN_LENGTH * 2 + 1];
    FormatEx(query, sizeof(query), "DELETE FROM head_sacks WHERE created_at < %d;", GetTime() - RENOWN_HEAD_STORE_SECONDS);
    SQL_FastQuery(g_Database, query);
    SQL_EscapeString(g_Database, steamId, safeSteamId, sizeof(safeSteamId));
    SQL_EscapeString(g_Database, runId, safeRunId, sizeof(safeRunId));
    SQL_EscapeString(g_Database, sack, safeSack, sizeof(safeSack));
    FormatEx(query, sizeof(query), "INSERT OR IGNORE INTO head_sacks (steam_id, run_id, sack, created_at) VALUES ('%s', '%s', '%s', %d);", safeSteamId, safeRunId, safeSack, createdAt);
    return SQL_FastQuery(g_Database, query);
}

// The merc's newest stored sack, to go with their next sync. Does nothing
// while one is waiting already.
void LoadRenownHeadSack(int client, const char[] steamId)
{
    if (g_HeadPending[client][0] != '\0' || steamId[0] == '\0' || !IsRenownHeadStoreReady())
    {
        return;
    }
    g_HeadStoreRead[client] = true;
    char safeSteamId[65], query[256];
    SQL_EscapeString(g_Database, steamId, safeSteamId, sizeof(safeSteamId));
    FormatEx(query, sizeof(query), "SELECT run_id, sack FROM head_sacks WHERE steam_id = '%s' AND created_at >= %d ORDER BY created_at DESC, rowid DESC LIMIT 1;", safeSteamId, GetTime() - RENOWN_HEAD_STORE_SECONDS);
    DBResultSet result = SQL_Query(g_Database, query);
    if (result == null)
    {
        return;
    }
    if (SQL_FetchRow(result))
    {
        SQL_FetchString(result, 0, g_HeadPendingRun[client], sizeof(g_HeadPendingRun[]));
        SQL_FetchString(result, 1, g_HeadPending[client], sizeof(g_HeadPending[]));
        g_HeadPendingStored[client] = true;
        LogMessage("Renown heads: the kept sack of run %s goes to the API again", g_HeadPendingRun[client]);
    }
    delete result;
}

// The merc's sack of this run is done with: its row goes, and it leaves
// g_HeadPending when it is the one there. The next stored sack follows.
void SettleRenownHeadSack(int client, const char[] runId, const char[] steamId)
{
    bool gone = true;
    if (steamId[0] != '\0' && IsRenownHeadStoreReady())
    {
        char safeSteamId[65], safeRunId[RENOWN_HEAD_RUN_LENGTH * 2 + 1], query[320];
        SQL_EscapeString(g_Database, steamId, safeSteamId, sizeof(safeSteamId));
        SQL_EscapeString(g_Database, runId, safeRunId, sizeof(safeRunId));
        FormatEx(query, sizeof(query), "DELETE FROM head_sacks WHERE steam_id = '%s' AND run_id = '%s';", safeSteamId, safeRunId);
        gone = SQL_FastQuery(g_Database, query);
    }
    if (StrEqual(runId, g_HeadPendingRun[client]))
    {
        g_HeadPending[client][0] = '\0';
        g_HeadPendingRun[client][0] = '\0';
        g_HeadPendingStored[client] = false;
        g_HeadPendingRefused[client] = false;
    }
    // A row that would not go is not read again before the merc's next join,
    // or it would be sent over and over.
    if (gone)
    {
        LoadRenownHeadSack(client, steamId);
    }
}
