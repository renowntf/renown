#if defined _RENOWN_TIMER_LOSS_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_TIMER_LOSS_TESTS_INCLUDED

// Only won waves are on the run timer (timer_run.inc, renowntf/renown#326):
// unit tests (RENOWN_TESTS builds only). Included from timer.inc.

#if defined RENOWN_TESTS
// Keeps the server busy for a moment, so the clock has something to count.
void SpendRenownTimerTestMs(float ms)
{
    float until = GetEngineTime() + ms / 1000.0;
    while (GetEngineTime() < until)
    {
        continue;
    }
}

// A run on its first wave, as TryStartRenownTimer leaves it.
void StartRenownTimerTestRun()
{
    g_TimerLive = true;
    g_TimerWaveRunning = true;
    g_TimerStartWave = 1;
    g_TimerRouteWaves = 3;
    g_TimerSplitCount = 0;
    g_TimerLostTries = 0;
    g_TimerLostAt = 0.0;
    g_TimerElapsedMs = 0;
    g_TimerCarryMs = 0.0;
    ResumeRenownTimerClock();
}

// A try of 300 ms that the robots win, with TF2's round restart after it.
void LoseRenownTimerTestWave()
{
    SpendRenownTimerTestMs(300.0);
    OnRenownTimerRoundWin(RenownRobotTeam());
    OnRenownTimerWaveFailed();
    OnRenownTimerMissionReset();
}

public void RenownTest_TimerLoss()
{
    bool savedLive = g_TimerLive, savedRunning = g_TimerWaveRunning;
    int savedStart = g_TimerStartWave, savedRoute = g_TimerRouteWaves, savedCount = g_TimerSplitCount;
    int savedLost = g_TimerLostTries, savedElapsed = g_TimerElapsedMs;
    float savedLostAt = g_TimerLostAt, savedCarry = g_TimerCarryMs, savedSampled = g_TimerSampledAt;
    int savedFirst = g_TimerSplits[0], savedSecond = g_TimerSplits[1];

    // Wave 1 is won, then wave 2 is lost twice and won.
    StartRenownTimerTestRun();
    OnRenownTimerRoundWin(RenownMercTeam());
    bool mercWin = g_TimerWaveRunning && g_TimerLostTries == 0;
    SpendRenownTimerTestMs(20.0);
    RecordRenownTimerSplit();
    int first = g_TimerSplits[0];
    OnRenownTimerWaveStarted(2);
    LoseRenownTimerTestWave();
    bool goesOn = g_TimerLive && !g_TimerWaveRunning && g_TimerLostTries == 1;
    int back = GetRenownTimerLiveMs();
    // A second report of the same loss counts once.
    OnRenownTimerRoundWin(RenownRobotTeam());
    int once = g_TimerLostTries;
    OnRenownTimerWaveStarted(2);
    bool again = g_TimerLive && g_TimerWaveRunning;
    LoseRenownTimerTestWave();
    int twice = g_TimerLostTries;
    OnRenownTimerWaveStarted(2);
    SpendRenownTimerTestMs(20.0);
    RecordRenownTimerSplit();
    int second = g_TimerSplits[1] - first;

    // Wave 1 is lost, then won: only the won try is on the clock.
    StartRenownTimerTestRun();
    LoseRenownTimerTestWave();
    bool firstLost = g_TimerLive && g_TimerLostTries == 1 && GetRenownTimerLiveMs() == 0;
    OnRenownTimerWaveStarted(1);
    SpendRenownTimerTestMs(20.0);
    RecordRenownTimerSplit();
    int firstWon = g_TimerSplits[0];
    bool firstCounts = g_TimerLive && g_TimerSplitCount == 1 && g_TimerLostTries == 1;

    // The mission is reset in the middle of a wave: no robot win, no run.
    StartRenownTimerTestRun();
    OnRenownTimerWaveFailed();
    Frame_RenownTimerReset(g_TimerSerial);
    bool resetInWave = !g_TimerLive;

    // Wave 1 is lost and the mission is reset a while later: a new run.
    StartRenownTimerTestRun();
    LoseRenownTimerTestWave();
    g_TimerLostAt = GetGameTime() - RENOWN_TIMER_LOSS_RESTART_SECONDS - 1.0;
    OnRenownTimerMissionReset();
    bool resetAfterLoss = !g_TimerLive;

    // Wave 2 is lost and the mission is reset: wave 1 is not the next wave.
    StartRenownTimerTestRun();
    RecordRenownTimerSplit();
    OnRenownTimerWaveStarted(2);
    LoseRenownTimerTestWave();
    OnRenownTimerWaveStarted(1);
    bool backToFirst = !g_TimerLive || (g_TimerSplitCount == 0 && g_TimerLostTries == 0);

    // Defined in timer_invalid_tests.inc: runs with a cheat.
    TestRenownTimerInvalid();
    // Defined in timer_panel_tests.inc: the texts on the screen.
    TestRenownTimerPanel();

    g_TimerLive = savedLive;
    g_TimerWaveRunning = savedRunning;
    g_TimerStartWave = savedStart;
    g_TimerRouteWaves = savedRoute;
    g_TimerSplitCount = savedCount;
    g_TimerLostTries = savedLost;
    g_TimerLostAt = savedLostAt;
    g_TimerElapsedMs = savedElapsed;
    g_TimerCarryMs = savedCarry;
    g_TimerSampledAt = savedSampled;
    g_TimerSplits[0] = savedFirst;
    g_TimerSplits[1] = savedSecond;
    ResetRenownTimerPanel();

    AssertTrue("the mercs' round win is no lost try", mercWin);
    AssertTrue("a lost wave does not stop the timed run", goesOn);
    AssertEq("a lost wave puts the clock back to the last split", back, first);
    AssertEq("the same loss reported twice is one lost try", once, 1);
    AssertTrue("the wave starts again on the clock", again);
    AssertEq("every lost try is counted", twice, 2);
    AssertTrue("a wave won after two lost tries counts its last try only", second >= 19 && second < 300);
    AssertTrue("a lost first wave leaves nothing on the clock", firstLost);
    AssertTrue("the first wave won after a loss counts its last try only", firstWon >= 19 && firstWon < 300);
    AssertTrue("the run keeps its lost try", firstCounts);
    AssertTrue("a reset during a wave stops the timed run", resetInWave);
    AssertTrue("a reset after a lost first wave stops the timed run", resetAfterLoss);
    AssertTrue("a reset after a lost second wave stops the timed run", backToFirst);
}
#endif
