#if defined _RENOWN_EXP_SESSION_INCLUDED
    #endinput
#endif
#define _RENOWN_EXP_SESSION_INCLUDED

// Free-for-all Expeditions: each merc's own run, their session. A server
// that never ends must not give a new joiner wave 200, nor credit for waves
// they did not play. A session starts when the merc is first on RED in the
// run and holds:
//   waves    the waves they survived on RED (wave credit, wave_credit.inc)
//   time     seconds since they joined; in endless survival without those off
//            RED or AFK, as "Longest run" is a record (mode-records.ts)
// Stars, ducks, best wave, contracts and the run rows read these, never the
// server's wave. It is saved after every cleared wave (a crash loses at most
// one), and closed when the merc leaves, the map changes or the run ends. A
// merc who comes back starts a new session; only a Gauntlet's goes on from
// where they left (gauntlet_return.inc).

int g_ExpSessionUserId[MAXPLAYERS + 1];
// Moves on while a merc's time does not count, so the time stands still.
int g_ExpSessionStartedAt[MAXPLAYERS + 1];
// When StepRenownSessionClock last looked.
int g_ExpSessionCheckedAt[MAXPLAYERS + 1];
int g_ExpSessionWaves[MAXPLAYERS + 1];
int g_ExpSessionDucksPaid[MAXPLAYERS + 1];
char g_ExpSessionRunId[MAXPLAYERS + 1][64];

bool HasRenownSession(int client)
{
    return client >= 1 && client <= MaxClients && g_ExpSessionUserId[client] != 0 && IsClientInGame(client) && g_ExpSessionUserId[client] == GetClientUserId(client);
}

// Whether a sync has a run of this merc to report. In an Expedition or a
// Gauntlet only the session is one: before it starts and after it is closed
// the server's own run is not theirs, and it would go over their row (#517).
bool HasRenownRunToReport(int client)
{
    return !IsRenownExpeditionMode() || HasRenownSession(client);
}

void ClearRenownSession(int client)
{
    g_ExpSessionUserId[client] = 0;
    g_ExpSessionStartedAt[client] = 0;
    g_ExpSessionCheckedAt[client] = 0;
    g_ExpSessionWaves[client] = 0;
    g_ExpSessionDucksPaid[client] = 0;
    g_ExpSessionRunId[client][0] = '\0';
}

int GetRenownSessionWaves(int client)
{
    return HasRenownSession(client) ? g_ExpSessionWaves[client] : 0;
}

int GetRenownSessionSeconds(int client)
{
    int seconds = HasRenownSession(client) ? GetTime() - g_ExpSessionStartedAt[client] : 0;
    return seconds > 0 ? seconds : 0;
}

int GetRenownSessionStars(int client)
{
    return RenownSessionStarsFor(GetRenownSessionWaves(client));
}

// The wave a merc is on, for best wave and contract wave filters: their own
// in an Expedition (waves survived, at least 1), the server's elsewhere.
int GetRenownMercWave(int client)
{
    if (!IsRenownExpeditionMode())
    {
        return g_Wave;
    }
    int waves = GetRenownSessionWaves(client);
    return waves > 0 ? waves : 1;
}

void BeginRenownSession(int client)
{
    if (!IsRenownExpeditionMode() || !g_RunActive || HasRenownSession(client) || !IsRenownRobotMerc(client) || !g_StateLoaded[client])
    {
        return;
    }
    // A Gauntlet's sessions are its squad's runs (gauntlet_rewards.inc).
    if (IsRenownGauntletRun() && !IsRenownGauntletSquad(client))
    {
        return;
    }
    ClearRenownSession(client);
    g_ExpSessionUserId[client] = GetClientUserId(client);
    g_ExpSessionStartedAt[client] = GetTime();
    g_ExpSessionCheckedAt[client] = g_ExpSessionStartedAt[client];
    FormatRenownSessionRunId(g_ExpSessionRunId[client], sizeof(g_ExpSessionRunId[]), g_CurrentMap, g_ExpSessionStartedAt[client]);
    if (IsRenownGauntletRun())
    {
        // The squad shares one run: one match, one row each on the boards.
        strcopy(g_ExpSessionRunId[client], sizeof(g_ExpSessionRunId[]), g_RunId);
        // A merc who left this run goes on from what they had.
        char key[32];
        GetRenownWaveCreditKey(client, key, sizeof(key));
        ResumeRenownGauntletSession(client, key);
    }
    else
    {
        StartRenownSessionTotals(client, "");
    }
    RenownTrace("session_start", "client=%d run=%s", client, g_ExpSessionRunId[client]);
    if (IsRenownEndlessRun())
    {
        RenownChat(client, "Session started: survive as long as you can");
    }
    else if (IsRenownOneWaveRun())
    {
        RenownChat(client, "Session started: win before the clock runs out");
    }
    else if (!IsRenownGauntletRun())
    {
        RenownChat(client, "Session started: every wave you clear counts");
    }
}

// One look at a session's clock. `counts`: the merc is on RED and not AFK.
void StepRenownSessionClock(int client, int now, bool counts)
{
    int passed = now - g_ExpSessionCheckedAt[client];
    g_ExpSessionCheckedAt[client] = now;
    if (!counts && passed > 0)
    {
        g_ExpSessionStartedAt[client] += passed;
    }
}

// Every rules tick: the time of the sessions, and mercs on RED without a
// session get one.
void TickRenownSessions()
{
    if (!IsRenownExpeditionMode())
    {
        return;
    }
    // A Gauntlet, a Raid and the like have a clock of their own.
    bool survival = GetRenownRunObjective() == RenownObjective_None;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (HasRenownSession(client))
        {
            StepRenownSessionClock(client, GetTime(), !survival || (IsRenownRobotMerc(client) && !IsRenownMercIdle(client)));
        }
    }
    if (!g_RunActive)
    {
        return;
    }
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!HasRenownSession(client))
        {
            BeginRenownSession(client);
        }
    }
}

// The merc was on RED from this wave's start to its clear (wave_credit.inc).
void OnRenownSessionWaveSurvived(int client)
{
    if (!HasRenownSession(client))
    {
        return;
    }
    g_ExpSessionWaves[client]++;
    // A Gauntlet merc's wave: boss waves and its contracts.
    OnRenownGauntletMercWaveCleared(client);
    CheckpointRenownSession(client);
}

// Counts new stars, keeps the best wave, writes the run row, then
// saves and syncs. Safe to call again: it only ever adds what is new.
void CheckpointRenownSession(int client)
{
    if (!HasRenownSession(client) || !g_StateLoaded[client])
    {
        return;
    }
    int waves = g_ExpSessionWaves[client];
    int stars = RenownSessionStarsFor(waves);
    if (stars > g_ExpSessionDucksPaid[client])
    {
        AddStat(client, Stat_DucksEarned, stars - g_ExpSessionDucksPaid[client]);
        g_ExpSessionDucksPaid[client] = stars;
        RenownPlayClientSound(client, RENOWN_SOUND_TOKEN_PICKUP);
        if (IsRenownOneWaveRun())
        {
            char played[16];
            FormatRenownOneWaveTime(GetRenownSessionSeconds(client), played, sizeof(played));
            RenownChat(client, "Survived {value}%s{reset}: a duck for you", played);
        }
        else
        {
            RenownChat(client, "Session: waves {value}%d{reset}, stars {value}%d{reset}", waves, stars);
        }
    }
    if (waves > g_Stats[client][Stat_BestWave])
    {
        g_Stats[client][Stat_BestWave] = waves;
    }
    char waveStars[512];
    FormatRenownSessionWaveStars(waves, waveStars, sizeof(waveStars));
    RecordLeaderboardRow(client, g_ExpSessionRunId[client], waves, GetRenownSessionSeconds(client), false, stars, g_ExpSessionDucksPaid[client], waveStars, true);
    RenownTrace("session_save", "client=%d waves=%d stars=%d seconds=%d", client, waves, stars, GetRenownSessionSeconds(client));
    SavePlayerState(client);
    SyncPlayer(client);
}

// Wave stars are kept for the last RENOWN_MAX_WAVE_RECORDS waves of a
// session: this is the first of them.
int GetRenownSessionFirstStarWave(int waves)
{
    return waves > RENOWN_MAX_WAVE_RECORDS ? waves - RENOWN_MAX_WAVE_RECORDS + 1 : 1;
}

// "1,1,..." the stars the session had after each of those waves.
void FormatRenownSessionWaveStars(int waves, char[] buffer, int maxlen)
{
    buffer[0] = '\0';
    int first = GetRenownSessionFirstStarWave(waves);
    for (int wave = first; wave <= waves; wave++)
    {
        char value[8];
        IntToString(RenownSessionStarsFor(wave), value, sizeof(value));
        if (wave > first)
        {
            StrCat(buffer, maxlen, ",");
        }
        StrCat(buffer, maxlen, value);
    }
}

// The merc leaves, the map changes or the run ends: the session is saved one
// last time and closed.
void EndRenownSession(int client, const char[] why)
{
    if (!HasRenownSession(client))
    {
        return;
    }
    // A Gauntlet pays the run's XP now, before the last save and sync.
    SettleRenownGauntletMerc(client, why);
    CheckpointRenownSession(client);
    RenownTrace("session_end", "client=%d why=%s waves=%d seconds=%d", client, why, g_ExpSessionWaves[client], GetRenownSessionSeconds(client));
    int seconds = GetRenownSessionSeconds(client);
    if (IsRenownOneWaveRun())
    {
        char played[16];
        FormatRenownOneWaveTime(seconds, played, sizeof(played));
        RenownChat(client, "Session over: you survived {value}%s{reset}", played);
    }
    else
    {
        RenownChat(client, "Session: waves {value}%d{reset}, stars {value}%d{reset}, time %d:%02d", g_ExpSessionWaves[client], GetRenownSessionStars(client), seconds / 60, seconds % 60);
    }
    // For a merc who comes back to this Gauntlet run (gauntlet_return.inc).
    char key[32];
    GetRenownWaveCreditKey(client, key, sizeof(key));
    KeepRenownGauntletSession(client, key);
    // Their end screen shows this session (end_screen.inc).
    KeepRenownEndScreenRun(client, g_ExpSessionRunId[client]);
    ClearRenownSession(client);
}

// The run ended as won and it was theirs from its start: a Raid, an Escort, a
// Civilian or a Defend the Fort run. The session itself is never a completed
// run, as it clears no mission; the API gets the win apart (#948).
bool HasRenownSessionWonRun(int client)
{
    // One wave with something to win; an endless Expedition has nothing.
    bool winnable = IsRenownOneWaveRun() && GetRenownRunObjective() != RenownObjective_None;
    return HasRenownSession(client) && g_RunCompleted && winnable && RenownMercCompletedRun(client);
}

#if defined _ripext_included_
// The "run" of the sync for a merc in a session: their own run id, waves,
// time and stars. No wavesCompleted: every wave of a session is one they
// survived, so the API counts it whole for records.
void AddRenownSessionRunSync(int client, JSONObject run)
{
    int waves = g_ExpSessionWaves[client];
    run.SetString("runId", g_ExpSessionRunId[client]);
    run.SetInt("wave", waves);
    run.SetInt("durationSeconds", GetRenownSessionSeconds(client));
    run.SetBool("completed", false);
    run.SetInt("stars", RenownSessionStarsFor(waves));
    run.SetInt("ducksEarned", g_ExpSessionDucksPaid[client]);
    int wonSeconds = GetRunDurationSeconds();
    if (wonSeconds > 0 && HasRenownSessionWonRun(client))
    {
        // The squad's run and its time, one for all its mercs.
        JSONObject win = new JSONObject();
        win.SetString("runId", g_RunId);
        win.SetInt("seconds", wonSeconds);
        run.Set("objectiveWin", win);
        delete win;
    }
    if (IsRenownGauntletRun())
    {
        // The Gauntlet board's depth: the waves the squad had cleared.
        run.SetInt("depth", GetRenownGauntletReportDepth());
        // Staff changed the fight: saved, but not on the board (#694).
        if (IsRenownRunInvalid())
        {
            run.SetBool("invalid", true);
        }
        // The generated mission it played; none for a stock one.
        char seed[16];
        if (GetRenownGauntletRunSeed(seed, sizeof(seed)))
        {
            run.SetString("seed", seed);
        }
    }
    else
    {
        // This run id is the merc's own: the API counts the squad's run once
        // by this (renowntf/renown#1202). A Gauntlet's sessions share theirs.
        JSONObject squad = new JSONObject();
        squad.SetString("runId", g_RunId);
        squad.SetInt("waves", GetRenownRunWavesCleared());
        run.Set("squadRun", squad);
        delete squad;
    }
    JSONArray waveStars = new JSONArray();
    for (int wave = GetRenownSessionFirstStarWave(waves); wave <= waves; wave++)
    {
        waveStars.PushInt(RenownSessionStarsFor(wave));
    }
    run.Set("waveStars", waveStars);
    delete waveStars;
}
#endif

// A contract's "wave" filter in an Expedition is about the merc, like the
// class filters: it is checked for each credited merc against their own
// session (contracts_index.inc), never against the server's wave.
bool IsRenownMercWaveFilter(const char[] field)
{
    return IsRenownExpeditionMode() && (StrEqual(field, "wave", false) || StrEqual(field, "wave_index", false));
}

bool RenownContractFitsMercWave(int contract, int client)
{
    char actual[16];
    IntToString(GetRenownMercWave(client), actual, sizeof(actual));
    for (int filter = 0; filter < RENOWN_MAX_CONTRACT_FILTERS; filter++)
    {
        if (IsRenownMercWaveFilter(g_ContractFilterFields[contract][filter]) && !MatchesText(actual, g_ContractFilterValues[contract][filter]))
        {
            return false;
        }
    }
    return true;
}
