#if defined _RENOWN_INBOUND_INCLUDED
    #endinput
#endif
#define _RENOWN_INBOUND_INCLUDED

// Backfill before a wave: the queue sent mercs to this server and they are
// still loading in. The heartbeat answer names the queue's roster here
// ("queued", every merc it holds a slot for, and "inbound", those not
// arrived). Until each is in play on the mercs' team (RED, BLU on an Attack mission),
// or renown_inbound_hold seconds after the server first heard of them, the
// last merc to ready up cannot start the wave: the squad that formed here
// starts full instead of a merc arriving to a wave in play. With
// renown_queue_auto_ready 1 the server then readies a queue run's mercs
// (auto_ready.inc); live they press F4.
//
// The hold is also the whole wait of a break: it starts once a merc on the
// mercs' team waits for someone, and a merc the queue sends later does not
// start a new one. Without that each new merc on the roster pushed the wave
// back another renown_inbound_hold seconds while the queue kept sending. A
// merc who is still loading once it ends joins the wave in play.
//
// Only the ready that would complete the team is held back. TF2 starts its
// 150-second countdown while some mercs are ready, as always, and starts the
// wave when it ends. Mercs who were held back are readied by the server once
// the wait ends, so nobody has to ready twice.
//
// Squad runs only (shorthanded.inc IsRenownSquadRun's modes), between waves.

#define RENOWN_INBOUND_MAX 10
#define RENOWN_INBOUND_TICK 1.0

ConVar g_CvarInboundHold;

char g_InboundSteamIds[RENOWN_INBOUND_MAX][32];
// Unix time the server first heard of each.
int g_InboundSeenAt[RENOWN_INBOUND_MAX];
int g_InboundCount;
// Mercs whose ready was held back, to ready once the wait ends.
bool g_InboundHeldReady[MAXPLAYERS + 1];
bool g_InboundWasHolding;
// Unix time this break's wait began, 0 while nobody waits.
int g_InboundBreakWaitFrom;

void CreateRenownInboundConVars()
{
    g_CvarInboundHold = CreateConVar("renown_inbound_hold", "120", "Seconds the last ready-up waits for mercs the queue sent here who are still loading in, at most, per break (0 = off)", _, true, 0.0, true, 300.0);
}

void InitRenownInbound()
{
    AddCommandListener(Listener_RenownInboundReady, "tournament_player_readystate");
    // Not tied to the map: the queue run and its roster outlive it.
    CreateTimer(RENOWN_INBOUND_TICK, Timer_RenownInboundTick, _, TIMER_REPEAT);
}

int FindRenownInbound(const char[] steamId)
{
    for (int index = 0; index < g_InboundCount; index++)
    {
        if (StrEqual(g_InboundSteamIds[index], steamId))
        {
            return index;
        }
    }
    return -1;
}

// Mercs on the roster not in play yet whose wait has not run out, nor the
// break's. The one place that says who is still waited for.
int CountRenownInboundWaiting()
{
    int hold = g_CvarInboundHold == null ? 0 : GetConVarInt(g_CvarInboundHold);
    if (hold <= 0)
    {
        return 0;
    }
    int now = GetTime();
    if (g_InboundBreakWaitFrom > 0 && now - g_InboundBreakWaitFrom >= hold)
    {
        return 0;
    }
    int waiting = 0;
    for (int index = 0; index < g_InboundCount; index++)
    {
        if (now - g_InboundSeenAt[index] >= hold)
        {
            continue;
        }
        int client = FindRenownRosterClient(g_InboundSteamIds[index]);
        if (client != 0 && IsRenownMercInPlay(client))
        {
            continue;
        }
        waiting++;
    }
    return waiting;
}

// Mercs the queue sent who are not connected yet, while they are waited for.
int CountRenownInboundMissing()
{
    int hold = g_CvarInboundHold == null ? 0 : GetConVarInt(g_CvarInboundHold);
    int missing = 0;
    for (int index = 0; index < g_InboundCount; index++)
    {
        if (GetTime() - g_InboundSeenAt[index] < hold && FindRenownRosterClient(g_InboundSteamIds[index]) == 0)
        {
            missing++;
        }
    }
    return missing;
}

// Seconds the hold may still last, at most.
int GetRenownInboundHoldLeft()
{
    int hold = g_CvarInboundHold == null ? 0 : GetConVarInt(g_CvarInboundHold);
    int now = GetTime();
    int left = 0;
    for (int index = 0; index < g_InboundCount; index++)
    {
        int rest = g_InboundSeenAt[index] + hold - now;
        left = rest > left ? rest : left;
    }
    if (g_InboundBreakWaitFrom > 0)
    {
        int breakLeft = g_InboundBreakWaitFrom + hold - now;
        left = breakLeft < left ? breakLeft : left;
    }
    return left < 0 ? 0 : left;
}

// The break's wait starts once a merc on the mercs' team waits for someone,
// and ends with the break (a wave starts, a round restarts).
void TickRenownInboundBreakWait()
{
    if (!IsRenownMvmRuntime() || GameRules_GetRoundState() != RoundState_BetweenRounds)
    {
        g_InboundBreakWaitFrom = 0;
        return;
    }
    if (g_InboundBreakWaitFrom > 0)
    {
        return;
    }
    bool mercHere = false;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownPlayer(client) && GetClientTeam(client) == RenownMercTeam())
        {
            mercHere = true;
            break;
        }
    }
    if (mercHere && CountRenownInboundWaiting() > 0)
    {
        g_InboundBreakWaitFrom = GetTime();
    }
}

void ResetRenownInboundBreak()
{
    g_InboundBreakWaitFrom = 0;
}

bool IsRenownInboundHolding()
{
    return IsRenownSquadMode() && GameRules_GetRoundState() == RoundState_BetweenRounds && CountRenownInboundWaiting() > 0;
}

public Action Listener_RenownInboundReady(int client, const char[] command, int argc)
{
    if (client < 1 || !IsRenownPlayer(client) || GetClientTeam(client) != RenownMercTeam() || !IsRenownInboundHolding())
    {
        return Plugin_Continue;
    }
    bool ready = GameRules_GetProp("m_bPlayerReady", 1, client) != 0;
    bool want = argc >= 1 ? GetCmdArgInt(1) != 0 : !ready;
    if (!want || ready)
    {
        return Plugin_Continue;
    }
    // Only the ready that would start the wave is held back.
    int mercs, readyMercs;
    for (int other = 1; other <= MaxClients; other++)
    {
        if (other != client && IsRenownPlayer(other) && GetClientTeam(other) == RenownMercTeam())
        {
            mercs++;
            if (GameRules_GetProp("m_bPlayerReady", 1, other))
            {
                readyMercs++;
            }
        }
    }
    if (readyMercs < mercs)
    {
        return Plugin_Continue;
    }
    g_InboundHeldReady[client] = true;
    int waiting = CountRenownInboundWaiting();
    RenownChat(client, "{value}%d{reset} %s loading in, ready in {value}%d s{reset}", waiting, waiting == 1 ? "merc" : "mercs", GetRenownInboundHoldLeft());
    return Plugin_Handled;
}

public Action Timer_RenownInboundTick(Handle timer)
{
    TickRenownInboundBreakWait();
    bool holding = IsRenownInboundHolding();
    if (holding && !g_InboundWasHolding)
    {
        int waiting = CountRenownInboundWaiting();
        if (GetRenownAutoReadyRule() == RenownAutoReady_None)
        {
            RenownChatAll("{value}%d{reset} %s inbound (up to {value}%d s{reset}), press {value}F4{reset} when you are ready", waiting, waiting == 1 ? "merc" : "mercs", GetRenownInboundHoldLeft());
        }
        else
        {
            RenownChatAll("{value}%d{reset} %s inbound, wave waits {value}%d s{reset}", waiting, waiting == 1 ? "merc" : "mercs", GetRenownInboundHoldLeft());
        }
    }
    if (!holding && g_InboundWasHolding)
    {
        ReleaseRenownInboundReadies();
    }
    g_InboundWasHolding = holding;
    // The queue run and its ready (queue_run.inc, auto_ready.inc).
    TickRenownQueueRun();
    TickRenownAutoReady();
    return Plugin_Continue;
}

// The wait ended: the mercs who were held back are readied.
void ReleaseRenownInboundReadies()
{
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!g_InboundHeldReady[client])
        {
            continue;
        }
        g_InboundHeldReady[client] = false;
        if (IsRenownPlayer(client) && GetClientTeam(client) == RenownMercTeam() && GameRules_GetRoundState() == RoundState_BetweenRounds && !GameRules_GetProp("m_bPlayerReady", 1, client))
        {
            FakeClientCommand(client, "tournament_player_readystate 1");
        }
    }
}

void ResetRenownInboundClient(int client)
{
    g_InboundHeldReady[client] = false;
}

// Takes in a roster, each Steam ID once. A merc the server already knew of
// keeps the time it first heard of them; one no longer named is dropped.
void ApplyRenownRoster(const char[][] ids, int count)
{
    char kept[RENOWN_INBOUND_MAX][32];
    int keptSeenAt[RENOWN_INBOUND_MAX];
    int now = GetTime();
    count = count > RENOWN_INBOUND_MAX ? RENOWN_INBOUND_MAX : count;
    for (int index = 0; index < count; index++)
    {
        int known = FindRenownInbound(ids[index]);
        strcopy(kept[index], sizeof(kept[]), ids[index]);
        keptSeenAt[index] = known == -1 ? now : g_InboundSeenAt[known];
    }
    for (int index = 0; index < count; index++)
    {
        strcopy(g_InboundSteamIds[index], sizeof(g_InboundSteamIds[]), kept[index]);
        g_InboundSeenAt[index] = keptSeenAt[index];
    }
    g_InboundCount = count;
    NoteRenownQueueRoster();
}

// Adds a Steam ID to a roster being read, unless it is empty or there.
void AddRenownRosterId(char ids[RENOWN_INBOUND_MAX][32], int &count, const char[] steamId)
{
    if (steamId[0] == '\0' || count >= RENOWN_INBOUND_MAX)
    {
        return;
    }
    for (int index = 0; index < count; index++)
    {
        if (StrEqual(ids[index], steamId))
        {
            return;
        }
    }
    strcopy(ids[count], sizeof(ids[]), steamId);
    count++;
}

#if defined _ripext_included_
void ReadRenownRosterList(JSONObject data, const char[] key, char ids[RENOWN_INBOUND_MAX][32], int &count)
{
    if (!data.HasKey(key))
    {
        return;
    }
    JSONArray list = view_as<JSONArray>(data.Get(key));
    if (list == null)
    {
        return;
    }
    char steamId[32];
    for (int index = 0; index < list.Length; index++)
    {
        list.GetString(index, steamId, sizeof(steamId));
        AddRenownRosterId(ids, count, steamId);
    }
    delete list;
}

// Reads the roster from the answer to heartbeat number sequence: "queued"
// (an API from before it sends only "inbound") and "inbound".
void ApplyRenownInboundAnswer(JSONObject data, int sequence)
{
    if (data == null)
    {
        return;
    }
    char ids[RENOWN_INBOUND_MAX][32];
    int count = 0;
    ReadRenownRosterList(data, "queued", ids, count);
    ReadRenownRosterList(data, "inbound", ids, count);
    ApplyRenownRoster(ids, count);
    NoteRenownQueueAnswer(sequence);
}
#endif

// Defender Bots in the empty seats of a fixed-size squad: after the seat
// holds it reads (renown.sp includes this file after them).
#include "renown/squad_fill.inc"
