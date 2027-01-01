#if defined _RENOWN_RUN_CARRY_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_RUN_CARRY_TESTS_INCLUDED

// Unit tests of what a merc carries through a run: the haul and an open
// Teleporter through a lost wave (#465), the boss damage of a slot (#467), and a playlist answer that
// comes too late for the run (#515), and whose run a sync reports (#517).
// Included from tests.inc.

// One stand-in merc for the three suites that need one: a kicked stand-in
// stays for the rest of the run and takes a slot.
int g_RenownCarryTestMerc;

int GetRenownCarryTestMerc()
{
    if (g_RenownCarryTestMerc < 1)
    {
        g_RenownCarryTestMerc = CreateRenownExpTestMerc("Carry");
    }
    return g_RenownCarryTestMerc;
}

// Last in tests.inc: the suites before it count the mercs on RED.
void RunRenownRunCarryTests()
{
    RunRenownTestSuite("a lost wave keeps the haul", RenownTest_HaulWaveLost);
    RunRenownTestSuite("a lost wave closes the Teleporter", RenownTest_ExtractionWaveLost);
    RunRenownTestSuite("no session, no run in the sync", RenownTest_RunToReport);
    RunRenownTestSuite("a run everybody left ends", RenownTest_RunAbandoned);
    RunRenownTestSuite("boss damage leaves with its merc", RenownTest_BossDamageSlot);
    KickRenownExpTestMerc(g_RenownCarryTestMerc);
    g_RenownCarryTestMerc = 0;
    RunRenownTestSuite("a late playlist answer", RenownTest_PlaylistAnswerLate);
    // Defined in objective_retry_tests.inc.
    RunRenownObjectiveRetryTests();
    // Defined in nav_network_tests.inc: where a robot can be put (#462).
    RunRenownTestSuite("robot walk network", RenownTest_RobotNavNetwork);
    // Defined in no_respawn_leavers_tests.inc (#463, #464).
    RunRenownLeaverTests();
}

public void RenownTest_HaulWaveLost()
{
    int merc = GetRenownCarryTestMerc();
    AssertTrue("a stand-in merc joined", merc > 0);
    if (merc < 1)
    {
        return;
    }
    int userId = GetClientUserId(merc);
    float savedGrave[3];
    savedGrave = g_GraveOrigins[merc];
    // Far from any spawn point, so standing up is no revive.
    g_GraveOrigins[merc] = view_as<float>({30000.0, 30000.0, 0.0});
    g_HaulRevivedTick[merc] = 0;

    g_Haul[merc] = 100;
    g_HaulDowned[merc] = true;
    Frame_SettleRenownHaul(userId);
    int respawned = g_Haul[merc];

    // The robots take the wave, and the restart spawns the merc.
    g_Haul[merc] = 100;
    g_HaulDowned[merc] = true;
    bool kept = RenownWaveLossKeepsRun(Mode_Expedition);
    bool downed = g_HaulDowned[merc];
    Frame_SettleRenownHaul(userId);
    int afterLoss = g_Haul[merc];

    ResetRenownHaul(merc);
    g_GraveOrigins[merc] = savedGrave;

    AssertEq("a respawn without a revive costs its share", respawned, 100 - 100 * RENOWN_HAUL_DEATH_LOSS_PERCENT / 100);
    AssertTrue("the lost wave went through the event handler", kept);
    AssertFalse("nobody is down for the haul after a lost wave", downed);
    AssertEq("the restart leaves the haul as it was", afterLoss, 100);
}

public void RenownTest_ExtractionWaveLost()
{
    bool savedOpen = g_ExtractionOpen, savedPending = g_ExtractionPending;
    g_ExtractionOpen = false;
    g_ExtractionPending = false;
    OnRenownHaulWaveLost();
    bool none = g_ExtractionPending;
    g_ExtractionOpen = true;
    OnRenownHaulWaveLost();
    bool open = g_ExtractionOpen, pending = g_ExtractionPending;
    g_ExtractionOpen = savedOpen;
    g_ExtractionPending = savedPending;

    AssertFalse("without a Teleporter none is called in", none);
    AssertFalse("nobody banks in the quiet after a lost wave", open);
    AssertTrue("the Teleporter opens again with the wave", pending);
}

public void RenownTest_RunToReport()
{
    int merc = GetRenownCarryTestMerc();
    AssertTrue("a stand-in merc joined", merc > 0);
    if (merc < 1)
    {
        return;
    }
    RenownMode savedMode = g_Mode;
    ClearRenownSession(merc);
    g_Mode = Mode_Rift;
    bool mission = HasRenownRunToReport(merc);
    g_Mode = Mode_Expedition;
    bool without = HasRenownRunToReport(merc);
    g_ExpSessionUserId[merc] = GetClientUserId(merc);
    bool playing = HasRenownRunToReport(merc);
    ClearRenownSession(merc);
    bool over = HasRenownRunToReport(merc);
    g_Mode = savedMode;
    AssertTrue("a Mission reports the squad's run", mission);
    AssertFalse("an Expedition reports none before the merc plays", without);
    AssertTrue("it reports the session of a merc who plays", playing);
    AssertFalse("and none after the session is closed", over);
}

public void RenownTest_BossDamageSlot()
{
    int merc = GetRenownCarryTestMerc();
    AssertTrue("a stand-in merc joined", merc > 0);
    if (merc < 1)
    {
        return;
    }
    int saved = g_BossDamage[merc];
    g_BossDamage[merc] = 500;
    OnRenownRobotClientDisconnect(merc);
    int left = g_BossDamage[merc];
    g_BossDamage[merc] = saved;
    AssertEq("the next merc in the slot has hit nothing", left, 0);
}

public void RenownTest_RunAbandoned()
{
    float savedSince = g_AbandonedRunSince;
    int savedSerial = g_AbandonedRunSerial;
    g_AbandonedRunSince = 0.0;
    bool first = IsRenownRunAbandoned(true, 1000.0);
    bool early = IsRenownRunAbandoned(true, 1000.0 + RENOWN_ABANDONED_RUN_SECONDS - 1.0);
    bool due = IsRenownRunAbandoned(true, 1000.0 + RENOWN_ABANDONED_RUN_SECONDS);
    bool back = IsRenownRunAbandoned(false, 1200.0);
    bool again = IsRenownRunAbandoned(true, 1210.0);
    bool after = IsRenownRunAbandoned(true, 1215.0);
    // The time of the map before does not count.
    g_AbandonedRunSerial = g_PlaylistSerial - 1;
    bool newMap = IsRenownRunAbandoned(true, 5000.0);
    g_AbandonedRunSince = savedSince;
    g_AbandonedRunSerial = savedSerial;

    AssertFalse("the last merc just left", first);
    AssertFalse("they may still come back", early);
    AssertTrue("nobody came back in time", due);
    AssertFalse("somebody is here", back);
    AssertFalse("they left again: the time starts over", again);
    AssertFalse("and runs from there", after);
    AssertFalse("nor does the last map's time count", newMap);
}

public void RenownTest_PlaylistAnswerLate()
{
    char savedRun[sizeof(g_RunId)], savedCreditRun[sizeof(g_WaveCreditRunId)];
    strcopy(savedRun, sizeof(savedRun), g_RunId);
    strcopy(savedCreditRun, sizeof(savedCreditRun), g_WaveCreditRunId);
    int savedWave = g_Wave, savedBest = g_RunBestWave, savedBegun = g_WaveCreditWave;

    // A run as the map start leaves it, after a run that got to wave 3.
    strcopy(g_WaveCreditRunId, sizeof(g_WaveCreditRunId), "renown-test-late-1");
    g_WaveCreditWave = 3;
    strcopy(g_RunId, sizeof(g_RunId), "renown-test-late-2");
    g_Wave = 0;
    g_RunBestWave = 0;
    StartNextRenownWave();
    bool empty = IsRenownPlaylistAnswerLate(0, false);
    bool joining = IsRenownPlaylistAnswerLate(4, false);
    bool running = IsRenownPlaylistAnswerLate(1, true);

    // The squad began wave 1 of it.
    strcopy(g_WaveCreditRunId, sizeof(g_WaveCreditRunId), g_RunId);
    g_WaveCreditWave = 1;
    bool between = IsRenownPlaylistAnswerLate(1, false);
    bool left = IsRenownPlaylistAnswerLate(0, false);

    strcopy(g_RunId, sizeof(g_RunId), savedRun);
    strcopy(g_WaveCreditRunId, sizeof(g_WaveCreditRunId), savedCreditRun);
    g_Wave = savedWave;
    g_RunBestWave = savedBest;
    g_WaveCreditWave = savedBegun;

    AssertFalse("an empty server takes any answer", empty);
    AssertFalse("mercs who came along to the new map take it", joining);
    AssertTrue("not while a wave runs", running);
    AssertTrue("nor between two waves", between);
    AssertFalse("a run everybody left takes it", left);
}

#include "renown/nav_network_tests.inc"
#include "renown/objective_retry_tests.inc"
