#if defined _RENOWN_CREW_INCLUDED
    #endinput
#endif
#define _RENOWN_CREW_INCLUDED

// Crew continuity: the mercs who finish a run together stay together for the
// next one. When a run ends, the RED humans on the server become its crew.
// For renown_crew_hold seconds the server keeps a slot for every crew member
// who is not on it: through the map change, after a crash, or after a trip to
// the website. A stranger who would take a held slot is turned away. The
// heartbeat tells the API whose slots are held, so the queue counts them as
// taken and the Play screen offers each missing merc the way back.
//
// The hold ends early once no crew member has been connected for a minute:
// nobody is coming back to an empty server, and it should not stay closed.

// A full Expedition (#1215). The API takes 64 in crewHeld (game-server-schemas.ts).
#define RENOWN_CREW_MAX 32
#define RENOWN_CREW_EMPTY_GRACE 60
#define RENOWN_CREW_TICK 5.0

ConVar g_CvarCrewHold;

// These survive map changes on purpose: the crew outlives the map it
// finished.
char g_CrewSteamIds[RENOWN_CREW_MAX][32];
// True once a tick saw the member gone, so their return can be announced.
bool g_CrewAway[RENOWN_CREW_MAX];
int g_CrewCount;
// Unix time the hold ends; 0 when there is none.
int g_CrewHoldUntil;
// Unix time a crew member was last seen connected.
int g_CrewLastSeenAt;

void CreateRenownCrewConVars()
{
    g_CvarCrewHold = CreateConVar("renown_crew_hold", "300", "Seconds after a run ends that the server keeps a slot for each merc of that run who is not on it (0 = off)", _, true, 0.0, true, 900.0);
}

void InitRenownCrew()
{
    RegAdminCmd("sm_renown_crew_release", CommandRenownCrewRelease, ADMFLAG_CHANGEMAP, "Let go of the slots held for the last run's mercs");
    // Not tied to the map: the hold runs through map changes.
    CreateTimer(RENOWN_CREW_TICK, Timer_RenownCrewTick, _, TIMER_REPEAT);
}

bool IsRenownCrewHoldActive()
{
    return g_CrewCount > 0 && g_CrewHoldUntil > GetTime();
}

void ClearRenownCrew()
{
    g_CrewCount = 0;
    g_CrewHoldUntil = 0;
    g_CrewLastSeenAt = 0;
}

int FindRenownCrewMember(const char[] steamId)
{
    for (int index = 0; index < g_CrewCount; index++)
    {
        if (StrEqual(g_CrewSteamIds[index], steamId))
        {
            return index;
        }
    }
    return -1;
}

bool IsRenownCrewHuman(int client)
{
    return IsClientConnected(client) && !IsFakeClient(client) && !IsClientSourceTV(client) && !IsClientReplay(client);
}

// The connected client with this Steam ID, or 0. A client that is still
// loading counts: during a map change the whole crew is loading. Its Steam ID
// may not be validated yet, which is fine for counting.
int FindRenownCrewClient(const char[] steamId)
{
    char other[32];
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownCrewHuman(client) && GetClientAuthId(client, AuthId_SteamID64, other, sizeof(other), false) && StrEqual(other, steamId))
        {
            return client;
        }
    }
    return 0;
}

// Called by FinishRenownRun once a run is over: the RED humans on the server
// become the crew of the next run.
void OnRenownCrewRunEnded()
{
    ClearRenownCrew();
    int hold = g_CvarCrewHold == null ? 0 : GetConVarInt(g_CvarCrewHold);
    if (hold <= 0)
    {
        return;
    }
    char steamId[32];
    for (int client = 1; client <= MaxClients && g_CrewCount < RENOWN_CREW_MAX; client++)
    {
        if (!IsClientInGame(client) || IsFakeClient(client) || IsClientSourceTV(client) || IsClientReplay(client))
        {
            continue;
        }
        if (GetClientTeam(client) != RenownMercTeam())
        {
            continue;
        }
        if (!GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true) || FindRenownCrewMember(steamId) != -1)
        {
            continue;
        }
        strcopy(g_CrewSteamIds[g_CrewCount], sizeof(g_CrewSteamIds[]), steamId);
        g_CrewAway[g_CrewCount] = false;
        g_CrewCount++;
    }
    if (g_CrewCount == 0)
    {
        return;
    }
    int now = GetTime();
    g_CrewHoldUntil = now + hold;
    g_CrewLastSeenAt = now;
    if (g_CrewCount >= 2)
    {
        int minutes = (hold + 59) / 60;
        RenownChatAll("Team stays together, slots held {value}%d min{reset}", minutes);
    }
}

// A merc whose seat was held when the run ended (shorthanded.inc) keeps a
// slot for the next run with the crew. Starts the hold when nobody else made
// the crew.
void AddRenownCrewMember(const char[] steamId)
{
    int hold = g_CvarCrewHold == null ? 0 : GetConVarInt(g_CvarCrewHold);
    if (hold <= 0 || g_CrewCount >= RENOWN_CREW_MAX || FindRenownCrewMember(steamId) != -1)
    {
        return;
    }
    strcopy(g_CrewSteamIds[g_CrewCount], sizeof(g_CrewSteamIds[]), steamId);
    g_CrewAway[g_CrewCount] = true;
    g_CrewCount++;
    if (g_CrewHoldUntil <= GetTime())
    {
        g_CrewHoldUntil = GetTime() + hold;
        g_CrewLastSeenAt = GetTime();
    }
}

// Keeps no slot for this merc any more (afk_kick.inc).
void RemoveRenownCrewMember(const char[] steamId)
{
    int index = FindRenownCrewMember(steamId);
    if (index == -1)
    {
        return;
    }
    g_CrewCount--;
    for (int moved = index; moved < g_CrewCount; moved++)
    {
        strcopy(g_CrewSteamIds[moved], sizeof(g_CrewSteamIds[]), g_CrewSteamIds[moved + 1]);
        g_CrewAway[moved] = g_CrewAway[moved + 1];
    }
}

// True while the crew hold keeps a slot for this merc.
bool IsRenownCrewHeldFor(const char[] steamId)
{
    return IsRenownCrewHoldActive() && FindRenownCrewMember(steamId) != -1;
}

// Turns away a stranger who would take a slot held for the crew, or for a
// merc who dropped out of the run in play or out of a full server
// (shorthanded.inc). Called once the
// client's Steam ID is validated, before it has loaded the map.
void CheckRenownCrewAdmission(int client)
{
    if ((!IsRenownCrewHoldActive() && !HasRenownSeatHolds()) || client < 1 || client > MaxClients || !IsRenownCrewHuman(client))
    {
        return;
    }
    char steamId[32];
    if (!GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true))
    {
        return;
    }
    if (IsRenownCrewHeldFor(steamId) || FindRenownSeatHold(steamId) != -1)
    {
        return;
    }
    if (CountRenownSlotsTaken(client) < GetRenownSeatCapacity())
    {
        return;
    }
    int left = IsRenownCrewHoldActive() ? g_CrewHoldUntil - GetTime() : 0;
    int seatsLeft = GetRenownSeatHoldLeft();
    left = seatsLeft > left ? seatsLeft : left;
    int minutes = (left + 59) / 60;
    KickClient(client, "The open slots are held for mercs coming back to their team. Try again in %d min, or queue from Play on renown.tf", minutes < 1 ? 1 : minutes);
}

// Crew members who are not connected at all.
int CountRenownCrewGone()
{
    if (!IsRenownCrewHoldActive())
    {
        return 0;
    }
    int gone = 0;
    for (int index = 0; index < g_CrewCount; index++)
    {
        if (FindRenownCrewClient(g_CrewSteamIds[index]) == 0)
        {
            gone++;
        }
    }
    return gone;
}

public Action Timer_RenownCrewTick(Handle timer)
{
    if (g_CrewCount == 0)
    {
        return Plugin_Continue;
    }
    int now = GetTime();
    if (g_CrewHoldUntil <= now)
    {
        ClearRenownCrew();
        return Plugin_Continue;
    }
    bool anyone = false;
    for (int index = 0; index < g_CrewCount; index++)
    {
        int client = FindRenownCrewClient(g_CrewSteamIds[index]);
        if (client == 0)
        {
            g_CrewAway[index] = true;
            continue;
        }
        anyone = true;
        if (g_CrewAway[index] && IsClientInGame(client))
        {
            g_CrewAway[index] = false;
            RenownChatAll("{value}%N{reset} is back with the team", client);
        }
    }
    if (anyone)
    {
        g_CrewLastSeenAt = now;
    }
    else if (now - g_CrewLastSeenAt >= RENOWN_CREW_EMPTY_GRACE)
    {
        LogMessage("Renown let go of the crew's held slots: nobody came back for %d seconds", RENOWN_CREW_EMPTY_GRACE);
        ClearRenownCrew();
    }
    return Plugin_Continue;
}

public Action CommandRenownCrewRelease(int client, int args)
{
    if (!IsRenownCrewHoldActive())
    {
        RenownReply(client, "No slots are held");
        return Plugin_Handled;
    }
    ClearRenownCrew();
    LogAction(client, -1, "\"%L\" opened the held crew slots", client);
    RenownReply(client, "Held slots are open again");
    SyncRenownServerHeartbeat();
    return Plugin_Handled;
}

#if defined _ripext_included_
// Crew members the heartbeat does not count as players: gone, or still
// loading in. The API counts their slots as taken.
bool IsRenownCrewMemberPlaying(const char[] steamId)
{
    int client = FindRenownCrewClient(steamId);
    return client != 0 && IsClientInGame(client) && GetClientTeam(client) >= 2;
}

// Adds the held slots to a heartbeat: crewHeld lists the Steam IDs of crew
// members the heartbeat does not count as players, and of mercs whose seat in
// the run is held (shorthanded.inc); crewHeldUntil when the last hold ends.
void AddRenownCrewHeld(JSONObject payload)
{
    JSONArray held = new JSONArray();
    int holdUntil = 0;
    if (IsRenownCrewHoldActive())
    {
        for (int index = 0; index < g_CrewCount; index++)
        {
            if (!IsRenownCrewMemberPlaying(g_CrewSteamIds[index]))
            {
                held.PushString(g_CrewSteamIds[index]);
                holdUntil = g_CrewHoldUntil;
            }
        }
    }
    int seatsUntil = AddRenownSeatsHeld(held);
    holdUntil = seatsUntil > holdUntil ? seatsUntil : holdUntil;
    if (held.Length > 0 && holdUntil > GetTime())
    {
        char until[32];
        FormatRenownIsoTime(holdUntil, until, sizeof(until));
        payload.Set("crewHeld", held);
        payload.SetString("crewHeldUntil", until);
    }
    delete held;
}
#endif
