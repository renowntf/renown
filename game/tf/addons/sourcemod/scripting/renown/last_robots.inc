#if defined _RENOWN_LAST_ROBOTS_INCLUDED
    #endinput
#endif
#define _RENOWN_LAST_ROBOTS_INCLUDED

// Robot callouts: the last robots of a wave, marked for the mercs who ask.
// When a wave is down to its last few robots (renown_last_robots, 3 by
// default, 0 turns callouts off for everyone), each robot still alive gets
// TF2's training annotation above it, "Robot" with the distance, seen
// through walls and moving with the robot, so nobody has to search the whole
// map for the last Scout. Asked for by players (13 Dec).
//
// Off by default: a merc turns them on for themself with !callouts (or
// !callout, !markers, or the !settings menu), kept in a clientprefs cookie.
// !spot marks the robots still alive once, for a few seconds, for a merc who
// leaves callouts off. Sentry Busters keep TF2's own warning. Made opt-in for the owner
// (14 Dec): the markers were on for every merc and nobody could hide them.

#define RENOWN_LAST_ROBOTS_ANNOTATION_ID 77000
// At most this many markers. More robots alive than this (support robots
// that never end the wave) and nothing is marked: it would only be noise.
#define RENOWN_LAST_ROBOTS_MAX 6
#define RENOWN_LAST_ROBOTS_TICK 1.0
// Each marker lives a little longer than a tick, so it never blinks, and
// is gone soon after its robot is.
#define RENOWN_LAST_ROBOTS_LIFETIME 2.5
// !spot: how long its markers stay, and how soon it works again.
#define RENOWN_LAST_ROBOTS_ONCE_SECONDS 8.0
#define RENOWN_LAST_ROBOTS_ONCE_COOLDOWN 15.0

ConVar g_CvarLastRobots;
Cookie g_CookieLastRobots;
Handle g_LastRobotsTimer;
// How many markers each player is shown right now (slots 0 to n-1).
int g_LastRobotsShown[MAXPLAYERS + 1];
// The player's own choice, read from the cookie the first time it is needed.
bool g_LastRobotsOn[MAXPLAYERS + 1];
bool g_LastRobotsLoaded[MAXPLAYERS + 1];
// !spot: its markers show until the first time, it works again at the second.
float g_LastRobotsOnceUntil[MAXPLAYERS + 1];
float g_LastRobotsOnceReadyAt[MAXPLAYERS + 1];

void InitRenownLastRobots()
{
    g_CvarLastRobots = CreateConVar("renown_last_robots", "3", "Robot callouts: mark every robot still alive for the mercs who turned callouts on, once a wave is down to this many robots (0: off for everyone)", FCVAR_NOTIFY, true, 0.0, true, 10.0);
    g_CookieLastRobots = new Cookie("renown_callouts", "Renown robot callouts: 1 marks the last robots of a wave, 0 or unset does not", CookieAccess_Protected);
    RegConsoleCmd("sm_callouts", CommandRenownCallouts, "Turn robot callouts on or off: the last robots of a wave get a marker");
    RegConsoleCmd("sm_callout", CommandRenownCallouts, "Turn robot callouts on or off: the last robots of a wave get a marker");
    RegConsoleCmd("sm_markers", CommandRenownCallouts, "Turn robot callouts on or off: the last robots of a wave get a marker");
    RegConsoleCmd("sm_spot", CommandRenownSpotRobots, "Mark the last robots of a wave once, for a few seconds");
    InitRenownArrows();
    InitRenownRobotOutlines();
    InitRenownRobotLabels();
}

void StartRenownLastRobotsTimer()
{
    if (g_LastRobotsTimer == null)
    {
        g_LastRobotsTimer = CreateTimer(RENOWN_LAST_ROBOTS_TICK, Timer_RenownLastRobots, _, TIMER_REPEAT | TIMER_FLAG_NO_MAPCHANGE);
    }
    StartRenownArrowsTimer();
    StartRenownRobotLabelsTimer();
}

void StopRenownLastRobotsTimer()
{
    if (g_LastRobotsTimer != null)
    {
        KillTimer(g_LastRobotsTimer);
        g_LastRobotsTimer = null;
    }
    HideRenownLastRobotsFromAll();
    StopRenownArrowsTimer();
    StopRenownRobotLabelsTimer();
}

// After a map change the timer is already gone (TIMER_FLAG_NO_MAPCHANGE).
void ForgetRenownLastRobotsTimer()
{
    g_LastRobotsTimer = null;
    ForgetRenownArrowsTimer();
    ForgetRenownRobotLabelsTimer();
}

void ResetRenownLastRobotsClient(int client)
{
    g_LastRobotsShown[client] = 0;
    g_LastRobotsOn[client] = false;
    g_LastRobotsLoaded[client] = false;
    g_LastRobotsOnceUntil[client] = 0.0;
    g_LastRobotsOnceReadyAt[client] = 0.0;
    ResetRenownArrowsClient(client);
}

// The rule on its own, for the tests: marks show while a wave runs, once the
// robots still to destroy are at most the threshold and
// the robots alive fit the markers.
bool ShouldMarkRenownLastRobots(int threshold, bool waveRunning, int left, int alive)
{
    return threshold > 0 && waveRunning && left > 0 && left <= threshold && alive > 0 && alive <= RENOWN_LAST_ROBOTS_MAX;
}

// Whether one player gets the marks the rule allows: callouts on, or a !spot
// still running. The server setting at 0 turns them off for everyone.
bool ShouldMarkRenownLastRobotsFor(int threshold, bool on, float onceUntil, float now)
{
    return threshold > 0 && (on || now < onceUntil);
}

// A cookie never set is off: callouts are opt-in.
bool ParseRenownLastRobotsCookie(const char[] value)
{
    return value[0] != '\0' && StringToInt(value) != 0;
}

// Seconds until !spot works again, 0 when it does.
float GetRenownLastRobotsOnceWait(float readyAt, float now)
{
    return readyAt > now ? readyAt - now : 0.0;
}

// One id per marker slot and player, clear of the other annotations
// (extraction 74100, escort 74300, the Civilian 75000, raid 76000).
int GetRenownLastRobotsAnnotationId(int slot, int client)
{
    return RENOWN_LAST_ROBOTS_ANNOTATION_ID + slot * (MAXPLAYERS + 1) + client;
}

int GetRenownLastRobotsThreshold()
{
    return g_CvarLastRobots != null ? GetConVarInt(g_CvarLastRobots) : 0;
}

bool IsRenownLastRobotsOn(int client)
{
    if (!g_LastRobotsLoaded[client] && g_CookieLastRobots != null && client >= 1 && client <= MaxClients && IsClientInGame(client) && !IsFakeClient(client) && AreClientCookiesCached(client))
    {
        char value[4];
        GetClientCookie(client, g_CookieLastRobots, value, sizeof(value));
        g_LastRobotsOn[client] = ParseRenownLastRobotsCookie(value);
        g_LastRobotsLoaded[client] = true;
    }
    return g_LastRobotsOn[client];
}

// Flips the player's choice and returns it. Off hides their markers at once,
// a running !spot included.
bool FlipRenownLastRobotsChoice(int client)
{
    bool on = !IsRenownLastRobotsOn(client);
    g_LastRobotsOn[client] = on;
    g_LastRobotsLoaded[client] = true;
    if (!on)
    {
        g_LastRobotsOnceUntil[client] = 0.0;
        HideRenownLastRobotsFor(client);
    }
    return on;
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
        // On an Attack mission the Tank drives for the mercs (BLU): no robot.
        if (!IsValidEntity(tank) || GetEntProp(tank, Prop_Data, "m_iHealth") <= 0 || GetEntProp(tank, Prop_Send, "m_iTeamNum") != RenownRobotTeam())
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

// A player who may see the markers: a real player who is not a robot.
bool IsRenownLastRobotsViewer(int client)
{
    return IsRenownAnnotationViewer(client) && GetClientTeam(client) != RenownRobotTeam();
}

// Whether the rule allows marks right now, and which robots get them.
bool ReadRenownLastRobotsNow(int threshold, int targets[RENOWN_LAST_ROBOTS_MAX], bool giants[RENOWN_LAST_ROBOTS_MAX], bool tanks[RENOWN_LAST_ROBOTS_MAX], int &alive)
{
    alive = 0;
    int left = 0, total = 0;
    if (g_LastRobotsTimer == null || threshold <= 0 || !g_LiveWaveRunning || !IsRenownMvmRuntime() || !ReadRenownLiveRobots(left, total))
    {
        return false;
    }
    alive = FindRenownLastRobots(targets, giants, tanks);
    return ShouldMarkRenownLastRobots(threshold, g_LiveWaveRunning, left, alive);
}

public Action Timer_RenownLastRobots(Handle timer)
{
    TickRenownLastRobots();
    HideRenownRobotOutlines();
    return Plugin_Continue;
}

void TickRenownLastRobots()
{
    int threshold = GetRenownLastRobotsThreshold();
    int targets[RENOWN_LAST_ROBOTS_MAX];
    int alive = 0;
    bool giants[RENOWN_LAST_ROBOTS_MAX], tanks[RENOWN_LAST_ROBOTS_MAX];
    if (!ReadRenownLastRobotsNow(threshold, targets, giants, tanks, alive))
    {
        HideRenownLastRobotsFromAll();
        return;
    }
    float now = GetGameTime();
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsRenownLastRobotsViewer(client) || !ShouldMarkRenownLastRobotsFor(threshold, IsRenownLastRobotsOn(client), g_LastRobotsOnceUntil[client], now))
        {
            HideRenownLastRobotsFor(client);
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

void HideRenownLastRobotsFor(int client)
{
    if (g_LastRobotsShown[client] <= 0)
    {
        return;
    }
    if (client >= 1 && client <= MaxClients && IsClientInGame(client) && !IsFakeClient(client))
    {
        for (int slot = 0; slot < g_LastRobotsShown[client]; slot++)
        {
            HideRenownWorldAnnotation(client, GetRenownLastRobotsAnnotationId(slot, client));
        }
    }
    g_LastRobotsShown[client] = 0;
}

void HideRenownLastRobotsFromAll()
{
    for (int client = 1; client <= MaxClients; client++)
    {
        HideRenownLastRobotsFor(client);
    }
}

// ---- Commands ----------------------------------------------------------------

// !callouts, and the Settings menu item (asReply false: it answers in chat).
void ToggleRenownLastRobots(int client, bool asReply)
{
    bool on = FlipRenownLastRobotsChoice(client);
    if (g_CookieLastRobots != null && AreClientCookiesCached(client))
    {
        SetClientCookie(client, g_CookieLastRobots, on ? "1" : "0");
    }
    if (!on)
    {
        RenownSay(client, asReply, "Robot callouts {value}off{reset}, {cmd}!callouts{reset} turns them on");
        return;
    }
    if (GetRenownLastRobotsThreshold() <= 0)
    {
        RenownSay(client, asReply, "Robot callouts {value}on{reset}, but this server has them off");
        return;
    }
    RenownSay(client, asReply, "Robot callouts {value}on{reset}: a wave's last robots get a marker");
    if (g_LastRobotsTimer != null)
    {
        TickRenownLastRobots();
    }
}

public Action CommandRenownCallouts(int client, int args)
{
    if (client < 1 || !IsClientInGame(client) || IsFakeClient(client))
    {
        RenownReply(client, "Robot callouts only show in game");
        return Plugin_Handled;
    }
    ToggleRenownLastRobots(client, true);
    return Plugin_Handled;
}

public Action CommandRenownSpotRobots(int client, int args)
{
    if (client < 1 || !IsClientInGame(client) || IsFakeClient(client))
    {
        RenownReply(client, "Robot callouts only show in game");
        return Plugin_Handled;
    }
    int threshold = GetRenownLastRobotsThreshold();
    if (threshold <= 0)
    {
        RenownReply(client, "Robot callouts are off on this server");
        return Plugin_Handled;
    }
    if (!IsRenownLastRobotsViewer(client))
    {
        RenownReply(client, "Robot callouts are for the mercs, not the robots");
        return Plugin_Handled;
    }
    int targets[RENOWN_LAST_ROBOTS_MAX];
    int alive = 0;
    bool giants[RENOWN_LAST_ROBOTS_MAX], tanks[RENOWN_LAST_ROBOTS_MAX];
    if (!ReadRenownLastRobotsNow(threshold, targets, giants, tanks, alive))
    {
        RenownReply(client, "Callouts work once a wave is down to its last {value}%d{reset}", threshold);
        return Plugin_Handled;
    }
    if (IsRenownLastRobotsOn(client))
    {
        RenownReply(client, "Your callouts are on, the last robots are marked");
        return Plugin_Handled;
    }
    float now = GetGameTime();
    float wait = GetRenownLastRobotsOnceWait(g_LastRobotsOnceReadyAt[client], now);
    if (wait > 0.0)
    {
        RenownReply(client, "{cmd}!spot{reset} works again in {value}%d{reset} s", RoundToCeil(wait));
        return Plugin_Handled;
    }
    g_LastRobotsOnceUntil[client] = now + RENOWN_LAST_ROBOTS_ONCE_SECONDS;
    g_LastRobotsOnceReadyAt[client] = now + RENOWN_LAST_ROBOTS_ONCE_COOLDOWN;
    RenownReply(client, "The last robots are marked for {value}%d{reset} s", RoundToFloor(RENOWN_LAST_ROBOTS_ONCE_SECONDS));
    TickRenownLastRobots();
    return Plugin_Handled;
}

#include "renown/arrows.inc"
#include "renown/robot_outlines.inc"
#include "renown/robot_labels.inc"

#if defined RENOWN_TESTS
#include "renown/arrows_tests.inc"
#include "renown/robot_labels_tests.inc"

public void RenownTest_LastRobots()
{
    AssertTrue("3 left, 3 alive, wave running: marked", ShouldMarkRenownLastRobots(3, true, 3, 3));
    AssertTrue("1 left, 1 alive: marked", ShouldMarkRenownLastRobots(3, true, 1, 1));
    AssertTrue("2 left with support robots alive: marked", ShouldMarkRenownLastRobots(3, true, 2, 5));
    AssertTrue("4 left: not marked", !ShouldMarkRenownLastRobots(3, true, 4, 4));
    AssertTrue("between waves: not marked", !ShouldMarkRenownLastRobots(3, false, 2, 2));
    AssertTrue("turned off: not marked", !ShouldMarkRenownLastRobots(0, true, 1, 1));
    AssertTrue("wave cleared, none left: not marked", !ShouldMarkRenownLastRobots(3, true, 0, 0));
    AssertTrue("left but none alive yet: not marked", !ShouldMarkRenownLastRobots(3, true, 2, 0));
    AssertTrue("too many alive for the markers: not marked", !ShouldMarkRenownLastRobots(3, true, 2, RENOWN_LAST_ROBOTS_MAX + 1));
    AssertTrue("first id clear of the raid markers", GetRenownLastRobotsAnnotationId(0, 0) > 76000 + MAXPLAYERS);
    AssertTrue("slots do not share ids", GetRenownLastRobotsAnnotationId(1, 0) > GetRenownLastRobotsAnnotationId(0, MAXPLAYERS));
    AssertTrue("players do not share ids", GetRenownLastRobotsAnnotationId(2, 5) != GetRenownLastRobotsAnnotationId(2, 6));
    // Opt-in: off until the player turns it on.
    AssertTrue("callouts: no cookie is off", !ParseRenownLastRobotsCookie(""));
    AssertTrue("callouts: cookie 1 is on", ParseRenownLastRobotsCookie("1"));
    AssertTrue("callouts: cookie 0 is off", !ParseRenownLastRobotsCookie("0"));
    AssertTrue("callouts off: not marked for the player", !ShouldMarkRenownLastRobotsFor(3, false, 0.0, 100.0));
    AssertTrue("callouts on: marked for the player", ShouldMarkRenownLastRobotsFor(3, true, 0.0, 100.0));
    AssertTrue("server setting 0 beats a player's on", !ShouldMarkRenownLastRobotsFor(0, true, 0.0, 100.0));
    AssertTrue("server setting 0 beats a running !spot", !ShouldMarkRenownLastRobotsFor(0, false, 108.0, 100.0));
    AssertTrue("!spot running: marked", ShouldMarkRenownLastRobotsFor(3, false, 108.0, 100.0));
    AssertTrue("!spot over: not marked", !ShouldMarkRenownLastRobotsFor(3, false, 108.0, 108.0));
    // The toggle, on slot 0, which is never a player.
    ResetRenownLastRobotsClient(0);
    AssertTrue("callouts: a new player starts off", !IsRenownLastRobotsOn(0));
    AssertTrue("callouts: the first toggle turns them on", FlipRenownLastRobotsChoice(0));
    AssertTrue("callouts: on stays on", IsRenownLastRobotsOn(0));
    g_LastRobotsOnceUntil[0] = 1000000.0;
    AssertTrue("callouts: the second toggle turns them off", !FlipRenownLastRobotsChoice(0));
    AssertTrue("callouts: off ends a running !spot too", g_LastRobotsOnceUntil[0] == 0.0);
    ResetRenownLastRobotsClient(0);
    // !spot's cooldown.
    AssertTrue("!spot: ready the first time", GetRenownLastRobotsOnceWait(0.0, 100.0) == 0.0);
    AssertTrue("!spot: waits right after a use", GetRenownLastRobotsOnceWait(100.0 + RENOWN_LAST_ROBOTS_ONCE_COOLDOWN, 100.0) == RENOWN_LAST_ROBOTS_ONCE_COOLDOWN);
    AssertTrue("!spot: still waits a moment before", GetRenownLastRobotsOnceWait(115.0, 114.5) > 0.0);
    AssertTrue("!spot: ready when the wait is over", GetRenownLastRobotsOnceWait(115.0, 115.0) == 0.0);
    AssertTrue("!spot: marks shorter than its cooldown", RENOWN_LAST_ROBOTS_ONCE_SECONDS < RENOWN_LAST_ROBOTS_ONCE_COOLDOWN);
    CheckRenownArrows();
    CheckRenownRobotLabels();
}
#endif
