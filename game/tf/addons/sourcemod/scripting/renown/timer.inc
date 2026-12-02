#if defined _RENOWN_TIMER_INCLUDED
    #endinput
#endif
#define _RENOWN_TIMER_INCLUDED

#include <profiler>

// Timed missions, kept the way surf, bhop and jump servers keep runs.
//
// A run is timed from the moment the route's first wave starts (wave 1, or
// the Blitz start wave) to the moment its last wave is cleared, with a split
// at every wave cleared. Setup time between waves counts. A lost wave, a
// restart, a change of mission or mode, or a change of sv_cheats or
// host_timescale ends the timed attempt without sending it anywhere.
//
// The rules follow packages/game-data/src/timer.ts: times are whole
// milliseconds, a wave takes at least 15 seconds, a run lasts at most 4 hours
// and lists 1 to 10 mercs, at least one of them in from the start. A run that
// breaks them is never sent, because the API would refuse it.
//
// Times come from a SourceMod profiler, which reads the high resolution
// clock and is sampled only at splits, so they stay exact to the millisecond
// however long the server has been up. The HUD adds engine time on top of the
// last sample, which is plenty for a display rounded to 0.1 seconds.
//
// Without REST in Pawn the timer and the HUD still run and the run time is
// printed, but nothing is sent and the record commands say so.

// Keep these in step with packages/game-data/src/timer.ts.
#define RENOWN_TIMER_MAX_SPLITS 64
#define RENOWN_TIMER_MAX_SQUAD 10
#define RENOWN_TIMER_MIN_WAVE_MS 15000
#define RENOWN_TIMER_MAX_RUN_MS 14400000
#define RENOWN_TIMER_EVEN_DELTA "±0:00.000"

#define RENOWN_TIMER_HUD_INTERVAL 0.1
#define RENOWN_TIMER_HUD_HOLD 0.3
#define RENOWN_TIMER_HUD_X -1.0
#define RENOWN_TIMER_HUD_Y 0.11
#define RENOWN_TIMER_FINISH_HOLD 8.0
// One record lookup per merc this often.
#define RENOWN_TIMER_ASK_COOLDOWN 3.0
#define RENOWN_TIMER_LOG_SECONDS 60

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
#define RENOWN_TIMER_ASK_RANK 4

ConVar g_CvarTimer;
ConVar g_CvarTimerHudDefault;
ConVar g_CvarTimerCheats;
ConVar g_CvarTimerTimescale;
Cookie g_CookieTimerHud;
Handle g_TimerHudSync;
Handle g_TimerHudTimer;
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
// SteamID64s of the mercs in RED when the first wave started.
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
int g_TimerFinishedPbMs[RENOWN_TIMER_MAX_SQUAD];

bool g_TimerHudOn[MAXPLAYERS + 1];
bool g_TimerHudHasDelta[MAXPLAYERS + 1];
int g_TimerHudDelta[MAXPLAYERS + 1];
float g_TimerNextAskAt[MAXPLAYERS + 1];
// Whose personal best a !pb lookup is for; empty for the asker's own.
char g_TimerPbSubject[MAXPLAYERS + 1][MAX_NAME_LENGTH];

// ---- Setup ---------------------------------------------------------------

void CreateRenownTimerConVars()
{
    g_CvarTimer = CreateConVar("renown_timer", "1", "Time Missions, Blitz and Elite Ops runs to the millisecond and send them to the renown.tf records", FCVAR_NOTIFY, true, 0.0, true, 1.0);
    g_CvarTimerHudDefault = CreateConVar("renown_timer_hud_default", "1", "Show the run timer HUD to mercs who have not turned it on or off with !hud", _, true, 0.0, true, 1.0);
}

void InitRenownTimer()
{
    g_CookieTimerHud = new Cookie("renown_timer_hud", "Renown run timer HUD: 1 shows it, 0 hides it", CookieAccess_Protected);
    g_TimerHudSync = CreateHudSynchronizer();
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
    RegConsoleCmd("sm_wr", CommandRenownTimerRecord, "Show the record and the top 3 times of this mission");
    RegConsoleCmd("sm_top", CommandRenownTimerTop, "Show the top 10 times of this mission");
    RegConsoleCmd("sm_pb", CommandRenownTimerPersonalBest, "Show your personal best on this mission, or another merc's: sm_pb [name]");
    RegConsoleCmd("sm_rank", CommandRenownTimerRank, "Show your season points, place and rank title");
    RegConsoleCmd("sm_splits", CommandRenownTimerSplits, "Show your personal best splits against the record");
    RegConsoleCmd("sm_cp", CommandRenownTimerSplits, "Show your personal best splits against the record");
    RegConsoleCmd("sm_records", CommandRenownTimerRecordsLink, "Show the link to the records website");
    RegConsoleCmd("sm_hud", CommandRenownTimerHud, "Show or hide the run timer HUD");
    RegConsoleCmd("sm_timer", CommandRenownTimerHud, "Show or hide the run timer HUD");
}

void OnRenownTimerClientPutInServer(int client)
{
    if (client < 1 || client > MaxClients)
    {
        return;
    }
    g_TimerHudOn[client] = g_CvarTimerHudDefault == null || g_CvarTimerHudDefault.BoolValue;
    g_TimerHudHasDelta[client] = false;
    g_TimerHudDelta[client] = 0;
    g_TimerNextAskAt[client] = 0.0;
    g_TimerPbSubject[client][0] = '\0';
    if (IsClientInGame(client) && !IsFakeClient(client) && AreClientCookiesCached(client))
    {
        LoadRenownTimerHudPreference(client);
    }
    // A merc who reconnects mid-run gets their delta back.
    RefreshRenownTimerHudDelta(client);
}

void LoadRenownTimerHudPreference(int client)
{
    if (client < 1 || client > MaxClients || !IsClientInGame(client) || IsFakeClient(client) || g_CookieTimerHud == null)
    {
        return;
    }
    char value[4];
    GetClientCookie(client, g_CookieTimerHud, value, sizeof(value));
    if (value[0] == '\0')
    {
        g_TimerHudOn[client] = g_CvarTimerHudDefault == null || g_CvarTimerHudDefault.BoolValue;
        return;
    }
    g_TimerHudOn[client] = StringToInt(value) != 0;
}

// The map is going away: the run goes with it, without a word.
void OnRenownTimerMapEnd()
{
    // SourceMod closes TIMER_FLAG_NO_MAPCHANGE timers on a map change.
    g_TimerHudTimer = null;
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
    if (!g_TimerLive || StringToFloat(oldValue) == StringToFloat(newValue))
    {
        return;
    }
    VoidRenownTimer(convar == g_CvarTimerCheats ? "sv_cheats was changed during the run" : "host_timescale was changed during the run", true);
}

// ---- Formatting (same output as formatRunTime and formatTimeDelta) --------

// 21:34.567, or 1:02:03.004 from an hour on.
void FormatRenownRunTime(int ms, char[] buffer, int maxlen)
{
    int total = ms < 0 ? 0 : ms;
    int millis = total % 1000;
    int seconds = (total / 1000) % 60;
    int minutes = (total / 60000) % 60;
    int hours = total / 3600000;
    if (hours > 0)
    {
        FormatEx(buffer, maxlen, "%d:%02d:%02d.%03d", hours, minutes, seconds, millis);
        return;
    }
    FormatEx(buffer, maxlen, "%d:%02d.%03d", minutes, seconds, millis);
}

// The HUD clock: 21:34.5, or 1:02:03.0 from an hour on.
void FormatRenownRunTimeTenths(int ms, char[] buffer, int maxlen)
{
    int total = ms < 0 ? 0 : ms;
    int tenths = (total / 100) % 10;
    int seconds = (total / 1000) % 60;
    int minutes = (total / 60000) % 60;
    int hours = total / 3600000;
    if (hours > 0)
    {
        FormatEx(buffer, maxlen, "%d:%02d:%02d.%d", hours, minutes, seconds, tenths);
        return;
    }
    FormatEx(buffer, maxlen, "%d:%02d.%d", minutes, seconds, tenths);
}

// -0:01.234 is faster, +0:01.234 slower.
void FormatRenownTimeDelta(int ms, char[] buffer, int maxlen)
{
    if (ms == 0)
    {
        strcopy(buffer, maxlen, RENOWN_TIMER_EVEN_DELTA);
        return;
    }
    char time[24];
    FormatRenownRunTime(ms < 0 ? -ms : ms, time, sizeof(time));
    FormatEx(buffer, maxlen, "%s%s", ms < 0 ? "-" : "+", time);
}

// A delta in green when ahead and red when behind. The colors are only put
// in for chat; a console line gets the plain text.
void FormatRenownTimeDeltaChat(int ms, char[] buffer, int maxlen, bool colored)
{
    char delta[24];
    FormatRenownTimeDelta(ms, delta, sizeof(delta));
    if (!colored)
    {
        strcopy(buffer, maxlen, delta);
        return;
    }
    FormatEx(buffer, maxlen, "%s%s%s", ms < 0 ? RENOWN_CHAT_AHEAD : (ms > 0 ? RENOWN_CHAT_BEHIND : RENOWN_CHAT_VALUE), delta, RENOWN_CHAT_RESET);
}

void GetRenownTimerTrackLabel(const char[] track, char[] buffer, int maxlen)
{
    if (StrEqual(track, "blitz"))
    {
        strcopy(buffer, maxlen, "Blitz");
    }
    else if (StrEqual(track, "elite"))
    {
        strcopy(buffer, maxlen, "Elite Ops");
    }
    else
    {
        strcopy(buffer, maxlen, "Full mission");
    }
}

// " (Blitz)" after a mission name; nothing for the full mission.
void GetRenownTimerTrackSuffix(const char[] track, char[] buffer, int maxlen)
{
    if (StrEqual(track, "mission") || track[0] == '\0')
    {
        buffer[0] = '\0';
        return;
    }
    char label[24];
    GetRenownTimerTrackLabel(track, label, sizeof(label));
    FormatEx(buffer, maxlen, " (%s)", label);
}

// Only the web API answers use this.
stock void GetRenownTimerCategoryLabel(const char[] category, char[] buffer, int maxlen)
{
    if (StrEqual(category, "solo"))
    {
        strcopy(buffer, maxlen, "Solo");
    }
    else if (StrEqual(category, "duo"))
    {
        strcopy(buffer, maxlen, "Duo");
    }
    else if (StrEqual(category, "small"))
    {
        strcopy(buffer, maxlen, "3-4 mercs");
    }
    else if (StrEqual(category, "full"))
    {
        strcopy(buffer, maxlen, "5+ mercs");
    }
    else
    {
        strcopy(buffer, maxlen, "Any squad");
    }
}

// Rank titles are named after TF2 item qualities.
// Only the web API answers use this.
stock void GetRenownTimerTierLabel(const char[] tierId, char[] buffer, int maxlen)
{
    static const char ids[][] = { "collectors", "unusual", "strange", "genuine", "vintage", "unique", "normal" };
    static const char labels[][] = { "Collector's", "Unusual", "Strange", "Genuine", "Vintage", "Unique", "Normal" };
    for (int index = 0; index < sizeof(ids); index++)
    {
        if (StrEqual(tierId, ids[index], false))
        {
            strcopy(buffer, maxlen, labels[index]);
            return;
        }
    }
    strcopy(buffer, maxlen, "Normal");
}

// ---- Which board this server is on ----------------------------------------

// The track a run here is timed on, from the playlist. Expeditions, and
// anything that is not an MvM mission, are not timed. A playlist server that
// could not reach the schedule runs plain Missions rules from wave 1, which
// is the full mission track.
bool ResolveRenownTimerTrack(char[] track, int maxlen)
{
    if (g_Mode == Mode_Expedition || !IsRenownMvmRuntime())
    {
        return false;
    }
    if (g_PlaylistActive)
    {
        if (StrEqual(g_RenownPlaylistIds[g_Playlist.playlist], "missions"))
        {
            strcopy(track, maxlen, "mission");
            return true;
        }
        if (StrEqual(g_RenownPlaylistIds[g_Playlist.playlist], "blitz"))
        {
            strcopy(track, maxlen, "blitz");
            return true;
        }
        if (StrEqual(g_RenownPlaylistIds[g_Playlist.playlist], "elite"))
        {
            strcopy(track, maxlen, "elite");
            return true;
        }
        return false;
    }
    strcopy(track, maxlen, "mission");
    return true;
}

bool ResolveRenownTimerMission(char[] mission, int maxlen)
{
    if (g_CurrentMission[0] != '\0')
    {
        strcopy(mission, maxlen, g_CurrentMission);
        return true;
    }
    ResolveRenownMission(mission, maxlen);
    SanitizeRunIdentifier(mission, maxlen);
    return mission[0] != '\0';
}

void GetRenownTimerTitle(char[] buffer, int maxlen)
{
    if (g_PlaylistActive && g_Playlist.title[0] != '\0')
    {
        strcopy(buffer, maxlen, g_Playlist.title);
    }
    else if (g_CurrentMission[0] != '\0')
    {
        strcopy(buffer, maxlen, g_CurrentMission);
    }
    else
    {
        strcopy(buffer, maxlen, g_CurrentMap);
    }
}

int GetRenownTimerStartWave()
{
    return g_RunStartWave > 1 ? g_RunStartWave : 1;
}

// The waves of the route, or 0 while TF2 has not published the wave count.
int ReadRenownTimerRouteWaves(int startWave)
{
    int total = ReadRenownMvmTotalWaves();
    if (total <= 0)
    {
        return 0;
    }
    int waves = total - startWave + 1;
    if (waves < 1)
    {
        return 0;
    }
    return waves > RENOWN_TIMER_MAX_SPLITS ? RENOWN_TIMER_MAX_SPLITS : waves;
}

// ---- The clock -------------------------------------------------------------

// Milliseconds since the first wave started, read from the profiler. The
// profiler is restarted at once, and the part of a millisecond left over is
// carried, so splits never drift.
int SampleRenownTimerMs()
{
    g_TimerProfiler.Stop();
    float part = g_TimerProfiler.Time * 1000.0 + g_TimerCarryMs;
    g_TimerProfiler.Start();
    g_TimerSampledAt = GetEngineTime();
    int whole = RoundToFloor(part);
    g_TimerElapsedMs += whole;
    g_TimerCarryMs = part - float(whole);
    return g_TimerElapsedMs;
}

// For the HUD: the last sample plus the engine time since.
int GetRenownTimerLiveMs()
{
    int since = RoundToFloor((GetEngineTime() - g_TimerSampledAt) * 1000.0);
    return g_TimerElapsedMs + (since > 0 ? since : 0);
}

bool IsRenownTimerMerc(int client)
{
    return IsRenownLiveMerc(client) && !IsFakeClient(client);
}

// ---- Run lifecycle ---------------------------------------------------------

void OnRenownTimerWaveStarted(int wave)
{
    if (g_TimerLive)
    {
        int expected = g_TimerStartWave + g_TimerSplitCount;
        if (wave == expected)
        {
            // The next wave of the route, or the same wave reported twice.
            g_TimerWaveRunning = true;
            return;
        }
        VoidRenownTimer("the mission jumped to another wave", true);
    }
    if (wave == GetRenownTimerStartWave())
    {
        TryStartRenownTimer(wave);
    }
}

void TryStartRenownTimer(int wave)
{
    if (g_CvarTimer == null || !g_CvarTimer.BoolValue)
    {
        return;
    }
    char track[16], mission[RENOWN_MAX_RUN_MISSION];
    if (!ResolveRenownTimerTrack(track, sizeof(track)) || !ResolveRenownTimerMission(mission, sizeof(mission)))
    {
        return;
    }
    if (g_CvarTimerCheats != null && g_CvarTimerCheats.BoolValue)
    {
        RenownChatAll("{error}This run is not timed:{reset} sv_cheats is on.");
        return;
    }
    if (g_CvarTimerTimescale != null && g_CvarTimerTimescale.FloatValue != 1.0)
    {
        RenownChatAll("{error}This run is not timed:{reset} host_timescale is not 1.");
        return;
    }

    g_TimerRoster.Clear();
    char steamIds[RENOWN_TIMER_MAX_SQUAD * 24], steamId[32];
    steamIds[0] = '\0';
    int mercs = 0;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsRenownTimerMerc(client) || !GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true))
        {
            continue;
        }
        g_TimerRoster.SetValue(steamId, 1);
        // The compare endpoint takes at most 10 Steam IDs.
        if (mercs < RENOWN_TIMER_MAX_SQUAD)
        {
            if (mercs > 0)
            {
                StrCat(steamIds, sizeof(steamIds), ",");
            }
            StrCat(steamIds, sizeof(steamIds), steamId);
        }
        mercs++;
    }
    if (mercs == 0)
    {
        return;
    }

    g_TimerSerial++;
    g_TimerLive = true;
    g_TimerWaveRunning = true;
    g_TimerMode = g_Mode;
    strcopy(g_TimerTrack, sizeof(g_TimerTrack), track);
    strcopy(g_TimerMission, sizeof(g_TimerMission), mission);
    GetRenownTimerTitle(g_TimerTitle, sizeof(g_TimerTitle));
    g_TimerStartWave = wave;
    g_TimerRouteWaves = ReadRenownTimerRouteWaves(wave);
    g_TimerSplitCount = 0;
    g_TimerElapsedMs = 0;
    g_TimerCarryMs = 0.0;
    g_TimerProfiler.Start();
    g_TimerSampledAt = GetEngineTime();
    // The run's own ID. A second timed run in the same Renown run (the
    // mission was won and played again on the same map) gets a new one.
    if (g_RunId[0] == '\0')
    {
        FormatEx(g_TimerRunId, sizeof(g_TimerRunId), "%s-%d", g_CurrentMap, GetTime());
    }
    else if (StrEqual(g_RunId, g_TimerLastSentRunId))
    {
        FormatEx(g_TimerRunId, sizeof(g_TimerRunId), "%s-%d", g_RunId, GetTime());
    }
    else
    {
        strcopy(g_TimerRunId, sizeof(g_TimerRunId), g_RunId);
    }

    g_TimerCompareValid = false;
    g_TimerRecordMs = -1;
    g_TimerRecordSplitCount = 0;
#if defined _ripext_included_
    g_TimerSeasonRecordMs = -1;
    g_TimerSeasonRecordSplitCount = 0;
#endif
    g_TimerMercs.Clear();
    for (int client = 1; client <= MaxClients; client++)
    {
        g_TimerHudHasDelta[client] = false;
    }
    StartRenownTimerHud();

    char suffix[24];
    GetRenownTimerTrackSuffix(g_TimerTrack, suffix, sizeof(suffix));
    RenownChatAll("Timer started on {value}%s{reset}%s. You get a split at every wave clear. Type {value}!hud{reset} to hide the timer, {value}!wr{reset} for the record.", g_TimerTitle, suffix);
#if defined _ripext_included_
    RequestRenownTimerCompare(steamIds);
#endif
}

// A timed attempt is over and will not be sent. The reason is told to
// everyone so nobody wonders where their time went.
void VoidRenownTimer(const char[] reason, bool announce)
{
    if (!g_TimerLive)
    {
        return;
    }
    g_TimerLive = false;
    g_TimerSerial++;
    StopRenownTimerHud(true);
    if (announce && reason[0] != '\0')
    {
        RenownChatAll("{error}Timer stopped:{reset} %s. This attempt will not go on the records. A new timed run starts the next time wave %d starts.", reason, GetRenownTimerStartWave());
    }
}

// From mvm_wave_failed, before the run is closed.
void OnRenownTimerWaveFailed()
{
    VoidRenownTimer(g_TimerWaveRunning ? "the wave was lost" : "the mission was reset", true);
}

void OnRenownTimerWaveCleared()
{
    if (!g_TimerLive || !g_TimerWaveRunning)
    {
        // Not timed, or the same clear reported by a second event.
        return;
    }
    if (g_TimerSplitCount >= RENOWN_TIMER_MAX_SPLITS)
    {
        VoidRenownTimer("the run has more waves than the timer can hold", true);
        return;
    }
    RecordRenownTimerSplit();
    int routeWaves = ReadRenownTimerRouteWaves(g_TimerStartWave);
    if (routeWaves > 0)
    {
        g_TimerRouteWaves = routeWaves;
    }
    if (g_TimerRouteWaves > 0 && g_TimerSplitCount >= g_TimerRouteWaves)
    {
        FinishRenownTimer();
        return;
    }
    AnnounceRenownTimerSplit(g_TimerStartWave + g_TimerSplitCount - 1);
}

void RecordRenownTimerSplit()
{
    g_TimerSplits[g_TimerSplitCount++] = SampleRenownTimerMs();
    g_TimerWaveRunning = false;
    for (int client = 1; client <= MaxClients; client++)
    {
        RefreshRenownTimerHudDelta(client);
    }
}

// From FinishRenownRun. A won mission whose last clear was not seen yet (the
// mission complete event came first) gets its last split here.
void OnRenownTimerRunEnded(bool completed)
{
    if (!g_TimerLive)
    {
        return;
    }
    if (!completed)
    {
        VoidRenownTimer("the run ended before the last wave was cleared", true);
        return;
    }
    if (g_TimerWaveRunning && g_TimerSplitCount < RENOWN_TIMER_MAX_SPLITS)
    {
        RecordRenownTimerSplit();
    }
    FinishRenownTimer();
}

// The same checks as timedRunProblem in packages/game-data/src/timer.ts,
// so a run the API would refuse is never sent.
bool GetRenownTimedRunProblem(char[] reason, int maxlen)
{
    int duration = g_TimerSplitCount > 0 ? g_TimerSplits[g_TimerSplitCount - 1] : 0;
    if (duration <= 0)
    {
        strcopy(reason, maxlen, "Run time must be a whole number of milliseconds");
        return true;
    }
    if (duration > RENOWN_TIMER_MAX_RUN_MS)
    {
        strcopy(reason, maxlen, "Run is too long to be timed");
        return true;
    }
    if (g_TimerSplitCount == 0 || g_TimerSplitCount > RENOWN_TIMER_MAX_SPLITS)
    {
        strcopy(reason, maxlen, "Run needs one split per wave");
        return true;
    }
    if (g_TimerStartWave != 1 && !StrEqual(g_TimerTrack, "blitz"))
    {
        strcopy(reason, maxlen, "Only Blitz may start after wave 1");
        return true;
    }
    if (g_TimerRouteWaves > 0 && g_TimerSplitCount != g_TimerRouteWaves)
    {
        strcopy(reason, maxlen, "Run splits do not match the mission's waves");
        return true;
    }
    int previous = 0;
    for (int index = 0; index < g_TimerSplitCount; index++)
    {
        if (g_TimerSplits[index] - previous < RENOWN_TIMER_MIN_WAVE_MS)
        {
            strcopy(reason, maxlen, "A wave was cleared faster than a wave can be");
            return true;
        }
        previous = g_TimerSplits[index];
    }
    if (g_TimerFinishedCount == 0 || g_TimerFinishedCount > RENOWN_TIMER_MAX_SQUAD)
    {
        strcopy(reason, maxlen, "Run needs between 1 and 10 mercs");
        return true;
    }
    bool anyFromStart = false;
    for (int index = 0; index < g_TimerFinishedCount; index++)
    {
        for (int other = index + 1; other < g_TimerFinishedCount; other++)
        {
            if (StrEqual(g_TimerFinishedSteamIds[index], g_TimerFinishedSteamIds[other]))
            {
                strcopy(reason, maxlen, "A merc is listed twice");
                return true;
            }
        }
        if (g_TimerFinishedFromStart[index])
        {
            anyFromStart = true;
        }
    }
    if (!anyFromStart)
    {
        strcopy(reason, maxlen, "Nobody played the run from the start");
        return true;
    }
    reason[0] = '\0';
    return false;
}

// The squad at the end: mercs in RED, those in from the start first.
void CollectRenownTimerSquad()
{
    static const char classIds[10][] = { "", "scout", "sniper", "soldier", "demoman", "medic", "heavy", "pyro", "spy", "engineer" };
    g_TimerFinishedCount = 0;
    char steamId[32];
    int marker;
    for (int pass = 0; pass < 2; pass++)
    {
        for (int client = 1; client <= MaxClients && g_TimerFinishedCount < RENOWN_TIMER_MAX_SQUAD; client++)
        {
            if (!IsRenownTimerMerc(client) || !GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true))
            {
                continue;
            }
            bool fromStart = g_TimerRoster.GetValue(steamId, marker);
            if (fromStart != (pass == 0))
            {
                continue;
            }
            int slot = g_TimerFinishedCount++;
            strcopy(g_TimerFinishedSteamIds[slot], sizeof(g_TimerFinishedSteamIds[]), steamId);
            if (!GetClientName(client, g_TimerFinishedNames[slot], sizeof(g_TimerFinishedNames[])) || g_TimerFinishedNames[slot][0] == '\0')
            {
                strcopy(g_TimerFinishedNames[slot], sizeof(g_TimerFinishedNames[]), "Merc");
            }
            int classIndex = view_as<int>(TF2_GetPlayerClass(client));
            strcopy(g_TimerFinishedClasses[slot], sizeof(g_TimerFinishedClasses[]), classIndex >= 1 && classIndex <= 9 ? classIds[classIndex] : "");
            g_TimerFinishedFromStart[slot] = fromStart;
            int data[RENOWN_TIMER_MERC_SLOTS];
            g_TimerFinishedPbMs[slot] = g_TimerCompareValid && g_TimerMercs.GetArray(steamId, data, sizeof(data)) ? data[RENOWN_TIMER_MERC_PB] : -1;
        }
    }
}

void FinishRenownTimer()
{
    if (!g_TimerLive)
    {
        return;
    }
    g_TimerLive = false;
    g_TimerSerial++;
    g_TimerFinishSerial++;
    StopRenownTimerHud(false);
    if (g_TimerSplitCount < 1)
    {
        return;
    }
    int duration = g_TimerSplits[g_TimerSplitCount - 1];
#if defined _ripext_included_
    g_TimerFinishedMs = duration;
#endif
    strcopy(g_TimerFinishedTitle, sizeof(g_TimerFinishedTitle), g_TimerTitle);
    strcopy(g_TimerFinishedTrack, sizeof(g_TimerFinishedTrack), g_TimerTrack);
    CollectRenownTimerSquad();

    char time[24], suffix[24], against[64];
    FormatRenownRunTime(duration, time, sizeof(time));
    GetRenownTimerTrackSuffix(g_TimerTrack, suffix, sizeof(suffix));
    ShowRenownTimerFinishHud(time);
    against[0] = '\0';
    if (g_TimerCompareValid && g_TimerRecordMs > 0)
    {
        char delta[48];
        FormatRenownTimeDeltaChat(duration - g_TimerRecordMs, delta, sizeof(delta), true);
        FormatEx(against, sizeof(against), " (WR %s)", delta);
    }
    RenownChatAll("{value}%s{reset}%s cleared in {value}%s{reset}%s.", g_TimerTitle, suffix, time, against);

    char reason[96];
    reason[0] = '\0';
    if (g_Mode != g_TimerMode)
    {
        strcopy(reason, sizeof(reason), "the mode changed during the run");
    }
    else if (!StrEqual(g_CurrentMission, g_TimerMission))
    {
        strcopy(reason, sizeof(reason), "the mission changed during the run");
    }
    else
    {
        GetRenownTimedRunProblem(reason, sizeof(reason));
    }
    if (reason[0] != '\0')
    {
        RenownChatAll("{error}This run cannot go on the records:{reset} %s.", reason);
        return;
    }
    if (!IsRenownTimerApiReady())
    {
        RenownChatAll("Records need the web API, so this time was not saved.");
        return;
    }
    SubmitRenownTimedRun();
}

// ---- Splits in chat --------------------------------------------------------

bool GetRenownTimerMercData(int client, int data[RENOWN_TIMER_MERC_SLOTS])
{
    char steamId[32];
    if (!g_TimerCompareValid || !IsRenownChatTarget(client) || !GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true))
    {
        return false;
    }
    return g_TimerMercs.GetArray(steamId, data, sizeof(data));
}

void RefreshRenownTimerHudDelta(int client)
{
    if (client < 1 || client > MaxClients)
    {
        return;
    }
    g_TimerHudHasDelta[client] = false;
    if (!g_TimerLive || g_TimerSplitCount < 1)
    {
        return;
    }
    int data[RENOWN_TIMER_MERC_SLOTS];
    int index = g_TimerSplitCount - 1;
    if (!GetRenownTimerMercData(client, data) || index >= data[RENOWN_TIMER_MERC_COUNT])
    {
        return;
    }
    g_TimerHudDelta[client] = g_TimerSplits[index] - data[RENOWN_TIMER_MERC_SPLITS + index];
    g_TimerHudHasDelta[client] = true;
}

// "Wave 3 split 6:12.340 (PB -0:03.211 | WR +0:21.004)", to each merc only.
void AnnounceRenownTimerSplit(int wave)
{
    int index = g_TimerSplitCount - 1;
    int split = g_TimerSplits[index];
    char time[24];
    FormatRenownRunTime(split, time, sizeof(time));
    char record[48];
    record[0] = '\0';
    if (g_TimerCompareValid && index < g_TimerRecordSplitCount)
    {
        FormatRenownTimeDeltaChat(split - g_TimerRecordSplits[index], record, sizeof(record), true);
    }
    int data[RENOWN_TIMER_MERC_SLOTS];
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsRenownTimerMerc(client))
        {
            continue;
        }
        char personal[48], extra[128];
        personal[0] = '\0';
        if (GetRenownTimerMercData(client, data) && index < data[RENOWN_TIMER_MERC_COUNT])
        {
            FormatRenownTimeDeltaChat(split - data[RENOWN_TIMER_MERC_SPLITS + index], personal, sizeof(personal), true);
        }
        if (personal[0] != '\0' && record[0] != '\0')
        {
            FormatEx(extra, sizeof(extra), " (PB %s | WR %s)", personal, record);
        }
        else if (personal[0] != '\0')
        {
            FormatEx(extra, sizeof(extra), " (PB %s)", personal);
        }
        else if (record[0] != '\0')
        {
            FormatEx(extra, sizeof(extra), " (WR %s)", record);
        }
        else
        {
            extra[0] = '\0';
        }
        RenownChat(client, "Wave %d split {value}%s{reset}%s", wave, time, extra);
    }
}

// ---- HUD -------------------------------------------------------------------

void StartRenownTimerHud()
{
    if (g_TimerHudTimer == null)
    {
        g_TimerHudTimer = CreateTimer(RENOWN_TIMER_HUD_INTERVAL, Timer_RenownTimerHud, _, TIMER_REPEAT | TIMER_FLAG_NO_MAPCHANGE);
    }
}

void StopRenownTimerHud(bool clear)
{
    if (g_TimerHudTimer != null)
    {
        KillTimer(g_TimerHudTimer);
        g_TimerHudTimer = null;
    }
    if (!clear || g_TimerHudSync == null)
    {
        return;
    }
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownChatTarget(client))
        {
            ClearSyncHud(client, g_TimerHudSync);
        }
    }
}

public Action Timer_RenownTimerHud(Handle timer)
{
    if (timer != g_TimerHudTimer)
    {
        return Plugin_Stop;
    }
    if (!g_TimerLive)
    {
        g_TimerHudTimer = null;
        return Plugin_Stop;
    }
    int ms = GetRenownTimerLiveMs();
    if (ms > RENOWN_TIMER_MAX_RUN_MS)
    {
        // This timer stops by returning; the void must not kill it again.
        g_TimerHudTimer = null;
        VoidRenownTimer("the run went past 4 hours", true);
        return Plugin_Stop;
    }
    if (g_TimerHudSync == null)
    {
        return Plugin_Continue;
    }
    char time[24], wave[24];
    FormatRenownRunTimeTenths(ms, time, sizeof(time));
    int current = g_TimerStartWave + g_TimerSplitCount;
    if (g_TimerRouteWaves > 0)
    {
        FormatEx(wave, sizeof(wave), "Wave %d/%d", current, g_TimerStartWave + g_TimerRouteWaves - 1);
    }
    else
    {
        FormatEx(wave, sizeof(wave), "Wave %d", current);
    }
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!g_TimerHudOn[client] || !IsRenownPlayer(client))
        {
            continue;
        }
        if (g_TimerHudHasDelta[client])
        {
            char delta[24];
            FormatRenownTimeDelta(g_TimerHudDelta[client], delta, sizeof(delta));
            if (g_TimerHudDelta[client] < 0)
            {
                SetHudTextParams(RENOWN_TIMER_HUD_X, RENOWN_TIMER_HUD_Y, RENOWN_TIMER_HUD_HOLD, 90, 255, 120, 255, 0, 0.0, 0.0, 0.0);
            }
            else if (g_TimerHudDelta[client] > 0)
            {
                SetHudTextParams(RENOWN_TIMER_HUD_X, RENOWN_TIMER_HUD_Y, RENOWN_TIMER_HUD_HOLD, 255, 110, 110, 255, 0, 0.0, 0.0, 0.0);
            }
            else
            {
                SetHudTextParams(RENOWN_TIMER_HUD_X, RENOWN_TIMER_HUD_Y, RENOWN_TIMER_HUD_HOLD, 255, 255, 255, 255, 0, 0.0, 0.0, 0.0);
            }
            ShowSyncHudText(client, g_TimerHudSync, "%s   %s   PB %s", time, wave, delta);
        }
        else
        {
            SetHudTextParams(RENOWN_TIMER_HUD_X, RENOWN_TIMER_HUD_Y, RENOWN_TIMER_HUD_HOLD, 255, 255, 255, 255, 0, 0.0, 0.0, 0.0);
            ShowSyncHudText(client, g_TimerHudSync, "%s   %s", time, wave);
        }
    }
    return Plugin_Continue;
}

void ShowRenownTimerFinishHud(const char[] time)
{
    if (g_TimerHudSync == null)
    {
        return;
    }
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!g_TimerHudOn[client] || !IsRenownPlayer(client))
        {
            continue;
        }
        SetHudTextParams(RENOWN_TIMER_HUD_X, RENOWN_TIMER_HUD_Y, RENOWN_TIMER_FINISH_HOLD, 255, 215, 0, 255, 0, 0.0, 0.0, 0.5);
        ShowSyncHudText(client, g_TimerHudSync, "Finished %s", time);
    }
}

// ---- Commands --------------------------------------------------------------

public Action CommandRenownTimerHud(int client, int args)
{
    if (client < 1 || !IsClientInGame(client))
    {
        RenownReply(client, "The run timer HUD only shows in game.");
        return Plugin_Handled;
    }
    g_TimerHudOn[client] = !g_TimerHudOn[client];
    if (g_CookieTimerHud != null && AreClientCookiesCached(client))
    {
        SetClientCookie(client, g_CookieTimerHud, g_TimerHudOn[client] ? "1" : "0");
    }
    if (!g_TimerHudOn[client] && g_TimerHudSync != null)
    {
        ClearSyncHud(client, g_TimerHudSync);
    }
    RenownReply(client, "Run timer HUD {value}%s{reset}. Type !hud to turn it %s.", g_TimerHudOn[client] ? "on" : "off", g_TimerHudOn[client] ? "off" : "back on");
    return Plugin_Handled;
}

public Action CommandRenownTimerRecordsLink(int client, int args)
{
    char web[256];
    GetConVarString(g_CvarPublicMotdUrl, web, sizeof(web));
    TrimString(web);
    int length = strlen(web);
    while (length > 0 && web[length - 1] == '/')
    {
        web[--length] = '\0';
    }
    if (length == 0)
    {
        strcopy(web, sizeof(web), RENOWN_WEB_URL);
    }
    RenownReply(client, "Every record, board and season ranking: {value}%s/records{reset}", web);
    return Plugin_Handled;
}

public Action CommandRenownTimerRecord(int client, int args)
{
    char mission[RENOWN_MAX_RUN_MISSION], track[16];
    if (PrepareRenownTimerLookup(client, mission, sizeof(mission), track, sizeof(track)))
    {
#if defined _ripext_included_
        RequestRenownTimerBoard(client, mission, track, 3, RENOWN_TIMER_ASK_WR);
#endif
    }
    return Plugin_Handled;
}

public Action CommandRenownTimerTop(int client, int args)
{
    char mission[RENOWN_MAX_RUN_MISSION], track[16];
    if (PrepareRenownTimerLookup(client, mission, sizeof(mission), track, sizeof(track)))
    {
#if defined _ripext_included_
        RequestRenownTimerBoard(client, mission, track, 10, RENOWN_TIMER_ASK_TOP);
#endif
    }
    return Plugin_Handled;
}

public Action CommandRenownTimerPersonalBest(int client, int args)
{
    int subject = client;
    if (args >= 1)
    {
        char query[MAX_NAME_LENGTH];
        GetCmdArgString(query, sizeof(query));
        StripQuotes(query);
        TrimString(query);
        subject = FindRenownTimerMercByName(client, query);
        if (subject < 1)
        {
            return Plugin_Handled;
        }
    }
    else if (client < 1)
    {
        RenownReply(client, "Usage from the server console: sm_pb <name>");
        return Plugin_Handled;
    }
    char steamId[32];
    if (!GetClientAuthId(subject, AuthId_SteamID64, steamId, sizeof(steamId), true))
    {
        RenownReply(client, "{error}Steam has not confirmed that merc yet. Try again in a moment.");
        return Plugin_Handled;
    }
    char mission[RENOWN_MAX_RUN_MISSION], track[16];
    if (!PrepareRenownTimerLookup(client, mission, sizeof(mission), track, sizeof(track)))
    {
        return Plugin_Handled;
    }
    g_TimerPbSubject[client][0] = '\0';
    if (subject != client)
    {
        GetClientName(subject, g_TimerPbSubject[client], sizeof(g_TimerPbSubject[]));
        if (g_TimerPbSubject[client][0] == '\0')
        {
            strcopy(g_TimerPbSubject[client], sizeof(g_TimerPbSubject[]), "That merc");
        }
    }
#if defined _ripext_included_
    RequestRenownTimerCompareFor(client, mission, track, steamId, RENOWN_TIMER_ASK_PB);
#endif
    return Plugin_Handled;
}

public Action CommandRenownTimerSplits(int client, int args)
{
    if (client < 1)
    {
        RenownReply(client, "Use !splits in game.");
        return Plugin_Handled;
    }
    char steamId[32];
    if (!GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true))
    {
        RenownReply(client, "{error}Steam has not confirmed your account yet. Try again in a moment.");
        return Plugin_Handled;
    }
    // The run's compare answer already has them: no need to ask again.
    char track[16], mission[RENOWN_MAX_RUN_MISSION];
    int data[RENOWN_TIMER_MERC_SLOTS];
    if (g_TimerLive && g_TimerCompareValid && ResolveRenownTimerTrack(track, sizeof(track)) && ResolveRenownTimerMission(mission, sizeof(mission))
        && StrEqual(track, g_TimerTrack) && StrEqual(mission, g_TimerMission) && g_TimerMercs.GetArray(steamId, data, sizeof(data)))
    {
        int splits[RENOWN_TIMER_MAX_SPLITS];
        for (int index = 0; index < data[RENOWN_TIMER_MERC_COUNT]; index++)
        {
            splits[index] = data[RENOWN_TIMER_MERC_SPLITS + index];
        }
        ShowRenownTimerSplits(PackRenownTimerAsk(client, RENOWN_TIMER_ASK_SPLITS), g_TimerStartWave, data[RENOWN_TIMER_MERC_PB], splits, data[RENOWN_TIMER_MERC_COUNT], g_TimerRecordMs, g_TimerRecordName, g_TimerRecordSplits, g_TimerRecordSplitCount);
        return Plugin_Handled;
    }
    if (!PrepareRenownTimerLookup(client, mission, sizeof(mission), track, sizeof(track)))
    {
        return Plugin_Handled;
    }
#if defined _ripext_included_
    RequestRenownTimerCompareFor(client, mission, track, steamId, RENOWN_TIMER_ASK_SPLITS);
#endif
    return Plugin_Handled;
}

public Action CommandRenownTimerRank(int client, int args)
{
    if (client < 1)
    {
        RenownReply(client, "Use !rank in game.");
        return Plugin_Handled;
    }
    char steamId[32];
    if (!GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true))
    {
        RenownReply(client, "{error}Steam has not confirmed your account yet. Try again in a moment.");
        return Plugin_Handled;
    }
    if (!CheckRenownTimerApi(client) || !AllowRenownTimerAsk(client))
    {
        return Plugin_Handled;
    }
#if defined _ripext_included_
    RequestRenownTimerRanking(client, steamId);
#endif
    return Plugin_Handled;
}

// One merc in the server whose name contains the text. Tells the asker when
// there is nobody or more than one.
int FindRenownTimerMercByName(int client, const char[] query)
{
    if (query[0] == '\0')
    {
        return client;
    }
    int found = -1, matches = 0;
    char name[MAX_NAME_LENGTH];
    for (int other = 1; other <= MaxClients; other++)
    {
        if (!IsClientInGame(other) || IsFakeClient(other) || !GetClientName(other, name, sizeof(name)))
        {
            continue;
        }
        if (StrEqual(name, query, false))
        {
            return other;
        }
        if (StrContains(name, query, false) != -1)
        {
            found = other;
            matches++;
        }
    }
    if (matches == 1)
    {
        return found;
    }
    if (matches == 0)
    {
        RenownReply(client, "{error}No merc here has a name with \"%s\" in it.", query);
    }
    else
    {
        RenownReply(client, "{error}%d mercs match \"%s\". Type more of the name.", matches, query);
    }
    return -1;
}

bool CheckRenownTimerApi(int client)
{
#if defined _ripext_included_
    if (!IsRenownTimerApiReady())
    {
        RenownReply(client, "{error}Records need the web API, and this server is not linked to it.");
        return false;
    }
    return true;
#else
    RenownReply(client, "{error}Records need the web API. This server was built without REST in Pawn, so it keeps no records.");
    return false;
#endif
}

bool AllowRenownTimerAsk(int client)
{
    if (client < 1 || client > MaxClients)
    {
        return true;
    }
    float now = GetEngineTime();
    if (now < g_TimerNextAskAt[client])
    {
        int wait = RoundToCeil(g_TimerNextAskAt[client] - now);
        RenownReply(client, "{error}Wait %d more second%s before asking the records again.", wait, wait == 1 ? "" : "s");
        return false;
    }
    g_TimerNextAskAt[client] = now + RENOWN_TIMER_ASK_COOLDOWN;
    return true;
}

bool PrepareRenownTimerLookup(int client, char[] mission, int missionLength, char[] track, int trackLength)
{
    if (!CheckRenownTimerApi(client))
    {
        return false;
    }
    if (!ResolveRenownTimerTrack(track, trackLength) || !ResolveRenownTimerMission(mission, missionLength))
    {
        RenownReply(client, "Records are kept for Missions, Blitz and Elite Ops. This server is not running one right now. See them all with !records.");
        return false;
    }
    return AllowRenownTimerAsk(client);
}

// ---- Answers to whoever asked ----------------------------------------------

int PackRenownTimerAsk(int client, int purpose)
{
    int userId = client >= 1 && client <= MaxClients && IsClientInGame(client) ? GetClientUserId(client) : 0;
    bool console = userId != 0 && GetCmdReplySource() == SM_REPLY_TO_CONSOLE;
    return (userId << 4) | (purpose << 1) | (console ? 1 : 0);
}

// Only the web API answers use this.
stock int GetRenownTimerAskPurpose(int value)
{
    return (value >> 1) & 7;
}

// The asker's client index, 0 for the server console, or -1 when they left.
int ResolveRenownTimerAsker(int value, bool &colored)
{
    int userId = value >> 4;
    if (userId == 0)
    {
        colored = false;
        return 0;
    }
    int client = GetClientOfUserId(userId);
    if (!IsRenownChatTarget(client))
    {
        return -1;
    }
    colored = (value & 1) == 0;
    return client;
}

void RenownTimerTell(int value, const char[] format, any ...)
{
    bool colored;
    int client = ResolveRenownTimerAsker(value, colored);
    if (client < 0)
    {
        return;
    }
    char prepared[RENOWN_CHAT_LENGTH], text[RENOWN_CHAT_LENGTH];
    RenownChatPrepareFormat(format, prepared, sizeof(prepared), colored);
    SetGlobalTransTarget(client > 0 ? client : LANG_SERVER);
    VFormat(text, sizeof(text), prepared, 3);
    if (client == 0)
    {
        PrintToServer("%s%s", RENOWN_CHAT_PLAIN_PREFIX, text);
    }
    else if (colored)
    {
        PrintToChat(client, "%s%s", RENOWN_CHAT_PREFIX, text);
    }
    else
    {
        PrintToConsole(client, "%s%s", RENOWN_CHAT_PLAIN_PREFIX, text);
    }
}

// Only the web API answers use this.
stock bool IsRenownTimerAskColored(int value)
{
    bool colored;
    return ResolveRenownTimerAsker(value, colored) >= 0 && colored;
}

// !splits: a merc's personal best splits next to the record, wave by wave.
void ShowRenownTimerSplits(int value, int startWave, int personalBestMs, const int[] splits, int splitCount, int recordMs, const char[] recordName, const int[] recordSplits, int recordCount)
{
    bool colored;
    int client = ResolveRenownTimerAsker(value, colored);
    if (client < 0)
    {
        return;
    }
    char title[RENOWN_PLAYLIST_TITLE_LENGTH], track[16], label[24];
    GetRenownTimerTitle(title, sizeof(title));
    if (!ResolveRenownTimerTrack(track, sizeof(track)))
    {
        strcopy(track, sizeof(track), "mission");
    }
    GetRenownTimerTrackLabel(track, label, sizeof(label));
    int rows = splitCount > recordCount ? splitCount : recordCount;
    if (rows == 0)
    {
        RenownTimerTell(value, "No times on {value}%s{reset} (%s) yet, so there are no splits to show.", title, label);
        return;
    }
    bool usePanel = client > 0 && colored;
    Panel panel = null;
    if (usePanel)
    {
        panel = new Panel();
        char heading[192];
        FormatEx(heading, sizeof(heading), "Your splits: %s\n%s\n ", title, label);
        panel.SetTitle(heading);
    }
    else
    {
        RenownTimerTell(value, "Your splits on %s (%s), against the record:", title, label);
    }
    char line[192], mine[24], theirs[24], delta[24];
    for (int index = 0; index < rows && index < RENOWN_TIMER_MAX_SPLITS; index++)
    {
        if (index < splitCount)
        {
            FormatRenownRunTime(splits[index], mine, sizeof(mine));
        }
        else
        {
            strcopy(mine, sizeof(mine), "no time");
        }
        if (index < recordCount)
        {
            FormatRenownRunTime(recordSplits[index], theirs, sizeof(theirs));
            if (index < splitCount)
            {
                FormatRenownTimeDelta(splits[index] - recordSplits[index], delta, sizeof(delta));
                FormatEx(line, sizeof(line), "Wave %d: %s  WR %s (%s)", startWave + index, mine, theirs, delta);
            }
            else
            {
                FormatEx(line, sizeof(line), "Wave %d: %s  WR %s", startWave + index, mine, theirs);
            }
        }
        else
        {
            FormatEx(line, sizeof(line), "Wave %d: %s", startWave + index, mine);
        }
        if (usePanel)
        {
            panel.DrawText(line);
        }
        else
        {
            RenownTimerTell(value, "%s", line);
        }
    }
    char best[24], record[24];
    FormatRenownRunTime(personalBestMs, best, sizeof(best));
    FormatRenownRunTime(recordMs, record, sizeof(record));
    if (personalBestMs > 0)
    {
        FormatEx(line, sizeof(line), "Your best: %s", best);
    }
    else
    {
        strcopy(line, sizeof(line), "You have no time here yet");
    }
    if (recordMs > 0)
    {
        Format(line, sizeof(line), "%s. Record: %s by %s", line, record, recordName[0] != '\0' ? recordName : "a squad");
    }
    if (usePanel)
    {
        panel.DrawText(" ");
        panel.DrawText(line);
        DrawRenownPanelFooter(panel);
        panel.Send(client, RenownMainPanelHandler, MENU_TIME_FOREVER);
        delete panel;
    }
    else
    {
        RenownTimerTell(value, "%s.", line);
    }
}

// ---- Web API (REST in Pawn) ------------------------------------------------

bool IsRenownTimerApiReady()
{
#if defined _ripext_included_
    if (GetExtensionFileStatus("rip.ext") != 1)
    {
        return false;
    }
    char token[8], url[384];
    GetConVarString(g_CvarSyncToken, token, sizeof(token));
    if (token[0] == '\0')
    {
        return false;
    }
    return BuildRenownTimerUrl("runs", url, sizeof(url));
#else
    return false;
#endif
}

#if defined _ripext_included_
void RequestRenownTimerCompare(const char[] steamIds)
{
    HTTPRequest request = NewRenownTimerRequest("compare");
    if (request == null)
    {
        return;
    }
    request.AppendQueryParam("missionId", "%s", g_TimerMission);
    request.AppendQueryParam("track", "%s", g_TimerTrack);
    request.AppendQueryParam("steamIds", "%s", steamIds);
    request.Get(OnRenownTimerCompareResponse, g_TimerSerial);
}
#endif

void SubmitRenownTimedRun()
{
#if defined _ripext_included_
    HTTPRequest request = NewRenownTimerRequest("runs");
    if (request == null)
    {
        RenownChatAll("Records need the web API, so this time was not saved.");
        return;
    }
    char serverId[64], map[PLATFORM_MAX_PATH];
    GetConVarString(g_CvarServerId, serverId, sizeof(serverId));
    GetRenownMapName(map, sizeof(map));

    JSONObject body = new JSONObject();
    body.SetString("runId", g_TimerRunId);
    body.SetString("serverId", serverId);
    body.SetString("missionId", g_TimerMission);
    body.SetString("mapId", map);
    body.SetString("track", g_TimerTrack);
    body.SetInt("startWave", g_TimerStartWave);
    body.SetInt("durationMs", g_TimerFinishedMs);
    JSONArray splits = new JSONArray();
    for (int index = 0; index < g_TimerSplitCount; index++)
    {
        splits.PushInt(g_TimerSplits[index]);
    }
    body.Set("splitsMs", splits);
    delete splits;
    body.SetString("finishedAt", GetIsoTimestamp());
    JSONArray squad = new JSONArray();
    for (int index = 0; index < g_TimerFinishedCount; index++)
    {
        JSONObject merc = new JSONObject();
        merc.SetString("steamId", g_TimerFinishedSteamIds[index]);
        // A name that is not valid UTF-8 is refused by the JSON library.
        if (!merc.SetString("displayName", g_TimerFinishedNames[index]))
        {
            merc.SetString("displayName", "Merc");
        }
        if (g_TimerFinishedClasses[index][0] != '\0')
        {
            merc.SetString("className", g_TimerFinishedClasses[index]);
        }
        else
        {
            merc.SetNull("className");
        }
        merc.SetBool("fromStart", g_TimerFinishedFromStart[index]);
        squad.Push(merc);
        delete merc;
    }
    body.Set("squad", squad);
    delete squad;

    strcopy(g_TimerLastSentRunId, sizeof(g_TimerLastSentRunId), g_RunId);
    request.SetHeader("Content-Type", "application/json");
    request.Timeout = 15;
    request.Post(body, OnRenownTimerSubmitResponse, g_TimerFinishSerial);
    delete body;
#else
    RenownChatAll("Records need the web API, so this time was not saved.");
#endif
}

#if defined _ripext_included_
void RequestRenownTimerBoard(int client, const char[] mission, const char[] track, int limit, int purpose)
{
    HTTPRequest request = NewRenownTimerRequest("board");
    if (request == null)
    {
        RenownReply(client, "{error}Records need the web API, and this server is not linked to it.");
        return;
    }
    request.AppendQueryParam("missionId", "%s", mission);
    request.AppendQueryParam("track", "%s", track);
    request.AppendQueryParam("category", "any");
    request.AppendQueryParam("period", "all");
    request.AppendQueryParam("limit", "%d", limit);
    request.Get(OnRenownTimerBoardResponse, PackRenownTimerAsk(client, purpose));
}
#endif

#if defined _ripext_included_
void RequestRenownTimerCompareFor(int client, const char[] mission, const char[] track, const char[] steamId, int purpose)
{
    HTTPRequest request = NewRenownTimerRequest("compare");
    if (request == null)
    {
        RenownReply(client, "{error}Records need the web API, and this server is not linked to it.");
        return;
    }
    request.AppendQueryParam("missionId", "%s", mission);
    request.AppendQueryParam("track", "%s", track);
    request.AppendQueryParam("steamIds", "%s", steamId);
    request.Get(OnRenownTimerLookupCompareResponse, PackRenownTimerAsk(client, purpose));
}
#endif

#if defined _ripext_included_
void RequestRenownTimerRanking(int client, const char[] steamId)
{
    // The player answer holds the merc's own season and all-time ranking
    // rows, wherever they place, so no ranking page has to be searched.
    char endpoint[64];
    FormatEx(endpoint, sizeof(endpoint), "players/%s", steamId);
    HTTPRequest request = NewRenownTimerRequest(endpoint);
    if (request == null)
    {
        RenownReply(client, "{error}Records need the web API, and this server is not linked to it.");
        return;
    }
    request.Get(OnRenownTimerRankingResponse, PackRenownTimerAsk(client, RENOWN_TIMER_ASK_RANK));
}
#endif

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
    GetConVarString(g_CvarApiUrl, base, sizeof(base));
    TrimString(base);
    int length = strlen(base);
    while (length > 0 && base[length - 1] == '/')
    {
        base[--length] = '\0';
    }
    if (length == 0)
    {
        return false;
    }
    FormatEx(url, maxlen, "%s/api/renown/timer/%s", base, endpoint);
    return true;
}

HTTPRequest NewRenownTimerRequest(const char[] endpoint)
{
    if (!IsRenownTimerApiReady())
    {
        return null;
    }
    char url[384], token[256];
    if (!BuildRenownTimerUrl(endpoint, url, sizeof(url)))
    {
        return null;
    }
    GetConVarString(g_CvarSyncToken, token, sizeof(token));
    HTTPRequest request = new HTTPRequest(url);
    request.SetHeader("Authorization", "Bearer %s", token);
    request.SetHeader("Accept", "application/json");
    request.ConnectTimeout = 5;
    request.Timeout = 10;
    return request;
}

// The answer as a JSON object, or null when it is not JSON. Reading Data
// from a body that is not JSON raises a native error, so a proxy's HTML
// error page is turned away by its content type first.
JSONObject ReadRenownTimerJson(HTTPResponse response)
{
    if (response.Status == HTTPStatus_Invalid)
    {
        return null;
    }
    char contentType[96];
    if ((response.GetHeader("Content-Type", contentType, sizeof(contentType)) || response.GetHeader("content-type", contentType, sizeof(contentType)))
        && StrContains(contentType, "json", false) == -1)
    {
        return null;
    }
    return view_as<JSONObject>(response.Data);
}

// Why a request did not work, in a few words for chat and the log.
void DescribeRenownTimerFailure(HTTPResponse response, const char[] error, char[] buffer, int maxlen)
{
    if (response.Status == HTTPStatus_Invalid)
    {
        strcopy(buffer, maxlen, error[0] != '\0' ? error : "no answer from the API");
        return;
    }
    char message[160];
    message[0] = '\0';
    JSONObject root = ReadRenownTimerJson(response);
    if (root != null && !ReadRenownJsonString(root, "error", message, sizeof(message)))
    {
        ReadRenownJsonString(root, "message", message, sizeof(message));
    }
    if (message[0] != '\0')
    {
        FormatEx(buffer, maxlen, "%s (HTTP %d)", message, view_as<int>(response.Status));
    }
    else
    {
        FormatEx(buffer, maxlen, "HTTP %d", view_as<int>(response.Status));
    }
}

void LogRenownTimerFailure(const char[] what, const char[] reason)
{
    int now = GetTime();
    if (now - g_TimerLoggedAt < RENOWN_TIMER_LOG_SECONDS)
    {
        return;
    }
    g_TimerLoggedAt = now;
    LogError("Renown timer %s failed: %s", what, reason);
}

bool IsRenownTimerSuccess(HTTPResponse response)
{
    return response.Status >= HTTPStatus_OK && response.Status < HTTPStatus_MultipleChoices;
}

bool ReadRenownTimerJsonBool(JSONObject json, const char[] key)
{
    if (!json.HasKey(key) || json.IsNull(key))
    {
        return false;
    }
    return json.GetBool(key);
}

int ReadRenownTimerSplits(JSONObject json, const char[] key, int[] splits, int maxCount)
{
    if (!json.HasKey(key) || json.IsNull(key))
    {
        return 0;
    }
    JSONArray array = view_as<JSONArray>(json.Get(key));
    if (array == null)
    {
        return 0;
    }
    int count = array.Length;
    if (count > maxCount)
    {
        count = maxCount;
    }
    for (int index = 0; index < count; index++)
    {
        splits[index] = array.GetInt(index);
    }
    delete array;
    return count;
}

// A record or season record of a compare answer: time, holder and splits.
void ReadRenownTimerCompareRecord(JSONObject root, const char[] key, int &timeMs, char[] name, int nameLength, int[] splits, int &splitCount)
{
    timeMs = -1;
    splitCount = 0;
    name[0] = '\0';
    if (!root.HasKey(key) || root.IsNull(key))
    {
        return;
    }
    JSONObject record = view_as<JSONObject>(root.Get(key));
    if (record == null)
    {
        return;
    }
    timeMs = ReadRenownJsonInt(record, "timeMs", -1);
    ReadRenownJsonString(record, "displayName", name, nameLength);
    splitCount = ReadRenownTimerSplits(record, "splitsMs", splits, RENOWN_TIMER_MAX_SPLITS);
    delete record;
}

// One merc of a compare answer, in the cached layout. False without a steamId.
bool ReadRenownTimerCompareMerc(JSONObject merc, char[] steamId, int steamIdLength, int data[RENOWN_TIMER_MERC_SLOTS])
{
    if (!ReadRenownJsonString(merc, "steamId", steamId, steamIdLength))
    {
        return false;
    }
    data[RENOWN_TIMER_MERC_PB] = ReadRenownJsonInt(merc, "personalBestMs", -1);
    data[RENOWN_TIMER_MERC_SEASON] = ReadRenownJsonInt(merc, "seasonBestMs", -1);
    data[RENOWN_TIMER_MERC_PLACE] = ReadRenownJsonInt(merc, "place", -1);
    int splits[RENOWN_TIMER_MAX_SPLITS];
    int count = ReadRenownTimerSplits(merc, "personalBestSplitsMs", splits, RENOWN_TIMER_MAX_SPLITS);
    data[RENOWN_TIMER_MERC_COUNT] = count;
    for (int index = 0; index < count; index++)
    {
        data[RENOWN_TIMER_MERC_SPLITS + index] = splits[index];
    }
    return true;
}

public void OnRenownTimerCompareResponse(HTTPResponse response, any serial, const char[] error)
{
    if (serial != g_TimerSerial || !g_TimerLive)
    {
        return;
    }
    if (response.Status != HTTPStatus_OK)
    {
        char reason[192];
        DescribeRenownTimerFailure(response, error, reason, sizeof(reason));
        LogRenownTimerFailure("compare", reason);
        return;
    }
    JSONObject root = ReadRenownTimerJson(response);
    if (root == null)
    {
        LogRenownTimerFailure("compare", "the answer is not JSON");
        return;
    }
    ReadRenownTimerCompareRecord(root, "record", g_TimerRecordMs, g_TimerRecordName, sizeof(g_TimerRecordName), g_TimerRecordSplits, g_TimerRecordSplitCount);
    ReadRenownTimerCompareRecord(root, "seasonRecord", g_TimerSeasonRecordMs, g_TimerSeasonRecordName, sizeof(g_TimerSeasonRecordName), g_TimerSeasonRecordSplits, g_TimerSeasonRecordSplitCount);
    g_TimerMercs.Clear();
    if (root.HasKey("mercs") && !root.IsNull("mercs"))
    {
        JSONArray mercs = view_as<JSONArray>(root.Get("mercs"));
        if (mercs != null)
        {
            char steamId[32];
            int data[RENOWN_TIMER_MERC_SLOTS];
            for (int index = 0; index < mercs.Length; index++)
            {
                JSONObject merc = view_as<JSONObject>(mercs.Get(index));
                if (merc == null)
                {
                    continue;
                }
                if (ReadRenownTimerCompareMerc(merc, steamId, sizeof(steamId), data))
                {
                    g_TimerMercs.SetArray(steamId, data, sizeof(data));
                }
                delete merc;
            }
            delete mercs;
        }
    }
    g_TimerCompareValid = true;

    // What each merc is chasing.
    char record[24], best[24];
    FormatRenownRunTime(g_TimerRecordMs, record, sizeof(record));
    int data[RENOWN_TIMER_MERC_SLOTS];
    for (int client = 1; client <= MaxClients; client++)
    {
        RefreshRenownTimerHudDelta(client);
        if (!IsRenownTimerMerc(client))
        {
            continue;
        }
        bool hasBest = GetRenownTimerMercData(client, data) && data[RENOWN_TIMER_MERC_PB] > 0;
        if (hasBest)
        {
            FormatRenownRunTime(data[RENOWN_TIMER_MERC_PB], best, sizeof(best));
        }
        if (g_TimerRecordMs > 0 && hasBest)
        {
            RenownChat(client, "To beat: record {value}%s{reset} by %s. Your best {value}%s{reset}.", record, g_TimerRecordName[0] != '\0' ? g_TimerRecordName : "a squad", best);
        }
        else if (g_TimerRecordMs > 0)
        {
            RenownChat(client, "To beat: record {value}%s{reset} by %s. This would be your first clear.", record, g_TimerRecordName[0] != '\0' ? g_TimerRecordName : "a squad");
        }
        else
        {
            RenownChat(client, "Nobody has a time on this mission yet. Clear it to set the first record.");
        }
    }
}

public void OnRenownTimerSubmitResponse(HTTPResponse response, any serial, const char[] error)
{
    if (serial != g_TimerFinishSerial)
    {
        return;
    }
    if (!IsRenownTimerSuccess(response))
    {
        char reason[192];
        DescribeRenownTimerFailure(response, error, reason, sizeof(reason));
        LogRenownTimerFailure("run submission", reason);
        RenownChatAll("{error}The records did not take this run:{reset} %s.", reason);
        return;
    }
    JSONObject root = ReadRenownTimerJson(response);
    if (root == null)
    {
        RenownChatAll("{error}The records answered, but not in a way this server understands.");
        return;
    }
    if (root.HasKey("accepted") && !ReadRenownTimerJsonBool(root, "accepted"))
    {
        RenownChatAll("{error}The records did not take this run.");
        return;
    }
    AnnounceRenownTimerOutcomes(root);
}

void AnnounceRenownTimerOutcomes(JSONObject root)
{
    // Per merc in the squad: the "any" board, all time.
    bool has[RENOWN_TIMER_MAX_SQUAD], firstClear[RENOWN_TIMER_MAX_SQUAD], improved[RENOWN_TIMER_MAX_SQUAD];
    int gain[RENOWN_TIMER_MAX_SQUAD], place[RENOWN_TIMER_MAX_SQUAD], finishers[RENOWN_TIMER_MAX_SQUAD];
    bool record = false, seasonRecord = false, sizeRecord = false;
    int recordGain = -1, seasonGain = -1;
    char sizeCategory[16];
    sizeCategory[0] = '\0';

    JSONArray outcomes = null;
    if (root.HasKey("outcomes") && !root.IsNull("outcomes"))
    {
        outcomes = view_as<JSONArray>(root.Get("outcomes"));
    }
    int count = outcomes != null ? outcomes.Length : 0;
    char steamId[32], category[16], period[32];
    for (int index = 0; index < count; index++)
    {
        JSONObject outcome = view_as<JSONObject>(outcomes.Get(index));
        if (outcome == null)
        {
            continue;
        }
        ReadRenownJsonString(outcome, "steamId", steamId, sizeof(steamId));
        ReadRenownJsonString(outcome, "category", category, sizeof(category));
        ReadRenownJsonString(outcome, "period", period, sizeof(period));
        bool allTime = StrEqual(period, "all");
        bool any = StrEqual(category, "any");
        bool isRecord = ReadRenownTimerJsonBool(outcome, "record");
        if (isRecord && any && allTime)
        {
            record = true;
            recordGain = ReadRenownJsonInt(outcome, "recordGainMs", -1);
        }
        else if (isRecord && any)
        {
            seasonRecord = true;
            seasonGain = ReadRenownJsonInt(outcome, "recordGainMs", -1);
        }
        else if (isRecord && allTime && category[0] != '\0')
        {
            sizeRecord = true;
            strcopy(sizeCategory, sizeof(sizeCategory), category);
        }
        if (any && allTime)
        {
            for (int slot = 0; slot < g_TimerFinishedCount; slot++)
            {
                if (StrEqual(g_TimerFinishedSteamIds[slot], steamId))
                {
                    has[slot] = true;
                    firstClear[slot] = ReadRenownTimerJsonBool(outcome, "firstClear");
                    improved[slot] = ReadRenownTimerJsonBool(outcome, "improvedPersonalBest");
                    gain[slot] = ReadRenownJsonInt(outcome, "personalBestGainMs", -1);
                    place[slot] = ReadRenownJsonInt(outcome, "place", 0);
                    finishers[slot] = ReadRenownJsonInt(outcome, "finishers", 0);
                    break;
                }
            }
        }
        delete outcome;
    }
    delete outcomes;

    char time[24], suffix[24], gainText[48];
    FormatRenownRunTime(g_TimerFinishedMs, time, sizeof(time));
    GetRenownTimerTrackSuffix(g_TimerFinishedTrack, suffix, sizeof(suffix));
    if (record)
    {
        gainText[0] = '\0';
        if (recordGain > 0)
        {
            char delta[40];
            FormatRenownTimeDeltaChat(-recordGain, delta, sizeof(delta), true);
            FormatEx(gainText, sizeof(gainText), " (%s)", delta);
        }
        RenownChatAll("{gold}NEW MISSION RECORD!{reset} Squad finished {value}%s{reset}%s in {value}%s{reset}%s", g_TimerFinishedTitle, suffix, time, gainText);
        EmitSoundToAll(RENOWN_SOUND_CONTRACT_COMPLETE);
    }
    else if (seasonRecord)
    {
        gainText[0] = '\0';
        if (seasonGain > 0)
        {
            char delta[40];
            FormatRenownTimeDeltaChat(-seasonGain, delta, sizeof(delta), true);
            FormatEx(gainText, sizeof(gainText), " (%s)", delta);
        }
        RenownChatAll("{gold}New season record!{reset} Squad finished {value}%s{reset}%s in {value}%s{reset}%s", g_TimerFinishedTitle, suffix, time, gainText);
        EmitSoundToAll(RENOWN_SOUND_CONTRACT_COMPLETE);
    }
    if (sizeRecord)
    {
        char label[24];
        GetRenownTimerCategoryLabel(sizeCategory, label, sizeof(label));
        if (record || seasonRecord)
        {
            RenownChatAll("It is also the {gold}%s{reset} record.", label);
        }
        else
        {
            RenownChatAll("{gold}New %s record{reset} on {value}%s{reset}%s: {value}%s{reset}", label, g_TimerFinishedTitle, suffix, time);
            EmitSoundToAll(RENOWN_SOUND_CONTRACT_COMPLETE);
        }
    }

    for (int slot = 0; slot < g_TimerFinishedCount; slot++)
    {
        int client = FindRenownTimerClientBySteamId(g_TimerFinishedSteamIds[slot]);
        if (!g_TimerFinishedFromStart[slot])
        {
            if (client > 0)
            {
                RenownChat(client, "Finished in {value}%s{reset}. You joined after the run started, so this time is not on your record.", time);
            }
            continue;
        }
        if (!has[slot])
        {
            continue;
        }
        char rank[48];
        if (place[slot] > 0 && finishers[slot] > 0)
        {
            FormatEx(rank, sizeof(rank), " Rank {value}%d{reset} / %d", place[slot], finishers[slot]);
        }
        else
        {
            rank[0] = '\0';
        }
        if (firstClear[slot])
        {
            if (client > 0)
            {
                RenownChatFormatted(client, "{gold}First clear!{reset} Finished in {value}%s{reset}.%s", time, rank);
                RenownPlayClientSound(client, RENOWN_SOUND_TOKEN_PICKUP);
            }
            if (!record)
            {
                RenownChatAll("{value}%s{reset} cleared it for the first time: {value}%s{reset}", g_TimerFinishedNames[slot], time);
            }
        }
        else if (improved[slot])
        {
            char delta[40];
            delta[0] = '\0';
            if (gain[slot] > 0)
            {
                FormatRenownTimeDeltaChat(-gain[slot], delta, sizeof(delta), true);
                Format(delta, sizeof(delta), " (%s)", delta);
            }
            if (client > 0)
            {
                RenownChatFormatted(client, "{ahead}New personal best{reset} {value}%s{reset}%s.%s", time, delta, rank);
                RenownPlayClientSound(client, RENOWN_SOUND_TOKEN_PICKUP);
            }
            if (!record)
            {
                RenownChatAll("{value}%s{reset} set a new personal best: {value}%s{reset}%s", g_TimerFinishedNames[slot], time, delta);
            }
        }
        else if (client > 0)
        {
            char against[48];
            against[0] = '\0';
            if (g_TimerFinishedPbMs[slot] > 0)
            {
                char delta[40];
                FormatRenownTimeDeltaChat(g_TimerFinishedMs - g_TimerFinishedPbMs[slot], delta, sizeof(delta), true);
                FormatEx(against, sizeof(against), " (PB %s)", delta);
            }
            RenownChatFormatted(client, "Finished in {value}%s{reset}%s.%s", time, against, rank);
        }
    }
    // The bests changed: the next !splits asks the API again.
    g_TimerCompareValid = false;
}

// RenownChat whose format was built at run time, so its own color tokens are
// read too. Only used with text this file wrote.
void RenownChatFormatted(int client, const char[] format, const char[] first, const char[] second, const char[] third = "")
{
    char built[RENOWN_CHAT_LENGTH];
    FormatEx(built, sizeof(built), format, first, second, third);
    char prepared[RENOWN_CHAT_LENGTH];
    RenownChatPrepareFormat(built, prepared, sizeof(prepared), true);
    if (IsRenownChatTarget(client))
    {
        PrintToChat(client, "%s%s", RENOWN_CHAT_PREFIX, prepared);
    }
}

int FindRenownTimerClientBySteamId(const char[] steamId)
{
    char other[32];
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsClientInGame(client) && !IsFakeClient(client) && GetClientAuthId(client, AuthId_SteamID64, other, sizeof(other), true) && StrEqual(other, steamId))
        {
            return client;
        }
    }
    return 0;
}

// "A, B, C and 2 more" from a board row's squad.
void JoinRenownTimerSquad(JSONObject row, char[] buffer, int maxlen)
{
    buffer[0] = '\0';
    if (!row.HasKey("squad") || row.IsNull("squad"))
    {
        return;
    }
    JSONArray squad = view_as<JSONArray>(row.Get("squad"));
    if (squad == null)
    {
        return;
    }
    int count = squad.Length;
    int shown = 0;
    char name[MAX_NAME_LENGTH];
    for (int index = 0; index < count && shown < 4; index++)
    {
        JSONObject merc = view_as<JSONObject>(squad.Get(index));
        if (merc == null)
        {
            continue;
        }
        if (ReadRenownJsonString(merc, "displayName", name, sizeof(name)))
        {
            if (shown > 0)
            {
                StrCat(buffer, maxlen, ", ");
            }
            StrCat(buffer, maxlen, name);
            shown++;
        }
        delete merc;
    }
    delete squad;
    if (count > shown && shown > 0)
    {
        Format(buffer, maxlen, "%s and %d more", buffer, count - shown);
    }
    if (buffer[0] == '\0')
    {
        strcopy(buffer, maxlen, "a squad");
    }
}

// The answer of a record lookup, or null after telling the asker why not.
JSONObject ReadRenownTimerLookup(HTTPResponse response, const char[] error, int value, const char[] what)
{
    if (response.Status != HTTPStatus_OK)
    {
        char reason[192];
        DescribeRenownTimerFailure(response, error, reason, sizeof(reason));
        LogRenownTimerFailure(what, reason);
        RenownTimerTell(value, "{error}The records could not be reached right now.{reset} Try again in a moment.");
        return null;
    }
    JSONObject root = ReadRenownTimerJson(response);
    if (root == null)
    {
        LogRenownTimerFailure(what, "the answer is not JSON");
        RenownTimerTell(value, "{error}The records answered, but not in a way this server understands.");
    }
    return root;
}

public void OnRenownTimerBoardResponse(HTTPResponse response, any value, const char[] error)
{
    bool colored;
    int client = ResolveRenownTimerAsker(value, colored);
    if (client < 0)
    {
        return;
    }
    JSONObject root = ReadRenownTimerLookup(response, error, value, "board lookup");
    if (root == null)
    {
        return;
    }
    char title[RENOWN_PLAYLIST_TITLE_LENGTH], track[16], suffix[24], label[24];
    GetRenownTimerTitle(title, sizeof(title));
    if (!ResolveRenownTimerTrack(track, sizeof(track)))
    {
        strcopy(track, sizeof(track), "mission");
    }
    GetRenownTimerTrackSuffix(track, suffix, sizeof(suffix));
    GetRenownTimerTrackLabel(track, label, sizeof(label));
    int finishersTotal = ReadRenownJsonInt(root, "finishers", 0);
    JSONArray rows = null;
    if (root.HasKey("rows") && !root.IsNull("rows"))
    {
        rows = view_as<JSONArray>(root.Get("rows"));
    }
    int count = rows != null ? rows.Length : 0;
    if (count == 0)
    {
        delete rows;
        RenownTimerTell(value, "Nobody has finished {value}%s{reset}%s yet. Be the first.", title, suffix);
        return;
    }
    bool top = GetRenownTimerAskPurpose(value) == RENOWN_TIMER_ASK_TOP;
    bool usePanel = top && client > 0 && colored;
    Panel panel = null;
    if (usePanel)
    {
        panel = new Panel();
        char heading[192];
        FormatEx(heading, sizeof(heading), "Top %d: %s\n%s, any squad, all time\n ", count, title, label);
        panel.SetTitle(heading);
    }
    else if (top)
    {
        RenownTimerTell(value, "Top %d on %s%s:", count, title, suffix);
    }
    char time[24], gapText[32], names[160], line[192];
    for (int index = 0; index < count; index++)
    {
        JSONObject row = view_as<JSONObject>(rows.Get(index));
        if (row == null)
        {
            continue;
        }
        int place = ReadRenownJsonInt(row, "place", index + 1);
        int timeMs = ReadRenownJsonInt(row, "timeMs", 0);
        int gapMs = ReadRenownJsonInt(row, "gapMs", 0);
        FormatRenownRunTime(timeMs, time, sizeof(time));
        JoinRenownTimerSquad(row, names, sizeof(names));
        delete row;
        if (gapMs > 0)
        {
            FormatRenownTimeDelta(gapMs, gapText, sizeof(gapText));
        }
        else
        {
            gapText[0] = '\0';
        }
        if (usePanel)
        {
            if (gapText[0] != '\0')
            {
                FormatEx(line, sizeof(line), "%d. %s (%s) %s", place, time, gapText, names);
            }
            else
            {
                FormatEx(line, sizeof(line), "%d. %s %s", place, time, names);
            }
            panel.DrawText(line);
        }
        else if (!top && index == 0)
        {
            RenownTimerTell(value, "Record on {value}%s{reset}%s: {value}%s{reset} by %s", title, suffix, time, names);
        }
        else if (gapText[0] != '\0')
        {
            RenownTimerTell(value, "%d. {value}%s{reset} (%s) %s", place, time, gapText, names);
        }
        else
        {
            RenownTimerTell(value, "%d. {value}%s{reset} %s", place, time, names);
        }
    }
    delete rows;
    if (usePanel)
    {
        panel.DrawText(" ");
        DrawRenownPanelLine(panel, "%d merc%s have a time here", finishersTotal, finishersTotal == 1 ? "" : "s");
        DrawRenownPanelFooter(panel);
        panel.Send(client, RenownMainPanelHandler, MENU_TIME_FOREVER);
        delete panel;
    }
    else if (finishersTotal > 0)
    {
        RenownTimerTell(value, "%d merc%s have a time here. Type !top for the top 10.", finishersTotal, finishersTotal == 1 ? "" : "s");
    }
}

public void OnRenownTimerLookupCompareResponse(HTTPResponse response, any value, const char[] error)
{
    bool colored;
    int client = ResolveRenownTimerAsker(value, colored);
    if (client < 0)
    {
        return;
    }
    JSONObject root = ReadRenownTimerLookup(response, error, value, "compare lookup");
    if (root == null)
    {
        return;
    }
    int recordMs, recordCount;
    char recordName[MAX_NAME_LENGTH];
    int recordSplits[RENOWN_TIMER_MAX_SPLITS];
    ReadRenownTimerCompareRecord(root, "record", recordMs, recordName, sizeof(recordName), recordSplits, recordCount);
    int data[RENOWN_TIMER_MERC_SLOTS];
    data[RENOWN_TIMER_MERC_PB] = -1;
    data[RENOWN_TIMER_MERC_SEASON] = -1;
    data[RENOWN_TIMER_MERC_PLACE] = -1;
    data[RENOWN_TIMER_MERC_COUNT] = 0;
    if (root.HasKey("mercs") && !root.IsNull("mercs"))
    {
        JSONArray mercs = view_as<JSONArray>(root.Get("mercs"));
        if (mercs != null)
        {
            if (mercs.Length > 0)
            {
                JSONObject merc = view_as<JSONObject>(mercs.Get(0));
                if (merc != null)
                {
                    char steamId[32];
                    ReadRenownTimerCompareMerc(merc, steamId, sizeof(steamId), data);
                    delete merc;
                }
            }
            delete mercs;
        }
    }

    if (GetRenownTimerAskPurpose(value) == RENOWN_TIMER_ASK_SPLITS)
    {
        int splits[RENOWN_TIMER_MAX_SPLITS];
        for (int index = 0; index < data[RENOWN_TIMER_MERC_COUNT]; index++)
        {
            splits[index] = data[RENOWN_TIMER_MERC_SPLITS + index];
        }
        ShowRenownTimerSplits(value, GetRenownTimerStartWave(), data[RENOWN_TIMER_MERC_PB], splits, data[RENOWN_TIMER_MERC_COUNT], recordMs, recordName, recordSplits, recordCount);
        return;
    }

    char title[RENOWN_PLAYLIST_TITLE_LENGTH], track[16], suffix[24], subject[MAX_NAME_LENGTH + 4];
    GetRenownTimerTitle(title, sizeof(title));
    if (!ResolveRenownTimerTrack(track, sizeof(track)))
    {
        strcopy(track, sizeof(track), "mission");
    }
    GetRenownTimerTrackSuffix(track, suffix, sizeof(suffix));
    bool self = g_TimerPbSubject[client][0] == '\0';
    if (self)
    {
        strcopy(subject, sizeof(subject), "You");
    }
    else
    {
        strcopy(subject, sizeof(subject), g_TimerPbSubject[client]);
    }
    if (data[RENOWN_TIMER_MERC_PB] <= 0)
    {
        RenownTimerTell(value, "%s %s no time on {value}%s{reset}%s yet.", subject, self ? "have" : "has", title, suffix);
    }
    else
    {
        char best[24], place[32], season[64];
        FormatRenownRunTime(data[RENOWN_TIMER_MERC_PB], best, sizeof(best));
        if (data[RENOWN_TIMER_MERC_PLACE] > 0)
        {
            FormatEx(place, sizeof(place), ", rank %d", data[RENOWN_TIMER_MERC_PLACE]);
        }
        else
        {
            place[0] = '\0';
        }
        if (data[RENOWN_TIMER_MERC_SEASON] > 0)
        {
            char seasonTime[24];
            FormatRenownRunTime(data[RENOWN_TIMER_MERC_SEASON], seasonTime, sizeof(seasonTime));
            FormatEx(season, sizeof(season), " Season best %s.", seasonTime);
        }
        else
        {
            strcopy(season, sizeof(season), " No time this season yet.");
        }
        if (self)
        {
            RenownTimerTell(value, "Your best on {value}%s{reset}%s: {value}%s{reset}%s.%s", title, suffix, best, place, season);
        }
        else
        {
            RenownTimerTell(value, "%s's best on {value}%s{reset}%s: {value}%s{reset}%s.%s", subject, title, suffix, best, place, season);
        }
    }
    if (recordMs > 0)
    {
        char record[24];
        FormatRenownRunTime(recordMs, record, sizeof(record));
        if (data[RENOWN_TIMER_MERC_PB] > 0)
        {
            char delta[40];
            FormatRenownTimeDeltaChat(data[RENOWN_TIMER_MERC_PB] - recordMs, delta, sizeof(delta), IsRenownTimerAskColored(value));
            RenownTimerTell(value, "Record {value}%s{reset} by %s (%s).", record, recordName[0] != '\0' ? recordName : "a squad", delta);
        }
        else
        {
            RenownTimerTell(value, "Record {value}%s{reset} by %s.", record, recordName[0] != '\0' ? recordName : "a squad");
        }
    }
}

public void OnRenownTimerRankingResponse(HTTPResponse response, any value, const char[] error)
{
    bool colored;
    int client = ResolveRenownTimerAsker(value, colored);
    if (client < 1)
    {
        return;
    }
    if (response.Status == HTTPStatus_NotFound)
    {
        RenownTimerTell(value, "You have no timed runs yet. Clear a mission to get on the ranking. See it all with !records.");
        return;
    }
    JSONObject root = ReadRenownTimerLookup(response, error, value, "rank lookup");
    if (root == null)
    {
        return;
    }
    char tier[24];
    int place, points, records, runs;
    if (ReadRenownTimerRankingRow(root, "seasonRanking", place, points, records, runs, tier, sizeof(tier)))
    {
        RenownTimerTell(value, "Season rank {value}%d{reset}: {value}%s{reset}. %d points, %d record%s, %d board%s.", place, tier, points, records, records == 1 ? "" : "s", runs, runs == 1 ? "" : "s");
    }
    else
    {
        RenownTimerTell(value, "You have no season points yet. Finish a timed mission this season to get on the ranking.");
    }
    if (ReadRenownTimerRankingRow(root, "ranking", place, points, records, runs, tier, sizeof(tier)))
    {
        RenownTimerTell(value, "All time: rank {value}%d{reset}, %s, %d points.", place, tier, points);
    }
}

// One TimerRankingRow of a player answer. False when it is missing or null.
bool ReadRenownTimerRankingRow(JSONObject root, const char[] key, int &place, int &points, int &records, int &runs, char[] tier, int tierLength)
{
    if (!root.HasKey(key) || root.IsNull(key))
    {
        return false;
    }
    JSONObject row = view_as<JSONObject>(root.Get(key));
    if (row == null)
    {
        return false;
    }
    place = ReadRenownJsonInt(row, "place", 0);
    points = ReadRenownJsonInt(row, "points", 0);
    records = ReadRenownJsonInt(row, "records", 0);
    runs = ReadRenownJsonInt(row, "runs", 0);
    char tierId[24];
    ReadRenownJsonString(row, "tierId", tierId, sizeof(tierId));
    delete row;
    GetRenownTimerTierLabel(tierId, tier, tierLength);
    return place > 0;
}
#endif
