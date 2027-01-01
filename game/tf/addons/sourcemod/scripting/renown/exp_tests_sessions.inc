#if defined _RENOWN_EXP_TESTS_SESSIONS_INCLUDED
    #endinput
#endif
#define _RENOWN_EXP_TESTS_SESSIONS_INCLUDED

// Free-for-all Expeditions: personal sessions. Included from exp_tests.inc.

// A contract slot no contract uses, for a wave filter of the test's own.
int FindRenownExpTestContractSlot()
{
    return g_ContractCount < RENOWN_MAX_CONTRACTS ? RENOWN_MAX_CONTRACTS - 1 : -1;
}

bool RenownExpWaveFilterFits(int slot, int merc, const char[] value)
{
    strcopy(g_ContractFilterFields[slot][0], sizeof(g_ContractFilterFields[][]), "wave");
    strcopy(g_ContractFilterValues[slot][0], sizeof(g_ContractFilterValues[][]), value);
    return RenownContractFitsMercWave(slot, merc);
}

// It uses the last player slot, which TF2 never gives a client.
void RenownTest_SessionClock()
{
    int client = MAXPLAYERS;
    int savedStart = g_ExpSessionStartedAt[client], savedCheck = g_ExpSessionCheckedAt[client];
    int got[4];
    g_ExpSessionStartedAt[client] = 1000;
    g_ExpSessionCheckedAt[client] = 1000;
    StepRenownSessionClock(client, 1060, true);
    got[0] = 1060 - g_ExpSessionStartedAt[client];
    // An hour in spectator, or AFK.
    for (int now = 1061; now <= 4660; now++)
    {
        StepRenownSessionClock(client, now, false);
    }
    got[1] = 4660 - g_ExpSessionStartedAt[client];
    StepRenownSessionClock(client, 4660, false);
    got[2] = 4660 - g_ExpSessionStartedAt[client];
    StepRenownSessionClock(client, 4700, true);
    got[3] = 4700 - g_ExpSessionStartedAt[client];
    g_ExpSessionStartedAt[client] = savedStart;
    g_ExpSessionCheckedAt[client] = savedCheck;

    AssertEq("a minute in the fight counts", got[0], 60);
    AssertEq("an hour away does not", got[1], 60);
    AssertEq("looked at twice, taken off once", got[2], 60);
    AssertEq("back in the fight it goes on", got[3], 100);
}

#if defined _ripext_included_
// The squad's run in a merc's sync; returns its waves, -1 without one.
int ReadRenownTestSquadRun(JSONObject run, char[] runId, int maxlen)
{
    if (!run.HasKey("squadRun"))
    {
        return -1;
    }
    JSONObject squad = view_as<JSONObject>(run.Get("squadRun"));
    squad.GetString("runId", runId, maxlen);
    int waves = squad.GetInt("waves");
    delete squad;
    return waves;
}
#endif

// A won Raid is a win for a merc there from its start (#948).
void RenownTest_SessionWonRun()
{
    RenownMode savedMode = g_Mode;
    bool savedPlaylist = g_PlaylistActive, savedActive = g_RunActive, savedCompleted = g_RunCompleted;
    bool savedTesting = g_WaveCreditTesting, savedTimed = g_RunWaveTimed;
    int savedObjective = g_Playlist.objective, savedWave = g_Wave, savedBest = g_RunBestWave, savedStart = g_RunStartWave;
    RenownObjective savedOff = g_RenownObjectiveOff;
    float savedStarted = g_RunStartedAt, savedPlayed = g_RunPlayedSeconds;
    char savedRunId[64], savedCvar[32];
    strcopy(savedRunId, sizeof(savedRunId), g_RunId);
    GetConVarString(g_CvarObjective, savedCvar, sizeof(savedCvar));

    SetConVarString(g_CvarObjective, "auto");
    g_Mode = Mode_Expedition;
    g_PlaylistActive = true;
    g_Playlist.objective = view_as<int>(RenownObjective_Raid);
    g_RenownObjectiveOff = RenownObjective_None;
    strcopy(g_RunId, sizeof(g_RunId), "renown-test-won-raid");
    g_RunActive = true;
    g_RunCompleted = false;
    g_RunStartWave = 1;
    g_RunBestWave = 1;
    g_Wave = 1;
    g_RunStartedAt = 1.0;
    g_RunPlayedSeconds = 310.0;
    g_RunWaveTimed = false;
    int merc = CreateRenownExpTestMerc("S2"), late = CreateRenownExpTestMerc("S3");
    BeginRenownSession(merc);
    BeginRenownSession(late);
    g_WaveCreditTesting = true;
    g_WaveCreditTestOnRed[merc] = true;
    OpenRenownWaveCredit(1);
    g_WaveCreditTestOnRed[late] = true;
    SettleRenownWaveCredit(1);
    bool playing = HasRenownSessionWonRun(merc);
    g_RunActive = false;
    g_RunCompleted = true;
    bool won = HasRenownSessionWonRun(merc), lateWon = HasRenownSessionWonRun(late);
#if defined _ripext_included_
    JSONObject run = new JSONObject();
    AddRenownSessionRunSync(merc, run);
    bool missionCleared = run.GetBool("completed");
    char winRun[64];
    int winSeconds;
    if (run.HasKey("objectiveWin"))
    {
        JSONObject win = view_as<JSONObject>(run.Get("objectiveWin"));
        win.GetString("runId", winRun, sizeof(winRun));
        winSeconds = win.GetInt("seconds");
        delete win;
    }
    char squadRun[64], lateSquadRun[64];
    int squadWaves = ReadRenownTestSquadRun(run, squadRun, sizeof(squadRun));
    delete run;
    run = new JSONObject();
    AddRenownSessionRunSync(late, run);
    bool lateSent = run.HasKey("objectiveWin");
    int lateWave = run.GetInt("wave");
    int lateSquadWaves = ReadRenownTestSquadRun(run, lateSquadRun, sizeof(lateSquadRun));
    delete run;
#endif
    g_Playlist.objective = view_as<int>(RenownObjective_None);
    bool endless = HasRenownSessionWonRun(merc);

    g_WaveCreditTestOnRed[merc] = false;
    g_WaveCreditTestOnRed[late] = false;
    DropRenownExpTestMerc(merc);
    DropRenownExpTestMerc(late);
    SetConVarString(g_CvarObjective, savedCvar);
    strcopy(g_RunId, sizeof(g_RunId), savedRunId);
    g_Mode = savedMode;
    g_PlaylistActive = savedPlaylist;
    g_Playlist.objective = savedObjective;
    g_RenownObjectiveOff = savedOff;
    g_RunActive = savedActive;
    g_RunCompleted = savedCompleted;
    g_WaveCreditTesting = savedTesting;
    g_RunWaveTimed = savedTimed;
    g_Wave = savedWave;
    g_RunBestWave = savedBest;
    g_RunStartWave = savedStart;
    g_RunStartedAt = savedStarted;
    g_RunPlayedSeconds = savedPlayed;
    EnsureRenownWaveCreditRun();

    AssertTrue("two stand-in mercs in a Raid", merc > 0 && late > 0);
    AssertFalse("a Raid still played is not won", playing);
    AssertTrue("a won Raid is the merc's win", won);
    AssertFalse("not of one who came mid-wave", lateWon);
    AssertFalse("an endless Expedition has no win", endless);
#if defined _ripext_included_
    AssertFalse("sync: a won Raid clears no mission", missionCleared);
    AssertStrEq("sync: the win has the squad's run", winRun, "renown-test-won-raid");
    AssertEq("sync: and its own time", winSeconds, 310);
    AssertFalse("sync: no win for the late one", lateSent);
    AssertStrEq("sync: a session names the squad's run", squadRun, "renown-test-won-raid");
    AssertEq("sync: and its one wave, cleared by one merc", squadWaves, 1);
    AssertStrEq("sync: the late one is in the same run", lateSquadRun, "renown-test-won-raid");
    AssertEq("sync: with its wave", lateSquadWaves, 1);
    AssertEq("sync: and none of their own", lateWave, 0);
#endif
}

public void RenownTest_ExpeditionSessions()
{
    RenownTest_SessionClock();
    RenownTest_SessionWonRun();
    RenownMode savedMode = g_Mode;
    bool savedRunActive = g_RunActive;
    int savedWave = g_Wave;
    bool savedTesting = g_WaveCreditTesting;
    bool savedOpen = g_WaveCreditOpen;
    int savedCreditWave = g_WaveCreditWave;
    g_Mode = Mode_Expedition;
    g_RunActive = true;
    // The server has played 200 waves; the merc has played none of them.
    g_Wave = 200;
    int merc = CreateRenownExpTestMerc("S1");
    int ducksBefore = merc > 0 ? g_Stats[merc][Stat_DucksEarned] : 0;
    int clearedBefore = merc > 0 ? g_Stats[merc][Stat_WavesCleared] : 0;
    BeginRenownSession(merc);
    bool started = HasRenownSession(merc);
    int firstWave = GetRenownMercWave(merc);
    for (int wave = 0; wave < 4; wave++)
    {
        OnRenownSessionWaveSurvived(merc);
    }
    // The fifth wave the way the game counts it: wave 200 of the server,
    // past the wave credit bits.
    g_WaveCreditTesting = true;
    g_WaveCreditTestOnRed[merc] = true;
    OpenRenownWaveCredit(200);
    SettleRenownWaveCredit(200);
    bool earnsWaveContract = RenownMercEarnsEventCredit(merc, "mvm_wave_complete");
    g_WaveCreditTestOnRed[merc] = false;
    int waves = GetRenownSessionWaves(merc);
    int stars = GetRenownSessionStars(merc);
    int ducks = merc > 0 ? g_Stats[merc][Stat_DucksEarned] - ducksBefore : 0;
    int cleared = merc > 0 ? g_Stats[merc][Stat_WavesCleared] - clearedBefore : 0;
    int mercWave = GetRenownMercWave(merc);
    char prefix[PLATFORM_MAX_PATH];
    FormatEx(prefix, sizeof(prefix), "%s-s", g_CurrentMap);
    LowercaseRenownString(prefix);
    bool runIdMine = StrContains(g_ExpSessionRunId[merc], prefix) == 0;
    char waveStars[64];
    FormatRenownSessionWaveStars(waves, waveStars, sizeof(waveStars));
    int slot = FindRenownExpTestContractSlot();
    bool fitsOwnWave = slot >= 0 && RenownExpWaveFilterFits(slot, merc, "5");
    bool fitsServerWave = slot >= 0 && RenownExpWaveFilterFits(slot, merc, "200");
    bool mercFilter = IsRenownMercFilter("wave");
    g_Mode = Mode_Rift;
    bool riftEventFilter = !IsRenownMercFilter("wave") && slot >= 0 && RenownExpWaveFilterFits(slot, merc, "200");
    g_Mode = Mode_Expedition;
    if (slot >= 0)
    {
        g_ContractFilterFields[slot][0][0] = '\0';
        g_ContractFilterValues[slot][0][0] = '\0';
    }
#if defined _ripext_included_
    JSONObject run = new JSONObject();
    AddRenownSessionRunSync(merc, run);
    int syncWave = run.GetInt("wave");
    bool syncCompleted = run.GetBool("completed");
    bool syncNoCredit = !run.HasKey("wavesCompleted");
    delete run;
#endif
    EndRenownSession(merc, "test");
    bool ended = !HasRenownSession(merc);
    KickRenownExpTestMerc(merc);
    g_WaveCreditTesting = savedTesting;
    g_WaveCreditOpen = savedOpen;
    g_WaveCreditWave = savedCreditWave;
    g_Mode = savedMode;
    g_RunActive = savedRunActive;
    g_Wave = savedWave;

    AssertTrue("a stand-in merc joined", merc > 0);
    AssertTrue("a merc on RED starts a session", started);
    AssertEq("a new joiner is on their own wave 1, not the server's 200", firstWave, 1);
    AssertEq("five waves survived", waves, 5);
    AssertTrue("a wave past the credit bits still pays the wave contract", earnsWaveContract);
    AssertEq("and counts as a cleared wave", cleared, 1);
    AssertEq("five waves: one star", stars, 1);
    AssertEq("one star counted on the way, once", ducks, 1);
    AssertEq("best wave and contracts read the merc's own wave", mercWave, 5);
    AssertTrue("the session has its own run id on this map", runIdMine);
    AssertStrEq("wave stars of the session", waveStars, "0,0,0,0,1");
    AssertTrue("an Expedition wave filter is a merc filter", mercFilter);
    AssertTrue("a wave filter fits the merc's own wave", fitsOwnWave);
    AssertFalse("a wave filter never fits the server's wave", fitsServerWave);
    AssertTrue("outside an Expedition the wave filter stays on the event", riftEventFilter);
#if defined _ripext_included_
    AssertEq("sync: the session's waves", syncWave, 5);
    AssertFalse("sync: a session is never a completed run", syncCompleted);
    AssertTrue("sync: no wavesCompleted, the session counts whole", syncNoCredit);
#endif
    AssertTrue("leaving ends the session", ended);
}
