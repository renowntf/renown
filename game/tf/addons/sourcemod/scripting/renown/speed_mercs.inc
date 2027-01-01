#if !defined RENOWN_SPEED_TEST || defined _RENOWN_SPEED_MERCS_INCLUDED
    #endinput
#endif
#define _RENOWN_SPEED_MERCS_INCLUDED

// The other half of speed_stand_ins.inc, as empty in a live build. It uses the
// plugin's own variables, which must be declared above it: so it comes last.
// tests/renown_speed.sp calls these functions by their name.

// A stand-in on RED whose saved state counts as loaded; 0 when none came.
public int RenownSpeed_AddMerc(const char[] name, int classIndex)
{
    for (int client = 1; client <= MaxClients; client++)
    {
        g_SpeedOnBefore[client] = IsClientConnected(client);
    }
    g_SpeedJoining = true;
    int merc = CreateFakeClient(name);
    g_SpeedJoining = false;
    if (merc < 1)
    {
        return 0;
    }
    g_SpeedMerc[merc] = true;
    // From the database, as a merc's is; counts as loaded in any case.
    LoadPlayerState(merc);
    g_StateLoaded[merc] = true;
    ChangeClientTeam(merc, RenownMercTeam());
    TF2_SetPlayerClass(merc, view_as<TFClassType>(classIndex), false, true);
    TF2_RespawnPlayer(merc);
    return merc;
}

public void RenownSpeed_ForgetMerc(int client)
{
    g_SpeedMerc[client] = false;
}

// The Full Roster, with a first batch that does not run out while the
// measurement goes on, so 22 robots fight the whole time.
public void RenownSpeed_LoadRoster(int robots)
{
#if defined _ripext_included_
    // The reports go to whatever answers on this machine, never to the real API.
    g_CvarSyncUrl.SetString("http://127.0.0.1:18080/api/renown/server-sync");
    g_CvarSyncToken.SetString("speed-test");
#endif
    g_RenownRosterRobotCount[0] = robots;
    bool loading = ApplyRenownPlaylistPopfile(g_CurrentMap);
    PrintToServer("[RENOWN TEST] speed live: NOTE the roster %s, mode %d, run on %d", loading ? "loads" : "did not change", view_as<int>(g_Mode), g_RunActive);
}

// ---- One piece of work, timed by itself --------------------------------------

Profiler g_SpeedClock;
int g_SpeedTurns;
float g_SpeedSum;
float g_SpeedWorst;

void StopRenownSpeedClock()
{
    g_SpeedClock.Stop();
    float ms = g_SpeedClock.Time * 1000.0;
    g_SpeedTurns++;
    g_SpeedSum += ms;
    g_SpeedWorst = ms > g_SpeedWorst ? ms : g_SpeedWorst;
}

void PrintRenownSpeedClock(const char[] work)
{
    PrintToServer("[RENOWN TEST] speed live: BENCH %s turns=%d mean=%.3f worst=%.3f all=%.2f ms", work, g_SpeedTurns,
        g_SpeedTurns > 0 ? g_SpeedSum / float(g_SpeedTurns) : 0.0, g_SpeedWorst, g_SpeedSum);
    g_SpeedTurns = 0;
    g_SpeedSum = 0.0;
    g_SpeedWorst = 0.0;
}

// Work that was done in one tick, and what one tick has of it now (#1182).
// By the clock, so the wait for the disk counts too.
public void RenownSpeed_Bench(int turns)
{
    g_SpeedClock = new Profiler();
    PrintToServer("[RENOWN TEST] speed live: NOTE %d contracts, %d nav places, progress paused %d, database %d", g_ContractCount,
        GetRenownNavPlaces().Length, IsRenownProgressPaused(0), g_Database != null);
    BenchRenownSpeedRobots(turns);
    for (int turn = 0, client = 1; client <= MaxClients && turn < turns; client++)
    {
        if (g_SpeedMerc[client] && IsClientInGame(client) && IsPlayerAlive(client))
        {
            float spot[3];
            g_SpeedClock.Start();
            PickRenownMercSpot(client, spot);
            StopRenownSpeedClock();
            turn++;
        }
    }
    PrintRenownSpeedClock("a merc's start spot, one each tick");
    BenchRenownSpeedSaves();
    delete g_SpeedClock;
}

void BenchRenownSpeedRobots(int turns)
{
    int bot;
    for (int client = 1; client <= MaxClients && bot == 0; client++)
    {
        bot = IsThreatClient(client) && IsPlayerAlive(client) ? client : 0;
    }
    if (bot == 0)
    {
        return;
    }
    float dest[3];
    for (int turn = 0; turn < turns; turn++)
    {
        g_SpeedClock.Start();
        PickRenownExpeditionPlace(dest, bot, RENOWN_TIER_MAX_SCALE);
        StopRenownSpeedClock();
    }
    PrintRenownSpeedClock("a robot's whole search, one tick before");
    RenownPlaceSearch search;
    for (int turn = 0; turn < turns; turn++)
    {
        bool over;
        StartRenownPlaceSearch(search, RENOWN_TIER_MAX_SCALE, 1.0);
        while (!over)
        {
            g_SpeedClock.Start();
            over = StepRenownPlaceSearch(search, bot, RENOWN_EXP_SPAWN_CHECKS);
            StopRenownSpeedClock();
        }
    }
    PrintRenownSpeedClock("a robot's search, one tick now");
}

void BenchRenownSpeedSaves()
{
    for (int client = 1; client <= MaxClients; client++)
    {
        if (g_SpeedMerc[client] && IsClientInGame(client))
        {
            g_SpeedClock.Start();
            SavePlayerState(client);
            StopRenownSpeedClock();
        }
    }
    PrintRenownSpeedClock("a merc's save");
#if defined _ripext_included_
    for (int client = 1; client <= MaxClients; client++)
    {
        if (g_SpeedMerc[client] && IsClientInGame(client))
        {
            g_SpeedClock.Start();
            SyncPlayer(client);
            StopRenownSpeedClock();
        }
    }
    PrintRenownSpeedClock("a merc's sync");
    g_LiveSentAt = 0;
    g_SpeedClock.Start();
    SyncRenownLiveMatch();
    StopRenownSpeedClock();
    PrintRenownSpeedClock(g_LiveSentAt > 0 ? "the live report" : "the live report (not sent)");
#endif
}
