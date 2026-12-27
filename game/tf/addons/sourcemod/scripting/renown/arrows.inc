#if defined _RENOWN_ARROWS_INCLUDED
    #endinput
#endif
#define _RENOWN_ARROWS_INCLUDED

// Arrows (renowntf/renown#255): a short line under the objective's, such as
// "◄ Civilian down · 45 m", that says which way to turn. On for every merc;
// !arrows or the !settings menu turns them off, kept in a cookie.
//
// TF2's annotations already mark most objectives in the world, but only for
// who looks that way. So the arrow to the objective shows only while it is
// out of view and not close. The arrow to the nearest of the last robots of a
// wave (renown_last_robots) also shows straight ahead, because a wall may be
// between, unless !callouts marks the robot anyway.
//
// Cheap: what there is to point at is read once a second for everyone. While
// there is something, each merc's direction is worked out four times a
// second, and the line is sent only when it changes or is about to fade.
//
// Included from last_robots.inc, which starts and stops the timer.

#define RENOWN_ARROWS_TICK 0.25
// The goals are read again every this many ticks.
#define RENOWN_ARROWS_READ_TICKS 4
#define RENOWN_ARROWS_X -1.0
// One empty line below the objective's line (RENOWN_OBJECTIVE_HUD_Y).
#define RENOWN_ARROWS_Y 0.24
#define RENOWN_ARROWS_HOLD 2.6
#define RENOWN_ARROWS_RESEND 2.0
#define RENOWN_ARROWS_LINE 128
// Degrees to a side: straight ahead, about the edge of the view, and behind.
#define RENOWN_ARROWS_AHEAD 25.0
#define RENOWN_ARROWS_IN_VIEW 38.0
#define RENOWN_ARROWS_BEHIND 135.0
// Closer than this (units, about 9 m) nobody needs an arrow.
#define RENOWN_ARROWS_NEAR 480.0
// A Mission's bomb is pointed at only this close to the hatch, about 30 m.
#define RENOWN_ARROWS_BOMB_DANGER 1600.0
#define RENOWN_ARROWS_METERS_PER_UNIT 0.01905

ConVar g_CvarArrows;
Cookie g_CookieArrows;
Handle g_ArrowsTimer;
Handle g_ArrowsHud;
int g_ArrowsTicks;
// The merc's own choice: off is what the cookie keeps.
bool g_ArrowsOff[MAXPLAYERS + 1];
bool g_ArrowsLoaded[MAXPLAYERS + 1];
// The line each merc sees now, and when it was sent.
char g_ArrowsLine[MAXPLAYERS + 1][RENOWN_ARROWS_LINE];
float g_ArrowsSentAt[MAXPLAYERS + 1];
// What there is to point at.
bool g_ArrowsGoal;
float g_ArrowsGoalSpot[3];
char g_ArrowsGoalName[24];
int g_ArrowsRobotCount;
int g_ArrowsRobotRefs[RENOWN_LAST_ROBOTS_MAX];
bool g_ArrowsRobotGiant[RENOWN_LAST_ROBOTS_MAX];
bool g_ArrowsRobotTank[RENOWN_LAST_ROBOTS_MAX];

void InitRenownArrows()
{
    g_CvarArrows = CreateConVar("renown_arrows", "1", "Arrows to the objective and to the last robots of a wave, for the mercs who did not turn them off (0: off for everyone)", _, true, 0.0, true, 1.0);
    g_CookieArrows = new Cookie("renown_arrows", "Renown arrows to the objective and the last robots: 0 is off, 1 or unset is on", CookieAccess_Protected);
    g_ArrowsHud = CreateHudSynchronizer();
    RegConsoleCmd("sm_arrows", CommandRenownArrows, "Turn the arrows to the objective and the last robots on or off");
}

void StartRenownArrowsTimer()
{
    if (g_ArrowsTimer == null)
    {
        g_ArrowsTimer = CreateTimer(RENOWN_ARROWS_TICK, Timer_RenownArrows, _, TIMER_REPEAT | TIMER_FLAG_NO_MAPCHANGE);
    }
}

void StopRenownArrowsTimer()
{
    if (g_ArrowsTimer != null)
    {
        KillTimer(g_ArrowsTimer);
        g_ArrowsTimer = null;
    }
    HideRenownArrowsFromAll();
}

// After a map change the timer is already gone (TIMER_FLAG_NO_MAPCHANGE).
void ForgetRenownArrowsTimer()
{
    g_ArrowsTimer = null;
    g_ArrowsTicks = 0;
    g_ArrowsGoal = false;
    g_ArrowsRobotCount = 0;
}

void ResetRenownArrowsClient(int client)
{
    g_ArrowsOff[client] = false;
    g_ArrowsLoaded[client] = false;
    g_ArrowsLine[client][0] = '\0';
    g_ArrowsSentAt[client] = 0.0;
}

// ---- Rules ---------------------------------------------------------------------
// Pure, so the test build checks them (arrows_tests.inc).

// Arrows are on until a merc turns them off.
bool IsRenownArrowsCookieOff(const char[] value)
{
    return value[0] != '\0' && StringToInt(value) == 0;
}

// How far to turn to face a spot, -180 to 180 degrees. Above 0 is left.
float GetRenownArrowTurn(float eyeYaw, float dx, float dy)
{
    float turn = RadToDeg(ArcTangent2(dy, dx)) - eyeYaw;
    while (turn > 180.0)
    {
        turn -= 360.0;
    }
    while (turn < -180.0)
    {
        turn += 360.0;
    }
    return turn;
}

void GetRenownArrowSign(float turn, char[] sign, int maxlen)
{
    float side = FloatAbs(turn);
    if (side <= RENOWN_ARROWS_AHEAD)
    {
        strcopy(sign, maxlen, "▲");
    }
    else if (side >= RENOWN_ARROWS_BEHIND)
    {
        strcopy(sign, maxlen, "▼");
    }
    else
    {
        strcopy(sign, maxlen, turn > 0.0 ? "◄" : "►");
    }
}

// `marked`: something in the world already marks it for who looks that way.
bool ShouldShowRenownArrow(float turn, float distance, bool marked)
{
    return distance > RENOWN_ARROWS_NEAR && !(marked && FloatAbs(turn) <= RENOWN_ARROWS_IN_VIEW);
}

// In steps of 5 m, so the line does not change with every step.
int GetRenownArrowMeters(float distance)
{
    int meters = RoundToNearest(distance * RENOWN_ARROWS_METERS_PER_UNIT / 5.0) * 5;
    return meters < 5 ? 5 : meters;
}

// "◄ Robot · 45 m", or empty when no arrow is needed.
void FormatRenownArrow(char[] line, int maxlen, const char[] name, float turn, float distance, bool marked)
{
    line[0] = '\0';
    if (!ShouldShowRenownArrow(turn, distance, marked))
    {
        return;
    }
    char sign[8];
    GetRenownArrowSign(turn, sign, sizeof(sign));
    FormatEx(line, maxlen, "%s %s · %d m", sign, name, GetRenownArrowMeters(distance));
}

// ---- What to point at ------------------------------------------------------------

void ReadRenownArrows()
{
    g_ArrowsGoal = !IsRenownMissionOver() && ReadRenownArrowsGoal();
    int targets[RENOWN_LAST_ROBOTS_MAX];
    int alive = 0;
    if (IsRenownMissionOver() || !ReadRenownLastRobotsNow(GetRenownLastRobotsThreshold(), targets, g_ArrowsRobotGiant, g_ArrowsRobotTank, alive))
    {
        g_ArrowsRobotCount = 0;
        return;
    }
    g_ArrowsRobotCount = alive;
    for (int index = 0; index < alive; index++)
    {
        g_ArrowsRobotRefs[index] = EntIndexToEntRef(targets[index]);
    }
}

void SetRenownArrowsGoal(const char[] name, const float spot[3])
{
    strcopy(g_ArrowsGoalName, sizeof(g_ArrowsGoalName), name);
    g_ArrowsGoalSpot = spot;
}

// The one objective that matters most now. False when there is none.
bool ReadRenownArrowsGoal()
{
    float spot[3];
    int courier = GetRenownEscortCourier();
    if (courier != 0 && IsPlayerAlive(courier))
    {
        GetClientAbsOrigin(courier, spot);
        SetRenownArrowsGoal(g_EscortVip ? (g_VipDown ? "Civilian down" : "Civilian") : "Courier", spot);
        return true;
    }
    if (g_RaidActive && g_RaidCurrent >= 0 && g_RaidCurrent < g_RaidPointCount)
    {
        char letter[4], name[24];
        GetRenownRaidPointName(g_RaidCurrent, letter, sizeof(letter));
        FormatEx(name, sizeof(name), "Point %s", letter);
        SetRenownArrowsGoal(name, g_RaidPoints[g_RaidCurrent]);
        return true;
    }
    if (g_ExtractionOpen)
    {
        SetRenownArrowsGoal("Teleporter", g_ExtractionOrigin);
        return true;
    }
    if (!IsRenownWaveCounting())
    {
        return false;
    }
    int objective = GetRenownRadarObjective();
    if (objective == RENOWN_RADAR_OBJECTIVE_PAYLOAD)
    {
        int progress, pushers;
        if (!ReadRenownRadarCart(spot[0], spot[1], progress, pushers))
        {
            return false;
        }
        SetRenownArrowsGoal("Cart", spot);
        return true;
    }
    return UsesRenownRadarBomb() && ReadRenownArrowsBomb(spot);
}

// The bomb, or the intel, once it is close to where the robots take it. TF2's
// HUD shows the rest of its way. Not on an Attack mission: the mercs bring it.
bool ReadRenownArrowsBomb(float spot[3])
{
    int carrier;
    float bomb[3], hatch[3];
    if (IsRenownAotAttack() || !ReadRenownRadarBomb(carrier, bomb[0], bomb[1]) || !ReadRenownRadarHatch(hatch[0], hatch[1]))
    {
        return false;
    }
    if (GetVectorDistance(bomb, hatch) > RENOWN_ARROWS_BOMB_DANGER)
    {
        return false;
    }
    spot = bomb;
    SetRenownArrowsGoal(GetRenownRadarObjective() == RENOWN_RADAR_OBJECTIVE_INTEL ? "Intel" : "Bomb", spot);
    return true;
}

// ---- The line ----------------------------------------------------------------------

public Action Timer_RenownArrows(Handle timer)
{
    if (!g_CvarArrows.BoolValue)
    {
        HideRenownArrowsFromAll();
        return Plugin_Continue;
    }
    if (g_ArrowsTicks++ % RENOWN_ARROWS_READ_TICKS == 0)
    {
        ReadRenownArrows();
    }
    if (!g_ArrowsGoal && g_ArrowsRobotCount == 0)
    {
        HideRenownArrowsFromAll();
        return Plugin_Continue;
    }
    float now = GetGameTime();
    char line[RENOWN_ARROWS_LINE];
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsRenownLastRobotsViewer(client) || !IsPlayerAlive(client) || !IsRenownArrowsOn(client))
        {
            HideRenownArrowsFor(client);
            continue;
        }
        BuildRenownArrowsLine(client, line, sizeof(line));
        ShowRenownArrowsLine(client, line, now);
    }
    return Plugin_Continue;
}

// The objective, then the nearest of the last robots.
void BuildRenownArrowsLine(int client, char[] line, int maxlen)
{
    float eyes[3], angles[3];
    GetClientAbsOrigin(client, eyes);
    GetClientEyeAngles(client, angles);
    line[0] = '\0';
    if (g_ArrowsGoal)
    {
        AddRenownArrow(line, maxlen, g_ArrowsGoalName, eyes, angles[1], g_ArrowsGoalSpot, true);
    }
    int nearest = -1;
    float best;
    float spot[3], nearestSpot[3];
    for (int index = 0; index < g_ArrowsRobotCount; index++)
    {
        int robot = EntRefToEntIndex(g_ArrowsRobotRefs[index]);
        if (robot == INVALID_ENT_REFERENCE || (robot <= MaxClients && !IsPlayerAlive(robot)))
        {
            continue;
        }
        GetRenownRadarEntityOrigin(robot, spot);
        float distance = GetVectorDistance(eyes, spot);
        if (nearest == -1 || distance < best)
        {
            nearest = index;
            best = distance;
            nearestSpot = spot;
        }
    }
    if (nearest != -1)
    {
        AddRenownArrow(line, maxlen, g_ArrowsRobotTank[nearest] ? "Tank" : (g_ArrowsRobotGiant[nearest] ? "Giant robot" : "Robot"), eyes, angles[1], nearestSpot, IsRenownLastRobotsOn(client));
    }
}

void AddRenownArrow(char[] line, int maxlen, const char[] name, const float eyes[3], float eyeYaw, const float spot[3], bool marked)
{
    float dx = spot[0] - eyes[0];
    float dy = spot[1] - eyes[1];
    char arrow[64];
    FormatRenownArrow(arrow, sizeof(arrow), name, GetRenownArrowTurn(eyeYaw, dx, dy), SquareRoot(dx * dx + dy * dy), marked);
    if (arrow[0] == '\0')
    {
        return;
    }
    if (line[0] != '\0')
    {
        // An empty line between the two.
        StrCat(line, maxlen, "\n \n");
    }
    StrCat(line, maxlen, arrow);
}

void ShowRenownArrowsLine(int client, const char[] line, float now)
{
    if (line[0] == '\0')
    {
        HideRenownArrowsFor(client);
        return;
    }
    if (StrEqual(line, g_ArrowsLine[client]) && now - g_ArrowsSentAt[client] < RENOWN_ARROWS_RESEND)
    {
        return;
    }
    strcopy(g_ArrowsLine[client], sizeof(g_ArrowsLine[]), line);
    g_ArrowsSentAt[client] = now;
    SetHudTextParams(RENOWN_ARROWS_X, RENOWN_ARROWS_Y, RENOWN_ARROWS_HOLD, 235, 226, 202, 255, 0, 0.0, 0.0, 0.0);
    ShowSyncHudText(client, g_ArrowsHud, "%s", line);
}

void HideRenownArrowsFor(int client)
{
    if (g_ArrowsLine[client][0] == '\0')
    {
        return;
    }
    g_ArrowsLine[client][0] = '\0';
    if (IsClientInGame(client) && !IsFakeClient(client))
    {
        ClearSyncHud(client, g_ArrowsHud);
    }
}

void HideRenownArrowsFromAll()
{
    for (int client = 1; client <= MaxClients; client++)
    {
        HideRenownArrowsFor(client);
    }
}

// ---- The choice --------------------------------------------------------------------

bool IsRenownArrowsOn(int client)
{
    if (!g_ArrowsLoaded[client] && g_CookieArrows != null && client >= 1 && client <= MaxClients && IsClientInGame(client) && !IsFakeClient(client) && AreClientCookiesCached(client))
    {
        char value[4];
        GetClientCookie(client, g_CookieArrows, value, sizeof(value));
        g_ArrowsOff[client] = IsRenownArrowsCookieOff(value);
        g_ArrowsLoaded[client] = true;
    }
    return !g_ArrowsOff[client];
}

// Flips the merc's choice and returns it.
bool FlipRenownArrowsChoice(int client)
{
    bool on = !IsRenownArrowsOn(client);
    g_ArrowsOff[client] = !on;
    g_ArrowsLoaded[client] = true;
    return on;
}

// !arrows, and the Settings menu item (asReply false: it answers in chat).
void ToggleRenownArrows(int client, bool asReply)
{
    bool on = FlipRenownArrowsChoice(client);
    if (AreClientCookiesCached(client))
    {
        SetClientCookie(client, g_CookieArrows, on ? "1" : "0");
    }
    if (!on)
    {
        HideRenownArrowsFor(client);
        RenownSay(client, asReply, "Arrows {value}off{reset}, {cmd}!arrows{reset} turns them on");
        return;
    }
    if (!g_CvarArrows.BoolValue)
    {
        RenownSay(client, asReply, "Arrows {value}on{reset}, but this server has them off");
        return;
    }
    RenownSay(client, asReply, "Arrows {value}on{reset}: to the objective and last robots");
}

public Action CommandRenownArrows(int client, int args)
{
    if (client < 1 || !IsClientInGame(client) || IsFakeClient(client))
    {
        RenownReply(client, "Arrows only show in game");
        return Plugin_Handled;
    }
    ToggleRenownArrows(client, true);
    return Plugin_Handled;
}
