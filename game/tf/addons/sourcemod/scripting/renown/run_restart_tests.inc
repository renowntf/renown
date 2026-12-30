#if defined _RENOWN_RUN_RESTART_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_RUN_RESTART_TESTS_INCLUDED

// A mission started over by a vote or a mission reset is a new run
// (RestartRenownRun in tiers.inc, renowntf/renown#489). Test build only,
// included and run from seat_hold_tests.inc.

public void RenownTest_RunRestart()
{
    // Which wave starts open a new run: the wave, the route's first wave and
    // the last wave that was cleared.
    AssertTrue("a vote after three waves is a new run", RenownWaveStartsNewRun(false, 1, 1, 3));
    AssertTrue("a vote after the first wave too", RenownWaveStartsNewRun(false, 1, 1, 1));
    AssertFalse("the first start is not", RenownWaveStartsNewRun(false, 1, 1, 0));
    AssertFalse("a lost first wave is not", RenownWaveStartsNewRun(false, 1, 1, 0));
    AssertFalse("the next wave is not", RenownWaveStartsNewRun(false, 2, 1, 1));
    AssertFalse("a lost later wave is not", RenownWaveStartsNewRun(false, 3, 1, 2));
    AssertFalse("a wave nobody can name is not", RenownWaveStartsNewRun(false, 0, 1, 3));
    AssertFalse("Blitz: its late first wave is not", RenownWaveStartsNewRun(false, 5, 5, 0));
    AssertFalse("Blitz: its second wave is not", RenownWaveStartsNewRun(false, 6, 5, 5));
    AssertTrue("Blitz: its first wave again is", RenownWaveStartsNewRun(false, 5, 5, 6));
    AssertFalse("an Expedition never is", RenownWaveStartsNewRun(true, 1, 1, 4));
    // A Gauntlet: whether it is one, TF2's wave and the waves cleared.
    AssertTrue("a Gauntlet back at wave 1 after 12 waves is", RenownGauntletStartsOver(true, 1, 12));
    AssertTrue("after one wave too", RenownGauntletStartsOver(true, 1, 1));
    AssertFalse("its first start is not, nor a lost first wave", RenownGauntletStartsOver(true, 1, 0));
    AssertFalse("its next wave is not", RenownGauntletStartsOver(true, 2, 1));
    AssertFalse("a lost later wave is not", RenownGauntletStartsOver(true, 13, 12));
    AssertFalse("a Gauntlet wave nobody can name is not", RenownGauntletStartsOver(true, 0, 12));
    AssertFalse("a plain Expedition is not", RenownGauntletStartsOver(false, 1, 12));

    // Everything a restart touches, put back at the end.
    char savedRunId[sizeof(g_RunId)], savedMatchId[sizeof(g_RenownMatchRunId)], savedBanner[sizeof(g_RenownBannerRunId)];
    strcopy(savedRunId, sizeof(savedRunId), g_RunId);
    strcopy(savedMatchId, sizeof(savedMatchId), g_RenownMatchRunId);
    strcopy(savedBanner, sizeof(savedBanner), g_RenownBannerRunId);
    char savedInvalid[RENOWN_INVALID_REASON_LENGTH];
    strcopy(savedInvalid, sizeof(savedInvalid), g_TimerInvalid);
    int savedInvalidWave = g_TimerInvalidWave;
    bool savedActive = g_RunActive, savedCompleted = g_RunCompleted, savedPending = g_RenownBannerPending;
    int savedBest = g_RunBestWave, savedStars = g_RunStars, savedDucks = g_RunDucks;
    float savedRunStart = g_RunStartedAt, savedWaveStart = g_WaveStartedAt, savedPlayed = g_RunPlayedSeconds;
    bool savedTimed = g_RunWaveTimed, savedWaveStarted = g_RunWaveStarted;
    int savedWaveStars[RENOWN_MAX_WAVE_RECORDS], savedPars[RENOWN_MAX_WAVE_RECORDS], savedSeconds[RENOWN_MAX_WAVE_RECORDS];
    for (int wave = 0; wave < RENOWN_MAX_WAVE_RECORDS; wave++)
    {
        savedWaveStars[wave] = g_WaveStars[wave];
        savedPars[wave] = g_WavePars[wave];
        savedSeconds[wave] = g_WaveClearSeconds[wave];
    }
    int savedSquadSum = g_WaveSquadSum, savedSquadSamples = g_WaveSquadSamples, savedEnemies = g_WaveEnemies;
    int savedSerial = g_LiveRunSerial, savedOutcome = g_LiveOutcome, savedCleared = g_LiveClearedWave;
    int savedLiveStarted = g_LiveStartedUnix, savedLivePlayed = g_LivePlayedSeconds;
    bool savedLiveWave = g_LiveWaveRunning, savedLiveRunning = g_LivePlayedRunning;

    // Three waves cleared, with a cheat in one. The run is not active here, so
    // no merc on the test server gets a row or a sync.
    strcopy(g_RunId, sizeof(g_RunId), "renown-test-restart-1");
    strcopy(g_RenownMatchRunId, sizeof(g_RenownMatchRunId), "renown-test-restart-1");
    strcopy(g_TimerInvalid, sizeof(g_TimerInvalid), "cheats");
    g_RenownBannerPending = false;
    g_RunActive = false;
    g_RunCompleted = true;
    g_RunBestWave = 3;
    g_RunStars = 4;
    g_WaveStars[2] = 5;
    g_RunPlayedSeconds = 300.0;
    g_LiveClearedWave = 3;
    char savedSack[RENOWN_HEAD_RUN_LENGTH];
    strcopy(savedSack, sizeof(savedSack), g_HeadSackRun[1]);
    strcopy(g_HeadSackRun[1], sizeof(g_HeadSackRun[]), "renown-test-restart-1");
    RestartRenownRun();
    bool sackKept = StrEqual(g_HeadSackRun[1], g_RunId);
    strcopy(g_HeadSackRun[1], sizeof(g_HeadSackRun[]), savedSack);
    bool newId = !StrEqual(g_RunId, "renown-test-restart-1") && StrContains(g_RunId, g_CurrentMap) == 0;
    bool sameMatch = StrEqual(g_RenownMatchRunId, "renown-test-restart-1");
    int best = g_RunBestWave, stars = g_RunStars, waveStars = g_WaveStars[2], played = GetRunDurationSeconds(), cleared = g_LiveClearedWave;
    bool completed = g_RunCompleted, invalid = IsRenownRunInvalid(), active = g_RunActive;
    // The wave that opened the run, reported twice, opens no other one.
    bool again = RenownWaveStartsNewRun(false, 1, 1, g_LiveClearedWave);

    // A Squad Banner that flies goes on in the new run, an old one does not.
    OnRenownDutyRunRestarted(true);
    bool bannerKept = StrEqual(g_RenownBannerRunId, g_RunId);
    OnRenownDutyRunRestarted(false);
    bool bannerGone = g_RenownBannerRunId[0] == '\0';

    strcopy(g_RunId, sizeof(g_RunId), savedRunId);
    strcopy(g_RenownMatchRunId, sizeof(g_RenownMatchRunId), savedMatchId);
    strcopy(g_RenownBannerRunId, sizeof(g_RenownBannerRunId), savedBanner);
    strcopy(g_TimerInvalid, sizeof(g_TimerInvalid), savedInvalid);
    g_TimerInvalidWave = savedInvalidWave;
    g_RunActive = savedActive;
    g_RunCompleted = savedCompleted;
    g_RenownBannerPending = savedPending;
    g_RunBestWave = savedBest;
    g_RunStars = savedStars;
    g_RunDucks = savedDucks;
    g_RunStartedAt = savedRunStart;
    g_WaveStartedAt = savedWaveStart;
    g_RunPlayedSeconds = savedPlayed;
    g_RunWaveTimed = savedTimed;
    g_RunWaveStarted = savedWaveStarted;
    for (int wave = 0; wave < RENOWN_MAX_WAVE_RECORDS; wave++)
    {
        g_WaveStars[wave] = savedWaveStars[wave];
        g_WavePars[wave] = savedPars[wave];
        g_WaveClearSeconds[wave] = savedSeconds[wave];
    }
    g_WaveSquadSum = savedSquadSum;
    g_WaveSquadSamples = savedSquadSamples;
    g_WaveEnemies = savedEnemies;
    g_LiveRunSerial = savedSerial;
    g_LiveOutcome = savedOutcome;
    g_LiveClearedWave = savedCleared;
    g_LiveStartedUnix = savedLiveStarted;
    g_LivePlayedSeconds = savedLivePlayed;
    g_LiveWaveRunning = savedLiveWave;
    g_LivePlayedRunning = savedLiveRunning;

    AssertTrue("the new run has its own id", newId);
    AssertTrue("the match keeps its id", sameMatch);
    AssertTrue("the robot heads go on in the new run", sackKept);
    AssertEq("no wave of the old run is kept", best, 0);
    AssertEq("no star of the old run is kept", stars, 0);
    AssertEq("no wave star of the old run is kept", waveStars, 0);
    AssertEq("no time of the old run is kept", played, 0);
    AssertEq("no cleared wave of the old run is kept", cleared, 0);
    AssertFalse("the new run is not won", completed);
    AssertFalse("a cheat in the old run is not in the new one", invalid);
    AssertFalse("the restart itself starts no wave", active);
    AssertFalse("the same wave start does not open a third run", again);
    AssertTrue("the Squad Banner goes on", bannerKept);
    AssertTrue("no banner, none in the new run", bannerGone);
}
