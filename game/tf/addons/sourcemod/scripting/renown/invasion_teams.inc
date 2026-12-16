#if defined _RENOWN_INVASION_TEAMS_INCLUDED
    #endinput
#endif
#define _RENOWN_INVASION_TEAMS_INCLUDED

// Invasion teams: every human plays a robot on BLU, RED is 5 Defender Bots,
// and the wave starts when the robots are ready.
//
// Be With Robots makes a human a robot with its own sm_joinblue, and keeps
// the class they picked through sm_bwree_berobot (own loadout of a class).
// TF2 moves every BLU player to spectator at each round start (MvM's
// teamplay_round_start, tf_gamerules.cpp) and Be With Robots then puts the
// humans on RED, so Renown sends them back to BLU after every round start.
//
// MvM counts the invaders as always ready (PlayerReadyStatus_ArePlayersOnTeamReady):
// only RED's ready state starts a wave. The robots ready up with F4 or
// !ready; RED's bots are kept unready until every robot is. In a mission the
// queue started the server readies the robots once every merc it sent is in
// (auto_ready.inc).

#define RENOWN_INVASION_DEFENDERS 5
#define RENOWN_INVASION_FILL_COOLDOWN 15.0

bool g_RenownInvasionReady[MAXPLAYERS + 1];
float g_RenownInvasionNextFillAt;

// A player Invasion makes a robot: a human (or a test build's stand-in).
bool IsRenownInvasionRobotPlayer(int client)
{
    return g_RenownInvasion && IsRenownPlayer(client);
}

// A Renown player on BLU right now.
bool IsRenownInvasionBluPlayer(int client)
{
    return IsRenownInvasionRobotPlayer(client) && GetClientTeam(client) == view_as<int>(TFTeam_Blue);
}

void InitRenownInvasionTeams()
{
    AddCommandListener(Listener_RenownInvasionJoin, "jointeam");
    AddCommandListener(Listener_RenownInvasionJoin, "autoteam");
    AddCommandListener(Listener_RenownInvasionReady, "tournament_player_readystate");
    RegConsoleCmd("sm_ready", Command_RenownInvasionReady, "Invasion: the robots are ready for the wave");
    HookEventEx("player_team", Event_RenownInvasionPlayerTeam, EventHookMode_Post);
    HookEventEx("mvm_begin_wave", Event_RenownInvasionBeginWave, EventHookMode_Post);
}

void ResetRenownInvasionTeamClient(int client)
{
    g_RenownInvasionReady[client] = false;
}

// Sends a player to BLU as a robot. Be With Robots refunds every upgrade
// when it takes a player in, so the ledger reads the refund back.
void SendRenownInvasionPlayerToBlu(int client)
{
    if (!IsRenownInvasionRobotPlayer(client) || GetClientTeam(client) == view_as<int>(TFTeam_Blue))
    {
        return;
    }
    MirrorRenownInvasionCredits(client);
    FakeClientCommand(client, "sm_joinblue");
    ReadRenownInvasionCreditsBack(client);
    RenownTrace("invasion_join_blu", "client=%d team=%d", client, GetClientTeam(client));
}

public void Event_RenownInvasionPlayerTeam(Event event, const char[] name, bool dontBroadcast)
{
    int client = GetClientOfUserId(event.GetInt("userid"));
    if (client > 0 && IsRenownInvasionRobotPlayer(client) && !event.GetBool("disconnect") && event.GetInt("team") != view_as<int>(TFTeam_Blue))
    {
        // After TF2 and Be With Robots have finished moving the player.
        CreateTimer(0.2, Timer_RenownInvasionSendToBlu, GetClientUserId(client), TIMER_FLAG_NO_MAPCHANGE);
    }
}

public Action Timer_RenownInvasionSendToBlu(Handle timer, any userId)
{
    int client = GetClientOfUserId(userId);
    if (client > 0)
    {
        SendRenownInvasionPlayerToBlu(client);
    }
    return Plugin_Stop;
}

// A robot spawned with another class than the one its player picked: Be
// With Robots rolls a random own-loadout class, Invasion keeps the pick so
// MvM upgrades stay on the class they were bought for. A giant is kept.
void KeepRenownInvasionClass(int client)
{
    if (!IsRenownInvasionBluPlayer(client) || !IsPlayerAlive(client) || IsRenownGiantRobot(client))
    {
        return;
    }
    int desired = GetEntProp(client, Prop_Send, "m_iDesiredPlayerClass");
    if (desired < view_as<int>(TFClass_Scout) || desired > view_as<int>(TFClass_Engineer) || desired == view_as<int>(TF2_GetPlayerClass(client)))
    {
        return;
    }
    // Template type -1 is Be With Robots' own loadout; its id is the class.
    ServerCommand("sm_bwree_berobot #%d -1 %d", GetClientUserId(client), desired);
    RenownTrace("invasion_keep_class", "client=%d class=%d", client, desired);
}

// tf_mvm_defenders_team_size in Invasion: the bots and everyone who may connect.
// Everyone joins through a seat on RED. It is also the maximum TF2 gives Steam,
// and Defender Bots count as players there, so with 6 seats Steam called
// the server full for the second player (#149).
int RenownInvasionRedSize(int maxConnected)
{
    return RENOWN_INVASION_DEFENDERS + (maxConnected > 0 ? maxConnected : 0);
}

// RED's size for a squad of this many (ApplyMvMPlayerLimits).
int GetRenownDefendersTeamSize(int squad, int maxConnected)
{
    return g_RenownInvasion ? RenownInvasionRedSize(maxConnected) : squad;
}

// Defender Bots RED should have: none in an empty server.
int RenownInvasionDefendersWanted(int humans)
{
    return humans > 0 ? RENOWN_INVASION_DEFENDERS : 0;
}

// Defender Bots to take out now: those above the wanted number, and one for a
// player who waits to join while every seat on RED is taken.
int RenownInvasionDefendersExtra(int humans, int bots, bool redFull, bool waiting)
{
    int extra = bots - RenownInvasionDefendersWanted(humans);
    if (extra < 1 && waiting && bots > 0 && redFull)
    {
        return 1;
    }
    return extra > 0 ? extra : 0;
}

// Bots come in between rounds. In a running round only a RED with no bot at
// all gets them: the last player left, the bots went too, and somebody is back.
bool RenownInvasionCanAddDefenders(bool running, int bots)
{
    return !running || bots == 0;
}

bool IsRenownInvasionRedFull()
{
    return GetTeamClientCount(view_as<int>(TFTeam_Red)) >= GetRenownSquadFillSize();
}

// RED is Defender Bots only (#96).
void FillRenownInvasionDefenders()
{
    int red = view_as<int>(TFTeam_Red);
    int humans;
    int bots;
    bool waiting;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsClientConnected(client))
        {
            continue;
        }
        if (IsRenownFillBotOnTeam(client, red))
        {
            bots++;
        }
        // A player still loading in counts too, as after a map change.
        else if (IsRenownPlayer(client) || !IsFakeClient(client))
        {
            humans++;
            waiting = waiting || (IsClientInGame(client) && GetClientTeam(client) == view_as<int>(TFTeam_Unassigned));
        }
    }
    int extra = RenownInvasionDefendersExtra(humans, bots, IsRenownInvasionRedFull(), waiting);
    if (extra > 0)
    {
        int kicked = KickRenownFillBots(red, extra, humans > 0 ? "A player takes this seat" : "No player left on the server");
        RenownTrace("invasion_kick_red", "kicked=%d humans=%d bots=%d waiting=%d", kicked, humans, bots, waiting);
        return;
    }
    int missing = RenownInvasionDefendersWanted(humans) - bots;
    float now = GetGameTime();
    // The game clock starts over on a new map: a time far ahead is stale.
    bool cooling = now < g_RenownInvasionNextFillAt && g_RenownInvasionNextFillAt - now <= RENOWN_INVASION_FILL_COOLDOWN;
    if (missing <= 0 || cooling || !RenownInvasionCanAddDefenders(GameRules_GetRoundState() == RoundState_RoundRunning, bots))
    {
        return;
    }
    g_RenownInvasionNextFillAt = now + RENOWN_INVASION_FILL_COOLDOWN;
    ServerCommand("sm_addbots %d", missing);
    RenownTrace("invasion_fill_red", "added=%d humans=%d bots=%d", missing, humans, bots);
    LogMessage("Renown Invasion adds %d Defender Bots to RED", missing);
}

// A player picks a team while RED is full: a bot steps out first, so TF2 does
// not turn them away. They go on to BLU as soon as they are in.
public Action Listener_RenownInvasionJoin(int client, const char[] command, int argc)
{
    int red = view_as<int>(TFTeam_Red);
    if (!g_RenownInvasion || client < 1 || !IsClientInGame(client) || IsFakeClient(client) || GetClientTeam(client) == red
        || GetClientTeam(client) == view_as<int>(TFTeam_Blue) || !IsRenownInvasionRedFull())
    {
        return Plugin_Continue;
    }
    if (KickRenownFillBots(red, 1, "A player takes this seat") > 0)
    {
        RenownTrace("invasion_make_room", "client=%d command=%s", client, command);
    }
    return Plugin_Continue;
}

// ---- Ready ------------------------------------------------------------------

public Action Listener_RenownInvasionReady(int client, const char[] command, int argc)
{
    if (!IsRenownInvasionBluPlayer(client))
    {
        return Plugin_Continue;
    }
    SetRenownInvasionReady(client, argc >= 1 ? GetCmdArgInt(1) != 0 : !g_RenownInvasionReady[client]);
    // TF2 ignores a BLU player's ready state in MvM.
    return Plugin_Handled;
}

public Action Command_RenownInvasionReady(int client, int args)
{
    if (IsRenownInvasionBluPlayer(client))
    {
        SetRenownInvasionReady(client, !g_RenownInvasionReady[client]);
    }
    return Plugin_Handled;
}

void SetRenownInvasionReady(int client, bool ready)
{
    if (GameRules_GetRoundState() == RoundState_RoundRunning || g_RenownInvasionReady[client] == ready)
    {
        return;
    }
    g_RenownInvasionReady[client] = ready;
    int robots, readyRobots;
    CountRenownInvasionReady(robots, readyRobots);
    RenownChatAll("{value}%N{reset} is %s (%d/%d)", client, ready ? "ready" : "not ready", readyRobots, robots);
    RenownTrace("invasion_ready", "client=%d ready=%d robots=%d ready_robots=%d", client, ready, robots, readyRobots);
}

void CountRenownInvasionReady(int &robots, int &readyRobots)
{
    robots = 0;
    readyRobots = 0;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownInvasionBluPlayer(client))
        {
            robots++;
            if (g_RenownInvasionReady[client])
            {
                readyRobots++;
            }
        }
    }
}

// RED's bots follow the robots: ready once every robot is, unready before.
void GateRenownInvasionDefendersReady()
{
    if (GameRules_GetRoundState() == RoundState_RoundRunning)
    {
        return;
    }
    int robots, readyRobots;
    CountRenownInvasionReady(robots, readyRobots);
    bool want = robots > 0 && readyRobots == robots;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsClientInGame(client) || !IsFakeClient(client) || IsRenownPlayer(client) || GetClientTeam(client) != view_as<int>(TFTeam_Red))
        {
            continue;
        }
        if ((GameRules_GetProp("m_bPlayerReady", 1, client) != 0) != want)
        {
            FakeClientCommand(client, "tournament_player_readystate %d", want ? 1 : 0);
        }
    }
}

public void Event_RenownInvasionBeginWave(Event event, const char[] name, bool dontBroadcast)
{
    for (int client = 1; client <= MaxClients; client++)
    {
        g_RenownInvasionReady[client] = false;
    }
}

// Every robot on BLU, and how many are ready, for the waiting hint.
void ShowRenownInvasionReadyHint()
{
    if (GameRules_GetRoundState() == RoundState_RoundRunning)
    {
        return;
    }
    int robots, readyRobots;
    CountRenownInvasionReady(robots, readyRobots);
    bool queueRun = GetRenownAutoReadyRule() == RenownAutoReady_Queue;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsRenownInvasionBluPlayer(client) || IsFakeClient(client) || g_RenownInvasionReady[client])
        {
            continue;
        }
        // A robot the server has not readied in this break waits for the
        // squad; one who un-readied readies with F4 again.
        if (queueRun && !IsRenownAutoReadyTaken(client))
        {
            PrintHintText(client, "The wave starts once everyone the queue sent is in (%d of %d robots ready)", readyRobots, robots);
        }
        else
        {
            PrintHintText(client, "Press F4 or type !ready to start the wave (%d of %d robots ready)", readyRobots, robots);
        }
    }
}
