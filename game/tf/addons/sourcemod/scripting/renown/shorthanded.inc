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
// A merc who dropped before the squad began the run's first wave left no run:
// their seat is held and opens the same way, but no leave is reported.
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
// True when the merc dropped before the run's first wave: no leave.
bool g_SeatEarly[RENOWN_SEAT_MAX];
int g_SeatCount;
// Seats that opened in this run and are still empty, for the heartbeat.
int g_SeatsOpened;
// For the updater, a plugin of its own: it waits while a seat is held (#698).
ConVar g_CvarSeatsHeld;

void CreateRenownSeatHoldConVars()
{
    g_CvarReconnectGrace = CreateConVar("renown_reconnect_grace", "180", "Seconds a merc who drops out of a squad run keeps their seat before it opens for a reinforcement (0 = seats open at once)", _, true, 0.0, true, 600.0);
    g_CvarSeatsHeld = CreateConVar("renown_seats_held", "0", "Seats held now for mercs who dropped out of a squad run (set by Renown; no update goes in while one is held)", FCVAR_DONTRECORD);
}

// Seats held in a squad run. Not a full server's slots: no run waits there.
int CountRenownRunSeats()
{
    int seats = 0;
    for (int index = 0; index < g_SeatCount; index++)
    {
        seats += g_SeatFullOnly[index] ? 0 : 1;
    }
    return seats;
}

void ShareRenownSeatsHeld()
{
    int seats = CountRenownRunSeats();
    if (g_CvarSeatsHeld != null && g_CvarSeatsHeld.IntValue != seats)
    {
        g_CvarSeatsHeld.IntValue = seats;
    }
}

void InitRenownSeatHold()
{
    HookEvent("player_disconnect", Event_RenownSeatDisconnect, EventHookMode_Pre);
    HookEvent("player_team", Event_RenownSeatTeam, EventHookMode_Post);
    RegAdminCmd("sm_renown_seats", CommandRenownSeats, ADMFLAG_GENERIC, "List the seats held for mercs who dropped out of the run");
    CreateTimer(RENOWN_SEAT_TICK, Timer_RenownSeatTick, _, TIMER_REPEAT);
    InitRenownAfkKick();
    InitRenownUpgradeList();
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
        g_SeatEarly[moved] = g_SeatEarly[moved + 1];
    }
    ShareRenownSeatsHeld();
}

// The most mercs the server takes: TF2 turns away anyone past it.
int GetRenownSeatCapacity()
{
    return GetRenownMaxMercs();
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

// A run is set up at every map start. Until the squad begins its first wave
// nobody can leave it.
bool IsRenownSeatDropEarly()
{
    return GetRenownRunWaveBegun() == 0;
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
    if (NoteRenownHeldSeatDrop(steamId, crashed))
    {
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
        if (!IsRenownSeatDropEarly())
        {
            GetRenownSeatLeaveReason(afk, crashed, leave, sizeof(leave));
        }
        OpenRenownSeat(steamId, name, leave);
        return;
    }
    strcopy(g_SeatSteamIds[g_SeatCount], sizeof(g_SeatSteamIds[]), steamId);
    GetClientName(client, g_SeatNames[g_SeatCount], sizeof(g_SeatNames[]));
    g_SeatSince[g_SeatCount] = GetTime();
    g_SeatFullOnly[g_SeatCount] = !squad;
    g_SeatCrashed[g_SeatCount] = crashed;
    g_SeatEarly[g_SeatCount] = squad && IsRenownSeatDropEarly();
    g_SeatCount++;
    ShareRenownSeatsHeld();
    int minutes = (grace + 59) / 60;
    RenownChatAll("{value}%N{reset}'s %s is held {value}%d min{reset}", client, squad ? "seat" : "slot", minutes);
    LogMessage("Renown holds a %s for %s for %d s (%s)", squad ? "seat" : "full server's slot", steamId, grace, reason);
    SyncRenownServerHeartbeat();
}

// A merc whose seat is held drops again: spectator first, then the connection
// went, a crash all the same. False when no seat is held for them.
bool NoteRenownHeldSeatDrop(const char[] steamId, bool crashed)
{
    int held = FindRenownSeatHold(steamId);
    if (held == -1)
    {
        return false;
    }
    g_SeatCrashed[held] = g_SeatCrashed[held] || crashed;
    return true;
}

public Action Event_RenownSeatDisconnect(Event event, const char[] name, bool dontBroadcast)
{
    int client = GetClientOfUserId(event.GetInt("userid"));
    if (client < 1 || !IsClientInGame(client) || IsFakeClient(client))
    {
        return Plugin_Continue;
    }
    // Moved out for being AFK: the seat opens at once (afk_kick.inc).
    if (WasRenownAfkMovedOut(client))
    {
        return Plugin_Continue;
    }
    char reason[128];
    event.GetString("reason", reason, sizeof(reason));
    bool crashed = IsRenownCrashReason(reason);
    if (GetClientTeam(client) != RenownMercTeam())
    {
        // In spectator: only a seat held already is theirs (#512).
        char steamId[32];
        if (GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true))
        {
            NoteRenownHeldSeatDrop(steamId, crashed);
        }
        return Plugin_Continue;
    }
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
    if (team == RenownMercTeam())
    {
        NoteRenownAfkSlotTaken(client);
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
    ShareRenownSeatsHeld();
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
        if (!g_SeatEarly[index])
        {
            GetRenownSeatLeaveReason(afk, g_SeatCrashed[index], leave, sizeof(leave));
        }
        RemoveRenownSeatHold(index);
        OpenRenownSeat(steamId, seatName, leave);
    }
    return Plugin_Continue;
}

// The grace ran out: the seat is open for a reinforcement and the leave is
// reported once. No reason: they dropped before the first wave, no leave.
void OpenRenownSeat(const char[] steamId, const char[] seatName, const char[] reason)
{
    g_SeatsOpened++;
    RenownChatAll("{value}%s{reset}'s seat is open for the queue", seatName);
    if (reason[0] == '\0')
    {
        LogMessage("Renown opened the seat of %s (before the first wave, no leave)", steamId);
    }
    else
    {
        LogMessage("Renown opened the seat of %s (%s)", steamId, reason);
        ReportRenownLeaver(steamId, reason);
        RememberRenownSeatLeaver(steamId);
    }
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

// What the heartbeat and sm_renown_seats say about the seats.
#include "renown/seat_report.inc"
// Moves an AFK merc out and opens the seat at once.
#include "renown/afk_kick.inc"
// TF2's list of bought upgrades, sent in parts to a merc who comes back.
#include "renown/upgrade_list.inc"
