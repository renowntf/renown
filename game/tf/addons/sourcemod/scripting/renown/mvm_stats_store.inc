#if defined _RENOWN_MVM_STATS_STORE_INCLUDED
    #endinput
#endif
#define _RENOWN_MVM_STATS_STORE_INCLUDED

// The MvM stats of mvm_stats.inc: read from TF2's scoreboard, kept in SQLite,
// sent with each sync, and one run's share of them for the run debrief.
// Included from mvm_stats.inc.

// TF2's MvM scoreboard numbers (CTFPlayerResource), as this plugin counts
// them. Support on the scoreboard is damage assist, healing assist, damage
// blocked and 25 for each bonus point.
enum RenownMvmScore
{
    MvmScore_TankDamage,
    MvmScore_DamageAssist,
    MvmScore_HealingAssist,
    MvmScore_DamageBlocked,
    MvmScore_BonusPoints,
    MvmScore_Points,
    MvmScore_Count,
};

char g_MvmScoreProps[MvmScore_Count][] =
{
    "m_iDamageBoss",
    "m_iDamageAssist",
    "m_iHealingAssist",
    "m_iDamageBlocked",
    "m_iBonusPoints",
    "m_iTotalScore",
};

RenownMvmStat g_MvmScoreStats[MvmScore_Count] =
{
    MvmStat_TankDamage,
    MvmStat_DamageAssist,
    MvmStat_HealingAssist,
    MvmStat_DamageBlocked,
    MvmStat_BonusPoints,
    MvmStat_Points,
};

#define RENOWN_MVM_BONUS_POINT_SUPPORT 25
#define RENOWN_MVM_SCORE_INTERVAL 1.0

// The run debrief's scoreboard also has these of the older stats
// (game-data's RUN_STAT_KEYS). Damage and healing are TF2's own MvM
// scoreboard columns (tf_hud_mann_vs_machine_scoreboard.cpp).
#define RENOWN_MVM_RUN_OLD_STATS 9
RenownStat g_MvmRunOldStats[RENOWN_MVM_RUN_OLD_STATS] =
{
    Stat_Kills,
    Stat_Deaths,
    Stat_Assists,
    Stat_Damage,
    Stat_Healing,
    Stat_CreditsCollected,
    Stat_DamageTaken,
    Stat_GiantsKilled,
    Stat_TanksDestroyed,
};

// The scoreboard numbers last seen for each merc, under their user ID.
int g_MvmScoreUserId[MAXPLAYERS + 1];
int g_MvmScoreSeen[MAXPLAYERS + 1][MvmScore_Count];
// Each merc's stats when the run (g_LiveRunSerial) started for them.
int g_MvmRunBaseUserId[MAXPLAYERS + 1];
int g_MvmRunBaseSerial[MAXPLAYERS + 1];
int g_MvmRunBase[MAXPLAYERS + 1][MvmStat_Count];
int g_MvmRunBaseOld[MAXPLAYERS + 1][RENOWN_MVM_RUN_OLD_STATS];

void InitRenownMvmScoreboard()
{
    CreateTimer(RENOWN_MVM_SCORE_INTERVAL, Timer_RenownMvmScoreboard, _, TIMER_REPEAT);
}

void ResetRenownMvmScoreboardClient(int client)
{
    g_MvmScoreUserId[client] = 0;
    g_MvmRunBaseUserId[client] = 0;
    g_MvmRunBaseSerial[client] = 0;
}

public Action Timer_RenownMvmScoreboard(Handle timer)
{
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsClientInGame(client) && IsRenownPlayer(client) && g_StateLoaded[client])
        {
            SampleRenownMvmScoreboard(client);
            EnsureRenownMvmRunBase(client);
        }
    }
    return Plugin_Continue;
}

// What a scoreboard number grew by since it was last seen. TF2 starts the
// scoreboard over with a new mission or map; a number below the last one
// grew from 0. A number this build does not publish (-1) grew by nothing.
int RenownMvmScoreDelta(int seen, int now)
{
    if (now <= 0)
    {
        return 0;
    }
    return now >= seen ? now - seen : now;
}

// Adds what the merc's scoreboard grew by. The first look at a merc (a new
// connection) only notes where they stand.
void SampleRenownMvmScoreboard(int client)
{
    if (!IsRenownPlayer(client) || !g_StateLoaded[client] || !IsClientInGame(client))
    {
        return;
    }
    int resource = GetPlayerResourceEntity();
    int userId = GetClientUserId(client);
    bool first = g_MvmScoreUserId[client] != userId;
    g_MvmScoreUserId[client] = userId;
    int support = 0;
    for (RenownMvmScore score = MvmScore_TankDamage; score < MvmScore_Count; score++)
    {
        int now = ReadRenownLiveScore(resource, g_MvmScoreProps[score], client);
        int grown = first ? 0 : RenownMvmScoreDelta(g_MvmScoreSeen[client][score], now);
        g_MvmScoreSeen[client][score] = now < 0 ? 0 : now;
        if (grown <= 0)
        {
            continue;
        }
        AddMvmStat(client, g_MvmScoreStats[score], grown);
        if (score == MvmScore_BonusPoints)
        {
            support = SaturatingAdd(support, grown * RENOWN_MVM_BONUS_POINT_SUPPORT);
        }
        else if (score != MvmScore_TankDamage && score != MvmScore_Points)
        {
            support = SaturatingAdd(support, grown);
        }
    }
    AddMvmStat(client, MvmStat_SupportPoints, support);
}

void EnsureRenownMvmRunBase(int client)
{
    int userId = GetClientUserId(client);
    if (g_MvmRunBaseUserId[client] == userId && g_MvmRunBaseSerial[client] == g_LiveRunSerial)
    {
        return;
    }
    char key[32];
    GetRenownWaveCreditKey(client, key, sizeof(key));
    StartRenownMvmRunBase(client, userId, key);
}

// The run's share starts from now, less what this merc (`key`, their
// SteamID64) had gained in this run before they left (run_totals.inc).
void StartRenownMvmRunBase(int client, int userId, const char[] key)
{
    int gained[MvmStat_Count];
    int gainedOld[RENOWN_MVM_RUN_OLD_STATS];
    GetRenownRunTotals("mvm", key, gained, sizeof(gained));
    GetRenownRunTotals("old", key, gainedOld, sizeof(gainedOld));
    g_MvmRunBaseUserId[client] = userId;
    g_MvmRunBaseSerial[client] = g_LiveRunSerial;
    for (RenownMvmStat stat = MvmStat_TankDamage; stat < MvmStat_Count; stat++)
    {
        g_MvmRunBase[client][stat] = g_MvmStats[client][stat] - gained[stat];
    }
    for (int index = 0; index < RENOWN_MVM_RUN_OLD_STATS; index++)
    {
        g_MvmRunBaseOld[client][index] = g_Stats[client][g_MvmRunOldStats[index]] - gainedOld[index];
    }
}

void KeepRenownMvmRunBase(int client, int userId, const char[] key)
{
    if (g_MvmRunBaseUserId[client] != userId || g_MvmRunBaseSerial[client] != g_LiveRunSerial)
    {
        return;
    }
    int gained[MvmStat_Count];
    int gainedOld[RENOWN_MVM_RUN_OLD_STATS];
    for (RenownMvmStat stat = MvmStat_TankDamage; stat < MvmStat_Count; stat++)
    {
        gained[stat] = RenownMvmGrown(g_MvmRunBase[client][stat], g_MvmStats[client][stat]);
    }
    for (int index = 0; index < RENOWN_MVM_RUN_OLD_STATS; index++)
    {
        gainedOld[index] = RenownMvmGrown(g_MvmRunBaseOld[client][index], g_Stats[client][g_MvmRunOldStats[index]]);
    }
    KeepRenownRunTotals("mvm", key, gained, sizeof(gained));
    KeepRenownRunTotals("old", key, gainedOld, sizeof(gainedOld));
}

int RenownMvmGrown(int base, int now)
{
    return now > base ? now - base : 0;
}

void CreateRenownMvmStatsTable()
{
    SQL_FastQuery(g_Database, "CREATE TABLE IF NOT EXISTS player_mvm_stats (steam_id TEXT NOT NULL, stat TEXT NOT NULL, value INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (steam_id, stat));");
}

void LoadRenownMvmStats(int client, const char[] escapedSteamId)
{
    char query[256];
    FormatEx(query, sizeof(query), "SELECT stat, value FROM player_mvm_stats WHERE steam_id = '%s';", escapedSteamId);
    DBResultSet result = SQL_Query(g_Database, query);
    if (result == null)
    {
        return;
    }
    while (SQL_FetchRow(result))
    {
        char key[32];
        SQL_FetchString(result, 0, key, sizeof(key));
        int stat = FindRenownMvmStat(key);
        int value = SQL_FetchInt(result, 1);
        if (stat != -1 && value > 0)
        {
            g_MvmStats[client][view_as<RenownMvmStat>(stat)] = value;
        }
    }
    delete result;
}

// Inside SavePlayerState's transaction. Only stats with a count are written.
void SaveRenownMvmStats(int client, const char[] escapedSteamId)
{
    SampleRenownMvmScoreboard(client);
    char query[256];
    for (RenownMvmStat stat = MvmStat_TankDamage; stat < MvmStat_Count; stat++)
    {
        if (g_MvmStats[client][stat] <= 0)
        {
            continue;
        }
        FormatEx(query, sizeof(query), "INSERT OR REPLACE INTO player_mvm_stats (steam_id, stat, value) VALUES ('%s', '%s', %d);", escapedSteamId, g_MvmStatJsonNames[stat], g_MvmStats[client][stat]);
        SQL_FastQuery(g_Database, query);
    }
}

#if defined _ripext_included_
// The sync's "stats" gets the MvM stats next to the older ones.
void AddRenownMvmStatsSync(int client, JSONObject stats)
{
    SampleRenownMvmScoreboard(client);
    for (RenownMvmStat stat = MvmStat_TankDamage; stat < MvmStat_Count; stat++)
    {
        // An older API knows no class stats (class_stats.inc).
        if (IsRenownMvmStatSent(stat))
        {
            stats.SetInt(g_MvmStatJsonNames[stat], g_MvmStats[client][stat]);
        }
    }
}

// "run.scoreboard": what each stat grew by in this run, for the debrief.
// Flawless victories are a whole run's result, not a scoreboard number.
void AddRenownMvmRunScoreboard(int client, JSONObject run)
{
    SampleRenownMvmScoreboard(client);
    EnsureRenownMvmRunBase(client);
    JSONObject scoreboard = new JSONObject();
    FillRenownMvmRunScoreboard(client, scoreboard);
    run.Set("scoreboard", scoreboard);
    delete scoreboard;
}

// What each run stat grew by since the merc's run base.
void FillRenownMvmRunScoreboard(int client, JSONObject scoreboard)
{
    for (int index = 0; index < RENOWN_MVM_RUN_OLD_STATS; index++)
    {
        RenownStat stat = g_MvmRunOldStats[index];
        scoreboard.SetInt(g_StatJsonNames[stat], RenownMvmGrown(g_MvmRunBaseOld[client][index], g_Stats[client][stat]));
    }
    for (RenownMvmStat stat = MvmStat_TankDamage; stat < MvmStat_Count; stat++)
    {
        if (stat != MvmStat_FlawlessVictories && IsRenownMvmStatSent(stat))
        {
            scoreboard.SetInt(g_MvmStatJsonNames[stat], RenownMvmGrown(g_MvmRunBase[client][stat], g_MvmStats[client][stat]));
        }
    }
}
#endif
