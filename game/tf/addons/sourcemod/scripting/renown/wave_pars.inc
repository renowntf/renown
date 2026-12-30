#if defined _RENOWN_WAVE_PARS_INCLUDED
    #endinput
#endif
#define _RENOWN_WAVE_PARS_INCLUDED

// Star times for Missions, Blitz and Elite Ops: each wave's par comes from
// its popfile, estimated by tools/wave-pars.ts (the data is in
// wave_pars.generated.inc), and the stars from how the clear time compares.
// Same rules as packages/game-data/src/wave-pars.ts:
//
//   par = blend(spawn schedule, health / (squad x merc damage)) + the walk
//   5 stars at or under par, 4 up to 1.25 x, 3 up to 1.5 x, 2 up to 2 x,
//   1 for any slower clear.
//
// The squad is the mercs on RED, averaged over the wave (1 to 10). A popfile
// the tool never saw (a Workshop map) is estimated from the wave's enemy
// count. A Bot Multiplier is read from that count too: more robots than the
// popfile names stretch the damage part.
//
// A mission's stars compare its cleared waves' time with the sum of their
// pars. Each wave star pays renown_star_wave_xp, each mission star
// renown_star_run_xp, to the mercs credited with the wave or the mission
// (wave_credit.inc). Expeditions keep their stars per ten waves
// (exp_rules.inc), and Attack on Teufort keeps fixed times
// (leaderboards.inc): neither has a par.

#include "renown/wave_pars.generated.inc"

ConVar g_CvarStarWaveXp;
ConVar g_CvarStarRunXp;

// Per wave of the run (0-based): its par and the seconds its clear took.
int g_WavePars[RENOWN_MAX_WAVE_RECORDS];
int g_WaveClearSeconds[RENOWN_MAX_WAVE_RECORDS];
// The squad over the wave in play: the sum of the samples and their count.
int g_WaveSquadSum;
int g_WaveSquadSamples;
// The wave's enemy count when it started, 0 when it could not be read.
int g_WaveEnemies;

void CreateRenownWaveParConVars()
{
    g_CvarStarWaveXp = CreateConVar("renown_star_wave_xp", "25", "XP for each star of a cleared wave (Missions, Blitz, Elite Ops)", FCVAR_NOTIFY, true, 0.0, true, 1000.0);
    g_CvarStarRunXp = CreateConVar("renown_star_run_xp", "100", "XP for each star of a finished mission", FCVAR_NOTIFY, true, 0.0, true, 5000.0);
}

// The run starts over: no wave has a par or a time yet.
void ResetRenownWavePars()
{
    for (int index = 0; index < RENOWN_MAX_WAVE_RECORDS; index++)
    {
        g_WavePars[index] = 0;
        g_WaveClearSeconds[index] = 0;
    }
    g_WaveSquadSum = 0;
    g_WaveSquadSamples = 0;
    g_WaveEnemies = 0;
}

// Whether this run's stars come from star times.
bool RenownUsesStarTimes()
{
    return g_Mode == Mode_Rift;
}

// ---- The rules ---------------------------------------------------------------

float RenownMercDps(int wave)
{
    float grown = RENOWN_PAR_DPS + RENOWN_PAR_DPS_PER_WAVE * float(wave > 1 ? wave - 1 : 0);
    return grown < RENOWN_PAR_DPS_MAX ? grown : RENOWN_PAR_DPS_MAX;
}

int ClampRenownParSquad(int squad)
{
    if (squad < 1) return 1;
    return squad > RENOWN_PAR_MAX_SQUAD ? RENOWN_PAR_MAX_SQUAD : squad;
}

// Par seconds for one wave; robotScale is how many times the popfile's
// robots the server sends (1.0 as written).
int RenownWaveParFromPlan(int schedule, int health, int fixedHealth, int wave, int squad, float robotScale)
{
    float scale = robotScale > 1.0 ? robotScale : 1.0;
    float damage = (float(health) * scale + float(fixedHealth)) / (float(ClampRenownParSquad(squad)) * RenownMercDps(wave));
    float blended = Pow(Pow(float(schedule), RENOWN_PAR_SMOOTHING) + Pow(damage, RENOWN_PAR_SMOOTHING), 1.0 / RENOWN_PAR_SMOOTHING);
    int par = RoundToNearest(blended + RENOWN_PAR_WALK);
    return par > RENOWN_PAR_MIN ? par : RENOWN_PAR_MIN;
}

// 5 at or under par, 4 up to 1.25 x, 3 up to 1.5 x, 2 up to 2 x, else 1.
int RenownStarsForTime(int seconds, int par)
{
    if (par <= 0) return 1;
    if (seconds < 0) seconds = 0;
    if (seconds <= par) return 5;
    if (seconds * 4 <= par * 5) return 4;
    if (seconds * 2 <= par * 3) return 3;
    if (seconds <= par * 2) return 2;
    return 1;
}

// The index of the popfile's first wave in g_RenownParWaves and its wave
// count, or false for a popfile the tool never saw.
bool FindRenownParPopfile(const char[] popfile, int &first, int &count)
{
    for (int index = 0; index < RENOWN_PAR_POPFILES; index++)
    {
        if (StrEqual(popfile, g_RenownParPopfiles[index], false))
        {
            first = g_RenownParFirst[index];
            int next = index + 1 < RENOWN_PAR_POPFILES ? g_RenownParFirst[index + 1] : RENOWN_PAR_WAVES;
            count = next - first;
            return true;
        }
    }
    return false;
}

// Par for wave (1-based) of a popfile. enemies is the wave's enemy count at
// its start (0 when unknown): it scales a Bot Multiplier and stands in for a
// popfile the tool never saw.
int RenownWavePar(const char[] popfile, int wave, int squad, int enemies)
{
    int first, count;
    if (wave >= 1 && FindRenownParPopfile(popfile, first, count) && wave <= count)
    {
        int row = first + wave - 1;
        int robots = g_RenownParWaves[row][1];
        int fixedRobots = g_RenownParWaves[row][3];
        float scale = 1.0;
        if (robots > 0 && enemies > robots + fixedRobots)
        {
            scale = float(enemies - fixedRobots) / float(robots);
        }
        return RenownWaveParFromPlan(g_RenownParWaves[row][0], g_RenownParWaves[row][2], g_RenownParWaves[row][4], wave, squad, scale);
    }
    int robots = enemies > 0 ? enemies : 0;
    int schedule = RoundToNearest(RENOWN_PAR_FALLBACK_SCHEDULE_BASE + RENOWN_PAR_FALLBACK_SCHEDULE_PER_ROBOT * float(robots));
    int health = RoundToNearest(RENOWN_PAR_FALLBACK_HEALTH_PER_ROBOT * float(robots));
    return RenownWaveParFromPlan(schedule, health, 0, wave, squad, 1.0);
}

// ---- The wave in play --------------------------------------------------------

int CountRenownRedMercs()
{
    int mercs = 0;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownPlayer(client) && GetClientTeam(client) == RenownMercTeam())
        {
            mercs++;
        }
    }
    return mercs;
}

int ReadRenownWaveEnemyCount()
{
    int objective = FindRenownObjectiveResource();
    if (objective == -1 || !HasEntProp(objective, Prop_Send, "m_nMannVsMachineWaveEnemyCount"))
    {
        return 0;
    }
    // An Expedition holds TF2's total at 0 so its bar never counts down
    // (one_wave.inc), and keeps the real one.
    int enemies = GetEntProp(objective, Prop_Send, "m_nMannVsMachineWaveEnemyCount");
    return enemies > 0 ? enemies : GetRenownOneWaveEnemies();
}

void OnRenownWaveParsWaveStarted()
{
    g_WaveSquadSum = CountRenownRedMercs();
    g_WaveSquadSamples = 1;
    g_WaveEnemies = ReadRenownWaveEnemyCount();
}

// Every RENOWN_HEALTH_TICK: one more look at the squad while a wave runs.
void TickRenownWavePars()
{
    if (!g_RunActive || !RenownUsesStarTimes() || !IsRenownMvmWaveRunning())
    {
        return;
    }
    g_WaveSquadSum += CountRenownRedMercs();
    g_WaveSquadSamples++;
}

int GetRenownWaveSquad()
{
    if (g_WaveSquadSamples <= 0)
    {
        return ClampRenownParSquad(CountRenownRedMercs());
    }
    return ClampRenownParSquad(RoundToNearest(float(g_WaveSquadSum) / float(g_WaveSquadSamples)));
}

// A wave was cleared in `seconds`: its par, its stars and the star XP for
// every merc credited with it. Returns the stars.
int SettleRenownWaveStars(int wave, int seconds)
{
    if (wave < 1 || wave > RENOWN_MAX_WAVE_RECORDS)
    {
        return 0;
    }
    char popfile[PLATFORM_MAX_PATH];
    ReadRenownMvmPopfile(popfile, sizeof(popfile));
    int squad = GetRenownWaveSquad();
    int par = RenownWavePar(popfile, wave, squad, g_WaveEnemies);
    int stars = RenownStarsForTime(seconds, par);
    g_WavePars[wave - 1] = par;
    g_WaveClearSeconds[wave - 1] = seconds;
    RenownTrace("wave_par", "wave=%d popfile=%s squad=%d enemies=%d par=%d seconds=%d stars=%d", wave, popfile, squad, g_WaveEnemies, par, seconds, stars);
    if (IsRenownRunInvalid())
    {
        // A cheat was used in this run (timer_invalid.inc): no stars, no XP.
        return 0;
    }
    PayRenownStarXp(wave, stars, par, seconds);
    return stars;
}

void PayRenownStarXp(int wave, int stars, int par, int seconds)
{
    int xp = stars * GetConVarInt(g_CvarStarWaveXp);
    char line[192];
    FormatRenownStarLine(line, sizeof(line), stars, seconds, par);
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsRenownPlayer(client) || !RenownMercClearedWave(client, wave))
        {
            continue;
        }
        if (xp > 0)
        {
            AddPlayerXp(client, xp);
            RenownChat(client, "%s, {xp}+%d XP{reset}", line, xp);
        }
        else
        {
            RenownChat(client, "%s", line);
        }
    }
}

// "Cleared in 2:41, 4 stars (5 at 2:10)". Plain text: it goes into chat as
// an argument, where colour tokens would not be read.
void FormatRenownStarLine(char[] buffer, int maxlen, int stars, int seconds, int par)
{
    if (stars >= 5)
    {
        FormatEx(buffer, maxlen, "Cleared in %d:%02d, 5 stars (par %d:%02d)", seconds / 60, seconds % 60, par / 60, par % 60);
        return;
    }
    int next = RenownStarTarget(par, stars + 1);
    FormatEx(buffer, maxlen, "Cleared in %d:%02d, %d %s (%d at %d:%02d)", seconds / 60, seconds % 60, stars, stars == 1 ? "star" : "stars", stars + 1, next / 60, next % 60);
}

// The slowest time that still earns `stars` (2 to 5).
int RenownStarTarget(int par, int stars)
{
    switch (stars)
    {
        case 5: return par;
        case 4: return par * 5 / 4;
        case 3: return par * 3 / 2;
    }
    return par * 2;
}

// ---- The run -------------------------------------------------------------------

// Stars of a finished run: its cleared waves' time against their pars.
int RenownRunStarsFromWaves()
{
    int seconds = 0;
    int par = 0;
    int last = g_RunBestWave < RENOWN_MAX_WAVE_RECORDS ? g_RunBestWave : RENOWN_MAX_WAVE_RECORDS;
    for (int index = 0; index < last; index++)
    {
        if (g_WavePars[index] <= 0)
        {
            continue;
        }
        seconds += g_WaveClearSeconds[index];
        par += g_WavePars[index];
    }
    return par > 0 ? RenownStarsForTime(seconds, par) : 1;
}

// The five-star time of `waves` waves in a row, from wave `first` (1-based),
// for the Elite XP of a timed run (timer_api.inc). 0 when one has no par.
int GetRenownFiveStarSeconds(int first, int waves)
{
    if (first < 1 || waves < 1 || first - 1 + waves > RENOWN_MAX_WAVE_RECORDS)
    {
        return 0;
    }
    int par = 0;
    for (int index = first - 1; index < first - 1 + waves; index++)
    {
        if (g_WavePars[index] <= 0)
        {
            return 0;
        }
        par += g_WavePars[index];
    }
    return par;
}

// A mission was finished: its star XP for every merc credited with it.
void PayRenownRunStarXp(int client, int stars)
{
    int xp = stars * GetConVarInt(g_CvarStarRunXp);
    if (xp <= 0 || !IsRenownPlayer(client))
    {
        return;
    }
    AddPlayerXp(client, xp);
    RenownChat(client, "Mission time: {value}%d %s{reset}, {xp}+%d XP{reset}", stars, stars == 1 ? "star" : "stars", xp);
}

#include "renown/star_limits.inc"
