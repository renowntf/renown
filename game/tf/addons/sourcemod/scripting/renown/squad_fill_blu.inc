#if defined _RENOWN_SQUAD_FILL_BLU_INCLUDED
    #endinput
#endif
#define _RENOWN_SQUAD_FILL_BLU_INCLUDED

// Squad fill on an Attack mission and in Invasion (#346), where the mercs play
// BLU (aot_side.inc). squad_fill.inc counts the seats; this part gets the bots
// to BLU and keeps them there. RED stays the robots' side.
//
// Defender Bots takes the side from sm_redbots_manager_team, which our build
// of it has: 3 (BLU) while the mission is an Attack one, else 2 (RED). It is
// put back to RED when the map ends and when this plugin unloads.
//
// Attack on Teufort sends every bot on BLU to RED on the next frame, as bots
// are the robots there. A fill bot is marked with AOT's own aot_test_human the
// moment it joins BLU, so AOT treats it as a human of the squad. AOT forgets
// the mark when the bot leaves. Without that command or that setting there is
// no fill on an Attack mission.
//
// AOT brings only humans back from spectator when a round starts over, and
// the wave spawner takes bots from there. A marked bot off BLU is kicked, and
// a new one takes the seat.

#define RENOWN_FILL_TEAM_CVAR "sm_redbots_manager_team"
#define RENOWN_FILL_MARK_COMMAND "aot_test_human"
// The name Defender Bots adds its bots with, before it gives them their own.
#define RENOWN_FILL_BOT_NAME "TFBOT_SEX_HAVER"

// The userid a client was marked with: a new client in the slot has another.
int g_RenownFillBluUserId[MAXPLAYERS + 1];
bool g_RenownFillBluAdopted;

void InitRenownSquadFillBlu()
{
    HookEvent("player_team", Event_RenownFillBluTeam);
    HookEvent("player_spawn", Event_RenownFillBluSpawn);
}

// Defender Bots' team setting for the mission's side.
int RenownFillTeamValue(bool attack)
{
    return view_as<int>(attack ? TFTeam_Blue : TFTeam_Red);
}

// An Attack mission needs both the team setting and AOT's mark.
bool RenownFillSideReady(bool attack, bool hasTeamCvar, bool hasMark)
{
    return !attack || (hasTeamCvar && hasMark);
}

bool IsRenownFillSideReady()
{
    return RenownFillSideReady(IsRenownAotAttack(), FindConVar(RENOWN_FILL_TEAM_CVAR) != null, CommandExists(RENOWN_FILL_MARK_COMMAND));
}

bool IsRenownFillBluMarked(int client)
{
    return g_RenownFillBluUserId[client] != 0 && g_RenownFillBluUserId[client] == GetClientUserId(client);
}

void SetRenownFillTeam(bool attack)
{
    ConVar team = FindConVar(RENOWN_FILL_TEAM_CVAR);
    int value = RenownFillTeamValue(attack);
    if (team != null && team.IntValue != value)
    {
        team.IntValue = value;
    }
}

// Map end and plugin unload.
void ResetRenownSquadFillBlu()
{
    SetRenownFillTeam(false);
}

// Every rules tick (0.25 s), with fill on or off: bots players voted in join
// the mercs' side too.
void SyncRenownSquadFillBlu()
{
    bool attack = IsRenownMvmRuntime() && IsRenownAotAttack();
    SetRenownFillTeam(attack);
    if (attack && !g_RenownFillBluAdopted)
    {
        AdoptRenownFillBlu();
    }
    g_RenownFillBluAdopted = true;
}

// The plugin was reloaded in an Attack mission: the bots AOT still treats as
// humans are the fill's.
void AdoptRenownFillBlu()
{
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownFillBluCandidate(client) && (GetEntityFlags(client) & FL_FAKECLIENT) == 0)
        {
            g_RenownFillBluUserId[client] = GetClientUserId(client);
        }
    }
}

// A bot on BLU that is not Renown's own, SourceTV or a test stand-in.
bool IsRenownFillBluCandidate(int client)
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
    return GetClientTeam(client) == view_as<int>(TFTeam_Blue);
}

// The team changes after this event, so its own team is what counts.
public void Event_RenownFillBluTeam(Event event, const char[] name, bool dontBroadcast)
{
    if (event.GetInt("team") == view_as<int>(TFTeam_Blue) && !event.GetBool("disconnect"))
    {
        MarkRenownFillBlu(GetClientOfUserId(event.GetInt("userid")));
    }
}

public void Event_RenownFillBluSpawn(Event event, const char[] name, bool dontBroadcast)
{
    int client = GetClientOfUserId(event.GetInt("userid"));
    if (client > 0 && IsClientInGame(client) && GetClientTeam(client) == view_as<int>(TFTeam_Blue))
    {
        MarkRenownFillBlu(client);
    }
}

void MarkRenownFillBlu(int client)
{
    if (client < 1 || !IsClientInGame(client) || !IsFakeClient(client) || !IsRenownAotAttack() || IsRenownFillBluMarked(client) || !CommandExists(RENOWN_FILL_MARK_COMMAND))
    {
        return;
    }
    char clientName[MAX_NAME_LENGTH];
    GetClientName(client, clientName, sizeof(clientName));
    if (StrContains(clientName, RENOWN_FILL_BOT_NAME) == -1)
    {
        return;
    }
    int userId = GetClientUserId(client);
    g_RenownFillBluUserId[client] = userId;
    ServerCommand("%s #%d 1", RENOWN_FILL_MARK_COMMAND, userId);
    LogMessage("Renown squad fill: a Defender Bot takes a BLU seat (Attack mission)");
}

// Once a second on an Attack mission: a fill bot the round start left in
// spectator goes, before the wave spawner takes it for a robot.
void KickRenownFillOffBlu()
{
    if (!IsRenownAotAttack())
    {
        return;
    }
    int kicked;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsClientInGame(client) && IsRenownFillBluMarked(client) && GetClientTeam(client) <= view_as<int>(TFTeam_Spectator))
        {
            KickClient(client, "A new bot takes this seat");
            kicked++;
        }
    }
    if (kicked > 0)
    {
        RenownTrace("squad_fill_off_blu", "kicked=%d", kicked);
        LogMessage("Renown squad fill: %d Defender Bots left BLU and are replaced", kicked);
    }
}
