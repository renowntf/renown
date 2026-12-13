#if defined _RENOWN_LAST_ROBOTS_INCLUDED
    #endinput
#endif
#define _RENOWN_LAST_ROBOTS_INCLUDED

// The last robots of a wave, marked for the mercs. When a wave is down to its
// last few robots (renown_last_robots, 3 by default), each robot still alive
// gets TF2's training annotation above it, "Robot" with the distance, seen
// through walls and moving with the robot, so nobody has to search the whole
// map for the last Scout. Sentry Busters keep TF2's own warning. Not in
// Invasion, where the players are the robots. Asked for by players (13 Dec).

#define RENOWN_LAST_ROBOTS_ANNOTATION_ID 77000
// At most this many markers. More robots alive than this (support robots
// that never end the wave) and nothing is marked: it would only be noise.
#define RENOWN_LAST_ROBOTS_MAX 6
#define RENOWN_LAST_ROBOTS_TICK 1.0
// Each marker lives a little longer than a tick, so it never blinks, and
// is gone soon after its robot is.
#define RENOWN_LAST_ROBOTS_LIFETIME 2.5

ConVar g_CvarLastRobots;
Handle g_LastRobotsTimer;
// How many markers each player is shown right now (slots 0 to n-1).
int g_LastRobotsShown[MAXPLAYERS + 1];

void InitRenownLastRobots()
{
    g_CvarLastRobots = CreateConVar("renown_last_robots", "3", "Mark every robot still alive for the mercs once a wave is down to this many robots (0: off)", FCVAR_NOTIFY, true, 0.0, true, 10.0);
}

void StartRenownLastRobotsTimer()
{
    if (g_LastRobotsTimer == null)
    {
        g_LastRobotsTimer = CreateTimer(RENOWN_LAST_ROBOTS_TICK, Timer_RenownLastRobots, _, TIMER_REPEAT | TIMER_FLAG_NO_MAPCHANGE);
    }
}

void StopRenownLastRobotsTimer()
{
    if (g_LastRobotsTimer != null)
    {
        KillTimer(g_LastRobotsTimer);
        g_LastRobotsTimer = null;
    }
    HideRenownLastRobotsFromAll();
}

// After a map change the timer is already gone (TIMER_FLAG_NO_MAPCHANGE).
void ForgetRenownLastRobotsTimer()
{
    g_LastRobotsTimer = null;
}

void ResetRenownLastRobotsClient(int client)
{
    g_LastRobotsShown[client] = 0;
}

// The rule on its own, for the tests: marks show while a wave runs, outside
// Invasion, once the robots still to destroy are at most the threshold and
// the robots alive fit the markers.
bool ShouldMarkRenownLastRobots(int threshold, bool waveRunning, bool invasion, int left, int alive)
{
    return threshold > 0 && waveRunning && !invasion && left > 0 && left <= threshold && alive > 0 && alive <= RENOWN_LAST_ROBOTS_MAX;
}

// One id per marker slot and player, clear of the other annotations
// (extraction 74100, escort 74300, the Civilian 75000, raid 76000).
int GetRenownLastRobotsAnnotationId(int slot, int client)
{
    return RENOWN_LAST_ROBOTS_ANNOTATION_ID + slot * (MAXPLAYERS + 1) + client;
}

// The robots alive now, Tanks too, without Sentry Busters. Returns how many
// there are; only the first RENOWN_LAST_ROBOTS_MAX are written to targets.
int FindRenownLastRobots(int targets[RENOWN_LAST_ROBOTS_MAX], bool giants[RENOWN_LAST_ROBOTS_MAX], bool tanks[RENOWN_LAST_ROBOTS_MAX])
{
    int count = 0;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsRenownRobotClient(client) || !IsPlayerAlive(client) || IsRenownSentryBusterClient(client))
        {
            continue;
        }
        if (count < RENOWN_LAST_ROBOTS_MAX)
        {
            targets[count] = client;
            giants[count] = GetEntProp(client, Prop_Send, "m_bIsMiniBoss") != 0;
            tanks[count] = false;
        }
        count++;
    }
    int tank = -1;
    while ((tank = FindEntityByClassname(tank, "tank_boss")) != -1)
    {
        if (!IsValidEntity(tank) || GetEntProp(tank, Prop_Data, "m_iHealth") <= 0)
        {
            continue;
        }
        if (count < RENOWN_LAST_ROBOTS_MAX)
        {
            targets[count] = tank;
            giants[count] = false;
            tanks[count] = true;
        }
        count++;
    }
    return count;
}

// A player who sees the markers: a real player who is not a robot.
bool IsRenownLastRobotsViewer(int client)
{
    return IsRenownAnnotationViewer(client) && GetClientTeam(client) != view_as<int>(TFTeam_Blue);
}

public Action Timer_RenownLastRobots(Handle timer)
{
    TickRenownLastRobots();
    return Plugin_Continue;
}

void TickRenownLastRobots()
{
    int threshold = g_CvarLastRobots != null ? GetConVarInt(g_CvarLastRobots) : 0;
    int left = 0, total = 0;
    bool counted = threshold > 0 && g_LiveWaveRunning && IsRenownMvmRuntime() && ReadRenownLiveRobots(left, total);
    int targets[RENOWN_LAST_ROBOTS_MAX];
    bool giants[RENOWN_LAST_ROBOTS_MAX], tanks[RENOWN_LAST_ROBOTS_MAX];
    int alive = counted ? FindRenownLastRobots(targets, giants, tanks) : 0;
    if (!counted || !ShouldMarkRenownLastRobots(threshold, g_LiveWaveRunning, RenownMercTeam() == view_as<int>(TFTeam_Blue), left, alive))
    {
        HideRenownLastRobotsFromAll();
        return;
    }
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsRenownLastRobotsViewer(client))
        {
            continue;
        }
        for (int slot = 0; slot < alive; slot++)
        {
            ShowRenownEntityAnnotation(client, GetRenownLastRobotsAnnotationId(slot, client), targets[slot], tanks[slot] ? "Tank" : (giants[slot] ? "Giant robot" : "Robot"), RENOWN_LAST_ROBOTS_LIFETIME);
        }
        for (int slot = alive; slot < g_LastRobotsShown[client]; slot++)
        {
            HideRenownWorldAnnotation(client, GetRenownLastRobotsAnnotationId(slot, client));
        }
        g_LastRobotsShown[client] = alive;
    }
}

void HideRenownLastRobotsFromAll()
{
    for (int client = 1; client <= MaxClients; client++)
    {
        if (g_LastRobotsShown[client] <= 0)
        {
            continue;
        }
        if (IsClientInGame(client) && !IsFakeClient(client))
        {
            for (int slot = 0; slot < g_LastRobotsShown[client]; slot++)
            {
                HideRenownWorldAnnotation(client, GetRenownLastRobotsAnnotationId(slot, client));
            }
        }
        g_LastRobotsShown[client] = 0;
    }
}

#if defined RENOWN_TESTS
public void RenownTest_LastRobots()
{
    AssertTrue("3 left, 3 alive, wave running: marked", ShouldMarkRenownLastRobots(3, true, false, 3, 3));
    AssertTrue("1 left, 1 alive: marked", ShouldMarkRenownLastRobots(3, true, false, 1, 1));
    AssertTrue("2 left with support robots alive: marked", ShouldMarkRenownLastRobots(3, true, false, 2, 5));
    AssertTrue("4 left: not marked", !ShouldMarkRenownLastRobots(3, true, false, 4, 4));
    AssertTrue("between waves: not marked", !ShouldMarkRenownLastRobots(3, false, false, 2, 2));
    AssertTrue("Invasion: not marked", !ShouldMarkRenownLastRobots(3, true, true, 2, 2));
    AssertTrue("turned off: not marked", !ShouldMarkRenownLastRobots(0, true, false, 1, 1));
    AssertTrue("wave cleared, none left: not marked", !ShouldMarkRenownLastRobots(3, true, false, 0, 0));
    AssertTrue("left but none alive yet: not marked", !ShouldMarkRenownLastRobots(3, true, false, 2, 0));
    AssertTrue("too many alive for the markers: not marked", !ShouldMarkRenownLastRobots(3, true, false, 2, RENOWN_LAST_ROBOTS_MAX + 1));
    AssertTrue("first id clear of the raid markers", GetRenownLastRobotsAnnotationId(0, 0) > 76000 + MAXPLAYERS);
    AssertTrue("slots do not share ids", GetRenownLastRobotsAnnotationId(1, 0) > GetRenownLastRobotsAnnotationId(0, MAXPLAYERS));
    AssertTrue("players do not share ids", GetRenownLastRobotsAnnotationId(2, 5) != GetRenownLastRobotsAnnotationId(2, 6));
}
#endif
