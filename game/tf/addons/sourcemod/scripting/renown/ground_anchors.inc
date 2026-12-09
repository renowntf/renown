#if defined _RENOWN_GROUND_ANCHORS_INCLUDED
    #endinput
#endif
#define _RENOWN_GROUND_ANCHORS_INCLUDED

// The ground graph's map anchors: what every map already places on walkable
// ground. Health and ammo pickups and control points sit on the floor where
// players go, and a path_track chain is a road (the tank's in MvM, the cart's
// on payload) walked in steps of RENOWN_GROUND_TRACK_STEP. Each is snapped to
// the ground and kept out of the spawn rooms by the spawn checks
// (spawn_safety.inc). The teams' info_player_teamspawn points stand inside
// the spawn rooms, so they are no nodes: the planner reads them for the
// direction (start beside RED's, ends clear of the robots'). Included from
// ground_graph.inc.

#define RENOWN_GROUND_TRACK_STEP 128.0
// More path_track than this on one map are left out.
#define RENOWN_GROUND_MAX_TRACKS 512

// Once per map, the first time the graph is wanted.
void EnsureRenownGroundAnchors()
{
    if (g_GroundAnchorsDone || IsRenownEscortNavReady())
    {
        return;
    }
    g_GroundAnchorsDone = true;
    static const char pickups[][] =
    {
        "team_control_point",
        "item_healthkit_small",
        "item_healthkit_medium",
        "item_healthkit_full",
        "item_ammopack_small",
        "item_ammopack_medium",
        "item_ammopack_full"
    };
    for (int kind = 0; kind < sizeof(pickups); kind++)
    {
        int entity = -1;
        while ((entity = FindEntityByClassname(entity, pickups[kind])) != -1)
        {
            float origin[3];
            if (GetRenownSpawnEntityOrigin(entity, origin))
            {
                AddRenownGroundAnchor(origin);
            }
        }
    }
    int tracks = 0;
    int entity = -1;
    while ((entity = FindEntityByClassname(entity, "path_track")) != -1 && tracks < RENOWN_GROUND_MAX_TRACKS)
    {
        AddRenownGroundTrack(entity);
        tracks++;
    }
    LogMessage("Renown has no nav mesh on %s: the ground graph starts with %d map anchors (pickups, control points, %d path_track) and grows with breadcrumbs where mercs and robots walk", g_CurrentMap, g_GroundAnchorCount, tracks);
}

// One track and the way to the next, in steps.
void AddRenownGroundTrack(int track)
{
    float from[3];
    if (!GetRenownSpawnEntityOrigin(track, from))
    {
        return;
    }
    AddRenownGroundAnchor(from);
    int next = HasEntProp(track, Prop_Data, "m_pnext") ? GetEntPropEnt(track, Prop_Data, "m_pnext") : -1;
    float to[3];
    if (next <= MaxClients || !IsValidEntity(next) || !GetRenownSpawnEntityOrigin(next, to))
    {
        return;
    }
    int steps = RoundToFloor(GetVectorDistance(from, to) / RENOWN_GROUND_TRACK_STEP);
    for (int step = 1; step < steps; step++)
    {
        float t = float(step) / float(steps);
        float point[3];
        point[0] = from[0] + (to[0] - from[0]) * t;
        point[1] = from[1] + (to[1] - from[1]) * t;
        point[2] = from[2] + (to[2] - from[2]) * t;
        AddRenownGroundAnchor(point);
    }
}

// Snapped to the ground with a slim hull (a pickup may sit by a wall), and
// only when no node is close already.
void AddRenownGroundAnchor(const float origin[3])
{
    float ground[3];
    if (FindRenownSafeSpawnCandidate(origin, ground, -1, 0.75) && IsRenownGroundNodeNew(ground))
    {
        AddRenownGroundNode(ground, false);
    }
}
