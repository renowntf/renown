#if defined _RENOWN_WEAPONS_KEPT_INCLUDED
    #endinput
#endif
#define _RENOWN_WEAPONS_KEPT_INCLUDED

// Weapon mastery: ranks the API named, in SQLite until their XP is paid
// (#459). The API names a rank once, in the answer to the report that reached
// it, and the merc may be gone by then: the report goes out as they leave.
// Their XP waits here under their Steam ID and is paid when they are back on
// this server. A paid row stays for a while, so an answer that names the rank
// again pays nothing, also after a plugin reload.
//
// A report whose answer a plugin reload cut off is asked for again by its id:
// the API answers a known id with the ranks it named the first time.
//
// Without the database a rank is paid only to a merc who is here, as before.
// Included from weapons_send.inc.

// Days a paid rank stays: longer than the API keeps a report (14 days).
#define RENOWN_WM_PAID_DAYS 30
#define RENOWN_WM_UNPAID_DAYS 180
#define RENOWN_WM_REPORT_DAYS 14

void CreateRenownKeptWeaponTables()
{
    SQL_FastQuery(g_Database, "CREATE TABLE IF NOT EXISTS weapon_strikes (steam_id TEXT NOT NULL, strike_key TEXT NOT NULL, name TEXT NOT NULL, title TEXT NOT NULL DEFAULT '', xp INTEGER NOT NULL DEFAULT 0, paid INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL DEFAULT (strftime('%s','now')), PRIMARY KEY (steam_id, strike_key));");
    // boot: the plugin start (g_WeaponMasteryBootStamp) the report is from.
    SQL_FastQuery(g_Database, "CREATE TABLE IF NOT EXISTS weapon_reports (report_id TEXT PRIMARY KEY, boot INTEGER NOT NULL, created_at INTEGER NOT NULL DEFAULT (strftime('%s','now')));");
    int now = GetTime();
    char query[256];
    FormatEx(query, sizeof(query), "DELETE FROM weapon_strikes WHERE created_at < %d OR (paid = 1 AND created_at < %d);", now - RENOWN_WM_UNPAID_DAYS * 86400, now - RENOWN_WM_PAID_DAYS * 86400);
    SQL_FastQuery(g_Database, query);
    FormatEx(query, sizeof(query), "DELETE FROM weapon_reports WHERE created_at < %d;", now - RENOWN_WM_REPORT_DAYS * 86400);
    SQL_FastQuery(g_Database, query);
}

// ---- Ranks --------------------------------------------------------------

// True when the rank is in the database, also when it was already, paid or
// not. False without one: the caller pays it at once or not at all.
bool KeepRenownWeaponStrike(const char[] steamId, const char[] key, const char[] name, const char[] title, int xp)
{
    if (g_Database == null || steamId[0] == '\0' || key[0] == '\0' || name[0] == '\0')
    {
        return false;
    }
    char safeSteamId[RENOWN_WM_STEAMID_LENGTH * 2 + 1], safeKey[193], safeName[193], safeTitle[129], query[896];
    SQL_EscapeString(g_Database, steamId, safeSteamId, sizeof(safeSteamId));
    SQL_EscapeString(g_Database, key, safeKey, sizeof(safeKey));
    SQL_EscapeString(g_Database, name, safeName, sizeof(safeName));
    SQL_EscapeString(g_Database, title, safeTitle, sizeof(safeTitle));
    FormatEx(query, sizeof(query), "INSERT OR IGNORE INTO weapon_strikes (steam_id, strike_key, name, title, xp) VALUES ('%s', '%s', '%s', '%s', %d);", safeSteamId, safeKey, safeName, safeTitle, xp);
    return SQL_FastQuery(g_Database, query);
}

// Marks a kept rank paid. True only for the call that did it.
static bool ClaimRenownWeaponStrike(const char[] safeSteamId, const char[] key)
{
    char safeKey[193], query[384];
    SQL_EscapeString(g_Database, key, safeKey, sizeof(safeKey));
    FormatEx(query, sizeof(query), "UPDATE weapon_strikes SET paid = 1 WHERE steam_id = '%s' AND strike_key = '%s' AND paid = 0;", safeSteamId, safeKey);
    return SQL_FastQuery(g_Database, query) && SQL_GetAffectedRows(g_Database) > 0;
}

// Pays the ranks kept under this Steam ID to their merc, at most
// RENOWN_WM_NEWS_MAX at a time. Each is marked first, so none is paid twice.
// Returns how many were paid.
int PayKeptRenownWeaponStrikes(int client, const char[] steamId)
{
    if (g_Database == null || steamId[0] == '\0' || !CanRenownWeaponStrikePay(client))
    {
        return 0;
    }
    char safeSteamId[RENOWN_WM_STEAMID_LENGTH * 2 + 1], query[256], key[96], name[96], title[64];
    SQL_EscapeString(g_Database, steamId, safeSteamId, sizeof(safeSteamId));
    FormatEx(query, sizeof(query), "SELECT strike_key, name, title, xp FROM weapon_strikes WHERE steam_id = '%s' AND paid = 0 ORDER BY rowid LIMIT 1;", safeSteamId);
    int paid = 0;
    for (int turn = 0; turn < RENOWN_WM_NEWS_MAX; turn++)
    {
        DBResultSet result = SQL_Query(g_Database, query);
        if (result == null)
        {
            break;
        }
        bool found = SQL_FetchRow(result);
        int xp = 0;
        if (found)
        {
            SQL_FetchString(result, 0, key, sizeof(key));
            SQL_FetchString(result, 1, name, sizeof(name));
            SQL_FetchString(result, 2, title, sizeof(title));
            xp = SQL_FetchInt(result, 3);
        }
        delete result;
        if (!found || !ClaimRenownWeaponStrike(safeSteamId, key))
        {
            break;
        }
        if (PayRenownWeaponStrike(client, steamId, key, name, title, xp))
        {
            paid++;
        }
    }
    return paid;
}

// The ranks named while this merc was away. Called at every sync.
void PayRenownWeaponStrikesOf(int client)
{
    char steamId[RENOWN_WM_STEAMID_LENGTH];
    GetRenownBarGrantSteamId(client, steamId, sizeof(steamId));
    int paid = PayKeptRenownWeaponStrikes(client, steamId);
    if (paid > 0)
    {
        RenownTrace("weapon_ranks_kept", "client=%d paid=%d", client, paid);
        PlayRenownContractCompleteSound(client);
    }
}

// ---- Reports ------------------------------------------------------------

// A report goes out: its id stays until the API has answered it.
void KeepRenownWeaponReport(const char[] reportId, int boot)
{
    if (g_Database == null)
    {
        return;
    }
    char query[256];
    FormatEx(query, sizeof(query), "INSERT OR IGNORE INTO weapon_reports (report_id, boot) VALUES ('%s', %d);", reportId, boot);
    SQL_FastQuery(g_Database, query);
}

void ForgetRenownWeaponReport(const char[] reportId)
{
    if (g_Database == null)
    {
        return;
    }
    char query[256];
    FormatEx(query, sizeof(query), "DELETE FROM weapon_reports WHERE report_id = '%s';", reportId);
    SQL_FastQuery(g_Database, query);
}

// The oldest report without an answer from before the plugin start `boot`.
bool FindRenownOldWeaponReport(int boot, char[] reportId, int maxlen)
{
    reportId[0] = '\0';
    if (g_Database == null)
    {
        return false;
    }
    char query[192];
    FormatEx(query, sizeof(query), "SELECT report_id FROM weapon_reports WHERE boot <> %d ORDER BY rowid LIMIT 1;", boot);
    DBResultSet result = SQL_Query(g_Database, query);
    if (result == null)
    {
        return false;
    }
    if (SQL_FetchRow(result))
    {
        SQL_FetchString(result, 0, reportId, maxlen);
    }
    delete result;
    return reportId[0] != '\0';
}

#if defined _ripext_included_
// The old report that is asked for now, a number for the ask, when it went
// out (0 when none is out), and whether there is none left.
char g_RenownOldWeaponReportId[48];
int g_RenownOldWeaponReportSerial;
int g_RenownOldWeaponReportSentAt;
bool g_RenownOldWeaponReportsDone;

// Asks for the ranks of one old report. No counts go along: they were in the
// report itself, and the API counts a known id once.
void AskRenownOldWeaponReport(const char[] url, const char[] token, const char[] serverId)
{
    int now = GetTime();
    // The report itself may still be on its way right after a reload.
    if (g_RenownOldWeaponReportsDone || now - g_WeaponMasteryBootStamp < RENOWN_WM_ANSWER_SECONDS
        || (g_RenownOldWeaponReportSentAt != 0 && now - g_RenownOldWeaponReportSentAt < RENOWN_WM_ANSWER_SECONDS))
    {
        return;
    }
    if (!FindRenownOldWeaponReport(g_WeaponMasteryBootStamp, g_RenownOldWeaponReportId, sizeof(g_RenownOldWeaponReportId)))
    {
        g_RenownOldWeaponReportsDone = true;
        return;
    }
    JSONObject payload = new JSONObject();
    payload.SetString("serverId", serverId);
    payload.SetString("reportId", g_RenownOldWeaponReportId);
    JSONArray players = new JSONArray();
    payload.Set("players", players);
    delete players;
    g_RenownOldWeaponReportSerial++;
    g_RenownOldWeaponReportSentAt = now;
    HTTPRequest request = NewRenownServerRequest(url, token);
    request.Post(payload, OnRenownOldWeaponReportResponse, g_RenownOldWeaponReportSerial);
    delete payload;
}

public void OnRenownOldWeaponReportResponse(HTTPResponse response, any serial)
{
    int status = view_as<int>(response.Status);
    bool accepted = status >= 200 && status < 300;
    // First, so the ranks are safe before the report is forgotten.
    if (accepted && response.Data != null)
    {
        ApplyRenownWeaponNews(view_as<JSONObject>(response.Data));
    }
    if (serial != g_RenownOldWeaponReportSerial)
    {
        return;
    }
    g_RenownOldWeaponReportSentAt = 0;
    if (accepted || status == 400 || status == 413 || status == 422)
    {
        ForgetRenownWeaponReport(g_RenownOldWeaponReportId);
    }
}
#endif
