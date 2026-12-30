#if defined _RENOWN_BARS_QUEUE_INCLUDED
    #endinput
#endif
#define _RENOWN_BARS_QUEUE_INCLUDED

// Bar grants the API has not answered for, in SQLite: none is lost when a
// merc leaves, the map changes, the plugin reloads, the API is down, or more
// wait than one request takes. A merc's slots in bars.inc hold the next ones
// to send. A row goes once the API took its grant or refused it for good. The
// API pays each grant once, so one that is sent twice is safe.
//
// Without the database only the slots in memory hold grants, as before.

void CreateRenownBarGrantTable()
{
    // season: the season a season level was reached in, -1 while not known.
    SQL_FastQuery(g_Database, "CREATE TABLE IF NOT EXISTS bar_grants (steam_id TEXT NOT NULL, kind INTEGER NOT NULL, level INTEGER NOT NULL, season INTEGER NOT NULL DEFAULT -1, grant_id TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL DEFAULT (strftime('%s','now')), PRIMARY KEY (steam_id, kind, level, season, grant_id));");
}

// Empty for a bot and before Steam vouches for the merc: nothing is stored.
void GetRenownBarGrantSteamId(int client, char[] steamId, int maxlen)
{
    if (!IsClientConnected(client) || IsFakeClient(client)
        || !GetClientAuthId(client, AuthId_SteamID64, steamId, maxlen, true))
    {
        steamId[0] = '\0';
    }
}

// True when the grant is in the database, also when it was already.
bool StoreRenownBarGrant(const char[] steamId, RenownBarGrantKind kind, int level, int season, const char[] id)
{
    if (g_Database == null || steamId[0] == '\0')
    {
        return false;
    }
    char safeSteamId[64], safeId[RENOWN_BAR_GRANT_ID_LENGTH * 2 + 1], query[512];
    SQL_EscapeString(g_Database, steamId, safeSteamId, sizeof(safeSteamId));
    SQL_EscapeString(g_Database, id, safeId, sizeof(safeId));
    FormatEx(query, sizeof(query), "INSERT OR IGNORE INTO bar_grants (steam_id, kind, level, season, grant_id) VALUES ('%s', %d, %d, %d, '%s');", safeSteamId, view_as<int>(kind), level, season, safeId);
    return SQL_FastQuery(g_Database, query);
}

// The merc's oldest stored grants, into their empty slots. Does nothing while
// grants are still in them.
void LoadRenownBarGrants(int client, const char[] steamId)
{
    if (g_Database == null || steamId[0] == '\0' || CountRenownBarGrants(client) > 0)
    {
        return;
    }
    char safeSteamId[64], query[256];
    SQL_EscapeString(g_Database, steamId, safeSteamId, sizeof(safeSteamId));
    FormatEx(query, sizeof(query), "SELECT kind, level, season, grant_id FROM bar_grants WHERE steam_id = '%s' ORDER BY rowid LIMIT %d;", safeSteamId, RENOWN_BAR_GRANT_MAX);
    DBResultSet result = SQL_Query(g_Database, query);
    if (result == null)
    {
        return;
    }
    char id[RENOWN_BAR_GRANT_ID_LENGTH];
    while (SQL_FetchRow(result))
    {
        SQL_FetchString(result, 3, id, sizeof(id));
        AddRenownBarGrantSlot(client, view_as<RenownBarGrantKind>(SQL_FetchInt(result, 0)), SQL_FetchInt(result, 1), SQL_FetchInt(result, 2), id);
    }
    delete result;
}

// The first count grants are done with: their rows and slots go, and the next
// stored ones move into the slots.
void SettleRenownBarGrants(int client, int count, const char[] steamId)
{
    bool gone = true;
    if (g_Database != null && steamId[0] != '\0')
    {
        char safeSteamId[64], safeId[RENOWN_BAR_GRANT_ID_LENGTH * 2 + 1], query[512];
        SQL_EscapeString(g_Database, steamId, safeSteamId, sizeof(safeSteamId));
        SQL_FastQuery(g_Database, "BEGIN;");
        for (int index = 0; index < count && index < CountRenownBarGrants(client); index++)
        {
            SQL_EscapeString(g_Database, g_RenownBarGrantIds[client][index], safeId, sizeof(safeId));
            FormatEx(query, sizeof(query), "DELETE FROM bar_grants WHERE steam_id = '%s' AND kind = %d AND level = %d AND season = %d AND grant_id = '%s';", safeSteamId, view_as<int>(g_RenownBarGrantKinds[client][index]), g_RenownBarGrantLevels[client][index], g_RenownBarGrantSeasons[client][index], safeId);
            gone = SQL_FastQuery(g_Database, query) && gone;
        }
        gone = SQL_FastQuery(g_Database, "COMMIT;") && gone;
    }
    DropRenownBarGrants(client, count);
    g_RenownBarGrantSingly[client] = g_RenownBarGrantSingly[client] > count ? g_RenownBarGrantSingly[client] - count : 0;
    // Rows that would not go are not read again before the merc's next join,
    // or they would be sent over and over.
    if (gone)
    {
        LoadRenownBarGrants(client, steamId);
    }
}

// Whether grants stay queued after this answer: no answer, a busy API, one
// from before the route, a token it does not know, or a workshop mission
// (409), on which the API pays nothing. The rest is a grant the API will never
// take.
bool ShouldRenownKeepBarGrants(int status)
{
    return status < 200 || (status >= 300 && status < 400) || status >= 500
        || status == 401 || status == 403 || status == 404 || status == 408 || status == 409
        || status == 429;
}
