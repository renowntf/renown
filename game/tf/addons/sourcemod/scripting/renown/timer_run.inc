// Timed missions: the run lifecycle, from the first wave to the finish.
// Included from timer.inc.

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
