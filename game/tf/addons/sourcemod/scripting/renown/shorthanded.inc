#if defined _RENOWN_SHORTHANDED_INCLUDED
    #endinput
#endif
#define _RENOWN_SHORTHANDED_INCLUDED

// A merc drops out of a squad run (game-data short-handed.ts, conduct.ts).
//
// A crash or a lost connection is not an offence: the merc keeps their seat
// for renown_reconnect_grace seconds (3 min, as Dota 2 and Overwatch keep a
// seat for a reconnect). A stranger who would take it is turned away, the
// heartbeat lists it as held so the website offers Rejoin, and a return in
// time costs nothing. A merc who goes to spectator mid-run (AFK, or by hand)
// keeps the seat the same way.
//
// When the grace runs out, the seat opens: the API is told who left and why
// (reason "afk" for a merc still on the server, "crash" for a merc whose
// connection timed out, which costs nothing, else "left", which counts
// toward their queue cooldown) and the heartbeat reports the open seat, so
// the queue sends a reinforcement before it opens new servers. A reported
// merc who is back on the team in the same run takes the leave back (reason
// "back", once).
//
// Only squad runs: Missions, AOT and Gauntlet. A free-for-all Expedition is
// drop in, drop out.
//
// A full server is different: a merc who drops out of a full team keeps their
// slot for the same grace in any MvM mode, in a run or not (an
// Expedition, before the first wave, between runs). Strangers from the server
// browser are turned away until the merc is back or the grace runs out. Then
// the slot just opens: it is not a leave, and nobody is reported.
//
// A run that ends lets every held seat go without an offence; those mercs
// join the crew hold for the next run (crew.inc).

#define RENOWN_SEAT_MAX 10
#define RENOWN_SEAT_TICK 5.0

ConVar g_CvarReconnectGrace;

char g_SeatSteamIds[RENOWN_SEAT_MAX][32];
char g_SeatNames[RENOWN_SEAT_MAX][MAX_NAME_LENGTH];
// Unix time the merc dropped out.
int g_SeatSince[RENOWN_SEAT_MAX];
// True for a slot held only because the server was full (no squad run).
bool g_SeatFullOnly[RENOWN_SEAT_MAX];
// True when the merc's connection timed out (a crash, not a leave).
bool g_SeatCrashed[RENOWN_SEAT_MAX];
int g_SeatCount;
// Seats that opened in this run and are still empty, for the heartbeat.
int g_SeatsOpened;
// Steam IDs reported as leavers this run, until they are back on the team.
StringMap g_SeatLeavers;

void CreateRenownSeatHoldConVars()
{
    g_CvarReconnectGrace = CreateConVar("renown_reconnect_grace", "180", "Seconds a merc who drops out of a squad run keeps their seat before it opens for a reinforcement (0 = seats open at once)", _, true, 0.0, true, 600.0);
}

void InitRenownSeatHold()
{
    HookEvent("player_disconnect", Event_RenownSeatDisconnect, EventHookMode_Pre);
    HookEvent("player_team", Event_RenownSeatTeam, EventHookMode_Post);
    RegAdminCmd("sm_renown_seats", CommandRenownSeats, ADMFLAG_GENERIC, "List the seats held for mercs who dropped out of the run");
    CreateTimer(RENOWN_SEAT_TICK, Timer_RenownSeatTick, _, TIMER_REPEAT);
}

// A mode where the team plays as one squad: a Mission, AOT or Gauntlet. Not a
// free-for-all Expedition.
bool IsRenownSquadMode()
{
    return g_Mode != Mode_Expedition || IsRenownGauntletRun();
}

// A squad run in play: a seat in it matters to the team.
bool IsRenownSquadRun()
{
    return g_RunActive && IsRenownSquadMode();
}

int GetRenownReconnectGrace()
{
    return g_CvarReconnectGrace == null ? 180 : GetConVarInt(g_CvarReconnectGrace);
}

bool HasRenownSeatHolds()
{
    return g_SeatCount > 0;
}

int FindRenownSeatHold(const char[] steamId)
{
    for (int index = 0; index < g_SeatCount; index++)
    {
        if (StrEqual(g_SeatSteamIds[index], steamId))
        {
            return index;
        }
    }
    return -1;
}

void RemoveRenownSeatHold(int index)
{
    g_SeatCount--;
    for (int moved = index; moved < g_SeatCount; moved++)
    {
        strcopy(g_SeatSteamIds[moved], sizeof(g_SeatSteamIds[]), g_SeatSteamIds[moved + 1]);
        strcopy(g_SeatNames[moved], sizeof(g_SeatNames[]), g_SeatNames[moved + 1]);
        g_SeatSince[moved] = g_SeatSince[moved + 1];
        g_SeatFullOnly[moved] = g_SeatFullOnly[moved + 1];
        g_SeatCrashed[moved] = g_SeatCrashed[moved + 1];
    }
}

// A disconnect reason of a lost connection: the game crashed or the network
// went, which is no offence. TF2 says "... timed out" for it.
bool IsRenownCrashReason(const char[] reason)
{
    return StrContains(reason, "timed out", false) != -1;
}

// Why a seat opened, as the API takes it: "afk" for a merc still on the
// server, "crash" for one whose connection timed out, else "left".
void GetRenownSeatLeaveReason(bool connected, bool crashed, char[] reason, int maxlen)
{
    strcopy(reason, maxlen, connected ? "afk" : (crashed ? "crash" : "left"));
}

// The leavers reported this run start afresh: a map start, a run's end.
void ClearRenownSeatLeavers()
{
    if (g_SeatLeavers != null)
    {
        g_SeatLeavers.Clear();
    }
}

void RememberRenownSeatLeaver(const char[] steamId)
{
    if (g_SeatLeavers == null)
    {
        g_SeatLeavers = new StringMap();
    }
    g_SeatLeavers.SetValue(steamId, true);
}

// True once for a merc reported as a leaver this run, who is back now.
bool TakeBackRenownSeatLeave(const char[] steamId)
{
    return g_SeatLeavers != null && g_SeatLeavers.Remove(steamId);
}

// The most mercs the server takes: TF2 turns away anyone past it.
int GetRenownSeatCapacity()
{
    return g_CvarMvmMaxConnectedPlayers == null ? 6 : GetConVarInt(g_CvarMvmMaxConnectedPlayers);
}

// Slots taken: humans connected or loading (but except), and held slots of
// mercs who are not connected.
int CountRenownSlotsTaken(int except)
{
    int taken = 0;
    for (int other = 1; other <= MaxClients; other++)
    {
        if (other != except && IsRenownCrewHuman(other))
        {
            taken++;
        }
    }
    return taken + CountRenownCrewGone() + CountRenownSeatsGone();
}

// A mode where a full server keeps a dropped merc's slot: any MvM mode.
bool IsRenownFullSlotMode()
{
    return IsRenownMvmRuntime();
}

// Unix time the seat at index opens.
int GetRenownSeatHoldEnd(int index)
{
    return g_SeatSince[index] + GetRenownReconnectGrace();
}

// Holds the seat of a RED merc who dropped out of a squad run, or of a full
// server. A merc already held (spectator first, then a crash) keeps their
// first time. afk: they stay on the server, in spectator, so their slot is
// still theirs; only a squad run holds their seat in the team.
void HoldRenownSeat(int client, const char[] reason, bool afk, bool crashed = false)
{
    if (client < 1 || client > MaxClients || IsFakeClient(client))
    {
        return;
    }
    bool squad = IsRenownSquadRun();
    // The leaver is still connected here, so a full server counts them.
    if (!squad && (afk || !IsRenownFullSlotMode() || CountRenownSlotsTaken(0) < GetRenownSeatCapacity()))
    {
        return;
    }
    char steamId[32];
    if (!GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true))
    {
        return;
    }
    int held = FindRenownSeatHold(steamId);
    if (held != -1)
    {
        // Spectator first, then the connection went: a crash all the same.
        g_SeatCrashed[held] = g_SeatCrashed[held] || crashed;
        return;
    }
    int grace = GetRenownReconnectGrace();
    if (grace <= 0 || g_SeatCount >= RENOWN_SEAT_MAX)
    {
        if (!squad)
        {
            return;
        }
        // No hold: the seat opens at once.
        char name[MAX_NAME_LENGTH], leave[16];
        GetClientName(client, name, sizeof(name));
        GetRenownSeatLeaveReason(afk, crashed, leave, sizeof(leave));
        OpenRenownSeat(steamId, name, leave);
        return;
    }
    strcopy(g_SeatSteamIds[g_SeatCount], sizeof(g_SeatSteamIds[]), steamId);
    GetClientName(client, g_SeatNames[g_SeatCount], sizeof(g_SeatNames[]));
    g_SeatSince[g_SeatCount] = GetTime();
    g_SeatFullOnly[g_SeatCount] = !squad;
    g_SeatCrashed[g_SeatCount] = crashed;
    g_SeatCount++;
    int minutes = (grace + 59) / 60;
    RenownChatAll("{value}%N{reset}'s %s is held {value}%d min{reset}", client, squad ? "seat" : "slot", minutes);
    LogMessage("Renown holds a %s for %s for %d s (%s)", squad ? "seat" : "full server's slot", steamId, grace, reason);
    SyncRenownServerHeartbeat();
}

public Action Event_RenownSeatDisconnect(Event event, const char[] name, bool dontBroadcast)
{
    int client = GetClientOfUserId(event.GetInt("userid"));
    if (client < 1 || !IsClientInGame(client) || GetClientTeam(client) != RenownMercTeam())
    {
        return Plugin_Continue;
    }
    char reason[128];
    event.GetString("reason", reason, sizeof(reason));
    bool crashed = IsRenownCrashReason(reason);
    HoldRenownSeat(client, crashed ? "timed out" : "dropped out", false, crashed);
    return Plugin_Continue;
}

// RED to spectator mid-run: TF2's idle check, or by hand. Back to RED in time
// keeps the seat; the tick sees that. A merc new to RED mid-run fills an
// open seat; one reported as a leaver this run takes the leave back.
public void Event_RenownSeatTeam(Event event, const char[] name, bool dontBroadcast)
{
    if (event.GetBool("disconnect"))
    {
        return;
    }
    int client = GetClientOfUserId(event.GetInt("userid"));
    if (client < 1 || IsFakeClient(client))
    {
        return;
    }
    int team = event.GetInt("team");
    int oldTeam = event.GetInt("oldteam");
    if (oldTeam == RenownMercTeam() && team == view_as<int>(TFTeam_Spectator))
    {
        HoldRenownSeat(client, "went to spectator", true);
        return;
    }
    char steamId[32];
    if (team == RenownMercTeam() && IsRenownSquadRun() && GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true) && FindRenownSeatHold(steamId) == -1)
    {
        OnRenownSeatFilled();
        if (TakeBackRenownSeatLeave(steamId))
        {
            LogMessage("Renown takes back the leave of %s (back on the team)", steamId);
            ReportRenownLeaver(steamId, "back");
        }
    }
}

// The human client with this Steam ID, connected or still loading, or 0.
int FindRenownSeatClient(const char[] steamId)
{
    return FindRenownCrewClient(steamId);
}

bool IsRenownSeatTaken(const char[] steamId)
{
    int client = FindRenownSeatClient(steamId);
    return client != 0 && IsClientInGame(client) && GetClientTeam(client) == RenownMercTeam();
}

public Action Timer_RenownSeatTick(Handle timer)
{
    if (g_SeatCount == 0)
    {
        return Plugin_Continue;
    }
    bool squadRun = IsRenownSquadRun();
    int now = GetTime();
    for (int index = g_SeatCount - 1; index >= 0; index--)
    {
        if (!squadRun && !g_SeatFullOnly[index])
        {
            // The run ended without FinishRenownRun (a plugin reload, a test).
            RemoveRenownSeatHold(index);
            continue;
        }
        if (IsRenownSeatTaken(g_SeatSteamIds[index]))
        {
            RenownChatAll("{value}%s{reset} is back with the team", g_SeatNames[index]);
            RemoveRenownSeatHold(index);
            continue;
        }
        if (GetRenownSeatHoldEnd(index) > now)
        {
            continue;
        }
        if (g_SeatFullOnly[index])
        {
            // A full server's slot: it just opens, nobody is reported.
            RenownChatAll("{value}%s{reset}'s slot is open again", g_SeatNames[index]);
            LogMessage("Renown opened the full server's slot of %s", g_SeatSteamIds[index]);
            RemoveRenownSeatHold(index);
            SyncRenownServerHeartbeat();
            continue;
        }
        // Still on the server but not on RED: AFK in spectator.
        bool afk = FindRenownSeatClient(g_SeatSteamIds[index]) != 0;
        char steamId[32], seatName[MAX_NAME_LENGTH], leave[16];
        strcopy(steamId, sizeof(steamId), g_SeatSteamIds[index]);
        strcopy(seatName, sizeof(seatName), g_SeatNames[index]);
        GetRenownSeatLeaveReason(afk, g_SeatCrashed[index], leave, sizeof(leave));
        RemoveRenownSeatHold(index);
        OpenRenownSeat(steamId, seatName, leave);
    }
    return Plugin_Continue;
}

// The grace ran out: the seat is open for a reinforcement and the leave is
// reported once.
void OpenRenownSeat(const char[] steamId, const char[] seatName, const char[] reason)
{
    g_SeatsOpened++;
    RenownChatAll("{value}%s{reset}'s seat is open for the queue", seatName);
    LogMessage("Renown opened the seat of %s (%s)", steamId, reason);
    ReportRenownLeaver(steamId, reason);
    RememberRenownSeatLeaver(steamId);
    SyncRenownServerHeartbeat();
}

// A merc who joins RED mid-run fills an open seat.
void OnRenownSeatFilled()
{
    if (g_SeatsOpened > 0)
    {
        g_SeatsOpened--;
    }
}

// Called by FinishRenownRun after the crew is set: held seats go without an
// offence, and their mercs keep a slot for the next run with the crew.
// A full server's slot outlives the run: its grace still runs.
void OnRenownSeatHoldRunEnded()
{
    for (int index = g_SeatCount - 1; index >= 0; index--)
    {
        if (!g_SeatFullOnly[index])
        {
            AddRenownCrewMember(g_SeatSteamIds[index]);
            RemoveRenownSeatHold(index);
        }
    }
    g_SeatsOpened = 0;
    ClearRenownSeatLeavers();
}

// Held seats whose merc is not connected at all: the admission check counts
// them as taken. A merc who is also crew is counted there.
int CountRenownSeatsGone()
{
    int gone = 0;
    for (int index = 0; index < g_SeatCount; index++)
    {
        if (FindRenownSeatClient(g_SeatSteamIds[index]) == 0 && !IsRenownCrewHeldFor(g_SeatSteamIds[index]))
        {
            gone++;
        }
    }
    return gone;
}

// Seconds until the last held seat opens, 0 when none is held.
int GetRenownSeatHoldLeft()
{
    int last = 0;
    for (int index = 0; index < g_SeatCount; index++)
    {
        int end = GetRenownSeatHoldEnd(index);
        last = end > last ? end : last;
    }
    int left = last - GetTime();
    return left > 0 ? left : 0;
}

// The seats of a squad run still open, for the heartbeat: opened this run,
// and no more than are really empty.
int GetRenownOpenRedSlots()
{
    if (!IsRenownSquadRun() || g_SeatsOpened <= 0)
    {
        return 0;
    }
    int capacity = GetRenownSeatCapacity();
    int taken = g_SeatCount;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownCrewHuman(client))
        {
            taken++;
        }
    }
    int empty = capacity - taken;
    int open = empty < g_SeatsOpened ? empty : g_SeatsOpened;
    if (open < 0)
    {
        return 0;
    }
    return open > 10 ? 10 : open;
}

// The run id as the API takes it: lower case letters, digits, '_' and '-'.
void GetRenownApiRunId(char[] runId, int maxlen)
{
    strcopy(runId, maxlen, g_RunId);
    int length = strlen(runId);
    for (int i = 0; i < length; i++)
    {
        int c = CharToLower(runId[i]);
        runId[i] = ((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '_' || c == '-') ? c : '-';
    }
    if (length > 64)
    {
        runId[64] = '\0';
    }
}

public Action CommandRenownSeats(int client, int args)
{
    if (g_SeatCount == 0)
    {
        RenownReply(client, "No seats held, {value}%d{reset} open this run", GetRenownOpenRedSlots());
        return Plugin_Handled;
    }
    int now = GetTime();
    for (int index = 0; index < g_SeatCount; index++)
    {
        RenownConsole(client, "%s (%s): held %d s more", g_SeatNames[index], g_SeatSteamIds[index], GetRenownSeatHoldEnd(index) - now);
    }
    if (GetCmdReplySource() == SM_REPLY_TO_CHAT)
    {
        RenownReply(client, "Sent to your console");
    }
    return Plugin_Handled;
}

#if defined _ripext_included_
// Adds the held seats to a heartbeat's held list. Answers when the last one
// opens, 0 when none was added.
int AddRenownSeatsHeld(JSONArray held)
{
    int last = 0;
    for (int index = 0; index < g_SeatCount; index++)
    {
        if (!IsRenownSeatTaken(g_SeatSteamIds[index]) && !IsRenownCrewHeldFor(g_SeatSteamIds[index]) && held.Length < RENOWN_SEAT_MAX)
        {
            held.PushString(g_SeatSteamIds[index]);
            int end = GetRenownSeatHoldEnd(index);
            last = end > last ? end : last;
        }
    }
    return last;
}

// The run a heartbeat reports: in progress or not, its wave, and the open
// seats of a squad run that the queue may fill.
void AddRenownRunFields(JSONObject payload)
{
    payload.SetBool("runInProgress", g_RunActive);
    if (!g_RunActive)
    {
        return;
    }
    payload.SetInt("wave", g_Wave < 0 ? 0 : (g_Wave > 10000 ? 10000 : g_Wave));
    payload.SetInt("waves", g_TotalWaves < 0 ? 0 : (g_TotalWaves > 10000 ? 10000 : g_TotalWaves));
    payload.SetInt("openRedSlots", GetRenownOpenRedSlots());
}

// Tells the API a merc left the run; it counts once per run.
void ReportRenownLeaver(const char[] steamId, const char[] reason)
{
    char url[256], token[256], serverId[64], runId[72];
    if (!GetRenownServerEndpoint("/server-leaver", url, sizeof(url), token, sizeof(token), serverId, sizeof(serverId)) || serverId[0] == '\0')
    {
        return;
    }
    GetRenownApiRunId(runId, sizeof(runId));
    if (runId[0] == '\0')
    {
        return;
    }
    JSONObject payload = new JSONObject();
    payload.SetString("reason", reason);
    payload.SetString("runId", runId);
    payload.SetString("serverId", serverId);
    payload.SetString("steamId", steamId);
    HTTPRequest request = NewRenownServerRequest(url, token);
    request.Post(payload, OnRenownLeaverResponse, 0);
    delete payload;
}

public void OnRenownLeaverResponse(HTTPResponse response, any value)
{
    if (!IsRenownHttpSuccess(response))
    {
        LogError("Renown leaver report failed with HTTP status %d", response.Status);
        return;
    }
    LogMessage("Renown leaver report answered HTTP %d", response.Status);
}
#else
void ReportRenownLeaver(const char[] steamId, const char[] reason)
{
}
#endif
