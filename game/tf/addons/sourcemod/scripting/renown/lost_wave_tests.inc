#if defined _RENOWN_LOST_WAVE_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_LOST_WAVE_TESTS_INCLUDED

// Unit tests of lost_wave.inc, of what a Gauntlet reports while a wave is
// settled, and of its invalid runs (timer_invalid.inc). Included from gauntlet_tests.inc.

public void RenownTest_LostWave()
{
    AssertTrue("a lost wave 5 of an Expedition is kept", RenownKeepsLostWave(true, true, true, false, 5));
    AssertTrue("a lost wave 2 is kept", RenownKeepsLostWave(true, true, true, false, 2));
    AssertFalse("wave 1 starts again by itself", RenownKeepsLostWave(true, true, true, false, 1));
    AssertFalse("no wave, nothing to keep", RenownKeepsLostWave(true, true, true, false, 0));
    AssertFalse("a won round is no lost wave", RenownKeepsLostWave(false, true, true, false, 5));
    AssertFalse("a Mission has TF2's own checkpoint", RenownKeepsLostWave(true, false, true, false, 5));
    AssertFalse("so has a run that is not endless", RenownKeepsLostWave(true, true, false, false, 5));
    AssertFalse("a run that is over goes nowhere", RenownKeepsLostWave(true, true, true, true, 5));
    AssertTrue("TF2 has the jump command", GetCommandFlags("tf_mvm_jump_to_wave") != INVALID_FCVAR_FLAGS);
    // Every jump of an endless run saves the upgrades first, a lost wave and
    // a Gauntlet wave whose robots never came alike.
    AssertTrue("a jump in endless MvM saves the upgrades first", RenownJumpLosesUpgrades(true, true));
    AssertFalse("TF2 saves them itself in a mission that ends", RenownJumpLosesUpgrades(true, false));
    AssertFalse("no MvM, no upgrades", RenownJumpLosesUpgrades(false, true));
    AssertFalse("no saving jump is left on", IsRenownLostWaveSaving());
}

// The credit of a wave is reported while the squad's depth is still the one
// before it (#695).
public void RenownTest_GauntletReportDepth()
{
    AssertEq("during a wave: the waves cleared", RenownGauntletReportDepth(6, false, true), 6);
    AssertEq("a wave being settled counts", RenownGauntletReportDepth(6, true, true), 7);
    AssertEq("once cleared the depth has it", RenownGauntletReportDepth(7, true, false), 7);
    AssertEq("the first wave being settled", RenownGauntletReportDepth(0, true, true), 1);
}

// A Gauntlet has no timer, but a cheat marks its run too (#694).
public void RenownTest_GauntletInvalid()
{
    RenownMode savedMode = g_Mode;
    bool savedLive = g_TimerLive, savedLocked = g_GauntletLocked;
    int savedDepth = g_GauntletDepth;
    char savedObjective[16];
    g_CvarObjective.GetString(savedObjective, sizeof(savedObjective));
    char savedInvalid[RENOWN_INVALID_REASON_LENGTH], savedSetup[RENOWN_INVALID_REASON_LENGTH];
    strcopy(savedInvalid, sizeof(savedInvalid), g_TimerInvalid);
    strcopy(savedSetup, sizeof(savedSetup), g_TimerSetupInvalid);
    int savedWave = g_TimerInvalidWave;
    bool savedOn = g_CvarTimer.BoolValue;
    g_CvarTimer.BoolValue = true;
    g_Mode = Mode_Expedition;
    g_CvarObjective.SetString("gauntlet");
    g_TimerLive = false;
    AssertTrue("the test run is a Gauntlet", IsRenownGauntletRun());

    ClearRenownRunInvalid();
    g_GauntletLocked = true;
    g_GauntletDepth = 6;
    MarkRenownRunInvalid("god", "test");
    MarkRenownRunInvalid("cash", "test");
    AssertStrEq("a cheat marks the Gauntlet run", g_TimerInvalid, "god");
    AssertEq("with the wave it happened in", g_TimerInvalidWave, 7);
    AssertStrEq("the next run is not marked", g_TimerSetupInvalid, "");

    // In the setup, before the squad is locked.
    ClearRenownRunInvalid();
    g_GauntletLocked = false;
    if (!IsRenownMvmWaveRunning())
    {
        MarkRenownRunInvalid("cash", "test");
        AssertFalse("no run yet", IsRenownRunInvalid());
        TakeRenownGauntletInvalid();
        AssertStrEq("the setup's mark goes to the run that starts", g_TimerInvalid, "cash");
        g_GauntletLocked = true;
        OnRenownTimerWaveStarted(GetRenownTimerStartWave());
        AssertStrEq("the timer leaves it alone", g_TimerInvalid, "cash");
    }

    // A plain Expedition has no board to keep clean.
    ClearRenownRunInvalid();
    g_CvarObjective.SetString("none");
    g_GauntletLocked = true;
    MarkRenownRunInvalid("god", "test");
    AssertFalse("an Expedition is not marked", IsRenownRunInvalid());

    ClearRenownRunInvalid();
    g_Mode = savedMode;
    g_CvarObjective.SetString(savedObjective);
    g_TimerLive = savedLive;
    g_GauntletLocked = savedLocked;
    g_GauntletDepth = savedDepth;
    g_CvarTimer.BoolValue = savedOn;
    strcopy(g_TimerInvalid, sizeof(g_TimerInvalid), savedInvalid);
    strcopy(g_TimerSetupInvalid, sizeof(g_TimerSetupInvalid), savedSetup);
    g_TimerInvalidWave = savedWave;
}
