#if defined _RENOWN_TIMER_INCLUDED
    #endinput
#endif
#define _RENOWN_TIMER_INCLUDED

#include <profiler>

// Timed missions, kept the way surf, bhop and jump servers keep runs.
//
// A run is timed from the moment the route's first wave starts (wave 1, or
// the Blitz start wave) to the moment its last wave is cleared, with a split
// at every wave cleared. Only waves in play count: the clock stops when a
// wave is cleared and goes on when the next one starts, so setup and the
// ready-up between waves never count. Only won waves count (#326): a lost
// wave drops its try, the clock goes back to the last split, and the next
// try goes on from there. The run counts its lost tries.
//
// A mission reset, a restart or a change of mission or mode ends the timed
// attempt without sending it anywhere. A cheat does not: the run goes on and
// is saved as invalid (timer_invalid.inc).
//
// The rules follow packages/game-data/src/timer.ts: times are whole
// milliseconds, a wave takes at least 15 seconds, a run lasts at most 4 hours
// and lists 1 to 10 mercs, at least one of them in from the start. A run that
// breaks them is never sent, because the API would refuse it.
//
// Times come from a SourceMod profiler, which reads the high resolution
// clock and is sampled only at splits, so they stay exact to the millisecond
// however long the server has been up. The clock on the screen adds engine
// time on top of the last sample while a wave runs, and holds still between
// waves. timer_panel.inc draws it, with the stars, bests and records.
//
// Without REST in Pawn the timer and its panels still run and the run time
// is printed, but nothing is sent and the record commands say so.

// Keep these in step with packages/game-data/src/timer.ts.
#define RENOWN_TIMER_MAX_SPLITS 64
#define RENOWN_TIMER_MAX_SQUAD 10
#define RENOWN_TIMER_MIN_WAVE_MS 15000
#define RENOWN_TIMER_MAX_RUN_MS 14400000
#define RENOWN_TIMER_MAX_LOST_TRIES 999
#define RENOWN_TIMER_EVEN_DELTA "±0:00.000"

// One record lookup per merc this often.
#define RENOWN_TIMER_ASK_COOLDOWN 3.0
#define RENOWN_TIMER_LOG_SECONDS 60
// TF2's own round restart comes this soon after a lost wave at the latest.
#define RENOWN_TIMER_LOSS_RESTART_SECONDS 20.0

// A merc's cached standing: personal best, season best, place, split count,
// then the personal best splits.
#define RENOWN_TIMER_MERC_PB 0
#define RENOWN_TIMER_MERC_SEASON 1
#define RENOWN_TIMER_MERC_PLACE 2
#define RENOWN_TIMER_MERC_COUNT 3
#define RENOWN_TIMER_MERC_SPLITS 4
#define RENOWN_TIMER_MERC_SLOTS 68

// What a record lookup was for. Packed into the request value with the
// asker's user ID and whether they asked from the console.
#define RENOWN_TIMER_ASK_WR 0
#define RENOWN_TIMER_ASK_TOP 1
#define RENOWN_TIMER_ASK_PB 2
#define RENOWN_TIMER_ASK_SPLITS 3

ConVar g_CvarTimer;
ConVar g_CvarTimerHudDefault;
ConVar g_CvarTimerCheats;
ConVar g_CvarTimerTimescale;
Cookie g_CookieTimerHud;
Cookie g_CookieTimerSide;
Profiler g_TimerProfiler;

// The run being timed.
bool g_TimerLive;
bool g_TimerWaveRunning;
int g_TimerSerial;
RenownMode g_TimerMode;
char g_TimerRunId[96];
char g_TimerMission[RENOWN_MAX_RUN_MISSION];
char g_TimerTrack[16];
char g_TimerTitle[RENOWN_PLAYLIST_TITLE_LENGTH];
int g_TimerStartWave = 1;
// Waves on the route, or 0 while TF2 has not said how many waves there are.
int g_TimerRouteWaves;
int g_TimerSplits[RENOWN_TIMER_MAX_SPLITS];
int g_TimerSplitCount;
int g_TimerElapsedMs;
float g_TimerCarryMs;
float g_TimerSampledAt;
// Lost waves the squad played again, and when the last one was lost.
int g_TimerLostTries;
float g_TimerLostAt;
// SteamID64s of the mercs in RED when the first wave (its last try) started.
StringMap g_TimerRoster;

// The compare answer for the run: the record, the season record and each
// merc's personal best, for live splits.
bool g_TimerCompareValid;
int g_TimerRecordMs = -1;
char g_TimerRecordName[MAX_NAME_LENGTH];
int g_TimerRecordSplits[RENOWN_TIMER_MAX_SPLITS];
int g_TimerRecordSplitCount;
StringMap g_TimerMercs;
#if defined _ripext_included_
int g_TimerSeasonRecordMs = -1;
char g_TimerSeasonRecordName[MAX_NAME_LENGTH];
int g_TimerSeasonRecordSplits[RENOWN_TIMER_MAX_SPLITS];
int g_TimerSeasonRecordSplitCount;
int g_TimerLoggedAt;
// The time of the last finished run, for the answer to its submission.
int g_TimerFinishedMs;
#endif

// The last finished run, kept for the answer to its submission.
int g_TimerFinishSerial;
char g_TimerLastSentRunId[96];
char g_TimerFinishedTitle[RENOWN_PLAYLIST_TITLE_LENGTH];
char g_TimerFinishedTrack[16];
int g_TimerFinishedCount;
char g_TimerFinishedSteamIds[RENOWN_TIMER_MAX_SQUAD][32];
char g_TimerFinishedNames[RENOWN_TIMER_MAX_SQUAD][MAX_NAME_LENGTH];
char g_TimerFinishedClasses[RENOWN_TIMER_MAX_SQUAD][16];
bool g_TimerFinishedFromStart[RENOWN_TIMER_MAX_SQUAD];
// Their slot, for the AFK time (wave_afk.inc); read in the same frame only.
int g_TimerFinishedClients[RENOWN_TIMER_MAX_SQUAD];
int g_TimerFinishedPbMs[RENOWN_TIMER_MAX_SQUAD];

// The clock in the center and the panel at the side (timer_panel.inc).
bool g_TimerHudOn[MAXPLAYERS + 1];
bool g_TimerSideOn[MAXPLAYERS + 1];
float g_TimerNextAskAt[MAXPLAYERS + 1];
// Whose personal best a !pb lookup is for; empty for the asker's own.
char g_TimerPbSubject[MAXPLAYERS + 1][MAX_NAME_LENGTH];

// ---- Setup ---------------------------------------------------------------

void CreateRenownTimerConVars()
{
    g_CvarTimer = CreateConVar("renown_timer", "1", "Time Missions, Blitz and Elite Ops runs to the millisecond and send them to the renown.tf records", FCVAR_NOTIFY, true, 0.0, true, 1.0);
    g_CvarTimerHudDefault = CreateConVar("renown_timer_hud_default", "1", "Show the run timer's clock and side panel to mercs who have not turned them on or off with !hud and !panel", _, true, 0.0, true, 1.0);
    CreateRenownTimerPanelConVars();
}

void InitRenownTimer()
{
    g_CookieTimerHud = new Cookie("renown_timer_hud", "Renown run timer clock: 1 shows it, 0 hides it", CookieAccess_Protected);
    g_TimerProfiler = new Profiler();
    g_TimerRoster = new StringMap();
    g_TimerMercs = new StringMap();
    g_CvarTimer.AddChangeHook(OnRenownTimerEnabledChanged);
    g_CvarTimerCheats = FindConVar("sv_cheats");
    g_CvarTimerTimescale = FindConVar("host_timescale");
    if (g_CvarTimerCheats != null)
    {
        g_CvarTimerCheats.AddChangeHook(OnRenownTimerGuardChanged);
    }
    if (g_CvarTimerTimescale != null)
    {
        g_CvarTimerTimescale.AddChangeHook(OnRenownTimerGuardChanged);
    }
    InitRenownTimerInvalid();
    InitRenownTimerPanel();
    HookEventEx("teamplay_round_win", Event_RenownTimerRoundWin, EventHookMode_Post);
    RegConsoleCmd("sm_wr", CommandRenownTimerRecord, "Show the record and the top 3 times of this mission");
    RegConsoleCmd("sm_top", CommandRenownTimerTop, "Show the top 10 times of this mission");
    RegConsoleCmd("sm_pb", CommandRenownTimerPersonalBest, "Show your personal best on this mission, or another merc's: sm_pb [name]");
    RegConsoleCmd("sm_splits", CommandRenownTimerSplits, "Show your personal best splits against the record");
    RegConsoleCmd("sm_cp", CommandRenownTimerSplits, "Show your personal best splits against the record");
    RegConsoleCmd("sm_hud", CommandRenownTimerHud, "Show or hide the run timer in the center");
    RegConsoleCmd("sm_timer", CommandRenownTimerHud, "Show or hide the run timer in the center");
    RegConsoleCmd("sm_panel", CommandRenownTimerSide, "Show or hide the side panel with stars, bests and records");
}

void OnRenownTimerClientPutInServer(int client)
{
    if (client < 1 || client > MaxClients)
    {
        return;
    }
    g_TimerHudOn[client] = g_CvarTimerHudDefault == null || g_CvarTimerHudDefault.BoolValue;
    g_TimerSideOn[client] = g_TimerHudOn[client];
    ResetRenownTimerPanelClient(client);
    g_TimerNextAskAt[client] = 0.0;
    g_TimerPbSubject[client][0] = '\0';
    if (IsClientInGame(client) && !IsFakeClient(client) && AreClientCookiesCached(client))
    {
        LoadRenownTimerHudPreference(client);
    }
}

void LoadRenownTimerHudPreference(int client)
{
    if (client < 1 || client > MaxClients || !IsClientInGame(client) || IsFakeClient(client) || g_CookieTimerHud == null)
    {
        return;
    }
    g_TimerHudOn[client] = ReadRenownTimerSwitch(client, g_CookieTimerHud);
    g_TimerSideOn[client] = ReadRenownTimerSwitch(client, g_CookieTimerSide);
}

// A merc's own choice, or the server's while they made none.
bool ReadRenownTimerSwitch(int client, Cookie cookie)
{
    char value[4];
    GetClientCookie(client, cookie, value, sizeof(value));
    if (value[0] == '\0')
    {
        return g_CvarTimerHudDefault == null || g_CvarTimerHudDefault.BoolValue;
    }
    return StringToInt(value) != 0;
}

// The map is going away: the run goes with it, without a word.
void OnRenownTimerMapEnd()
{
    ResetRenownTimerPanel();
    ClearRenownRunInvalid();
    if (g_TimerLive)
    {
        g_TimerLive = false;
        g_TimerSerial++;
    }
}

public void OnRenownTimerEnabledChanged(ConVar convar, const char[] oldValue, const char[] newValue)
{
    if (!convar.BoolValue)
    {
        VoidRenownTimer("the server turned the timer off", true);
    }
}

public void OnRenownTimerGuardChanged(ConVar convar, const char[] oldValue, const char[] newValue)
{
    if (StringToFloat(oldValue) == StringToFloat(newValue))
    {
        return;
    }
    if (convar == g_CvarTimerTimescale)
    {
        if (convar.FloatValue != 1.0)
        {
            MarkRenownRunInvalid("speed", "host_timescale");
        }
    }
    else if (convar.BoolValue)
    {
        MarkRenownRunInvalid("cheats", "sv_cheats");
    }
}

#include "renown/timer_format.inc"
#include "renown/timer_panel_rows.inc"
#include "renown/timer_panel_text.inc"
#include "renown/timer_bests.inc"
#include "renown/side_panel.inc"
#include "renown/timer_panel.inc"
#include "renown/timer_panel_tests.inc"
#include "renown/run_clock_tests.inc"
#include "renown/timer_loss_tests.inc"

#include "renown/timer_invalid.inc"
#include "renown/timer_invalid_tests.inc"

#include "renown/timer_run.inc"

#include "renown/timer_hud.inc"

#include "renown/timer_commands.inc"

#include "renown/timer_answers.inc"

#include "renown/timer_api.inc"

#if defined _ripext_included_
// The timer endpoints sit next to server-sync, under the same base URL.
bool BuildRenownTimerUrl(const char[] endpoint, char[] url, int maxlen)
{
    char base[256];
    GetConVarString(g_CvarSyncUrl, base, sizeof(base));
    TrimString(base);
    int at = StrContains(base, "/server-sync", false);
    if (at > 0)
    {
        base[at] = '\0';
        FormatEx(url, maxlen, "%s/timer/%s", base, endpoint);
        return true;
    }
    if (!GetRenownApiBase(base, sizeof(base)))
    {
        return false;
    }
    FormatEx(url, maxlen, "%s/api/renown/timer/%s", base, endpoint);
    return true;
}

#include "renown/timer_api_json.inc"

#include "renown/timer_api_responses.inc"

#include "renown/timer_api_lookups.inc"
#endif
