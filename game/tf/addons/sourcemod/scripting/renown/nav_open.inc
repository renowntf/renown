#if defined _RENOWN_NAV_OPEN_INCLUDED
    #endinput
#endif
#define _RENOWN_NAV_OPEN_INCLUDED

#include "renown/nav_network.inc"

// The walk network (nav_network.inc) of the map that is up, and whether a
// spot is on it. Two answers: IsRenownNavSpotOpen for mercs, items and
// everything else, IsRenownRobotSpotOpen for a robot that is put somewhere,
// which must get out without the mercs' spawn rooms (#462).
// Included from spawn_spots.inc, which reads the network with the nav places.

// Null when the map has no mesh, or one in pieces.
ArrayList g_RenownNavNetwork;
// The mercs' team NavNet_Robot was marked for.
int g_RenownRobotNetworkTeam;

// The walk network, when it holds at least a quarter of the mesh; else the
// mesh is in pieces (ladders, a mesh made in parts) and holds no spot to it.
void LoadRenownNavNetwork(ArrayList areas, ArrayList links)
{
    int open;
    ArrayList net = BuildRenownNavNetwork(areas, links, open);
    if (!IsRenownNavNetworkBigEnough(open, areas.Length))
    {
        LogMessage("Renown spawn spots on %s: the biggest walk network has %d of %d nav areas, too few to hold spots to it", g_CurrentMap, open, areas.Length);
        delete net;
        return;
    }
    g_RenownNavNetwork = net;
    LogMessage("Renown spawn spots on %s: walk network of %d of %d nav areas", g_CurrentMap, open, areas.Length);
    MarkRenownMapRobotNetwork(areas, links);
}

// The robots' part of it, for the side the mercs are on now.
void MarkRenownMapRobotNetwork(ArrayList areas, ArrayList links)
{
    g_RenownRobotNetworkTeam = RenownMercTeam();
    ArrayList rooms = CollectRenownNavRooms(g_RenownRobotNetworkTeam);
    int inRooms, cutOff;
    int size = MarkRenownRobotNetwork(g_RenownNavNetwork, areas, links, rooms, inRooms, cutOff);
    if (IsRenownNavNetworkBigEnough(size, areas.Length))
    {
        LogMessage("Renown robot spawns on %s: %d nav areas, %d left out (%d in the mercs' %d spawn rooms, %d cut off by them)", g_CurrentMap, size, inRooms + cutOff, inRooms, rooms.Length, cutOff);
    }
    else
    {
        LogMessage("Renown robot spawns on %s: without the mercs' %d spawn rooms only %d of %d nav areas hold together, too few; robots use the whole walk network", g_CurrentMap, rooms.Length, size, areas.Length);
    }
    delete rooms;
}

// The mercs changed sides on this map (an AOT mission's side is known only
// once it loads): the robots' part again. The nav places stay as they are, a
// caller can be walking through them.
void RereadRenownRobotNetwork()
{
    // Also when the mesh cannot be read again: not a read for every spot.
    g_RenownRobotNetworkTeam = RenownMercTeam();
    ArrayList areas, links;
    char reason[192], navMap[PLATFORM_MAX_PATH];
    GetCurrentMap(navMap, sizeof(navMap));
    if (!LoadRenownMapNavAreas(navMap, g_CurrentMap, areas, links, reason, sizeof(reason)))
    {
        LogMessage("Renown robot spawns on %s keep the other side's network: %s", g_CurrentMap, reason);
        return;
    }
    if (areas.Length == g_RenownNavNetwork.Length)
    {
        MarkRenownMapRobotNetwork(areas, links);
    }
    delete areas;
    delete links;
}

// On a nav area of the walk network with room for a robot (NavNet_Room);
// true without a walk network.
bool IsRenownNavSpotOpen(const float spot[3])
{
    GetRenownNavPlaces();
    return IsRenownSpotOnNetwork(spot, NavNet_Open);
}

// The same on the robots' network: a robot put here can walk to the mercs.
bool IsRenownRobotSpotOpen(const float spot[3])
{
    GetRenownNavPlaces();
    if (g_RenownNavNetwork != null && g_RenownRobotNetworkTeam != RenownMercTeam())
    {
        RereadRenownRobotNetwork();
    }
    return IsRenownSpotOnNetwork(spot, NavNet_Robot);
}

bool IsRenownSpotOnNetwork(const float spot[3], int network)
{
    if (g_RenownNavNetwork == null)
    {
        return true;
    }
    int area = FindRenownNavNetworkArea(g_RenownNavNetwork, spot, network);
    return area != -1 && g_RenownNavNetwork.Get(area, network) != 0
        && g_RenownNavNetwork.Get(area, NavNet_Room) != 0;
}
