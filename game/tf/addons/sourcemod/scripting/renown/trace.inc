#if defined _RENOWN_TRACE_INCLUDED
    #endinput
#endif
#define _RENOWN_TRACE_INCLUDED

// What happened on this server, sent off the box so staff can trace a
// player's report on renown.tf (Admin, Trace) even after a crash:
//
//   - the game's moments that RenownTrace (common.inc) names, from the list
//     below: run and wave start and end, rewards, mastery and contract
//     progress, queue joins, MOTD sign-ins, players joining and leaving,
//     with the map it happened on, the run id (the match id staff search by) and the
//     player's Steam id when the moment names a client;
//   - every new line of SourceMod's error log (plugin errors, this one's and
//     AOT's) and the crash lines of its main log (Accelerator's crash ids).
//
// A batch goes to POST /api/renown/server-trace every 15 seconds, at the end
// of a run and at map end. How far each log was read is kept in
// data/renown_trace.txt, so a restart neither sends a line twice nor skips
// one. A failed send is dropped quietly: logging it would feed the error log
// this reads.
//
// !report <what went wrong> (sm_report) files a report with this match, map,
// wave and build attached and answers the report id to quote.

#define RENOWN_TRACE_EVERY 15.0
#define RENOWN_TRACE_MAX_EVENTS 200
#define RENOWN_TRACE_MAX_LINES 150
#define RENOWN_TRACE_SCAN_LINES 4000
#define RENOWN_TRACE_REPORT_GAP 60.0
#define RENOWN_TRACE_STREAMS 2
#include "renown/trace_report.inc"

// The map the moments now belong to, from the first step of one map's start
// to that of the next. At a map's end the game can already name the next map,
// and what waits for the next batch goes out on it.
char g_RenownTraceMap[64];

void KeepRenownTraceMap()
{
    GetCurrentMap(g_RenownTraceMap, sizeof(g_RenownTraceMap));
}

// Before the first map start (a plugin loaded on a running map) it is the one
// the game names. False when the server has none yet.
bool GetRenownTraceMap(char[] map, int size)
{
    if (g_RenownTraceMap[0] != '\0')
    {
        strcopy(map, size, g_RenownTraceMap);
    }
    else
    {
        GetCurrentMap(map, size);
    }
    return map[0] != '\0';
}

#if defined _ripext_included_
// The moments worth keeping. The others (each robot spawn, each credit pack)
// would bury them.
char g_RenownTraceKinds[][] = {
    "run_start", "run_end", "wave_start", "wave_clear", "wave_fail", "wave_lost", "wave_kept", "wave_par",
    "mission_reset", "mission_reset_fail_event", "mission_wave_retry", "expedition_wave_retry",
    "objective_wave_retry",
    "expedition_new_run", "expedition_merc_left", "queue_run", "queue_ready", "queue_join",
    "session_start", "session_save", "session_end", "levels", "haul_bank", "head_sack_dropped",
    "reward", "mastery", "contract_progress", "contract_done", "motd_signin", "motd_signin_failed",
    "boss_spawn", "boss_down", "boss_escape", "end_screen_open", "end_screen_closed", "end_screen_rating",
    "escort_start", "escort_done", "escort_fail", "escort_none", "escort_off", "vip_start",
    "vip_clear", "vip_fell", "vip_clock_out", "extraction_open", "extraction_none", "raid_start",
    "raid_clear", "raid_clock_out", "objective_off", "objective_wait", "objective_loss",
    "objective_win", "objective_again",
    "private_kick", "robot_stuck", "robot_unstuck", "modifiers",
    "wave_credit_clear", "revive", "no_respawn_wipe", "gauntlet_wave_start", "gauntlet_wave_clear",
    "gauntlet_wipe", "gauntlet_new_run", "gauntlet_paid", "gauntlet_pick",
    "gauntlet_api_failed", "gauntlet_api_choice_failed", "gauntlet_fallback", "gauntlet_squad",
    "gauntlet_join", "gauntlet_late", "gauntlet_left", "gauntlet_squad_gone", "gauntlet_spare_part", "gauntlet_wave_stuck", "player_join", "player_leave",
    "season_start", "share_levels", "weapon_ranks_kept",
    "map_start", "map_end", "plugin_start"
};

ConVar g_CvarRenownTrace;
StringMap g_RenownTraceKindSet;
JSONArray g_RenownTraceEvents;
JSONArray g_RenownTraceLines;
int g_RenownTraceDropped;
bool g_RenownTraceBusy;
float g_RenownTraceSentAt;
float g_RenownTraceReportNext[MAXPLAYERS + 1];
// The log each stream reads (0 the error log, 1 the main log) and how far.
char g_RenownTraceLog[RENOWN_TRACE_STREAMS][32];
int g_RenownTraceLogAt[RENOWN_TRACE_STREAMS];
bool g_RenownTraceLogMoved;

void InitRenownTrace()
{
    g_CvarRenownTrace = CreateConVar("renown_trace", "1", "Send this server's game events and error log lines to renown.tf for staff to trace reports (1 on, 0 off)", FCVAR_NONE, true, 0.0, true, 1.0);
    RegConsoleCmd("sm_report", Command_RenownReport, "Report a problem to staff: !report <what went wrong>");
    HookEvent("player_disconnect", Event_RenownTraceDisconnect, EventHookMode_Pre);
    g_RenownTraceKindSet = new StringMap();
    for (int index = 0; index < sizeof(g_RenownTraceKinds); index++)
    {
        g_RenownTraceKindSet.SetValue(g_RenownTraceKinds[index], true);
    }
    LoadRenownTraceLogs();
    ShipRenownTrace("plugin_start", RENOWN_PLUGIN_VERSION);
    CreateTimer(RENOWN_TRACE_EVERY, Timer_RenownTrace, _, TIMER_REPEAT);
}

void RenownTraceMapStart()
{
    char map[64];
    GetCurrentMap(map, sizeof(map));
    ShipRenownTrace("map_start", map);
}

void RenownTraceMapEnd()
{
    ShipRenownTrace("map_end", "");
    // The errors of this map leave with it, not with the next one's.
    ReadRenownTraceLogs();
    SendRenownTrace();
}

// Called by RenownTrace for every moment; keeps the listed ones.
void ShipRenownTrace(const char[] kind, const char[] detail)
{
    bool wanted;
    if (g_RenownTraceKindSet == null || !g_RenownTraceKindSet.GetValue(kind, wanted))
    {
        return;
    }
    if (g_RenownTraceEvents == null)
    {
        g_RenownTraceEvents = new JSONArray();
    }
    if (g_RenownTraceEvents.Length >= RENOWN_TRACE_MAX_EVENTS)
    {
        g_RenownTraceDropped++;
        return;
    }
    JSONObject event = new JSONObject();
    event.SetInt("at", GetTime());
    event.SetString("event", kind);
    event.SetString("level", IsRenownTraceTrouble(kind) ? "warn" : "info");
    if (detail[0] != '\0')
    {
        event.SetString("message", detail);
    }
    char map[64];
    if (GetRenownTraceMap(map, sizeof(map)))
    {
        event.SetString("map", map);
    }
    char steamId[32];
    if (GetRenownTraceSteamId(GetRenownTraceClient(detail), steamId, sizeof(steamId)))
    {
        event.SetString("steamId", steamId);
    }
    char matchId[72];
    if (GetRenownTraceMatchId(matchId, sizeof(matchId)))
    {
        event.SetString("matchId", matchId);
    }
    g_RenownTraceEvents.Push(event);
    delete event;
    // The end of a run goes out at once, with the rewards it paid.
    if (StrEqual(kind, "run_end"))
    {
        SendRenownTrace();
    }
}

bool IsRenownTraceTrouble(const char[] kind)
{
    return StrContains(kind, "fail") != -1 || StrContains(kind, "lost") != -1 || StrContains(kind, "loss") != -1
        || StrContains(kind, "wipe") != -1 || StrContains(kind, "none") != -1 || StrContains(kind, "stuck") != -1
        || StrContains(kind, "fallback") != -1 || StrContains(kind, "kick") != -1 || StrEqual(kind, "vip_fell");
}

// The client a moment names ("client=3 ..."), or 0.
int GetRenownTraceClient(const char[] detail)
{
    int at = StrContains(detail, "client=");
    if (at == -1)
    {
        return 0;
    }
    int client = StringToInt(detail[at + 7]);
    return client >= 1 && client <= MaxClients ? client : 0;
}

bool GetRenownTraceSteamId(int client, char[] steamId, int size)
{
    return client >= 1 && client <= MaxClients && IsClientInGame(client) && !IsFakeClient(client)
        && GetClientAuthId(client, AuthId_SteamID64, steamId, size, true);
}

// The run on this map: its id is the map and the time it started
// ("mvm_coaltown_advanced-1765700000"), the match id the site shows.
bool GetRenownTraceMatchId(char[] matchId, int size)
{
    char map[64];
    GetRenownTraceMap(map, sizeof(map));
    int mapLength = strlen(map);
    int length = strlen(g_RunId);
    if (mapLength < 2 || mapLength > 48 || length <= mapLength + 9 || length > mapLength + 12
        || strncmp(g_RunId, map, mapLength) != 0 || g_RunId[mapLength] != '-')
    {
        return false;
    }
    for (int index = 0; index < length; index++)
    {
        int character = g_RunId[index];
        bool digit = character >= '0' && character <= '9';
        bool ok = index > mapLength ? digit : index == mapLength || digit || character == '_' || (character >= 'a' && character <= 'z');
        if (!ok)
        {
            return false;
        }
    }
    strcopy(matchId, size, g_RunId);
    return true;
}

public Action Event_RenownTraceDisconnect(Event event, const char[] name, bool dontBroadcast)
{
    int client = GetClientOfUserId(event.GetInt("userid"));
    if (client >= 1 && client <= MaxClients)
    {
        g_RenownTraceReportNext[client] = 0.0;
        ForgetRenownReport(client);
        char reason[128];
        event.GetString("reason", reason, sizeof(reason));
        RenownTrace("player_leave", "client=%d reason=%s", client, reason);
    }
    return Plugin_Continue;
}

void TraceRenownPlayerJoin(int client)
{
    if (!IsFakeClient(client))
    {
        RenownTrace("player_join", "client=%d", client);
    }
}

// A contract's progress each time it passes a quarter of its target.
void TraceRenownContractStep(int client, int contract, int amount)
{
    int target = g_ContractTarget[contract];
    int progress = g_ContractProgress[client][contract];
    if (target > 0 && amount > 0 && progress * 4 / target > (progress - amount) * 4 / target)
    {
        RenownTrace("contract_progress", "client=%d contract=%s progress=%d target=%d", client, g_ContractIds[contract], progress, target);
    }
}

public Action Timer_RenownTrace(Handle timer)
{
    ReadRenownTraceLogs();
    SendRenownTrace();
    return Plugin_Continue;
}

// ---- Sending ------------------------------------------------------------------

void AddRenownTraceBuild(JSONObject payload)
{
    JSONObject build = new JSONObject();
    build.SetString("version", RENOWN_PLUGIN_VERSION);
    if (strlen(RENOWN_BUILD_COMMIT) == 40)
    {
        build.SetString("commit", RENOWN_BUILD_COMMIT);
    }
    payload.Set("build", build);
    delete build;
}

void SendRenownTrace()
{
    if (g_RenownTraceEvents == null)
    {
        g_RenownTraceEvents = new JSONArray();
    }
    if (g_RenownTraceLines == null)
    {
        g_RenownTraceLines = new JSONArray();
    }
    int events = g_RenownTraceEvents.Length;
    if ((events == 0 && g_RenownTraceLines.Length == 0) || g_CvarRenownTrace == null || !g_CvarRenownTrace.BoolValue)
    {
        return;
    }
    // One batch at a time, unless the last never answered.
    if (g_RenownTraceBusy && GetEngineTime() - g_RenownTraceSentAt < 60.0)
    {
        return;
    }
    char url[256], token[256], serverId[64];
    if (!GetRenownServerEndpoint("/server-trace", url, sizeof(url), token, sizeof(token), serverId, sizeof(serverId)) || serverId[0] == '\0')
    {
        return;
    }
    char map[64], matchId[72];
    GetRenownTraceMap(map, sizeof(map));
    if (g_RenownTraceDropped > 0 && events < RENOWN_TRACE_MAX_EVENTS)
    {
        JSONObject note = new JSONObject();
        note.SetInt("at", GetTime());
        note.SetString("event", "trace_dropped");
        note.SetString("level", "warn");
        char text[64];
        FormatEx(text, sizeof(text), "%d events over the batch limit were not kept", g_RenownTraceDropped);
        note.SetString("message", text);
        note.SetString("map", map);
        g_RenownTraceEvents.Push(note);
        delete note;
        g_RenownTraceDropped = 0;
    }
    JSONObject payload = new JSONObject();
    payload.SetString("serverId", serverId);
    payload.SetString("map", map);
    if (GetRenownTraceMatchId(matchId, sizeof(matchId)))
    {
        payload.SetString("matchId", matchId);
    }
    payload.SetString("plugin", g_Mode == Mode_Aot ? "aot" : "renown");
    AddRenownTraceBuild(payload);
    payload.Set("events", g_RenownTraceEvents);
    payload.Set("lines", g_RenownTraceLines);
    delete g_RenownTraceEvents;
    delete g_RenownTraceLines;
    g_RenownTraceEvents = new JSONArray();
    g_RenownTraceLines = new JSONArray();
    HTTPRequest request = NewRenownServerRequest(url, token);
    request.ConnectTimeout = 5;
    request.Timeout = 15;
    g_RenownTraceBusy = true;
    g_RenownTraceSentAt = GetEngineTime();
    request.Post(payload, OnRenownTraceSent);
    delete payload;
}

public void OnRenownTraceSent(HTTPResponse response, any value)
{
    g_RenownTraceBusy = false;
}

#include "renown/trace_logs.inc"

// ---- !report --------------------------------------------------------------------

public Action Command_RenownReport(int client, int args)
{
    if (client == 0)
    {
        RenownReply(client, "Reports are filed in game: {cmd}!report <what went wrong>{reset}");
        return Plugin_Handled;
    }
    char text[500];
    GetCmdArgString(text, sizeof(text));
    StripQuotes(text);
    TrimString(text);
    if (strlen(text) < 3)
    {
        RenownReply(client, "Tell staff what went wrong: {cmd}!report <what happened>{reset}");
        RenownReply(client, "This match and server go with the report");
        return Plugin_Handled;
    }
    float now = GetEngineTime();
    if (now < g_RenownTraceReportNext[client])
    {
        RenownReply(client, "{error}One report a minute.{reset} Add more at {value}renown.tf/report{reset}");
        return Plugin_Handled;
    }
    char url[256], token[256], serverId[64], steamId[32];
    if (!GetRenownServerEndpoint("/server-report", url, sizeof(url), token, sizeof(token), serverId, sizeof(serverId)) || serverId[0] == '\0')
    {
        RenownReply(client, "{error}Reports are off on this server.{reset} Use {value}renown.tf/report{reset}");
        return Plugin_Handled;
    }
    if (!GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true))
    {
        RenownReply(client, "{error}Steam has not confirmed you yet.{reset} Try again in a moment");
        return Plugin_Handled;
    }
    g_RenownTraceReportNext[client] = now + RENOWN_TRACE_REPORT_GAP;
    JSONObject payload = new JSONObject();
    payload.SetString("serverId", serverId);
    payload.SetString("steamId", steamId);
    payload.SetString("text", text);
    KeepRenownReport(client, text);
    payload.SetString("id", g_RenownReportId[client]);
    char name[65], map[64], matchId[72];
    GetClientName(client, name, sizeof(name));
    payload.SetString("name", name);
    GetRenownTraceMap(map, sizeof(map));
    payload.SetString("map", map);
    if (GetRenownTraceMatchId(matchId, sizeof(matchId)))
    {
        payload.SetString("matchId", matchId);
    }
    if (g_Wave >= 0 && g_Wave <= 999)
    {
        payload.SetInt("wave", g_Wave);
    }
    AddRenownTraceBuild(payload);
    HTTPRequest request = NewRenownServerRequest(url, token);
    request.ConnectTimeout = 5;
    request.Timeout = 10;
    request.Post(payload, OnRenownReportSent, GetClientUserId(client));
    delete payload;
    // What led up to it goes out now, not in 15 seconds.
    ReadRenownTraceLogs();
    SendRenownTrace();
    return Plugin_Handled;
}

public void OnRenownReportSent(HTTPResponse response, any userId)
{
    int client = GetClientOfUserId(userId);
    if (client == 0)
    {
        return;
    }
    char reportId[16];
    JSONObject data = response.Status == HTTPStatus_Created ? view_as<JSONObject>(response.Data) : null;
    if (data == null || !data.GetString("reportId", reportId, sizeof(reportId)))
    {
        g_RenownTraceReportNext[client] = 0.0;
        RenownReply(client, "{error}Report not sent.{reset} Try again, or use {value}renown.tf/report{reset}");
        return;
    }
    ForgetRenownReport(client);
    RenownReply(client, "Report {value}%s{reset} sent to staff with this match", reportId);
    RenownReply(client, "Quote that number if you follow up");
}
#else
void InitRenownTrace()
{
}

void RenownTraceMapStart()
{
}

void RenownTraceMapEnd()
{
}

void ShipRenownTrace(const char[] kind, const char[] detail)
{
    #pragma unused kind, detail
}

void TraceRenownPlayerJoin(int client)
{
    #pragma unused client
}

void TraceRenownContractStep(int client, int contract, int amount)
{
    #pragma unused client, contract, amount
}
#endif

#if defined RENOWN_TESTS
#include <testing>

// A moment and a log line keep the map they happened on.
public void RenownTest_TraceMap()
{
    char saved[64], now[64], map[64];
    strcopy(saved, sizeof(saved), g_RenownTraceMap);
    GetCurrentMap(now, sizeof(now));

    g_RenownTraceMap[0] = '\0';
    AssertTrue("before the first map start there is a map", GetRenownTraceMap(map, sizeof(map)));
    AssertStrEq("the one the game names", map, now);
    strcopy(g_RenownTraceMap, sizeof(g_RenownTraceMap), "mvm_renown_last");
    GetRenownTraceMap(map, sizeof(map));
    AssertStrEq("until the next map starts it is the last one", map, "mvm_renown_last");
#if defined _ripext_included_
    JSONObject line = NewRenownTraceLine("errors_20261230.log", "Exception reported");
    KeepRenownTraceMap();
    map[0] = '\0';
    line.GetString("map", map, sizeof(map));
    delete line;
    AssertStrEq("a waiting log line keeps the last map", map, "mvm_renown_last");
#endif
    KeepRenownTraceMap();
    GetRenownTraceMap(map, sizeof(map));
    AssertStrEq("and then the new one", map, now);

    strcopy(g_RenownTraceMap, sizeof(g_RenownTraceMap), saved);
}
#endif
