#if defined _RENOWN_SESSION_TOTALS_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_SESSION_TOTALS_TESTS_INCLUDED

// The scoreboard of a merc's own session (renowntf/renown#914):
// session_totals.inc. Test build only, included from mvm_stats_tests.inc,
// which has the helpers for a merc's damage in the run.

#define RENOWN_SESSION_TEST_MERC "76561190000000001"

StringMap g_SessionTotalsSavedAway;
int g_SessionTotalsSavedAwaySerial;
int g_SessionTotalsSavedRunSerial;

// No kept totals of real mercs while a test runs.
void OpenRenownSessionTotalsTest()
{
    g_SessionTotalsSavedAway = g_RunTotalsAway;
    g_SessionTotalsSavedAwaySerial = g_RunTotalsSerial;
    g_SessionTotalsSavedRunSerial = g_LiveRunSerial;
    g_RunTotalsAway = null;
}

void CloseRenownSessionTotalsTest()
{
    delete g_RunTotalsAway;
    g_RunTotalsAway = g_SessionTotalsSavedAway;
    g_SessionTotalsSavedAway = null;
    g_RunTotalsSerial = g_SessionTotalsSavedAwaySerial;
    g_LiveRunSerial = g_SessionTotalsSavedRunSerial;
}

public void RenownTest_ExpeditionSessionTotals()
{
    int merc = CreateRenownExpTestMerc("Totals");
    AssertTrue("a stand-in merc joined", merc > 0);
    if (merc <= 0)
    {
        return;
    }
    RenownMode savedMode = g_Mode;
    bool savedRunActive = g_RunActive;
    // A failed check throws, so they wait until everything is put back.
    int got[8];
    OpenRenownSessionTotalsTest();
    g_Mode = Mode_Expedition;
    g_RunActive = true;

    // 400 damage and 2 robots between the merc's join and their session.
    SetRenownRunTotalsTestStats(merc, 1000);
    g_Stats[merc][Stat_RobotsKilled] = 5;
    EnsureRenownMvmRunBase(merc);
    EnsureRenownLiveBaseline(merc);
    SetRenownRunTotalsTestStats(merc, 1400);
    g_Stats[merc][Stat_RobotsKilled] = 7;
    BeginRenownSession(merc);
    bool started = HasRenownSession(merc);
    got[0] = GetRenownRunTotalsTestDamage(merc);
    SetRenownRunTotalsTestStats(merc, 1700);
    g_Stats[merc][Stat_RobotsKilled] = 10;
    got[1] = GetRenownRunTotalsTestDamage(merc);

#if defined _ripext_included_
    // The sync as the API gets it.
    g_ExpSessionWaves[merc] = 1;
    int syncRobots = -1, syncDamage = -1, syncTanks = -1;
    bool noCredit;
    JSONObject payload = new JSONObject();
    AddRenownRunSync(merc, payload, "soldier");
    if (payload.HasKey("run"))
    {
        JSONObject run = view_as<JSONObject>(payload.Get("run"));
        syncRobots = run.GetInt("robots");
        noCredit = !run.HasKey("wavesCompleted");
        if (run.HasKey("scoreboard"))
        {
            JSONObject scoreboard = view_as<JSONObject>(run.Get("scoreboard"));
            syncDamage = scoreboard.GetInt("damage");
            syncTanks = scoreboard.GetInt("tankDamage");
            delete scoreboard;
        }
        delete run;
    }
    delete payload;
#endif

    // The server starts a new run while the session is open.
    g_LiveRunSerial++;
    CarryRenownSessionTotals();
    EnsureRenownMvmRunBase(merc);
    EnsureRenownLiveBaseline(merc);
    got[2] = GetRenownRunTotalsTestDamage(merc);

    // The session ends, and the same connection starts a second one.
    EndRenownSession(merc, "test");
    SetRenownRunTotalsTestStats(merc, 1750);
    BeginRenownSession(merc);
    got[3] = GetRenownRunTotalsTestDamage(merc);

    // The scoreboard shows 60 damage when a session starts, and starts a new
    // wave at 0 later. The merc's Steam ID has kept totals, which stay away.
    int userId = GetClientUserId(merc);
    int kept[LiveScore_Count], now[LiveScore_Count];
    kept[LiveScore_Damage] = 5000;
    KeepRenownRunTotals("score", RENOWN_SESSION_TEST_MERC, kept, sizeof(kept));
    now[LiveScore_Damage] = 60;
    now[LiveScore_Healing] = -1;
    StartRenownSlotScores(merc, userId, "", now);
    got[4] = AddUpRenownSlotScore(merc, userId, RENOWN_SESSION_TEST_MERC, LiveScore_Damage, 60);
    got[5] = AddUpRenownSlotScore(merc, userId, RENOWN_SESSION_TEST_MERC, LiveScore_Damage, 90);
    got[6] = AddUpRenownSlotScore(merc, userId, RENOWN_SESSION_TEST_MERC, LiveScore_Damage, 10);
    got[7] = AddUpRenownSlotScore(merc, userId, RENOWN_SESSION_TEST_MERC, LiveScore_Healing, 25);

    CloseRenownSessionTotalsTest();
    g_Mode = savedMode;
    g_RunActive = savedRunActive;
    DropRenownExpTestMerc(merc);

    AssertTrue("a merc on RED starts a session", started);
    AssertEq("the damage before the session is not in it", got[0], 0);
    AssertEq("the damage of the session", got[1], 300);
#if defined _ripext_included_
    AssertEq("sync: the robots of the session", syncRobots, 3);
    AssertEq("sync: the scoreboard has the session's damage", syncDamage, 300);
    AssertEq("sync: and its tank damage", syncTanks, 300);
    AssertTrue("sync: still no wavesCompleted", noCredit);
#endif
    AssertEq("a new run of the server leaves an open session alone", got[2], 300);
    AssertEq("a second session starts at 0", got[3], 0);
    AssertEq("so does the damage on its scoreboard", got[4], 0);
    AssertEq("which goes up", got[5], 30);
    AssertEq("and adds up over the waves", got[6], 40);
    AssertEq("a number not published at the start counts from 0", got[7], 25);
}

public void RenownTest_GauntletSessionTotals()
{
    int merc = CreateRenownExpTestMerc("Gauntlet totals");
    AssertTrue("a stand-in merc joined", merc > 0);
    if (merc <= 0)
    {
        return;
    }
    RenownMode savedMode = g_Mode;
    bool savedRunActive = g_RunActive;
    RenownObjective savedOff = g_RenownObjectiveOff;
    int savedSquad = g_GauntletSquadUserId[merc];
    char savedObjective[16];
    g_CvarObjective.GetString(savedObjective, sizeof(savedObjective));
    char savedRunId[sizeof(g_RunId)];
    strcopy(savedRunId, sizeof(savedRunId), g_RunId);
    int got[7];
    OpenRenownSessionTotalsTest();
    ForgetRenownGauntletReturns();
    g_Mode = Mode_Expedition;
    g_RunActive = true;
    g_RenownObjectiveOff = RenownObjective_None;
    g_CvarObjective.SetString("gauntlet");
    strcopy(g_RunId, sizeof(g_RunId), "renown-test-session-1");
    g_GauntletSquadUserId[merc] = GetClientUserId(merc);

    // 200 damage before the squad locks, 300 in the session, then they leave.
    SetRenownRunTotalsTestStats(merc, 1000);
    EnsureRenownMvmRunBase(merc);
    EnsureRenownLiveBaseline(merc);
    SetRenownRunTotalsTestStats(merc, 1200);
    BeginRenownSession(merc);
    bool started = HasRenownSession(merc);
    got[0] = GetRenownRunTotalsTestDamage(merc);
    SetRenownRunTotalsTestStats(merc, 1500);
    g_ExpSessionWaves[merc] = 4;
    AddUpRenownSlotScore(merc, GetClientUserId(merc), RENOWN_SESSION_TEST_MERC, LiveScore_Damage, 80);
    KeepRenownGauntletSession(merc, RENOWN_SESSION_TEST_MERC);
    ClearRenownSession(merc);

    // Another merc of the squad starts at 0.
    BeginRenownSession(merc);
    got[1] = GetRenownRunTotalsTestDamage(merc);

    // The merc is back, and goes on from their waves and their numbers.
    SetRenownRunTotalsTestStats(merc, 1600);
    ResumeRenownGauntletSession(merc, RENOWN_SESSION_TEST_MERC);
    got[2] = GetRenownSessionWaves(merc);
    got[3] = GetRenownRunTotalsTestDamage(merc);
    got[4] = AddUpRenownSlotScore(merc, GetClientUserId(merc), RENOWN_SESSION_TEST_MERC, LiveScore_Damage, 20);
    SetRenownRunTotalsTestStats(merc, 1650);
    got[5] = GetRenownRunTotalsTestDamage(merc);

    // The run is over: nothing comes back.
    ForgetRenownGauntletReturns();
    ResumeRenownGauntletSession(merc, RENOWN_SESSION_TEST_MERC);
    got[6] = GetRenownRunTotalsTestDamage(merc);

    ResetRenownGauntletMerc(merc);
    g_GauntletSquadUserId[merc] = savedSquad;
    ClearRenownSession(merc);
    CloseRenownSessionTotalsTest();
    g_CvarObjective.SetString(savedObjective);
    strcopy(g_RunId, sizeof(g_RunId), savedRunId);
    g_RenownObjectiveOff = savedOff;
    g_Mode = savedMode;
    g_RunActive = savedRunActive;
    DropRenownExpTestMerc(merc);

    AssertTrue("a merc of the squad starts a session", started);
    AssertEq("the damage before the squad locked is not in it", got[0], 0);
    AssertEq("another merc has none of it", got[1], 0);
    AssertEq("the merc is back with their waves", got[2], 4);
    AssertEq("and with their damage", got[3], 300);
    AssertEq("the scoreboard goes on too", got[4], 100);
    AssertEq("and it adds up", got[5], 350);
    AssertEq("after the run nothing is kept", got[6], 0);
}
