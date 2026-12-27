#if defined _RENOWN_SQ_ADAPTER_FORT_INCLUDED
    #endinput
#endif
#define _RENOWN_SQ_ADAPTER_FORT_INCLUDED

// The adapter's part for the fort (sidequest/fort.inc): Renown's run, places
// and robots, as adapter.inc does for the other side quests. Included from
// sidequest/adapter.inc.

// This run defends a fort. A won mission has none until the next map.
bool SqIsFortRun()
{
    if (g_SqTestRun != SQ_TEST_OFF)
    {
        return g_SqTestRun == SQ_TEST_FORT;
    }
    return GetRenownRunObjective() == RenownObjective_Fort && !IsRenownMissionOver();
}

// The setup before the wave and the wave itself. TF2 takes a plugin's
// entities away when it restarts a round, so nothing stands in between.
bool SqFortMayStand()
{
    if (g_SqTestRun != SQ_TEST_OFF || !IsRenownMvmRuntime())
    {
        return true;
    }
    RoundState state = GameRules_GetRoundState();
    return state == RoundState_BetweenRounds || state == RoundState_RoundRunning;
}

// The map has no room for the fort.
void SqHoldFort(const char[] reason)
{
    if (!g_SqTestRun)
    {
        HoldRenownObjective(RenownObjective_Fort, reason);
    }
}

// How much harder than stock the robots hit now: the squad's size and the
// modifiers together (robot_scale.inc).
float SqRobotDamageScale()
{
    return g_RenownScaleDamage > 0.0 ? g_RenownScaleDamage : 1.0;
}

// ---- Places -------------------------------------------------------------------

// The middle of the bomb hatch: the robots' capture zone, or any.
bool SqFindHatch(float origin[3])
{
    int pick = -1;
    int zone = -1;
    while ((zone = FindEntityByClassname(zone, "func_capturezone")) != -1)
    {
        if (GetEntProp(zone, Prop_Send, "m_iTeamNum") == RenownRobotTeam())
        {
            pick = zone;
            break;
        }
        if (pick == -1)
        {
            pick = zone;
        }
    }
    if (pick == -1)
    {
        return false;
    }
    float mins[3], maxs[3];
    GetRenownRadarEntityOrigin(pick, origin);
    GetEntPropVector(pick, Prop_Send, "m_vecMins", mins);
    GetEntPropVector(pick, Prop_Send, "m_vecMaxs", maxs);
    for (int axis = 0; axis < 3; axis++)
    {
        origin[axis] += (mins[axis] + maxs[axis]) / 2.0;
    }
    return true;
}

// The ground at point, when a player has room to stand on it now.
bool SqGroundAt(const float point[3], float ground[3])
{
    return FindRenownSpotAt(point, ground, -1, 1.0);
}

// Robots can walk to this ground.
bool SqGroundReachable(const float ground[3])
{
    return IsRenownNavSpotOpen(ground);
}

// ---- Robots -------------------------------------------------------------------

// How far from the fort this robot can hit it with what it holds; 0 when it
// cannot: a Medic heals, a Sentry Buster only blows up, a sapped robot stands.
float SqRobotReach(int client, float melee, float ranged)
{
    TFClassType class = TF2_GetPlayerClass(client);
    if (class == TFClass_Medic || TF2_IsPlayerInCondition(client, TFCond_Sapped) || SqIsBuster(client))
    {
        return 0.0;
    }
    int weapon = GetEntPropEnt(client, Prop_Send, "m_hActiveWeapon");
    if (weapon <= 0)
    {
        return 0.0;
    }
    // A Pyro's flames reach about as far as a swing.
    bool close = class == TFClass_Pyro || weapon == GetPlayerWeaponSlot(client, TFWeaponSlot_Melee);
    return close ? melee : ranged;
}

bool SqIsBuster(int client)
{
    return IsRenownSentryBusterClient(client);
}

bool SqIsGiant(int client)
{
    return IsRenownGiantRobot(client);
}

// Tanks within reach of origin, on the ground plane.
int SqCountTanksNear(const float origin[3], float reach)
{
    int count = 0;
    int tank = -1;
    while ((tank = FindEntityByClassname(tank, "tank_boss")) != -1)
    {
        float spot[3];
        GetEntPropVector(tank, Prop_Data, "m_vecAbsOrigin", spot);
        spot[2] = origin[2];
        if (GetVectorDistance(spot, origin) <= reach)
        {
            count++;
        }
    }
    return count;
}
