#if defined _RENOWN_EXP_SESSION_INCLUDED
    #endinput
#endif
#define _RENOWN_EXP_SESSION_INCLUDED

// Free-for-all Expeditions: each merc's own run, their session. A server
// that never ends must not give a new joiner wave 200, nor credit for waves
// they did not play. A session starts when the merc is first on RED in the
// run and holds:
//   waves    the waves they survived on RED (wave credit, wave_credit.inc)
//   peak     the highest threat while they were here
//   time     seconds since they joined
// Stars, ducks, best wave, contracts and the run rows read these, never the
// server's wave. It is saved after every cleared wave (a crash loses at most
// one), and closed when the merc leaves, the map changes or the run ends.

int g_ExpSessionUserId[MAXPLAYERS + 1];
int g_ExpSessionStartedAt[MAXPLAYERS + 1];
int g_ExpSessionWaves[MAXPLAYERS + 1];
int g_ExpSessionPeakThreat[MAXPLAYERS + 1];
int g_ExpSessionDucksPaid[MAXPLAYERS + 1];
char g_ExpSessionRunId[MAXPLAYERS + 1][64];

bool HasRenownSession(int client)
{
    return client >= 1 && client <= MaxClients && g_ExpSessionUserId[client] != 0 && IsClientInGame(client) && g_ExpSessionUserId[client] == GetClientUserId(client);
}

void ClearRenownSession(int client)
{
    g_ExpSessionUserId[client] = 0;
    g_ExpSessionStartedAt[client] = 0;
    g_ExpSessionWaves[client] = 0;
    g_ExpSessionPeakThreat[client] = 0;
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
    if (!IsRenownThreatActive())
    {
        return g_Wave;
    }
    int waves = GetRenownSessionWaves(client);
    return waves > 0 ? waves : 1;
}

void BeginRenownSession(int client)
{
    if (!IsRenownThreatActive() || !g_RunActive || HasRenownSession(client) || !IsRenownRobotMerc(client) || !g_StateLoaded[client])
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
    g_ExpSessionPeakThreat[client] = g_RenownThreat;
    FormatRenownSessionRunId(g_ExpSessionRunId[client], sizeof(g_ExpSessionRunId[]), g_CurrentMap, g_ExpSessionStartedAt[client]);
    if (IsRenownGauntletRun())
    {
        // The squad shares one run: one match, one row each on the boards.
        strcopy(g_ExpSessionRunId[client], sizeof(g_ExpSessionRunId[]), g_RunId);
    }
    RenownTrace("session_start", "client=%d run=%s threat=%d", client, g_ExpSessionRunId[client], g_RenownThreat);
    if (IsRenownEndlessRun())
    {
        RenownChat(client, "Session started: survive as long as you can");
    }
    else if (IsRenownOneWaveRun())
    {
        RenownChat(client, "Session started: win the mission before the clock runs out");
    }
    else if (!IsRenownGauntletRun())
    {
        RenownChat(client, "Session started: every wave you clear counts");
    }
}

// Every rules tick: mercs on RED without a session get one.
void TickRenownSessions()
{
    if (!IsRenownThreatActive() || !g_RunActive)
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

void NoteRenownSessionsThreat(int threat)
{
    for (int client = 1; client <= MaxClients; client++)
    {
        if (HasRenownSession(client) && IsRenownRobotMerc(client) && threat > g_ExpSessionPeakThreat[client])
        {
            g_ExpSessionPeakThreat[client] = threat;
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
    if (g_RenownThreat > g_ExpSessionPeakThreat[client])
    {
        g_ExpSessionPeakThreat[client] = g_RenownThreat;
    }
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
    RenownTrace("session_save", "client=%d waves=%d peak=%d stars=%d seconds=%d", client, waves, g_ExpSessionPeakThreat[client], stars, GetRenownSessionSeconds(client));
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
    RenownTrace("session_end", "client=%d why=%s waves=%d peak=%d seconds=%d", client, why, g_ExpSessionWaves[client], g_ExpSessionPeakThreat[client], GetRenownSessionSeconds(client));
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
    ClearRenownSession(client);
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
    run.SetInt("peakThreat", g_ExpSessionPeakThreat[client]);
    if (IsRenownGauntletRun())
    {
        // The Gauntlet board's depth: the waves the squad had cleared.
        run.SetInt("depth", GetRenownGauntletDepth());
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
    return IsRenownThreatActive() && (StrEqual(field, "wave", false) || StrEqual(field, "wave_index", false));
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
