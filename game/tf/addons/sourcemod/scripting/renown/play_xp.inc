#if defined _RENOWN_PLAY_XP_INCLUDED
    #endinput
#endif
#define _RENOWN_PLAY_XP_INCLUDED

// XP for playing, kills and assists (renowntf/renown#156), in every mode and
// next to the XP for credits. Included from progression.inc.
//
//   robot kill 0.325, robot assist 0.1625, giant kill 15, giant assist 3,
//   player kill 30, player assist 15, and 85 for each 5 minutes in a run.
//
// Those are the cvars' defaults; an admin sets them on the Tunables page.
// Most are parts of an XP, so each merc carries the rest until it is a whole
// one. It is paid in lumps of RENOWN_PLAY_XP_LUMP or more, so the hint does
// not come for every robot, and the last of it as the run ends or the merc
// leaves. A lump goes through AddPlayerXp like credits do, so the boosts
// (2x bank, Rush, playlist, birthday, duty) are put on once.
//
// A kill pays only while a wave runs (wave_counting.inc). A player who is
// AFK pays nothing for a kill on them, and a merc who is AFK gets
// renown_xp_afk_share percent of the time XP (wave_afk.inc). Bots get
// nothing, and a bot that holds a player's place counts as a robot.
//
// Log line, for each merc as their run ends: "play xp: <SteamID64> got <n> XP
// before boosts (kills <n>, assists <n>, time <n>, AFK <n> s) on <map>".

#define RENOWN_PLAY_XP_LUMP 15.0
// 40 robot kills are 13 XP: the float sum may stop just short of it.
#define RENOWN_PLAY_XP_EPSILON 0.0005
#define RENOWN_PLAY_XP_TIME_SECONDS 300.0

// Who died. The rates below follow the same order, a kill and an assist each.
#define RENOWN_PLAY_XP_NOBODY -1
#define RENOWN_PLAY_XP_ROBOT 0
#define RENOWN_PLAY_XP_GIANT 1
#define RENOWN_PLAY_XP_PLAYER 2

#define RENOWN_PLAY_XP_TIME 6
#define RENOWN_PLAY_XP_AFK 7
#define RENOWN_PLAY_XP_CVARS 8

ConVar g_CvarPlayXp[RENOWN_PLAY_XP_CVARS];
// Their names in the API's tunables (packages/game-data/src/tunables-plugin.ts).
char g_RenownPlayXpTunables[RENOWN_PLAY_XP_CVARS][] =
{
    "playXpRobotKill",
    "playXpRobotAssist",
    "playXpGiantKill",
    "playXpGiantAssist",
    "playXpPlayerKill",
    "playXpPlayerAssist",
    "playXpTime",
    "playXpAfkShare"
};

enum struct RenownPlayXpMerc
{
    // Earned and not paid yet, with the part of an XP that waits.
    float due;
    // Of this run, for the log line. All before boosts.
    int paid;
    float kills;
    float assists;
    float time;
    int awaySeconds;
    // AFK when they were last alive: dead time shows no input.
    bool away;

    // The whole XP of what is due. The rest stays.
    int Take()
    {
        int whole = RoundToFloor(this.due + RENOWN_PLAY_XP_EPSILON);
        if (whole <= 0)
        {
            return 0;
        }
        this.due -= float(whole);
        if (this.due < 0.0)
        {
            this.due = 0.0;
        }
        this.paid += whole;
        return whole;
    }

    void ClearRun()
    {
        this.paid = 0;
        this.kills = 0.0;
        this.assists = 0.0;
        this.time = 0.0;
        this.awaySeconds = 0;
    }
}

RenownPlayXpMerc g_PlayXp[MAXPLAYERS + 1];

void CreateRenownPlayXpConVars()
{
    g_CvarPlayXp[0] = CreateConVar("renown_xp_robot_kill", "0.325", "XP for a kill on a robot. Parts of an XP are carried per merc", _, true, 0.0, true, 100.0);
    g_CvarPlayXp[1] = CreateConVar("renown_xp_robot_assist", "0.1625", "XP for an assist on a robot", _, true, 0.0, true, 100.0);
    g_CvarPlayXp[2] = CreateConVar("renown_xp_giant_kill", "15", "XP for a kill on a giant robot", _, true, 0.0, true, 500.0);
    g_CvarPlayXp[3] = CreateConVar("renown_xp_giant_assist", "3", "XP for an assist on a giant robot", _, true, 0.0, true, 500.0);
    g_CvarPlayXp[4] = CreateConVar("renown_xp_player_kill", "30", "XP for a kill on a player who is not AFK", _, true, 0.0, true, 500.0);
    g_CvarPlayXp[5] = CreateConVar("renown_xp_player_assist", "15", "XP for an assist on a player who is not AFK", _, true, 0.0, true, 500.0);
    g_CvarPlayXp[RENOWN_PLAY_XP_TIME] = CreateConVar("renown_xp_time", "85", "XP for each 5 minutes on a team in a run", _, true, 0.0, true, 2000.0);
    g_CvarPlayXp[RENOWN_PLAY_XP_AFK] = CreateConVar("renown_xp_afk_share", "20", "Percent of the time XP a merc gets while AFK", _, true, 0.0, true, 100.0);
}

// Who was killed, for the rates. `robot`: one of the wave's robots. Any
// other bot is worth a robot, a Defender Bot in a player's place too.
int GetRenownPlayXpVictim(bool robot, bool giant, bool bot, bool enemy, bool idle)
{
    if (robot)
    {
        return giant ? RENOWN_PLAY_XP_GIANT : RENOWN_PLAY_XP_ROBOT;
    }
    if (!enemy)
    {
        return RENOWN_PLAY_XP_NOBODY;
    }
    if (bot)
    {
        return RENOWN_PLAY_XP_ROBOT;
    }
    return idle ? RENOWN_PLAY_XP_NOBODY : RENOWN_PLAY_XP_PLAYER;
}

float GetRenownPlayXpRate(int victimKind, bool assist)
{
    if (victimKind < RENOWN_PLAY_XP_ROBOT || victimKind > RENOWN_PLAY_XP_PLAYER)
    {
        return 0.0;
    }
    return g_CvarPlayXp[victimKind * 2 + (assist ? 1 : 0)].FloatValue;
}

// A real death, before the robot's tier is cleared (events_players.inc).
void OnRenownPlayXpDeath(Event event, int victim, int attacker)
{
    // A kill outside a wave pays nothing (wave_counting.inc).
    if (g_RenownEventUncounted || !IsClientInGame(victim))
    {
        return;
    }
    int assister = ResolveEventClient(event, "assister");
    PayRenownPlayXpKill(attacker, victim, false);
    if (assister != attacker)
    {
        PayRenownPlayXpKill(assister, victim, true);
    }
}

void PayRenownPlayXpKill(int client, int victim, bool assist)
{
    if (client == victim || !IsRenownPlayer(client))
    {
        return;
    }
    int victimTeam = GetClientTeam(victim);
    bool robot = IsThreatClient(victim);
    bool enemy = victimTeam > view_as<int>(TFTeam_Spectator) && victimTeam != GetClientTeam(client);
    int kind = GetRenownPlayXpVictim(robot, robot && IsRenownGiantRobot(victim), IsFakeClient(victim), enemy, IsRenownMercIdle(victim));
    AddRenownPlayXpKill(client, kind, assist);
}

void AddRenownPlayXpKill(int client, int victimKind, bool assist)
{
    float xp = GetRenownPlayXpRate(victimKind, assist);
    if (xp <= 0.0 || !IsRenownPlayer(client) || IsRenownProgressPaused(client))
    {
        return;
    }
    if (assist)
    {
        g_PlayXp[client].assists += xp;
    }
    else
    {
        g_PlayXp[client].kills += xp;
    }
    AddRenownPlayXpDue(client, xp);
}

// Once a second or so while a run goes on (TickRenownTimePlayed). Only on a
// team: who watches does not play.
void TickRenownPlayXp(int client, int seconds)
{
    if (GetClientTeam(client) <= view_as<int>(TFTeam_Spectator))
    {
        return;
    }
    // A merc who never picked a class is not dead, only absent.
    if (IsPlayerAlive(client) || TF2_GetPlayerClass(client) == TFClass_Unknown)
    {
        g_PlayXp[client].away = IsRenownMercIdle(client);
    }
    AddRenownPlayXpTime(client, seconds, g_PlayXp[client].away);
}

void AddRenownPlayXpTime(int client, int seconds, bool away)
{
    if (seconds <= 0 || !IsRenownPlayer(client) || IsRenownProgressPaused(client))
    {
        return;
    }
    float xp = g_CvarPlayXp[RENOWN_PLAY_XP_TIME].FloatValue * float(seconds) / RENOWN_PLAY_XP_TIME_SECONDS;
    if (away)
    {
        xp *= g_CvarPlayXp[RENOWN_PLAY_XP_AFK].FloatValue / 100.0;
        g_PlayXp[client].awaySeconds += seconds;
    }
    g_PlayXp[client].time += xp;
    AddRenownPlayXpDue(client, xp);
}

void AddRenownPlayXpDue(int client, float xp)
{
    g_PlayXp[client].due += xp;
    if (g_PlayXp[client].due + RENOWN_PLAY_XP_EPSILON >= RENOWN_PLAY_XP_LUMP)
    {
        PayRenownPlayXp(client);
    }
}

// The whole XP that is due, now. What is left of it waits.
void PayRenownPlayXp(int client)
{
    if (!IsRenownPlayer(client) || IsRenownProgressPaused(client))
    {
        return;
    }
    int xp = g_PlayXp[client].Take();
    if (xp <= 0)
    {
        return;
    }
    // First, as the hint may show at once.
    g_RenownXpNoticePlay[client] = SaturatingAdd(g_RenownXpNoticePlay[client], xp);
    AddPlayerXp(client, xp);
}

// The merc's run is over, or they leave it: pays what is due before their
// last save and writes the log line (leaderboards.inc).
void FinishRenownPlayXp(int client)
{
    if (!IsRenownPlayer(client) || !g_StateLoaded[client])
    {
        return;
    }
    PayRenownPlayXp(client);
    if (g_PlayXp[client].paid > 0)
    {
        char steamId[32], map[PLATFORM_MAX_PATH];
        if (!GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true))
        {
            strcopy(steamId, sizeof(steamId), "unknown");
        }
        GetRenownMapName(map, sizeof(map));
        LogMessage("play xp: %s got %d XP before boosts (kills %.1f, assists %.1f, time %.1f, AFK %d s) on %s", steamId, g_PlayXp[client].paid, g_PlayXp[client].kills, g_PlayXp[client].assists, g_PlayXp[client].time, g_PlayXp[client].awaySeconds, map);
    }
    g_PlayXp[client].ClearRun();
}

// A new merc in the slot, or the map ends (ResetRenownXpNotice).
void ResetRenownPlayXp(int client)
{
    g_PlayXp[client].due = 0.0;
    g_PlayXp[client].away = false;
    g_PlayXp[client].ClearRun();
}

#if defined _ripext_included_
// One number of the admin's Tunables page (server_config.inc). A server
// that never heard of the field keeps its cvar.
void ApplyRenownXpTunable(JSONObject tunables, const char[] name, ConVar cvar)
{
    if (cvar == null || !IsRenownTunableSet(tunables, name) || !HasRenownJsonValue(tunables, name))
    {
        return;
    }
    float value = ReadRenownJsonFloat(tunables, name, cvar.FloatValue);
    float change = value - cvar.FloatValue;
    if (value >= 0.0 && (change > 0.00005 || change < -0.00005))
    {
        cvar.SetFloat(value);
        LogMessage("Renown XP: the admin set %s to %.4f", name, value);
    }
}

void ApplyRenownPlayXpTunables(JSONObject root)
{
    if (root == null || !HasRenownJsonValue(root, "tunables"))
    {
        return;
    }
    JSONObject tunables = view_as<JSONObject>(root.Get("tunables"));
    for (int i = 0; i < RENOWN_PLAY_XP_CVARS; i++)
    {
        ApplyRenownXpTunable(tunables, g_RenownPlayXpTunables[i], g_CvarPlayXp[i]);
    }
    delete tunables;
}
#endif

#include "renown/play_xp_tests.inc"
