#if defined _RENOWN_SYNC_PAYLOAD_INCLUDED
    #endinput
#endif
#define _RENOWN_SYNC_PAYLOAD_INCLUDED

// The parts of one merc's server-sync payload (SyncPlayer in sync.inc): XP
// and levels, stats, contracts and the current run. The inventory parts are
// built next to their tables (tokens.inc, spells.inc). An API older than a
// field refuses the whole sync, so the API ships first.

// Whether a wave of the current run ever started, cleared or lost.
bool g_RunWaveStarted;

// The run's time: only won waves count, from each wave's start to its clear,
// and the wave in play. Setup before wave 1, the breaks between waves, the
// wait after the last one and lost tries (#326) are left out.
int GetRunDurationSeconds()
{
    if (g_RunStartedAt <= 0.0)
    {
        return 0;
    }
    float played = g_RunPlayedSeconds;
    if (g_RunWaveTimed)
    {
        float wave = GetGameTime() - g_WaveStartedAt;
        played += wave > 0.0 ? wave : 0.0;
    }
    int duration = RoundToFloor(played);
    return duration < 0 ? 0 : duration;
}

void ResetRenownRunPlayClock()
{
    g_RunPlayedSeconds = 0.0;
    g_RunWaveTimed = false;
    g_RunWaveStarted = false;
}

// A run is reported from its first wave on: setup alone is no played run
// (renowntf/renown#494). An Expedition merc's own session counts too.
stock bool IsRenownRunReported(int sessionWaves)
{
    return g_RunWaveStarted || sessionWaves > 0;
}

// From BeginRenownWave, once g_WaveStartedAt is set.
void StartRenownRunPlayWave()
{
    g_RunWaveTimed = true;
    if (!g_RunWaveStarted)
    {
        g_RunWaveStarted = true;
        LogMessage("Renown run %s is reported from now on: its first wave started", g_RunId);
    }
}

// The wave was lost: its try is not in the run's time.
void DropRenownRunPlayWave()
{
    g_RunWaveTimed = false;
}

// A wave was cleared, or the run ended: its time is banked.
void EndRenownRunPlayWave()
{
    if (!g_RunWaveTimed)
    {
        return;
    }
    float wave = GetGameTime() - g_WaveStartedAt;
    if (wave > 0.0)
    {
        g_RunPlayedSeconds += wave;
    }
    g_RunWaveTimed = false;
}

#if defined _ripext_included_
// "xp": career and season XP, ranks, levels, grades and the weekly boost.
// This server's own XP only, never GetCareerLevel and the like: those add
// what the merc has on other servers (xp_share.inc says why).
void AddRenownXpSync(int client, JSONObject payload)
{
    RenownOwnXp own;
    GetRenownOwnXpFigures(client, own);
    JSONObject xp = new JSONObject();
    xp.SetInt("career", own.career);
    xp.SetInt("season", own.season);
    xp.SetInt("careerRank", own.careerRank);
    xp.SetInt("careerTier", own.careerTier);
    xp.SetInt("careerXpForLevel", GetCasualXpRequiredForLevel(own.careerLevel));
    xp.SetInt("careerXpToNext", GetCasualXpRequiredForLevel(own.careerLevel + 1));
    char careerGrade[16];
    GetCasualGradeForLevel(own.careerLevel, careerGrade, sizeof(careerGrade));
    xp.SetString("careerGrade", careerGrade);
    xp.SetInt("teamSupport", GetCookieInt(client, g_CookieTeamSupportXp));
    xp.SetInt("spellShards", GetRenownSpellShards(client));
    xp.SetInt("seasonPassLevel", own.seasonLevel);
    xp.SetInt("careerLevel", own.careerLevel);
    xp.SetInt("seasonLevel", own.seasonLevel);
    xp.SetInt("seasonTier", own.seasonTier);
    xp.SetInt("seasonXpForLevel", GetCasualXpRequiredForLevel(own.seasonLevel));
    xp.SetInt("seasonXpToNext", GetCasualXpRequiredForLevel(own.seasonLevel + 1));
    char seasonGrade[16];
    GetCasualGradeForLevel(own.seasonLevel, seasonGrade, sizeof(seasonGrade));
    xp.SetString("seasonGrade", seasonGrade);
    xp.SetInt("weeklyBoostBank", RENOWN_WEEKLY_BOOST_CAP);
    xp.SetInt("weeklyBoostConsumed", g_WeeklyBoostConsumed[client]);
    xp.SetInt("weeklyDailyStreak", GetCookieInt(client, g_CookieWeeklyDailyStreak));
    xp.SetInt("weeklyDailyStreakGoal", RENOWN_WEEKLY_STREAK_GOAL);
    xp.SetBool("weeklyBoostUnlocked", GetCookieInt(client, g_CookieWeeklyBoostUnlocked) == 1);
    payload.Set("xp", xp);
    delete xp;
}

void AddRenownStatsSync(int client, JSONObject payload)
{
    JSONObject stats = new JSONObject();
    for (RenownStat stat = Stat_Kills; stat < Stat_Count; stat++)
    {
        stats.SetInt(g_StatJsonNames[stat], g_Stats[client][stat]);
    }
    // TF2's MvM scoreboard and the stats past the older ones (mvm_stats.inc).
    AddRenownMvmStatsSync(client, stats);
    payload.Set("stats", stats);
    delete stats;
}

// "inventory": what the player owns, so the website shows the real backpack
// and loadout. Only what the player has is listed.
void AddRenownInventorySync(int client, JSONObject payload)
{
    JSONObject inventory = new JSONObject();
    AddRenownTokenInventory(client, inventory);
    AddRenownSpellInventory(client, inventory);
    payload.Set("inventory", inventory);
    delete inventory;
}

void AddRenownContractsSync(int client, JSONObject payload)
{
    JSONArray contracts = new JSONArray();
    for (int contract = 0; contract < g_ContractCount; contract++)
    {
        // A finished period the API has not answered for goes before the
        // current one (contracts_done.inc).
        int progress, period;
        bool completed;
        GetRenownContractReport(client, contract, progress, completed, period);
        JSONObject item = new JSONObject();
        item.SetString("id", g_ContractIds[contract]);
        item.SetInt("progress", progress);
        item.SetBool("completed", completed);
        // The period this progress belongs to. The API pays a completion by
        // it (reportedContractPeriod in contract-payout-period.ts), so a
        // server and an API that turn a day or week at different moments
        // cannot pay one completion twice.
        item.SetInt("period", period);
        contracts.Push(item);
        delete item;
    }
    payload.Set("contracts", contracts);
    delete contracts;
}

// "run": the current run and this merc's part in it, for the squad on the
// website's end screen. classId is left out while the merc has no class, and
// the whole run before its first wave.
void AddRenownRunSync(int client, JSONObject payload, const char[] classId)
{
    if (!HasRenownRunToReport(client) || !IsRenownRunReported(GetRenownSessionWaves(client)))
    {
        return;
    }
    JSONObject run = new JSONObject();
    run.SetString("missionId", g_CurrentMission);
    AddRenownAotSide(run);
    // An Expedition merc's run is their own session (exp_session.inc).
    bool session = HasRenownSession(client);
    if (session)
    {
        AddRenownSessionRunSync(client, run);
    }
    else
    {
        run.SetString("runId", g_RunId);
        run.SetInt("wave", g_RunBestWave);
        run.SetInt("durationSeconds", GetRunDurationSeconds());
        run.SetBool("completed", g_RunCompleted);
        run.SetInt("stars", g_RunStars);
        run.SetInt("ducksEarned", g_RunDucks);
        // Kept, but no clear and no record (timer_invalid.inc). Only sent
        // when it is so.
        if (IsRenownRunInvalid())
        {
            run.SetBool("invalid", true);
        }
    }
    if (classId[0] != '\0')
    {
        run.SetString("classId", classId);
    }
    int runDamage, runHealing, runRobots;
    GetRenownRunPart(client, runDamage, runHealing, runRobots);
    run.SetInt("damage", runDamage);
    run.SetInt("healing", runHealing);
    run.SetInt("robots", runRobots);
    // The merc's MvM scoreboard for this run, or for their session
    // (mvm_stats_store.inc, session_totals.inc).
    AddRenownMvmRunScoreboard(client, run);
    AddRenownRunCanteens(client, run);
    if (session)
    {
        payload.Set("run", run);
        delete run;
        return;
    }
    JSONArray waveStars = new JSONArray();
    int waveCount = g_RunBestWave < RENOWN_MAX_WAVE_RECORDS ? g_RunBestWave : RENOWN_MAX_WAVE_RECORDS;
    for (int wave = 0; wave < waveCount; wave++) waveStars.PushInt(g_WaveStars[wave]);
    run.Set("waveStars", waveStars);
    delete waveStars;
    // The waves this merc cleared and whether the run counts as completed
    // for them (wave_credit.inc).
    AddRenownWaveCreditReport(client, run);
    payload.Set("run", run);
    delete run;
}
#endif
