#if defined _RENOWN_ROBOT_WALLS_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_ROBOT_WALLS_TESTS_INCLUDED

// A robot inside a wall (robot_walls.inc): a giant made the way TF2 makes it,
// a merc-size robot beside a wall that is then scaled up. Included from
// tests.inc. On Underworld it also takes the two spots where a Mission's
// Giant Demoknights stood for 19 minutes (#153); the tool runs it there with
// --map mvm_underworld_rc3.

public void RenownTest_RobotInWall()
{
    int robot = CreateRenownTestRobot("Renown Test Wall Giant", true, 1.0);
    AssertTrue("a robot stand-in joins", robot > 0);
    float home[3];
    GetClientAbsOrigin(robot, home);
    home[2] += 1.0;
    float beside[3];
    bool wall = FindRenownTestWall(home, beside);
    bool freeSmall, inGiant, moved, freeAfter;
    float far = -1.0;
    if (wall)
    {
        TeleportEntity(robot, beside, NULL_VECTOR, NULL_VECTOR);
        freeSmall = !IsRenownRobotInWall(robot);
        SetRenownTestScale(robot, 1.75);
        inGiant = IsRenownRobotInWall(robot);
        moved = FreeRenownRobotFromWall(robot);
        freeAfter = !IsRenownRobotInWall(robot);
        float after[3];
        GetClientAbsOrigin(robot, after);
        far = GetVectorDistance(beside, after);
    }

    // The real spots, in world units, from the server's log.
    float spots[2][3] = { { -413.99, -2388.76, -134.95 }, { -458.0, -2418.0, -130.0 } };
    bool underworld = StrContains(g_CurrentMap, "mvm_underworld") != -1;
    bool spotIn[2];
    bool spotMoved[2];
    bool spotFree[2];
    for (int index = 0; underworld && index < sizeof(spots); index++)
    {
        TeleportEntity(robot, spots[index], NULL_VECTOR, NULL_VECTOR);
        spotIn[index] = IsRenownRobotInWall(robot);
        spotMoved[index] = FreeRenownRobotFromWall(robot);
        spotFree[index] = !IsRenownRobotInWall(robot);
        float to[3];
        GetClientAbsOrigin(robot, to);
        PrintToServer("%s wall spot %d: inside=%d moved=%d free=%d to %.0f %.0f %.0f", RENOWN_TEST_TAG, index, spotIn[index], spotMoved[index], spotFree[index], to[0], to[1], to[2]);
    }
    KickClient(robot, "Renown test stand-in");

    AssertTrue("the map has a wall near the robot's spawn", wall);
    AssertTrue("a merc-size robot beside the wall is free", freeSmall);
    AssertTrue("made a giant there, it is inside the wall", inGiant);
    AssertTrue("a spot it fits in is found", moved);
    AssertTrue("it stands free on that spot", freeAfter);
    AssertTrue("the spot is close by", far > 0.0 && far <= RENOWN_WALL_REACH + RENOWN_WALL_DROP);
    if (underworld)
    {
        AssertTrue("Underworld: the first stuck giant was inside the wall", spotIn[0]);
        AssertTrue("Underworld: it gets out", spotMoved[0] && spotFree[0]);
        AssertTrue("Underworld: the second gets out when it is inside", !spotIn[1] || (spotMoved[1] && spotFree[1]));
    }
}

// A spot a merc fits in with a wall of the map right beside it.
bool FindRenownTestWall(const float from[3], float beside[3])
{
    float mins[3] = { -24.0, -24.0, 0.0 };
    float maxs[3] = { 24.0, 24.0, 82.0 };
    for (int index = 0; index < 32; index++)
    {
        float turn = float(index) * FLOAT_PI / 16.0;
        float to[3];
        to[0] = from[0] + Cosine(turn) * 4096.0;
        to[1] = from[1] + Sine(turn) * 4096.0;
        to[2] = from[2];
        Handle trace = TR_TraceHullFilterEx(from, to, mins, maxs, MASK_PLAYERSOLID, RenownMapOnlyFilter);
        bool hit = TR_DidHit(trace) && !TR_StartSolid(trace);
        float normal[3];
        if (hit)
        {
            TR_GetEndPosition(beside, trace);
            TR_GetPlaneNormal(trace, normal);
        }
        delete trace;
        // An upright wall, not a ramp.
        if (hit && FloatAbs(normal[2]) < 0.1)
        {
            return true;
        }
    }
    return false;
}
