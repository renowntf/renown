// Server staff from renown.tf: the admins and bans of this server come from
// the site (packages/game-data/src/staff.ts), so nobody edits
// admins_simple.ini by hand. Staff change them on the admin page; a ban or
// unban typed here (sm_ban, sm_addban, sm_unban) is sent to the site and
// holds on every server.
//
// GET  <api>/api/game/staff?server=<id>  with If-None-Match: 304 when nothing changed
//      With the newest list it also sends &wait=25: the site holds the answer
//      until staff change something (the push), so a change is here in about
//      a second. The timer below stays as the backstop.
// POST <api>/api/game/staff/bans         a ban or unban typed here
//
// Fails open: when the site cannot be reached the last good list stays in
// force (data/staff_sync_cache.json, read on start), and admins_simple.ini
// still works next to it. It reads and kicks nothing but staff and bans: no
// game hooks, nothing a cheat check looks at.
//
// Cvars (cfg/sourcemod/staff_sync.cfg). Empty ones fall back to Renown's:
//   staff_sync_url        (renown_api_url + /api/game/staff)
//   staff_sync_token      (renown_sync_token)
//   staff_sync_server_id  (renown_server_id)
// sm_staff_refresh: fetch now and print what is in force.

#pragma semicolon 1
#pragma newdecls required

#include <sourcemod>
#include <ripext>

#define STAFF_CACHE "data/staff_sync_cache.json"
#define STAFF_PATH "/api/game/staff"
#define STAFF_DEFAULT_API "https://api.renown.tf"
#define STAFF_REFRESH_MIN 30
#define STAFF_REFRESH_MAX 600
#define STAFF_WAIT 25        // seconds the site may hold a request (the push)
#define STAFF_WAIT_SHORT 5   // a held request back sooner than this was not held
#define STAFF_STEAM64_HIGH 17825793 // 0x01100001: the high word of a personal SteamID64

public Plugin myinfo =
{
    name = "Renown staff sync",
    author = "Renown",
    description = "Admins and bans of this server from renown.tf",
    version = "1.0.0",
    url = "https://renown.tf"
};

enum struct StaffAdmin
{
    char steamId64[24];
    char name[64];
    char flags[32];
    int immunity;
}

enum struct StaffBan
{
    int expiresAt; // 0: permanent
    char reason[128];
}

enum struct StaffCall
{
    bool unban;
    char steamId64[24];
    int minutes;
    char reason[128];
    char by[24];
}

ConVar g_CvarUrl;
ConVar g_CvarToken;
ConVar g_CvarServerId;

ArrayList g_Admins;    // StaffAdmin
StringMap g_Bans;      // SteamID64 -> StaffBan
ArrayList g_Pending;   // StaffCall not yet taken by the site
char g_ETag[64];
int g_RefreshSeconds = 60;
int g_FetchStartedAt;   // GetTime() of the request in flight
bool g_FetchHeld;       // the request in flight asked the site to hold it
int g_LastGoodSync;    // GetTime() of the last 200 or 304, 0 for never
bool g_Fetching;
Handle g_Timer;

public void OnPluginStart()
{
    g_CvarUrl = CreateConVar("staff_sync_url", "", "Staff list endpoint; empty uses renown_api_url + /api/game/staff");
    g_CvarToken = CreateConVar("staff_sync_token", "", "Bearer token for the staff list; empty uses renown_sync_token", FCVAR_PROTECTED);
    g_CvarServerId = CreateConVar("staff_sync_server_id", "", "This server's id on renown.tf; empty uses renown_server_id");
    AutoExecConfig(true, "staff_sync");

    g_Admins = new ArrayList(sizeof(StaffAdmin));
    g_Bans = new StringMap();
    g_Pending = new ArrayList(sizeof(StaffCall));

    RegAdminCmd("sm_staff_refresh", Command_Refresh, ADMFLAG_RCON, "Fetch the staff list from renown.tf now");

    // The last good list holds until the site answers.
    if (LoadCache())
    {
        DumpAdminCache(AdminCache_Admins, true);
    }
}

public void OnConfigsExecuted()
{
    Fetch();
    StartTimer();
}

public void OnMapEnd()
{
    // TIMER_FLAG_NO_MAPCHANGE ends it; OnConfigsExecuted starts the next.
    g_Timer = null;
}

void StartTimer()
{
    delete g_Timer;
    g_Timer = CreateTimer(float(g_RefreshSeconds), Timer_Refresh, _, TIMER_REPEAT | TIMER_FLAG_NO_MAPCHANGE);
}

public Action Timer_Refresh(Handle timer)
{
    Fetch();
    return Plugin_Continue;
}

public Action Command_Refresh(int client, int args)
{
    Fetch();
    char last[48];
    if (g_LastGoodSync == 0)
    {
        strcopy(last, sizeof(last), "never");
    }
    else
    {
        Format(last, sizeof(last), "%d s ago", GetTime() - g_LastGoodSync);
    }
    ReplyToCommand(client, "[staff] %d admins, %d bans in force, %d waiting to send. Last good sync: %s. Fetching now.",
        g_Admins.Length, g_Bans.Size, g_Pending.Length, last);
    return Plugin_Handled;
}

// ---------------------------------------------------------------------------
// Where to call

ConVar FindStringFallback(ConVar own, const char[] fallback, char[] value, int maxlen)
{
    own.GetString(value, maxlen);
    TrimString(value);
    if (value[0] != '\0')
    {
        return own;
    }
    ConVar other = FindConVar(fallback);
    if (other != null)
    {
        other.GetString(value, maxlen);
        TrimString(value);
    }
    return other;
}

// The list's URL, the token and this server's id. False when one is missing.
bool GetEndpoint(char[] url, int urlLength, char[] token, int tokenLength, char[] serverId, int serverIdLength)
{
    g_CvarUrl.GetString(url, urlLength);
    TrimString(url);
    if (url[0] == '\0')
    {
        ConVar api = FindConVar("renown_api_url");
        if (api != null)
        {
            api.GetString(url, urlLength);
            TrimString(url);
        }
        if (url[0] == '\0')
        {
            strcopy(url, urlLength, STAFF_DEFAULT_API);
        }
        int length = strlen(url);
        while (length > 0 && url[length - 1] == '/')
        {
            url[--length] = '\0';
        }
        StrCat(url, urlLength, STAFF_PATH);
    }
    FindStringFallback(g_CvarToken, "renown_sync_token", token, tokenLength);
    FindStringFallback(g_CvarServerId, "renown_server_id", serverId, serverIdLength);
    return token[0] != '\0' && serverId[0] != '\0';
}

HTTPRequest NewStaffRequest(const char[] url, const char[] token)
{
    HTTPRequest request = new HTTPRequest(url);
    request.SetHeader("Authorization", "Bearer %s", token);
    request.SetHeader("Accept", "application/json");
    request.ConnectTimeout = 5;
    request.Timeout = 10;
    return request;
}

// ---------------------------------------------------------------------------
// Fetching the list

void Fetch()
{
    if (g_Fetching)
    {
        return;
    }
    char url[256], token[256], serverId[64];
    if (!GetEndpoint(url, sizeof(url), token, sizeof(token), serverId, sizeof(serverId)))
    {
        LogError("Staff sync has no token or server id; the cached list stays in force.");
        return;
    }
    SendPending(url, token, serverId);

    HTTPRequest request = NewStaffRequest(url, token);
    request.AppendQueryParam("server", "%s", serverId);
    g_FetchHeld = false;
    if (g_ETag[0] != '\0')
    {
        request.SetHeader("If-None-Match", "%s", g_ETag);
        request.AppendQueryParam("wait", "%d", STAFF_WAIT);
        request.Timeout = STAFF_WAIT + 15;
        g_FetchHeld = true;
    }
    g_Fetching = true;
    g_FetchStartedAt = GetTime();
    request.Get(OnStaffList);
}

// After a good answer, ask again at once: the site holds the request until
// the next change. A site that answered a held request at once does not hold
// them, so the timer paces the asking instead.
void FetchAgain(bool changed)
{
    if (changed || (g_FetchHeld && GetTime() - g_FetchStartedAt >= STAFF_WAIT_SHORT))
    {
        CreateTimer(1.0, Timer_FetchAgain);
    }
}

public Action Timer_FetchAgain(Handle timer)
{
    Fetch();
    return Plugin_Stop;
}

public void OnStaffList(HTTPResponse response, any value, const char[] error)
{
    g_Fetching = false;
    if (error[0] != '\0')
    {
        LogError("Staff sync failed (%s); the cached list stays in force.", error);
        return;
    }
    if (response.Status == HTTPStatus_NotModified)
    {
        g_LastGoodSync = GetTime();
        FetchAgain(false);
        return;
    }
    if (response.Status != HTTPStatus_OK || response.Data == null)
    {
        LogError("Staff sync answered %d; the cached list stays in force.", view_as<int>(response.Status));
        return;
    }
    char path[PLATFORM_MAX_PATH];
    BuildPath(Path_SM, path, sizeof(path), STAFF_CACHE);
    JSONObject root = view_as<JSONObject>(response.Data);
    if (!ApplyList(root))
    {
        LogError("Staff sync answer had the wrong shape; the cached list stays in force.");
        return;
    }
    if (!root.ToFile(path))
    {
        LogError("Could not write %s; the list is in force until the next map.", path);
    }
    response.GetHeader("ETag", g_ETag, sizeof(g_ETag));
    g_LastGoodSync = GetTime();
    DumpAdminCache(AdminCache_Admins, true);
    KickBannedPlayers();
    FetchAgain(true);
}

bool LoadCache()
{
    char path[PLATFORM_MAX_PATH];
    BuildPath(Path_SM, path, sizeof(path), STAFF_CACHE);
    if (!FileExists(path))
    {
        return false;
    }
    JSONObject root = JSONObject.FromFile(path);
    if (root == null)
    {
        return false;
    }
    bool applied = ApplyList(root);
    if (applied)
    {
        char version[48];
        if (root.HasKey("version") && root.GetString("version", version, sizeof(version)))
        {
            Format(g_ETag, sizeof(g_ETag), "\"%s\"", version);
        }
    }
    delete root;
    return applied;
}

// Reads {refreshSeconds, admins, bans} into the lists. False when it is not one.
bool ApplyList(JSONObject root)
{
    if (!root.HasKey("admins") || !root.HasKey("bans"))
    {
        return false;
    }
    JSONArray admins = view_as<JSONArray>(root.Get("admins"));
    JSONArray bans = view_as<JSONArray>(root.Get("bans"));
    if (admins == null || bans == null)
    {
        delete admins;
        delete bans;
        return false;
    }

    g_Admins.Clear();
    for (int i = 0; i < admins.Length; i++)
    {
        JSONObject entry = view_as<JSONObject>(admins.Get(i));
        StaffAdmin admin;
        entry.GetString("steamId64", admin.steamId64, sizeof(admin.steamId64));
        entry.GetString("name", admin.name, sizeof(admin.name));
        entry.GetString("flags", admin.flags, sizeof(admin.flags));
        admin.immunity = entry.GetInt("immunity");
        delete entry;
        if (IsSteamId64(admin.steamId64))
        {
            g_Admins.PushArray(admin);
        }
    }

    g_Bans.Clear();
    for (int i = 0; i < bans.Length; i++)
    {
        JSONObject entry = view_as<JSONObject>(bans.Get(i));
        char steamId64[24];
        StaffBan ban;
        entry.GetString("steamId64", steamId64, sizeof(steamId64));
        entry.GetString("reason", ban.reason, sizeof(ban.reason));
        ban.expiresAt = entry.IsNull("expiresAt") ? 0 : entry.GetInt("expiresAt");
        delete entry;
        if (IsSteamId64(steamId64))
        {
            g_Bans.SetArray(steamId64, ban, sizeof(ban));
        }
    }
    delete admins;
    delete bans;

    // Bans typed here that the site has not taken yet stay in force.
    for (int i = 0; i < g_Pending.Length; i++)
    {
        StaffCall call;
        g_Pending.GetArray(i, call);
        if (call.unban)
        {
            g_Bans.Remove(call.steamId64);
        }
        else
        {
            AddLocalBan(call.steamId64, call.minutes, call.reason);
        }
    }

    if (root.HasKey("refreshSeconds"))
    {
        int seconds = root.GetInt("refreshSeconds");
        if (seconds < STAFF_REFRESH_MIN)
        {
            seconds = STAFF_REFRESH_MIN;
        }
        else if (seconds > STAFF_REFRESH_MAX)
        {
            seconds = STAFF_REFRESH_MAX;
        }
        if (seconds != g_RefreshSeconds)
        {
            g_RefreshSeconds = seconds;
            if (g_Timer != null)
            {
                StartTimer();
            }
        }
    }
    return true;
}

// ---------------------------------------------------------------------------
// Admins

public void OnRebuildAdminCache(AdminCachePart part)
{
    if (part != AdminCache_Admins)
    {
        return;
    }
    for (int i = 0; i < g_Admins.Length; i++)
    {
        StaffAdmin admin;
        g_Admins.GetArray(i, admin);
        char auth[32];
        if (!SteamId64ToSteam2(admin.steamId64, auth, sizeof(auth)))
        {
            continue;
        }
        // An admin admins_simple.ini already made keeps those flags too.
        AdminId id = FindAdminByIdentity(AUTHMETHOD_STEAM, auth);
        if (id == INVALID_ADMIN_ID)
        {
            id = CreateAdmin(admin.name);
            if (!BindAdminIdentity(id, AUTHMETHOD_STEAM, auth))
            {
                RemoveAdmin(id);
                continue;
            }
        }
        for (int c = 0; admin.flags[c] != '\0'; c++)
        {
            AdminFlag flag;
            if (FindFlagByChar(admin.flags[c], flag))
            {
                SetAdminFlag(id, flag, true);
            }
        }
        if (admin.immunity > GetAdminImmunityLevel(id))
        {
            SetAdminImmunityLevel(id, admin.immunity);
        }
    }
}

#include "staff_sync/bans.inc"
