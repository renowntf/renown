#if defined _RENOWN_SELFTEST_WAVESTART_INCLUDED
    #endinput
#endif
#define _RENOWN_SELFTEST_WAVESTART_INCLUDED

// AOT self-test: the stand-in merc and starting a wave.
// Included from renown_aot_selftest.sp.

// ---------------------------------------------------------------- waves

int GetMerc()
{
    int merc = GetClientOfUserId(g_MercUserId);
    if (merc > 0 && IsClientInGame(merc))
    {
        // TF2 benches an idle player; the stand-in sends no input, so it
        // looks idle. Back on RED if it was moved.
        if (GetClientTeam(merc) != 2)
        {
            Info("the stand-in merc was moved to team %d; back to RED", GetClientTeam(merc));
            ChangeClientTeam(merc, 2);
            TF2_SetPlayerClass(merc, TFClass_Soldier, false, true);
            TF2_RespawnPlayer(merc);
        }
        return merc;
    }
    // The stand-in sends no input, so TF2 would move it to spectator as
    // idle after a few minutes.
    ServerCommand("mp_idledealmethod 0");
    merc = CreateFakeClient(MODES_MERC_NAME);
    if (merc <= 0)
    {
        return 0;
    }
    g_MercUserId = GetClientUserId(merc);
    ChangeClientTeam(merc, 2);
    TF2_SetPlayerClass(merc, TFClass_Soldier, false, true);
    TF2_RespawnPlayer(merc);
    SDKHook(merc, SDKHook_OnTakeDamage, OnMercDamage);
    return merc;
}

public Action OnMercDamage(int victim, int &attacker, int &inflictor, float &damage, int &damagetype)
{
    damage = 0.0;
    return Plugin_Handled;
}

void ResetWaveCounters()
{
    g_Spawned = 0;
    g_Giants = 0;
    g_Tanks = 0;
    g_Busters = 0;
    g_Killed = 0;
    g_RobotModels = 0;
    g_OtherModels = 0;
    g_Moved = 0;
    g_Stuck = 0;
    g_StuckSpies = 0;
    g_Currency = 0;
    g_FlagPickups = 0;
    g_BombPickups = 0;
    g_FlagCaptures = 0;
    g_GamePickups = 0;
    g_GameCredits = 0;
    g_CreditsPaidAtStart = GameCreditsPaid();
    g_EventWave = -1;
    g_StuckClasses[0] = '\0';
    g_WaveNames.Clear();
    ResetArrival();
    for (int i = 0; i <= MaxClients; i++)
    {
        g_Tracked[i] = false;
        g_SpawnAt[i] = 0.0;
    }
}

int WaveLimit()
{
    // A Gauntlet runs until Renown ends it (renown_selftest_gauntlet.inc).
    if (IsGauntletEntry())
    {
        return IsGauntletDone() ? g_WaveIndex : g_WaveIndex + 1;
    }
    int limit = g_MaxWaves;
    int cap = g_EntryWaves > 0 ? g_EntryWaves : g_CvarMaxWaves.IntValue;
    if (cap > 0 && cap < limit)
    {
        limit = cap;
    }
    return limit;
}

void StartWave()
{
    if (g_WaveIndex >= WaveLimit())
    {
        // A Halloween boss that came with the last wave, or a haul the merc
        // is still banking: up to 90 s more to finish it.
        if (IsModesBusy() && StateSeconds() < 96.0)
        {
            return;
        }
        FinishMap();
        return;
    }
    ResetWaveCounters();
    OnModesWaveStart();
    FormatEx(g_WaveCheck, sizeof(g_WaveCheck), "wave %d/%d", g_WaveIndex + 1, g_MaxWaves);
    GetMerc();
    // A jump resets the wave, which TF2 reports as a lost wave and Renown
    // takes as the end of the run. Jump only when the game is not on the
    // wave already, as it is after a clear.
    int current = ObjectiveProp("m_nMannVsMachineWaveCount");
    if (IsRollingWave())
    {
        Info("wave %d/%d: endless MvM rolls on, waiting for the robots (game wave %d)", g_WaveIndex + 1, g_MaxWaves, current);
    }
    else if (IsGauntletEntry())
    {
        // A wipe restarts the wave it was on; a jump would be a new mission.
        Info("wave %d: the Gauntlet's wave starts again after the wipe; readying up (game wave %d)", g_WaveIndex + 1, current);
    }
    else if (current != g_WaveIndex + 1)
    {
        ServerCommand("tf_mvm_jump_to_wave %d", g_WaveIndex + 1);
        Info("wave %d/%d: jumping from wave %d and readying up", g_WaveIndex + 1, g_MaxWaves, current);
    }
    else
    {
        Info("wave %d/%d: readying up", g_WaveIndex + 1, g_MaxWaves);
    }
    OnQueuePreWave();
    SetState(State_PreWave);
}

// What the game says while a wave waits to start: one line, so a wave that
// never starts shows why.
void PreWaveState(const char[] when)
{
    int merc = GetClientOfUserId(g_MercUserId);
    bool inGame = merc > 0 && IsClientInGame(merc);
    float restart = GameRules_GetPropFloat("m_flRestartRoundTime");
    ConVar minPlayers = FindConVar("tf_mvm_min_players_to_start");
    // Everyone on RED is a player to the game, Renown's own bots too: one
    // who is not ready turns the 10-second countdown into 150 seconds.
    int red;
    int redReady;
    char waiting[128];
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsClientInGame(client) || GetClientTeam(client) != 2)
        {
            continue;
        }
        red++;
        if (GameRules_GetProp("m_bPlayerReady", 1, client))
        {
            redReady++;
        }
        else if (strlen(waiting) < sizeof(waiting) - 40)
        {
            char playerName[32];
            GetClientName(client, playerName, sizeof(playerName));
            Format(waiting, sizeof(waiting), "%s%s%s", waiting, waiting[0] != '\0' ? ", " : "", playerName);
        }
    }
    Info("wave %d %s: round state %d, between waves %d, game wave %d, start timer %s%.1f s, merc team %d alive %d ready %d, RED ready %d of %d%s%s, robots alive %d, min players %d",
        g_WaveIndex + 1, when, GameRules_GetRoundState(), ObjectiveProp("m_bMannVsMachineBetweenWaves"), ObjectiveProp("m_nMannVsMachineWaveCount"),
        restart < 0.0 ? "off " : "in ", restart < 0.0 ? 0.0 : restart - GetGameTime(),
        inGame ? GetClientTeam(merc) : -1, inGame && IsPlayerAlive(merc), inGame ? GameRules_GetProp("m_bPlayerReady", 1, merc) : -1,
        redReady, red, waiting[0] != '\0' ? ", not ready: " : "", waiting, LiveRobots(), minPlayers != null ? minPlayers.IntValue : -1);
}

// TF2's endless MvM, which an Expedition runs, has no break after a cleared
// wave: the round keeps running and the next wave's robots come by
// themselves, with no ready-up and no "wave begins" event.
bool IsRollingWave()
{
    return IsEndlessMvm() && GameRules_GetRoundState() == RoundState_RoundRunning && ObjectiveProp("m_bMannVsMachineBetweenWaves") == 0;
}

void TickPreWave()
{
    float seconds = StateSeconds();
    int merc = GetMerc();
    if (IsRollingWave())
    {
        // Nothing to ready up for: the wave is on when its robots, or its
        // Tank, are.
        if (LiveRobots() > 0 || FindEntityByClassname(-1, "tank_boss") != -1)
        {
            WaveBegan(ObjectiveProp("m_nMannVsMachineWaveCount") - 1, 0, false);
        }
        else if (seconds >= 90.0)
        {
            g_WavesRun++;
            PreWaveState("gave up");
            Result("FAIL", g_WaveCheck, "endless MvM: no robots of the next wave came within 90 s of the last clear");
            NextWave();
        }
        return;
    }
    if (merc > 0 && seconds >= 2.0 && (RoundToFloor(seconds) % 5) == 2)
    {
        if (!IsPlayerAlive(merc))
        {
            TF2_RespawnPlayer(merc);
        }
        // In a queue run the server readies the merc (renown_selftest_queue.inc).
        if (!IsQueueEntry())
        {
            FakeClientCommand(merc, "tournament_player_readystate 1");
        }
    }
    if (IsQueueEntry())
    {
        TickQueuePreWave(seconds);
    }
    // TF2 takes a ready only between waves: after a jump or a reset the round
    // restarts first (about 7 s), and the readies sent then are ignored. The
    // wave starts 10 s after the first ready the game takes.
    bool betweenWaves = GameRules_GetRoundState() == RoundState_BetweenRounds;
    bool marked = merc > 0 && betweenWaves && GameRules_GetProp("m_bPlayerReady", 1, merc) != 0;
    if (marked && g_ReadyTakenAt <= 0.0)
    {
        g_ReadyTakenAt = seconds;
    }
    float restart = GameRules_GetPropFloat("m_flRestartRoundTime");
    bool countdown = restart >= 0.0 && restart > GetGameTime();
    // A merc who is marked ready while no countdown runs is stuck: the game
    // ignores a second "ready". Un-ready and ready again, as a player who
    // presses F4 twice does, and say so: Renown should not leave a merc there.
    // A countdown that still runs is not stuck, and neither is a ready the
    // game has not taken yet.
    if (marked && !countdown && seconds - g_ReadyTakenAt >= 15.0 && !g_Toggled && !g_Forced && !IsQueueEntry())
    {
        g_Toggled = true;
        PreWaveState("has no countdown 15 s after the game took the merc's ready");
        FakeClientCommand(merc, "tournament_player_readystate 0");
        CreateTimer(0.5, Timer_ReadyAgain, g_MercUserId, TIMER_FLAG_NO_MAPCHANGE);
    }
    if (seconds >= 40.0 && !g_Forced)
    {
        g_Forced = true;
        PreWaveState("has not started 40 s after ready-up");
        GameRules_SetPropFloat("m_flRestartRoundTime", GetGameTime());
        Info("wave %d: forcing the round start", g_WaveIndex + 1);
    }
    if (seconds >= 90.0)
    {
        g_WavesRun++;
        PreWaveState("gave up");
        Result("FAIL", g_WaveCheck, "wave did not start within 90 s (round state %d)", GameRules_GetRoundState());
        NextWave();
    }
}

public Action Timer_ReadyAgain(Handle timer, int userid)
{
    int merc = GetClientOfUserId(userid);
    if (merc > 0 && IsClientInGame(merc) && g_State == State_PreWave)
    {
        FakeClientCommand(merc, "tournament_player_readystate 1");
        PreWaveState("after un-ready and ready again");
    }
    return Plugin_Stop;
}

// The live report's ready state (renown/live_ready.inc): the report asked for
// when the merc readied up, with TF2's own start timer in it. An Expedition
// readies the merc itself (renown_expedition_auto_ready) while the test still
// runs its map checks, so the report counts from the map's start, not only
// from the test's own ready-up (renowntf/renown#135).
bool g_LiveReadyGood;
char g_LiveReadyLast[96];

void ResetLiveReady()
{
    g_LiveReadyGood = false;
    g_LiveReadyLast[0] = '\0';
}

void OnLiveReadyTrace(const char[] detail)
{
    if (g_State != State_PreWave && GameRules_GetRoundState() != RoundState_BetweenRounds)
    {
        return;
    }
    if (g_LiveReadyGood)
    {
        return;
    }
    float left = GameRules_GetPropFloat("m_flRestartRoundTime") - GetGameTime();
    FormatEx(g_LiveReadyLast, sizeof(g_LiveReadyLast), "%s (TF2's start timer %.1f s)", detail, left);
    int startIn = ReadTraceInt(detail, "start_in");
    if (ReadTraceInt(detail, "ready") >= 1 && startIn > 0 && FloatAbs(left - float(startIn)) <= 1.5)
    {
        g_LiveReadyGood = true;
    }
}

// The wave started after the merc's own ready.
void CheckLiveReady()
{
    char check[48];
    FormatEx(check, sizeof(check), "%s live report", g_WaveCheck);
    Result(g_LiveReadyGood ? "PASS" : "FAIL", check, "a ready-up and TF2's start timer %s: %s", g_LiveReadyGood ? "were reported before the wave" : "were not reported together", g_LiveReadyLast);
    ResetLiveReady();
}
