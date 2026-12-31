#if defined _RENOWN_EXP_DOORS_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_EXP_DOORS_TESTS_INCLUDED

// Expeditions open the stages of a normal map (exp_doors.inc, #1007): the
// rules, with pl_permafrost's own doors. The map itself is checked by the AOT
// self-test (<map>@expedition#1). Included from exp_tests.inc.

public void RenownTest_ExpeditionStageDoors()
{
    char target[64], input[32], param[32];
    AssertTrue("stage doors: an output", ReadRenownStageOutput("Gameplay_Door_2\x1bKill\x1b\x1b0\x1b-1", target, sizeof(target), input, sizeof(input), param, sizeof(param)));
    AssertStrEq("stage doors: its target", target, "gameplay_door_2");
    AssertStrEq("stage doors: its input", input, "kill");
    AssertStrEq("stage doors: no parameter", param, "");
    AssertTrue("stage doors: an old map's output", ReadRenownStageOutput("frame,SetAnimation,Open,0,-1", target, sizeof(target), input, sizeof(input), param, sizeof(param)));
    AssertStrEq("stage doors: its parameter", param, "open");
    AssertTrue("stage doors: a plain value is no output", !ReadRenownStageOutput("models/props_gameplay/door_slide_large_door.mdl", target, sizeof(target), input, sizeof(input), param, sizeof(param)));

    AssertEq("stage doors: a relay kills a wall", GetRenownStageOutputKind("logic_relay", "kill", ""), RENOWN_STAGE_TAKEN);
    AssertEq("stage doors: a capture area switches one off", GetRenownStageOutputKind("trigger_capture_area", "disable", ""), RENOWN_STAGE_TAKEN);
    AssertEq("stage doors: a frame opens", GetRenownStageOutputKind("logic_relay", "setanimation", "open"), RENOWN_STAGE_ANIMATED);
    AssertEq("stage doors: another animation is no opening", GetRenownStageOutputKind("logic_relay", "setanimation", "idle"), 0);
    AssertEq("stage doors: a trigger opens a door", GetRenownStageOutputKind("trigger_multiple", "open", ""), RENOWN_STAGE_TRIGGERED);
    AssertEq("stage doors: a button takes no stage wall away", GetRenownStageOutputKind("func_button", "kill", ""), 0);

    float wall[3] = { 184.0, 27.0, 118.0 }, sign[3] = { 58.0, 147.0, 78.0 }, coffin[3] = { 46.0, 6.0, 115.0 };
    AssertTrue("stage doors: a sliding wall is a wall", IsRenownStageWallSize(wall));
    AssertTrue("stage doors: a sign is not", !IsRenownStageWallSize(sign));
    AssertTrue("stage doors: a coffin is not", !IsRenownStageWallSize(coffin));

    // A door 16 thick across x, with a trigger on both sides, then on one.
    float door[6] = { 528.0, 1040.0, -192.0, 544.0, 1120.0, -64.0 };
    float both[6] = { 480.0, 1040.0, -192.0, 592.0, 1120.0, -64.0 };
    float oneSide[6] = { 540.0, 1040.0, -192.0, 640.0, 1120.0, -64.0 };
    AssertTrue("stage doors: a door that opens from both sides works by itself", IsRenownStageDoorAutomatic(door, both));
    AssertTrue("stage doors: from one side it does not", !IsRenownStageDoorAutomatic(door, oneSide));
    float room[6] = { 580.0, 1000.0, -192.0, 900.0, 1200.0, 0.0 };
    AssertTrue("stage doors: a door 36 units from a spawn room is its door", IsRenownStageBoxNear(door, room, RENOWN_STAGE_ROOM_REACH));
    AssertTrue("stage doors: but it is not in it", !IsRenownStageBoxNear(door, room, 0.0));

    // One area under the door; the same one a floor lower; one beside it.
    AssertTrue("stage doors: a way through the door", IsRenownTestStageOnMesh(door, 400.0, 700.0, -192.0));
    AssertTrue("stage doors: a floor below is another way", !IsRenownTestStageOnMesh(door, 400.0, 700.0, -400.0));
    AssertTrue("stage doors: a way that ends at the door", !IsRenownTestStageOnMesh(door, 545.0, 700.0, -192.0));
    AssertTrue("stage doors: a mesh that stops on both sides of it", IsRenownTestStageOnMesh(door, 545.0, 700.0, -192.0, 400.0, 500.0));
    AssertTrue("stage doors: the other side is too far away", !IsRenownTestStageOnMesh(door, 545.0, 700.0, -192.0, 200.0, 390.0));
    float upper[6] = { 528.0, 1040.0, -112.0, 544.0, 1120.0, -32.0 };
    AssertTrue("stage doors: a gate's upper half", IsRenownTestStageOnMesh(upper, 400.0, 700.0, -192.0));
}

// The box against a mesh of one or two flat areas, as deep as the door is wide.
bool IsRenownTestStageOnMesh(const float box[6], float fromX, float toX, float z, float secondFromX = 0.0, float secondToX = 0.0)
{
    int row[NavNet_Block];
    row[NavNet_MinX] = view_as<int>(fromX);
    row[NavNet_MaxX] = view_as<int>(toX);
    row[NavNet_MinY] = view_as<int>(box[1]);
    row[NavNet_MaxY] = view_as<int>(box[4]);
    row[NavNet_LowZ] = view_as<int>(z);
    row[NavNet_HighZ] = view_as<int>(z);
    ArrayList net = new ArrayList(NavNet_Block);
    net.PushArray(row, NavNet_Block);
    if (secondToX > secondFromX)
    {
        row[NavNet_MinX] = view_as<int>(secondFromX);
        row[NavNet_MaxX] = view_as<int>(secondToX);
        net.PushArray(row, NavNet_Block);
    }
    bool on = IsRenownStageBoxOnMesh(net, box);
    delete net;
    return on;
}
