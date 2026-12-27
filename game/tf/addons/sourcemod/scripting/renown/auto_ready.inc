#if defined _RENOWN_AUTO_READY_INCLUDED
    #endinput
#endif
#define _RENOWN_AUTO_READY_INCLUDED

// Auto ready: the server readies the mercs, so nobody has to press F4. Live
// that is a plain Expedition only: since #333 a queue run waits for the
// mercs' own F4 (renown_queue_auto_ready 0), before wave 1 and after a lost
// wave, as a Raid, an Escort and a Gauntlet do. One away merc does not hold
// the team there: the first F4 starts TF2's own 150-second timer, and the
// wave starts when it runs out, whoever is not ready.
//
// Two rules share it (GetRenownAutoReadyRule):
//   - Expedition, but not a Gauntlet (renown_expedition_auto_ready): a merc on
//     RED is readied a second after they spawn and after each cleared wave,
//     once tf_mvm_min_players_to_start mercs are on RED. A Gauntlet is a
//     squad's run, so its mercs ready with F4 (or by the queue rule
//     below): a lone merc no longer starts wave 1 a second after spawning.
//
// A Raid or an Escort is one endless wave (objective_endless.inc), so
// neither rule readies its mercs: they upgrade first and start it with F4,
// as in TF2's own MvM (#101).
//   - A queue run in any other mode, with renown_queue_auto_ready 1 (off by
//     default, queue_run.inc):
//     between waves, once every merc the queue sent is in, on the mercs' team
//     (RED, BLU on an Attack mission), alive and with a class, every merc on that team
//     is readied, a friend who joined without the queue too. Who is still
//     waited for is CountRenownInboundWaiting's (inbound.inc): the others
//     wait renown_inbound_hold seconds at most per break, however many mercs
//     the queue sends meanwhile.
//     The roster must be fresh (queue_run.inc).
//
// The ready is the one F4 sends: the server runs
// FakeClientCommand(client, "tournament_player_readystate 1"). Nothing is sent
// to or run on the client.
//
// In a queue run the server readies each merc once per break: once the game
// shows them ready, by the server or by F4, it leaves them alone until the
// next wave or round restart. A merc whose un-ready TF2 takes stays un-ready
// until they press F4 again. Once everyone on RED is ready TF2 runs its
// 10-second start timer and takes no un-ready in it (the self-test shows
// this), so F4 cannot hold a wave the server's ready started, and the chat
// line does not say it can. The server sends its ready only while nobody is
// waited for, so inbound.inc's ready hold lets it through.

ConVar g_CvarQueueAutoReady;
// The game showed this merc ready in this break.
bool g_AutoReadyTaken[MAXPLAYERS + 1];
// This break as the last second saw it, for the server log's line at the wave
// start: mercs on the team, how many are ready, the unix time of the first
// ready, and whether the server sent one.
int g_ReadyBreakMercs;
int g_ReadyBreakReady;
int g_ReadyBreakFirstAt;
bool g_ReadyBreakByServer;

enum RenownAutoReadyRule
{
    RenownAutoReady_None,
    RenownAutoReady_Expedition,
    RenownAutoReady_Queue
}

void CreateRenownAutoReadyConVars()
{
    g_CvarQueueAutoReady = CreateConVar("renown_queue_auto_ready", "0", "In a mission the queue started, ready every merc once all the mercs the queue sent are in (0 = mercs press F4)", FCVAR_NOTIFY, true, 0.0, true, 1.0);
}

void InitRenownAutoReady()
{
    // A new break: TF2 clears every ready when a wave starts or the round
    // restarts (a lost wave, a mission or map change).
    HookEventEx("mvm_begin_wave", Event_RenownReadyWaveBegin, EventHookMode_Post);
    HookEventEx("mvm_wave_failed", Event_RenownAutoReadyBreak, EventHookMode_PostNoCopy);
    HookEventEx("teamplay_round_start", Event_RenownAutoReadyBreak, EventHookMode_PostNoCopy);
}

public void Event_RenownReadyWaveBegin(Event event, const char[] name, bool dontBroadcast)
{
    char line[160];
    int since = g_ReadyBreakFirstAt > 0 ? GetTime() - g_ReadyBreakFirstAt : 0;
    FormatRenownReadyLine(line, sizeof(line), event.GetInt("wave_index", -1) + 1, g_QueueRun, g_ReadyBreakReady, g_ReadyBreakMercs, g_ReadyBreakByServer, since);
    LogMessage("%s", line);
    Event_RenownAutoReadyBreak(event, name, dontBroadcast);
}

// Who readied a wave, in the server log. No names.
void FormatRenownReadyLine(char[] line, int maxlen, int wave, bool queueRun, int ready, int mercs, bool byServer, int since)
{
    FormatEx(line, maxlen, "Renown: wave %d started%s, %d of %d mercs ready", wave, queueRun ? " in a queue run" : "", ready, mercs);
    if (ready > 0)
    {
        Format(line, maxlen, "%s %s, the first %d s before", line, byServer ? "by the server" : "with F4", since);
    }
}

// Each second between waves.
void NoteRenownReadyBreak()
{
    g_ReadyBreakMercs = 0;
    g_ReadyBreakReady = 0;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownPlayer(client) && GetClientTeam(client) == RenownMercTeam())
        {
            g_ReadyBreakMercs++;
            if (IsRenownMercReady(client))
            {
                g_ReadyBreakReady++;
            }
        }
    }
    if (g_ReadyBreakReady == 0)
    {
        g_ReadyBreakFirstAt = 0;
    }
    else if (g_ReadyBreakFirstAt == 0)
    {
        g_ReadyBreakFirstAt = GetTime();
    }
}

public void Event_RenownAutoReadyBreak(Event event, const char[] name, bool dontBroadcast)
{
    ResetRenownAutoReadyBreak();
    ResetRenownInboundBreak();
}

void ResetRenownAutoReadyBreak()
{
    g_ReadyBreakMercs = 0;
    g_ReadyBreakReady = 0;
    g_ReadyBreakFirstAt = 0;
    g_ReadyBreakByServer = false;
    for (int client = 1; client <= MaxClients; client++)
    {
        g_AutoReadyTaken[client] = false;
    }
}

void ResetRenownAutoReadyClient(int client)
{
    g_AutoReadyTaken[client] = false;
}

RenownAutoReadyRule GetRenownAutoReadyRule()
{
    if (!IsRenownMvmRuntime() || IsRenownObjectiveReadyRun())
    {
        return RenownAutoReady_None;
    }
    if (g_Mode == Mode_Expedition && !IsRenownGauntletRun())
    {
        return GetConVarBool(g_CvarExpeditionAutoReady) ? RenownAutoReady_Expedition : RenownAutoReady_None;
    }
    if (g_QueueRun && g_CvarQueueAutoReady != null && GetConVarBool(g_CvarQueueAutoReady))
    {
        return RenownAutoReady_Queue;
    }
    return RenownAutoReady_None;
}

// A Raid, an Escort, a Civilian or a Fort: its mercs ready with F4 (#101).
bool IsRenownObjectiveReadyRun()
{
    RenownObjective objective = GetRenownRunObjective();
    return g_Mode == Mode_Expedition && (objective == RenownObjective_Raid || objective == RenownObjective_Escort || objective == RenownObjective_Civilian || objective == RenownObjective_Fort);
}

// A merc on the mercs' team, alive and with a class.
bool IsRenownMercInPlay(int client)
{
    return IsRenownPlayer(client) && GetClientTeam(client) == RenownMercTeam() && IsPlayerAlive(client) && TF2_GetPlayerClass(client) != TFClass_Unknown;
}

bool IsRenownMercReady(int client)
{
    return GameRules_GetProp("m_bPlayerReady", 1, client) != 0;
}

// The queue rule's check: a fresh roster, nobody the queue sent still waited
// for, and a merc in play.
bool IsRenownQueueRosterIn()
{
    if (!IsRenownQueueRosterFresh() || CountRenownInboundWaiting() > 0)
    {
        return false;
    }
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownMercInPlay(client))
        {
            return true;
        }
    }
    return false;
}

// One merc, a second from now, by the rule in force.
void QueueRenownAutoReady(int client)
{
    // The mission is over: nothing readies up for another wave
    // (mission_end.inc).
    if (IsRenownMissionOver() || GetRenownAutoReadyRule() == RenownAutoReady_None || !IsRenownPlayer(client) || GetClientTeam(client) != RenownMercTeam())
    {
        return;
    }
    CreateTimer(1.0, Timer_AutoReadyRenownPlayer, GetClientUserId(client), TIMER_FLAG_NO_MAPCHANGE);
}

void QueueRenownAutoReadyAll()
{
    if (GetRenownAutoReadyRule() == RenownAutoReady_None)
    {
        return;
    }
    for (int client = 1; client <= MaxClients; client++)
    {
        QueueRenownAutoReady(client);
    }
}

public Action Timer_AutoReadyRenownPlayer(Handle timer, any userid)
{
    int client = GetClientOfUserId(userid);
    if (!IsRenownPlayer(client))
    {
        return Plugin_Stop;
    }
    switch (GetRenownAutoReadyRule())
    {
        case RenownAutoReady_Expedition:
        {
            if (CountRenownExpeditionReadyMercs() >= GetRenownMinMercsToStart())
            {
                SendRenownAutoReady(client);
            }
        }
        case RenownAutoReady_Queue:
        {
            TryRenownQueueReady(client);
        }
    }
    return Plugin_Stop;
}

int GetRenownMinMercsToStart()
{
    int required = g_CvarMvmMinPlayers == null ? 1 : GetConVarInt(g_CvarMvmMinPlayers);
    return required < 1 ? 1 : required;
}

int CountRenownExpeditionReadyMercs()
{
    int mercs = 0;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownPlayer(client) && GetClientTeam(client) == RenownMercTeam())
        {
            mercs++;
        }
    }
    return mercs;
}

// The ready F4 sends, run by the server.
void SendRenownAutoReady(int client)
{
    g_ReadyBreakByServer = true;
    FakeClientCommand(client, "tournament_player_readystate 1");
}

// One merc under the queue rule, between waves. A ready the game already
// shows is taken; the server readies a merc at most once per break.
void TryRenownQueueReady(int client)
{
    if (GameRules_GetRoundState() != RoundState_BetweenRounds || !IsRenownMercInPlay(client))
    {
        return;
    }
    if (IsRenownMercReady(client))
    {
        g_AutoReadyTaken[client] = true;
        return;
    }
    if (g_AutoReadyTaken[client] || !IsRenownQueueRosterIn())
    {
        return;
    }
    SendRenownAutoReady(client);
    // TF2 takes a ready only between waves; one it ignored is sent again on
    // the next tick.
    if (IsRenownMercReady(client))
    {
        g_AutoReadyTaken[client] = true;
        RenownChat(client, "Queue is all in, you are ready");
        RenownTrace("queue_ready", "client=%d", client);
    }
}

// Each second (inbound.inc).
void TickRenownAutoReady()
{
    if (!IsRenownMvmRuntime())
    {
        return;
    }
    if (GameRules_GetRoundState() != RoundState_BetweenRounds)
    {
        ResetRenownAutoReadyBreak();
        return;
    }
    NoteRenownReadyBreak();
    if (GetRenownAutoReadyRule() != RenownAutoReady_Queue)
    {
        return;
    }
    for (int client = 1; client <= MaxClients; client++)
    {
        TryRenownQueueReady(client);
    }
}
