#if defined _RENOWN_SQ_KINDS_ROBOTS_INCLUDED
    #endinput
#endif
#define _RENOWN_SQ_KINDS_ROBOTS_INCLUDED

// Side quests about one robot of the wave, the foe (more.inc runs them):
//
//   sniper   a robot Sniper on high ground, tougher than the others
//   giant    a giant with a bounty, down before it is near the bomb hatch
//   buster   a Sentry Buster after a friendly Engineer
//
// The foe is always a robot that is on the field already, so the wave's own
// count stays right. What was changed on it is taken back. It has a marker and
// a boss bar, no outline: robots have none (robot_outlines.inc).

#define SQ_BUSTER_MODEL "models/bots/demo/bot_sentry_buster.mdl"
#define SQ_SNIPER_NEAR 700.0
#define SQ_SNIPER_FAR 3000.0
#define SQ_GIANT_FROM_HATCH 700.0
#define SQ_BUSTER_WALK 700.0
#define SQ_BUSTER_REACH 180.0
#define SQ_BUSTER_FUSE 2.0
#define SQ_BUSTER_ENGINEER_HEALTH 400

ConVar g_SqCvarSniperHealth;
ConVar g_SqCvarSniperHealthPerMerc;
ConVar g_SqCvarGiantHealth;
ConVar g_SqCvarGiantHealthPerMerc;
ConVar g_SqCvarBusterHealth;
ConVar g_SqCvarBusterHealthPerMerc;

int g_SqFoeUserId;
int g_SqFoeMost;
int g_SqFoeBar;
char g_SqFoeName[32];
// 1 the mercs destroyed it, -1 it went down some other way, 0 it stands.
int g_SqFoeResult;
bool g_SqFoeHeld;
// Seconds the Sentry Buster's fuse burns, 0.0 for not lit.
float g_SqFuse;

// Robots that are giants only because of a side quest (user ids), and the one
// that is a Sentry Buster, with the model it had before.
int g_SqPromoted[MAXPLAYERS + 1];
int g_SqBusterUserId;
char g_SqBusterOldModel[PLATFORM_MAX_PATH];

void CreateSqRobotConVars()
{
    g_SqCvarSniperHealth = CreateConVar("renown_sidequest_sniper_health", "500", "Side quests: the elite robot Sniper's health with one merc", FCVAR_NOTIFY, true, 1.0, true, 50000.0);
    g_SqCvarSniperHealthPerMerc = CreateConVar("renown_sidequest_sniper_health_per_merc", "150", "Side quests: health the elite Sniper gets for every merc past the first", FCVAR_NOTIFY, true, 0.0, true, 10000.0);
    g_SqCvarGiantHealth = CreateConVar("renown_sidequest_giant_health", "2000", "Side quests: health of a robot made a giant, with one merc", FCVAR_NOTIFY, true, 1.0, true, 100000.0);
    g_SqCvarGiantHealthPerMerc = CreateConVar("renown_sidequest_giant_health_per_merc", "500", "Side quests: health such a giant gets for every merc past the first", FCVAR_NOTIFY, true, 0.0, true, 20000.0);
    g_SqCvarBusterHealth = CreateConVar("renown_sidequest_buster_health", "1200", "Side quests: the Sentry Buster's health with one merc", FCVAR_NOTIFY, true, 1.0, true, 50000.0);
    g_SqCvarBusterHealthPerMerc = CreateConVar("renown_sidequest_buster_health_per_merc", "300", "Side quests: health the Sentry Buster gets for every merc past the first", FCVAR_NOTIFY, true, 0.0, true, 10000.0);
}

void SqForgetRobots()
{
    g_SqFoeUserId = 0;
    g_SqFoeBar = 0;
    g_SqFoeResult = 0;
    g_SqFoeHeld = false;
    g_SqFuse = 0.0;
    g_SqBusterUserId = 0;
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        g_SqPromoted[client] = 0;
    }
}

// ---- Robots to pick from --------------------------------------------------------

// A robot of the wave that is no giant, no Sentry Buster and no bot of an
// objective.
bool SqIsOrdinaryRobot(int client)
{
    return SqIsLivingRobot(client) && SqIsWaveRobot(client) && !SqIsGiant(client) && !SqIsBuster(client) && g_SqBusterUserId != GetClientUserId(client);
}

int SqFindOrdinaryRobot()
{
    return SqFindRobotOfClass(TFClass_Unknown);
}

// An ordinary robot of the class (TFClass_Unknown: any), 0 for none.
int SqFindRobotOfClass(TFClassType cls)
{
    int first = GetRandomInt(1, MaxClients);
    for (int step = 0; step < MaxClients; step++)
    {
        int robot = 1 + (first + step) % MaxClients;
        if (SqIsOrdinaryRobot(robot) && (cls == TFClass_Unknown || TF2_GetPlayerClass(robot) == cls))
        {
            return robot;
        }
    }
    return 0;
}

// A giant of the wave that is not near the hatch yet, 0 for none.
int SqFindBounty()
{
    int first = GetRandomInt(1, MaxClients);
    for (int step = 0; step < MaxClients; step++)
    {
        int robot = 1 + (first + step) % MaxClients;
        if (SqIsLivingRobot(robot) && SqIsWaveRobot(robot) && SqIsGiant(robot) && !SqIsBuster(robot) && !SqIsNearHatch(robot, SQ_GIANT_FROM_HATCH * 2.0))
        {
            return robot;
        }
    }
    return 0;
}

bool SqIsNearHatch(int client, float reach)
{
    float hatch[3], origin[3];
    if (!SqFindHatch(hatch))
    {
        return false;
    }
    GetClientAbsOrigin(client, origin);
    return GetVectorDistance(hatch, origin) < reach;
}

// ---- The foe ---------------------------------------------------------------------

void SqMarkFoe(int robot, const char[] name)
{
    g_SqFoeUserId = GetClientUserId(robot);
    g_SqFoeResult = 0;
    strcopy(g_SqFoeName, sizeof(g_SqFoeName), name);
    g_SqFoeMost = GetClientHealth(robot);
    g_SqFoeBar = SqBarAddFoe(name, g_SqFoeMost);
}

// The foe while it lives, 0 when it does not.
int SqFoe()
{
    int client = g_SqFoeUserId != 0 ? GetClientOfUserId(g_SqFoeUserId) : 0;
    return SqIsLivingRobot(client) ? client : 0;
}

void SqFoeDeath(int victim, bool byMercs)
{
    if (g_SqFoeUserId != 0 && GetClientUserId(victim) == g_SqFoeUserId)
    {
        g_SqFoeResult = byMercs ? 1 : -1;
    }
}

// Every tick: the foe's health and its marker. 1 destroyed by the mercs, -1
// gone some other way, 0 still up.
int SqTickFoe()
{
    int foe = SqFoe();
    int health = foe != 0 ? GetClientHealth(foe) : 0;
    SqHudHealth(g_SqFoeName, health, g_SqFoeMost);
    SqBarSet(g_SqFoeBar, health);
    if (g_SqFoeResult != 0 || foe == 0)
    {
        return g_SqFoeResult > 0 ? 1 : -1;
    }
    if (SqLabelsDue())
    {
        SqShowFollowMarker(SQ_MORE_ANNOTATION, foe, g_SqFoeName, SQ_LABEL_LIFETIME);
    }
    return 0;
}

// The foe is let go. A Sentry Buster does not stay behind.
void SqReleaseRobots()
{
    int foe = SqFoe();
    bool held = g_SqFoeHeld;
    SqBarClear(g_SqFoeBar);
    g_SqFoeUserId = 0;
    g_SqFoeBar = 0;
    g_SqFoeResult = 0;
    g_SqFoeHeld = false;
    g_SqFuse = 0.0;
    if (foe == 0)
    {
        return;
    }
    if (held)
    {
        SetEntityMoveType(foe, MOVETYPE_WALK);
    }
    if (g_SqBusterUserId != 0 && GetClientUserId(foe) == g_SqBusterUserId)
    {
        ForcePlayerSuicide(foe);
    }
}

void SqPromoteToGiant(int robot)
{
    g_SqPromoted[robot] = GetClientUserId(robot);
    SqMakeGiant(robot, SqScaledCount(g_SqCvarGiantHealth.IntValue, g_SqCvarGiantHealthPerMerc.IntValue, SqSquadSize()));
}

// A robot a side quest changed went down. A frame later, when everything that
// counts the kill has seen what it was, it is an ordinary robot again.
void SqRobotDown(int client)
{
    int userId = GetClientUserId(client);
    if (userId == g_SqPromoted[client] || userId == g_SqBusterUserId)
    {
        RequestFrame(Frame_SqRobotDown, userId);
    }
}

public void Frame_SqRobotDown(int userId)
{
    int client = GetClientOfUserId(userId);
    if (userId == g_SqBusterUserId)
    {
        g_SqBusterUserId = 0;
        if (client > 0 && IsClientInGame(client))
        {
            SqSetRobotModel(client, g_SqBusterOldModel);
        }
    }
    if (client > 0 && IsClientInGame(client) && g_SqPromoted[client] == userId)
    {
        g_SqPromoted[client] = 0;
        SqGiantDown(client);
    }
}

// ---- Sniper nest -----------------------------------------------------------------

bool SqStartSniper(char[] goal, int maxlen)
{
    float spot[3], still[3];
    int robot = SqFindRobotOfClass(TFClass_Sniper);
    if (robot == 0 || !SqPickHighSpot(spot))
    {
        return false;
    }
    TeleportEntity(robot, spot, NULL_VECTOR, still);
    SetEntityMoveType(robot, MOVETYPE_NONE);
    g_SqFoeHeld = true;
    SqToughenRobot(robot, SqScaledCount(g_SqCvarSniperHealth.IntValue, g_SqCvarSniperHealthPerMerc.IntValue, SqSquadSize()));
    SqMarkFoe(robot, "Elite Sniper");
    SqShowRobotArrives(robot);
    strcopy(goal, maxlen, "Destroy the elite Sniper on high ground");
    return true;
}

// The highest of a few open spots in a Sniper's range of the mercs; without
// one in range, the highest of all.
bool SqPickHighSpot(float origin[3])
{
    float best = 0.0;
    int found = 0;
    for (int sample = 0; sample < SQ_SPOT_SAMPLES; sample++)
    {
        float spot[3];
        if (!SqFindSpot(spot) || !SqClearOfObjectives(spot))
        {
            continue;
        }
        float distance = SqNearestMercDistance(spot);
        int rank = distance >= SQ_SNIPER_NEAR && distance <= SQ_SNIPER_FAR ? 2 : 1;
        if (rank > found || (rank == found && spot[2] > best))
        {
            found = rank;
            best = spot[2];
            origin = spot;
        }
    }
    return found > 0;
}

int SqTickSniper(bool timeUp)
{
    int state = SqTickFoe();
    if (state < 0)
    {
        SqSetFail("The Sniper is gone", true);
    }
    return state == 0 && timeUp ? -1 : state;
}

// ---- Giant hunt ------------------------------------------------------------------

bool SqStartGiant(char[] goal, int maxlen)
{
    int robot = SqFindBounty();
    if (robot == 0)
    {
        robot = SqFindOrdinaryRobot();
        if (robot == 0 || SqIsNearHatch(robot, SQ_GIANT_FROM_HATCH * 2.0))
        {
            return false;
        }
        SqPromoteToGiant(robot);
        SqShowRobotArrives(robot);
    }
    char name[32];
    FormatEx(name, sizeof(name), "Giant %s", g_SqClassNames[view_as<int>(TF2_GetPlayerClass(robot))]);
    SqMarkFoe(robot, name);
    FormatEx(goal, maxlen, "Destroy the marked %s", name);
    return true;
}

int SqTickGiant(bool timeUp)
{
    int state = SqTickFoe();
    if (state < 0)
    {
        SqSetFail("The giant is gone", true);
    }
    else if (state == 0 && SqIsNearHatch(SqFoe(), SQ_GIANT_FROM_HATCH))
    {
        SqSetFail("The giant reached the hatch", true);
        return -1;
    }
    return state == 0 && timeUp ? -1 : state;
}

// ---- Sentry Buster ----------------------------------------------------------------

// The pure rule: robots of this class walk to a marker. Engineers, Medics,
// Snipers and Spies have a job of their own and never do.
bool SqWalksToMarker(TFClassType cls)
{
    return cls == TFClass_Scout || cls == TFClass_Soldier || cls == TFClass_Pyro || cls == TFClass_DemoMan || cls == TFClass_Heavy;
}

// A robot that can be the Sentry Buster: a Demoman if one is out, else any
// that walks to a marker, 0 for none.
int SqFindBusterRobot()
{
    int robot = SqFindRobotOfClass(TFClass_DemoMan);
    for (int client = 1; client <= MaxClients && robot == 0; client++)
    {
        if (SqIsOrdinaryRobot(client) && SqWalksToMarker(TF2_GetPlayerClass(client)))
        {
            robot = client;
        }
    }
    return robot;
}

// Where the Sentry Buster goes; false when there is none. It is a robot that
// was out already, and TF2 keeps a robot on the marker it took when it
// spawned: the roam markers come to the Engineer (robot_roam.inc).
bool GetSideQuestBusterGoal(float goal[3])
{
    if (g_SqBusterUserId == 0 || SqFoe() == 0 || !SqFriendStands())
    {
        return false;
    }
    GetClientAbsOrigin(SqFriend(), goal);
    return true;
}

bool SqStartBuster(char[] goal, int maxlen)
{
    float spot[3];
    int robot = SqFindBusterRobot();
    if (robot == 0 || !SqPickSpot(spot, SQ_BUSTER_WALK))
    {
        return false;
    }
    int engineer = SqFriendJoin(SQ_FRIEND_ENGINEER, TFClass_Engineer, spot, SQ_BUSTER_ENGINEER_HEALTH, SQ_ENGINEER_CLASS_HEALTH);
    if (engineer == 0)
    {
        return false;
    }
    SqDressFriendly(engineer);
    SqMakeBuster(robot);
    SqMarkFoe(robot, "Sentry Buster");
    EmitSoundToAll(SQ_SOUND_DELIVER);
    strcopy(goal, maxlen, "Destroy the Sentry Buster before it gets to the Engineer");
    return true;
}

// The Sentry Buster's look and health; it has only its hands.
void SqMakeBuster(int robot)
{
    g_SqBusterUserId = GetClientUserId(robot);
    SqReadRobotModel(robot, g_SqBusterOldModel, sizeof(g_SqBusterOldModel));
    SqSetRobotModel(robot, SQ_BUSTER_MODEL);
    SqLeaveMeleeOnly(robot);
    SqToughenRobot(robot, SqScaledCount(g_SqCvarBusterHealth.IntValue, g_SqCvarBusterHealthPerMerc.IntValue, SqSquadSize()));
}

int SqTickBuster(bool timeUp)
{
    int state = SqTickFoe();
    if (state != 0)
    {
        if (state < 0)
        {
            SqSetFail("The Sentry Buster is gone", true);
        }
        return state;
    }
    if (!SqFriendStands())
    {
        SqSetFail("The Engineer is down", true);
        return -1;
    }
    int engineer = SqFriend();
    float home[3], origin[3];
    GetClientAbsOrigin(engineer, home);
    GetClientAbsOrigin(SqFoe(), origin);
    // Only the Sentry Buster is a danger to the Engineer.
    TF2_AddCondition(engineer, TFCond_UberchargedCanteen, SQ_TICK * 4.0);
    SqHoldRobotMarker(SQ_MORE_MARKER_SLOT, home);
    if (SqLabelsDue())
    {
        SqShowFollowMarker(SQ_MORE_ANNOTATION_SECOND, engineer, "Engineer", SQ_LABEL_LIFETIME);
    }
    if (g_SqFuse > 0.0)
    {
        g_SqFuse += SQ_TICK;
        SqHudLine("It is about to blow up");
    }
    else if (GetVectorDistance(home, origin) <= SQ_BUSTER_REACH)
    {
        g_SqFuse = SQ_TICK;
        EmitSoundToAll(SQ_SOUND_BUSTER_FUSE, SqFoe());
    }
    if (g_SqFuse > SQ_BUSTER_FUSE || timeUp)
    {
        SqShowBlast(origin, SQ_SOUND_BUSTER_BLAST);
        SqSetFail(timeUp ? "The Sentry Buster blew up" : "The Sentry Buster got the Engineer", true);
        return -1;
    }
    return 0;
}
