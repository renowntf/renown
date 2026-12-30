#if defined _RENOWN_SQUAD_FILL_INCLUDED
    #endinput
#endif
#define _RENOWN_SQUAD_FILL_INCLUDED

// Squad fill: when too few mercs are on the mercs' team, Defender Bots take
// the empty seats but one, and a bot steps out for every merc who joins. The
// one open seat keeps the server joinable from the server browser and the
// queue, so a human can always come in and take over from the bots.
//
// The mercs' team is RenownMercTeam(). In a Mission, Blitz, Elite Ops,
// Attack on Teufort's Defend side and the Expedition playlists with an
// objective (Raid, Escort, Gauntlet, Civilian, Fort) that is RED (#97). On an
// Attack mission and in Invasion it is BLU, and BLU is filled the same way
// (#346, squad_fill_blu.inc). A plain Expedition gets no fill. The robots
// count the fill bots as mercs (robot_scale.inc), so a filled squad meets
// robots made for its size.
//
// Fill that turns off in an Expedition (a Raid whose objective the map
// cannot hold goes on as a plain Expedition) takes its bots off RED once.
// Elsewhere a fill that turns off leaves the bots be, as before.
//
// Seats held for a merc on the way (the queue's inbound mercs, a dropped merc
// or a crew member coming back, anyone still loading in) are left free. A bot
// is not kicked for such a seat: Defender Bots' own manager, when players
// voted bots in, would put it straight back. It steps out when the merc joins.
//
// Defender Bots do not ready up before every merc on the team has: one ready
// player would start TF2's 150 second countdown on a merc still shopping.
// This holds with fill off too, for bots players voted in or staff added
// (#333), and on an Attack mission, where AOT too starts the wave only once
// everyone on BLU is ready.
//
// Defender Bots has votes and line-up commands of its own for players. While
// fill is on they answer with one line and do nothing (#892): a vote switched
// its own manager on, which put bots in the open seat that fill then kicked,
// again and again, and a line-up a merc picked never came. The server's own
// sm_addbots, which fill sends, and the staff commands are not on the list.
//
// Defender Bots keeps its own rule for the rest: it kicks its bots when a wave
// ends, and they come back with the team's cash and buy again.

#include "renown/squad_fill_blu.inc"

#define RENOWN_SQUAD_FILL_TICK 1.0
#define RENOWN_SQUAD_FILL_ADD_COOLDOWN 5.0

// Every command Defender Bots gives players for its votes, its line-up and
// its own bots (tf2_defenderbots.sp).
char g_RenownBotVoteCommands[][] =
{
    "sm_votebots", "sm_vb", "sm_requestbot", "sm_playwithbots", "sm_redobots",
    "sm_choosebotteam", "sm_cbt", "sm_botpreferences", "sm_botpref",
    "sm_viewbotchances", "sm_botchances", "sm_viewbotlineup", "sm_botlineup",
    "sm_rerollbotclasses", "sm_rerollbots", "sm_rollbots"
};

ConVar g_CvarSquadFill;
float g_RenownSquadFillNextTickAt;
float g_RenownSquadFillNextAddAt;
bool g_RenownSquadFillReadying;
// Fill was on at the last tick: its bots go when it turns off.
bool g_RenownSquadFillWasOn;

void InitRenownSquadFill()
{
    g_CvarSquadFill = CreateConVar("renown_squad_fill", "1", "Defender Bots fill the empty seats on the mercs' team in a Mission, Blitz, Elite Ops, Attack on Teufort, Invasion, Raid, Escort, Gauntlet, Civilian or Defend the Fort (0 = off)", _, true, 0.0, true, 1.0);
    AddCommandListener(Listener_RenownSquadFillJoin, "jointeam");
    AddCommandListener(Listener_RenownSquadFillJoin, "autoteam");
    AddCommandListener(Listener_RenownSquadFillReady, "tournament_player_readystate");
    for (int index = 0; index < sizeof(g_RenownBotVoteCommands); index++)
    {
        AddCommandListener(Listener_RenownBotVote, g_RenownBotVoteCommands[index]);
    }
    InitRenownSquadFillBlu();
}

// The pure rule: a player command of Defender Bots, while fill is on.
bool IsRenownBotVoteBlocked(const char[] command, bool fillOn)
{
    if (!fillOn)
    {
        return false;
    }
    for (int index = 0; index < sizeof(g_RenownBotVoteCommands); index++)
    {
        if (StrEqual(command, g_RenownBotVoteCommands[index], false))
        {
            return true;
        }
    }
    return false;
}

public Action Listener_RenownBotVote(int client, const char[] command, int argc)
{
    // The server console may still do as it likes.
    if (client < 1 || !IsRenownBotVoteBlocked(command, IsRenownSquadFillOn()))
    {
        return Plugin_Continue;
    }
    RenownReply(client, "Bots fill the empty seats on their own here");
    return Plugin_Handled;
}

// The playlists that get fill: every one but a plain Expedition. An
// Expedition with an objective (Raid, Escort, Gauntlet, Civilian, Fort) is
// filled like a Mission.
bool RenownSquadFillModeAllowed(RenownMode mode, RenownObjective objective)
{
    if (mode != Mode_Expedition)
    {
        return true;
    }
    switch (objective)
    {
        case RenownObjective_Raid, RenownObjective_Escort, RenownObjective_Gauntlet, RenownObjective_Civilian, RenownObjective_Fort:
        {
            return true;
        }
    }
    return false;
}

// Fill was on and is off now, in an Expedition: its bots step out.
bool RenownSquadFillClears(bool wasOn, bool on, RenownMode mode)
{
    return wasOn && !on && mode == Mode_Expedition;
}

// Seats the bots should take: the squad less one open seat, the mercs on the
// team and the seats held for mercs on the way. No bots for a team with no
// merc on it.
int RenownSquadFillWanted(int size, int mercs, int reserved)
{
    if (mercs <= 0)
    {
        return 0;
    }
    int want = size - 1 - mercs - (reserved > 0 ? reserved : 0);
    return want > 0 ? want : 0;
}

// Fill bots to kick now: all of them when no merc is on the team, those that
// leave no seat open, and one for a merc waiting to pick a team when no seat
// is open.
int RenownSquadFillExtra(int size, int mercs, int fill, bool mercWaiting)
{
    if (fill <= 0)
    {
        return 0;
    }
    if (mercs <= 0)
    {
        return fill;
    }
    int extra = fill + mercs - (size - 1);
    if (mercWaiting && fill + mercs >= size - 1 && extra < 1)
    {
        extra = 1;
    }
    if (extra < 0)
    {
        return 0;
    }
    return extra > fill ? fill : extra;
}

bool IsRenownSquadFillOn()
{
    return g_CvarSquadFill != null && g_CvarSquadFill.BoolValue && RenownSquadFillModeAllowed(g_Mode, GetRenownRunObjective()) && IsRenownMvmRuntime()
        && FindConVar("sm_redbots_manager_mode") != null && IsRenownFillSideReady();
}

int GetRenownSquadFillSize()
{
    int size = g_CvarMvmDefenders == null ? 6 : g_CvarMvmDefenders.IntValue;
    return size > 0 ? size : 6;
}

// Defender Bots wait for the mercs' ready here, whether fill is on or off.
bool AreRenownBotsWaitingForReady()
{
    return IsRenownMvmRuntime();
}

// A bot in a merc's seat: a fill bot on the mercs' team.
bool IsRenownSquadFillBot(int client)
{
    return IsRenownFillBotOnTeam(client, RenownMercTeam());
}

// A Defender Bot on this team: any bot but Renown's own (the Courier and the
// objective Engineers), SourceTV and the test stand-in.
bool IsRenownFillBotOnTeam(int client, int team)
{
    if (client < 1 || client > MaxClients || !IsClientInGame(client) || !IsFakeClient(client) || IsClientSourceTV(client) || IsClientReplay(client) || g_DefenderBot[client])
    {
        return false;
    }
#if defined RENOWN_TESTS
    if (IsRenownTestMerc(client))
    {
        return false;
    }
#endif
    if (GetClientTeam(client) != team)
    {
        return false;
    }
    // On BLU in an Attack mission only the bots AOT knows as the squad's.
    return team != view_as<int>(TFTeam_Blue) || !IsRenownAotAttack() || IsRenownFillBluMarked(client);
}

bool IsRenownSquadFillMerc(int client)
{
    return IsRenownPlayer(client) && GetClientTeam(client) == RenownMercTeam();
}

// Every merc on the team is ready (and there is one).
bool AreRenownSquadFillMercsReady()
{
    int mercs;
    int ready;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownSquadFillMerc(client))
        {
            mercs++;
            if (GameRules_GetProp("m_bPlayerReady", 1, client))
            {
                ready++;
            }
        }
    }
    return mercs > 0 && ready == mercs;
}

// The bot to step out first: a dead one, else the last one in.
int FindRenownFillBotToBump(int team)
{
    int pick;
    for (int client = MaxClients; client >= 1; client--)
    {
        if (!IsRenownFillBotOnTeam(client, team))
        {
            continue;
        }
        if (!IsPlayerAlive(client))
        {
            return client;
        }
        if (pick == 0)
        {
            pick = client;
        }
    }
    return pick;
}

int KickRenownFillBots(int team, int count, const char[] reason)
{
    int kicked;
    while (kicked < count)
    {
        int bot = FindRenownFillBotToBump(team);
        if (bot == 0)
        {
            break;
        }
        // Off the team at once, so the seat is free this frame; the kick
        // itself lands next frame.
        ChangeClientTeam(bot, view_as<int>(TFTeam_Spectator));
        KickClient(bot, "%s", reason);
        kicked++;
    }
    return kicked;
}

// From the Expedition rules timer (every 0.25 s, in every mode).
void TickRenownSquadFill()
{
    SyncRenownSquadFillBlu();
    bool on = IsRenownSquadFillOn();
    bool clears = RenownSquadFillClears(g_RenownSquadFillWasOn, on, g_Mode);
    g_RenownSquadFillWasOn = on;
    if (clears)
    {
        ClearRenownSquadFill();
    }
    RoundState state = GameRules_GetRoundState();
    if (state == RoundState_BetweenRounds && AreRenownBotsWaitingForReady())
    {
        GateRenownSquadFillReady();
    }
    if (!on)
    {
        return;
    }
    float now = GetGameTime();
    // The game clock starts over on a new map: a time far ahead is stale.
    if (now < g_RenownSquadFillNextTickAt && g_RenownSquadFillNextTickAt - now <= RENOWN_SQUAD_FILL_TICK)
    {
        return;
    }
    g_RenownSquadFillNextTickAt = now + RENOWN_SQUAD_FILL_TICK;
    KickRenownFillOffBlu();
    if (state != RoundState_BetweenRounds && state != RoundState_RoundRunning)
    {
        return;
    }
    int mercs;
    int fill;
    int waiting;
    int loading;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsClientConnected(client))
        {
            continue;
        }
        if (IsRenownSquadFillMerc(client))
        {
            mercs++;
        }
        else if (IsRenownSquadFillBot(client))
        {
            fill++;
        }
        else if (!IsFakeClient(client))
        {
            if (!IsClientInGame(client))
            {
                loading++;
            }
            else if (GetClientTeam(client) == view_as<int>(TFTeam_Unassigned))
            {
                waiting++;
            }
        }
    }
    int size = GetRenownSquadFillSize();
    int extra = RenownSquadFillExtra(size, mercs, fill, waiting > 0);
    if (extra > 0)
    {
        int kicked = KickRenownFillBots(RenownMercTeam(), extra, mercs > 0 ? "A merc takes this seat" : "No merc left on the team");
        RenownTrace("squad_fill_kick", "kicked=%d mercs=%d fill=%d waiting=%d size=%d", kicked, mercs, fill, waiting, size);
        return;
    }
    int inbound = CountRenownInboundWaiting();
    int arriving = waiting + loading;
    int reserved = (inbound > arriving ? inbound : arriving) + CountRenownSeatsGone() + CountRenownCrewGone();
    int want = RenownSquadFillWanted(size, mercs, reserved);
    if (fill >= want)
    {
        return;
    }
    if (now < g_RenownSquadFillNextAddAt && g_RenownSquadFillNextAddAt - now <= RENOWN_SQUAD_FILL_ADD_COOLDOWN)
    {
        return;
    }
    g_RenownSquadFillNextAddAt = now + RENOWN_SQUAD_FILL_ADD_COOLDOWN;
    ServerCommand("sm_addbots %d", want - fill);
    RenownTrace("squad_fill_add", "added=%d mercs=%d fill=%d reserved=%d size=%d", want - fill, mercs, fill, reserved, size);
    LogMessage("Renown squad fill adds %d Defender Bots to %s (%d mercs, %d seats held, squad of %d)", want - fill, IsRenownAotAttack() ? "BLU" : "RED", mercs, reserved, size);
}

// Fill turned off in an Expedition: every fill bot on RED, the mercs'
// team there, steps out.
void ClearRenownSquadFill()
{
    int team = view_as<int>(TFTeam_Red);
    if (!IsRenownMvmRuntime() || RenownMercTeam() != team)
    {
        return;
    }
    int fill;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownFillBotOnTeam(client, team))
        {
            fill++;
        }
    }
    if (fill > 0)
    {
        int kicked = KickRenownFillBots(team, fill, "Bots do not fill this playlist");
        RenownTrace("squad_fill_clear", "kicked=%d", kicked);
        LogMessage("Renown squad fill is off here: %d Defender Bots step out", kicked);
    }
}

// Between waves: Defender Bots are ready exactly when every merc is.
void GateRenownSquadFillReady()
{
    bool want = AreRenownSquadFillMercsReady();
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsRenownSquadFillBot(client) || (GameRules_GetProp("m_bPlayerReady", 1, client) != 0) == want)
        {
            continue;
        }
        g_RenownSquadFillReadying = true;
        FakeClientCommand(client, "tournament_player_readystate %d", want ? 1 : 0);
        g_RenownSquadFillReadying = false;
    }
}

// A Defender Bot readying itself (Defender Bots does once it has bought its
// upgrades) waits for the mercs.
public Action Listener_RenownSquadFillReady(int client, const char[] command, int argc)
{
    if (g_RenownSquadFillReadying || !IsRenownSquadFillBot(client) || !AreRenownBotsWaitingForReady())
    {
        return Plugin_Continue;
    }
    if (argc >= 1 && GetCmdArgInt(1) == 0)
    {
        return Plugin_Continue;
    }
    return AreRenownSquadFillMercsReady() ? Plugin_Continue : Plugin_Handled;
}

// A merc picking the mercs' team when bots fill it: a bot steps out first, so
// TF2 does not turn the merc away as the team is full.
public Action Listener_RenownSquadFillJoin(int client, const char[] command, int argc)
{
    if (client < 1 || !IsClientInGame(client) || IsFakeClient(client) || !IsRenownSquadFillOn())
    {
        return Plugin_Continue;
    }
    int team = RenownMercTeam();
    if (GetClientTeam(client) == team)
    {
        return Plugin_Continue;
    }
    if (StrEqual(command, "jointeam", false))
    {
        char arg[16];
        GetCmdArg(1, arg, sizeof(arg));
        bool wantsTeam = StrEqual(arg, "auto", false)
            || (team == view_as<int>(TFTeam_Red) && StrEqual(arg, "red", false))
            || (team == view_as<int>(TFTeam_Blue) && (StrEqual(arg, "blue", false) || StrEqual(arg, "blu", false)));
        if (!wantsTeam)
        {
            return Plugin_Continue;
        }
    }
    if (GetTeamClientCount(team) < GetRenownSquadFillSize())
    {
        return Plugin_Continue;
    }
    if (KickRenownFillBots(team, 1, "A merc takes this seat") > 0)
    {
        RenownTrace("squad_fill_make_room", "client=%d command=%s", client, command);
    }
    return Plugin_Continue;
}
