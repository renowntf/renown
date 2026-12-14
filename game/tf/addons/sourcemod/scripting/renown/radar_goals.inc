#if defined _RENOWN_RADAR_GOALS_INCLUDED
    #endinput
#endif
#define _RENOWN_RADAR_GOALS_INCLUDED

// The live radar's goals of Renown's own modes (game-data
// live-radar-objective.ts), each only while its mode runs:
//
//   - Escort: the Civilian or the Courier (with its health, and whether the
//     Civilian is down) and the drop point it walks to, with how far along;
//   - Raid: the live capture point, its letter and how far it is taken;
//   - Expeditions: the extraction Teleporter while it is open.
//
// They go in each report while there are any, and count as changed only
// after a few steps, a hundredth of progress, a health step or a new state.
// Read from the modes' own state; nothing is hooked. Included from
// raid.inc's end, after the modes (escort.inc, extraction.inc, raid.inc).

// What the last report said. -1: not sent yet.
int g_RadarSentGoalCount = -1;
int g_RadarSentGoalKind[RENOWN_RADAR_MAX_GOALS];
int g_RadarSentGoalLabel[RENOWN_RADAR_MAX_GOALS];
float g_RadarSentGoalX[RENOWN_RADAR_MAX_GOALS];
float g_RadarSentGoalY[RENOWN_RADAR_MAX_GOALS];
int g_RadarSentGoalProgress[RENOWN_RADAR_MAX_GOALS];
int g_RadarSentGoalHealth[RENOWN_RADAR_MAX_GOALS];
bool g_RadarSentGoalDown[RENOWN_RADAR_MAX_GOALS];

void ForgetRenownRadarGoalsSent()
{
    g_RadarSentGoalCount = -1;
}

// The goal's word in the API (RADAR_GOAL_KINDS), or false for none.
bool GetRenownRadarGoalName(int kind, char[] name, int maxlen)
{
    switch (kind)
    {
        case RENOWN_RADAR_GOAL_CIVILIAN: strcopy(name, maxlen, "civilian");
        case RENOWN_RADAR_GOAL_COURIER: strcopy(name, maxlen, "courier");
        case RENOWN_RADAR_GOAL_DROP: strcopy(name, maxlen, "drop");
        case RENOWN_RADAR_GOAL_EXTRACT: strcopy(name, maxlen, "extract");
        case RENOWN_RADAR_GOAL_RAID: strcopy(name, maxlen, "raid");
        default:
        {
            name[0] = '\0';
            return false;
        }
    }
    return true;
}

// The Courier or the Civilian: a goal on the radar, not a merc.
bool IsRenownRadarGoalClient(int client)
{
    return client != 0 && client == GetRenownEscortCourier();
}

// The goals now. A progress or health of -1: none. Returns how many.
int ReadRenownRadarGoals(int[] kinds, int[] labels, float[] xs, float[] ys, int[] progress, int[] health, bool[] down)
{
    int count = 0;
    int courier = GetRenownEscortCourier();
    if (courier != 0 && IsPlayerAlive(courier))
    {
        float origin[3];
        GetClientAbsOrigin(courier, origin);
        kinds[count] = g_EscortVip ? RENOWN_RADAR_GOAL_CIVILIAN : RENOWN_RADAR_GOAL_COURIER;
        xs[count] = origin[0];
        ys[count] = origin[1];
        progress[count] = -1;
        health[count] = GetRenownRadarHealth(courier);
        down[count] = g_EscortVip && g_VipDown;
        count++;
    }
    if (g_EscortActive && g_EscortWaypointCount >= 2)
    {
        kinds[count] = RENOWN_RADAR_GOAL_DROP;
        xs[count] = g_EscortDropPoint[0];
        ys[count] = g_EscortDropPoint[1];
        progress[count] = RenownRadarFractionPermille(float(GetRenownEscortPercent()) / 100.0);
        health[count] = -1;
        down[count] = false;
        count++;
    }
    if (g_RaidActive && g_RaidCurrent >= 0 && g_RaidCurrent < g_RaidPointCount)
    {
        kinds[count] = RENOWN_RADAR_GOAL_RAID;
        labels[count] = g_RaidCurrent;
        xs[count] = g_RaidPoints[g_RaidCurrent][0];
        ys[count] = g_RaidPoints[g_RaidCurrent][1];
        progress[count] = RenownRadarFractionPermille(g_RaidProgress);
        health[count] = -1;
        down[count] = false;
        count++;
    }
    if (g_ExtractionOpen)
    {
        kinds[count] = RENOWN_RADAR_GOAL_EXTRACT;
        xs[count] = g_ExtractionOrigin[0];
        ys[count] = g_ExtractionOrigin[1];
        progress[count] = -1;
        health[count] = -1;
        down[count] = false;
        count++;
    }
    for (int index = 0; index < count; index++)
    {
        if (kinds[index] != RENOWN_RADAR_GOAL_RAID)
        {
            labels[index] = -1;
        }
    }
    return count;
}

bool HaveRenownRadarGoalsChanged()
{
    int kinds[RENOWN_RADAR_MAX_GOALS], labels[RENOWN_RADAR_MAX_GOALS], progress[RENOWN_RADAR_MAX_GOALS], health[RENOWN_RADAR_MAX_GOALS];
    float xs[RENOWN_RADAR_MAX_GOALS], ys[RENOWN_RADAR_MAX_GOALS];
    bool down[RENOWN_RADAR_MAX_GOALS];
    int count = ReadRenownRadarGoals(kinds, labels, xs, ys, progress, health, down);
    if (count != g_RadarSentGoalCount)
    {
        return true;
    }
    int courier = GetRenownEscortCourier();
    int maxHealth = courier != 0 ? GetRenownRadarMaxHealth(courier) : 0;
    for (int index = 0; index < count; index++)
    {
        if (kinds[index] != g_RadarSentGoalKind[index] || labels[index] != g_RadarSentGoalLabel[index] || down[index] != g_RadarSentGoalDown[index])
        {
            return true;
        }
        if (HasRenownRadarMoved(g_RadarSentGoalX[index], g_RadarSentGoalY[index], xs[index], ys[index]))
        {
            return true;
        }
        if (progress[index] >= 0 && HasRenownRadarProgressChanged(g_RadarSentGoalProgress[index], progress[index]))
        {
            return true;
        }
        if (health[index] >= 0 && HasRenownRadarHealthChanged(g_RadarSentGoalHealth[index], health[index], maxHealth))
        {
            return true;
        }
    }
    return false;
}

#if defined _ripext_included_
void AddRenownRadarGoals(JSONObject payload)
{
    int kinds[RENOWN_RADAR_MAX_GOALS], labels[RENOWN_RADAR_MAX_GOALS], progress[RENOWN_RADAR_MAX_GOALS], health[RENOWN_RADAR_MAX_GOALS];
    float xs[RENOWN_RADAR_MAX_GOALS], ys[RENOWN_RADAR_MAX_GOALS];
    bool down[RENOWN_RADAR_MAX_GOALS];
    int count = ReadRenownRadarGoals(kinds, labels, xs, ys, progress, health, down);
    g_RadarSentGoalCount = count;
    if (count == 0)
    {
        return;
    }
    int courier = GetRenownEscortCourier();
    int maxHealth = courier != 0 ? GetRenownRadarMaxHealth(courier) : 0;
    JSONArray goals = new JSONArray();
    char name[16];
    for (int index = 0; index < count; index++)
    {
        JSONObject goal = NewRenownRadarSpot(xs[index], ys[index]);
        GetRenownRadarGoalName(kinds[index], name, sizeof(name));
        goal.SetString("kind", name);
        if (labels[index] >= 0)
        {
            FormatEx(name, sizeof(name), "%c", 'A' + labels[index]);
            goal.SetString("label", name);
        }
        if (progress[index] >= 0)
        {
            goal.SetInt("progress", progress[index]);
        }
        // Health goes only with its most: the site draws a bar from both.
        if (health[index] >= 0 && maxHealth > 0)
        {
            goal.SetInt("health", health[index]);
            goal.SetInt("maxHealth", maxHealth);
        }
        if (down[index])
        {
            goal.SetBool("down", true);
        }
        goals.Push(goal);
        delete goal;
        g_RadarSentGoalKind[index] = kinds[index];
        g_RadarSentGoalLabel[index] = labels[index];
        g_RadarSentGoalX[index] = xs[index];
        g_RadarSentGoalY[index] = ys[index];
        g_RadarSentGoalProgress[index] = progress[index];
        g_RadarSentGoalHealth[index] = health[index];
        g_RadarSentGoalDown[index] = down[index];
    }
    payload.Set("goals", goals);
    delete goals;
}
#endif
