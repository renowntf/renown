// Timed missions: the run lifecycle, from the first wave to the finish.
// Included from timer.inc.

// ---- Run lifecycle ---------------------------------------------------------

void OnRenownTimerWaveStarted(int wave)
{
    StartRenownClockWave(wave);
    if (g_TimerLive)
    {
        int expected = g_TimerStartWave + g_TimerSplitCount;
        if (wave > expected && SkipRenownTimerWavesTo(wave))
        {
            expected = wave;
        }
        if (wave == expected)
        {
            // The next wave of the route, or the same wave reported twice.
            // The break before it is dropped: the clock goes on from here.
            if (!g_TimerWaveRunning)
            {
                if (g_TimerSplitCount == 0)
                {
                    StartRenownTimerFirstWaveAgain();
                }
                ResumeRenownTimerClock();
            }
            g_TimerWaveRunning = true;
            g_TimerSetupInvalid[0] = '\0';
            return;
        }
        VoidRenownTimer("the mission went back to an earlier wave", true);
    }
    // A Gauntlet has no timer, and its mark is its squad's (#694).
    if (IsRenownGauntletRun())
    {
        return;
    }
    int start = GetRenownTimerStartWave();
    // Past the first wave a run only starts when cheats jumped it there.
    if (wave != start && (wave < start || !RenownCheatsWereOn()))
    {
        return;
    }
    TakeRenownSetupInvalid();
    TryStartRenownTimer(start);
    if (g_TimerLive && wave > start && SkipRenownTimerWavesTo(wave))
    {
        ResumeRenownTimerClock();
        g_TimerWaveRunning = true;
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
    char steamIds[RENOWN_TIMER_MAX_SQUAD * 24];
    if (FillRenownTimerRoster(steamIds, sizeof(steamIds)) == 0)
    {
        return;
    }

    CheckRenownInvalidAtStart();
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
    g_TimerLostTries = 0;
    g_TimerLostAt = 0.0;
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

    char suffix[24];
    GetRenownTimerTrackSuffix(g_TimerTrack, suffix, sizeof(suffix));
    RenownChatAll("Timer started on {value}%s{reset}%s%s", g_TimerTitle, suffix, IsRenownRunInvalid() ? " (invalid)" : "");
#if defined _ripext_included_
    RequestRenownTimerCompare(steamIds);
#endif
}

// The mercs in RED now are the ones in from the start. Gives how many, and
// their Steam IDs for the compare endpoint, which takes at most 10.
int FillRenownTimerRoster(char[] steamIds, int maxlen)
{
    g_TimerRoster.Clear();
    char steamId[32];
    steamIds[0] = '\0';
    int mercs = 0;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsRenownTimerMerc(client) || !GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true))
        {
            continue;
        }
        g_TimerRoster.SetValue(steamId, 1);
        if (mercs < RENOWN_TIMER_MAX_SQUAD)
        {
            if (mercs > 0)
            {
                StrCat(steamIds, maxlen, ",");
            }
            StrCat(steamIds, maxlen, steamId);
        }
        mercs++;
    }
    return mercs;
}

// The first wave again after it was lost. Nothing is on the clock yet, so
// the squad of this try is the one that is in from the start.
void StartRenownTimerFirstWaveAgain()
{
    char steamIds[RENOWN_TIMER_MAX_SQUAD * 24];
    int mercs = FillRenownTimerRoster(steamIds, sizeof(steamIds));
#if defined _ripext_included_
    if (mercs > 0)
    {
        RequestRenownTimerCompare(steamIds);
    }
#else
    #pragma unused mercs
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
    if (announce && reason[0] != '\0')
    {
        RenownChatAll("{error}Timer stopped:{reset} %s", reason);
    }
}

// TF2 sends the robots' round win for a lost wave (the bomb went in, or
// run_outcome.inc lost it), and none when a mission is reset, voted or
// loaded again.
public void Event_RenownTimerRoundWin(Event event, const char[] name, bool dontBroadcast)
{
    OnRenownTimerRoundWin(event.GetInt("team"));
}

// A lost wave drops its try: the clock was last read at the last split, so it
// holds there until the wave starts again (ResumeRenownTimerClock).
void OnRenownTimerRoundWin(int team)
{
    if (!IsRenownMvmRuntime() || team != RenownRobotTeam())
    {
        return;
    }
    if (!g_TimerLive || !g_TimerWaveRunning)
    {
        EndRenownClockWave(false);
        return;
    }
    CheckRenownStaffRestart();
    int lostMs = GetRenownTimerLiveMs() - g_TimerElapsedMs;
    g_TimerWaveRunning = false;
    HoldRenownClock(RENOWN_CLOCK_LOST, g_TimerStartWave + g_TimerSplitCount, lostMs, g_TimerElapsedMs + lostMs, true);
    g_TimerLostTries++;
    g_TimerLostAt = GetGameTime();
    char time[24];
    FormatRenownRunTime(g_TimerElapsedMs, time, sizeof(time));
    LogMessage("timer: wave %d of %s lost, %d lost tries in this run, the clock is back to %s", g_TimerStartWave + g_TimerSplitCount, g_TimerMission, g_TimerLostTries, time);
    RenownChatAll("Lost try off the clock: back to {value}%s", time);
}

// From mvm_wave_failed while a wave ran. A lost wave stopped the clock above
// already; with the clock still running, the mission was reset, or somebody
// jumped to a later wave, which TF2 shows a frame later at the latest.
void OnRenownTimerWaveFailed()
{
    DropRenownClockWave();
    if (g_TimerLive && g_TimerWaveRunning)
    {
        g_TimerWaveRunning = false;
        RequestFrame(Frame_RenownTimerReset, g_TimerSerial);
    }
}

public void Frame_RenownTimerReset(any serial)
{
    if (serial == g_TimerSerial && !g_TimerWaveRunning && !IsRenownTimerJumpAhead())
    {
        VoidRenownTimer("the mission was reset", true);
    }
}

// From mvm_wave_failed with no wave running: the mission was reset, or this
// is TF2's round restart after the lost wave. A reset later on, with nothing
// won yet, starts a new run with no lost tries. With waves won, the reset
// goes back to wave 1, which ends this run (OnRenownTimerWaveStarted).
void OnRenownTimerMissionReset()
{
    DropRenownClockWave();
    g_TimerSetupInvalid[0] = '\0';
    if (g_TimerLive && !g_TimerWaveRunning && !IsRenownTimerJumpAhead() && g_TimerSplitCount == 0 && g_TimerLostTries > 0 && GetGameTime() - g_TimerLostAt > RENOWN_TIMER_LOSS_RESTART_SECONDS)
    {
        VoidRenownTimer("the mission was reset", true);
    }
}

void OnRenownTimerWaveCleared()
{
    if (!g_TimerLive || !g_TimerWaveRunning)
    {
        // Not timed, or the same clear reported by a second event.
        EndRenownClockWave(true);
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
    int split = SampleRenownTimerMs();
    int previous = g_TimerSplitCount > 0 ? g_TimerSplits[g_TimerSplitCount - 1] : 0;
    HoldRenownClock(RENOWN_CLOCK_WON, g_TimerStartWave + g_TimerSplitCount, split - previous, split, true);
    g_TimerSplits[g_TimerSplitCount++] = split;
    g_TimerWaveRunning = false;
}

// From FinishRenownRun. A won mission whose last clear was not seen yet (the
// mission complete event came first) gets its last split here.
void OnRenownTimerRunEnded(bool completed)
{
    if (!g_TimerLive)
    {
        if (completed)
        {
            FinishRenownClock();
        }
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
    // Skipped waves took no time.
    int shortest = IsRenownRunInvalid() ? 0 : RENOWN_TIMER_MIN_WAVE_MS;
    int previous = 0;
    for (int index = 0; index < g_TimerSplitCount; index++)
    {
        if (g_TimerSplits[index] - previous < shortest)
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
    bool anyPlayed = false;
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
            anyPlayed = anyPlayed || !IsRenownRunAfk(g_TimerFinishedClients[index]);
        }
    }
    if (!anyFromStart)
    {
        strcopy(reason, maxlen, "Nobody played the run from the start");
        return true;
    }
    if (!anyPlayed)
    {
        strcopy(reason, maxlen, "Everyone in from the start was AFK for most of the run");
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
            g_TimerFinishedClients[slot] = client;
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
    strcopy(g_TimerFinishedInvalid, sizeof(g_TimerFinishedInvalid), g_TimerInvalid);
    CollectRenownTimerSquad();

    char time[24], suffix[24], against[64];
    FormatRenownRunTime(duration, time, sizeof(time));
    GetRenownTimerTrackSuffix(g_TimerTrack, suffix, sizeof(suffix));
    int last = duration - (g_TimerSplitCount > 1 ? g_TimerSplits[g_TimerSplitCount - 2] : 0);
    HoldRenownClock(RENOWN_CLOCK_FINISHED, g_TimerStartWave + g_TimerSplitCount - 1, last, duration, true);
    against[0] = '\0';
    if (IsRenownRunInvalid())
    {
        strcopy(against, sizeof(against), " (invalid)");
    }
    else if (g_TimerCompareValid && g_TimerRecordMs > 0)
    {
        char delta[48];
        FormatRenownTimeDeltaChat(duration - g_TimerRecordMs, delta, sizeof(delta), true);
        FormatEx(against, sizeof(against), " (WR %s)", delta);
    }
    char lost[24];
    lost[0] = '\0';
    if (g_TimerLostTries > 0)
    {
        FormatEx(lost, sizeof(lost), ", %d lost %s", g_TimerLostTries, g_TimerLostTries == 1 ? "try" : "tries");
    }
    RenownChatAll("Cleared in {value}%s{reset}%s%s", time, against, lost);
    LogMessage("timer: mission %s (%s) cleared in %s, %d waves, %d lost tries, run %s", g_TimerMission, g_TimerTrack, time, g_TimerSplitCount, g_TimerLostTries, g_TimerRunId);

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
        RenownChatAll("{error}Time not saved:{reset} %s", reason);
        return;
    }
    if (!IsRenownTimerApiReady())
    {
        RenownChatAll("{error}Time not saved:{reset} no records on this server");
        return;
    }
    SubmitRenownTimedRun();
}
