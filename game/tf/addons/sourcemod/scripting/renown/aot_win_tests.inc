#if defined _RENOWN_AOT_WIN_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_AOT_WIN_TESTS_INCLUDED

// A BLU win on an AOT Attack mission pays the BLU mercs (#268): unit test
// (test build only, run from tests.inc). Included from aot_side_tests.inc.
//
// AOT reports a win with TF2's own events, fired on the server only
// (aot/blu_attack.inc): mvm_wave_complete for a wave, and mvm_mission_complete
// after it for the last one. It then moves the mission on with a TF2 command
// that resets the round, and TF2 sends mvm_wave_failed for that. The test
// fires the same events through the plugin's real hooks.

void FireRenownAotWinEvent(const char[] name)
{
    Event event = CreateEvent(name, true);
    if (event != null)
    {
        event.Fire(true);
    }
}

public void RenownTest_AotAttackWin()
{
    char line[192];
    FormatRenownWaveCreditLine(line, sizeof(line), 3, 2, 1, view_as<int>(TFTeam_Blue));
    AssertTrue("the reward line names BLU", StrContains(line, "credited 2 BLU merc(s)") != -1);
    FormatRenownWaveCreditLine(line, sizeof(line), 3, 2, 1, view_as<int>(TFTeam_Red));
    AssertTrue("the reward line names RED", StrContains(line, "credited 2 RED merc(s)") != -1);

    char savedSide[RENOWN_AOT_SIDE_LENGTH], savedRunId[64];
    strcopy(savedSide, sizeof(savedSide), g_RenownAotSide);
    strcopy(savedRunId, sizeof(savedRunId), g_RunId);
    bool savedRuntime = g_RenownAotRuntime;
    RenownMode savedMode = g_Mode;
    RenownRotationStage savedStage = g_PlaylistRotationStage;
    int savedWave = g_Wave, savedTotal = g_TotalWaves, savedBest = g_RunBestWave, savedStart = g_RunStartWave;
    int savedStars = g_RunStars, savedDucks = g_RunDucks;
    char savedInvalid[RENOWN_INVALID_REASON_LENGTH];
    strcopy(savedInvalid, sizeof(savedInvalid), g_TimerInvalid);
    bool savedActive = g_RunActive, savedCompleted = g_RunCompleted, savedTimed = g_RunWaveTimed;
    float savedPlayed = g_RunPlayedSeconds, savedWaveStart = g_WaveStartedAt;
    bool savedLive = g_LiveWaveRunning;
    int savedOutcome = g_LiveOutcome, savedOutcomeAt = g_LiveOutcomeAt, savedCleared = g_LiveClearedWave;

    FreeRenownWeaponJobSlots();
    g_RenownAotRuntime = true;
    strcopy(g_RenownAotSide, sizeof(g_RenownAotSide), "attack");
    g_Mode = Mode_Aot;
    // The won mission must not change the test server's map.
    g_PlaylistRotationStage = Rotation_Scheduled;
    int blu = CreateRenownWeaponJobClient("Renown Test Merc Attack BLU", TFTeam_Blue, TFClass_Soldier);
    int red = CreateRenownWeaponJobClient("Renown Test Merc Attack RED", TFTeam_Red, TFClass_Soldier);
    bool made = blu > 0 && red > 0;
    bool bluPaid, redPaid, bluWaveContract, redWaveContract, runGoesOn, keptAfterReset, notLost;
    bool missionPaid, redMission, starsPaid, redStars, missionContract, runWon, wonAfterReset, defendPays;
    if (made)
    {
        g_StateLoaded[blu] = true;
        g_StateLoaded[red] = true;
        // The mission's last wave: the one the map is on, or 1 without one.
        int wave = ReadRenownMvmCurrentWave();
        if (wave < 1)
        {
            wave = 1;
        }
        int waveStars = g_WaveStars[wave - 1];
        strcopy(g_RunId, sizeof(g_RunId), "renown-test-aot-attack-win");
        g_Wave = wave;
        g_RunStartWave = wave;
        g_RunBestWave = wave;
        g_RunActive = true;
        g_RunCompleted = false;
        g_WaveStartedAt = GetGameTime();
        g_LiveWaveRunning = true;
        g_LiveOutcome = RENOWN_LIVE_OUTCOME_NONE;
        OpenRenownWaveCredit(wave);
        int bluWaves = g_Stats[blu][Stat_WavesCleared], redWaves = g_Stats[red][Stat_WavesCleared];
        int bluMissions = g_Stats[blu][Stat_MissionsCompleted], redMissions = g_Stats[red][Stat_MissionsCompleted];
        int bluStarsBefore = g_Stats[blu][Stat_DucksEarned], redStarsBefore = g_Stats[red][Stat_DucksEarned];

        // BLU takes the objective.
        FireRenownAotWinEvent("mvm_wave_complete");
        bluPaid = g_Stats[blu][Stat_WavesCleared] == bluWaves + 1 && RenownMercClearedWave(blu, wave);
        redPaid = g_Stats[red][Stat_WavesCleared] != redWaves || RenownMercClearedWave(red, wave);
        bluWaveContract = RenownMercEarnsEventCredit(blu, "mvm_wave_complete");
        redWaveContract = RenownMercEarnsEventCredit(red, "mvm_wave_complete");
        runGoesOn = g_RunActive;
        // TF2's reset as AOT moves the mission on: nothing was lost.
        FireRenownAotWinEvent("mvm_wave_failed");
        keptAfterReset = RenownMercClearedWave(blu, wave);
        notLost = g_RunActive && g_LiveOutcome != RENOWN_LIVE_OUTCOME_LOST;

        // The last wave's second event, then the reset after the victory. An
        // earlier suite's cheats must not cost the run its stars.
        g_TimerInvalid[0] = '\0';
        FireRenownAotWinEvent("mvm_mission_complete");
        missionContract = RenownMercEarnsEventCredit(blu, "mvm_mission_complete");
        missionPaid = g_Stats[blu][Stat_MissionsCompleted] == bluMissions + 1;
        redMission = g_Stats[red][Stat_MissionsCompleted] != redMissions || RenownMercCompletedRun(red);
        starsPaid = g_RunStars > 0 && g_Stats[blu][Stat_DucksEarned] == bluStarsBefore + g_RunStars;
        redStars = g_Stats[red][Stat_DucksEarned] != redStarsBefore;
        runWon = !g_RunActive && g_RunCompleted;
        FireRenownAotWinEvent("mvm_wave_failed");
        wonAfterReset = g_RunCompleted && g_LiveOutcome == RENOWN_LIVE_OUTCOME_WON && g_Stats[blu][Stat_WavesCleared] == bluWaves + 1;

        // The same merc on BLU of a Defend mission stands with the robots.
        strcopy(g_RenownAotSide, sizeof(g_RenownAotSide), "defend");
        defendPays = IsRenownWaveCreditMerc(blu);
        g_WaveStars[wave - 1] = waveStars;
    }

    KickRenownWeaponJobClient(blu);
    KickRenownWeaponJobClient(red);
    // No end screen and no rating for the made-up run.
    ResetRenownEndScreen();
    g_RatingRunId[0] = '\0';
    g_RatingOpenUntil = 0;
    strcopy(g_RenownAotSide, sizeof(g_RenownAotSide), savedSide);
    strcopy(g_RunId, sizeof(g_RunId), savedRunId);
    g_RenownAotRuntime = savedRuntime;
    g_Mode = savedMode;
    g_PlaylistRotationStage = savedStage;
    g_Wave = savedWave;
    g_TotalWaves = savedTotal;
    g_RunBestWave = savedBest;
    g_RunStartWave = savedStart;
    g_RunStars = savedStars;
    strcopy(g_TimerInvalid, sizeof(g_TimerInvalid), savedInvalid);
    g_RunDucks = savedDucks;
    g_RunActive = savedActive;
    g_RunCompleted = savedCompleted;
    g_RunWaveTimed = savedTimed;
    g_RunPlayedSeconds = savedPlayed;
    g_WaveStartedAt = savedWaveStart;
    g_LiveWaveRunning = savedLive;
    g_LiveOutcome = savedOutcome;
    g_LiveOutcomeAt = savedOutcomeAt;
    g_LiveClearedWave = savedCleared;

    AssertTrue("a stand-in merc on each team", made);
    AssertTrue("BLU's win pays the BLU merc the wave", bluPaid);
    AssertFalse("BLU's win pays nobody on RED", redPaid);
    AssertTrue("the BLU merc's wave contracts count", bluWaveContract);
    AssertFalse("a RED merc's wave contracts do not", redWaveContract);
    AssertTrue("the run goes on after a won wave", runGoesOn);
    AssertTrue("the reset after the win keeps the wave", keptAfterReset);
    AssertTrue("the reset after the win is no lost wave", notLost);
    AssertTrue("the last wave completes the mission for the BLU merc", missionPaid);
    AssertTrue("the BLU merc's mission contracts count", missionContract);
    AssertFalse("nobody on RED completed the mission", redMission);
    AssertTrue("the BLU merc earns the run's stars", starsPaid);
    AssertFalse("who did not complete it earns no stars", redStars);
    AssertTrue("the run ends as won", runWon);
    AssertTrue("the reset after the victory changes nothing", wonAfterReset);
    AssertFalse("on a Defend mission BLU earns nothing", defendPays);
}
