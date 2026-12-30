#if defined _RENOWN_NAV_NETWORK_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_NAV_NETWORK_TESTS_INCLUDED

// The robots' network (nav_network.inc MarkRenownRobotNetwork) on a small
// mesh made here, so it needs no map: the corner beside a spawn door that
// robots could not leave on mvm_decoy (#462). Included from tests.inc.
//
// Areas are 100 units square, by their low x and y; all links go both ways
// but the ledge's:
//
//   (9)                (7)
//    v                  |
//    0 - 1 - 2 - 3 - 4 - 5 - 6        8: over 6, linked to 4
//
//   5 the area at the spawn door, 5 units of it in the room
//   6 the spawn room
//   7 the corner: its only neighbour is 5
//   8 a floor over the spawn room
//   9 a ledge: robots drop to 0 and cannot come back

#define RENOWN_TEST_NAV_AREAS 10
#define RENOWN_TEST_NAV_DOOR 5
#define RENOWN_TEST_NAV_ROOM 6
#define RENOWN_TEST_NAV_CORNER 7
#define RENOWN_TEST_NAV_ABOVE 8
#define RENOWN_TEST_NAV_LEDGE 9

public void RenownTest_RobotNavNetwork()
{
    ArrayList links = new ArrayList(2);
    ArrayList areas = CreateRenownTestNavAreas(links);
    int walk;
    ArrayList net = BuildRenownNavNetwork(areas, links, walk);
    int plain[RENOWN_TEST_NAV_AREAS], before[RENOWN_TEST_NAV_AREAS];
    ReadRenownTestNavColumn(net, NavNet_Open, plain);
    ReadRenownTestNavColumn(net, NavNet_Robot, before);

    // The spawn room, from 5 units into the door's area.
    float room[6] = { 595.0, 0.0, 0.0, 800.0, 100.0, 128.0 };
    int inRooms, cutOff;
    int size = MarkRenownTestRooms(net, areas, links, room, inRooms, cutOff);
    int robots[RENOWN_TEST_NAV_AREAS], mercs[RENOWN_TEST_NAV_AREAS];
    ReadRenownTestNavColumn(net, NavNet_Robot, robots);
    ReadRenownTestNavColumn(net, NavNet_Open, mercs);
    float corner[3] = { 550.0, 150.0, 2.0 };
    int mercArea = FindRenownNavNetworkArea(net, corner);
    int robotArea = FindRenownNavNetworkArea(net, corner, NavNet_Robot);

    // A room whose side is the door area's far side does not take it in.
    float beside[6] = { 600.0, 0.0, 0.0, 800.0, 100.0, 128.0 };
    int besideIn, besideCut;
    int besideSize = MarkRenownTestRooms(net, areas, links, beside, besideIn, besideCut);

    // Rooms over nearly the whole mesh leave too little of it.
    float whole[6] = { 50.0, 0.0, 0.0, 550.0, 200.0, 128.0 };
    int wholeIn, wholeCut;
    int wholeSize = MarkRenownTestRooms(net, areas, links, whole, wholeIn, wholeCut);
    int fallback[RENOWN_TEST_NAV_AREAS];
    ReadRenownTestNavColumn(net, NavNet_Robot, fallback);

    ArrayList none = new ArrayList(6);
    int noneIn, noneCut;
    int noneSize = MarkRenownRobotNetwork(net, areas, links, none, noneIn, noneCut);
    delete none;
    delete net;
    delete areas;
    delete links;

    AssertEq("the walk network is all but the ledge", walk, RENOWN_TEST_NAV_AREAS - 1);
    AssertEq("the ledge is off it", plain[RENOWN_TEST_NAV_LEDGE], 0);
    AssertEq("the corner is on it", plain[RENOWN_TEST_NAV_CORNER], 1);
    AssertEq("before the rooms are marked robots have the walk network", before[RENOWN_TEST_NAV_CORNER], 1);

    AssertEq("the door's area and the room are in the spawn room", inRooms, 2);
    AssertEq("the corner is cut off", cutOff, 1);
    AssertEq("robots keep the rest", size, 6);
    for (int area = 0; area < RENOWN_TEST_NAV_DOOR; area++)
    {
        AssertEq("robots keep the way to the door", robots[area], 1);
    }
    AssertEq("no robot at the door", robots[RENOWN_TEST_NAV_DOOR], 0);
    AssertEq("no robot in the room", robots[RENOWN_TEST_NAV_ROOM], 0);
    AssertEq("no robot in the corner", robots[RENOWN_TEST_NAV_CORNER], 0);
    AssertEq("the floor over the room is no spawn room", robots[RENOWN_TEST_NAV_ABOVE], 1);
    AssertEq("no robot on the ledge", robots[RENOWN_TEST_NAV_LEDGE], 0);
    for (int area = 0; area < RENOWN_TEST_NAV_AREAS; area++)
    {
        AssertEq("the mercs' network stays as it was", mercs[area], plain[area]);
    }
    AssertEq("a spot in the corner is found for mercs", mercArea, RENOWN_TEST_NAV_CORNER);
    AssertEq("and for robots, on the area they are kept off", robotArea, RENOWN_TEST_NAV_CORNER);

    AssertEq("a room beside the door's area holds only itself", besideIn, 1);
    AssertEq("and cuts nothing off", besideCut, 0);
    AssertEq("so robots keep the corner", besideSize, 8);

    AssertEq("rooms over most of the mesh: areas in them", wholeIn, 7);
    AssertEq("one area is the biggest part left", wholeSize, 1);
    AssertEq("the other is cut off", wholeCut, 1);
    AssertFalse("that is too small to hold spots", IsRenownNavNetworkBigEnough(wholeSize, RENOWN_TEST_NAV_AREAS));
    for (int area = 0; area < RENOWN_TEST_NAV_AREAS; area++)
    {
        AssertEq("so robots use the whole walk network", fallback[area], plain[area]);
    }

    AssertEq("a map without spawn rooms: nothing in them", noneIn, 0);
    AssertEq("nothing cut off", noneCut, 0);
    AssertEq("robots have the walk network", noneSize, walk);

    AssertTrue("a quarter of the mesh is enough", IsRenownNavNetworkBigEnough(25, 100));
    AssertFalse("less is not", IsRenownNavNetworkBigEnough(24, 100));
}

// MarkRenownRobotNetwork with one room.
int MarkRenownTestRooms(ArrayList net, ArrayList areas, ArrayList links, const float room[6], int &inRooms, int &cutOff)
{
    ArrayList rooms = new ArrayList(6);
    rooms.PushArray(room, 6);
    int size = MarkRenownRobotNetwork(net, areas, links, rooms, inRooms, cutOff);
    delete rooms;
    return size;
}

void ReadRenownTestNavColumn(ArrayList net, int column, int values[RENOWN_TEST_NAV_AREAS])
{
    for (int area = 0; area < RENOWN_TEST_NAV_AREAS; area++)
    {
        values[area] = net.Get(area, column);
    }
}

// The mesh above, as LoadNavFileAreas gives one.
ArrayList CreateRenownTestNavAreas(ArrayList links)
{
    // Low x, low y, z.
    static const float corners[RENOWN_TEST_NAV_AREAS][3] =
    {
        { 0.0, 0.0, 0.0 }, { 100.0, 0.0, 0.0 }, { 200.0, 0.0, 0.0 }, { 300.0, 0.0, 0.0 }, { 400.0, 0.0, 0.0 },
        { 500.0, 0.0, 0.0 }, { 600.0, 0.0, 0.0 }, { 500.0, 100.0, 0.0 }, { 600.0, 0.0, 300.0 }, { 0.0, 100.0, 200.0 }
    };
    // From, to.
    static const int ways[17][2] =
    {
        { 0, 1 }, { 1, 0 }, { 1, 2 }, { 2, 1 }, { 2, 3 }, { 3, 2 }, { 3, 4 }, { 4, 3 },
        { 4, 5 }, { 5, 4 }, { 5, 6 }, { 6, 5 }, { 5, 7 }, { 7, 5 }, { 4, 8 }, { 8, 4 },
        { 9, 0 }
    };
    ArrayList areas = new ArrayList(NavArea_Block);
    for (int area = 0; area < RENOWN_TEST_NAV_AREAS; area++)
    {
        int row[NavArea_Block];
        row[NavArea_Id] = area + 1;
        row[NavArea_NwX] = view_as<int>(corners[area][0]);
        row[NavArea_NwY] = view_as<int>(corners[area][1]);
        row[NavArea_SeX] = view_as<int>(corners[area][0] + 100.0);
        row[NavArea_SeY] = view_as<int>(corners[area][1] + 100.0);
        row[NavArea_NwZ] = view_as<int>(corners[area][2]);
        row[NavArea_SeZ] = row[NavArea_NwZ];
        row[NavArea_NeZ] = row[NavArea_NwZ];
        row[NavArea_SwZ] = row[NavArea_NwZ];
        row[NavArea_Link] = links.Length;
        for (int way = 0; way < sizeof(ways); way++)
        {
            if (ways[way][0] == area)
            {
                int link = links.Push(ways[way][1]);
                links.Set(link, 0, 1);
            }
        }
        row[NavArea_Links] = links.Length - row[NavArea_Link];
        areas.PushArray(row, NavArea_Block);
    }
    return areas;
}
