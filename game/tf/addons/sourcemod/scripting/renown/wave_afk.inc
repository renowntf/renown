#if defined _RENOWN_WAVE_AFK_INCLUDED
    #endinput
#endif
#define _RENOWN_WAVE_AFK_INCLUDED

// How long each merc was AFK in a wave (renowntf/renown#334), in seconds of
// the fight. Included from wave_credit.inc, which asks here who gets a wave.
//
// AFK starts at the last input, once there was none for
// RENOWN_AFK_AFTER_SECONDS. Input is a key that goes down or up, a view that
// moves, a Medic who holds the beam, a choice in a menu and buying upgrades,
// so an Engineer at a sentry is not AFK. Breaks, dead time and the first
// RENOWN_AFK_JOIN_SECONDS after joining do not count.
//
// AFK for more than renown_afk_share percent of a wave: the merc does not get
// that wave (no stars, records or rewards), and nobody else loses anything.
// AFK for more than that of the run's won waves: the run is not one of theirs.
//
// Log line: "afk: <SteamID64> was away <n> of <n> s of wave <n> on <map>",
// with ", it does not count for them" when it does not.

#define RENOWN_AFK_AFTER_SECONDS 30
#define RENOWN_AFK_JOIN_SECONDS 15

// A wave of g_WaveAfkWaves: seconds fought (16 bits), seconds AFK (15 bits)
// and whether the wave was refused for it.
#define RENOWN_AFK_MAX_FOUGHT 0xFFFF
#define RENOWN_AFK_MAX_AWAY 0x7FFF
#define RENOWN_AFK_REFUSED (1 << 31)

enum struct RenownWaveAway
{
    // Of the wave: seconds alive in the fight, and those without input.
    int fought;
    int away;
    // Seconds since the last input, breaks and dead time too.
    int idle;
    // Those of them in this wave that are not in `away` yet.
    int pending;
    // Seconds in a fight since they joined, up to RENOWN_AFK_JOIN_SECONDS.
    int joined;

    // A new wave. Who was AFK in the break is AFK from its first second.
    void NewWave()
    {
        this.fought = 0;
        this.away = 0;
        this.pending = 0;
    }

    void Input()
    {
        this.idle = 0;
        this.pending = 0;
    }

    // One second. `fights`: alive while a wave runs.
    void Second(bool fights, bool input)
    {
        if (input)
        {
            this.Input();
        }
        else
        {
            this.idle++;
        }
        if (!fights)
        {
            return;
        }
        if (this.joined < RENOWN_AFK_JOIN_SECONDS)
        {
            this.joined++;
            return;
        }
        this.fought++;
        if (input)
        {
            return;
        }
        this.pending++;
        if (this.idle >= RENOWN_AFK_AFTER_SECONDS)
        {
            this.away += this.pending;
            this.pending = 0;
        }
    }
}

ConVar g_CvarAfkShare;
RenownWaveAway g_WaveAfk[MAXPLAYERS + 1];
int g_WaveAfkButtons[MAXPLAYERS + 1];
float g_WaveAfkView[MAXPLAYERS + 1][3];
// Alive a second ago: a spawn turns the view by itself.
bool g_WaveAfkAlive[MAXPLAYERS + 1];
// The run's won waves the merc was there for, packed as above.
int g_WaveAfkWaves[MAXPLAYERS + 1][RENOWN_MAX_WAVE_RECORDS];
// The same of mercs who left during the run, by SteamID64.
StringMap g_WaveAfkLeft;

void InitRenownWaveAfk()
{
    g_CvarAfkShare = CreateConVar("renown_afk_share", "50", "A merc AFK for more than this percent of a wave does not get it, and AFK for more than this percent of a run it is not one of their runs. 100 turns it off", _, true, 1.0, true, 100.0);
    g_WaveAfkLeft = new StringMap();
    AddCommandListener(OnRenownAfkMenuChoice, "menuselect");
    CreateTimer(1.0, Timer_RenownWaveAfk, _, TIMER_REPEAT);
}

// They did something the keys do not show, such as buying upgrades.
void TouchRenownWaveAfk(int client)
{
    if (client >= 1 && client <= MaxClients)
    {
        g_WaveAfk[client].Input();
        ResetRenownAfkKick(client);
    }
}

public Action OnRenownAfkMenuChoice(int client, const char[] command, int argc)
{
    TouchRenownWaveAfk(client);
    return Plugin_Continue;
}

public Action Timer_RenownWaveAfk(Handle timer)
{
    bool counting = IsRenownWaveCounting();
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownRobotMerc(client))
        {
            bool alive = IsPlayerAlive(client);
            bool input = ReadRenownAfkInput(client, alive);
            g_WaveAfk[client].Second(alive && counting, input);
            // Too long without input: moved out (afk_kick.inc). A merc who
            // never picked a class is not dead, only absent.
            bool absent = !alive && TF2_GetPlayerClass(client) == TFClass_Unknown;
            StepRenownAfkKick(client, counting && (alive || absent), input);
        }
        else if (IsRenownPlayer(client) && GetClientTeam(client) > view_as<int>(TFTeam_Spectator))
        {
            // On the other team: only whether they are AFK, for play_xp.inc.
            g_WaveAfk[client].Second(false, ReadRenownAfkInput(client, IsPlayerAlive(client)));
        }
        else if (IsRenownAfkBystander(client))
        {
            StepRenownAfkKick(client, counting, ReadRenownAfkInput(client, false));
        }
    }
    return Plugin_Continue;
}

// No input for so long that they count as AFK now (play_xp.inc).
bool IsRenownMercIdle(int client)
{
    return g_WaveAfk[client].idle >= RENOWN_AFK_AFTER_SECONDS;
}

// Did they do anything since a second ago?
bool ReadRenownAfkInput(int client, bool alive)
{
    int buttons = GetClientButtons(client);
    float view[3];
    GetClientEyeAngles(client, view);
    bool input = buttons != g_WaveAfkButtons[client];
    if (alive && g_WaveAfkAlive[client])
    {
        bool turned = view[0] != g_WaveAfkView[client][0] || view[1] != g_WaveAfkView[client][1];
        bool beam = (buttons & IN_ATTACK) != 0 && TF2_GetPlayerClass(client) == TFClass_Medic;
        input = input || turned || beam;
    }
    g_WaveAfkButtons[client] = buttons;
    g_WaveAfkView[client] = view;
    g_WaveAfkAlive[client] = alive;
    return input;
}

// ---- The run's waves ---------------------------------------------------------

bool IsRenownAfkTooLong(int away, int fought, int share)
{
    return away > 0 && away * 100 > fought * share;
}

int GetRenownAfkShare()
{
    return g_CvarAfkShare == null ? 50 : g_CvarAfkShare.IntValue;
}

int PackRenownAfkWave(int away, int fought, bool refused)
{
    int packed = (fought < RENOWN_AFK_MAX_FOUGHT ? fought : RENOWN_AFK_MAX_FOUGHT);
    packed |= (away < RENOWN_AFK_MAX_AWAY ? away : RENOWN_AFK_MAX_AWAY) << 16;
    return refused ? packed | RENOWN_AFK_REFUSED : packed;
}

int GetRenownAfkFought(int packed)
{
    return packed & RENOWN_AFK_MAX_FOUGHT;
}

int GetRenownAfkAway(int packed)
{
    return (packed >> 16) & RENOWN_AFK_MAX_AWAY;
}

void OpenRenownWaveAfk()
{
    for (int client = 1; client <= MaxClients; client++)
    {
        g_WaveAfk[client].NewWave();
    }
}

// The wave is won and the merc was there for all of it: keeps their time.
// True when they were AFK too long to get it.
bool SettleRenownWaveAfk(int client, int wave)
{
    int away = g_WaveAfk[client].away;
    int fought = g_WaveAfk[client].fought;
    bool refused = IsRenownAfkTooLong(away, fought, GetRenownAfkShare());
    if (IsRenownWaveCreditWave(wave))
    {
        g_WaveAfkWaves[client][wave - 1] = PackRenownAfkWave(away, fought, refused);
    }
#if defined RENOWN_TESTS
    if (g_WaveCreditTesting)
    {
        return refused;
    }
#endif
    if (away > 0)
    {
        char steamId[32];
        if (!GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true))
        {
            strcopy(steamId, sizeof(steamId), "unknown");
        }
        LogMessage("afk: %s was away %d of %d s of wave %d on %s%s", steamId, away, fought, wave, g_CurrentMap, refused ? ", it does not count for them" : "");
    }
    if (refused)
    {
        TellRenownAfk(client, away, fought, "this wave gives you no stars, records or rewards");
    }
    return refused;
}

void TellRenownAfk(int client, int away, int fought, const char[] what)
{
    RenownChat(client, "You were AFK for {value}%d:%02d{reset} of %d:%02d, so %s", away / 60, away % 60, fought / 60, fought % 60, what);
}

// They were there for this won wave, but AFK for most of it.
bool WasRenownWaveAfk(int client, int wave)
{
    return client >= 1 && client <= MaxClients && IsRenownWaveCreditWave(wave) && (g_WaveAfkWaves[client][wave - 1] & RENOWN_AFK_REFUSED) != 0;
}

// The merc's time over the won waves of the run's route.
void GetRenownRunAfk(int client, int &away, int &fought)
{
    away = 0;
    fought = 0;
    if (client < 1 || client > MaxClients)
    {
        return;
    }
    int last = GetRenownRouteLastWave();
    for (int wave = GetRenownRouteFirstWave(); wave <= last; wave++)
    {
        away += GetRenownAfkAway(g_WaveAfkWaves[client][wave - 1]);
        fought += GetRenownAfkFought(g_WaveAfkWaves[client][wave - 1]);
    }
}

bool IsRenownRunAfk(int client)
{
    int away, fought;
    GetRenownRunAfk(client, away, fought);
    return IsRenownAfkTooLong(away, fought, GetRenownAfkShare());
}

// From RecordRenownMercRun: a won run that is not the merc's, and why.
void TellRenownRunAfk(int client)
{
    int away, fought;
    GetRenownRunAfk(client, away, fought);
    if (IsRenownAfkTooLong(away, fought, GetRenownAfkShare()))
    {
        TellRenownAfk(client, away, fought, "this run is not one of your finished runs");
    }
}

// ---- Who keeps what ------------------------------------------------------------

void ClearRenownWaveAfkFrom(int client, int wave)
{
    for (int index = wave - 1; index < RENOWN_MAX_WAVE_RECORDS; index++)
    {
        g_WaveAfkWaves[client][index] = 0;
    }
}

// The waves from `wave` (1 or later) on are played again.
void ForgetRenownWaveAfkFrom(int wave)
{
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        ClearRenownWaveAfkFrom(client, wave);
    }
    if (g_WaveAfkLeft == null || g_WaveAfkLeft.Size == 0)
    {
        return;
    }
    StringMapSnapshot snapshot = g_WaveAfkLeft.Snapshot();
    char key[32];
    int saved[RENOWN_MAX_WAVE_RECORDS];
    for (int entry = 0; entry < snapshot.Length; entry++)
    {
        snapshot.GetKey(entry, key, sizeof(key));
        if (!g_WaveAfkLeft.GetArray(key, saved, sizeof(saved)))
        {
            continue;
        }
        for (int index = wave - 1; index < RENOWN_MAX_WAVE_RECORDS; index++)
        {
            saved[index] = 0;
        }
        g_WaveAfkLeft.SetArray(key, saved, sizeof(saved));
    }
    delete snapshot;
}

// A new run.
void ResetRenownWaveAfk()
{
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        ClearRenownWaveAfkFrom(client, 1);
    }
    if (g_WaveAfkLeft != null)
    {
        g_WaveAfkLeft.Clear();
    }
}

// The slot has a new merc, or none.
void ClearRenownWaveAfk(int client)
{
    RenownWaveAway fresh;
    g_WaveAfk[client] = fresh;
    g_WaveAfkButtons[client] = 0;
    g_WaveAfkAlive[client] = false;
    ResetRenownAfkKick(client);
    ClearRenownWaveAfkFrom(client, 1);
}

void SaveRenownWaveAfk(int client, const char[] key)
{
    if (key[0] != '\0' && g_WaveAfkLeft != null)
    {
        g_WaveAfkLeft.SetArray(key, g_WaveAfkWaves[client], RENOWN_MAX_WAVE_RECORDS);
    }
}

void RestoreRenownWaveAfk(int client, const char[] key)
{
    int saved[RENOWN_MAX_WAVE_RECORDS];
    if (client < 1 || client > MaxClients || key[0] == '\0' || g_WaveAfkLeft == null || !g_WaveAfkLeft.GetArray(key, saved, sizeof(saved)))
    {
        return;
    }
    for (int index = 0; index < RENOWN_MAX_WAVE_RECORDS; index++)
    {
        if (g_WaveAfkWaves[client][index] == 0)
        {
            g_WaveAfkWaves[client][index] = saved[index];
        }
    }
    g_WaveAfkLeft.Remove(key);
}

#if defined _ripext_included_
// "afk" of a merc in a run report or a timed run's squad (run-afk.ts in
// packages/game-data). Left out when they were never AFK.
void AddRenownAfkReport(int client, JSONObject merc)
{
    int away, fought;
    GetRenownRunAfk(client, away, fought);
    if (away <= 0)
    {
        return;
    }
    JSONArray waves = new JSONArray();
    int last = GetRenownRouteLastWave();
    for (int wave = GetRenownRouteFirstWave(); wave <= last; wave++)
    {
        int packed = g_WaveAfkWaves[client][wave - 1];
        if (GetRenownAfkAway(packed) <= 0)
        {
            continue;
        }
        JSONObject row = new JSONObject();
        row.SetInt("wave", wave);
        row.SetInt("seconds", GetRenownAfkAway(packed));
        row.SetInt("of", GetRenownAfkFought(packed));
        row.SetBool("counts", (packed & RENOWN_AFK_REFUSED) == 0);
        waves.Push(row);
        delete row;
    }
    JSONObject afk = new JSONObject();
    afk.SetInt("seconds", away);
    afk.SetInt("of", fought);
    afk.SetBool("counts", !IsRenownAfkTooLong(away, fought, GetRenownAfkShare()));
    afk.Set("waves", waves);
    delete waves;
    merc.Set("afk", afk);
    delete afk;
}
#endif

#include "renown/wave_afk_tests.inc"
