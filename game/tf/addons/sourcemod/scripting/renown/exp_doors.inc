#if defined _RENOWN_EXP_DOORS_INCLUDED
    #endinput
#endif
#define _RENOWN_EXP_DOORS_INCLUDED

// An Expedition on a normal (AOT) map has no stages: robots and mercs use the
// whole map from the first second. The map does not know that. Its later
// stages stay shut until a point falls, and here no point ever falls. TF2's
// bots plan their way through a shut door or a stage wall as if it was open,
// so robots walked into the same few again and again: on pl_permafrost
// 658 times in one day, 207 of the first 426 into one wall (31 Dec 2026, #1007).
//
// So at each round start and wave start this file opens the way, on maps with
// two or more control points:
//   - a shut door on a way of the nav mesh opens and stays open. Its name is
//     taken off after that, so a map trigger or relay cannot shut it again.
//     A door that opens by itself for everybody, from both sides, keeps its
//     work.
//   - a wall the map takes away itself when a point falls (a prop_dynamic or
//     a func_brush that a relay, a capture area or the like kills or switches
//     off) goes now. It is hidden and not killed: AOT puts killed things
//     back. The frame around it gets the map's own "open" animation.
// A door or wall at a spawn room stays: it is that team's gate, and AOT looks
// after those (aot/blu_gates.inc).
//
// The map's entity list says what the map would do with a thing; the thing
// itself says where it stands. Both are decided once per map and kept by the
// thing's Hammer number, so a wave start only looks the answer up. The rules
// are in exp_door_rules.inc.
// Included from exp.inc.

#include "renown/exp_door_rules.inc"

// AOT notes how the map's things stand 3 seconds after a round start and puts
// them back so after each won wave: the doors have to be open by then.
#define RENOWN_STAGE_DELAY 0.5
#define RENOWN_STAGE_NAME 128
// m_toggle_state of a shut door.
#define RENOWN_STAGE_DOOR_SHUT 1

// Lower case name -> RENOWN_STAGE_ bits; names that end in a * apart.
StringMap g_RenownStageNames;
ArrayList g_RenownStageStars;
// Hammer number -> 1 in the way, 0 left alone.
StringMap g_RenownStageDecided;
char g_RenownStageMap[PLATFORM_MAX_PATH];
// Frames already animated, by reference: a round start makes new ones.
ArrayList g_RenownStageAnimated;

void CreateRenownStageDoorHooks()
{
    HookEventEx("teamplay_round_start", Event_RenownStageRound, EventHookMode_PostNoCopy);
}

public void Event_RenownStageRound(Event event, const char[] name, bool dontBroadcast)
{
    ScheduleRenownStageDoors();
}

void ScheduleRenownStageDoors()
{
    if (g_Mode == Mode_Expedition)
    {
        CreateTimer(RENOWN_STAGE_DELAY, Timer_RenownStageDoors, _, TIMER_FLAG_NO_MAPCHANGE);
    }
}

public Action Timer_RenownStageDoors(Handle timer)
{
    OpenRenownStageDoors();
    return Plugin_Stop;
}

void ResetRenownStageDoors()
{
    delete g_RenownStageNames;
    delete g_RenownStageStars;
    delete g_RenownStageDecided;
    delete g_RenownStageAnimated;
    g_RenownStageMap[0] = '\0';
}

// ---- The map -----------------------------------------------------------------

// Every start of a round, a run and a wave comes through here; a second time
// finds the doors open and does nothing.
void OpenRenownStageDoors()
{
    if (g_Mode != Mode_Expedition || !IsRenownAotMap() || CountRenownStagePoints() < 2)
    {
        return;
    }
    GetRenownNavPlaces();
    if (g_RenownNavNetwork == null)
    {
        return;
    }
    ReadRenownStageMap();
    ArrayList rooms = CollectRenownNavRooms(view_as<int>(TFTeam_Red));
    ArrayList blueRooms = CollectRenownNavRooms(view_as<int>(TFTeam_Blue));
    for (int index = 0; index < blueRooms.Length; index++)
    {
        float room[6];
        blueRooms.GetArray(index, room, 6);
        rooms.PushArray(room, 6);
    }
    delete blueRooms;

    int doors, walls, frames;
    int entity = -1;
    while ((entity = FindEntityByClassname(entity, "func_door*")) != -1)
    {
        doors += OpenRenownStageDoor(entity, rooms) ? 1 : 0;
    }
    entity = -1;
    while ((entity = FindEntityByClassname(entity, "func_brush")) != -1)
    {
        TakeRenownStageWall(entity, false, rooms, walls, frames);
    }
    entity = -1;
    while ((entity = FindEntityByClassname(entity, "prop_dynamic*")) != -1)
    {
        TakeRenownStageWall(entity, true, rooms, walls, frames);
    }
    delete rooms;
    if (doors + walls + frames > 0)
    {
        LogMessage("Renown stage doors on %s: opened %d doors and took %d walls out of the way for this Expedition (%d door frames opened)", g_CurrentMap, doors, walls, frames);
        RenownTrace("stage_doors", "doors=%d walls=%d frames=%d", doors, walls, frames);
    }
}

int CountRenownStagePoints()
{
    int points;
    int point = -1;
    while ((point = FindEntityByClassname(point, "team_control_point")) != -1)
    {
        points++;
    }
    return points;
}

// Reads what the map does to its named things, once per map.
void ReadRenownStageMap()
{
    char map[PLATFORM_MAX_PATH];
    GetCurrentMap(map, sizeof(map));
    if (g_RenownStageNames != null && StrEqual(map, g_RenownStageMap))
    {
        return;
    }
    ResetRenownStageDoors();
    strcopy(g_RenownStageMap, sizeof(g_RenownStageMap), map);
    g_RenownStageNames = new StringMap();
    g_RenownStageStars = new ArrayList(ByteCountToCells(RENOWN_STAGE_NAME) + 1);
    g_RenownStageDecided = new StringMap();
    g_RenownStageAnimated = new ArrayList();
    char classname[64], key[64], value[512];
    char target[RENOWN_STAGE_NAME], input[32], param[64];
    for (int index = 0; index < EntityLump.Length(); index++)
    {
        EntityLumpEntry entry = EntityLump.Get(index);
        if (entry.GetNextKey("classname", classname, sizeof(classname)) != -1)
        {
            for (int row = 0; row < entry.Length; row++)
            {
                entry.Get(row, key, sizeof(key), value, sizeof(value));
                if (ReadRenownStageOutput(value, target, sizeof(target), input, sizeof(input), param, sizeof(param)))
                {
                    NoteRenownStageName(target, GetRenownStageOutputKind(classname, input, param));
                }
            }
        }
        delete entry;
    }
}

void NoteRenownStageName(char[] target, int kind)
{
    if (kind == 0)
    {
        return;
    }
    int last = strlen(target) - 1;
    if (target[last] == '*')
    {
        target[last] = '\0';
        int row = g_RenownStageStars.PushString(target);
        g_RenownStageStars.Set(row, kind, ByteCountToCells(RENOWN_STAGE_NAME));
        return;
    }
    int known;
    g_RenownStageNames.GetValue(target, known);
    g_RenownStageNames.SetValue(target, known | kind);
}

// What the map does to this thing, as RENOWN_STAGE_ bits.
int GetRenownStageKinds(int entity)
{
    char name[RENOWN_STAGE_NAME], star[RENOWN_STAGE_NAME];
    GetEntPropString(entity, Prop_Data, "m_iName", name, sizeof(name));
    if (name[0] == '\0')
    {
        return 0;
    }
    for (int index = 0; name[index] != '\0'; index++)
    {
        name[index] = CharToLower(name[index]);
    }
    int kinds;
    g_RenownStageNames.GetValue(name, kinds);
    for (int index = 0; index < g_RenownStageStars.Length; index++)
    {
        g_RenownStageStars.GetString(index, star, sizeof(star));
        if (strncmp(name, star, strlen(star)) == 0)
        {
            kinds |= g_RenownStageStars.Get(index, ByteCountToCells(RENOWN_STAGE_NAME));
        }
    }
    return kinds;
}

// The thing's box in the world, turned as it stands (doors and walls stand
// upright), and its size before that.
void GetRenownStageBox(int entity, float box[6], float size[3])
{
    float origin[3], angles[3], mins[3], maxs[3];
    GetEntPropVector(entity, Prop_Data, "m_vecAbsOrigin", origin);
    GetEntPropVector(entity, Prop_Data, "m_angAbsRotation", angles);
    GetEntPropVector(entity, Prop_Send, "m_vecMins", mins);
    GetEntPropVector(entity, Prop_Send, "m_vecMaxs", maxs);
    SubtractVectors(maxs, mins, size);
    float turn = DegToRad(angles[1]);
    float across = Cosine(turn), along = Sine(turn);
    for (int corner = 0; corner < 4; corner++)
    {
        float x = (corner & 1) != 0 ? maxs[0] : mins[0];
        float y = (corner & 2) != 0 ? maxs[1] : mins[1];
        float atX = origin[0] + x * across - y * along;
        float atY = origin[1] + x * along + y * across;
        box[0] = corner == 0 || atX < box[0] ? atX : box[0];
        box[1] = corner == 0 || atY < box[1] ? atY : box[1];
        box[3] = corner == 0 || atX > box[3] ? atX : box[3];
        box[4] = corner == 0 || atY > box[4] ? atY : box[4];
    }
    box[2] = origin[2] + mins[2];
    box[5] = origin[2] + maxs[2];
}

// True when this is a shut door in the way, which is now opening.
bool OpenRenownStageDoor(int door, ArrayList rooms)
{
    if (GetEntProp(door, Prop_Data, "m_toggle_state") != RENOWN_STAGE_DOOR_SHUT || GetEntPropEnt(door, Prop_Data, "m_hMoveParent") != -1)
    {
        return false;
    }
    int decided = ReadRenownStageDecision(door);
    if (decided == -1)
    {
        float box[6], size[3];
        GetRenownStageBox(door, box, size);
        decided = size[2] >= RENOWN_STAGE_DOOR_HEIGHT && IsRenownStageBoxInWay(box, rooms)
            && ((GetRenownStageKinds(door) & RENOWN_STAGE_TRIGGERED) == 0 || !HasRenownStageDoorTrigger(box)) ? 1 : 0;
        SaveRenownStageDecision(door, decided);
    }
    if (decided == 0)
    {
        return false;
    }
    // Stays open: TF2 shuts a door after this many seconds, -1 is never.
    SetEntPropFloat(door, Prop_Data, "m_flWait", -1.0);
    AcceptEntityInput(door, "Unlock");
    AcceptEntityInput(door, "Open");
    // Only after Open, which finds the door's area portals by this name.
    DispatchKeyValue(door, "targetname", "renown_open_door");
    return true;
}

// A wall the map takes away when a point falls, or the frame around one.
void TakeRenownStageWall(int entity, bool prop, ArrayList rooms, int &walls, int &frames)
{
    if (GetEntPropEnt(entity, Prop_Data, "m_hMoveParent") != -1 || !IsRenownStageWallSolid(entity, prop))
    {
        return;
    }
    int kinds = GetRenownStageKinds(entity);
    bool taken = (kinds & RENOWN_STAGE_TAKEN) != 0;
    bool animated = prop && !taken && (kinds & RENOWN_STAGE_ANIMATED) != 0;
    if ((!taken && !animated) || (animated && g_RenownStageAnimated.FindValue(EntIndexToEntRef(entity)) != -1))
    {
        return;
    }
    int decided = ReadRenownStageDecision(entity);
    if (decided == -1)
    {
        float box[6], size[3];
        GetRenownStageBox(entity, box, size);
        decided = IsRenownStageWallSize(size) && IsRenownStageBoxInWay(box, rooms) ? 1 : 0;
        SaveRenownStageDecision(entity, decided);
    }
    if (decided == 0)
    {
        return;
    }
    if (animated)
    {
        SetVariantString("open");
        AcceptEntityInput(entity, "SetAnimation");
        g_RenownStageAnimated.Push(EntIndexToEntRef(entity));
        frames++;
        return;
    }
    if (prop)
    {
        AcceptEntityInput(entity, "TurnOff");
        AcceptEntityInput(entity, "DisableCollision");
    }
    else
    {
        AcceptEntityInput(entity, "Disable");
    }
    walls++;
}

// Something a robot can walk into now.
bool IsRenownStageWallSolid(int entity, bool prop)
{
    if (prop)
    {
        // SOLID_NONE, FSOLID_NOT_SOLID.
        return GetEntProp(entity, Prop_Send, "m_nSolidType") != 0 && (GetEntProp(entity, Prop_Send, "m_usSolidFlags") & 4) == 0;
    }
    // Solidity 1 is "never solid".
    return GetEntProp(entity, Prop_Data, "m_iDisabled") == 0 && GetEntProp(entity, Prop_Data, "m_iSolidity") != 1;
}

// On a way of the mesh and not at a spawn room.
bool IsRenownStageBoxInWay(const float box[6], ArrayList rooms)
{
    for (int index = 0; index < rooms.Length; index++)
    {
        float room[6];
        rooms.GetArray(index, room, 6);
        if (IsRenownStageBoxNear(box, room, RENOWN_STAGE_ROOM_REACH))
        {
            return false;
        }
    }
    return IsRenownStageBoxOnMesh(g_RenownNavNetwork, box);
}

// A trigger here that works for everybody and from both sides.
bool HasRenownStageDoorTrigger(const float door[6])
{
    int trigger = -1;
    while ((trigger = FindEntityByClassname(trigger, "trigger_multiple")) != -1)
    {
        char filter[64];
        GetEntPropString(trigger, Prop_Data, "m_iFilterName", filter, sizeof(filter));
        if (filter[0] != '\0' || GetEntProp(trigger, Prop_Data, "m_bDisabled") != 0)
        {
            continue;
        }
        float box[6], size[3];
        GetRenownStageBox(trigger, box, size);
        if (IsRenownStageDoorAutomatic(door, box))
        {
            return true;
        }
    }
    return false;
}

// -1 when this thing was not looked at yet on this map.
int ReadRenownStageDecision(int entity)
{
    char key[16];
    int decided;
    IntToString(GetEntProp(entity, Prop_Data, "m_iHammerID"), key, sizeof(key));
    return g_RenownStageDecided.GetValue(key, decided) ? decided : -1;
}

void SaveRenownStageDecision(int entity, int decided)
{
    int hammer = GetEntProp(entity, Prop_Data, "m_iHammerID");
    if (hammer != 0)
    {
        char key[16];
        IntToString(hammer, key, sizeof(key));
        g_RenownStageDecided.SetValue(key, decided);
    }
}
