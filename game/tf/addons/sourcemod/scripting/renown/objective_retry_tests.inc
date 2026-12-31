#if defined _RENOWN_OBJECTIVE_RETRY_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_OBJECTIVE_RETRY_TESTS_INCLUDED

// Unit tests of a run that starts over: the Civilian's and the Fort's clock,
// the Raid, the side quest and the Courier after a restart vote, and a
// playlist that changed while nobody was on. Also who a captured point counts
// for.
// Included from run_carry_tests.inc.

void RunRenownObjectiveRetryTests()
{
    RunRenownTestSuite("a restart vote stops the Civilian and the Fort", RenownTest_ObjectiveRetry);
    RunRenownTestSuite("a restart vote stops the Raid", RenownTest_RaidRetry);
    RunRenownTestSuite("a restart vote stops the side quest", RenownTest_SideQuestRetry);
    RunRenownTestSuite("a playlist that changed on an empty server", RenownTest_PlaylistMoved);
    RunRenownTestSuite("no objective without a wave", RenownTest_ObjectiveNeedsWave);
    RunRenownTestSuite("no Courier without a wave", RenownTest_CourierNeedsWave);
    RunRenownTestSuite("a captured point counts for its cappers", RenownTest_PointCappers);
}

public void RenownTest_ObjectiveRetry()
{
    RenownMode savedMode = g_Mode;
    char savedObjective[16];
    g_CvarObjective.GetString(savedObjective, sizeof(savedObjective));
    RenownObjective savedOff = g_RenownObjectiveOff;
    g_RenownObjectiveOff = RenownObjective_None;
    g_Mode = Mode_Expedition;

    g_CvarObjective.SetString("civilian");
    g_SqCivilianActive = true;
    bool civilianRetried = RetryRenownMissionOnWave(false);
    bool civilianOn = IsSideQuestCivilianActive();
    g_CvarObjective.SetString("fort");
    g_SqFortActive = true;
    bool fortRetried = RetryRenownMissionOnWave(false);
    bool fortOn = IsSideQuestFortActive();
    StopSideQuestCivilian();
    StopSideQuestFort();

    g_Mode = savedMode;
    g_RenownObjectiveOff = savedOff;
    g_CvarObjective.SetString(savedObjective);

    AssertTrue("a lost wave starts a Civilian mission again", civilianRetried);
    AssertFalse("its Engineers and their clock are gone", civilianOn);
    AssertTrue("a lost wave starts a Fort mission again", fortRetried);
    AssertFalse("the fort's clock is gone", fortOn);
}

public void RenownTest_RaidRetry()
{
    bool saved = g_RaidActive;
    // A vote while the robots attack, then one between two batches of them.
    g_RaidActive = true;
    bool kept = RenownWaveLossKeepsRun(Mode_Expedition, "raid");
    bool inWave = IsRenownRaidActive();
    g_RaidActive = true;
    RenownWaveLossKeepsRun(Mode_Expedition, "raid", 3, false);
    bool between = IsRenownRaidActive();
    g_RaidActive = saved;

    AssertTrue("the run goes on", kept);
    AssertFalse("a vote in the wave stops the raid and its clock", inWave);
    AssertFalse("a vote between two batches too", between);
}

public void RenownTest_SideQuestRetry()
{
    int savedKind = g_SqKind, savedOutcome = g_SqOutcome;
    float savedEndsAt = g_SqEndsAt, savedNextAt = g_SqNextAt;
    g_SqKind = SQ_KIND_DEFEND;
    g_SqEndsAt = GetGameTime() + 60.0;

    // The event alone: a restart vote sends no round end before it.
    bool sent = RenownMissionOverEventKeepsRunClosed("mvm_wave_failed");
    bool running = IsSideQuestRunning();
    int outcome = g_SqOutcome;

    g_SqKind = savedKind;
    g_SqOutcome = savedOutcome;
    g_SqEndsAt = savedEndsAt;
    g_SqNextAt = savedNextAt;

    AssertTrue("the game says the wave starts again", sent);
    AssertFalse("the side quest is gone", running);
    AssertEq("stopped, not won or failed", outcome, 0);
}

// A vote took the wave away before its objective started: the delayed start
// finds the setup.
public void RenownTest_ObjectiveNeedsWave()
{
    RenownMode savedMode = g_Mode;
    bool savedRun = g_RunActive, savedCivilian = g_SqCivilianActive;
    char savedObjective[16];
    g_CvarObjective.GetString(savedObjective, sizeof(savedObjective));
    RenownObjective savedOff = g_RenownObjectiveOff;
    g_RenownObjectiveOff = RenownObjective_None;
    g_Mode = Mode_Expedition;
    g_CvarObjective.SetString("civilian");
    g_SqCivilianActive = false;
    g_RunActive = true;
    bool started = false;
    if (IsRenownMvmRuntime())
    {
        RoundState savedRound = GameRules_GetRoundState();
        GameRules_SetProp("m_iRoundState", RoundState_BetweenRounds);
        Timer_RenownObjectiveWaveBegin(null);
        started = IsSideQuestCivilianActive();
        StopSideQuestCivilian();
        GameRules_SetProp("m_iRoundState", savedRound);
    }
    g_SqCivilianActive = savedCivilian;
    g_RunActive = savedRun;
    g_Mode = savedMode;
    g_RenownObjectiveOff = savedOff;
    g_CvarObjective.SetString(savedObjective);

    AssertFalse("the Civilian's clock does not start in the setup", started);
}

// The same for the Expedition's Courier: the setup counts no wave, so none
// sets off there.
public void RenownTest_CourierNeedsWave()
{
    if (!IsRenownMvmRuntime())
    {
        return;
    }
    RenownMode savedMode = g_Mode;
    bool savedRun = g_RunActive, savedEscort = g_CvarEscort.BoolValue, savedWaveRunning = g_EscortWaveRunning;
    char savedObjective[16], savedRunId[sizeof(g_EscortRunId)];
    g_CvarObjective.GetString(savedObjective, sizeof(savedObjective));
    strcopy(savedRunId, sizeof(savedRunId), g_EscortRunId);
    int savedSince = g_EscortWavesSince, savedCounted = g_EscortCountedWave;
    float savedCountedAt = g_EscortCountedAt;
    RoundState savedRound = GameRules_GetRoundState();

    g_Mode = Mode_Expedition;
    g_CvarObjective.SetString("none");
    g_CvarEscort.BoolValue = true;
    g_RunActive = true;
    strcopy(g_EscortRunId, sizeof(g_EscortRunId), g_RunId);
    g_EscortCountedWave = -1;
    // Far from due: this test brings no Courier in.
    g_EscortWavesSince = -100;
    GameRules_SetProp("m_iRoundState", RoundState_BetweenRounds);
    Timer_RenownEscortWaveBegin(null);
    int inSetup = g_EscortWavesSince;
    GameRules_SetProp("m_iRoundState", RoundState_RoundRunning);
    Timer_RenownEscortWaveBegin(null);
    int inWave = g_EscortWavesSince;

    GameRules_SetProp("m_iRoundState", savedRound);
    g_EscortWavesSince = savedSince;
    g_EscortCountedWave = savedCounted;
    g_EscortCountedAt = savedCountedAt;
    g_EscortWaveRunning = savedWaveRunning;
    strcopy(g_EscortRunId, sizeof(g_EscortRunId), savedRunId);
    g_RunActive = savedRun;
    g_CvarEscort.BoolValue = savedEscort;
    g_CvarObjective.SetString(savedObjective);
    g_Mode = savedMode;

    AssertEq("the setup counts no wave for the Courier", inSetup, -100);
    AssertEq("a running wave counts", inWave, -99);
}

public void RenownTest_PointCappers()
{
    // Stand-in mercs ("Renown Test Merc", tests.inc).
    int first = CreateFakeClient("Renown Test Merc Capper");
    int second = CreateFakeClient("Renown Test Merc Capper Two");
    int away = CreateFakeClient("Renown Test Merc Away");
    int gotFirst = -1, gotSecond = -1, gotAway = -1;
    Event event = CreateEvent("teamplay_point_captured", true);
    if (first > 0 && second > 0 && away > 0 && event != null)
    {
        g_Stats[first][Stat_Captures] = 0;
        g_Stats[second][Stat_Captures] = 0;
        g_Stats[away][Stat_Captures] = 0;
        // As TF2 sends it: one character for each capper.
        char cappers[3];
        cappers[0] = first;
        cappers[1] = second;
        event.SetString("cappers", cappers);
        HandleRenownGameEvent(event, "teamplay_point_captured");
        gotFirst = g_Stats[first][Stat_Captures];
        gotSecond = g_Stats[second][Stat_Captures];
        gotAway = g_Stats[away][Stat_Captures];
        g_Stats[first][Stat_Captures] = 0;
        g_Stats[second][Stat_Captures] = 0;
    }
    if (event != null)
    {
        event.Cancel();
    }
    if (first > 0) KickClient(first, "Renown test");
    if (second > 0) KickClient(second, "Renown test");
    if (away > 0) KickClient(away, "Renown test");

    AssertEq("a merc on the point gets the capture", gotFirst, 1);
    AssertEq("so does the second one", gotSecond, 1);
    AssertEq("a merc who was away does not", gotAway, 0);
}

public void RenownTest_PlaylistMoved()
{
    AssertTrue("the window has another mission on this map", IsRenownPlaylistMissionGone("mvm_decoy_advanced.pop", "mvm_decoy_advanced2.pop", "mvm_decoy_advanced.pop"));
    AssertFalse("the same mission stays", IsRenownPlaylistMissionGone("mvm_decoy_advanced.pop", "mvm_decoy_advanced.pop", "mvm_decoy_advanced.pop"));
    AssertFalse("an ordered mission that still loads stays", IsRenownPlaylistMissionGone("mvm_decoy_advanced2.pop", "mvm_decoy_advanced.pop", "mvm_decoy.pop"));
    AssertFalse("an answer without a mission changes nothing", IsRenownPlaylistMissionGone("mvm_decoy_advanced.pop", "", "mvm_decoy_advanced.pop"));

    RenownPlaylistSnapshot saved;
    saved = g_Playlist;
    int savedBits = g_RenownModifierBits;
    float savedXp = g_RenownPlaylistXpMultiplier;
    bool savedActive = g_PlaylistActive, savedOut = g_PlaylistOutOfWindow, savedExpiry = g_PlaylistExpiryChecked;
    int savedStart = g_RunStartWave;

    // Friday's answer, then the weekend's with Big Squad, on an empty server.
    RenownPlaylistSnapshot friday;
    friday.inWindow = true;
    friday.expedition = g_Mode == Mode_Expedition;
    friday.startWave = 1;
    friday.xpMultiplier = 1.0;
    g_Playlist = friday;
    g_PlaylistActive = true;
    SetRenownModifiers(0, 1.0);
    bool before = HasRenownPlaylistMoved(friday);
    RenownPlaylistSnapshot weekend;
    weekend = friday;
    weekend.modifierBits = 1 << view_as<int>(Modifier_BigSquad);
    weekend.askedModifierBits = weekend.modifierBits;
    bool moved = HasRenownPlaylistMoved(weekend);
    int humans = CountRenownPlaylistHumans();
    bool wave = IsRenownMvmWaveRunning();
    HandleRenownPlaylistRefresh(weekend);
    bool bigSquad = RenownModifierActive(Modifier_BigSquad);
    int mercs = LimitRenownPlaylistSquad(6);
    bool again = HasRenownPlaylistMoved(weekend);

    g_Playlist = saved;
    g_PlaylistActive = savedActive;
    g_PlaylistOutOfWindow = savedOut;
    g_PlaylistExpiryChecked = savedExpiry;
    g_RunStartWave = savedStart;
    SetRenownModifiers(savedBits, savedXp);
    ApplyMvMPlayerLimits();

    AssertFalse("the same answer changes nothing", before);
    AssertTrue("the weekend's modifier is a change", moved);
    AssertEq("nobody is on in this test", humans, 0);
    AssertFalse("and no wave runs", wave);
    AssertTrue("the empty server takes the modifier", bigSquad);
    AssertEq("and its ten seats", mercs, RENOWN_BIG_SQUAD);
    AssertFalse("once", again);
}
