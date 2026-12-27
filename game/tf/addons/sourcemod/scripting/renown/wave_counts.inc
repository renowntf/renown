#if defined _RENOWN_WAVE_COUNTS_INCLUDED
    #endinput
#endif
#define _RENOWN_WAVE_COUNTS_INCLUDED

// One log line per wave: the robots TF2 planned, the robots that came, the
// most on the field at once and the server's tick rate, so a mission with a
// Bot Multiplier can be checked from the log (#197). Every mission gets the
// line, for numbers to compare with. Included from bot_multiplier.inc.

// The tick rate is measured over this many seconds.
#define RENOWN_TICK_RATE_SECONDS 5.0
// TF2 can report one robot's spawn twice; this close together it is one.
#define RENOWN_ROBOT_SPAWN_GAP 1.0

bool g_RenownWaveCountsOn;
int g_RenownWavePlanned;
int g_RenownWaveSpawned;
int g_RenownWaveTanks;
int g_RenownWaveMostAlive;
float g_RenownRobotSpawnedAt[MAXPLAYERS + 1];
float g_RenownTickRateFrom;
int g_RenownTickRateTicks;
float g_RenownTickRateLast;
float g_RenownTickRateLowest;

void ResetRenownWaveCounts()
{
    g_RenownWaveCountsOn = false;
    g_RenownWavePlanned = 0;
    g_RenownWaveSpawned = 0;
    g_RenownWaveTanks = 0;
    g_RenownWaveMostAlive = 0;
    g_RenownTickRateLast = 0.0;
    g_RenownTickRateLowest = 0.0;
    for (int client = 0; client <= MaxClients; client++)
    {
        g_RenownRobotSpawnedAt[client] = 0.0;
    }
}

// From BeginRenownWave. The spawn count keeps what it has: an Expedition's
// next wave counts as started after its first robot.
void StartRenownWaveCounts()
{
    g_RenownWaveCountsOn = true;
    g_RenownWavePlanned = ReadRenownWaveEnemyCount();
    g_RenownTickRateFrom = GetEngineTime();
    g_RenownTickRateTicks = GetGameTickCount();
}

// From EventPlayerSpawn, for the robot team's bots only.
void CountRenownRobotSpawn(int client)
{
    float now = GetGameTime();
    float last = g_RenownRobotSpawnedAt[client];
    g_RenownRobotSpawnedAt[client] = now;
    // A new map starts its clock over.
    if (last <= 0.0 || now < last || now - last >= RENOWN_ROBOT_SPAWN_GAP)
    {
        g_RenownWaveSpawned++;
    }
}

// From HandleRenownPlaylistEntityCreated.
void CountRenownTankSpawn()
{
    g_RenownWaveTanks++;
}

// Every RENOWN_HEALTH_TICK, from the rules timer.
void TickRenownWaveCounts()
{
    if (!g_RenownWaveCountsOn)
    {
        return;
    }
    int alive = 0;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsClientInGame(client) && GetClientTeam(client) == RenownRobotTeam() && IsPlayerAlive(client))
        {
            alive++;
        }
    }
    if (alive > g_RenownWaveMostAlive)
    {
        g_RenownWaveMostAlive = alive;
    }
    if (GetEngineTime() - g_RenownTickRateFrom >= RENOWN_TICK_RATE_SECONDS)
    {
        MeasureRenownTickRate();
    }
}

// Ticks the server really ran per second of real time since the last look.
void MeasureRenownTickRate()
{
    float now = GetEngineTime();
    int ticks = GetGameTickCount();
    float rate = RenownTickRate(ticks - g_RenownTickRateTicks, now - g_RenownTickRateFrom);
    g_RenownTickRateFrom = now;
    g_RenownTickRateTicks = ticks;
    if (rate <= 0.0)
    {
        return;
    }
    g_RenownTickRateLast = rate;
    if (g_RenownTickRateLowest <= 0.0 || rate < g_RenownTickRateLowest)
    {
        g_RenownTickRateLowest = rate;
    }
}

float RenownTickRate(int ticks, float seconds)
{
    return ticks > 0 && seconds > 0.0 ? float(ticks) / seconds : 0.0;
}

// The wave is over: `how` is "cleared" or "lost". Without a wave it only
// forgets the count.
void EndRenownWaveCounts(const char[] how)
{
    if (g_RenownWaveCountsOn)
    {
        // A few ticks are too few to measure, unless there is nothing else.
        if (g_RenownTickRateLast <= 0.0 || GetEngineTime() - g_RenownTickRateFrom >= RENOWN_TICK_RATE_SECONDS / 2.0)
        {
            MeasureRenownTickRate();
        }
        LogMessage("Renown wave %d %s at %dx Bots: %d robots planned, %d robots and %d Tanks spawned (support and mission robots too), %d at once at most, tick rate %.1f at the end, %.1f at the lowest, of %.1f",
            g_Wave, how, GetRenownLoadedBots(), g_RenownWavePlanned, g_RenownWaveSpawned, g_RenownWaveTanks, g_RenownWaveMostAlive,
            g_RenownTickRateLast, g_RenownTickRateLowest, 1.0 / GetTickInterval());
    }
    ResetRenownWaveCounts();
}
