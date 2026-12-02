#if defined _RENOWN_LEADERBOARDS_INCLUDED
    #endinput
#endif
#define _RENOWN_LEADERBOARDS_INCLUDED

int CalculateRunStars(int wave, int duration, bool completed)
{
    if (wave <= 0) return 0;
    if (!completed && g_Mode != Mode_Expedition) return 0;
    if (g_Mode == Mode_Expedition) return wave / 10 >= 5 ? 5 : (wave / 10) + (wave % 10 >= 5 ? 1 : 0);
    if (!completed) return 0;
    // Projected full-mission time from the waves actually played, so a run
    // that started late (Blitz) is rated on the same scale as a full one.
    int played = wave - (g_RunStartWave - 1);
    if (played < 1) played = 1;
    int perWave = duration * GetRenownTotalWaves() / played;
    if (perWave <= 900) return 5;
    if (perWave <= 1080) return 4;
    if (perWave <= 1260) return 3;
    if (perWave <= 1500) return 2;
    return 1;
}

int CalculateWaveStars(int duration, bool completed)
{
    if (!completed || duration < 0) return 0;
    if (g_Mode == Mode_Expedition)
    {
        return g_Wave / 10 >= 5 ? 5 : (g_Wave / 10) + (g_Wave % 10 >= 5 ? 1 : 0);
    }
    if (duration <= 120) return 5;
    if (duration <= 150) return 4;
    if (duration <= 180) return 3;
    if (duration <= 225) return 2;
    return 1;
}

void FinishRenownRun(bool completed)
{
    // The run timer (timer.inc) finishes or stops with the run.
    OnRenownTimerRunEnded(completed);
    if (!g_RunActive) return;
    g_RunActive = false;
    g_RunCompleted = completed;
    OnRenownExtractionRunEnded(completed);
    if (completed) OnRenownLiveRunWon();
    int duration = GetRunDurationSeconds();
    if (completed) PlayRenownMissionCompleteSound();
    else PlayRenownMissionFailSound();
    g_RunStars = CalculateRunStars(g_RunBestWave, duration, completed);
    g_RunDucks = g_RunStars;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownPlayer(client) && g_StateLoaded[client])
        {
            AddStat(client, Stat_DucksEarned, g_RunDucks);
        }
    }
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsRenownPlayer(client) || !g_StateLoaded[client]) continue;
        if (g_RunBestWave > g_Stats[client][Stat_BestWave]) g_Stats[client][Stat_BestWave] = g_RunBestWave;
        if (completed) AddStat(client, Stat_MissionsCompleted, 1);
        RecordLeaderboardRun(client, duration, completed, g_RunStars, g_RunDucks);
        SavePlayerState(client);
        SyncPlayer(client);
#if defined _ripext_included_
        if (completed)
        {
            RequestRenownMatchMOTD(client);
        }
#endif
    }
    if (completed)
    {
        RenownChatAll("%s complete. Wave {value}%d{reset} in %d:%02d. {value}%d{reset} stars, {value}%d{reset} ducks.", GetModeDisplayName(), g_RunBestWave, duration / 60, duration % 60, g_RunStars, g_RunDucks);
    }
    else
    {
        RenownChatAll("%s over. Reached wave {value}%d{reset} in %d:%02d. {value}%d{reset} stars, {value}%d{reset} ducks.", GetModeDisplayName(), g_RunBestWave, duration / 60, duration % 60, g_RunStars, g_RunDucks);
    }
    // Ducks are granted above at the end of the run; this is the moment the
    // player hears it.
    if (g_RunDucks > 0)
    {
        for (int client = 1; client <= MaxClients; client++)
        {
            if (IsRenownPlayer(client) && g_StateLoaded[client])
            {
                RenownPlayClientSound(client, RENOWN_SOUND_DUCK_PICKUP);
            }
        }
    }
    char recordMessage[128];
    FormatEx(recordMessage, sizeof(recordMessage), "RUN %s\nWave %d · %d:%02d\nStars %d / 5 · Ducks %d", completed ? "COMPLETE" : "ENDED", g_RunBestWave, duration / 60, duration % 60, g_RunStars, g_RunDucks);
    ShowRenownAnnouncement(recordMessage);
}

void RecordLeaderboardRun(int client, int duration, bool completed, int stars, int ducks)
{
    if (g_Database == null || !IsRenownPlayer(client)) return;
    char steamId[32], map[PLATFORM_MAX_PATH], serverId[64], mission[RENOWN_MAX_RUN_MISSION], waveStars[512];
    if (!GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true)) return;
    GetRenownMapName(map, sizeof(map));
    GetConVarString(g_CvarServerId, serverId, sizeof(serverId));
    strcopy(mission, sizeof(mission), g_CurrentMission);
    waveStars[0] = '\0';
    int waveCount = g_RunBestWave < RENOWN_MAX_WAVE_RECORDS ? g_RunBestWave : RENOWN_MAX_WAVE_RECORDS;
    for (int wave = 0; wave < waveCount; wave++)
    {
        char value[8];
        IntToString(g_WaveStars[wave], value, sizeof(value));
        if (wave > 0) StrCat(waveStars, sizeof(waveStars), ",");
        StrCat(waveStars, sizeof(waveStars), value);
    }
    char eSteam[64], eMap[PLATFORM_MAX_PATH], eServer[64], eMission[RENOWN_MAX_RUN_MISSION], eRun[96], eWaveStars[640], query[1400];
    SQL_EscapeString(g_Database, steamId, eSteam, sizeof(eSteam));
    SQL_EscapeString(g_Database, map, eMap, sizeof(eMap));
    SQL_EscapeString(g_Database, serverId, eServer, sizeof(eServer));
    SQL_EscapeString(g_Database, mission, eMission, sizeof(eMission));
    SQL_EscapeString(g_Database, g_RunId, eRun, sizeof(eRun));
    SQL_EscapeString(g_Database, waveStars, eWaveStars, sizeof(eWaveStars));
    FormatEx(query, sizeof(query), "INSERT INTO leaderboard_runs (run_id, steam_id, server_id, map, mode, mission_id, wave, duration_seconds, completed, stars, ducks_earned, wave_stars) VALUES ('%s', '%s', '%s', '%s', '%s', '%s', %d, %d, %d, %d, %d, '%s');", eRun, eSteam, eServer, eMap, GetModeName(), eMission, g_RunBestWave, duration, completed ? 1 : 0, stars, ducks, eWaveStars);
    SQL_FastQuery(g_Database, query);
}
