#if defined _RENOWN_EVENTS_WAVES_INCLUDED
    #endinput
#endif
#define _RENOWN_EVENTS_WAVES_INCLUDED

// Game events: waves starting, rolling and completing.
// Included from events.inc.

void EventMvmBeginWave(Event event)
{
    int waveIndex = event.GetInt("wave_index", -1);
    // Before anything reads the wave (one_wave.inc).
    SyncRenownHiddenWave(waveIndex);
    BeginRenownWave(waveIndex);
}

// TF2's endless MvM, which an Expedition runs, has no break after a cleared
// wave: the round keeps running, the next wave's robots come a few seconds
// later, and the game sends no "mvm_begin_wave" for it. Without this, Renown
// saw only the first wave of an Expedition start: no wave announcement, no
// extraction Teleporter, no boss, no Courier and no wave timer after it
// (found by the self-test). The next wave counts as started when its first
// robot or Tank is there.
void QueueRenownRollingWave()
{
    g_RollingWaveClearedAt = 0.0;
    if (g_Mode == Mode_Expedition && IsRenownMvmRuntime() && g_CvarMvmEndless != null && GetConVarBool(g_CvarMvmEndless))
    {
        g_RollingWaveClearedAt = GetGameTime();
    }
}

// A clear for a wave Renown never saw start (renowntf/renown#135). In a
// tank-free Expedition (exp_tanks.inc) a rolled wave that opens with only a
// Tank loses it the next frame, and TF2 ends that empty wave at once, before
// the rolling tick saw a robot. Counted, it gave a clear with no start and
// moved the wave count, the extraction and the Courier's turn on for a wave
// nobody played. The next robots start the next wave as before.
bool IsRenownUnplayedWaveClear(bool expedition, float rollingClearedAt)
{
    return expedition && rollingClearedAt > 0.0;
}

bool IsRenownUnplayedWaveClearNow()
{
    return IsRenownUnplayedWaveClear(g_Mode == Mode_Expedition, g_RollingWaveClearedAt);
}

void TickRenownRollingWave()
{
    if (g_RollingWaveClearedAt <= 0.0)
    {
        return;
    }
    if (g_Mode != Mode_Expedition || !g_RunActive || !IsRenownMvmRuntime())
    {
        g_RollingWaveClearedAt = 0.0;
        return;
    }
    // A Gauntlet holds the next wave while the mercs pick perks
    // (gauntlet_picks.inc): the wait starts once they are done.
    if (IsRenownGauntletHolding())
    {
        g_RollingWaveClearedAt = GetGameTime();
        return;
    }
    // A break after all: the game will send its own wave start.
    if (GameRules_GetRoundState() != RoundState_RoundRunning)
    {
        return;
    }
    float waited = GetGameTime() - g_RollingWaveClearedAt;
    if (waited < 2.0)
    {
        return;
    }
    bool enemies = FindEntityByClassname(-1, "tank_boss") != -1;
    for (int client = 1; client <= MaxClients && !enemies; client++)
    {
        enemies = IsClientInGame(client) && GetClientTeam(client) == RenownRobotTeam() && IsPlayerAlive(client);
    }
    if (!enemies && waited < 30.0)
    {
        return;
    }
    BeginRenownWave(-1);
    // The Courier and the run's objective listen to the game's event on
    // their own (escort.inc, run_objective.inc).
    if (IsRenownEscortWanted())
    {
        CreateTimer(RENOWN_ESCORT_START_DELAY, Timer_RenownEscortWaveBegin, _, TIMER_FLAG_NO_MAPCHANGE);
    }
    QueueRenownRunObjective();
}

// Whether the wave that starts opens a new run (renowntf/renown#489): the
// route's first wave, or one before it, begins again although it was cleared.
// A lost first wave was not, so its run goes on, and an Expedition never
// starts over (for a Gauntlet see below). `wave` is 0 when it is not known.
bool RenownWaveStartsNewRun(bool expedition, int wave, int firstWave, int clearedWave)
{
    return !expedition && wave >= 1 && wave <= firstWave && clearedWave >= wave;
}

// A Gauntlet whose squad has cleared waves starts at TF2's wave 1 again. A lost
// wave starts as itself (#693), so only a vote or a mission reset does that:
// the robots are the first wave's and the upgrades are gone. Its depth must
// not go on, or the easy waves would add to it on the board.
bool RenownGauntletStartsOver(bool gauntlet, int wave, int depth)
{
    return gauntlet && wave == 1 && depth > 0;
}

void BeginRenownWave(int eventWaveIndex)
{
    // The mission is over (mission_end.inc): a wave TF2 starts anyway opens
    // no run.
    if (IsRenownMissionOver())
    {
        RenownTrace("mission_over_wave_start", "wave_index=%d", eventWaveIndex);
        return;
    }
    // A workshop mission loaded without an order: paused before the wave pays
    // (player_mission_load.inc).
    CheckRenownLoadedMission();
    // Before anything of the new wave is set: the last run is saved first.
    if (RenownWaveStartsNewRun(g_Mode == Mode_Expedition, ReadRenownMvmCurrentWave(), GetRenownRouteFirstWave(), g_LiveClearedWave))
    {
        RestartRenownRun();
    }
    else if (RenownGauntletStartsOver(IsRenownGauntletRun(), ReadRenownMvmCurrentWave(), GetRenownGauntletDepth()))
    {
        // Every merc's row is saved and paid with the old depth first.
        RestartRenownRun();
        OnRenownGauntletRunStarted();
    }
    g_RollingWaveClearedAt = 0.0;
    g_RunActive = true;
    if (g_Mode == Mode_Expedition)
    {
        DisableExpeditionBombObjective();
        // Again a second later: the map's own wave-start outputs can turn
        // the bomb back on after this event.
        ScheduleExpeditionObjectiveDisable();
        // A normal map's stages (exp_doors.inc).
        OpenRenownStageDoors();
        // The robots get their markers from the wave's first second.
        g_NextPressureAt = 0.0;
    }
    RefreshRenownMvmContext();
    char configuredMission[RENOWN_MAX_RUN_MISSION];
    GetConVarString(g_CvarMissionId, configuredMission, sizeof(configuredMission));
    if (StrEqual(configuredMission, "auto", false) || configuredMission[0] == '\0')
    {
        ResolveRenownMission(g_CurrentMission, sizeof(g_CurrentMission));
        SanitizeRunIdentifier(g_CurrentMission, sizeof(g_CurrentMission));
    }
    // RefreshRenownMvmContext read the 1-based wave from the objective
    // resource. The event only has the 0-based wave_index, so it is the
    // fallback for when that resource is missing.
    if (ReadRenownMvmCurrentWave() < 1)
    {
        int waveIndex = eventWaveIndex;
        if (waveIndex >= 0)
        {
            g_Wave = waveIndex + 1;
        }
    }
    if (g_Wave < 1)
    {
        g_Wave = g_RunBestWave + 1;
    }
    if (g_Wave > g_RunBestWave)
    {
        g_RunBestWave = g_Wave;
    }
    // The mercs on RED now are the ones who can clear this wave.
    OpenRenownWaveCredit(g_Wave);
    // A Gauntlet's first wave makes its squad (gauntlet.inc). Before
    // the boss, which reads the Gauntlet's wave.
    OnRenownGauntletWaveStarted();
    // Before the run is reported, so the API knows the map and that the
    // mission had not started: orders on either count from here (sync.inc).
    if (!g_RunWaveStarted)
    {
        for (int client = 1; client <= MaxClients; client++)
        {
            SyncRenownRunStart(client);
        }
    }
    // A wave reported twice keeps the time it already had.
    EndRenownRunPlayWave();
    g_WaveStartedAt = GetGameTime();
    StartRenownRunPlayWave();
    OnRenownWaveParsWaveStarted();
    StartRenownWaveCounts();
    // An Expedition is one endless wave: only its first batch is news.
    if (!AnnounceRenownOneWaveStart())
    {
        PlayRenownWaveStartSound();
        char waveAnnouncement[128], progress[32];
        FormatRenownProgressLabel(progress, sizeof(progress), true);
        FormatEx(waveAnnouncement, sizeof(waveAnnouncement), "%s INCOMING%s%s", progress, IsRenownPlayerMissionMap() ? "" : "\nKills, credits and time are XP", RenownRareGradesActive() ? "\nWatch for charged robots" : "");
        ShowRenownAnnouncement(waveAnnouncement);
        AnnounceRenownPlaylistWave();
    }
    AnnounceRenownRobotScale();
    // After the wave announcements: an opening Teleporter is the news.
    OnRenownExtractionWaveStarted();
    OnRenownBossesWaveStarted();
    OnRenownLiveWaveStarted(g_Wave);
    // Starts the run timer when this is the route's first wave.
    OnRenownTimerWaveStarted(g_Wave);
    // Invasion, which has no run timer (invasion_wave_time.inc).
    StartRenownInvasionWaveTime(g_Wave);
    RenownTrace("wave_start", "wave=%d total=%d", g_Wave, GetRenownTotalWaves());
}

void EventMvmWaveComplete()
{
    if (IsRenownUnplayedWaveClearNow())
    {
        RenownTrace("wave_clear_unplayed", "after_wave=%d", g_Wave);
        // The contracts read this event too: nobody cleared this wave.
        ForgetRenownWaveCleared();
        return;
    }
    // Hardcore: everyone who went down this wave comes back now.
    ReleaseRenownHardcoreLock(true);
    RefreshRenownMvmContext();
    if (g_Wave < 1)
    {
        g_Wave = g_RunBestWave + 1;
    }
    if (g_Wave > g_RunBestWave)
    {
        g_RunBestWave = g_Wave;
    }
    // wavesCleared and the wave itself go only to the mercs on RED from the
    // wave's start to now (wave_credit.inc).
    SettleRenownGauntletWave(g_Wave);
    LogRenownRandomSpawns(g_Wave);
    EndRenownWaveCounts("cleared");
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownPlayer(client))
        {
            int mercWave = GetRenownMercWave(client);
            if (mercWave > g_Stats[client][Stat_BestWave])
            {
                g_Stats[client][Stat_BestWave] = mercWave;
            }
        }
    }
    int completedWave = g_Wave;
    int completedWaveStars = 0;
    // The run's clock stops until the next wave starts.
    EndRenownRunPlayWave();
    if (completedWave >= 1 && completedWave <= RENOWN_MAX_WAVE_RECORDS)
    {
        int waveDuration = RoundToFloor(GetGameTime() - g_WaveStartedAt);
        // Missions, Blitz and Elite Ops: against the wave's par, with the
        // star XP (wave_pars.inc). The wave's credit is settled above.
        completedWaveStars = RenownUsesStarTimes() ? SettleRenownWaveStars(completedWave, waveDuration) : CalculateWaveStars(waveDuration, true);
        g_WaveStars[completedWave - 1] = completedWaveStars;
    }
    // A wave with every star is a top wave for its mercs (mvm_stats.inc).
    CountRenownMvmWaveCleared(completedWaveStars);
    RenownTrace("wave_clear", "wave=%d stars=%d", completedWave, completedWaveStars);
    ReportRenownContractCost(completedWave);
    // The Gauntlet is one wave deeper and picks perks (gauntlet.inc).
    OnRenownGauntletWaveCleared();
    OnRenownExpeditionWaveCleared();
    QueueRenownRollingWave();
    OnRenownLiveWaveCleared(completedWave);
    // The split, before the run is closed on the last wave.
    OnRenownTimerWaveCleared();
    OnRenownBossesWaveCleared(completedWave);
    // An Expedition's batch clears quietly (one_wave.inc).
    bool quietClear = AnnounceRenownOneWaveCheckpoint();
    if (!quietClear && !(g_Mode == Mode_Rift && g_Wave >= GetRenownTotalWaves()))
    {
        PlayRenownWaveCompleteSound(false);
    }
    char waveClearAnnouncement[128];
    if (quietClear)
    {
        waveClearAnnouncement[0] = '\0';
    }
    else if (IsRenownGauntletRun())
    {
        FormatEx(waveClearAnnouncement, sizeof(waveClearAnnouncement), "WAVE %d CLEAR\nPick a perk: !perk", GetRenownGauntletDepth());
    }
    else if (IsRenownExpeditionMode())
    {
        FormatEx(waveClearAnnouncement, sizeof(waveClearAnnouncement), "WAVE %d CLEAR\nYour waves count for your session", completedWave);
    }
    else if (IsRenownPlayerMissionMap())
    {
        FormatEx(waveClearAnnouncement, sizeof(waveClearAnnouncement), "WAVE %d CLEAR\nNext wave is preparing", completedWave);
    }
    else
    {
        FormatEx(waveClearAnnouncement, sizeof(waveClearAnnouncement), "WAVE %d CLEAR\n%d star%s recorded\nNext wave is preparing", completedWave, completedWaveStars, completedWaveStars == 1 ? "" : "s");
    }
    if (waveClearAnnouncement[0] != '\0')
    {
        ShowRenownAnnouncement(waveClearAnnouncement);
    }
    if (g_Mode == Mode_Rift && g_Wave >= GetRenownTotalWaves())
    {
        FinishRenownRun(true);
        OnRenownPlaylistRunEnded();
    }
    else if (g_Mode == Mode_Expedition)
    {
        // After the wave-clear announcement: a called-in Teleporter is the news.
        OnRenownExtractionWaveCleared(completedWave);
        QueueRenownAutoReadyAll();
        StartNextRenownWave();
    }
}
