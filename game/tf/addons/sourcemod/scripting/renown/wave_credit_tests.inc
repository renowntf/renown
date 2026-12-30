#if defined _RENOWN_WAVE_CREDIT_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_WAVE_CREDIT_TESTS_INCLUDED

// Wave credit: unit tests (RENOWN_TESTS builds only).
// Included from wave_credit.inc.

#if defined RENOWN_TESTS
// ---------------------------------------------------------------- tests

int g_WaveCreditTestSlots[3];

// Three slots with no player in them, for stand-in mercs.
bool PickRenownWaveCreditTestSlots()
{
    int found = 0;
    for (int client = MaxClients; client >= 1 && found < sizeof(g_WaveCreditTestSlots); client--)
    {
        if (!IsClientConnected(client))
        {
            g_WaveCreditTestSlots[found++] = client;
        }
    }
    return found == sizeof(g_WaveCreditTestSlots);
}

void SetRenownWaveCreditTestRed(int client, bool onRed)
{
    g_WaveCreditTestOnRed[client] = onRed;
}

// A cleared wave, as the game sends it: the wave starts, then it is cleared.
void PlayRenownWaveCreditTestWave(int wave)
{
    if (wave > g_RunBestWave)
    {
        g_RunBestWave = wave;
    }
    OpenRenownWaveCredit(wave);
    SettleRenownWaveCredit(wave);
}

public void RenownTest_WaveCredit()
{
    // Everything the run had, put back at the end.
    char savedRunId[64];
    strcopy(savedRunId, sizeof(savedRunId), g_RunId);
    int savedStart = g_RunStartWave;
    int savedBest = g_RunBestWave;
    bool savedCompleted = g_RunCompleted;
    char savedCreditRun[64];
    strcopy(savedCreditRun, sizeof(savedCreditRun), g_WaveCreditRunId);
    int savedBits[MAXPLAYERS + 1][RENOWN_WAVE_CREDIT_WORDS];
    bool savedPresent[MAXPLAYERS + 1];
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        savedPresent[client] = g_WaveCreditPresent[client];
        for (int word = 0; word < RENOWN_WAVE_CREDIT_WORDS; word++)
        {
            savedBits[client][word] = g_WaveCreditBits[client][word];
        }
    }
    bool savedOpen = g_WaveCreditOpen;
    int savedWave = g_WaveCreditWave;
    StringMap savedAway = g_WaveCreditAway != null ? g_WaveCreditAway.Clone() : null;
    StringMap savedClassAway = g_WaveClassAway != null ? g_WaveClassAway.Clone() : null;
    int savedClasses[MAXPLAYERS + 1][RENOWN_MAX_WAVE_RECORDS];
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        for (int wave = 0; wave < RENOWN_MAX_WAVE_RECORDS; wave++)
        {
            savedClasses[client][wave] = g_WaveClass[client][wave];
        }
    }

    bool slots = PickRenownWaveCreditTestSlots();
    int early = g_WaveCreditTestSlots[0];
    int late = g_WaveCreditTestSlots[1];
    int other = g_WaveCreditTestSlots[2];
    g_WaveCreditTesting = true;
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        g_WaveCreditTestOnRed[client] = false;
        g_WaveClassTestClass[client] = 0;
    }

    // A 3-wave mission. `early` is on RED before wave 1; `late` joins in
    // the middle of wave 3.
    strcopy(g_RunId, sizeof(g_RunId), "renown-test-wave-credit-1");
    g_RunStartWave = 1;
    g_RunBestWave = 0;
    g_RunCompleted = false;
    SetRenownWaveCreditTestRed(early, true);
    g_WaveClassTestClass[early] = 3;
    PlayRenownWaveCreditTestWave(1);
    PlayRenownWaveCreditTestWave(2);
    g_RunBestWave = 3;
    OpenRenownWaveCredit(3);
    g_WaveClassTestClass[early] = 5;
    RenownWaveCreditClientJoined(late);
    SetRenownWaveCreditTestRed(late, true);
    SettleRenownWaveCredit(3);
    g_RunCompleted = true;
    bool earlyAll = RenownMercClearedWave(early, 1) && RenownMercClearedWave(early, 2) && RenownMercClearedWave(early, 3);
    bool earlyMission = RenownMercCompletedRun(early);
    bool earlyContract = RenownMercEarnsEventCredit(early, "mvm_mission_complete");
    bool earlyWaveContract = RenownMercEarnsEventCredit(early, "mvm_wave_complete");
    // An Expedition's next wave ends empty (events_waves.inc): its event pays
    // nobody for the wave before it, and that wave stays cleared.
    RenownMode savedMode = g_Mode;
    float savedRolling = g_RollingWaveClearedAt;
    g_Mode = Mode_Expedition;
    g_RollingWaveClearedAt = 12.5;
    EventMvmWaveComplete();
    g_Mode = savedMode;
    g_RollingWaveClearedAt = savedRolling;
    bool emptyWaveContract = RenownMercEarnsEventCredit(early, "mvm_wave_complete");
    bool emptyWaveKeeps = RenownMercClearedWave(early, 3) && RenownMercCompletedRun(early);
    // The same run with a cheat in it (renowntf/renown#485): the waves stay,
    // the mission is not finished.
    char savedInvalid[RENOWN_INVALID_REASON_LENGTH];
    strcopy(savedInvalid, sizeof(savedInvalid), g_TimerInvalid);
    strcopy(g_TimerInvalid, sizeof(g_TimerInvalid), "cheats");
    bool invalidMission = RenownMercCompletedRun(early);
    bool invalidContract = RenownMercEarnsEventCredit(early, "mvm_mission_complete");
    bool invalidWave = RenownMercClearedWave(early, 3);
    strcopy(g_TimerInvalid, sizeof(g_TimerInvalid), savedInvalid);
    bool lateWave3 = RenownMercClearedWave(late, 3);
    bool lateMission = RenownMercCompletedRun(late);
    bool lateContract = RenownMercEarnsEventCredit(late, "mvm_mission_complete");
    bool lateWaveContract = RenownMercEarnsEventCredit(late, "mvm_wave_complete");
    bool lateKills = RenownMercEarnsEventCredit(late, "player_death");
    // The mission complete event after the last clear credits nothing twice.
    int settledAgain = SettleRenownWaveCredit(3);
    bool classesPerWave = g_WaveClass[early][0] == 3 && g_WaveClass[early][1] == 3 && g_WaveClass[early][2] == 5;

    // Reconnect during wave 2: wave 1 comes back with the merc, wave 2 not.
    strcopy(g_RunId, sizeof(g_RunId), "renown-test-wave-credit-2");
    g_RunBestWave = 0;
    g_RunCompleted = false;
    SetRenownWaveCreditTestRed(late, false);
    SetRenownWaveCreditTestRed(early, true);
    g_WaveClassTestClass[early] = 7;
    g_WaveClassTestClass[other] = 2;
    // The new run id is picked up when the run is next read: from then on
    // nobody has a class for any wave of the last run.
    EnsureRenownWaveCreditRun();
    bool newRunNoClass = g_WaveClass[early][0] == 0 && g_WaveClass[early][2] == 0;
    PlayRenownWaveCreditTestWave(1);
    g_RunBestWave = 2;
    OpenRenownWaveCredit(2);
    RenownWaveCreditClientLeft(early, "76561190000000001");
    bool leftSlotNoClass = g_WaveClass[early][0] == 0;
    SetRenownWaveCreditTestRed(early, false);
    // Back in another slot, before the wave is cleared.
    RenownWaveCreditClientJoined(other);
    RestoreRenownWaveCredit(other, "76561190000000001");
    SetRenownWaveCreditTestRed(other, true);
    SettleRenownWaveCredit(2);
    PlayRenownWaveCreditTestWave(3);
    g_RunCompleted = true;
    bool reconnectWave1 = RenownMercClearedWave(other, 1);
    bool reconnectWave2 = RenownMercClearedWave(other, 2);
    bool reconnectWave3 = RenownMercClearedWave(other, 3);
    bool reconnectMission = RenownMercCompletedRun(other);
    bool reconnectOldSlot = RenownMercClearedWave(early, 1);
    bool reconnectClasses = g_WaveClass[other][0] == 7 && g_WaveClass[other][2] == 2;

    // Spectator during wave 2, back on RED before it ends: wave 2 is lost.
    strcopy(g_RunId, sizeof(g_RunId), "renown-test-wave-credit-3");
    g_RunBestWave = 0;
    g_RunCompleted = false;
    SetRenownWaveCreditTestRed(other, false);
    SetRenownWaveCreditTestRed(early, true);
    PlayRenownWaveCreditTestWave(1);
    g_RunBestWave = 2;
    OpenRenownWaveCredit(2);
    SetRenownWaveCreditTestRed(early, false);
    RenownWaveCreditLeftRed(early);
    SetRenownWaveCreditTestRed(early, true);
    SettleRenownWaveCredit(2);
    bool spectatorWave1 = RenownMercClearedWave(early, 1);
    bool spectatorWave2 = RenownMercClearedWave(early, 2);
    bool spectatorEarnsWave = RenownMercEarnsEventCredit(early, "mvm_wave_complete");

    // Wave 2 fails; `late` joins between the fail and the retry. The retry
    // counts from its own start, so both have wave 2, and `early` still has
    // the whole mission.
    strcopy(g_RunId, sizeof(g_RunId), "renown-test-wave-credit-4");
    g_RunBestWave = 0;
    g_RunCompleted = false;
    SetRenownWaveCreditTestRed(early, true);
    PlayRenownWaveCreditTestWave(1);
    g_RunBestWave = 2;
    OpenRenownWaveCredit(2);
    CloseRenownWaveCredit();
    bool failedCredited = SettleRenownWaveCredit(2) != 0;
    bool failedWave2 = RenownMercClearedWave(early, 2);
    RenownWaveCreditClientJoined(late);
    SetRenownWaveCreditTestRed(late, true);
    PlayRenownWaveCreditTestWave(2);
    PlayRenownWaveCreditTestWave(3);
    g_RunCompleted = true;
    bool retryEarly = RenownMercCompletedRun(early);
    bool retryLateWave2 = RenownMercClearedWave(late, 2);
    bool retryLateMission = RenownMercCompletedRun(late);

    // Blitz from wave 3 of 4: the route is waves 3 and 4.
    strcopy(g_RunId, sizeof(g_RunId), "renown-test-wave-credit-5");
    g_RunStartWave = 3;
    g_RunBestWave = 0;
    SetRenownWaveCreditTestRed(late, false);
    SetRenownWaveCreditTestRed(early, true);
    PlayRenownWaveCreditTestWave(3);
    PlayRenownWaveCreditTestWave(4);
    bool blitzMission = RenownMercCompletedRun(early);
    // The mission started over in the same run: the old clears of waves 2 on
    // do not carry into the new play.
    g_RunStartWave = 1;
    g_RunBestWave = 4;
    OpenRenownWaveCredit(1);
    bool restartForgets = !RenownMercClearedWave(early, 3) && !RenownMercClearedWave(early, 4);
    CloseRenownWaveCredit();

    // A new run starts every merc over.
    strcopy(g_RunId, sizeof(g_RunId), "renown-test-wave-credit-6");
    g_RunBestWave = 0;
    bool newRunEmpty = !RenownMercClearedWave(early, 1) && !RenownMercCompletedRun(early);

    // Wave 1 is reported started twice; `late` joins between the two. Only
    // `early` was there for all of it.
    strcopy(g_RunId, sizeof(g_RunId), "renown-test-wave-credit-7");
    g_RunStartWave = 1;
    g_RunBestWave = 1;
    SetRenownWaveCreditTestRed(early, true);
    SetRenownWaveCreditTestRed(late, false);
    OpenRenownWaveCredit(1);
    RenownWaveCreditClientJoined(late);
    SetRenownWaveCreditTestRed(late, true);
    OpenRenownWaveCredit(1);
    SettleRenownWaveCredit(1);
    bool twiceEarly = RenownMercClearedWave(early, 1);
    bool twiceLate = RenownMercClearedWave(late, 1);
    int twiceLateCount = g_WaveCreditLastLate;

    // Who gets a wave they were AFK in (wave_afk_tests.inc).
    CheckRenownWaveAfkCredit(early, late);

    // Put the run back.
    g_WaveCreditTesting = false;
    strcopy(g_RunId, sizeof(g_RunId), savedRunId);
    g_RunStartWave = savedStart;
    g_RunBestWave = savedBest;
    g_RunCompleted = savedCompleted;
    strcopy(g_WaveCreditRunId, sizeof(g_WaveCreditRunId), savedCreditRun);
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        g_WaveCreditPresent[client] = savedPresent[client];
        g_WaveCreditTestOnRed[client] = false;
        for (int word = 0; word < RENOWN_WAVE_CREDIT_WORDS; word++)
        {
            g_WaveCreditBits[client][word] = savedBits[client][word];
        }
    }
    g_WaveCreditOpen = savedOpen;
    g_WaveCreditWave = savedWave;
    if (savedAway != null)
    {
        delete g_WaveCreditAway;
        g_WaveCreditAway = savedAway;
    }
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        g_WaveClassTestClass[client] = 0;
        for (int wave = 0; wave < RENOWN_MAX_WAVE_RECORDS; wave++)
        {
            g_WaveClass[client][wave] = savedClasses[client][wave];
        }
    }
    if (savedClassAway != null)
    {
        delete g_WaveClassAway;
        g_WaveClassAway = savedClassAway;
    }

    AssertTrue("three free slots for stand-in mercs", slots);
    AssertTrue("joined before wave 1: every wave", earlyAll);
    AssertTrue("joined before wave 1: the mission", earlyMission);
    AssertTrue("joined before wave 1: the mission contract", earlyContract);
    AssertTrue("joined before wave 1: the wave contract", earlyWaveContract);
    AssertFalse("an empty wave after it: no second wave contract", emptyWaveContract);
    AssertTrue("an empty wave after it: the clear stays", emptyWaveKeeps);
    AssertFalse("a run with a cheat: no mission", invalidMission);
    AssertFalse("a run with a cheat: no mission contract", invalidContract);
    AssertTrue("a run with a cheat: the waves stay", invalidWave);
    AssertFalse("joined mid wave 3: no wave 3", lateWave3);
    AssertFalse("joined mid wave 3: no mission", lateMission);
    AssertFalse("joined mid wave 3: no mission contract", lateContract);
    AssertFalse("joined mid wave 3: no wave 3 contract", lateWaveContract);
    AssertTrue("joined mid wave 3: kills still count", lateKills);
    AssertEq("a wave is credited once", settledAgain, 0);
    AssertTrue("each wave keeps the class it was cleared as", classesPerWave);
    AssertTrue("a new run has no wave classes", newRunNoClass);
    AssertTrue("a merc who left leaves no classes in the slot", leftSlotNoClass);
    AssertTrue("reconnect: wave classes come back with the merc", reconnectClasses);
    AssertTrue("reconnect: wave 1 comes back", reconnectWave1);
    AssertFalse("reconnect during wave 2: wave 2 is lost", reconnectWave2);
    AssertTrue("reconnect: wave 3 counts", reconnectWave3);
    AssertFalse("reconnect during a wave: no mission", reconnectMission);
    AssertFalse("reconnect: the old slot keeps nothing", reconnectOldSlot);
    AssertTrue("spectator: wave 1 kept", spectatorWave1);
    AssertFalse("spectator during wave 2: wave 2 is lost", spectatorWave2);
    AssertFalse("spectator during wave 2: no wave 2 contract", spectatorEarnsWave);
    AssertFalse("a failed wave credits nobody", failedCredited);
    AssertFalse("a failed wave is not cleared", failedWave2);
    AssertTrue("a retried wave counts: the mission is complete", retryEarly);
    AssertTrue("joined before the retry: the retried wave counts", retryLateWave2);
    AssertFalse("joined before the retry: no wave 1, no mission", retryLateMission);
    AssertTrue("Blitz: the route's waves are the mission", blitzMission);
    AssertTrue("a wave played again forgets the old clears from it on", restartForgets);
    AssertTrue("a new run starts over", newRunEmpty);
    AssertTrue("wave start reported twice: there from the first start, credited", twiceEarly);
    AssertFalse("wave start reported twice: joined in between, no credit", twiceLate);
    AssertEq("wave start reported twice: the joiner is counted as mid-wave", twiceLateCount, 1);
}
#endif
