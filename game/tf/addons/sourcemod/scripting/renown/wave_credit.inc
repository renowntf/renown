#if defined _RENOWN_WAVE_CREDIT_INCLUDED
    #endinput
#endif
#define _RENOWN_WAVE_CREDIT_INCLUDED

// Who cleared a wave, and who completed the run.
//
// A merc gets a wave only when they were on RED when it started
// (mvm_begin_wave, or the rolling start of an Expedition wave) and are still
// on RED, connected, when it is cleared. Leaving RED (spectator, the other
// team), disconnecting or reconnecting loses the wave in play. A failed wave
// counts again from its retry's start. A won run counts for a merc only when
// they have every wave of the run's route: from g_RunStartWave (Blitz starts
// late) to the run's last wave. A merc AFK for most of a wave does not get
// it, and AFK for most of the run it is not theirs (wave_afk.inc).
//
// Kills, credits, healing and the rest still count as they happen. Only what
// pays for clearing goes through here: wavesCleared, missionsCompleted, wave
// and mission contracts (class mastery "Clear N missions" among them), weapon
// mastery clears, the records and the run report (wavesCompleted and
// completedRun, which the API's run stats, mission progress and records read).

// One bit per wave, for RENOWN_MAX_WAVE_RECORDS waves.
#define RENOWN_WAVE_CREDIT_WORDS ((RENOWN_MAX_WAVE_RECORDS + 31) / 32)

int g_WaveCreditBits[MAXPLAYERS + 1][RENOWN_WAVE_CREDIT_WORDS];
// On RED when the wave in play started, and on RED since.
bool g_WaveCreditPresent[MAXPLAYERS + 1];
bool g_WaveCreditOpen;
// The wave in play, from its start.
int g_WaveCreditWave;
// The run the bits belong to. A new run (StartRenownRun) starts them over.
char g_WaveCreditRunId[64];
// The waves of mercs who left during the run, by SteamID64, given back when
// they return. The wave in play when they left is not among them.
StringMap g_WaveCreditAway;
// Who cleared the wave settled last. Unlike the bits it holds past
// RENOWN_MAX_WAVE_RECORDS, which an endless Expedition server goes beyond.
bool g_WaveCreditCleared[MAXPLAYERS + 1];
// Mercs on RED at the last clear who were not there for the whole wave
// (joined or came back mid-wave): they got no credit for it.
int g_WaveCreditLastLate;
// Waves of this run that at least one merc cleared, for the squad's run in
// the sync (exp_session.inc).
int g_WaveCreditRunWaves;

#if defined RENOWN_TESTS
// A test says which slots are mercs on RED, so the rules can be checked
// without players (tests: RenownTest_WaveCredit).
bool g_WaveCreditTesting;
bool g_WaveCreditTestOnRed[MAXPLAYERS + 1];
#endif

// The class each wave was cleared as, for class clears.
#include "renown/wave_classes.inc"
// How long each merc was AFK in each wave.
#include "renown/wave_afk.inc"

void InitRenownWaveCredit()
{
    g_WaveCreditAway = new StringMap();
    InitRenownWaveClasses();
    InitRenownWaveAfk();
    HookEvent("player_team", Event_RenownWaveCreditTeam, EventHookMode_Post);
}

// A merc on RED whose wave can count.
bool IsRenownWaveCreditMerc(int client)
{
#if defined RENOWN_TESTS
    if (g_WaveCreditTesting)
    {
        return client >= 1 && client <= MaxClients && g_WaveCreditTestOnRed[client];
    }
#endif
    return IsRenownRobotMerc(client);
}

void ClearRenownWaveCreditBits(int client)
{
    for (int word = 0; word < RENOWN_WAVE_CREDIT_WORDS; word++)
    {
        g_WaveCreditBits[client][word] = 0;
    }
}

void EnsureRenownWaveCreditRun()
{
    if (StrEqual(g_WaveCreditRunId, g_RunId))
    {
        return;
    }
    strcopy(g_WaveCreditRunId, sizeof(g_WaveCreditRunId), g_RunId);
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        g_WaveCreditPresent[client] = false;
        g_WaveCreditCleared[client] = false;
        ClearRenownWaveCreditBits(client);
    }
    g_WaveCreditOpen = false;
    g_WaveCreditWave = 0;
    g_WaveCreditRunWaves = 0;
    if (g_WaveCreditAway != null)
    {
        g_WaveCreditAway.Clear();
    }
    ResetRenownWaveClasses();
    ResetRenownWaveAfk();
}

bool IsRenownWaveCreditWave(int wave)
{
    return wave >= 1 && wave <= RENOWN_MAX_WAVE_RECORDS;
}

bool RenownMercClearedWave(int client, int wave)
{
    EnsureRenownWaveCreditRun();
    if (client < 1 || client > MaxClients || !IsRenownWaveCreditWave(wave))
    {
        return false;
    }
    return (g_WaveCreditBits[client][(wave - 1) / 32] & (1 << ((wave - 1) % 32))) != 0;
}

// Takes the waves from `wave` on away from every merc, also from those who
// left: they are played again from here (a retry, the mission started over,
// a Blitz jump), so a clear from before does not count for them.
void ForgetRenownWaveCreditFrom(int wave)
{
    if (wave < 1)
    {
        wave = 1;
    }
    ForgetRenownWaveAfkFrom(wave);
    int keep[RENOWN_WAVE_CREDIT_WORDS];
    for (int bit = 0; bit < RENOWN_MAX_WAVE_RECORDS; bit++)
    {
        if (bit < wave - 1)
        {
            keep[bit / 32] |= 1 << (bit % 32);
        }
    }
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        for (int word = 0; word < RENOWN_WAVE_CREDIT_WORDS; word++)
        {
            g_WaveCreditBits[client][word] &= keep[word];
        }
    }
    if (g_WaveCreditAway == null || g_WaveCreditAway.Size == 0)
    {
        return;
    }
    StringMapSnapshot snapshot = g_WaveCreditAway.Snapshot();
    char key[32];
    int saved[RENOWN_WAVE_CREDIT_WORDS];
    for (int index = 0; index < snapshot.Length; index++)
    {
        snapshot.GetKey(index, key, sizeof(key));
        if (!g_WaveCreditAway.GetArray(key, saved, sizeof(saved)))
        {
            continue;
        }
        for (int word = 0; word < RENOWN_WAVE_CREDIT_WORDS; word++)
        {
            saved[word] &= keep[word];
        }
        g_WaveCreditAway.SetArray(key, saved, sizeof(saved));
    }
    delete snapshot;
}

// A wave starts (BeginRenownWave): the mercs on RED now are the ones who can
// clear it.
// A start reported again for the wave in play keeps who was there from its
// first start: a merc who joined since must not slip in (renowntf/renown#258).
void OpenRenownWaveCredit(int wave)
{
    EnsureRenownWaveCreditRun();
    bool again = g_WaveCreditOpen && g_WaveCreditWave == wave;
    ForgetRenownWaveCreditFrom(wave);
    g_WaveCreditOpen = true;
    g_WaveCreditWave = wave;
    if (!again)
    {
        OpenRenownWaveAfk();
    }
    for (int client = 1; client <= MaxClients; client++)
    {
        bool onRed = IsRenownWaveCreditMerc(client);
        g_WaveCreditPresent[client] = again ? g_WaveCreditPresent[client] && onRed : onRed;
    }
    RenownTrace("wave_credit_open", "wave=%d again=%d", wave, again);
}

// The wave is cleared: each merc who was on RED at its start and still is
// gets it, and wavesCleared. `clearedWave` is the wave the rest of the plugin
// counts this clear as; the wave seen at the start stands in when it has none.
// Returns the wave credited, or 0 when no wave was in play (it was credited
// already, it failed, or its start was never seen).
int SettleRenownWaveCredit(int clearedWave)
{
    EnsureRenownWaveCreditRun();
    if (!g_WaveCreditOpen)
    {
        return 0;
    }
    int wave = clearedWave >= 1 ? clearedWave : g_WaveCreditWave;
    g_WaveCreditOpen = false;
    int credited = 0;
    int late = 0;
    for (int client = 1; client <= MaxClients; client++)
    {
        bool onRed = IsRenownWaveCreditMerc(client);
        bool there = g_WaveCreditPresent[client] && onRed;
        g_WaveCreditCleared[client] = there && !SettleRenownWaveAfk(client, wave);
        if (onRed && !g_WaveCreditPresent[client])
        {
            late++;
        }
        if (g_WaveCreditCleared[client])
        {
            if (IsRenownWaveCreditWave(wave))
            {
                g_WaveCreditBits[client][(wave - 1) / 32] |= 1 << ((wave - 1) % 32);
                RecordRenownWaveClass(client, wave);
            }
            AddStat(client, Stat_WavesCleared, 1);
            // Before the session below, which may send its sync at once.
            if (credited == 0)
            {
                g_WaveCreditRunWaves++;
            }
            // An Expedition merc's own session counts it (exp_session.inc).
            OnRenownSessionWaveSurvived(client);
            credited++;
        }
        g_WaveCreditPresent[client] = false;
    }
    g_WaveCreditLastLate = late;
    RenownTrace("wave_credit_clear", "wave=%d mercs=%d late=%d", wave, credited, g_WaveCreditLastLate);
    LogRenownWaveCredit(wave, credited, g_WaveCreditLastLate);
    return wave;
}

// "Renown wave 3 clear on cp_foundry: credited 4 BLU merc(s) there for ...":
// the team is BLU on an AOT Attack mission (#268), RED everywhere else.
void FormatRenownWaveCreditLine(char[] buffer, int maxlen, int wave, int credited, int late, int team)
{
    FormatEx(buffer, maxlen, "Renown wave %d clear on %s: credited %d %s merc(s) there for the whole wave, not %d who came mid-wave", wave, g_CurrentMap, credited, team == view_as<int>(TFTeam_Blue) ? "BLU" : "RED", late);
}

// One line in the server log per clear, the proof of who got it.
void LogRenownWaveCredit(int wave, int credited, int late)
{
#if defined RENOWN_TESTS
    if (g_WaveCreditTesting)
    {
        return;
    }
#endif
    char line[256];
    FormatRenownWaveCreditLine(line, sizeof(line), wave, credited, late, RenownMercTeam());
    LogMessage("%s", line);
}

// A failed wave: nobody gets it. The retry opens it again.
void CloseRenownWaveCredit()
{
    EnsureRenownWaveCreditRun();
    g_WaveCreditOpen = false;
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        g_WaveCreditPresent[client] = false;
    }
}

// The merc left RED (spectator, the other team): the wave in play is lost.
void RenownWaveCreditLeftRed(int client)
{
    if (client >= 1 && client <= MaxClients)
    {
        g_WaveCreditPresent[client] = false;
    }
}

public void Event_RenownWaveCreditTeam(Event event, const char[] name, bool dontBroadcast)
{
    if (event.GetBool("disconnect") || event.GetInt("team") != RenownMercTeam())
    {
        RenownWaveCreditLeftRed(GetClientOfUserId(event.GetInt("userid")));
    }
}

// The merc leaves the server. The wave in play is lost; the waves they have
// are kept under `key` (their SteamID64) for the rest of the run.
void RenownWaveCreditClientLeft(int client, const char[] key)
{
    EnsureRenownWaveCreditRun();
    if (client < 1 || client > MaxClients)
    {
        return;
    }
    g_WaveCreditPresent[client] = false;
    bool holds = false;
    for (int word = 0; word < RENOWN_WAVE_CREDIT_WORDS; word++)
    {
        holds = holds || g_WaveCreditBits[client][word] != 0;
    }
    if (holds && key[0] != '\0' && g_WaveCreditAway != null)
    {
        g_WaveCreditAway.SetArray(key, g_WaveCreditBits[client], RENOWN_WAVE_CREDIT_WORDS);
        SaveRenownWaveClasses(client, key);
    }
    SaveRenownWaveAfk(client, key);
    ClearRenownWaveCreditBits(client);
    ClearRenownWaveClasses(client);
    ClearRenownWaveAfk(client);
}

// A new connection in the slot: it never has the wave in play.
void RenownWaveCreditClientJoined(int client)
{
    EnsureRenownWaveCreditRun();
    if (client < 1 || client > MaxClients)
    {
        return;
    }
    g_WaveCreditPresent[client] = false;
    g_WaveCreditCleared[client] = false;
    ClearRenownWaveCreditBits(client);
    ClearRenownWaveClasses(client);
    ClearRenownWaveAfk(client);
}

// Gives a returning merc the waves they cleared earlier in the run.
void RestoreRenownWaveCredit(int client, const char[] key)
{
    EnsureRenownWaveCreditRun();
    RestoreRenownWaveAfk(client, key);
    int saved[RENOWN_WAVE_CREDIT_WORDS];
    if (client < 1 || client > MaxClients || key[0] == '\0' || g_WaveCreditAway == null || !g_WaveCreditAway.GetArray(key, saved, sizeof(saved)))
    {
        return;
    }
    for (int word = 0; word < RENOWN_WAVE_CREDIT_WORDS; word++)
    {
        g_WaveCreditBits[client][word] |= saved[word];
    }
    RestoreRenownWaveClasses(client, key, saved);
    g_WaveCreditAway.Remove(key);
}

bool GetRenownWaveCreditKey(int client, char[] key, int maxlen)
{
    key[0] = '\0';
    return client >= 1 && client <= MaxClients && IsClientConnected(client) && !IsFakeClient(client) && GetClientAuthId(client, AuthId_SteamID64, key, maxlen, true);
}

// From OnClientPutInServer, OnClientAuthorized and OnClientDisconnect.
void RenownWaveCreditClientPutInServer(int client)
{
    RenownWaveCreditClientJoined(client);
    char key[32];
    if (GetRenownWaveCreditKey(client, key, sizeof(key)))
    {
        RestoreRenownWaveCredit(client, key);
    }
}

void RenownWaveCreditClientAuthorized(int client)
{
    char key[32];
    if (IsClientInGame(client) && GetRenownWaveCreditKey(client, key, sizeof(key)))
    {
        RestoreRenownWaveCredit(client, key);
    }
}

void RenownWaveCreditClientDisconnect(int client)
{
    char key[32];
    GetRenownWaveCreditKey(client, key, sizeof(key));
    RenownWaveCreditClientLeft(client, key);
    // Their run's numbers wait for them too.
    RenownRunTotalsClientDisconnect(client);
}

// The last wave the squad began in this run, 0 before its first one.
int GetRenownRunWaveBegun()
{
    return StrEqual(g_WaveCreditRunId, g_RunId) ? g_WaveCreditWave : 0;
}

int GetRenownRunWavesCleared()
{
    EnsureRenownWaveCreditRun();
    return g_WaveCreditRunWaves;
}

// The run's route: its first wave (late for Blitz) to its last.
int GetRenownRouteFirstWave()
{
    return g_RunStartWave > 1 ? g_RunStartWave : 1;
}

int GetRenownRouteLastWave()
{
    return g_RunBestWave < RENOWN_MAX_WAVE_RECORDS ? g_RunBestWave : RENOWN_MAX_WAVE_RECORDS;
}

// True when the merc has every wave of the run's route, or was there but AFK
// for it, and was not AFK for most of the run. This is what makes a
// won run count for them: missions, mission contracts, weapon mastery clears,
// star XP, records. A run with a cheat counts for nobody (timer_invalid.inc,
// renowntf/renown#485). Read it at mvm_mission_complete or after the run ended.
bool RenownMercCompletedRun(int client)
{
    int first = GetRenownRouteFirstWave();
    int last = GetRenownRouteLastWave();
    if (client < 1 || client > MaxClients || last < first || IsRenownRunInvalid() || IsRenownRunAfk(client))
    {
        return false;
    }
    for (int wave = first; wave <= last; wave++)
    {
        if (!RenownMercClearedWave(client, wave) && !WasRenownWaveAfk(client, wave))
        {
            return false;
        }
    }
    return true;
}

// The game ended a wave nobody played (EventMvmWaveComplete): the mercs who
// cleared the wave before it earn nothing from its event.
void ForgetRenownWaveCleared()
{
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        g_WaveCreditCleared[client] = false;
    }
}

// Whether an event's credit goes to this merc. Wave clears go to the mercs
// who cleared that wave, a mission's to the mercs who completed the run;
// every other event is not gated here.
bool RenownMercEarnsEventCredit(int client, const char[] eventName)
{
    if (StrEqual(eventName, "mvm_wave_complete", false))
    {
        EnsureRenownWaveCreditRun();
        return client >= 1 && client <= MaxClients && g_WaveCreditCleared[client];
    }
    if (StrEqual(eventName, "mvm_mission_complete", false))
    {
        return RenownMercCompletedRun(client);
    }
    return true;
}

#if defined _ripext_included_
// The run report's part: the waves this merc cleared in the run, the class
// they cleared each as, and whether the run counts as completed for them.
void AddRenownWaveCreditReport(int client, JSONObject run)
{
    JSONArray waves = new JSONArray();
    int last = GetRenownRouteLastWave();
    for (int wave = 1; wave <= last; wave++)
    {
        if (RenownMercClearedWave(client, wave))
        {
            waves.PushInt(wave);
        }
    }
    run.Set("wavesCompleted", waves);
    delete waves;
    AddRenownWaveClassesReport(client, run, last);
    run.SetBool("completedRun", g_RunCompleted && RenownMercCompletedRun(client));
    AddRenownAfkReport(client, run);
}
#endif

#include "renown/wave_credit_tests.inc"
