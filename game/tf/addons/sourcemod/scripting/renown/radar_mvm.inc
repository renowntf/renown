#if defined _RENOWN_RADAR_MVM_INCLUDED
    #endinput
#endif
#define _RENOWN_RADAR_MVM_INCLUDED

// The live radar's Mann vs. Machine parts (radar.inc): the Tanks, the bomb
// and its hatch, read from entity properties. Nothing here is hooked.
// Included from radar.inc.

void GetRenownRadarEntityOrigin(int entity, float origin[3])
{
    GetEntPropVector(entity, Prop_Data, "m_vecAbsOrigin", origin);
}

// The Tanks on the map now, in entity order. Returns how many.
int ReadRenownRadarTanks(int[] refs, float[] xs, float[] ys, int[] healths)
{
    int count = 0;
    int tank = -1;
    while (count < RENOWN_RADAR_MAX_TANKS && (tank = FindEntityByClassname(tank, "tank_boss")) != -1)
    {
        // On an Attack mission the Tank drives for the mercs: no robot.
        if (GetEntProp(tank, Prop_Send, "m_iTeamNum") != RenownRobotTeam())
        {
            continue;
        }
        float origin[3];
        GetRenownRadarEntityOrigin(tank, origin);
        refs[count] = EntIndexToEntRef(tank);
        xs[count] = origin[0];
        ys[count] = origin[1];
        healths[count] = RenownRadarPermille(GetEntProp(tank, Prop_Data, "m_iHealth"), GetEntProp(tank, Prop_Data, "m_iMaxHealth"));
        count++;
    }
    return count;
}

bool HaveRenownRadarTanksChanged(int count, const int[] refs, const float[] xs, const float[] ys, const int[] healths)
{
    if (count != g_RadarSentTankCount)
    {
        return true;
    }
    for (int index = 0; index < count; index++)
    {
        if (refs[index] != g_RadarSentTankRef[index] || HasRenownRadarTankChanged(g_RadarSentTankHealth[index], healths[index], g_RadarSentTankX[index], g_RadarSentTankY[index], xs[index], ys[index]))
        {
            return true;
        }
    }
    return false;
}

bool IsRenownRadarDisabled(int entity, PropType type)
{
    return HasEntProp(entity, type, "m_bDisabled") && GetEntProp(entity, type, "m_bDisabled") != 0;
}

// The client that carries a flag, or 0.
int FindRenownRadarFlagCarrier(int flag)
{
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsClientInGame(client) && IsPlayerAlive(client) && HasEntProp(client, Prop_Send, "m_hItem") && GetEntPropEnt(client, Prop_Send, "m_hItem") == flag)
        {
            return client;
        }
    }
    return 0;
}

// The bomb: the flag the robots carry. The robots' markers are
// flags too, and so is AOT's robot marker; they are left out. A carried flag comes first, then BLU's (RED's intel in
// Attack on Teufort's capture the flag). False when there is none, and on a
// map whose objective is a cart or a point (radar_objective.inc).
bool ReadRenownRadarBomb(int &carrierUserId, float &x, float &y)
{
    if (!UsesRenownRadarBomb())
    {
        return false;
    }
    int team = GetRenownRadarBombTeam();
    int best = -1;
    int bestCarrier = 0;
    bool bestOurs = false;
    int flag = -1;
    while ((flag = FindEntityByClassname(flag, "item_teamflag")) != -1)
    {
        if (!IsRenownRadarMapFlag(flag) || IsRenownRadarDisabled(flag, Prop_Send))
        {
            continue;
        }
        int carrier = FindRenownRadarFlagCarrier(flag);
        bool ours = GetEntProp(flag, Prop_Send, "m_iTeamNum") == team;
        if (best == -1 || (carrier > 0 && bestCarrier == 0) || (bestCarrier == 0 && carrier == 0 && ours && !bestOurs))
        {
            best = flag;
            bestCarrier = carrier;
            bestOurs = ours;
        }
    }
    if (best == -1)
    {
        return false;
    }
    float origin[3];
    if (bestCarrier > 0)
    {
        GetClientAbsOrigin(bestCarrier, origin);
    }
    else
    {
        GetRenownRadarEntityOrigin(best, origin);
    }
    carrierUserId = bestCarrier > 0 ? GetClientUserId(bestCarrier) : 0;
    x = origin[0];
    y = origin[1];
    return true;
}

bool HasRenownRadarBombChanged(bool bomb, int carrierUserId, float x, float y)
{
    if (g_RadarSentBomb != (bomb ? 1 : 0))
    {
        return true;
    }
    return bomb && (carrierUserId != g_RadarSentBombCarrier || HasRenownRadarMoved(g_RadarSentBombX, g_RadarSentBombY, x, y));
}

// The bomb hatch: the middle of BLU's capture zone (any zone when none is
// BLU's). False when the map has none.
bool ReadRenownRadarHatch(float &x, float &y)
{
    if (!UsesRenownRadarBomb())
    {
        return false;
    }
    int pick = -1;
    int zone = -1;
    while ((zone = FindEntityByClassname(zone, "func_capturezone")) != -1)
    {
        if (IsRenownRadarDisabled(zone, Prop_Data))
        {
            continue;
        }
        if (GetEntProp(zone, Prop_Send, "m_iTeamNum") == view_as<int>(TFTeam_Blue))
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
    float origin[3], mins[3], maxs[3];
    GetRenownRadarEntityOrigin(pick, origin);
    GetEntPropVector(pick, Prop_Send, "m_vecMins", mins);
    GetEntPropVector(pick, Prop_Send, "m_vecMaxs", maxs);
    x = origin[0] + (mins[0] + maxs[0]) / 2.0;
    y = origin[1] + (mins[1] + maxs[1]) / 2.0;
    return true;
}
