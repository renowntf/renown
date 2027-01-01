#if defined _RENOWN_TIMER_PANEL_INCLUDED
    #endinput
#endif
#define _RENOWN_TIMER_PANEL_INCLUDED

// The run timer on the screen (renowntf/renown#339), as Titan's MvM timer:
// the clock in TF2's center hint box and the stars, personal bests and
// records in the right side panel (side_panel.inc sends that one). It only
// shows what timer_run.inc and timer_bests.inc know.
//
// The clock runs through the whole mission. After a wave it stands still for
// a while and says how the wave went; a break has the won waves alone. A
// wave without a timed run (somebody loaded the mission in the middle) has
// a clock of its own, and the panel says that it does not count.
//
// Every hint of TF2 makes a sound, so the clock stops that sound. Another
// hint ("Contract: ...") stays RENOWN_CLOCK_OTHER_HINT seconds before the
// clock is back.
//
// Log lines, with the lines of a panel between slashes and without names:
//   timer: wave <n> of <map> (<popfile>), center "<text>" to <n> players, side "<text>"
//     in a break, RENOWN_CLOCK_LOG_MS into a wave and at its end
//   timer: a star less at <time> of wave <n>, side "<text>"
//   timer: wave <n>, clock drawn <n> times every <s> s, <us> us each, <us> us at most

#define RENOWN_CLOCK_HOLD 12.0
#define RENOWN_CLOCK_HOLD_FINISHED 20.0
// A text that did not change is sent again before TF2 fades the box out.
#define RENOWN_CLOCK_AGAIN 3.0
#define RENOWN_CLOCK_OTHER_HINT 4.0
#define RENOWN_CLOCK_LOG_MS 10000
// Seconds between two draws while no wave runs.
#define RENOWN_CLOCK_REST 0.5
#define RENOWN_CLOCK_SOUND "UI/hint.wav"

ConVar g_CvarTimerRate;

// The wave in play, for a wave without a timed run.
bool g_ClockWaveRunning;
int g_ClockWave;
float g_ClockWaveAt;
// The waves won before it, as far as this server saw them.
int g_ClockEarlierMs;

// How the last wave ended, until g_ClockHeldUntil.
RenownTimerView g_ClockHeld;
float g_ClockHeldUntil;
char g_ClockHeldPopfile[PLATFORM_MAX_PATH];
// The bests from before it, which its time compares with.
int g_ClockWaveBest[MAXPLAYERS + 1];
int g_ClockRunBest[MAXPLAYERS + 1];

float g_ClockNextDraw;
bool g_ClockSending;
float g_ClockOtherHint[MAXPLAYERS + 1];
float g_ClockSentAt[MAXPLAYERS + 1];
char g_ClockText[MAXPLAYERS + 1][160];
// The wave and state whose log line is written, and the stars last shown.
int g_ClockLogged;
int g_ClockStars;

// The star times of the wave and the mission, as last read.
int g_ClockLimitsFor;
float g_ClockLimitsAt;
bool g_ClockWaveKnown;
bool g_ClockMissionKnown;
int g_ClockWaveLimits[RENOWN_STAR_TIMES];
int g_ClockMissionLimits[RENOWN_STAR_TIMES];

// What drawing the clock of a wave cost, in microseconds.
Profiler g_ClockProfiler;
int g_ClockDrawn;
float g_ClockCost;
float g_ClockWorst;

// ---- Setup -------------------------------------------------------------------

void CreateRenownTimerPanelConVars()
{
    g_CvarTimerRate = CreateConVar("renown_timer_rate", "0.1", "Seconds between two draws of the run timer's clock while a wave runs", _, true, 0.05, true, 1.0);
}

void InitRenownTimerPanel()
{
    g_CookieTimerSide = new Cookie("renown_timer_side", "Renown side panel with stars, bests and records: 1 shows it, 0 hides it", CookieAccess_Protected);
    g_ClockProfiler = new Profiler();
    UserMsg hint = GetUserMessageId("HintText");
    if (hint != INVALID_MESSAGE_ID)
    {
        HookUserMessage(hint, OnRenownHintText);
    }
    ResetRenownTimerPanel();
    ResetRenownTimerBests("", "");
    InitRenownSidePanel();
}

void ResetRenownTimerPanel()
{
    g_ClockWaveRunning = false;
    g_ClockEarlierMs = 0;
    g_ClockHeldUntil = 0.0;
    g_ClockNextDraw = 0.0;
    g_ClockLogged = 0;
    g_ClockStars = 0;
    g_ClockLimitsFor = 0;
}

void ResetRenownTimerPanelClient(int client)
{
    g_ClockOtherHint[client] = 0.0;
    g_ClockSentAt[client] = 0.0;
    g_ClockText[client][0] = '\0';
    g_ClockWaveBest[client] = -1;
    g_ClockRunBest[client] = -1;
    g_SidePanelShown[client] = false;
    ForgetRenownTimerBests(client);
}

// ---- What happens in the mission ---------------------------------------------

// Every wave start, before the timed run looks at it.
void StartRenownClockWave(int wave)
{
    if (wave <= GetRenownTimerStartWave())
    {
        g_ClockEarlierMs = 0;
    }
    if (!g_ClockWaveRunning || g_ClockWave != wave)
    {
        g_ClockWaveAt = GetEngineTime();
    }
    g_ClockWave = wave;
    g_ClockWaveRunning = true;
    g_ClockNextDraw = 0.0;
}

// The mission was reset: the wave is over without an end.
void DropRenownClockWave()
{
    g_ClockWaveRunning = false;
}

// A wave that no timed run counts was won or lost.
void EndRenownClockWave(bool won)
{
    if (!g_ClockWaveRunning)
    {
        return;
    }
    int waveMs = GetRenownClockWaveMs();
    HoldRenownClock(won ? RENOWN_CLOCK_WON : RENOWN_CLOCK_LOST, g_ClockWave, waveMs, g_ClockEarlierMs + waveMs, false);
}

// The mission was won without a timed run.
void FinishRenownClock()
{
    EndRenownClockWave(true);
    if (g_ClockHeld.state == RENOWN_CLOCK_WON && GetEngineTime() < g_ClockHeldUntil)
    {
        HoldRenownClock(RENOWN_CLOCK_FINISHED, g_ClockHeld.wave, g_ClockHeld.waveMs, g_ClockHeld.runMs, false);
    }
}

int GetRenownClockWaveMs()
{
    int ms = RoundToFloor((GetEngineTime() - g_ClockWaveAt) * 1000.0);
    return ms > 0 ? ms : 0;
}

// A wave ended: the clock stands still with its time for a while.
void HoldRenownClock(int state, int wave, int waveMs, int runMs, bool timed)
{
    LogRenownClockCost(wave);
    g_ClockWaveRunning = false;
    if (state != RENOWN_CLOCK_LOST)
    {
        g_ClockEarlierMs = runMs;
    }
    g_ClockHeld.state = state;
    g_ClockHeld.wave = wave;
    g_ClockHeld.waveMs = waveMs;
    g_ClockHeld.runMs = runMs;
    g_ClockHeld.timed = timed;
    g_ClockHeldUntil = GetEngineTime() + (state == RENOWN_CLOCK_FINISHED ? RENOWN_CLOCK_HOLD_FINISHED : RENOWN_CLOCK_HOLD);
    ReadRenownMvmPopfile(g_ClockHeldPopfile, sizeof(g_ClockHeldPopfile));
    for (int client = 1; client <= MaxClients; client++)
    {
        g_ClockWaveBest[client] = GetRenownBestWave(client, wave);
        g_ClockRunBest[client] = GetRenownBestRun(client);
    }
    g_ClockLogged = 0;
    g_ClockStars = 0;
    g_ClockNextDraw = 0.0;
}

// ---- What the panels show ----------------------------------------------------

// The clock at this moment, without a merc's bests. False where the run
// timer does not run: Expeditions, the Gauntlet, Raids and Escorts have
// clocks of their own.
bool ReadRenownTimerView(RenownTimerView view)
{
    char track[16];
    if (g_CvarTimer == null || !g_CvarTimer.BoolValue || !ResolveRenownTimerTrack(track, sizeof(track)))
    {
        return false;
    }
    if (g_TimerLive && g_TimerWaveRunning)
    {
        view.state = RENOWN_CLOCK_RUNNING;
        view.wave = g_TimerStartWave + g_TimerSplitCount;
        view.runMs = GetRenownTimerLiveMs();
        view.waveMs = view.runMs - g_TimerElapsedMs;
        view.timed = true;
        return true;
    }
    if (g_ClockWaveRunning && IsRenownMvmWaveRunning())
    {
        view.state = RENOWN_CLOCK_RUNNING;
        view.wave = g_ClockWave;
        view.waveMs = GetRenownClockWaveMs();
        view.runMs = g_ClockEarlierMs + view.waveMs;
        view.timed = false;
        return true;
    }
    if (IsRenownClockHeld())
    {
        view.state = g_ClockHeld.state;
        view.wave = g_ClockHeld.wave;
        view.waveMs = g_ClockHeld.waveMs;
        view.runMs = g_ClockHeld.runMs;
        view.timed = g_ClockHeld.timed;
        return true;
    }
    view.state = RENOWN_CLOCK_SETUP;
    view.wave = ReadRenownMvmCurrentWave();
    view.waveMs = 0;
    bool first = view.wave <= GetRenownTimerStartWave();
    view.runMs = first ? 0 : (g_TimerLive ? g_TimerElapsedMs : g_ClockEarlierMs);
    view.timed = first || g_TimerLive;
    return view.wave >= 1;
}

// A finished mission keeps its time until the map changes. A mission loaded
// since has nothing to do with it.
bool IsRenownClockHeld()
{
    if (g_ClockHeldUntil <= 0.0)
    {
        return false;
    }
    if (GetEngineTime() >= g_ClockHeldUntil && (g_ClockHeld.state != RENOWN_CLOCK_FINISHED || !IsRenownMissionOver()))
    {
        return false;
    }
    char popfile[PLATFORM_MAX_PATH];
    ReadRenownMvmPopfile(popfile, sizeof(popfile));
    return StrEqual(popfile, g_ClockHeldPopfile);
}

// Whether the run on the clock counts for this merc.
int GetRenownTimerStanding(int client, RenownTimerView view)
{
    if (view.state == RENOWN_CLOCK_SETUP && view.wave <= GetRenownTimerStartWave())
    {
        // The run to come, not the one before it. Whoever is on the team when
        // the first wave starts is in.
        return IsRenownSetupRunInvalid() ? RENOWN_STANDING_INVALID : RENOWN_STANDING_RANKED;
    }
    if (IsRenownRunInvalid())
    {
        return RENOWN_STANDING_INVALID;
    }
    if (!view.timed)
    {
        return RENOWN_STANDING_UNRANKED;
    }
    char steamId[32];
    int marker;
    bool fromStart = GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true) && g_TimerRoster.GetValue(steamId, marker);
    return fromStart ? RENOWN_STANDING_RANKED : RENOWN_STANDING_UNRANKED;
}

// The star times change with the squad: read twice a second at most, and
// once for a wave that ended.
void ReadRenownClockLimits(RenownTimerView view)
{
    int key = view.wave * 10 + view.state + 1;
    float now = GetEngineTime();
    bool live = view.state == RENOWN_CLOCK_RUNNING || view.state == RENOWN_CLOCK_SETUP;
    if (key == g_ClockLimitsFor && (!live || now - g_ClockLimitsAt < RENOWN_CLOCK_REST))
    {
        return;
    }
    g_ClockLimitsFor = key;
    g_ClockLimitsAt = now;
    g_ClockWaveKnown = ReadRenownWaveStarLimits(view.wave, view.state, g_ClockWaveLimits);
    g_ClockMissionKnown = ReadRenownMissionStarLimits(view.wave, view.state, g_ClockMissionLimits);
}

// The merc's lines of the side panel: the wave, a blank line, the mission.
void FormatRenownTimerSide(int client, RenownTimerView view, bool names, char[] buffer, int maxlen)
{
    ReadRenownClockLimits(view);
    bool counting = view.state == RENOWN_CLOCK_RUNNING;
    // A lost try is over: its wave starts again at 0:00.
    int lost = view.state == RENOWN_CLOCK_LOST ? view.waveMs : 0;
    char title[16], holder[MAX_NAME_LENGTH], mission[160];
    int record = GetRenownWaveRecord(view.wave, holder, sizeof(holder));
    if (!names)
    {
        holder[0] = '\0';
    }
    FitRenownTimerHolder(holder);
    FormatEx(title, sizeof(title), "Wave %d", view.wave);
    FormatRenownTimerBlock(title, RENOWN_STANDING_RANKED, g_ClockWaveKnown, g_ClockWaveLimits, GetRenownBestWave(client, view.wave), record, holder, view.waveMs - lost, counting, buffer, maxlen);

    record = GetRenownRunRecord(holder, sizeof(holder));
    if (!names)
    {
        holder[0] = '\0';
    }
    FitRenownTimerHolder(holder);
    FormatRenownTimerBlock("Mission", GetRenownTimerStanding(client, view), g_ClockMissionKnown, g_ClockMissionLimits, GetRenownBestRun(client), record, holder, view.runMs - lost, counting, mission, sizeof(mission));
    Format(buffer, maxlen, "%s \n%s", buffer, mission);
}

// ---- The clock -----------------------------------------------------------------

// Every frame (one_wave.inc): SourceMod timers are no finer than 0.1 s.
void TickRenownTimerPanel()
{
    float now = GetEngineTime();
    if (now < g_ClockNextDraw)
    {
        return;
    }
    if (g_TimerLive && GetRenownTimerLiveMs() > RENOWN_TIMER_MAX_RUN_MS)
    {
        VoidRenownTimer("the run went past 4 hours", true);
    }
    g_ClockNextDraw = now + RENOWN_CLOCK_REST;
    RenownTimerView view;
    if (!ReadRenownTimerView(view))
    {
        return;
    }
    if (view.state != RENOWN_CLOCK_RUNNING)
    {
        DrawRenownClock(view, now);
        return;
    }
    g_ClockNextDraw = now + g_CvarTimerRate.FloatValue;
    g_ClockProfiler.Start();
    DrawRenownClock(view, now);
    g_ClockProfiler.Stop();
    float cost = g_ClockProfiler.Time * 1000000.0;
    g_ClockDrawn++;
    g_ClockCost += cost;
    if (cost > g_ClockWorst)
    {
        g_ClockWorst = cost;
    }
}

void DrawRenownClock(RenownTimerView view, float now)
{
    char text[160], first[160];
    int sent = 0, firstClient = 0;
    // The end of a wave compares with the merc's own best.
    bool own = view.state == RENOWN_CLOCK_WON || view.state == RENOWN_CLOCK_FINISHED;
    if (!own)
    {
        FormatRenownTimerCenter(view, text, sizeof(text));
    }
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!g_TimerHudOn[client] || !IsRenownPlayer(client))
        {
            continue;
        }
        if (own)
        {
            view.waveBest = g_ClockWaveBest[client];
            view.runBest = g_ClockRunBest[client];
            FormatRenownTimerCenter(view, text, sizeof(text));
        }
        sent++;
        if (firstClient == 0)
        {
            firstClient = client;
            strcopy(first, sizeof(first), text);
        }
        if (now < g_ClockOtherHint[client] || (now - g_ClockSentAt[client] < RENOWN_CLOCK_AGAIN && StrEqual(text, g_ClockText[client])))
        {
            continue;
        }
        strcopy(g_ClockText[client], sizeof(g_ClockText[]), text);
        g_ClockSentAt[client] = now;
        g_ClockSending = true;
        PrintHintText(client, "%s", text);
        g_ClockSending = false;
        StopSound(client, SNDCHAN_STATIC, RENOWN_CLOCK_SOUND);
    }
    int what = view.wave * 10 + view.state + 1;
    if (firstClient != 0 && g_ClockLogged != what && (view.state != RENOWN_CLOCK_RUNNING || view.waveMs >= RENOWN_CLOCK_LOG_MS))
    {
        g_ClockLogged = what;
        LogRenownClock(view, firstClient, first, sizeof(first), sent);
    }
}

// A hint of the game or of another plugin gets its time in the box.
public Action OnRenownHintText(UserMsg id, BfRead message, const int[] players, int count, bool reliable, bool init)
{
    if (!g_ClockSending)
    {
        float until = GetEngineTime() + RENOWN_CLOCK_OTHER_HINT;
        for (int index = 0; index < count; index++)
        {
            g_ClockOtherHint[players[index]] = until;
        }
    }
    return Plugin_Continue;
}

// ---- Log lines -------------------------------------------------------------------

// The side panel as one line, without names; "off" for a merc without it.
void FormatRenownSideLog(int client, RenownTimerView view, char[] buffer, int maxlen)
{
    if (!IsRenownTimerSideOn(client))
    {
        strcopy(buffer, maxlen, "off");
        return;
    }
    FormatRenownTimerSide(client, view, false, buffer, maxlen);
    TrimString(buffer);
    ReplaceString(buffer, maxlen, "\n", " / ");
}

void LogRenownClock(RenownTimerView view, int client, char[] text, int maxlen, int sent)
{
    char map[PLATFORM_MAX_PATH], popfile[PLATFORM_MAX_PATH], side[320];
    GetCurrentMap(map, sizeof(map));
    ReadRenownMvmPopfile(popfile, sizeof(popfile));
    FormatRenownSideLog(client, view, side, sizeof(side));
    ReplaceString(text, maxlen, "\n", " / ");
    LogMessage("timer: wave %d of %s (%s), center \"%s\" to %d players, side \"%s\"", view.wave, map, popfile, text, sent, side);
}

// Once per lost star, from the first side panel that shows it.
void LogRenownTimerStars(int client, RenownTimerView view)
{
    if (view.state != RENOWN_CLOCK_RUNNING)
    {
        return;
    }
    int before = g_ClockStars;
    g_ClockStars = PackRenownTimerStars(g_ClockWaveKnown ? GetRenownTimerStars(view.waveMs, g_ClockWaveLimits) : 0, g_ClockMissionKnown ? GetRenownTimerStars(view.runMs, g_ClockMissionLimits) : 0);
    if (!IsRenownTimerStarLost(before, g_ClockStars))
    {
        return;
    }
    char side[320], time[24];
    FormatRenownSideLog(client, view, side, sizeof(side));
    FormatRenownRunTime(view.waveMs, time, sizeof(time));
    LogMessage("timer: a star less at %s of wave %d, side \"%s\"", time, view.wave, side);
}

void LogRenownClockCost(int wave)
{
    if (g_ClockDrawn > 0)
    {
        LogMessage("timer: wave %d, clock drawn %d times every %.2f s, %.0f us each, %.0f us at most", wave, g_ClockDrawn, g_CvarTimerRate.FloatValue, g_ClockCost / float(g_ClockDrawn), g_ClockWorst);
    }
    g_ClockDrawn = 0;
    g_ClockCost = 0.0;
    g_ClockWorst = 0.0;
}
