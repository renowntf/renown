#if defined _RENOWN_GROUND_CRUMBS_INCLUDED
    #endinput
#endif
#define _RENOWN_GROUND_CRUMBS_INCLUDED

// The ground graph's breadcrumbs: where mercs and robots actually walked.
//
// Twice a second, on an Expedition map without a nav mesh, every living
// player on either team who stands on the ground and walks (no noclip, no
// ladder) leaves a crumb where they stand, unless a node is within
// RENOWN_GROUND_SPACING already or they stand in a spawn room. Renown's own
// RED bots (the Courier, the standing Engineers) leave none: they only stand
// or walk routes already planned. The robots walk the map from their spawn
// toward the hatch from wave 1, so the graph soon covers the road the
// Courier needs; the mercs fill in the rest. At most
// RENOWN_GROUND_CRUMBS_PER_TICK crumbs a tick keep the traces cheap, and the
// graph stops growing at RENOWN_GROUND_MAX_NODES. A new map starts empty.
// Included from ground_graph.inc.

#define RENOWN_GROUND_CRUMB_TICK 0.5
#define RENOWN_GROUND_CRUMBS_PER_TICK 4

// Bumped on every map, so the last map's timer stops.
int g_GroundCrumbSerial;

void StartRenownGroundCrumbs()
{
    g_GroundCrumbSerial++;
    ResetRenownGround();
    CreateTimer(RENOWN_GROUND_CRUMB_TICK, Timer_RenownGroundCrumbs, g_GroundCrumbSerial, TIMER_REPEAT | TIMER_FLAG_NO_MAPCHANGE);
}

public Action Timer_RenownGroundCrumbs(Handle timer, any serial)
{
    if (serial != g_GroundCrumbSerial)
    {
        return Plugin_Stop;
    }
    if (g_Mode != Mode_Expedition || IsRenownEscortNavReady())
    {
        return Plugin_Continue;
    }
    EnsureRenownGroundAnchors();
    int added = 0;
    for (int client = 1; client <= MaxClients && added < RENOWN_GROUND_CRUMBS_PER_TICK; client++)
    {
        float spot[3];
        if (GetRenownGroundCrumb(client, spot) && AddRenownGroundNode(spot, true) != -1)
        {
            added++;
        }
    }
    return Plugin_Continue;
}

// Where this player stands, when that makes a new crumb.
bool GetRenownGroundCrumb(int client, float spot[3])
{
    if (g_GroundNodeCount >= RENOWN_GROUND_MAX_NODES || !IsClientInGame(client) || !IsPlayerAlive(client) || g_DefenderBot[client])
    {
        return false;
    }
    int team = GetClientTeam(client);
    if (team != view_as<int>(TFTeam_Red) && team != view_as<int>(TFTeam_Blue))
    {
        return false;
    }
    if (!(GetEntityFlags(client) & FL_ONGROUND) || GetEntityMoveType(client) != MOVETYPE_WALK)
    {
        return false;
    }
    GetClientAbsOrigin(client, spot);
    spot[2] += RENOWN_SPAWN_CLEARANCE;
    if (!IsRenownGroundNodeNew(spot))
    {
        return false;
    }
    float hullMins[3] = { -24.0, -24.0, 0.0 };
    float hullMaxs[3] = { 24.0, 24.0, 82.0 };
    return !IsRenownSpawnRoomPosition(spot, hullMins, hullMaxs);
}
