#if defined _RENOWN_LIVE_INCLUDED
    #endinput
#endif
#define _RENOWN_LIVE_INCLUDED

// The live match report. While mercs are on the server it tells the API every
// few seconds what the match looks like: wave, robots left, and for each merc
// the class, the scoreboard numbers and the contracts that can move here. The
// website shows it to the players of this match on their Play page.
//
// The numbers are the ones on the in-game Mann vs. Machine scoreboard, read
// from the player resource. XP and contract gains are counted from the moment
// a merc joined the run, or their session started (session_totals.inc).

#define RENOWN_LIVE_INTERVAL 5.0
#define RENOWN_LIVE_MAX_CONTRACTS 24
// How long the website keeps saying "overrun" after a failed wave.
#define RENOWN_LIVE_LOST_SECONDS 20
// An API without the live endpoint is asked again after this long.
#define RENOWN_LIVE_RETRY_SECONDS 600
#define RENOWN_LIVE_LOG_SECONDS 60

#define RENOWN_LIVE_OUTCOME_NONE 0
#define RENOWN_LIVE_OUTCOME_WON 1
#define RENOWN_LIVE_OUTCOME_LOST 2

// MvM wave class flags on the objective resource. Support and mission robots
// (snipers, spies, sentry busters) do not count toward the robots left.
#define RENOWN_LIVE_CLASS_NORMAL 1
#define RENOWN_LIVE_CLASS_SUPPORT 2
#define RENOWN_LIVE_CLASS_MISSION 4
#define RENOWN_LIVE_CLASS_MINIBOSS 8

enum
{
    LiveBase_Damage,
    LiveBase_Healing,
    LiveBase_Credits,
    LiveBase_TankDamage,
    LiveBase_Robots,
    LiveBase_Assists,
    LiveBase_Count,
};

int g_LiveOutcome;
int g_LiveOutcomeAt;
bool g_LiveWaveRunning;
int g_LiveClearedWave;
int g_LiveRunSerial = 1;
int g_LiveStartedUnix;
bool g_LiveOccupied;
int g_LiveMutedUntil;
int g_LiveLoggedAt;
// Play time for the website's timer: only while a wave runs, not setup or
// the ready-up wait. Counted on the live timer's tick.
int g_LivePlayedSeconds;
int g_LivePlayedTickAt;
bool g_LivePlayedRunning;

// What a merc had when they joined this run. A slot can change hands, so the
// baseline belongs to one user ID in one run.
int g_LiveBaseUserId[MAXPLAYERS + 1];
int g_LiveBaseSerial[MAXPLAYERS + 1];
int g_LiveBaseXp[MAXPLAYERS + 1];
int g_LiveBaseStats[MAXPLAYERS + 1][LiveBase_Count];
int g_LiveBaseContract[MAXPLAYERS + 1][RENOWN_MAX_CONTRACTS];

#include "renown/run_totals.inc"

public Action Timer_RenownLive(Handle timer)
{
    TickRenownLivePlayTime();
    SyncRenownLiveMatch();
    return Plugin_Continue;
}

bool IsRenownLiveWaveRunning()
{
    return IsRenownMvmRuntime() ? GameRules_GetRoundState() == RoundState_RoundRunning : g_RunActive;
}

// Adds the time since the last tick when a wave ran at either end of it,
// so the count never runs back. A gap of more than 30 s (a hitch, a map
// change) counts for nothing.
void TickRenownLivePlayTime()
{
    int now = GetTime();
    bool running = IsRenownLiveWaveRunning() && g_LiveOutcome != RENOWN_LIVE_OUTCOME_WON;
    if ((running || g_LivePlayedRunning) && g_LivePlayedTickAt > 0)
    {
        int delta = now - g_LivePlayedTickAt;
        if (delta > 0 && delta <= 30)
        {
            g_LivePlayedSeconds += delta;
        }
    }
    g_LivePlayedTickAt = now;
    g_LivePlayedRunning = running;
}

// A new run: every merc starts from what they have now.
void OnRenownLiveRunStarted()
{
    g_LiveRunSerial++;
    g_LiveOutcome = RENOWN_LIVE_OUTCOME_NONE;
    g_LiveWaveRunning = false;
    g_LiveClearedWave = 0;
    g_LiveStartedUnix = GetTime();
    g_LivePlayedSeconds = 0;
    g_LivePlayedRunning = false;
    CarryRenownSessionTotals();
}

void OnRenownLiveWaveStarted(int wave)
{
    g_LiveOutcome = RENOWN_LIVE_OUTCOME_NONE;
    g_LiveWaveRunning = true;
    // The scoreboard starts the wave again at 0 (live_totals.inc).
    SampleRenownLiveScores(wave, false);
    NoteRenownWaveCounting(wave, false);
    // A mission that was reset replays waves it had cleared before.
    if (wave >= 1 && g_LiveClearedWave > wave - 1)
    {
        g_LiveClearedWave = wave - 1;
    }
}

void OnRenownLiveWaveCleared(int wave)
{
    g_LiveWaveRunning = false;
    g_LiveClearedWave = wave;
    SampleRenownLiveScores(wave, true);
    NoteRenownWaveCounting(wave, true);
}

void OnRenownLiveRunWon()
{
    g_LiveWaveRunning = false;
    g_LiveOutcome = RENOWN_LIVE_OUTCOME_WON;
    g_LiveOutcomeAt = GetTime();
}

// A wave an Expedition replays after the robots took it: nothing was lost.
void OnRenownLiveWaveRestarted()
{
    g_LiveWaveRunning = false;
}

// TF2 also sends mvm_wave_failed when a mission is reset with no wave
// running. Only a wave that was being played can be lost.
void OnRenownLiveWaveFailed()
{
    if (g_LiveWaveRunning)
    {
        g_LiveOutcome = RENOWN_LIVE_OUTCOME_LOST;
        g_LiveOutcomeAt = GetTime();
    }
    g_LiveWaveRunning = false;
}

// A merc playing on the mercs' team: the one rule for stats, contracts and
// the radar. The live report also names players still joining
// (IsRenownLivePresent, live_presence.inc).
bool IsRenownLiveMerc(int client)
{
    return client >= 1 && client <= MaxClients && IsClientInGame(client) && !IsClientSourceTV(client) && !IsClientReplay(client) && GetClientTeam(client) == RenownMercTeam();
}

// A scoreboard number of one player, or -1 when this build of TF2 does not
// publish it.
int ReadRenownLiveScore(int resource, const char[] prop, int client)
{
    if (resource <= 0 || !IsValidEntity(resource) || !HasEntProp(resource, Prop_Send, prop))
    {
        return -1;
    }
    int value = GetEntProp(resource, Prop_Send, prop, _, client);
    return value < 0 ? 0 : value;
}

int NonNegativeRenownLive(int value)
{
    return value < 0 ? 0 : value;
}

// The slot's numbers start from now, less what this merc (`key`, their
// SteamID64) had gained in this run before they left (run_totals.inc).
void StartRenownLiveBaseline(int client, int userId, const char[] key, int careerXp)
{
    g_LiveBaseUserId[client] = userId;
    g_LiveBaseSerial[client] = g_LiveRunSerial;
    g_LiveBaseXp[client] = careerXp;
    g_LiveBaseStats[client][LiveBase_Damage] = g_Stats[client][Stat_Damage];
    g_LiveBaseStats[client][LiveBase_Healing] = g_Stats[client][Stat_Healing];
    g_LiveBaseStats[client][LiveBase_Credits] = g_Stats[client][Stat_CreditsCollected];
    g_LiveBaseStats[client][LiveBase_TankDamage] = g_Stats[client][Stat_BossDamage];
    g_LiveBaseStats[client][LiveBase_Robots] = g_Stats[client][Stat_RobotsKilled];
    g_LiveBaseStats[client][LiveBase_Assists] = g_Stats[client][Stat_Assists];
    // The XP comes after the stats.
    int gained[LiveBase_Count + 1];
    if (!GetRenownRunTotals("live", key, gained, sizeof(gained)))
    {
        return;
    }
    g_LiveBaseXp[client] -= gained[LiveBase_Count];
    for (int index = 0; index < LiveBase_Count; index++)
    {
        g_LiveBaseStats[client][index] -= gained[index];
    }
}

void KeepRenownLiveBaseline(int client, int userId, const char[] key, int careerXp)
{
    if (g_LiveBaseUserId[client] != userId || g_LiveBaseSerial[client] != g_LiveRunSerial)
    {
        return;
    }
    int gained[LiveBase_Count + 1];
    gained[LiveBase_Damage] = NonNegativeRenownLive(g_Stats[client][Stat_Damage] - g_LiveBaseStats[client][LiveBase_Damage]);
    gained[LiveBase_Healing] = NonNegativeRenownLive(g_Stats[client][Stat_Healing] - g_LiveBaseStats[client][LiveBase_Healing]);
    gained[LiveBase_Credits] = NonNegativeRenownLive(g_Stats[client][Stat_CreditsCollected] - g_LiveBaseStats[client][LiveBase_Credits]);
    gained[LiveBase_TankDamage] = NonNegativeRenownLive(g_Stats[client][Stat_BossDamage] - g_LiveBaseStats[client][LiveBase_TankDamage]);
    gained[LiveBase_Robots] = NonNegativeRenownLive(g_Stats[client][Stat_RobotsKilled] - g_LiveBaseStats[client][LiveBase_Robots]);
    gained[LiveBase_Assists] = NonNegativeRenownLive(g_Stats[client][Stat_Assists] - g_LiveBaseStats[client][LiveBase_Assists]);
    gained[LiveBase_Count] = NonNegativeRenownLive(careerXp - g_LiveBaseXp[client]);
    KeepRenownRunTotals("live", key, gained, sizeof(gained));
    KeepRenownLiveContracts(client, key);
}

void EnsureRenownLiveBaseline(int client)
{
    int userId = GetClientUserId(client);
    if (g_LiveBaseUserId[client] == userId && g_LiveBaseSerial[client] == g_LiveRunSerial)
    {
        return;
    }
    char key[32];
    GetRenownWaveCreditKey(client, key, sizeof(key));
    RestartRenownLiveBaseline(client, key);
}

// The merc's stats, XP and contracts start from now, less what was kept
// under `key`.
void RestartRenownLiveBaseline(int client, const char[] key)
{
    StartRenownLiveBaseline(client, GetClientUserId(client), key, GetCookieInt(client, g_CookieCareerXp));
    for (int contract = 0; contract < RENOWN_MAX_CONTRACTS; contract++)
    {
        if (contract < g_ContractCount)
        {
            EnsureContractPeriod(client, contract);
        }
        g_LiveBaseContract[client][contract] = g_ContractProgress[client][contract];
    }
    BringBackRenownLiveContracts(client, key);
}

// A merc's TF2 class as the API names it. False while they have none, as in
// spectator or before the first class pick.
bool GetRenownClassId(int client, char[] classId, int maxlen)
{
    int classIndex = view_as<int>(TF2_GetPlayerClass(client));
    if (classIndex < 1 || classIndex > 9)
    {
        return false;
    }
    strcopy(classId, maxlen, g_RenownClassIds[classIndex]);
    return true;
}

// One merc's part in the run so far, for the squad on the end screen of the
// website: damage and healing as on the scoreboard, added up over the run's
// waves (live_totals.inc), and robots destroyed.
// Where this build of TF2 does not publish a scoreboard number, it is what
// this plugin counted since the merc joined the run.
void GetRenownRunPart(int client, int &damage, int &healing, int &robots)
{
    EnsureRenownLiveBaseline(client);
    int resource = GetPlayerResourceEntity();
    damage = AddUpRenownLiveScore(client, LiveScore_Damage, ReadRenownLiveScore(resource, "m_iDamage", client));
    healing = AddUpRenownLiveScore(client, LiveScore_Healing, ReadRenownLiveScore(resource, "m_iHealing", client));
    if (damage < 0) damage = NonNegativeRenownLive(g_Stats[client][Stat_Damage] - g_LiveBaseStats[client][LiveBase_Damage]);
    if (healing < 0) healing = NonNegativeRenownLive(g_Stats[client][Stat_Healing] - g_LiveBaseStats[client][LiveBase_Healing]);
    robots = NonNegativeRenownLive(g_Stats[client][Stat_RobotsKilled] - g_LiveBaseStats[client][LiveBase_Robots]);
}

// True when a contract can move on this map in this mode. It follows what
// the contract dispatcher really checks.
bool IsRenownLiveContractHere(int contract)
{
    return MatchesText(GetModeName(), g_ContractMode[contract]) && MatchesText(g_CurrentMap, g_ContractMap[contract]);
}

// The contracts one merc sees on the website: first the ones that moved in
// this run, then the open ones for this map and the ones already under way.
#if defined _ripext_included_
JSONArray BuildRenownLiveContracts(int client)
{
    JSONArray contracts = new JSONArray();
    int listed = 0;
    for (int pass = 0; pass < 2 && listed < RENOWN_LIVE_MAX_CONTRACTS; pass++)
    {
        for (int contract = 0; contract < g_ContractCount && listed < RENOWN_LIVE_MAX_CONTRACTS; contract++)
        {
            EnsureContractPeriod(client, contract);
            int progress = g_ContractProgress[client][contract];
            // A daily or weekly contract that rolled over starts again at 0.
            if (progress < g_LiveBaseContract[client][contract])
            {
                g_LiveBaseContract[client][contract] = 0;
            }
            int start = g_LiveBaseContract[client][contract];
            bool moved = progress > start;
            if (pass == 0)
            {
                if (!moved)
                {
                    continue;
                }
            }
            else
            {
                if (moved || g_ContractCompleted[client][contract] || !IsRenownLiveContractHere(contract))
                {
                    continue;
                }
                // "" matches only a contract with no map of its own.
                bool mapContract = !MatchesText("", g_ContractMap[contract]);
                if (progress <= 0 && !mapContract)
                {
                    continue;
                }
            }
            JSONObject item = new JSONObject();
            item.SetString("id", g_ContractIds[contract]);
            item.SetInt("progress", progress);
            item.SetInt("startProgress", start);
            contracts.Push(item);
            delete item;
            listed++;
        }
    }
    return contracts;
}
#endif

// Robots still to destroy in this wave and the wave's total. False when the
// map has no MvM wave to count.
bool ReadRenownLiveRobots(int &left, int &total)
{
    int objective = FindRenownObjectiveResource();
    if (objective == -1 || !HasEntProp(objective, Prop_Send, "m_nMannVsMachineWaveEnemyCount") || !HasEntProp(objective, Prop_Send, "m_nMannVsMachineWaveClassCounts") || !HasEntProp(objective, Prop_Send, "m_nMannVsMachineWaveClassFlags"))
    {
        return false;
    }
    total = GetEntProp(objective, Prop_Send, "m_nMannVsMachineWaveEnemyCount");
    if (total <= 0)
    {
        return false;
    }
    static const char countProps[2][] = { "m_nMannVsMachineWaveClassCounts", "m_nMannVsMachineWaveClassCounts2" };
    static const char flagProps[2][] = { "m_nMannVsMachineWaveClassFlags", "m_nMannVsMachineWaveClassFlags2" };
    left = 0;
    for (int table = 0; table < 2; table++)
    {
        if (!HasEntProp(objective, Prop_Send, countProps[table]) || !HasEntProp(objective, Prop_Send, flagProps[table]))
        {
            continue;
        }
        int size = GetEntPropArraySize(objective, Prop_Send, countProps[table]);
        int flagSize = GetEntPropArraySize(objective, Prop_Send, flagProps[table]);
        if (flagSize < size)
        {
            size = flagSize;
        }
        for (int index = 0; index < size; index++)
        {
            int flags = GetEntProp(objective, Prop_Send, flagProps[table], _, index);
            if ((flags & (RENOWN_LIVE_CLASS_NORMAL | RENOWN_LIVE_CLASS_MINIBOSS)) == 0 || (flags & (RENOWN_LIVE_CLASS_SUPPORT | RENOWN_LIVE_CLASS_MISSION)) != 0)
            {
                continue;
            }
            int count = GetEntProp(objective, Prop_Send, countProps[table], _, index);
            if (count > 0)
            {
                left += count;
            }
        }
    }
    if (left > total)
    {
        left = total;
    }
    return true;
}

#include "renown/live_presence.inc"
#include "renown/live_ready.inc"
#include "renown/live_sync.inc"
#include "renown/live_totals.inc"
#include "renown/radar.inc"
#include "renown/contracts_saved.inc"
