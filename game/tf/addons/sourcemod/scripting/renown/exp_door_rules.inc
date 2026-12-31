#if defined _RENOWN_EXP_DOOR_RULES_INCLUDED
    #endinput
#endif
#define _RENOWN_EXP_DOOR_RULES_INCLUDED

// Which doors and walls an Expedition opens on a normal map (exp_doors.inc
// has the why): the rules, with everything they read as a parameter, so
// exp_doors_tests.inc checks them without a map. Included from exp_doors.inc.

// How near a spawn room makes a door that room's door.
#define RENOWN_STAGE_ROOM_REACH 48.0
// Lower than this is a hatch, a ramp or a pit cover, not a door.
#define RENOWN_STAGE_DOOR_HEIGHT 48.0
// A stage wall is a slab as wide as a way. Signs and coffins are not.
#define RENOWN_STAGE_WALL_THICK 32.0
#define RENOWN_STAGE_WALL_WIDTH 64.0
#define RENOWN_STAGE_WALL_HEIGHT 80.0
// A door this low over the mesh is in a robot's way: a robot is 83 units
// tall, a giant 145, and many gates have an upper half that starts at 80.
#define RENOWN_STAGE_HEAD 100.0
// The middle of a robot: a door that ends under it is the floor below's.
#define RENOWN_STAGE_WAIST 36.0
// How far from a shut door the mesh may stop.
#define RENOWN_STAGE_REACH 128.0
// A trigger that opens its door from both sides sticks out this far.
#define RENOWN_STAGE_TRIGGER_OUT 16.0

// What the map does to a named thing.
#define RENOWN_STAGE_TAKEN 1
#define RENOWN_STAGE_ANIMATED 2
#define RENOWN_STAGE_TRIGGERED 4

// The first three fields of an entity output, in lower case. An output has
// five: target, input, parameter, delay and times to fire, apart by \x1b (a
// comma in old maps). False for a value that is no output.
bool ReadRenownStageOutput(const char[] value, char[] target, int targetMax, char[] input, int inputMax, char[] param, int paramMax)
{
    int separator = FindCharInString(value, '\x1b') != -1 ? '\x1b' : ',';
    int marks;
    for (int index = 0; value[index] != '\0'; index++)
    {
        marks += value[index] == separator ? 1 : 0;
    }
    if (marks != 4)
    {
        return false;
    }
    int at = CopyRenownStageField(value, 0, separator, target, targetMax);
    at = CopyRenownStageField(value, at, separator, input, inputMax);
    CopyRenownStageField(value, at, separator, param, paramMax);
    return target[0] != '\0';
}

// Copies up to the separator; returns where the next field starts.
int CopyRenownStageField(const char[] value, int at, int separator, char[] field, int maxlen)
{
    int length;
    while (value[at] != '\0' && value[at] != separator)
    {
        if (length < maxlen - 1)
        {
            field[length++] = CharToLower(value[at]);
        }
        at++;
    }
    field[length] = '\0';
    return value[at] == '\0' ? at : at + 1;
}

// What one output of a thing of this class says about its target: a RENOWN_STAGE_ bit, or 0.
int GetRenownStageOutputKind(const char[] classname, const char[] input, const char[] param)
{
    if (StrEqual(classname, "trigger_multiple", false))
    {
        return StrEqual(input, "open") ? RENOWN_STAGE_TRIGGERED : 0;
    }
    // The things a falling point or a moving cart sets off.
    if (!StrEqual(classname, "logic_relay", false) && !StrEqual(classname, "trigger_capture_area", false)
        && !StrEqual(classname, "team_control_point", false) && !StrEqual(classname, "team_control_point_round", false)
        && !StrEqual(classname, "path_track", false) && !StrEqual(classname, "team_train_watcher", false))
    {
        return 0;
    }
    if (StrEqual(input, "kill") || StrEqual(input, "break") || StrEqual(input, "disable") || StrEqual(input, "turnoff") || StrEqual(input, "disablecollision"))
    {
        return RENOWN_STAGE_TAKEN;
    }
    return StrEqual(input, "setanimation") && StrContains(param, "open") != -1 ? RENOWN_STAGE_ANIMATED : 0;
}

// Boxes are min x, y, z, max x, y, z.
bool IsRenownStageBoxNear(const float box[6], const float other[6], float reach)
{
    for (int axis = 0; axis < 3; axis++)
    {
        if (box[axis] - reach > other[axis + 3] || box[axis + 3] + reach < other[axis])
        {
            return false;
        }
    }
    return true;
}

// `size` is the thing's own box, before it is turned.
bool IsRenownStageWallSize(const float size[3])
{
    float thick = size[0] < size[1] ? size[0] : size[1];
    float width = size[0] < size[1] ? size[1] : size[0];
    return thick <= RENOWN_STAGE_WALL_THICK && width >= RENOWN_STAGE_WALL_WIDTH && size[2] >= RENOWN_STAGE_WALL_HEIGHT;
}

// The trigger is at the door and sticks out on both of its sides.
bool IsRenownStageDoorAutomatic(const float door[6], const float trigger[6])
{
    int axis = door[3] - door[0] < door[4] - door[1] ? 0 : 1;
    return IsRenownStageBoxNear(door, trigger, 0.0)
        && trigger[axis] < door[axis] - RENOWN_STAGE_TRIGGER_OUT && trigger[axis + 3] > door[axis + 3] + RENOWN_STAGE_TRIGGER_OUT;
}

// A way of the nav mesh goes through the box, at a height where a robot walks
// into it: the mesh lies under one of nine points in the middle of it, or
// comes close to it on both sides. The second is a door the mesh was made
// with shut: the mesh stops on each side of it (pl_permafrost's house at
// 416 -1272), and robots push against it to get to somebody behind it.
// `net` is a walk network (nav_network.inc), every area of it.
bool IsRenownStageBoxOnMesh(ArrayList net, const float box[6])
{
    int across = box[3] - box[0] < box[4] - box[1] ? 0 : 1;
    int along = 1 - across;
    float quarter = (box[along + 3] - box[along]) / 4.0;
    int sides;
    for (int area = 0; area < net.Length; area++)
    {
        float low[2], high[2];
        low[0] = view_as<float>(net.Get(area, NavNet_MinX));
        low[1] = view_as<float>(net.Get(area, NavNet_MinY));
        high[0] = view_as<float>(net.Get(area, NavNet_MaxX));
        high[1] = view_as<float>(net.Get(area, NavNet_MaxY));
        if (high[along] < box[along] + quarter || low[along] > box[along + 3] - quarter
            || high[across] < box[across] - RENOWN_STAGE_REACH || low[across] > box[across + 3] + RENOWN_STAGE_REACH
            || view_as<float>(net.Get(area, NavNet_HighZ)) + RENOWN_STAGE_HEAD < box[2]
            || view_as<float>(net.Get(area, NavNet_LowZ)) + RENOWN_STAGE_WAIST > box[5])
        {
            continue;
        }
        sides |= low[across] < box[across] ? 1 : 0;
        sides |= high[across] > box[across + 3] ? 2 : 0;
        if (sides == 3)
        {
            return true;
        }
        for (int point = 0; point < 9; point++)
        {
            float x = box[0] + (box[3] - box[0]) * float(point % 3 + 1) / 4.0;
            float y = box[1] + (box[4] - box[1]) * float(point / 3 + 1) / 4.0;
            if (x >= low[0] && x <= high[0] && y >= low[1] && y <= high[1])
            {
                return true;
            }
        }
    }
    return false;
}
