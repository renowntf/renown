#if defined _RENOWN_SELFTEST_FLOW_INCLUDED
    #endinput
#endif
#define _RENOWN_SELFTEST_FLOW_INCLUDED

// AOT self-test: suite flow from map to map.
// Included from renown_aot_selftest.sp.

// ---------------------------------------------------------------- suite flow

void ChangeToSuiteMap()
{
    char entry[160];
    g_Maps.GetString(g_MapIndex, entry, sizeof(entry));
    char map[64];
    ParseSuiteEntry(entry, map, sizeof(map));
    if (!IsMapValid(map))
    {
        strcopy(g_Map, sizeof(g_Map), map);
        g_MapPass = 0;
        g_MapFail = 0;
        g_MapWarn = 0;
        Result("FAIL", "map", "not installed on this server");
        FinishMap();
        return;
    }
    LogToFileEx(g_LogPath, "%s changing to %s", TAG, g_Label);
    ApplyEntryMode();
    ForceChangeLevel(map, "AOT self-test");
}

public void OnMapStart()
{
    g_State = State_Idle;
    g_MercUserId = 0;
    ResetDropMap();
    ResetLiveReady();
    for (int i = 0; i <= MaxClients; i++)
    {
        g_Tracked[i] = false;
    }
    if (!g_Running)
    {
        return;
    }
    GetCurrentMap(g_Map, sizeof(g_Map));
    char entry[160];
    g_Maps.GetString(g_MapIndex, entry, sizeof(entry));
    char entryMap[64];
    ParseSuiteEntry(entry, entryMap, sizeof(entryMap));
    g_StaticOnly = entry[0] == '!';
    LoadArrivalNetwork();
    OnModesMapStart();
    g_MapPass = 0;
    g_MapFail = 0;
    g_MapWarn = 0;
    g_WavesPassed = 0;
    g_WavesRun = 0;
    g_WaveIndex = 0;
    SetState(State_Static);
    ServerCommand("sv_cheats 1");
    ServerCommand("mp_idledealmethod 0");
    // One stand-in merc readies up; stock TF2 waits for 3 players (Renown's
    // config sets 1, a server with AOT alone keeps the stock value).
    ServerCommand("tf_mvm_min_players_to_start 1");
    CreateTimer(1.0, Timer_Tick, _, TIMER_REPEAT | TIMER_FLAG_NO_MAPCHANGE);
}

public void OnMapEnd()
{
    ClearModesTraces();
}

void SetState(TestState state)
{
    g_State = state;
    g_StateAt = GetEngineTime();
    g_Forced = false;
    g_Toggled = false;
    g_ReadyTakenAt = 0.0;
    g_KillNoted = false;
}

float StateSeconds()
{
    return GetEngineTime() - g_StateAt;
}

public Action Timer_Tick(Handle timer)
{
    if (!g_Running)
    {
        return Plugin_Stop;
    }
    switch (g_State)
    {
        case State_Static:
        {
            if (StateSeconds() >= 2.0)
            {
                GetMerc();
            }
            if (StateSeconds() >= g_CvarStaticDelay.FloatValue)
            {
                RunStaticChecks();
                if (g_StaticOnly || g_MaxWaves <= 0)
                {
                    if (!g_StaticOnly)
                    {
                        Result("FAIL", "waves", "skipped: the game has no waves loaded");
                    }
                    FinishMap();
                }
                else
                {
                    OnModesStaticDone();
                    StartWave();
                }
            }
        }
        case State_PreWave:
        {
            TickModes();
            TickPreWave();
        }
        case State_Wave:
        {
            TickModes();
            TickWave();
        }
        case State_Between:
        {
            TickModes();
            if (StateSeconds() >= 6.0)
            {
                StartWave();
            }
        }
    }
    return Plugin_Continue;
}

void FinishMap()
{
    if (!g_StaticOnly)
    {
        FinishModesMap(g_WavesRun, g_WavesPassed, g_MaxWaves, WaveLimit() < g_MaxWaves);
    }
    char line[256];
    if (g_StaticOnly)
    {
        FormatEx(line, sizeof(line), "%s (baseline): %d pass, %d fail, %d warn", g_Map, g_MapPass, g_MapFail, g_MapWarn);
    }
    else
    {
        FormatEx(line, sizeof(line), "%s: waves %d/%d passed; checks %d pass, %d fail, %d warn", g_Label, g_WavesPassed, g_WavesRun, g_MapPass, g_MapFail, g_MapWarn);
    }
    g_Summary.PushString(line);
    PrintToServer("%s map done: %s", TAG, line);
    LogToFileEx(g_LogPath, "%s map done: %s", TAG, line);
    SetState(State_Done);

    g_MapIndex++;
    if (g_MapIndex >= g_Maps.Length)
    {
        g_Running = false;
        PrintSummary();
        LogToFileEx(g_LogPath, "%s suite finished", TAG);
        PrintToServer("%s suite finished", TAG);
        if (FindCommandLineParam("-renown_selftest_quit"))
        {
            CreateTimer(2.0, Timer_Quit, _, 0);
        }
        return;
    }
    CreateTimer(3.0, Timer_NextMap, _, TIMER_FLAG_NO_MAPCHANGE);
}

public Action Timer_Quit(Handle timer)
{
    ServerCommand("quit");
    return Plugin_Stop;
}

public Action Timer_NextMap(Handle timer)
{
    if (g_Running)
    {
        ChangeToSuiteMap();
    }
    return Plugin_Stop;
}
