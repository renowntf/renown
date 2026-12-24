#if defined _RENOWN_QUEUE_RUN_INCLUDED
    #endinput
#endif
#define _RENOWN_QUEUE_RUN_INCLUDED

// A queue run: the queue sent mercs to this server. The heartbeat answer
// names them ("queued" and "inbound", kept by inbound.inc as the roster), and
// once a merc it named is on the server, the server knows the mission is the
// queue's. That stays true through map and mission changes and lost waves,
// and ends once no merc has been on the server for RENOWN_CREW_EMPTY_GRACE
// seconds, the crew hold's own "nobody came back" wait (crew.inc). While it
// holds, auto_ready.inc can ready the mercs (renown_queue_auto_ready, off by
// default: they press F4, #333).
//
// The roster comes only from the API's answer on the server's own
// token-authenticated heartbeat. Nothing a client sends can add to it.
//
// A roster is fresh once an answer came to a heartbeat sent after the latest
// merc joined. A merc who joins makes the server send a heartbeat at once, at
// most one every RENOWN_QUEUE_HEARTBEAT_GAP seconds, so the answer that names
// them is seconds old instead of up to 30. With no answer (the API is down),
// the roster the server has counts again renown_inbound_hold seconds after
// the join, in a run already known as a queue run; a server that never heard
// from the queue is not a queue run at all, and its mercs press F4.

#define RENOWN_QUEUE_HEARTBEAT_GAP 5.0

bool g_QueueRun;
// The heartbeat sequence when the latest merc joined, and the unix time.
int g_QueueJoinSequence;
int g_QueueJoinAt;
// The sequence of the newest heartbeat the API answered.
int g_QueueAnswerSequence;
// Unix time the server was first seen without a merc; 0 while one is on.
int g_QueueEmptySince;
// Engine time the last heartbeat was sent, and whether an extra one waits.
float g_QueueHeartbeatSentAt = -1000.0;
bool g_QueueHeartbeatPending;

// A merc on the server, or one still loading in. A test build's stand-in
// counts too (tests.inc).
bool IsRenownQueueOccupant(int client)
{
    return IsRenownCrewHuman(client) || IsRenownPlayer(client);
}

// The client with this Steam ID, or 0: the crew's lookup, connected or still
// loading (crew.inc), and in a test build the stand-in the test gave it.
int FindRenownRosterClient(const char[] steamId)
{
#if defined RENOWN_TESTS
    int standIn = FindRenownTestRosterClient(steamId);
    if (standIn != 0)
    {
        return standIn;
    }
#endif
    return FindRenownCrewClient(steamId);
}

void StartRenownQueueRun()
{
    if (g_QueueRun)
    {
        return;
    }
    g_QueueRun = true;
    g_QueueEmptySince = 0;
    if (GetRenownAutoReadyRule() == RenownAutoReady_None)
    {
        LogMessage("Renown: the queue sent mercs to this server; each wave waits for their own F4");
    }
    else
    {
        LogMessage("Renown: the queue sent mercs to this server; the server readies them once they are all in");
    }
    RenownTrace("queue_run", "on=1");
}

void EndRenownQueueRun(const char[] reason)
{
    if (!g_QueueRun)
    {
        return;
    }
    g_QueueRun = false;
    g_QueueEmptySince = 0;
    LogMessage("Renown: the queue run on this server ended (%s)", reason);
    RenownTrace("queue_run", "on=0");
}

// After a roster was taken in: a merc it names who is on the server makes
// this a queue run.
void NoteRenownQueueRoster()
{
    for (int index = 0; index < g_InboundCount; index++)
    {
        if (FindRenownRosterClient(g_InboundSteamIds[index]) != 0)
        {
            StartRenownQueueRun();
            return;
        }
    }
}

// The API answered the heartbeat with this sequence.
void NoteRenownQueueAnswer(int sequence)
{
    if (sequence > g_QueueAnswerSequence)
    {
        g_QueueAnswerSequence = sequence;
    }
}

// A merc joined: the roster is stale until a heartbeat sent from now on is
// answered.
void NoteRenownQueueJoin()
{
    g_QueueJoinSequence = g_HeartbeatSequence;
    g_QueueJoinAt = GetTime();
}

bool IsRenownQueueRosterFresh()
{
    if (g_QueueAnswerSequence > g_QueueJoinSequence)
    {
        return true;
    }
    int hold = g_CvarInboundHold == null ? 0 : GetConVarInt(g_CvarInboundHold);
    return GetTime() - g_QueueJoinAt >= hold;
}

void RenownQueueClientPutInServer(int client)
{
    ResetRenownAutoReadyClient(client);
    if (!IsRenownCrewHuman(client))
    {
        return;
    }
    NoteRenownQueueJoin();
    char steamId[32];
    if (GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), false) && FindRenownInbound(steamId) != -1)
    {
        RenownTrace("queue_join", "client=%d", client);
        StartRenownQueueRun();
    }
    RequestRenownQueueHeartbeat();
}

// heartbeat.inc tells this each time it sends one.
void NoteRenownHeartbeatSent()
{
    g_QueueHeartbeatSentAt = GetEngineTime();
}

// A heartbeat now, or as soon as the gap since the last one allows. Sent in
// order, so the API never sees a sequence older than the one it holds.
void RequestRenownQueueHeartbeat()
{
    float wait = g_QueueHeartbeatSentAt + RENOWN_QUEUE_HEARTBEAT_GAP - GetEngineTime();
    if (wait <= 0.0)
    {
        SyncRenownServerHeartbeat();
        return;
    }
    if (!g_QueueHeartbeatPending)
    {
        g_QueueHeartbeatPending = true;
        CreateTimer(wait, Timer_RenownQueueHeartbeat);
    }
}

public Action Timer_RenownQueueHeartbeat(Handle timer)
{
    g_QueueHeartbeatPending = false;
    SyncRenownServerHeartbeat();
    return Plugin_Stop;
}

// Each second (inbound.inc): a queue run ends once the server stayed empty.
void TickRenownQueueRun()
{
    if (!g_QueueRun)
    {
        return;
    }
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownQueueOccupant(client))
        {
            g_QueueEmptySince = 0;
            return;
        }
    }
    int now = GetTime();
    if (g_QueueEmptySince == 0)
    {
        g_QueueEmptySince = now;
    }
    else if (now - g_QueueEmptySince >= RENOWN_CREW_EMPTY_GRACE)
    {
        EndRenownQueueRun("nobody on the server");
    }
}
