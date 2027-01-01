#if defined _RENOWN_LEADERBOARDS_INCLUDED
    #endinput
#endif
#define _RENOWN_LEADERBOARDS_INCLUDED

int CalculateRunStars(int wave, int duration, bool completed)
{
    if (wave <= 0) return 0;
    if (!completed && g_Mode != Mode_Expedition) return 0;
    if (g_Mode == Mode_Expedition) return RenownExpeditionStars(wave);
    if (!completed) return 0;
    // Missions, Blitz and Elite Ops: the cleared waves' time against their
    // pars (wave_pars.inc), so a run that started late (Blitz) is rated on
    // its own waves.
    if (RenownUsesStarTimes()) return RenownRunStarsFromWaves();
    // Attack on Teufort: projected full-mission time from the waves actually played.
    int played = wave - (g_RunStartWave - 1);
    if (played < 1) played = 1;
    int perWave = duration * GetRenownTotalWaves() / played;
    if (perWave <= 900) return 5;
    if (perWave <= 1080) return 4;
    if (perWave <= 1260) return 3;
    if (perWave <= 1500) return 2;
    return 1;
}

// Attack on Teufort's fixed wave times; Missions use star times (wave_pars.inc).
int CalculateWaveStars(int duration, bool completed)
{
    if (!completed || duration < 0) return 0;
    if (g_Mode == Mode_Expedition)
    {
        return RenownExpeditionStars(g_Wave);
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
    OnRenownBossesRunEnded();
    if (completed) OnRenownLiveRunWon();
    // The run time stops here, so the report and later reads agree.
    EndRenownRunPlayWave();
    int duration = GetRunDurationSeconds();
    if (completed) PlayRenownMissionCompleteSound();
    else PlayRenownMissionFailSound();
    // A run with a cheat has no stars and no board row (timer_invalid.inc),
    // nor has a workshop mission (player_mission.inc).
    g_RunStars = IsRenownRunInvalid() || IsRenownPlayerMissionMap() ? 0 : CalculateRunStars(g_RunBestWave, duration, completed);
    g_RunDucks = g_RunStars;
    RenownTrace("run_end", "completed=%d best_wave=%d stars=%d seconds=%d", completed, g_RunBestWave, g_RunStars, duration);
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownPlayer(client) && g_StateLoaded[client])
        {
            RecordRenownMercRun(client, duration, completed, g_RunStars, g_RunDucks);
        }
    }
    // Nobody comes back to a Gauntlet run that is over (gauntlet_return.inc).
    ForgetRenownGauntletReturns();
    // An Expedition has no shared result: each merc's session ended above
    // and told them their own (exp_session.inc).
    char recordMessage[128];
    if (IsRenownGauntletRun())
    {
        FormatEx(recordMessage, sizeof(recordMessage), "GAUNTLET RUN ENDED\nDepth %d · %d star%s\nYour run is saved", GetRenownGauntletDepth(), RenownGauntletStars(GetRenownGauntletDepth()), RenownGauntletStars(GetRenownGauntletDepth()) == 1 ? "" : "s");
    }
    else if (IsRenownExpeditionMode())
    {
        strcopy(recordMessage, sizeof(recordMessage), "EXPEDITION RUN ENDED\nYour session is saved");
    }
    else if (IsRenownPlayerMissionMap())
    {
        FormatEx(recordMessage, sizeof(recordMessage), "WORKSHOP MISSION %s\nWave %d · %d:%02d", completed ? "COMPLETE" : "ENDED", g_RunBestWave, duration / 60, duration % 60);
    }
    else
    {
        if (completed)
        {
            RenownChatAll("%s complete in %d:%02d, {value}%d of 5 stars{reset}", GetModeDisplayName(), duration / 60, duration % 60, g_RunStars);
        }
        else
        {
            RenownChatAll("%s over at wave {value}%d{reset}, {value}%d of 5 stars{reset}", GetModeDisplayName(), g_RunBestWave, g_RunStars);
        }
        FormatEx(recordMessage, sizeof(recordMessage), "RUN %s\nWave %d · %d:%02d\nStars %d / 5", completed ? "COMPLETE" : "ENDED", g_RunBestWave, duration / 60, duration % 60, g_RunStars);
    }
    ShowRenownAnnouncement(recordMessage);
    // Then every merc sees the website end screen, won or lost, and is asked
    // how the match was once they close it (end_screen.inc).
    OnRenownEndScreenRunEnded();
    OnRenownMatchRatingRunEnded(completed);
    // The mercs who finished together keep their slots for the next run,
    // with those whose seat was still held for a reconnect (shorthanded.inc).
    OnRenownCrewRunEnded();
    OnRenownSeatHoldRunEnded();
}

// One merc's share of a run that ends: stars, best wave, a completed mission
// and their row on the boards, then saved and synced. FinishRenownRun calls it
// for everyone there at the end; an Expedition, which never ends while it is
// played (drop in, drop out), calls it for a merc who leaves mid-run.
void RecordRenownMercRun(int client, int duration, bool completed, int stars, int ducks)
{
    // The merc is still in the run: their robot heads go with the sync below
    // (heads_sack.inc).
    BankRenownHeadSack(client);
    // The last XP for kills and time (play_xp.inc).
    FinishRenownPlayXp(client);
    // An Expedition merc's run is their own session (exp_session.inc).
    if (HasRenownSession(client))
    {
        EndRenownSession(client, completed ? "run_won" : "run_end");
        return;
    }
    if (!IsRenownRunInvalid() && g_RunBestWave > g_Stats[client][Stat_BestWave]) g_Stats[client][Stat_BestWave] = g_RunBestWave;
    // A won run counts only for a merc with every wave of its route
    // (wave_credit.inc), not for whoever is here at the end.
    bool mercCompleted = completed && RenownMercCompletedRun(client);
    // Nor do its stars: not for a last-wave join, a spectator or an AFK merc.
    if (!mercCompleted)
    {
        stars = 0;
        ducks = 0;
    }
    AddStat(client, Stat_DucksEarned, ducks);
    if (mercCompleted) AddStat(client, Stat_MissionsCompleted, 1);
    else if (completed) TellRenownRunAfk(client);
    // With no lost wave and no merc death, a flawless victory (mvm_stats.inc).
    if (mercCompleted) CountRenownMvmMissionWon(client);
    if (mercCompleted && RenownUsesStarTimes()) PayRenownRunStarXp(client, stars);
    RecordLeaderboardRun(client, duration, mercCompleted, stars, ducks);
    SavePlayerState(client);
    SyncPlayer(client);
}

// Who leaves mid-run keeps their heads (heads_sack.inc) and the XP for kills
// and time so far (play_xp.inc). Before their last save and sync.
void BankRenownLeavingMerc(int client)
{
    BankRenownLeavingHeadSack(client);
    FinishRenownPlayXp(client);
}

// An Expedition merc who leaves while the run goes on takes their session
// with them: their own waves, stars and ducks (exp_session.inc). One who
// never stood on RED has no session and is just saved. A Gauntlet's is kept for
// their return to the same run (gauntlet_return.inc).
void RecordRenownLeavingExpeditionMerc(int client)
{
    if (!IsRenownPlayer(client) || !g_StateLoaded[client])
    {
        return;
    }
    RenownTrace("expedition_merc_left", "client=%d session=%d waves=%d", client, HasRenownSession(client), GetRenownSessionWaves(client));
    // While the session is still there: the sack is under its run id, and goes
    // with the sync below.
    BankRenownLeavingMerc(client);
    if (HasRenownSession(client))
    {
        EndRenownSession(client, "left");
        return;
    }
    SavePlayerState(client);
    SyncPlayer(client);
}

void RecordLeaderboardRun(int client, int duration, bool completed, int stars, int ducks)
{
    if (IsRenownRunInvalid()) return;
    char waveStars[512];
    waveStars[0] = '\0';
    int waveCount = g_RunBestWave < RENOWN_MAX_WAVE_RECORDS ? g_RunBestWave : RENOWN_MAX_WAVE_RECORDS;
    for (int wave = 0; wave < waveCount; wave++)
    {
        char value[8];
        IntToString(g_WaveStars[wave], value, sizeof(value));
        if (wave > 0) StrCat(waveStars, sizeof(waveStars), ",");
        StrCat(waveStars, sizeof(waveStars), value);
    }
    RecordLeaderboardRow(client, g_RunId, g_RunBestWave, duration, completed, stars, ducks, waveStars, false);
}

// One row of leaderboard_runs. `replace` first removes the merc's row of
// the same run, so a session saved after every wave keeps one row.
void RecordLeaderboardRow(int client, const char[] runId, int reachedWave, int duration, bool completed, int stars, int ducks, const char[] waveStars, bool replace)
{
    // No record of a run played with sv_cheats on (cheats_guard.inc).
    if (g_Database == null || !IsRenownPlayer(client) || IsRenownProgressPaused(client)) return;
    char steamId[32], map[PLATFORM_MAX_PATH], serverId[64], mission[RENOWN_MAX_RUN_MISSION];
    if (!GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true)) return;
    GetRenownMapName(map, sizeof(map));
    GetConVarString(g_CvarServerId, serverId, sizeof(serverId));
    strcopy(mission, sizeof(mission), g_CurrentMission);
    char eSteam[64], eMap[PLATFORM_MAX_PATH], eServer[64], eMission[RENOWN_MAX_RUN_MISSION], eRun[96], eWaveStars[640], query[1400];
    SQL_EscapeString(g_Database, steamId, eSteam, sizeof(eSteam));
    SQL_EscapeString(g_Database, map, eMap, sizeof(eMap));
    SQL_EscapeString(g_Database, serverId, eServer, sizeof(eServer));
    SQL_EscapeString(g_Database, mission, eMission, sizeof(eMission));
    SQL_EscapeString(g_Database, runId, eRun, sizeof(eRun));
    SQL_EscapeString(g_Database, waveStars, eWaveStars, sizeof(eWaveStars));
    FormatEx(query, sizeof(query), "INSERT INTO leaderboard_runs (run_id, steam_id, server_id, map, mode, mission_id, wave, duration_seconds, completed, stars, ducks_earned, wave_stars) VALUES ('%s', '%s', '%s', '%s', '%s', '%s', %d, %d, %d, %d, %d, '%s');", eRun, eSteam, eServer, eMap, GetModeName(), eMission, reachedWave, duration, completed ? 1 : 0, stars, ducks, eWaveStars);
    if (replace)
    {
        char removeQuery[256];
        FormatEx(removeQuery, sizeof(removeQuery), "DELETE FROM leaderboard_runs WHERE run_id = '%s' AND steam_id = '%s';", eRun, eSteam);
        SQL_FastQuery(g_Database, removeQuery);
    }
    SQL_FastQuery(g_Database, query);
}
