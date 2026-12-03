#if defined _RENOWN_SPAWN_SAFETY_INCLUDED
    #endinput
#endif
#define _RENOWN_SPAWN_SAFETY_INCLUDED

#define RENOWN_SPAWN_POINT_LIMIT 128
#define RENOWN_SPAWN_GROUND_UP 12.0
#define RENOWN_SPAWN_GROUND_DOWN 128.0
#define RENOWN_SPAWN_CLEARANCE 2.0
#define RENOWN_NAV_SPAWN_ATTEMPTS 24

/**
 * Chooses a map-authored team spawn and verifies that a scaled player hull
 * can stand there. The map owns the anchors; the traces only accept or reject
 * them, so a bot is never teleported to an arbitrary guessed coordinate.
 */
bool FindRenownSafeSpawnOrigin(float origin[3], int team, int ignoreEntity = -1, float scale = 1.0)
{
    int spawns[RENOWN_SPAWN_POINT_LIMIT];
    int count = 0;
    int entity = -1;
    while ((entity = FindEntityByClassname(entity, "info_player_teamspawn")) != -1 && count < sizeof(spawns))
    {
        if (!IsRenownTeamSpawn(entity, team))
        {
            continue;
        }
        spawns[count++] = entity;
    }

    if (count == 0)
    {
        entity = -1;
        while ((entity = FindEntityByClassname(entity, "info_player_start")) != -1 && count < sizeof(spawns))
        {
            spawns[count++] = entity;
        }
    }

    if (count == 0)
    {
        return false;
    }

    int first = GetRandomInt(0, count - 1);
    for (int offset = 0; offset < count; offset++)
    {
        int selected = spawns[(first + offset) % count];
        float candidate[3];
        if (!GetRenownSpawnEntityOrigin(selected, candidate))
        {
            continue;
        }
        if (!FindRenownSafeSpawnCandidate(candidate, origin, ignoreEntity, scale))
        {
            continue;
        }
        return true;
    }
    return false;
}

/**
 * Reuses Titan's EC_Nav_CachePositions/EC_Nav_GetNextHidingSpot flow. Those
 * cached hiding spots are spread through the playable nav mesh rather than
 * the team's staging-room spawn entities.
 */
bool FindRandomRenownNavSpawnOrigin(float origin[3], int ignoreEntity = -1, float scale = 1.0)
{
    if (g_RenownSpawnLocations != null && g_RenownSpawnLocations.Length > 0)
    {
        int attempts = g_RenownSpawnLocations.Length;
        if (attempts > RENOWN_NAV_SPAWN_ATTEMPTS)
        {
            attempts = RENOWN_NAV_SPAWN_ATTEMPTS;
        }
        int first = GetRandomInt(0, g_RenownSpawnLocations.Length - 1);
        for (int offset = 0; offset < attempts; offset++)
        {
            float candidate[3];
            GetRenownSpawnLocation((first + offset) % g_RenownSpawnLocations.Length, candidate);
            if (FindRenownSafeSpawnCandidate(candidate, origin, ignoreEntity, scale))
            {
                return true;
            }
        }
    }

    if (!g_RenownNavCacheReady)
    {
        return false;
    }
    for (int attempt = 0; attempt < RENOWN_NAV_SPAWN_ATTEMPTS; attempt++)
    {
        float candidate[3];
        if (!GetRandomRenownRawNavPosition(candidate))
        {
            break;
        }
        if (!FindRenownSafeSpawnCandidate(candidate, origin, ignoreEntity, scale))
        {
            continue;
        }
        AddRenownSpawnLocation(origin);
        PersistRenownSpawnLocations();
        return true;
    }
    return false;
}

// The team a spawn point belongs to: its initial team, else its team; 0 for
// either team.
int GetRenownSpawnPointTeam(int entity)
{
    int team = 0;
    if (HasEntProp(entity, Prop_Data, "m_iInitialTeamNum"))
    {
        team = GetEntProp(entity, Prop_Data, "m_iInitialTeamNum");
    }
    if (team == 0 && HasEntProp(entity, Prop_Send, "m_iTeamNum"))
    {
        team = GetEntProp(entity, Prop_Send, "m_iTeamNum");
    }
    return team;
}

bool IsRenownTeamSpawn(int entity, int team)
{
    int spawnTeam = GetRenownSpawnPointTeam(entity);
    return spawnTeam == 0 || spawnTeam == team;
}

bool GetRenownSpawnEntityOrigin(int entity, float origin[3])
{
    if (HasEntProp(entity, Prop_Send, "m_vecOrigin"))
    {
        GetEntPropVector(entity, Prop_Send, "m_vecOrigin", origin);
        return true;
    }
    if (HasEntProp(entity, Prop_Data, "m_vecOrigin"))
    {
        GetEntPropVector(entity, Prop_Data, "m_vecOrigin", origin);
        return true;
    }
    return false;
}

bool FindRenownSafeSpawnCandidate(const float source[3], float destination[3], int ignoreEntity, float scale)
{
    if (scale < 0.75)
    {
        scale = 0.75;
    }
    if (scale > 2.0)
    {
        scale = 2.0;
    }

    float hullMins[3] = { -24.0, -24.0, 0.0 };
    float hullMaxs[3] = { 24.0, 24.0, 82.0 };
    ScaleVector(hullMins, scale);
    ScaleVector(hullMaxs, scale);
    if (IsRenownSpawnRoomPosition(source, hullMins, hullMaxs))
    {
        return false;
    }

    float rayStart[3];
    rayStart[0] = source[0];
    rayStart[1] = source[1];
    rayStart[2] = source[2] + RENOWN_SPAWN_GROUND_UP;
    float rayEnd[3];
    rayEnd[0] = source[0];
    rayEnd[1] = source[1];
    rayEnd[2] = source[2] - RENOWN_SPAWN_GROUND_DOWN;
    Handle groundTrace = TR_TraceRayFilterEx(rayStart, rayEnd, MASK_PLAYERSOLID, RayType_EndPoint, RenownSpawnTraceFilter, ignoreEntity);
    bool hasGround = TR_DidHit(groundTrace);
    if (hasGround)
    {
        TR_GetEndPosition(destination, groundTrace);
    }
    delete groundTrace;
    if (!hasGround)
    {
        return false;
    }

    destination[2] += RENOWN_SPAWN_CLEARANCE;
    if (IsRenownSpawnRoomPosition(destination, hullMins, hullMaxs))
    {
        return false;
    }

    Handle hullTrace = TR_TraceHullFilterEx(destination, destination, hullMins, hullMaxs, MASK_PLAYERSOLID, RenownSpawnTraceFilter, ignoreEntity);
    bool clear = !TR_DidHit(hullTrace);
    delete hullTrace;
    return clear;
}

bool IsRenownSpawnRoomPosition(const float origin[3], const float hullMins[3], const float hullMaxs[3])
{
    return IsRenownPositionInside("func_respawnroom", origin, hullMins, hullMaxs);
}

// True when a hull at origin touches any brush entity of this class.
bool IsRenownPositionInside(const char[] classname, const float origin[3], const float hullMins[3], const float hullMaxs[3])
{
    int entity = -1;
    while ((entity = FindEntityByClassname(entity, classname)) != -1)
    {
        Handle trace = TR_ClipRayHullToEntityEx(origin, origin, hullMins, hullMaxs, MASK_ALL, entity);
        bool inside = TR_DidHit(trace);
        delete trace;
        if (inside)
        {
            return true;
        }
    }
    return false;
}

public bool RenownSpawnTraceFilter(int entity, int contentsMask, any data)
{
    return entity != data;
}

#include "renown/spawn_cache.inc"
