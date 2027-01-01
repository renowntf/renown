#if defined _RENOWN_TIMER_INVALID_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_TIMER_INVALID_TESTS_INCLUDED

// Runs with a cheat are saved as invalid (timer_invalid.inc,
// renowntf/renown#330): unit tests (RENOWN_TESTS builds only), called from
// RenownTest_TimerLoss. Included from timer.inc.

#if defined RENOWN_TESTS
void AssertRenownLogAction(const char[] message, const char[] expected)
{
    char reason[RENOWN_INVALID_REASON_LENGTH], what[64];
    if (!GetRenownLogActionReason(message, reason, sizeof(reason), what, sizeof(what)))
    {
        reason[0] = '\0';
    }
    AssertTrue(message, StrEqual(reason, expected));
}

void TestRenownInvalidLogActions()
{
    AssertRenownLogAction("\"Ada<2><[U:1:1]><>\" toggled noclip on \"Ada<2><[U:1:1]><>\"", "noclip");
    AssertRenownLogAction("\"Ada<2><[U:1:1]><>\" slayed \"Ben<3><[U:1:2]><>\"", "command");
    AssertRenownLogAction("\"Ada<2><[U:1:1]><>\" slapped \"Ben<3><[U:1:2]><>\" (damage \"5\")", "command");
    AssertRenownLogAction("\"Ada<2><[U:1:1]><>\" set gravity on \"Ben<3><[U:1:2]><>\" (gravity \"0.5\")", "command");
    AssertRenownLogAction("\"Console<0><Console><Console>\" changed cvar (cvar \"tf_mvm_respec_limit\") (value \"9\")", "command");
    AssertRenownLogAction("\"Ada<2><[U:1:1]><>\" console command (cmdline \"mp_forcewin 2\")", "command");
    // What does not change the fight, and names that read like a command.
    AssertRenownLogAction("\"Ada<2><[U:1:1]><>\" changed cvar (cvar \"renown_update_channel\") (value \"master\")", "");
    AssertRenownLogAction("\"Ada<2><[U:1:1]><>\" console command (cmdline \"say tf_ \")", "");
    AssertRenownLogAction("\"Ada<2><[U:1:1]><>\" kicked \"slayed<3><[U:1:2]><>\" (reason \"ignited\")", "");
    AssertRenownLogAction("\"Ada<2><[U:1:1]><>\" toggled beacon on \"Ben<3><[U:1:2]><>\"", "");
    AssertRenownLogAction("\"Ada<2><[U:1:1]><>\" changed map to \"mvm_decoy\"", "");
    // The log lines of Renown's own staff commands. A summoned boss marks the
    // run in its command (bosses_book.inc), not through its log line.
    static const char staff[][] =
    {
        "started a Renown run",
        "saved and synced all players",
        "reloaded the contracts",
        "summoned the boss Horsemann",
        "opened the held crew slots",
        "started a raid",
        "called off the raid",
        "started an escort",
        "sent the Civilian off",
        "called off the escort",
        "started the side quest fort",
        "stopped the side quest",
        "started the story",
        "stopped the story"
    };
    char line[128];
    for (int index = 0; index < sizeof(staff); index++)
    {
        FormatEx(line, sizeof(line), "\"Ada<2><[U:1:1]><>\" %s", staff[index]);
        AssertRenownLogAction(line, "");
    }
}

void TestRenownInvalidCommands()
{
    int cash = FindRenownCheatCommand("sm_setcash");
    AssertTrue("the cash command is known", cash != -1 && StrEqual(g_RenownCheatCommands[cash][1], "cash"));
    AssertEq("a player's own command is no cheat", FindRenownCheatCommand("sm_wr"), -1);
    AssertTrue("a command with a target runs", RenownCheatCommandRuns("target", true, true, 1, 2, 1));
    AssertFalse("a command without rights does not run", RenownCheatCommandRuns("target", true, false, 1, 2, 1));
    AssertFalse("a command of no plugin does not run", RenownCheatCommandRuns("target", false, true, 1, 2, 1));
    AssertFalse("a command on nobody does nothing", RenownCheatCommandRuns("target", true, true, 1, 2, 0));
    AssertTrue("a command without a target is for whoever typed it", RenownCheatCommandRuns("target", true, true, 1, 0, 0));
    AssertFalse("the console has no body to use it on", RenownCheatCommandRuns("target", true, true, 0, 0, 0));
    AssertFalse("a cash command without an amount does nothing", RenownCheatCommandRuns("cash", true, true, 1, 0, 0));
    AssertTrue("a wave restart needs nothing", RenownCheatCommandRuns("restart", true, true, 1, 0, 0));
    AssertFalse("a wave restart without rights does not run", RenownCheatCommandRuns("restart", true, false, 1, 0, 0));
    AssertTrue("a boss command needs nothing", RenownCheatCommandRuns("bare", true, true, 0, 0, 0));
}

void ClearRenownRunInvalid()
{
    ClearRenownRunMark();
    ClearRenownSetupMark();
}

void TestRenownInvalidRuns()
{
    // Nothing happened: the run counts.
    ClearRenownRunInvalid();
    StartRenownTimerTestRun();
    AssertFalse("a normal run counts", IsRenownRunInvalid());

    // Each reason during a wave; the first one stays.
    static const char reasons[][] = { "cash", "god", "noclip", "teleport", "respawn", "spawned", "command", "speed", "cheats" };
    for (int index = 0; index < sizeof(reasons); index++)
    {
        ClearRenownRunInvalid();
        StartRenownTimerTestRun();
        RecordRenownTimerSplit();
        OnRenownTimerWaveStarted(2);
        MarkRenownRunInvalid(reasons[index], "test");
        MarkRenownRunInvalid("skipped", "test");
        AssertTrue(reasons[index], g_TimerLive && StrEqual(g_TimerInvalid, reasons[index]));
        AssertEq("the wave it happened in is kept", g_TimerInvalidWave, 2);
    }

    // A lost wave and its round restart keep the mark.
    LoseRenownTimerTestWave();
    AssertTrue("a lost wave keeps the run invalid", g_TimerLive && IsRenownRunInvalid());

    // A wave staff failed by command marks the run; a wave lost on its own, or
    // long after the command did nothing, does not.
    ClearRenownRunInvalid();
    StartRenownTimerTestRun();
    LoseRenownTimerTestWave();
    AssertFalse("a wave lost to the robots is no cheat", IsRenownRunInvalid());
    OnRenownTimerWaveStarted(1);
    g_TimerRestartAskedAt = GetGameTime() - RENOWN_TIMER_RESTART_SECONDS - 1.0;
    LoseRenownTimerTestWave();
    AssertFalse("a command that failed no wave is no cheat", IsRenownRunInvalid());
    OnRenownTimerWaveStarted(1);
    g_TimerRestartAskedAt = GetGameTime();
    LoseRenownTimerTestWave();
    AssertTrue("a wave staff failed marks the run", g_TimerLive && StrEqual(g_TimerInvalid, "command"));
    AssertEq("the wave staff failed is kept", g_TimerInvalidWave, 1);

    // Setup before wave 1, once with the run that starts and once with a
    // reset in between.
    ClearRenownRunInvalid();
    strcopy(g_TimerSetupInvalid, sizeof(g_TimerSetupInvalid), "cash");
    TakeRenownSetupInvalid();
    AssertTrue("setup before wave 1 counts", StrEqual(g_TimerInvalid, "cash"));
    AssertEq("setup before wave 1 is wave 0", g_TimerInvalidWave, 0);
    TakeRenownSetupInvalid();
    AssertFalse("the next run counts again", IsRenownRunInvalid());
    strcopy(g_TimerSetupInvalid, sizeof(g_TimerSetupInvalid), "cash");
    g_TimerLive = false;
    OnRenownTimerMissionReset();
    TakeRenownSetupInvalid();
    AssertFalse("a mission reset takes the setup back", IsRenownRunInvalid());

    // The panel in the setup before wave 1 shows the run to come, not the run
    // before it. Cheats that are on now mark every run.
    RenownTimerView view;
    view.state = RENOWN_CLOCK_SETUP;
    view.wave = GetRenownTimerStartWave();
    view.timed = true;
    bool clean = !RenownCheatsWereOn() && (g_CvarTimerTimescale == null || g_CvarTimerTimescale.FloatValue == 1.0);
    ClearRenownRunInvalid();
    StartRenownTimerTestRun();
    LoseRenownTimerTestWave();
    strcopy(g_TimerInvalid, sizeof(g_TimerInvalid), "cash");
    AssertEq("a lost first wave keeps the mark on the panel", GetRenownTimerStanding(0, view), RENOWN_STANDING_INVALID);
    g_TimerLive = false;
    AssertEq("the old run's mark is not on the next setup", GetRenownTimerStanding(0, view), clean ? RENOWN_STANDING_RANKED : RENOWN_STANDING_INVALID);
    ClearRenownRunMark();
    strcopy(g_TimerSetupInvalid, sizeof(g_TimerSetupInvalid), "cash");
    AssertEq("a cheat in the setup is on the panel at once", GetRenownTimerStanding(0, view), RENOWN_STANDING_INVALID);

    // Wave 1 is won and the mission jumps to wave 3.
    ClearRenownRunInvalid();
    StartRenownTimerTestRun();
    RecordRenownTimerSplit();
    int first = g_TimerSplits[0];
    OnRenownTimerWaveStarted(3);
    AssertTrue("a jump keeps the run and marks it", g_TimerLive && g_TimerWaveRunning && StrEqual(g_TimerInvalid, "skipped"));
    AssertEq("a skipped wave has its split", g_TimerSplitCount, 2);
    AssertEq("a skipped wave took no time", g_TimerSplits[1], first);

    // The map ends: the last sync of the run still says it is invalid
    // (renowntf/renown#485). The next run starts without the mark.
    strcopy(g_TimerSetupInvalid, sizeof(g_TimerSetupInvalid), "cash");
    OnRenownTimerMapEnd();
    AssertTrue("the map end keeps the run invalid", StrEqual(g_TimerInvalid, "skipped"));
    AssertStrEq("the map end drops the setup's mark", g_TimerSetupInvalid, "");
    ClearRenownRunMark();
    AssertFalse("a new run counts", IsRenownRunInvalid());
}

void TestRenownTimerInvalid()
{
    char savedInvalid[RENOWN_INVALID_REASON_LENGTH], savedSetup[RENOWN_INVALID_REASON_LENGTH];
    strcopy(savedInvalid, sizeof(savedInvalid), g_TimerInvalid);
    strcopy(savedSetup, sizeof(savedSetup), g_TimerSetupInvalid);
    int savedWave = g_TimerInvalidWave;
    bool savedOn = g_CvarTimer.BoolValue;
    g_CvarTimer.BoolValue = true;

    TestRenownInvalidLogActions();
    TestRenownInvalidCommands();
    TestRenownInvalidRuns();

    g_CvarTimer.BoolValue = savedOn;
    strcopy(g_TimerInvalid, sizeof(g_TimerInvalid), savedInvalid);
    strcopy(g_TimerSetupInvalid, sizeof(g_TimerSetupInvalid), savedSetup);
    g_TimerInvalidWave = savedWave;
}
#endif
