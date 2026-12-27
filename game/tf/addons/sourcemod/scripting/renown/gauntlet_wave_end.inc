#if defined _RENOWN_GAUNTLET_WAVE_END_INCLUDED
    #endinput
#endif
#define _RENOWN_GAUNTLET_WAVE_END_INCLUDED

// Gauntlet: every wave ends, on every map (renowntf/renown#57).
//
// TF2 ends a wave once every group of robots that is not Support has sent all
// of its robots and they are all gone (CWave::IsDoneWithNonSupportWaves).
// So one robot nobody can reach, or a group that cannot send its next robot,
// keeps the wave open, and any Support robots keep coming for as long as it
// is. In a Gauntlet robots stand anywhere on the map, with no bomb to walk
// with, so nothing in TF2 brings that robot to the mercs.
//
// Two watches:
//   - A robot that has stood still, unhurt and out of every merc's sight for
//     renown_gauntlet_robot_still_seconds is put at a new place near the
//     mercs (exp_spawns.inc). When it stands still there too, twice, it is
//     removed. Engineers and Snipers stand still on purpose and are left
//     alone. On an AOT map aot.smx keeps its own watch.
//   - The wave as a whole, for anything else. No wave robot destroyed, no
//     giant or Tank hurt and no Tank on the move for
//     renown_gauntlet_wave_quiet_seconds: every robot is brought to the
//     mercs. Still nothing: the robots are removed, so the next ones can
//     come. Still nothing: the wave counts as cleared and TF2 goes to the
//     next one.
//
// Each act is one line in the server log. A robot in its spawn room or in a
// wall has its own watch in every Expedition (modes_players.inc,
// robot_walls.inc). Included from gauntlet.inc.

#define RENOWN_GAUNTLET_WATCH_TICK 1.0
// A robot that stays this near a spot is standing still.
#define RENOWN_GAUNTLET_STILL_REACH 150.0
#define RENOWN_GAUNTLET_STILL_MOVES 2
// After the robots were brought: until they are removed, and until the wave
// is closed.
#define RENOWN_GAUNTLET_QUIET_REMOVE 60.0
#define RENOWN_GAUNTLET_QUIET_CLOSE 90.0
// Hurting a giant keeps the wave going for this many times the quiet time at
// most: giants that come as Support never run out.
#define RENOWN_GAUNTLET_QUIET_GIANTS 3.0
// More than any Tank has left.
#define RENOWN_GAUNTLET_TANK_DAMAGE 1000000.0

// What the wave watch does next, in this order.
#define RENOWN_GAUNTLET_QUIET_NONE 0
#define RENOWN_GAUNTLET_QUIET_BRING 1
#define RENOWN_GAUNTLET_QUIET_CLEAR 2
#define RENOWN_GAUNTLET_QUIET_END 3

ConVar g_CvarGauntletRobotStill;
ConVar g_CvarGauntletWaveQuiet;

float g_NextGauntletWatchAt;
// Where each robot was last seen to move to, since when, its health then and
// how often it was put somewhere else since.
float g_GauntletStillSpot[MAXPLAYERS + 1][3];
float g_GauntletStillSince[MAXPLAYERS + 1];
int g_GauntletStillHealth[MAXPLAYERS + 1];
int g_GauntletStillMoves[MAXPLAYERS + 1];
// The least health a giant has had; 0 when the slot has no giant.
int g_GauntletGiantLow[MAXPLAYERS + 1];
// The wave robots left at the last look, -1 before the first.
int g_GauntletQuietLeft = -1;
// Since when no wave robot went and no Tank did anything, and since when no
// giant was hurt either.
float g_GauntletQuietSince;
float g_GauntletGiantHurtAt;
// The Tanks' health and places, added up: any change is a Tank at work.
float g_GauntletTankSum;
int g_GauntletQuietDone;

void CreateRenownGauntletWaveEndConVars()
{
    g_CvarGauntletRobotStill = CreateConVar("renown_gauntlet_robot_still_seconds", "45", "A Gauntlet robot that stood still, unhurt and out of sight this long is put near the mercs (0 = never)", FCVAR_NOTIFY, true, 0.0, true, 600.0);
    g_CvarGauntletWaveQuiet = CreateConVar("renown_gauntlet_wave_quiet_seconds", "180", "A Gauntlet wave in which no robot went down for this long is helped to its end (0 = never)", FCVAR_NOTIFY, true, 0.0, true, 1800.0);
}

// ---- Rules, no game state (gauntlet_wave_end_tests.inc) ---------------------

// Seconds the wave has stood still.
float RenownGauntletQuietTime(float now, float quietSince, float giantHurtAt, float limit)
{
    float sinceRobot = now - quietSince;
    float sinceGiant = now - giantHurtAt;
    // Past the most a giant may hold it, the hurt giant counts no more.
    float past = sinceRobot - limit * (RENOWN_GAUNTLET_QUIET_GIANTS - 1.0);
    float quiet = sinceRobot < sinceGiant ? sinceRobot : sinceGiant;
    return past > quiet ? past : quiet;
}

// The next step for a wave that stood still for `quiet` seconds, after the
// step `done`. One at a time, none twice.
int RenownGauntletQuietStep(float quiet, float limit, int done)
{
    if (limit <= 0.0 || quiet < limit)
    {
        return RENOWN_GAUNTLET_QUIET_NONE;
    }
    switch (done)
    {
        case RENOWN_GAUNTLET_QUIET_NONE:
        {
            return RENOWN_GAUNTLET_QUIET_BRING;
        }
        case RENOWN_GAUNTLET_QUIET_BRING:
        {
            return quiet >= limit + RENOWN_GAUNTLET_QUIET_REMOVE ? RENOWN_GAUNTLET_QUIET_CLEAR : RENOWN_GAUNTLET_QUIET_NONE;
        }
        case RENOWN_GAUNTLET_QUIET_CLEAR:
        {
            return quiet >= limit + RENOWN_GAUNTLET_QUIET_CLOSE ? RENOWN_GAUNTLET_QUIET_END : RENOWN_GAUNTLET_QUIET_NONE;
        }
    }
    return RENOWN_GAUNTLET_QUIET_NONE;
}

bool RenownGauntletRobotStill(float distance, int healthBefore, int health)
{
    return distance <= RENOWN_GAUNTLET_STILL_REACH && health >= healthBefore;
}

// ---- State ------------------------------------------------------------------

void ForgetRenownGauntletRobot(int client)
{
    g_GauntletStillSince[client] = 0.0;
    g_GauntletStillHealth[client] = 0;
    g_GauntletStillMoves[client] = 0;
    g_GauntletGiantLow[client] = 0;
}

// The wave moved on, or none is being played: the quiet time starts over.
void ResetRenownGauntletQuiet()
{
    g_GauntletQuietSince = GetGameTime();
    g_GauntletGiantHurtAt = g_GauntletQuietSince;
    g_GauntletQuietDone = RENOWN_GAUNTLET_QUIET_NONE;
}

// A new run, a new wave and every map start (game time starts over there).
void ResetRenownGauntletWaveEnd()
{
    g_NextGauntletWatchAt = 0.0;
    g_GauntletQuietLeft = -1;
    g_GauntletTankSum = 0.0;
    ResetRenownGauntletQuiet();
    for (int client = 1; client <= MaxClients; client++)
    {
        ForgetRenownGauntletRobot(client);
    }
}

// From the Gauntlet tick.
void TickRenownGauntletWaveEnd()
{
    float now = GetGameTime();
    if (now < g_NextGauntletWatchAt)
    {
        return;
    }
    if (!g_RunActive || !IsRenownMvmRuntime() || !IsRenownGauntletWaveLive() || IsRenownGauntletHolding() || GameRules_GetRoundState() != RoundState_RoundRunning)
    {
        ResetRenownGauntletWaveEnd();
        return;
    }
    g_NextGauntletWatchAt = now + RENOWN_GAUNTLET_WATCH_TICK;
    WatchRenownGauntletRobots(now);
    WatchRenownGauntletWave(now);
}

// ---- One robot --------------------------------------------------------------

void WatchRenownGauntletRobots(float now)
{
    float limit = g_CvarGauntletRobotStill.FloatValue;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsRenownRobotClient(client) || !IsPlayerAlive(client))
        {
            ForgetRenownGauntletRobot(client);
            continue;
        }
        if (limit <= 0.0 || g_RenownAotRuntime || !IsRenownGauntletWalker(client))
        {
            g_GauntletStillSince[client] = 0.0;
            continue;
        }
        float at[3];
        GetClientAbsOrigin(client, at);
        int health = GetClientHealth(client);
        if (g_GauntletStillSince[client] <= 0.0 || !RenownGauntletRobotStill(GetVectorDistance(at, g_GauntletStillSpot[client]), g_GauntletStillHealth[client], health))
        {
            NoteRenownGauntletRobotSpot(client, now);
            g_GauntletStillMoves[client] = 0;
            continue;
        }
        if (now - g_GauntletStillSince[client] >= limit && !IsRenownSeenByMerc(at, GetEntPropFloat(client, Prop_Send, "m_flModelScale")))
        {
            FreeRenownGauntletRobot(client, now, limit);
        }
    }
}

// A robot that walks: Engineers build and Snipers aim where they stand, and a
// Sentry Buster goes off by itself.
bool IsRenownGauntletWalker(int client)
{
    TFClassType class = TF2_GetPlayerClass(client);
    return class != TFClass_Engineer && class != TFClass_Sniper && !IsRenownSentryBusterClient(client);
}

void NoteRenownGauntletRobotSpot(int client, float now)
{
    GetClientAbsOrigin(client, g_GauntletStillSpot[client]);
    g_GauntletStillSince[client] = now;
    g_GauntletStillHealth[client] = GetClientHealth(client);
}

void FreeRenownGauntletRobot(int client, float now, float limit)
{
    float from[3];
    GetClientAbsOrigin(client, from);
    if (g_GauntletStillMoves[client] >= RENOWN_GAUNTLET_STILL_MOVES)
    {
        LogMessage("Renown Gauntlet on %s: a robot stood still out of reach at %.0f %.0f %.0f in wave %d and was removed so the wave can end", g_CurrentMap, from[0], from[1], from[2], GetRenownGauntletWave());
        RenownTrace("robot_stuck", "client=%d x=%.0f y=%.0f z=%.0f", client, from[0], from[1], from[2]);
        ForgetRenownGauntletRobot(client);
        ForcePlayerSuicide(client);
        return;
    }
    // Without a free place it counts as a move too, so it does not stay.
    g_GauntletStillMoves[client]++;
    bool moved = BringRenownGauntletRobot(client);
    NoteRenownGauntletRobotSpot(client, now);
    if (moved)
    {
        LogMessage("Renown Gauntlet on %s: a robot stood still out of reach for %.0f s at %.0f %.0f %.0f in wave %d and was put near the mercs", g_CurrentMap, limit, from[0], from[1], from[2], GetRenownGauntletWave());
        RenownTrace("robot_unstuck", "client=%d from=%.0f,%.0f,%.0f", client, from[0], from[1], from[2]);
    }
}

// Puts a robot at a checked place near the mercs. False when none was free.
bool BringRenownGauntletRobot(int client)
{
    float from[3], to[3];
    GetClientAbsOrigin(client, from);
    PlaceRenownExpeditionRobot(client);
    GetClientAbsOrigin(client, to);
    if (GetVectorDistance(from, to) < 1.0)
    {
        return false;
    }
    SpawnMvmTeleport(client);
    return true;
}

// ---- The whole wave ---------------------------------------------------------

void WatchRenownGauntletWave(float now)
{
    int left, total;
    float limit = g_CvarGauntletWaveQuiet.FloatValue;
    if (limit <= 0.0 || !ReadRenownLiveRobots(left, total))
    {
        ResetRenownGauntletQuiet();
        return;
    }
    float tanks = SumRenownGauntletTanks();
    if (left != g_GauntletQuietLeft || FloatAbs(tanks - g_GauntletTankSum) >= 1.0)
    {
        g_GauntletQuietLeft = left;
        g_GauntletTankSum = tanks;
        ResetRenownGauntletQuiet();
    }
    if (IsRenownGauntletGiantHurt())
    {
        g_GauntletGiantHurtAt = now;
    }
    float quiet = RenownGauntletQuietTime(now, g_GauntletQuietSince, g_GauntletGiantHurtAt, limit);
    int step = RenownGauntletQuietStep(quiet, limit, g_GauntletQuietDone);
    if (step == RENOWN_GAUNTLET_QUIET_NONE)
    {
        return;
    }
    g_GauntletQuietDone = step;
    int wave = GetRenownGauntletWave();
    RenownTrace("gauntlet_wave_stuck", "wave=%d step=%d quiet=%.0f left=%d alive=%d", wave, step, quiet, left, CountRenownLiveRobots());
    switch (step)
    {
        case RENOWN_GAUNTLET_QUIET_BRING:
        {
            // A pause left on would hold the next robots back.
            PauseRenownGauntletSpawns(false);
            int brought = BringRenownGauntletRobots();
            LogMessage("Renown Gauntlet on %s: wave %d stood still for %.0f s with %d robots to go, %d put near the mercs", g_CurrentMap, wave, quiet, left, brought);
        }
        case RENOWN_GAUNTLET_QUIET_CLEAR:
        {
            int removed = RemoveRenownGauntletRobots();
            LogMessage("Renown Gauntlet on %s: wave %d stood still for %.0f s with %d robots to go, %d removed so the wave can end", g_CurrentMap, wave, quiet, left, removed);
        }
        case RENOWN_GAUNTLET_QUIET_END:
        {
            LogMessage("Renown Gauntlet on %s: wave %d stood still for %.0f s with %d robots that never came and was ended", g_CurrentMap, wave, quiet, left);
            EndRenownGauntletStuckWave();
        }
    }
}

// The robots' next Tank after `tank`, or -1. On an Attack mission a Tank can
// drive for the mercs.
int FindRenownGauntletTank(int tank)
{
    while ((tank = FindEntityByClassname(tank, "tank_boss")) != -1)
    {
        if (GetEntProp(tank, Prop_Send, "m_iTeamNum") == RenownRobotTeam())
        {
            return tank;
        }
    }
    return -1;
}

float SumRenownGauntletTanks()
{
    float sum = 0.0;
    int tank = -1;
    while ((tank = FindRenownGauntletTank(tank)) != -1)
    {
        float at[3];
        GetEntPropVector(tank, Prop_Data, "m_vecAbsOrigin", at);
        sum += float(GetEntProp(tank, Prop_Data, "m_iHealth")) + at[0] + at[1] + at[2];
    }
    return sum;
}

// A giant has less health than it ever had.
bool IsRenownGauntletGiantHurt()
{
    bool hurt = false;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsRenownRobotClient(client) || !IsPlayerAlive(client) || !IsRenownGiantRobot(client))
        {
            g_GauntletGiantLow[client] = 0;
            continue;
        }
        int health = GetClientHealth(client);
        if (g_GauntletGiantLow[client] == 0)
        {
            g_GauntletGiantLow[client] = health;
        }
        else if (health < g_GauntletGiantLow[client])
        {
            g_GauntletGiantLow[client] = health;
            hurt = true;
        }
    }
    return hurt;
}

int BringRenownGauntletRobots()
{
    int brought = 0;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownRobotClient(client) && IsPlayerAlive(client) && !IsRenownSentryBusterClient(client) && BringRenownGauntletRobot(client))
        {
            brought++;
        }
    }
    return brought;
}

// Every robot and Tank on the map, Support too: TF2 does not say which is
// which, and more Support robots come anyway.
int RemoveRenownGauntletRobots()
{
    int removed = 0;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownRobotClient(client) && IsPlayerAlive(client))
        {
            ForcePlayerSuicide(client);
            removed++;
        }
    }
    int tank = -1;
    while ((tank = FindRenownGauntletTank(tank)) != -1)
    {
        SDKHooks_TakeDamage(tank, 0, 0, RENOWN_GAUNTLET_TANK_DAMAGE, DMG_BLAST);
        removed++;
    }
    return removed;
}

// The robots left never come. The squad did its part, so the wave is settled
// as cleared, and TF2 is sent to the next one with its own command (which
// takes the wave as shown, from 1). The mercs ready up for it, as after a
// lost wave. Without the command the wave starts again, and no Spare Part is
// spent.
void EndRenownGauntletStuckWave()
{
    int current = ReadRenownMvmCurrentWave();
    if (current < 1 || GetCommandFlags("tf_mvm_jump_to_wave") == INVALID_FCVAR_FLAGS)
    {
        EndRenownRunAsLoss("the last robots of a Gauntlet wave never came");
        return;
    }
    // First the clear: the jump resets the round, which must not count as a
    // lost wave (events.inc).
    EventMvmWaveComplete();
    char next[16];
    IntToString(current + 1, next, sizeof(next));
    RunRenownCheatCommand("tf_mvm_jump_to_wave", next);
    RenownChatAll("The last robots never came. Ready up with {value}F4{reset} for the next wave");
}
