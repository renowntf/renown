#if defined _RENOWN_SQ_KINDS_TEAM_INCLUDED
    #endinput
#endif
#define _RENOWN_SQ_KINDS_TEAM_INCLUDED

// Side quests about the squad (more.inc runs them):
//
//   medic      revive a friendly Medic, then keep it alive for a while
//   crits      the squad has crits for the whole clock: destroy enough robots
//   noshop     destroy a group of robots with nobody buying an upgrade
//   laststand  one merc is marked and must live until a group of robots is
//              destroyed; the robots hunt that merc

#define SQ_GRAVE_MODEL "models/props_mvm/mvm_revive_tombstone.mdl"
#define SQ_MEDIC_WALK 900.0
#define SQ_MEDIC_RADIUS 130.0
#define SQ_MEDIC_NAME "Medic"
// TF2's crits of a won round: canteens, Kritzkrieg and Renown's own crits
// use other conditions, so none of theirs is taken away.
#define SQ_CRITS TFCond_CritOnWin

ConVar g_SqCvarMedicRevive;
ConVar g_SqCvarMedicHold;
ConVar g_SqCvarMedicHealth;
ConVar g_SqCvarCritsCount;
ConVar g_SqCvarCritsPerMerc;
ConVar g_SqCvarGroupCount;
ConVar g_SqCvarGroupPerMerc;

float g_SqGraveSpot[3];
bool g_SqMedicUp;
int g_SqMedicMost;
int g_SqMedicBar;
bool g_SqCritsOn;
// Each merc's credits at the last look, -1 for not known.
int g_SqCashBefore[MAXPLAYERS + 1];
int g_SqBuyerUserId;
int g_SqMarkedUserId;
bool g_SqMarkedDown;

void CreateSqTeamConVars()
{
    g_SqCvarMedicRevive = CreateConVar("renown_sidequest_medic_revive", "8", "Side quests: seconds one merc needs to revive the Medic (more mercs are faster)", FCVAR_NOTIFY, true, 1.0, true, 120.0);
    g_SqCvarMedicHold = CreateConVar("renown_sidequest_medic_hold", "45", "Side quests: seconds the revived Medic must stay alive", FCVAR_NOTIFY, true, 1.0, true, 600.0);
    g_SqCvarMedicHealth = CreateConVar("renown_sidequest_medic_health", "400", "Side quests: the revived Medic's health with one merc", FCVAR_NOTIFY, true, 150.0, true, 5000.0);
    g_SqCvarCritsCount = CreateConVar("renown_sidequest_crits_count", "5", "Side quests: robots to destroy in the crit window with one merc", FCVAR_NOTIFY, true, 1.0, true, 100.0);
    g_SqCvarCritsPerMerc = CreateConVar("renown_sidequest_crits_per_merc", "2", "Side quests: robots in the crit window added for every merc past the first", FCVAR_NOTIFY, true, 0.0, true, 20.0);
    g_SqCvarGroupCount = CreateConVar("renown_sidequest_group_count", "10", "Side quests: robots in the group of No upgrades and Last stand with one merc", FCVAR_NOTIFY, true, 1.0, true, 100.0);
    g_SqCvarGroupPerMerc = CreateConVar("renown_sidequest_group_per_merc", "2", "Side quests: robots in that group added for every merc past the first", FCVAR_NOTIFY, true, 0.0, true, 20.0);
}

void SqForgetTeam()
{
    g_SqMedicUp = false;
    g_SqMedicBar = 0;
    g_SqCritsOn = false;
    g_SqBuyerUserId = 0;
    g_SqMarkedUserId = 0;
    g_SqMarkedDown = false;
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        g_SqCashBefore[client] = -1;
    }
}

void SqReleaseTeam()
{
    SqBarClear(g_SqMedicBar);
    for (int client = 1; g_SqCritsOn && client <= MaxClients; client++)
    {
        if (SqIsLivingMerc(client))
        {
            TF2_RemoveCondition(client, SQ_CRITS);
        }
    }
    SqForgetTeam();
}

// ---- Revive the Medic ------------------------------------------------------------

bool SqStartMedic(char[] goal, int maxlen)
{
    float flat[3];
    if (!SqPickSpot(g_SqGraveSpot, SQ_MEDIC_WALK) || SqAddThing(SQ_GRAVE_MODEL, g_SqGraveSpot, flat, "1.0", false, SQ_GLOW_GREEN, "idle") == INVALID_ENT_REFERENCE)
    {
        return false;
    }
    SqZoneOpen(g_SqGraveSpot, SQ_MEDIC_RADIUS, false, 153, 204, 102);
    FormatEx(goal, maxlen, "Revive the Medic, then keep it alive for %d s", g_SqCvarMedicHold.IntValue);
    return true;
}

int SqTickMedic(bool timeUp)
{
    if (g_SqMedicUp)
    {
        return SqTickMedicUp(timeUp);
    }
    char line[64];
    int mercs, robots, alive;
    SqCountZone(mercs, robots, alive);
    float needed = g_SqCvarMedicRevive.FloatValue;
    g_SqProgress = SqReviveStep(g_SqProgress, mercs, SQ_TICK);
    FormatEx(line, sizeof(line), "Revived %d%%", g_SqProgress >= needed ? 100 : RoundToFloor(g_SqProgress / needed * 100.0));
    SqHudLine(line);
    SqZoneRefresh("Revive the Medic");
    if (g_SqProgress < needed)
    {
        return timeUp ? -1 : 0;
    }
    if (!SqReviveMedic())
    {
        SqLog("side quest medic", "no room for the Medic's bot, the revive alone counts");
        return 1;
    }
    return 0;
}

// The marker goes, the Medic stands up, and the clock starts again.
bool SqReviveMedic()
{
    SqZoneClose();
    SqRemoveThings();
    g_SqMedicMost = SqScaledEngineerHealth(g_SqCvarMedicHealth.IntValue);
    int medic = SqFriendJoin(SQ_FRIEND_MEDIC, TFClass_Medic, g_SqGraveSpot, g_SqMedicMost, SQ_MEDIC_CLASS_HEALTH);
    if (medic == 0)
    {
        return false;
    }
    g_SqMedicUp = true;
    g_SqMedicBar = SqBarAdd(SQ_MEDIC_NAME, g_SqMedicMost);
    SqGuardStart(SQ_GUARD_FRIEND, medic, g_SqMedicMost);
    int hold = g_SqCvarMedicHold.IntValue;
    g_SqEndsAt = GetGameTime() + float(hold);
    EmitSoundToAll(SQ_SOUND_DELIVER);
    RenownChatAll("The Medic is up. Keep it alive for {value}%d s{reset}", hold);
    return true;
}

int SqTickMedicUp(bool timeUp)
{
    bool stands = SqFriendStands();
    int medic = SqFriend();
    int health = stands ? GetClientHealth(medic) : 0;
    SqHudHealth(SQ_MEDIC_NAME, health, g_SqMedicMost);
    SqBarSet(g_SqMedicBar, health);
    if (!stands)
    {
        SqGuardLogDown(SQ_GUARD_FRIEND, "the Medic");
        SqSetFail("The Medic is down", true);
        return -1;
    }
    if (timeUp)
    {
        SqGuardLogStanding(SQ_GUARD_FRIEND, "the Medic");
        return 1;
    }
    TickSqGuard(SQ_GUARD_FRIEND, "the Medic");
    if (SqLabelsDue())
    {
        SqShowFollowMarker(SQ_MORE_ANNOTATION, medic, "Keep the Medic alive", SQ_LABEL_LIFETIME);
    }
    if (!SqGuardShielded(SQ_GUARD_FRIEND))
    {
        float origin[3];
        GetClientAbsOrigin(medic, origin);
        SqHoldRobotMarker(SQ_MORE_MARKER_SLOT, origin);
    }
    return 0;
}

// ---- Crit window ------------------------------------------------------------------

bool SqStartCrits(char[] goal, int maxlen)
{
    g_SqGoal = SqScaledCount(g_SqCvarCritsCount.IntValue, g_SqCvarCritsPerMerc.IntValue, SqSquadSize());
    SqGiveCrits();
    FormatEx(goal, maxlen, "You have crits: destroy %d robots", g_SqGoal);
    return true;
}

// A few ticks long and refreshed, so they run out on their own when the
// plugin goes away.
void SqGiveCrits()
{
    g_SqCritsOn = true;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (SqIsLivingMerc(client))
        {
            TF2_AddCondition(client, SQ_CRITS, SQ_TICK * 4.0);
        }
    }
}

int SqTickCrits(bool timeUp)
{
    SqGiveCrits();
    return SqTickGroup(false, timeUp);
}

// ---- A group of robots ------------------------------------------------------------

void SqStartGroup()
{
    g_SqGoal = SqScaledCount(g_SqCvarGroupCount.IntValue, g_SqCvarGroupPerMerc.IntValue, SqSquadSize());
}

int SqTickGroup(bool broken, bool timeUp)
{
    char line[64];
    FormatEx(line, sizeof(line), "Robots  %d / %d", g_SqDone, g_SqGoal);
    SqHudLine(line);
    return SqGoalResult(g_SqDone, g_SqGoal, broken, timeUp);
}

bool SqStartNoShop(char[] goal, int maxlen)
{
    SqStartGroup();
    FormatEx(goal, maxlen, "Destroy %d robots, nobody buys an upgrade", g_SqGoal);
    return true;
}

// Ten times a second: credits that went down at the station were spent there.
void SqWatchPurchases()
{
    for (int client = 1; client <= MaxClients; client++)
    {
        int cash = SqIsLivingMerc(client) ? SqMercCash(client) : -1;
        if (cash >= 0 && SqBoughtUpgrade(g_SqCashBefore[client], cash, SqAtUpgradeStation(client)) && g_SqBuyerUserId == 0)
        {
            g_SqBuyerUserId = GetClientUserId(client);
        }
        g_SqCashBefore[client] = cash;
    }
}

int SqTickNoShop(bool timeUp)
{
    if (g_SqBuyerUserId != 0)
    {
        SqSetFail("Somebody bought an upgrade", true);
    }
    return SqTickGroup(g_SqBuyerUserId != 0, timeUp);
}

// ---- Last stand --------------------------------------------------------------------

// A living merc, 0 for none.
int SqRandomMerc()
{
    int first = GetRandomInt(1, MaxClients);
    for (int step = 0; step < MaxClients; step++)
    {
        int client = 1 + (first + step) % MaxClients;
        if (SqIsLivingMerc(client))
        {
            return client;
        }
    }
    return 0;
}

bool SqStartLastStand(char[] goal, int maxlen)
{
    int merc = SqRandomMerc();
    if (merc == 0)
    {
        return false;
    }
    g_SqMarkedUserId = GetClientUserId(merc);
    SqStartGroup();
    FormatEx(goal, maxlen, "Keep %N alive until %d robots are destroyed", merc, g_SqGoal);
    return true;
}

void SqMarkedDeath(int victim)
{
    if (g_SqMarkedUserId != 0 && GetClientUserId(victim) == g_SqMarkedUserId)
    {
        g_SqMarkedDown = true;
    }
}

int SqTickLastStand(bool timeUp)
{
    int merc = GetClientOfUserId(g_SqMarkedUserId);
    if (!g_SqMarkedDown && !SqIsLivingMerc(merc))
    {
        // The marked merc left: another one takes the mark.
        merc = SqRandomMerc();
        g_SqMarkedUserId = merc != 0 ? GetClientUserId(merc) : 0;
    }
    if (g_SqMarkedDown || merc == 0)
    {
        SqSetFail("The marked merc is down", true);
        return SqTickGroup(true, timeUp);
    }
    char line[64];
    float origin[3];
    GetClientAbsOrigin(merc, origin);
    SqHoldRobotMarker(SQ_MORE_MARKER_SLOT, origin);
    FormatEx(line, sizeof(line), "Marked: %N", merc);
    SqHudLine(line);
    if (SqLabelsDue())
    {
        SqShowFollowMarker(SQ_MORE_ANNOTATION, merc, "Keep alive", SQ_LABEL_LIFETIME);
    }
    return SqTickGroup(false, timeUp);
}
