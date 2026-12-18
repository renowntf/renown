#if defined _RENOWN_SQ_ZONES_INCLUDED
    #endinput
#endif
#define _RENOWN_SQ_ZONES_INCLUDED

// The one marked spot of a defend, capture or extraction side quest: a label
// with the distance for every player, a ring on the ground, and, when the
// quest wants it, the robots sent there.

#define SQ_ZONE_MARKER_SLOT 3
#define SQ_ZONE_ANNOTATION (SQ_ANNOTATION_BASE + 4 * (MAXPLAYERS + 1))
// How far above or below the ring a player still counts as in it.
#define SQ_ZONE_HEIGHT 120.0
// How far a zone keeps from the robots' spawn when the map allows.
#define SQ_ZONE_FROM_ROBOTS 1200.0
#define SQ_ZONE_TRIES 16

bool g_SqZoneActive;
bool g_SqZoneCallsRobots;
float g_SqZoneOrigin[3];
float g_SqZoneRadius;
int g_SqZoneColor[4];
int g_SqBeamSprite = -1;
int g_SqHaloSprite = -1;

void SqZoneMapStart()
{
    g_SqBeamSprite = PrecacheModel("materials/sprites/laserbeam.vmt", true);
    g_SqHaloSprite = PrecacheModel("materials/sprites/halo01.vmt", true);
    g_SqZoneActive = false;
}

// An open spot away from the robots' spawn; any open spot when none is.
bool SqFindZoneSpot(float origin[3])
{
    SqReadRobotSpawns();
    bool found = false;
    for (int attempt = 0; attempt < SQ_ZONE_TRIES; attempt++)
    {
        float spot[3];
        if (!SqFindSpot(spot))
        {
            continue;
        }
        origin[0] = spot[0];
        origin[1] = spot[1];
        origin[2] = spot[2];
        found = true;
        if (SqSpotFits(SqDistanceFromRobotSpawn(spot), -1.0, SQ_ZONE_FROM_ROBOTS, 0.0))
        {
            return true;
        }
    }
    return found;
}

void SqZoneOpen(const float origin[3], float radius, bool callsRobots, int red, int green, int blue)
{
    g_SqZoneActive = true;
    g_SqZoneOrigin[0] = origin[0];
    g_SqZoneOrigin[1] = origin[1];
    g_SqZoneOrigin[2] = origin[2];
    g_SqZoneRadius = radius;
    g_SqZoneCallsRobots = callsRobots;
    g_SqZoneColor[0] = red;
    g_SqZoneColor[1] = green;
    g_SqZoneColor[2] = blue;
    g_SqZoneColor[3] = 220;
}

void SqZoneClose()
{
    if (!g_SqZoneActive)
    {
        return;
    }
    g_SqZoneActive = false;
    SqHideMarker(SQ_ZONE_ANNOTATION);
    SqReleaseRobotMarker(SQ_ZONE_MARKER_SLOT);
}

// Every tick: the label, the ring and the robots' marker.
void SqZoneRefresh(const char[] label)
{
    if (g_SqZoneActive && g_SqZoneCallsRobots)
    {
        SqHoldRobotMarker(SQ_ZONE_MARKER_SLOT, g_SqZoneOrigin);
    }
    if (!g_SqZoneActive || !SqLabelsDue())
    {
        return;
    }
    float above[3];
    above[0] = g_SqZoneOrigin[0];
    above[1] = g_SqZoneOrigin[1];
    above[2] = g_SqZoneOrigin[2] + 48.0;
    SqShowSpotMarker(SQ_ZONE_ANNOTATION, above, label, SQ_LABEL_LIFETIME);
    if (g_SqBeamSprite > 0)
    {
        float ground[3];
        ground[0] = g_SqZoneOrigin[0];
        ground[1] = g_SqZoneOrigin[1];
        ground[2] = g_SqZoneOrigin[2] + 8.0;
        TE_SetupBeamRingPoint(ground, g_SqZoneRadius * 2.0 - 1.0, g_SqZoneRadius * 2.0, g_SqBeamSprite, g_SqHaloSprite, 0, 15, SQ_TICK * 2.0 + 0.1, 6.0, 0.0, g_SqZoneColor, 0, 0);
        TE_SendToAll();
    }
}

bool SqInZone(int client)
{
    float origin[3];
    GetClientAbsOrigin(client, origin);
    if (FloatAbs(origin[2] - g_SqZoneOrigin[2]) > SQ_ZONE_HEIGHT)
    {
        return false;
    }
    origin[2] = g_SqZoneOrigin[2];
    return GetVectorDistance(origin, g_SqZoneOrigin) <= g_SqZoneRadius;
}

// Living mercs and robots in the zone, and every living merc.
void SqCountZone(int &mercs, int &robots, int &aliveMercs)
{
    mercs = 0;
    robots = 0;
    aliveMercs = 0;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (SqIsLivingMerc(client))
        {
            aliveMercs++;
            if (g_SqZoneActive && SqInZone(client))
            {
                mercs++;
            }
        }
        else if (g_SqZoneActive && SqIsLivingRobot(client) && SqInZone(client))
        {
            robots++;
        }
    }
}
