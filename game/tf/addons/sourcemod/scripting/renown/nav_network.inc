#if defined _RENOWN_NAV_NETWORK_INCLUDED
    #endinput
#endif
#define _RENOWN_NAV_NETWORK_INCLUDED

#include <navfile>

// The walk network of a map's nav mesh: the areas a bot can walk to from the
// rest of the map and walk back out of. That is the largest strongly
// connected part of the nav graph (its connections are one way: a drop
// links only down). Everything else is a pocket or an island, and a point
// on no area is off the mesh. navfile.inc reads the mesh through the game's
// file system, so it is the one TF2's bots path on: tf2_misc.vpk's copy
// comes before a loose maps/<map>.nav. navmesh.smx opens the loose file
// first, so its hiding spots can come from another mesh: on cp_foundry the
// community mesh in tf/maps put robots on a roof at z 192 and a ledge at
// -1111 -487 that the game's mesh does not cover. They stood still, could
// not be hurt, and wave 1 never ended (12 Dec 2026).
//
// The robots' network is smaller. TF2 marks every area that overlaps a
// func_respawnroom's box as that team's spawn room, and no bot of the other
// team finds a path through one. On mvm_decoy a corner beside each of RED's
// spawn doors (areas 338, 443, 754 and 756) has only such an area for a
// neighbour: robots put there pushed against a wall and held the wave open
// for over 10 minutes (29 Dec 2026, #462). So the mercs' spawn rooms are
// taken out, and what is then the largest strongly connected part is where
// robots are put. Mercs walk through their own rooms and keep the whole
// walk network.
//
// Stands on its own (navfile.inc and sdktools), so the AOT self-test checks
// robots against the same network. Included from nav_open.inc.

// One row per nav area, in the nav file's order.
enum
{
    NavNet_MinX,
    NavNet_MinY,
    NavNet_MaxX,
    NavNet_MaxY,
    NavNet_LowZ,
    NavNet_HighZ,
    // 1 on the walk network.
    NavNet_Open,
    // 1 on the robots' network (MarkRenownRobotNetwork); as NavNet_Open
    // until that is marked.
    NavNet_Robot,
    // Areas in its strongly connected part.
    NavNet_PartSize,
    // 1 when a robot can be put on it: as wide as a hull, and not a crouch,
    // jump, stop or obstacle top area (a rail or a fence top) or one marked
    // no spawning.
    NavNet_Room,
    NavNet_Block
};

// A point counts as on an area this far past its edge (areas meet edge to
// edge; a spot found next to a wall may sit on the line).
#define RENOWN_NAV_NET_EDGE 8.0
// A point stands on an area from this far under its lowest corner to this
// far over its highest (spots are 2 units over the ground; a step or a slope
// in between).
#define RENOWN_NAV_NET_BELOW 24.0
#define RENOWN_NAV_NET_ABOVE 72.0
// The narrowest area a robot is put on: a hull. On ctf_2fort a 10 unit wide
// rail top at -1050 1533 99 links both ways to the floor beside it, so it is
// on the walk network; robots put on it slid off into the gap at its foot,
// off every area (Windows self-test, 13 Dec 2026).
#define RENOWN_NAV_NET_ROOM 48.0
// An area this far under a spawn room's floor is still in it: the room's box
// often starts at the floor the mesh lies on.
#define RENOWN_NAV_ROOM_FLOOR 1.0
// navfile.inc reads the flags but names only some of them.
#define RENOWN_NAV_NET_OBSTACLE_TOP 0x4000
#define RENOWN_NAV_NET_NO_ROOM (NAVFILE_MESH_CROUCH | NAVFILE_MESH_JUMP | NAVFILE_MESH_NO_JUMP | NAVFILE_MESH_STOP | RENOWN_NAV_NET_OBSTACLE_TOP)

// LoadNavFileAreas for the map that is up. A Workshop map is running as
// workshop/<name>.ugc<id>, but its author packs the mesh as maps/<name>.nav,
// the only name known then: mvm_spacepost_rc1b had no spawn places at all
// (21 Dec 2026, #240). So the full name first, then the plain one. When both
// fail, `reason` is the full name's.
stock bool LoadRenownMapNavAreas(const char[] fullMap, const char[] plainMap, ArrayList &areas, ArrayList &links, char[] reason, int maxlen)
{
    if (LoadNavFileAreas(fullMap, areas, links, reason, maxlen))
    {
        return true;
    }
    if (plainMap[0] == '\0' || StrEqual(fullMap, plainMap, false))
    {
        return false;
    }
    char plainReason[192];
    return LoadNavFileAreas(plainMap, areas, links, plainReason, sizeof(plainReason));
}

// Marks each area of `areas`/`links` (LoadNavFileAreas) open or not. Returns
// the new table, which the caller owns; `openCount` gets the size of the
// walk network.
stock ArrayList BuildRenownNavNetwork(ArrayList areas, ArrayList links, int &openCount)
{
    int count = areas.Length;
    ArrayList part = new ArrayList();
    // Kept off the plugin's stack: a mesh can have thousands of parts.
    ArrayList sizes = new ArrayList();
    int main = FindRenownMainNavPart(areas, links, part, sizes);
    ArrayList net = new ArrayList(NavNet_Block);
    openCount = 0;
    int row[NavNet_Block];
    for (int area = 0; area < count; area++)
    {
        float lowZ = GetNavFileFloat(areas, area, NavArea_NwZ);
        float highZ = lowZ;
        static const int corners[3] = { NavArea_SeZ, NavArea_NeZ, NavArea_SwZ };
        for (int corner = 0; corner < sizeof(corners); corner++)
        {
            float z = GetNavFileFloat(areas, area, corners[corner]);
            lowZ = z < lowZ ? z : lowZ;
            highZ = z > highZ ? z : highZ;
        }
        row[NavNet_MinX] = areas.Get(area, NavArea_NwX);
        row[NavNet_MinY] = areas.Get(area, NavArea_NwY);
        row[NavNet_MaxX] = areas.Get(area, NavArea_SeX);
        row[NavNet_MaxY] = areas.Get(area, NavArea_SeY);
        row[NavNet_LowZ] = view_as<int>(lowZ);
        row[NavNet_HighZ] = view_as<int>(highZ);
        row[NavNet_Open] = part.Get(area) == main ? 1 : 0;
        row[NavNet_Robot] = row[NavNet_Open];
        row[NavNet_PartSize] = sizes.Get(part.Get(area));
        row[NavNet_Room] = GetNavFileWidth(areas, area) >= RENOWN_NAV_NET_ROOM
            && (areas.Get(area, NavArea_Flags) & RENOWN_NAV_NET_NO_ROOM) == 0
            && (areas.Get(area, NavArea_TfFlags) & NAVFILE_TF_NO_SPAWNING) == 0 ? 1 : 0;
        openCount += row[NavNet_Open];
        net.PushArray(row, NavNet_Block);
    }
    delete part;
    delete sizes;
    return net;
}

// A network holds spots only with at least a quarter of the mesh: less is a
// mesh in pieces (ladders, a mesh made in parts).
stock bool IsRenownNavNetworkBigEnough(int size, int areaCount)
{
    return size * 4 >= areaCount;
}

// The boxes of a team's spawn rooms, as TF2 marks the mesh with them: min x,
// y, z, max x, y, z. A room that is off for now counts too, since the map can
// switch it on in the middle of a wave.
stock ArrayList CollectRenownNavRooms(int team)
{
    ArrayList rooms = new ArrayList(6);
    int room = -1;
    while ((room = FindEntityByClassname(room, "func_respawnroom")) != -1)
    {
        if (GetEntProp(room, Prop_Send, "m_iTeamNum") != team)
        {
            continue;
        }
        float origin[3], mins[3], maxs[3], box[6];
        GetEntPropVector(room, Prop_Data, "m_vecAbsOrigin", origin);
        GetEntPropVector(room, Prop_Send, "m_vecMins", mins);
        GetEntPropVector(room, Prop_Send, "m_vecMaxs", maxs);
        for (int axis = 0; axis < 3; axis++)
        {
            box[axis] = origin[axis] + mins[axis];
            box[axis + 3] = origin[axis] + maxs[axis];
        }
        rooms.PushArray(box, 6);
    }
    return rooms;
}

// The area overlaps one of the boxes; one that only meets its side does not.
stock bool IsRenownNavAreaInRooms(ArrayList net, int area, ArrayList rooms)
{
    int row[NavNet_Block];
    net.GetArray(area, row, NavNet_Block);
    for (int room = 0; room < rooms.Length; room++)
    {
        float box[6];
        rooms.GetArray(room, box, 6);
        if (view_as<float>(row[NavNet_MinX]) < box[3] && view_as<float>(row[NavNet_MaxX]) > box[0]
            && view_as<float>(row[NavNet_MinY]) < box[4] && view_as<float>(row[NavNet_MaxY]) > box[1]
            && view_as<float>(row[NavNet_LowZ]) < box[5] && view_as<float>(row[NavNet_HighZ]) >= box[2] - RENOWN_NAV_ROOM_FLOOR)
        {
            return true;
        }
    }
    return false;
}

// Marks NavNet_Robot in `net` (BuildRenownNavNetwork of the same lists): the
// largest part of the walk network without the areas in `rooms`. Returns its
// size. When that is too small to hold spots, robots keep the walk network.
// `inRooms` gets the areas of the walk network in a room, `cutOff` those
// outside that a robot cannot walk to or out of without passing one.
stock int MarkRenownRobotNetwork(ArrayList net, ArrayList areas, ArrayList links, ArrayList rooms, int &inRooms, int &cutOff)
{
    int count = net.Length;
    int open;
    inRooms = 0;
    ArrayList skip = new ArrayList();
    skip.Resize(count);
    for (int area = 0; area < count; area++)
    {
        bool isOpen = net.Get(area, NavNet_Open) != 0;
        bool inRoom = isOpen && IsRenownNavAreaInRooms(net, area, rooms);
        open += isOpen ? 1 : 0;
        inRooms += inRoom ? 1 : 0;
        skip.Set(area, isOpen && !inRoom ? 0 : 1);
        net.Set(area, isOpen ? 1 : 0, NavNet_Robot);
    }
    ArrayList part = new ArrayList();
    ArrayList sizes = new ArrayList();
    int main = FindRenownMainNavPart(areas, links, part, sizes, skip);
    int size = main == -1 ? 0 : sizes.Get(main);
    cutOff = open - inRooms - size;
    if (main != -1 && IsRenownNavNetworkBigEnough(size, count))
    {
        for (int area = 0; area < count; area++)
        {
            net.Set(area, part.Get(area) == main ? 1 : 0, NavNet_Robot);
        }
    }
    delete skip;
    delete part;
    delete sizes;
    return size;
}

// The number of the largest strongly connected part, -1 without any. `part`
// and `skip` are FindRenownNavParts's; `sizes` gets the areas in each part.
stock int FindRenownMainNavPart(ArrayList areas, ArrayList links, ArrayList part, ArrayList sizes, ArrayList skip = null)
{
    int parts = FindRenownNavParts(areas, links, part, skip);
    sizes.Resize(parts);
    for (int index = 0; index < parts; index++)
    {
        sizes.Set(index, 0);
    }
    for (int area = 0; area < areas.Length; area++)
    {
        int index = part.Get(area);
        if (index != -1)
        {
            sizes.Set(index, sizes.Get(index) + 1);
        }
    }
    int main = -1;
    for (int index = 0; index < parts; index++)
    {
        if (main == -1 || sizes.Get(index) > sizes.Get(main))
        {
            main = index;
        }
    }
    return main;
}

// Tarjan's strongly connected parts, without recursion (a big mesh is
// deeper than the plugin's stack). `part` gets one part number per area.
// `skip` (one cell per area) takes the areas set to 1 out of the graph: they
// are in no part (-1). Returns how many parts there are.
stock int FindRenownNavParts(ArrayList areas, ArrayList links, ArrayList part, ArrayList skip = null)
{
    int count = areas.Length;
    // Per area: visit order, lowest order reachable, on the stack.
    ArrayList state = new ArrayList(3);
    state.Resize(count);
    part.Clear();
    part.Resize(count);
    for (int area = 0; area < count; area++)
    {
        state.Set(area, -1, 0);
        state.Set(area, 0, 1);
        state.Set(area, 0, 2);
        part.Set(area, -1);
    }
    ArrayList stack = new ArrayList();
    // [area, next link to follow]
    ArrayList work = new ArrayList(2);
    int order;
    int parts;
    for (int root = 0; root < count; root++)
    {
        if (state.Get(root, 0) != -1 || (skip != null && skip.Get(root) != 0))
        {
            continue;
        }
        PushRenownNavWork(work, root);
        while (work.Length > 0)
        {
            int top = work.Length - 1;
            int area = work.Get(top, 0);
            int edge = work.Get(top, 1);
            if (state.Get(area, 0) == -1)
            {
                state.Set(area, order, 0);
                state.Set(area, order, 1);
                state.Set(area, 1, 2);
                order++;
                stack.Push(area);
            }
            if (edge < areas.Get(area, NavArea_Links))
            {
                work.Set(top, edge + 1, 1);
                int next = links.Get(areas.Get(area, NavArea_Link) + edge, 0);
                if (next < 0 || (skip != null && skip.Get(next) != 0))
                {
                    continue;
                }
                if (state.Get(next, 0) == -1)
                {
                    PushRenownNavWork(work, next);
                }
                else if (state.Get(next, 2) != 0 && state.Get(next, 0) < state.Get(area, 1))
                {
                    state.Set(area, state.Get(next, 0), 1);
                }
                continue;
            }
            work.Erase(top);
            if (top > 0)
            {
                int parent = work.Get(top - 1, 0);
                if (state.Get(area, 1) < state.Get(parent, 1))
                {
                    state.Set(parent, state.Get(area, 1), 1);
                }
            }
            if (state.Get(area, 1) == state.Get(area, 0))
            {
                int member;
                do
                {
                    member = stack.Get(stack.Length - 1);
                    stack.Erase(stack.Length - 1);
                    state.Set(member, 0, 2);
                    part.Set(member, parts);
                }
                while (member != area);
                parts++;
            }
        }
    }
    delete state;
    delete stack;
    delete work;
    return parts;
}

stock void PushRenownNavWork(ArrayList work, int area)
{
    int row = work.Push(area);
    work.Set(row, 0, 1);
}

// The area a point stands on: the nearest in height of the areas under it.
// Of two as near (an edge both share), an open one, then one with room.
// `network` is the one that counts as open: NavNet_Open or NavNet_Robot.
// -1 when there is none.
stock int FindRenownNavNetworkArea(ArrayList net, const float point[3], int network = NavNet_Open)
{
    int best = -1;
    float bestGap;
    int bestRank;
    for (int area = 0; area < net.Length; area++)
    {
        if (point[0] < view_as<float>(net.Get(area, NavNet_MinX)) - RENOWN_NAV_NET_EDGE
            || point[0] > view_as<float>(net.Get(area, NavNet_MaxX)) + RENOWN_NAV_NET_EDGE
            || point[1] < view_as<float>(net.Get(area, NavNet_MinY)) - RENOWN_NAV_NET_EDGE
            || point[1] > view_as<float>(net.Get(area, NavNet_MaxY)) + RENOWN_NAV_NET_EDGE)
        {
            continue;
        }
        float lowZ = view_as<float>(net.Get(area, NavNet_LowZ));
        float highZ = view_as<float>(net.Get(area, NavNet_HighZ));
        if (point[2] < lowZ - RENOWN_NAV_NET_BELOW || point[2] > highZ + RENOWN_NAV_NET_ABOVE)
        {
            continue;
        }
        float gap = point[2] < lowZ ? lowZ - point[2] : (point[2] > highZ ? point[2] - highZ : 0.0);
        int rank = net.Get(area, network) * 2 + net.Get(area, NavNet_Room);
        if (best == -1 || gap < bestGap - 1.0 || (gap <= bestGap + 1.0 && rank > bestRank))
        {
            best = area;
            bestGap = gap;
            bestRank = rank;
        }
    }
    return best;
}
