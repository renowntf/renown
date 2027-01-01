#if defined _RENOWN_RUN_CLOCK_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_RUN_CLOCK_TESTS_INCLUDED

// The run clocks count waves in play only: unit tests (RENOWN_TESTS builds
// only). Included from timer.inc.

#if defined RENOWN_TESTS
public void RenownTest_RunClock()
{
    // The run time: what the run had, put back at the end.
    float savedRunStart = g_RunStartedAt;
    float savedWaveStart = g_WaveStartedAt;
    float savedPlayed = g_RunPlayedSeconds;
    bool savedTimed = g_RunWaveTimed;
    bool savedWaveStarted = g_RunWaveStarted;

    float now = GetGameTime();
    // Any start will do (the test server has only been up a few seconds).
    g_RunStartedAt = 0.5;
    ResetRenownRunPlayClock();
    bool setupLeftOut = GetRunDurationSeconds() == 0;
    // Setup alone is no played run (renowntf/renown#494).
    bool setupReported = IsRenownRunReported(0);
    bool sessionReported = IsRenownRunReported(1);
    // Wave 1 ran for 20 seconds, 80 seconds after the run began.
    g_WaveStartedAt = now - 20.0;
    StartRenownRunPlayWave();
    int inWave = GetRunDurationSeconds();
    // Its try lost, the run was still played; the clock is put back after.
    DropRenownRunPlayWave();
    bool lostReported = IsRenownRunReported(0);
    StartRenownRunPlayWave();
    EndRenownRunPlayWave();
    bool clearedReported = IsRenownRunReported(0);
    int cleared = GetRunDurationSeconds();
    // The break: the wave start stays where it was, the clock must not move.
    g_WaveStartedAt = now - 60.0;
    int inBreak = GetRunDurationSeconds();
    EndRenownRunPlayWave();
    int clearedTwice = GetRunDurationSeconds();
    // Wave 2, 5 seconds in.
    g_WaveStartedAt = now - 5.0;
    StartRenownRunPlayWave();
    int secondWave = GetRunDurationSeconds();
    // Wave 2 is lost: its try is off the clock, and the next one counts.
    DropRenownRunPlayWave();
    int lost = GetRunDurationSeconds();
    g_WaveStartedAt = now - 7.0;
    StartRenownRunPlayWave();
    EndRenownRunPlayWave();
    int wonAfterLoss = GetRunDurationSeconds();

    g_RunStartedAt = savedRunStart;
    g_WaveStartedAt = savedWaveStart;
    g_RunPlayedSeconds = savedPlayed;
    g_RunWaveTimed = savedTimed;
    g_RunWaveStarted = savedWaveStarted;

    // Each merc syncs once before they earn anything in a run (sync.inc).
    AssertTrue("run start sync: a merc who has not synced yet", RenownNeedsRunStartSync("", "mvm_decoy-2"));
    AssertTrue("run start sync: last synced in the run before", RenownNeedsRunStartSync("mvm_coaltown-1", "mvm_decoy-2"));
    AssertFalse("run start sync: once a run is enough", RenownNeedsRunStartSync("mvm_decoy-2", "mvm_decoy-2"));
    AssertFalse("run start sync: none without a run", RenownNeedsRunStartSync("", ""));

    AssertFalse("report: setup alone is no run", setupReported);
    AssertTrue("report: an Expedition merc's own waves are", sessionReported);
    AssertTrue("report: a lost first wave is a run", lostReported);
    AssertTrue("report: a cleared wave is a run", clearedReported);
    AssertTrue("run time: setup before wave 1 is left out", setupLeftOut);
    AssertTrue("run time: a running wave counts", inWave >= 19 && inWave <= 20);
    AssertTrue("run time: a cleared wave is kept", cleared >= 19 && cleared <= 20);
    AssertEq("run time: the break between waves is left out", inBreak, cleared);
    AssertEq("run time: a wave closed twice counts once", clearedTwice, cleared);
    AssertTrue("run time: the next wave adds on", secondWave >= cleared + 4 && secondWave <= cleared + 5);
    AssertEq("run time: a lost try is left out", lost, cleared);
    AssertTrue("run time: the try that won the wave counts", wonAfterLoss >= cleared + 6 && wonAfterLoss <= cleared + 7);

    // The records clock: what it had, put back at the end.
    bool savedRunning = g_TimerWaveRunning;
    int savedElapsed = g_TimerElapsedMs;
    float savedSampled = g_TimerSampledAt;

    g_TimerElapsedMs = 12345;
    g_TimerSampledAt = GetEngineTime() - 10.0;
    g_TimerWaveRunning = false;
    int held = GetRenownTimerLiveMs();
    g_TimerWaveRunning = true;
    int running = GetRenownTimerLiveMs();
    ResumeRenownTimerClock();
    int resumed = GetRenownTimerLiveMs();

    g_TimerWaveRunning = savedRunning;
    g_TimerElapsedMs = savedElapsed;
    g_TimerSampledAt = savedSampled;

    AssertEq("records clock: holds still between waves", held, 12345);
    AssertTrue("records clock: runs while a wave runs", running >= 12345 + 9900);
    AssertTrue("records clock: the break is dropped when the next wave starts", resumed >= 12345 && resumed < 12345 + 500);
}
#endif
