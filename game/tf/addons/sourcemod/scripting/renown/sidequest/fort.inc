#if defined _RENOWN_SQ_FORT_INCLUDED
    #endinput
#endif
#define _RENOWN_SQ_FORT_INCLUDED

// Defend the Fort (renowntf/renown#185): a run objective like the Civilian,
// one wave and one mission (mission_end.inc). A fort of Mann Co. crates
// behind four sack walls stands by the bomb hatch from the setup on, with a
// marker and an outline, so the mercs know the place before they ready up.
// The robots walk to it instead of a bomb: they shoot it from range, hit it
// up close, a Tank wears it down as it drives by and a Sentry Buster blows a
// piece off. At 0 health the wave is lost and starts again with a new fort
// (#239). Still up when the clock runs out, it wins the mission and pays
// renown_fort_xp.
//
// Only the rules here hurt the fort. TF2's own damage never does, so nobody
// on the mercs' side can harm it and no single hit ends it. Its health grows
// with the squad and with the robots' damage (robot_scale.inc), and so does
// what they do to it.
//
// The fort is props of TF2's own (models/props_mvm). fort_place.inc finds
// the place and builds it.

ConVar g_SqCvarFortSeconds;
ConVar g_SqCvarFortHealth;
ConVar g_SqCvarFortHealthPerMerc;
ConVar g_SqCvarFortHealthMax;
ConVar g_SqCvarFortXp;
ConVar g_SqCvarFortMoves;
ConVar g_SqCvarFortRobotDamage;
ConVar g_SqCvarFortGiantScale;
ConVar g_SqCvarFortTankDamage;
ConVar g_SqCvarFortBusterDamage;
ConVar g_SqCvarFortMeleeReach;
ConVar g_SqCvarFortRangedReach;
ConVar g_SqCvarFortTankReach;
ConVar g_SqCvarFortBusterReach;
ConVar g_SqCvarFortDistract;

bool g_SqFortActive;
float g_SqFortHealth;
int g_SqFortMost;
int g_SqFortBar;
// Quarters of its health left at the last warning.
int g_SqFortQuarters;
// The robots at the fort: they turn to it and fire (DriveSqFortAttacker).
bool g_SqFortAttacks[MAXPLAYERS + 1];
// The last fort's end: 1 won, -1 lost, 0 none yet.
int g_SqFortOutcome;

#include "renown/sidequest/fort_place.inc"

void CreateSqFortConVars()
{
    g_SqCvarFortSeconds = CreateConVar("renown_fort_seconds", "480", "Defend the Fort: seconds the fort must stand to win the mission", FCVAR_NOTIFY, true, 5.0, true, 3600.0);
    g_SqCvarFortHealth = CreateConVar("renown_fort_health", "6000", "Defend the Fort: the fort's health with one merc, before the robots' damage multiplier", FCVAR_NOTIFY, true, 100.0, true, 200000.0);
    g_SqCvarFortHealthPerMerc = CreateConVar("renown_fort_health_per_merc", "1500", "Defend the Fort: health added for every merc past the first", FCVAR_NOTIFY, true, 0.0, true, 50000.0);
    g_SqCvarFortHealthMax = CreateConVar("renown_fort_health_max", "30000", "Defend the Fort: most health the squad's size gives, before the robots' damage multiplier (0: no cap)", FCVAR_NOTIFY, true, 0.0, true, 500000.0);
    g_SqCvarFortXp = CreateConVar("renown_fort_xp", "500", "Defend the Fort: XP every merc gets when the mission is won", FCVAR_NOTIFY, true, 0.0);
    g_SqCvarFortMoves = CreateConVar("renown_fort_moves", "0", "Defend the Fort: a wave that starts again gets its fort at another place (1) or at the same one (0)", FCVAR_NOTIFY, true, 0.0, true, 1.0);
    g_SqCvarFortRobotDamage = CreateConVar("renown_fort_robot_damage", "12", "Defend the Fort: damage a second from each robot at the fort, before the robots' damage multiplier", FCVAR_NOTIFY, true, 0.0, true, 1000.0);
    g_SqCvarFortGiantScale = CreateConVar("renown_fort_giant_scale", "4", "Defend the Fort: a giant counts as this many robots", FCVAR_NOTIFY, true, 1.0, true, 50.0);
    g_SqCvarFortTankDamage = CreateConVar("renown_fort_tank_damage", "150", "Defend the Fort: damage a second from each Tank near the fort, before the robots' damage multiplier", FCVAR_NOTIFY, true, 0.0, true, 10000.0);
    g_SqCvarFortBusterDamage = CreateConVar("renown_fort_buster_damage", "1200", "Defend the Fort: damage of a Sentry Buster that blows up near the fort, before the robots' damage multiplier", FCVAR_NOTIFY, true, 0.0, true, 50000.0);
    g_SqCvarFortMeleeReach = CreateConVar("renown_fort_melee_reach", "220", "Defend the Fort: units from which a robot with a melee weapon or flames hits the fort", FCVAR_NOTIFY, true, 100.0, true, 1000.0);
    g_SqCvarFortRangedReach = CreateConVar("renown_fort_ranged_reach", "900", "Defend the Fort: units from which a robot with a gun hits the fort it sees", FCVAR_NOTIFY, true, 100.0, true, 5000.0);
    g_SqCvarFortTankReach = CreateConVar("renown_fort_tank_reach", "450", "Defend the Fort: units from which a Tank wears the fort down", FCVAR_NOTIFY, true, 100.0, true, 5000.0);
    g_SqCvarFortBusterReach = CreateConVar("renown_fort_buster_reach", "400", "Defend the Fort: units from which a Sentry Buster's blast reaches the fort", FCVAR_NOTIFY, true, 100.0, true, 5000.0);
    g_SqCvarFortDistract = CreateConVar("renown_fort_distract", "250", "Defend the Fort: a robot with a merc this near, and nearer than the fort, fights the merc and leaves the fort (0: never)", FCVAR_NOTIFY, true, 0.0, true, 5000.0);
}

void SqFortMapStart()
{
    SqFortPlaceMapStart();
    g_SqFortActive = false;
    g_SqFortBar = 0;
    g_SqFortOutcome = 0;
    ClearSqFortAttackers();
}

bool IsSideQuestFortActive()
{
    return g_SqFortActive;
}

// ---- Rules, no game state (fort_tests.inc) ------------------------------------

// The fort's health: base and perMerc for every merc past the first, at most
// most (0: no cap), then as many times as the robots hit harder than stock.
int SqFortHealthFor(int base, int perMerc, int squad, int most, float damageScale)
{
    int health = RoundToNearest(float(SqEngineerHealth(base, perMerc, squad, most)) * damageScale);
    return health < 1 ? 1 : health;
}

// What the robots and Tanks at the fort take off it in elapsed seconds.
float SqFortWear(int robots, int giants, int tanks, float perRobot, float giantScale, float perTank, float damageScale, float elapsed)
{
    float hitters = float(robots) + float(giants) * giantScale;
    return (hitters * perRobot + float(tanks) * perTank) * damageScale * elapsed;
}

// The quarters of its health left, 4 at full and 0 only at 0.
int SqFortQuarters(float health, int most)
{
    return health <= 0.0 || most <= 0 ? 0 : RoundToCeil(health * 4.0 / float(most));
}

// The robot hits the fort: near enough, and no merc keeps it busy. A
// distance below 0 is no merc alive.
bool SqFortInReach(float toFort, float reach, float toMerc, float distract)
{
    bool busy = toMerc >= 0.0 && toMerc <= distract && toMerc < toFort;
    return reach > 0.0 && toFort <= reach && !busy;
}

// 1 won (the clock ran out with the fort up), -1 lost, 0 still going. A
// fort that falls in the last second is lost.
int SqFortResult(float health, bool clockUp)
{
    if (health <= 0.0)
    {
        return -1;
    }
    return clockUp ? 1 : 0;
}

// The same walk seen from another yaw: a robot that turns to the fort still
// goes where it was going.
void SqTurnWalk(float turn, float &forwardMove, float &sideMove)
{
    float cosine = Cosine(DegToRad(turn));
    float sine = Sine(DegToRad(turn));
    float ahead = forwardMove * cosine + sideMove * sine;
    sideMove = sideMove * cosine - forwardMove * sine;
    forwardMove = ahead;
}

// ---- The run ------------------------------------------------------------------

// From run_objective.inc, a moment after the wave starts. The fort stands
// since the setup; a run that skipped it gets one now. False when the map
// has no room for it (run_objective.inc holds the objective then).
bool StartSideQuestFort()
{
    if (g_SqFortActive)
    {
        return true;
    }
    if (!g_SqFortUp && !PlaceSqFort())
    {
        SqLog("fort waits", "no open ground for it");
        SqHoldFort("no open ground for the fort");
        return false;
    }
    int seconds = g_SqCvarFortSeconds.IntValue;
    g_SqFortMost = SqScaledFortHealth();
    g_SqFortHealth = float(g_SqFortMost);
    g_SqFortQuarters = 4;
    g_SqFortActive = true;
    g_SqFortBar = SqBarAdd("The fort", g_SqFortMost);
    SqStartClock(seconds);
    char clock[16];
    SqFormatClock(seconds, clock, sizeof(clock));
    EmitSoundToAll(SQ_SOUND_START);
    RenownChatAll("The robots come for {value}the fort{reset}, hold it for %s", clock);
    char announcement[160];
    FormatEx(announcement, sizeof(announcement), "DEFEND THE FORT\nThe robots come for it\n%s on the clock", clock);
    ShowRenownAnnouncement(announcement);
    RenownTrace("fort_start", "health=%d squad=%d damage=%d seconds=%d", g_SqFortMost, SqSquadSize(), RoundToNearest(SqRobotDamageScale() * 100.0), seconds);
    SqLog("fort started", "%d health for a squad of %d and robots at %d%% damage, %d s", g_SqFortMost, SqSquadSize(), RoundToNearest(SqRobotDamageScale() * 100.0), seconds);
    return true;
}

// The fort and everything of it goes: the round ended, the mode changed, the
// mission is over or the plugin unloads.
void StopSideQuestFort()
{
    if (g_SqFortActive)
    {
        g_SqFortActive = false;
        SqStopClock();
        SqHudClear();
        SqBarClear(g_SqFortBar);
        g_SqFortBar = 0;
        SqReleaseRobotMarker(SQ_FORT_MARKER_SLOT);
        ClearSqFortAttackers();
    }
    RemoveSqFort();
}

void ClearSqFortAttackers()
{
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        g_SqFortAttacks[client] = false;
    }
}

int SqScaledFortHealth()
{
    return SqFortHealthFor(g_SqCvarFortHealth.IntValue, g_SqCvarFortHealthPerMerc.IntValue, SqSquadSize(), g_SqCvarFortHealthMax.IntValue, SqRobotDamageScale());
}

void TickSideQuestFort()
{
    if (!SqIsFortRun() || !SqFortMayStand() || (g_SqFortActive && !SqRunLive()))
    {
        StopSideQuestFort();
        return;
    }
    if (!KeepSqFortStanding())
    {
        return;
    }
    if (SqLabelsDue())
    {
        LabelSqFort(g_SqFortActive ? RoundToCeil(g_SqFortHealth * 100.0 / float(g_SqFortMost)) : 0);
    }
    if (!g_SqFortActive)
    {
        return;
    }
    // A merc who joins, leaves or a new modifier: its share left stays.
    int most = SqScaledFortHealth();
    if (most != g_SqFortMost)
    {
        g_SqFortHealth = g_SqFortHealth * float(most) / float(g_SqFortMost);
        g_SqFortMost = most;
    }
    SqHoldRobotMarker(SQ_FORT_MARKER_SLOT, g_SqFortSpot);
    if (SqWaveRunning())
    {
        int giants;
        int robots = CountSqFortAttackers(giants);
        int tanks = SqCountTanksNear(g_SqFortSpot, g_SqCvarFortTankReach.FloatValue);
        g_SqFortHealth -= SqFortWear(robots, giants, tanks, g_SqCvarFortRobotDamage.FloatValue, g_SqCvarFortGiantScale.FloatValue, g_SqCvarFortTankDamage.FloatValue, SqRobotDamageScale(), SQ_TICK);
    }
    int outcome = SqFortResult(g_SqFortHealth, SqTickClock("Fort"));
    if (outcome < 0)
    {
        LoseSideQuestFort();
        return;
    }
    if (outcome > 0)
    {
        WinSideQuestFort();
        return;
    }
    int health = RoundToCeil(g_SqFortHealth);
    if (g_SqFortBar != 0)
    {
        SetObjectiveHealth(g_SqFortBar, health, g_SqFortMost);
    }
    WarnSqFort();
    SqHudBegin("DEFEND THE FORT", SqClockLeft());
    SqHudHealth("The fort", health, g_SqFortMost);
    SqHudDraw(219, 164, 65, SQ_TICK + 0.3);
}

// Marks the robots that hit the fort until the next tick and counts them,
// giants apart.
int CountSqFortAttackers(int &giants)
{
    int robots = 0;
    giants = 0;
    float aim[3];
    GetSqFortAim(aim);
    for (int client = 1; client <= MaxClients; client++)
    {
        g_SqFortAttacks[client] = SqIsLivingRobot(client) && IsSqFortAttacker(client, aim);
        if (!g_SqFortAttacks[client])
        {
            continue;
        }
        if (SqIsGiant(client))
        {
            giants++;
        }
        else
        {
            robots++;
        }
    }
    return robots;
}

bool IsSqFortAttacker(int client, const float aim[3])
{
    float eye[3];
    GetClientEyePosition(client, eye);
    float toFort = GetVectorDistance(eye, aim);
    if (toFort > g_SqCvarFortRangedReach.FloatValue && toFort > g_SqCvarFortMeleeReach.FloatValue)
    {
        return false;
    }
    float reach = SqRobotReach(client, g_SqCvarFortMeleeReach.FloatValue, g_SqCvarFortRangedReach.FloatValue);
    return SqFortInReach(toFort, reach, SqNearestMercDistance(client), g_SqCvarFortDistract.FloatValue) && IsSqFortSeenFrom(eye, aim);
}

// The nearest living merc to this robot, -1 with none.
float SqNearestMercDistance(int client)
{
    float origin[3];
    GetClientAbsOrigin(client, origin);
    float nearest = -1.0;
    for (int merc = 1; merc <= MaxClients; merc++)
    {
        if (!SqIsLivingMerc(merc))
        {
            continue;
        }
        float spot[3];
        GetClientAbsOrigin(merc, spot);
        float distance = GetVectorDistance(origin, spot);
        if (nearest < 0.0 || distance < nearest)
        {
            nearest = distance;
        }
    }
    return nearest;
}

// From OnPlayerRunCmd (escort_steer.inc): a robot at the fort looks at it and
// holds fire on it, and walks on as it did. True when it did.
bool DriveSqFortAttacker(int client, int &buttons, float vel[3], float angles[3])
{
    if (!g_SqFortActive || client < 1 || client > MaxClients || !g_SqFortAttacks[client] || !IsFakeClient(client) || !SqIsLivingRobot(client))
    {
        return false;
    }
    float eye[3], aim[3], line[3], turned[3];
    GetClientEyePosition(client, eye);
    GetSqFortAim(aim);
    MakeVectorFromPoints(eye, aim, line);
    GetVectorAngles(line, turned);
    SqTurnWalk(angles[1] - turned[1], vel[0], vel[1]);
    angles[0] = turned[0] > 180.0 ? turned[0] - 360.0 : turned[0];
    angles[1] = turned[1];
    angles[2] = 0.0;
    buttons |= IN_ATTACK;
    return true;
}

// From Event_SqPlayerDeath: a Sentry Buster is gone in its own blast.
void OnSqFortDeath(int victim)
{
    if (!g_SqFortActive || GetClientTeam(victim) != SqRobotTeam() || !SqIsBuster(victim))
    {
        return;
    }
    float origin[3];
    GetClientAbsOrigin(victim, origin);
    if (GetVectorDistance(origin, g_SqFortSpot) > g_SqCvarFortBusterReach.FloatValue)
    {
        return;
    }
    // The next tick loses the wave when this was the end of the fort.
    float damage = g_SqCvarFortBusterDamage.FloatValue * SqRobotDamageScale();
    g_SqFortHealth -= damage;
    RenownChatAll("{error}A Sentry Buster hit the fort{reset}");
    SqLog("fort hit", "a Sentry Buster took %d health", RoundToNearest(damage));
}

// Every quarter lost warns the squad once. The shared bar warns again when
// little is left (objective_hud.inc).
void WarnSqFort()
{
    int quarters = SqFortQuarters(g_SqFortHealth, g_SqFortMost);
    if (quarters >= g_SqFortQuarters)
    {
        return;
    }
    g_SqFortQuarters = quarters;
    EmitSoundToAll(SQ_SOUND_FAIL);
    RenownChatAll("{error}The fort is under attack{reset}, %d%% left", quarters * 25);
    RenownTrace("fort_quarter", "left=%d", quarters * 25);
    SqLog("fort under attack", "%d%% health left", quarters * 25);
}

void LoseSideQuestFort()
{
    int left = SqClockLeft();
    g_SqFortOutcome = -1;
    RenownTrace("fort_lost", "seconds_left=%d", left);
    SqLog("fort lost", "it fell with %d s to go, the wave starts again", left);
    EmitSoundToAll(SQ_SOUND_FAIL);
    RenownChatAll("{error}The fort fell{reset}, the wave starts again");
    ShowRenownAnnouncement("DEFEND THE FORT FAILED\nThe fort fell\nThe wave starts again");
    StopSideQuestFort();
    g_SqFortNextTry = GetGameTime() + SQ_FORT_RETRY;
    SqLoseWave("the fort fell");
}

void WinSideQuestFort()
{
    int health = RoundToCeil(g_SqFortHealth);
    g_SqFortOutcome = 1;
    RenownTrace("fort_won", "health=%d of=%d", health, g_SqFortMost);
    SqLog("fort won", "it stood with %d of %d health when the clock ran out", health, g_SqFortMost);
    StopSideQuestFort();
    int xp = SqPayTeam(g_SqCvarFortXp.IntValue, SQ_SOUND_SUCCESS);
    char announcement[160];
    if (xp > 0)
    {
        RenownChatAll("{value}The fort stands{reset}, {xp}+%d XP{reset} each", xp);
        FormatEx(announcement, sizeof(announcement), "DEFEND THE FORT COMPLETE\nThe fort stands\n+%d XP for every merc", xp);
    }
    else
    {
        RenownChatAll("{value}The fort stands{reset}");
        strcopy(announcement, sizeof(announcement), "DEFEND THE FORT COMPLETE\nThe fort stands");
    }
    ShowRenownAnnouncement(announcement);
    SqWinRun("the fort stands");
}
