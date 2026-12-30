#if defined _RENOWN_AOT_SIDE_INCLUDED
    #endinput
#endif
#define _RENOWN_AOT_SIDE_INCLUDED

// The side of an Attack on Teufort mission (#177). Defend: the humans play
// RED and hold their base while the robots attack, as in Mann vs. Machine.
// Attack: the humans play BLU and take RED's objective while the robots
// defend it. Matchmaking sends the side with the mission (the playlist
// answer's "aotSide" and next "aotSide"). Renown sets AOT's side settings
// while the map loads (AOT_OnPlanMission, aot_bridge.inc), before AOT reads
// them, and keeps them for the whole mission: join, leave, reconnect and a
// reload of the map never change the side, and the side commands are off.
// Renown's aot.cfg leaves these settings out (tools/aot-files.ts).

#define RENOWN_AOT_SIDE_CVARS 4
#define RENOWN_AOT_SIDE_NOTICE_DELAY 7.0

// aot_mode goes last: its change is the one AOT acts on, and by then the
// other settings already name the side.
char g_RenownAotSideCvarNames[RENOWN_AOT_SIDE_CVARS][] = {"aot_team_start", "aot_blu_role", "aot_team_vote", "aot_mode"};
// The side of the running AOT mission and the map it was set for.
char g_RenownAotSide[RENOWN_AOT_SIDE_LENGTH] = "defend";
char g_RenownAotSideMap[PLATFORM_MAX_PATH];
bool g_RenownAotSideWriting;
bool g_RenownAotSideHooked;
int g_RenownAotSideNoticeUserId[MAXPLAYERS + 1];

void InitRenownAotSide()
{
    // How long each Attack wave took (invasion_wave_time.inc).
    InitRenownInvasionWaveTime();
    AddCommandListener(Listener_RenownAotSideCommand, "sm_side");
    AddCommandListener(Listener_RenownAotSideCommand, "sm_aot_side");
    AddCommandListener(Listener_RenownAotSideCommand, "sm_blu");
    AddCommandListener(Listener_RenownAotSideCommand, "sm_red");
#if defined RENOWN_TESTS
    // The side lock on a real AOT map (aot_side_tests.inc).
    RegServerCmd("sm_renown_test_aotside", Command_RenownTestAotSide, "Test build: a stand-in merc leaves and rejoins a Defend AOT mission; the side stays");
#endif
}

bool IsRenownAotSideName(const char[] side)
{
    return StrEqual(side, "attack") || StrEqual(side, "defend");
}

// AOT's value of setting index for a side. Defend is aot_mode defend (RED
// only); its team settings start RED, so a switch to team mode would not
// move anyone. Attack is team mode with every human on BLU, attacking.
void GetRenownAotSideCvarValue(const char[] side, int index, char[] value, int maxlen)
{
    bool attack = StrEqual(side, "attack");
    switch (index)
    {
        case 0: strcopy(value, maxlen, attack ? "blu" : "red");
        case 1: strcopy(value, maxlen, "attack");
        case 2: strcopy(value, maxlen, "0");
        default: strcopy(value, maxlen, attack ? "team" : "defend");
    }
}

// The side a loading map plays: the one the playlist sent with it, the
// running mission's when the same map loads again, else Defend.
void GetRenownAotSideFor(const char[] map, char[] side, int maxlen)
{
    bool pending = g_PlaylistPendingMap[0] != '\0' && (StrEqual(g_PlaylistPendingMap, map, false) || StrEqual(g_PlaylistPendingLevel, map, false));
    if (pending && IsRenownAotSideName(g_PlaylistPendingAotSide))
    {
        strcopy(side, maxlen, g_PlaylistPendingAotSide);
    }
    else if (g_RenownAotSideMap[0] != '\0' && StrEqual(g_RenownAotSideMap, map, false))
    {
        strcopy(side, maxlen, g_RenownAotSide);
    }
    else
    {
        strcopy(side, maxlen, "defend");
    }
}

// While map loads (AOT_OnPlanMission): its side, set before AOT reads it.
void PlanRenownAotSide(const char[] map)
{
    char side[RENOWN_AOT_SIDE_LENGTH];
    GetRenownAotSideFor(map, side, sizeof(side));
    strcopy(g_RenownAotSide, sizeof(g_RenownAotSide), side);
    strcopy(g_RenownAotSideMap, sizeof(g_RenownAotSideMap), map);
    DropRenownInvasionWaveTime();
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        g_RenownAotSideNoticeUserId[client] = 0;
    }
    LogMessage("Renown: AOT mission on %s plays %s (#177)", map, side);
    WriteRenownAotSideCvars();
}

// Writes the side's values; a value that is already right is left alone, so
// AOT sees no change.
void WriteRenownAotSideCvars()
{
    char value[16], current[16];
    g_RenownAotSideWriting = true;
    for (int index = 0; index < RENOWN_AOT_SIDE_CVARS; index++)
    {
        ConVar cvar = FindConVar(g_RenownAotSideCvarNames[index]);
        if (cvar == null)
        {
            continue;
        }
        GetRenownAotSideCvarValue(g_RenownAotSide, index, value, sizeof(value));
        cvar.GetString(current, sizeof(current));
        if (!StrEqual(current, value, false))
        {
            cvar.SetString(value);
        }
    }
    g_RenownAotSideWriting = false;
}

// aot.smx is there: lock its side settings. A plugin reload in the middle of
// an Attack mission keeps Attack.
void StartRenownAotSideLock()
{
    if (!LibraryExists("aot") || FindConVar("aot_mode") == null)
    {
        return;
    }
    if (g_RenownAotSideMap[0] == '\0' && IsRenownAotMap() && GetFeatureStatus(FeatureType_Native, "AOT_GetHumanTeam") == FeatureStatus_Available)
    {
        strcopy(g_RenownAotSide, sizeof(g_RenownAotSide), AOT_GetHumanTeam() == view_as<int>(TFTeam_Blue) ? "attack" : "defend");
        strcopy(g_RenownAotSideMap, sizeof(g_RenownAotSideMap), g_CurrentMap);
    }
    if (!g_RenownAotSideHooked)
    {
        g_RenownAotSideHooked = true;
        for (int index = 0; index < RENOWN_AOT_SIDE_CVARS; index++)
        {
            FindConVar(g_RenownAotSideCvarNames[index]).AddChangeHook(OnRenownAotSideCvarChanged);
        }
    }
    // At server start no map is loaded yet: a write now would run AOT's mode
    // change without game rules, which throws (#277). The first map's
    // configs write it (RenownAotSideConfigsExecuted).
    if (FindEntityByClassname(-1, "tf_gamerules") == -1)
    {
        return;
    }
    WriteRenownAotSideCvars();
}

// An MvM map has no AOT mission, so nothing plans a side for it. Defend is
// what AOT has of itself: Invasion's Attack must not stay on (#697).
void ForgetRenownAotSideOnMvm(bool mvm)
{
    if (mvm)
    {
        strcopy(g_RenownAotSide, sizeof(g_RenownAotSide), "defend");
        g_RenownAotSideMap[0] = '\0';
    }
}

// A map is loaded and its configs ran: the side settings are written now if
// the lock had to wait for a map at server start.
void RenownAotSideConfigsExecuted()
{
    ForgetRenownAotSideOnMvm(IsMvMMap());
    if (g_RenownAotSideHooked)
    {
        WriteRenownAotSideCvars();
    }
}

public void OnAllPluginsLoaded()
{
    StartRenownAotSideLock();
}

public void OnLibraryAdded(const char[] name)
{
    if (StrEqual(name, "aot"))
    {
        StartRenownAotSideLock();
    }
}

int FindRenownAotSideCvar(const char[] name)
{
    for (int index = 0; index < RENOWN_AOT_SIDE_CVARS; index++)
    {
        if (StrEqual(name, g_RenownAotSideCvarNames[index], false))
        {
            return index;
        }
    }
    return -1;
}

// A config, an admin or RCON changed a side setting: it goes back.
public void OnRenownAotSideCvarChanged(ConVar convar, const char[] oldValue, const char[] newValue)
{
    if (g_RenownAotSideWriting)
    {
        return;
    }
    char name[32], value[16];
    convar.GetName(name, sizeof(name));
    int index = FindRenownAotSideCvar(name);
    if (index == -1)
    {
        return;
    }
    GetRenownAotSideCvarValue(g_RenownAotSide, index, value, sizeof(value));
    if (StrEqual(newValue, value, false))
    {
        return;
    }
    LogMessage("Renown: %s stays \"%s\": this AOT mission plays %s to the end (#177)", name, value, g_RenownAotSide);
    g_RenownAotSideWriting = true;
    convar.SetString(value);
    g_RenownAotSideWriting = false;
}

// AOT's side commands on an AOT map: the vote and the admin switch always,
// sm_blu always (mixed mode's), and sm_red in an Attack mission.
bool IsRenownAotSideCommandBlocked(const char[] command, const char[] side, bool aotMap)
{
    if (!aotMap)
    {
        return false;
    }
    if (StrEqual(command, "sm_side", false) || StrEqual(command, "sm_aot_side", false) || StrEqual(command, "sm_blu", false))
    {
        return true;
    }
    return StrEqual(command, "sm_red", false) && StrEqual(side, "attack");
}

public Action Listener_RenownAotSideCommand(int client, const char[] command, int argc)
{
    if (!IsRenownAotSideCommandBlocked(command, g_RenownAotSide, IsRenownAotMap()))
    {
        return Plugin_Continue;
    }
    char team[8];
    strcopy(team, sizeof(team), StrEqual(g_RenownAotSide, "attack") ? "BLU" : "RED");
    if (client > 0 && IsClientInGame(client))
    {
        RenownChat(client, "This mission's side is fixed: {value}%s{reset}", team);
    }
    else
    {
        ReplyToCommand(client, "Side fixed for this mission: humans play %s", team);
    }
    return Plugin_Handled;
}

// The side for the playlist request: the running AOT mission's, set while
// the map loaded. Empty on a map without AOT.
void GetRenownAotQuerySide(char[] side, int maxlen)
{
    side[0] = '\0';
    if (IsRenownAotMap())
    {
        strcopy(side, maxlen, g_RenownAotSide);
    }
}

#if defined _ripext_included_
// "aotSide" in a heartbeat, live report or run: only on an AOT map.
void AddRenownAotSide(JSONObject payload)
{
    if (IsRenownAotMap())
    {
        payload.SetString("aotSide", g_RenownAotSide);
    }
}
#endif

// The playlist answer names a side for this map other than the one it
// loaded for: the loaded side stays to the end of the mission, and the log
// says so.
bool IsRenownAotOtherSide(const char[] side)
{
    return IsRenownAotSideName(side) && IsRenownAotMap() && !StrEqual(side, g_RenownAotSide);
}

void CheckRenownAotAnswerSide(const char[] side)
{
    if (IsRenownAotOtherSide(side))
    {
        LogMessage("Renown: the playlist names %s for %s, which loaded for %s; %s stays to the end of the mission (#177)", side, g_CurrentMap, g_RenownAotSide, g_RenownAotSide);
    }
}

#if defined _ripext_included_
// A side from the API: "attack" or "defend", else empty.
void ReadRenownAotSide(JSONObject json, char[] side, int maxlen)
{
    if (!ReadRenownJsonString(json, "aotSide", side, maxlen) || !IsRenownAotSideName(side))
    {
        side[0] = '\0';
    }
}
#endif

void FormatRenownAotSideNotice(const char[] side, char[] line, int maxlen)
{
    if (StrEqual(side, "attack"))
    {
        strcopy(line, maxlen, "AOT mission, {value}Attack{reset}: everyone plays BLU and takes RED's objective to the end");
    }
    else
    {
        strcopy(line, maxlen, "AOT mission, {value}Defend{reset}: everyone plays RED and holds the base to the end");
    }
}

// The mission's side, once a map to each merc who joins a team, and to
// everyone when a mission starts with them in the game.
void QueueRenownAotSideNotice(int client)
{
    if (!IsRenownAotMap() || !IsRenownPlayer(client) || GetClientTeam(client) < view_as<int>(TFTeam_Red))
    {
        return;
    }
    int userId = GetClientUserId(client);
    if (g_RenownAotSideNoticeUserId[client] == userId)
    {
        return;
    }
    g_RenownAotSideNoticeUserId[client] = userId;
    CreateTimer(RENOWN_AOT_SIDE_NOTICE_DELAY, Timer_RenownAotSideNotice, userId, TIMER_FLAG_NO_MAPCHANGE);
}

public Action Timer_RenownAotSideNotice(Handle timer, any userId)
{
    int client = GetClientOfUserId(userId);
    if (client > 0 && IsRenownPlayer(client) && IsRenownAotMap())
    {
        char line[160];
        FormatRenownAotSideNotice(g_RenownAotSide, line, sizeof(line));
        RenownChat(client, line);
    }
    return Plugin_Stop;
}

void AnnounceRenownAotSide()
{
    char line[160];
    FormatRenownAotSideNotice(g_RenownAotSide, line, sizeof(line));
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsClientInGame(client) && IsRenownPlayer(client))
        {
            g_RenownAotSideNoticeUserId[client] = GetClientUserId(client);
            RenownChat(client, line);
        }
    }
}

#include "renown/invasion_wave_time.inc"

// ---- Teams ------------------------------------------------------------------

// Attack on Teufort's Attack side: the humans play BLU and the mission's robots
// hold RED (#132). Everywhere else the mercs are RED and the robots BLU.
bool IsRenownAotAttack()
{
    return g_RenownAotSide[0] == 'a' && StrEqual(g_RenownAotSide, "attack") && (g_RenownAotRuntime || IsRenownAotMap());
}

// The mercs' team: whoever the humans are. What pays a RED merc in a Defend
// mission pays a BLU one on Attack.
int RenownMercTeam()
{
    return IsRenownAotAttack() ? view_as<int>(TFTeam_Blue) : view_as<int>(TFTeam_Red);
}

// The robots' team: the other one.
int RenownRobotTeam()
{
    return IsRenownAotAttack() ? view_as<int>(TFTeam_Red) : view_as<int>(TFTeam_Blue);
}
