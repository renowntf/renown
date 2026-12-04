#if defined _RENOWN_INBOUND_INCLUDED
    #endinput
#endif
#define _RENOWN_INBOUND_INCLUDED

// Backfill before a wave: the queue sent mercs to this server and they are
// still loading in. The heartbeat answer names them ("inbound"). Until they
// are on RED, or renown_inbound_hold seconds after the server first heard of
// each, the last merc to ready up cannot start the wave: the squad that
// formed here starts full instead of a merc arriving to a wave in play.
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

void CreateRenownInboundConVars()
{
    g_CvarInboundHold = CreateConVar("renown_inbound_hold", "120", "Seconds the last ready-up waits for mercs the queue sent here who are still loading in (0 = off)", _, true, 0.0, true, 300.0);
}

void InitRenownInbound()
{
    AddCommandListener(Listener_RenownInboundReady, "tournament_player_readystate");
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

// Inbound mercs not on RED yet whose wait has not run out.
int CountRenownInboundWaiting()
{
    int hold = g_CvarInboundHold == null ? 0 : GetConVarInt(g_CvarInboundHold);
    if (hold <= 0)
    {
        return 0;
    }
    int now = GetTime();
    int waiting = 0;
    for (int index = 0; index < g_InboundCount; index++)
    {
        if (now - g_InboundSeenAt[index] >= hold)
        {
            continue;
        }
        int client = FindRenownCrewClient(g_InboundSteamIds[index]);
        if (client != 0 && IsClientInGame(client) && GetClientTeam(client) == view_as<int>(TFTeam_Red))
        {
            continue;
        }
        waiting++;
    }
    return waiting;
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
    return left;
}

bool IsRenownInboundHolding()
{
    return IsRenownSquadMode() && GameRules_GetRoundState() == RoundState_BetweenRounds && CountRenownInboundWaiting() > 0;
}

public Action Listener_RenownInboundReady(int client, const char[] command, int argc)
{
    if (client < 1 || !IsRenownPlayer(client) || GetClientTeam(client) != view_as<int>(TFTeam_Red) || !IsRenownInboundHolding())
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
        if (other != client && IsRenownPlayer(other) && GetClientTeam(other) == view_as<int>(TFTeam_Red))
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
    RenownChat(client, "{value}%d{reset} %s from the queue %s still loading in. You are readied when they arrive, in {value}%d s{reset} at most.", waiting, waiting == 1 ? "merc" : "mercs", waiting == 1 ? "is" : "are", GetRenownInboundHoldLeft());
    return Plugin_Handled;
}

public Action Timer_RenownInboundTick(Handle timer)
{
    bool holding = IsRenownInboundHolding();
    if (holding && !g_InboundWasHolding)
    {
        int waiting = CountRenownInboundWaiting();
        RenownChatAll("{value}%d{reset} %s from the queue %s on the way. The wave waits up to {value}%d s{reset} for them.", waiting, waiting == 1 ? "merc" : "mercs", waiting == 1 ? "is" : "are", GetRenownInboundHoldLeft());
    }
    if (!holding && g_InboundWasHolding)
    {
        ReleaseRenownInboundReadies();
    }
    g_InboundWasHolding = holding;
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
        if (IsRenownPlayer(client) && GetClientTeam(client) == view_as<int>(TFTeam_Red) && GameRules_GetRoundState() == RoundState_BetweenRounds && !GameRules_GetProp("m_bPlayerReady", 1, client))
        {
            FakeClientCommand(client, "tournament_player_readystate 1");
        }
    }
}

void ResetRenownInboundClient(int client)
{
    g_InboundHeldReady[client] = false;
}

#if defined _ripext_included_
// Reads "inbound" from a heartbeat answer. A merc the server already knew of
// keeps the time it first heard of them; one no longer named is dropped.
void ApplyRenownInboundAnswer(JSONObject data)
{
    if (data == null)
    {
        return;
    }
    char ids[RENOWN_INBOUND_MAX][32];
    int count = 0;
    if (data.HasKey("inbound"))
    {
        JSONArray inbound = view_as<JSONArray>(data.Get("inbound"));
        if (inbound != null)
        {
            for (int index = 0; index < inbound.Length && count < RENOWN_INBOUND_MAX; index++)
            {
                inbound.GetString(index, ids[count], sizeof(ids[]));
                if (ids[count][0] != '\0')
                {
                    count++;
                }
            }
            delete inbound;
        }
    }
    char kept[RENOWN_INBOUND_MAX][32];
    int keptSeenAt[RENOWN_INBOUND_MAX];
    int now = GetTime();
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
}
#endif
