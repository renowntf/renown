#if defined _RENOWN_OBJECTIVE_RETRY_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_OBJECTIVE_RETRY_TESTS_INCLUDED

// Unit tests of a run that starts over: the Civilian's and the Fort's clock,
// the Raid and the side quest after a restart vote, and a playlist that
// changed while nobody was on.
// Included from run_carry_tests.inc.

void RunRenownObjectiveRetryTests()
{
    RunRenownTestSuite("a restart vote stops the Civilian and the Fort", RenownTest_ObjectiveRetry);
    RunRenownTestSuite("a restart vote stops the Raid", RenownTest_RaidRetry);
    RunRenownTestSuite("a restart vote stops the side quest", RenownTest_SideQuestRetry);
    RunRenownTestSuite("a playlist that changed on an empty server", RenownTest_PlaylistMoved);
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
