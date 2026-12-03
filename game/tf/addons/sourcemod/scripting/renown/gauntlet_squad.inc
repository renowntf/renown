#if defined _RENOWN_GAUNTLET_SQUAD_INCLUDED
    #endinput
#endif
#define _RENOWN_GAUNTLET_SQUAD_INCLUDED

// Gauntlet: who is in the run. The mercs on RED when the run's first wave
// starts are the squad, at most six, kept by user ID so a reconnect is a new
// merc. A merc who comes later watches from spectator until the run ends and
// joins the next one. A merc of the squad who leaves forfeits their run (it
// was paid when they left, gauntlet_rewards.inc); when the last one leaves
// the run is over.
// Included from gauntlet.inc.

int g_GauntletSquadUserId[MAXPLAYERS + 1];
// A merc waiting for the next run, by user ID.
int g_GauntletBenchUserId[MAXPLAYERS + 1];

void InitRenownGauntletSquad()
{
    AddCommandListener(OnRenownGauntletJoinTeam, "jointeam");
    AddCommandListener(OnRenownGauntletJoinTeam, "autoteam");
}

void ResetRenownGauntletSquad()
{
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        g_GauntletSquadUserId[client] = 0;
    }
}

// The most mercs on RED: a Gauntlet squad is a party of one to six.
int LimitRenownGauntletSquad(int mercs)
{
    return IsRenownGauntletRun() && mercs > RENOWN_GAUNTLET_SQUAD_MAX ? RENOWN_GAUNTLET_SQUAD_MAX : mercs;
}

bool IsRenownGauntletSquad(int client)
{
    return client >= 1 && client <= MaxClients && g_GauntletSquadUserId[client] != 0 && IsClientInGame(client) && g_GauntletSquadUserId[client] == GetClientUserId(client);
}

int CountRenownGauntletSquad()
{
    int count = 0;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownGauntletSquad(client))
        {
            count++;
        }
    }
    return count;
}

// The run's first wave starts: the mercs on RED now are the squad. False
// when there is nobody, or the map is about to change after a lost run.
bool LockRenownGauntletSquad()
{
    if (g_PlaylistRotationStage != Rotation_Idle)
    {
        return false;
    }
    int count = 0;
    for (int client = 1; client <= MaxClients && count < RENOWN_GAUNTLET_SQUAD_MAX; client++)
    {
        if (IsRenownPlayer(client) && GetClientTeam(client) == view_as<int>(TFTeam_Red))
        {
            g_GauntletSquadUserId[client] = GetClientUserId(client);
            g_GauntletBenchUserId[client] = 0;
            count++;
        }
    }
    if (count == 0)
    {
        return false;
    }
    g_GauntletLocked = true;
    RenownTrace("gauntlet_squad", "mercs=%d parts=%d run=%s", count, g_GauntletSpareParts, g_RunId);
    RenownChatAll("The {value}Gauntlet{reset} begins: {value}%d{reset} merc%s, {value}%d{reset} Spare Parts. Pick a perk after every wave; when the parts are gone, the run is over.", count, count == 1 ? "" : "s", g_GauntletSpareParts);
    return true;
}

bool IsRenownGauntletBenched(int client)
{
    return g_GauntletBenchUserId[client] != 0 && g_GauntletBenchUserId[client] == GetClientUserId(client);
}

// True when this merc must stay out of RED: a run is on and they are not in
// its squad. Moves them to spectator once. From the join tick
// (exp_public.inc) and the Gauntlet tick.
bool HoldRenownGauntletJoin(int client)
{
    if (!IsRenownGauntletRun() || !g_GauntletLocked || !IsRenownPlayer(client) || IsRenownGauntletSquad(client))
    {
        return false;
    }
    if (!IsRenownGauntletBenched(client))
    {
        g_GauntletBenchUserId[client] = GetClientUserId(client);
        RenownTrace("gauntlet_bench", "client=%d", client);
        RenownChat(client, "A {value}Gauntlet{reset} run is on with its own squad. Watch from here; you join the next run.");
    }
    if (GetClientTeam(client) != view_as<int>(TFTeam_Spectator))
    {
        ChangeClientTeam(client, view_as<int>(TFTeam_Spectator));
    }
    return true;
}

void TickRenownGauntletSquad()
{
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsRenownPlayer(client))
        {
            continue;
        }
        if (g_GauntletLocked)
        {
            HoldRenownGauntletJoin(client);
            continue;
        }
        if (!IsRenownGauntletBenched(client))
        {
            continue;
        }
        // The run is over: the next one is theirs too.
        g_GauntletBenchUserId[client] = 0;
        RenownTrace("gauntlet_unbench", "client=%d", client);
        RenownChat(client, "The last run is over. Join {value}RED{reset}: the next Gauntlet starts with the next wave.");
        if (IsRenownExpeditionPublic())
        {
            // The join tick puts them on RED as a new arrival.
            g_ExpJoinUserId[client] = 0;
        }
        else if (!IsFakeClient(client))
        {
            ShowVGUIPanel(client, "team");
        }
    }
}

// jointeam and autoteam: a merc outside the squad cannot join a team while a
// run is on. Spectating stays open.
public Action OnRenownGauntletJoinTeam(int client, const char[] command, int args)
{
    if (!IsRenownGauntletRun() || !g_GauntletLocked || !IsRenownPlayer(client) || IsRenownGauntletSquad(client))
    {
        return Plugin_Continue;
    }
    char team[16];
    GetCmdArg(1, team, sizeof(team));
    if (StrEqual(command, "jointeam", false) && StrContains(team, "spec", false) == 0)
    {
        return Plugin_Continue;
    }
    RenownChat(client, "This {value}Gauntlet{reset} run is the squad's. You join the next run when this one ends.");
    return Plugin_Handled;
}

// A merc leaves the server, after their run was paid (leaderboards.inc).
void OnRenownGauntletClientDisconnect(int client)
{
    bool wasSquad = IsRenownGauntletSquad(client);
    g_GauntletSquadUserId[client] = 0;
    g_GauntletBenchUserId[client] = 0;
    ResetRenownGauntletMerc(client);
    if (wasSquad && g_GauntletLocked)
    {
        RenownTrace("gauntlet_left", "client=%d squad=%d", client, CountRenownGauntletSquad());
        // Once the slot is gone: the last merc of the squad ends the run.
        CreateTimer(0.2, Timer_RenownGauntletSquadLeft, g_PlaylistSerial, TIMER_FLAG_NO_MAPCHANGE);
    }
}

public Action Timer_RenownGauntletSquadLeft(Handle timer, any serial)
{
    if (serial != g_PlaylistSerial || !g_GauntletLocked || !g_RunActive || !IsRenownGauntletRun() || CountRenownGauntletSquad() > 0)
    {
        return Plugin_Stop;
    }
    RenownTrace("gauntlet_squad_gone", "depth=%d", g_GauntletDepth);
    LogMessage("Renown Gauntlet on %s: the whole squad left at depth %d; the run is over", g_CurrentMap, g_GauntletDepth);
    g_GauntletLost = true;
    FinishRenownRun(false);
    OnRenownGauntletRunLost();
    return Plugin_Stop;
}
