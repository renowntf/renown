#if defined _RENOWN_SQ_ENGINEERS_INCLUDED
    #endinput
#endif
#define _RENOWN_SQ_ENGINEERS_INCLUDED

// The friendly Engineers of the Civilian mode and the Protect side quest:
// stock RED Engineers that stand at open spots away from the robots' spawn
// and from each other. Every player sees each one's health on the HUD, the
// lowest on TF2's boss bar, and a label over it, through walls; the robots
// get a marker on each.

#define SQ_MAX_ENGINEERS 3
#define SQ_ENGINEER_FROM_ROBOTS 1000.0
#define SQ_ENGINEER_APART 700.0
#define SQ_ENGINEER_TRIES 24

char g_SqEngineerNames[SQ_MAX_ENGINEERS][] = { "Engineer A", "Engineer B", "Engineer C" };
int g_SqEngineerUserIds[SQ_MAX_ENGINEERS];
int g_SqEngineerMost[SQ_MAX_ENGINEERS];
// Each Engineer's id on TF2's boss bar (SqBarAdd), 0 for none.
int g_SqEngineerBar[SQ_MAX_ENGINEERS];
int g_SqEngineerCount;

void SqEngineersMapStart()
{
    for (int slot = 0; slot < SQ_MAX_ENGINEERS; slot++)
    {
        g_SqEngineerUserIds[slot] = 0;
        g_SqEngineerBar[slot] = 0;
    }
    g_SqEngineerCount = 0;
}

int SqEngineerAnnotation(int slot)
{
    return SQ_ANNOTATION_BASE + slot * (MAXPLAYERS + 1);
}

int GetSqEngineer(int slot)
{
    int userId = g_SqEngineerUserIds[slot];
    return userId != 0 ? GetClientOfUserId(userId) : 0;
}

// Picks count spots: first far from the robots' spawn and apart, then any
// open spot. Returns how many it found.
int SqPickEngineerSpots(int count, float spots[SQ_MAX_ENGINEERS][3])
{
    SqReadRobotSpawns();
    int placed = 0;
    for (int pass = 0; pass < 2 && placed < count; pass++)
    {
        for (int attempt = 0; attempt < SQ_ENGINEER_TRIES && placed < count; attempt++)
        {
            float spot[3];
            if (!SqFindSpot(spot))
            {
                continue;
            }
            float fromOthers = -1.0;
            for (int other = 0; other < placed; other++)
            {
                float distance = GetVectorDistance(spot, spots[other]);
                if (fromOthers < 0.0 || distance < fromOthers)
                {
                    fromOthers = distance;
                }
            }
            if (pass == 0 && !SqSpotFits(SqDistanceFromRobotSpawn(spot), fromOthers, SQ_ENGINEER_FROM_ROBOTS, SQ_ENGINEER_APART))
            {
                continue;
            }
            spots[placed][0] = spot[0];
            spots[placed][1] = spot[1];
            spots[placed][2] = spot[2];
            placed++;
        }
    }
    return placed;
}

// Puts count Engineers with health each on the map. Returns how many stand;
// none stay when fewer than count could. guarded ones (Protect) stand near
// the mercs and get the shield and the damage limit of guard.inc.
int SqSpawnEngineers(int count, int health, bool guarded = false)
{
    SqRemoveEngineers();
    if (count > SQ_MAX_ENGINEERS)
    {
        count = SQ_MAX_ENGINEERS;
    }
    float spots[SQ_MAX_ENGINEERS][3];
    if ((!guarded || SqPickGuardedSpots(count, spots) < count) && SqPickEngineerSpots(count, spots) < count)
    {
        return 0;
    }
    for (int slot = 0; slot < count; slot++)
    {
        int bot = CreateFakeClient(g_SqEngineerNames[slot]);
        if (bot <= 0 || bot > MaxClients)
        {
            SqRemoveEngineers();
            return 0;
        }
        SqMarkFriendlyBot(bot);
        ChangeClientTeam(bot, SqMercTeam());
        TF2_SetPlayerClass(bot, TFClass_Engineer, false, true);
        TF2_RespawnPlayer(bot);
        SqDressFriendly(bot);
        TeleportEntity(bot, spots[slot], NULL_VECTOR, NULL_VECTOR);
        SqSetMaxHealth(bot, health);
        if (HasEntProp(bot, Prop_Send, "m_bGlowEnabled"))
        {
            SetEntProp(bot, Prop_Send, "m_bGlowEnabled", 1);
        }
        g_SqEngineerUserIds[slot] = GetClientUserId(bot);
        g_SqEngineerMost[slot] = health;
        g_SqEngineerBar[slot] = SqBarAdd(g_SqEngineerNames[slot], health);
        g_SqEngineerCount = slot + 1;
        if (guarded)
        {
            SqGuardStart(slot, bot, health);
        }
    }
    return g_SqEngineerCount;
}

// Every tick: the labels and the robots' markers, and the HUD lines. Returns
// the slot of an Engineer that is down or gone, or -1 when all stand.
int SqTickEngineers()
{
    int fallen = -1;
    for (int slot = 0; slot < g_SqEngineerCount; slot++)
    {
        int bot = GetSqEngineer(slot);
        if (bot <= 0 || !IsClientInGame(bot) || !IsPlayerAlive(bot))
        {
            if (fallen == -1)
            {
                fallen = slot;
            }
            SqHudHealth(g_SqEngineerNames[slot], 0, g_SqEngineerMost[slot]);
            SqBarSet(g_SqEngineerBar[slot], 0);
            continue;
        }
        TickSqGuard(slot, g_SqEngineerNames[slot]);
        int health = GetClientHealth(bot);
        SqHudHealth(g_SqEngineerNames[slot], health, g_SqEngineerMost[slot]);
        SqBarSet(g_SqEngineerBar[slot], health);
        if (SqLabelsDue())
        {
            char label[48];
            FormatEx(label, sizeof(label), "%s  %d HP", g_SqEngineerNames[slot], health);
            SqShowFollowMarker(SqEngineerAnnotation(slot), bot, label, SQ_LABEL_LIFETIME);
        }
        if (SqGuardShielded(slot))
        {
            // The robots are sent to it once its Uber is over.
            continue;
        }
        float origin[3];
        GetClientAbsOrigin(bot, origin);
        SqHoldRobotMarker(slot, origin);
    }
    return fallen;
}

// The Engineer standing, or the slot is empty.
int CountSqEngineersStanding()
{
    int standing = 0;
    for (int slot = 0; slot < g_SqEngineerCount; slot++)
    {
        int bot = GetSqEngineer(slot);
        if (bot > 0 && IsClientInGame(bot) && IsPlayerAlive(bot))
        {
            standing++;
        }
    }
    return standing;
}

void SqRemoveEngineers()
{
    for (int slot = 0; slot < SQ_MAX_ENGINEERS; slot++)
    {
        SqHideMarker(SqEngineerAnnotation(slot));
        SqReleaseRobotMarker(slot);
        SqGuardStop(slot);
        SqBarClear(g_SqEngineerBar[slot]);
        g_SqEngineerBar[slot] = 0;
        int bot = GetSqEngineer(slot);
        g_SqEngineerUserIds[slot] = 0;
        if (bot > 0 && IsClientInGame(bot) && IsFakeClient(bot))
        {
            KickClient(bot, "Side quest over");
        }
    }
    g_SqEngineerCount = 0;
}
