#if defined _RENOWN_WORLD_TEXT_INCLUDED
    #endinput
#endif
#define _RENOWN_WORLD_TEXT_INCLUDED

// Text over a player's head, drawn by TF2 itself (point_worldtext). Shared by
// the names over charged robots (robot_labels.inc) and the titles over mercs
// (title_text.inc), so both are made, sized and placed the same way.
//
// Included from robot_labels.inc.

#define RENOWN_WORLD_TEXT_CLASS "point_worldtext"
// TF2 Build with a black outline. Its material is depth tested: walls hide it.
#define RENOWN_WORLD_TEXT_FONT "0"
// Smaller moves than this (units) are not worth a network update.
#define RENOWN_WORLD_TEXT_MOVE 0.1

// An empty text, or -1. Orientation 1 always faces who looks, 2 too but
// stays upright. The caller looks at the free edicts first
// (HasRenownRobotLabelRoom).
int CreateRenownWorldText(const char[] targetname, int orientation)
{
    int entity = CreateEntityByName(RENOWN_WORLD_TEXT_CLASS);
    if (entity == -1)
    {
        return -1;
    }
    char facing[4];
    IntToString(orientation, facing, sizeof(facing));
    DispatchKeyValue(entity, "targetname", targetname);
    DispatchKeyValue(entity, "message", "");
    DispatchKeyValue(entity, "font", RENOWN_WORLD_TEXT_FONT);
    DispatchKeyValue(entity, "orientation", facing);
    DispatchKeyValue(entity, "rainbow", "0");
    DispatchSpawn(entity);
    return entity;
}

void WriteRenownWorldText(int entity, const char[] text)
{
    SetVariantString(text);
    AcceptEntityInput(entity, "SetText");
}

void ColorRenownWorldText(int entity, int red, int green, int blue)
{
    int color[4];
    color[0] = red;
    color[1] = green;
    color[2] = blue;
    color[3] = 255;
    SetVariantColor(color);
    AcceptEntityInput(entity, "SetColor");
}

void ParentRenownWorldText(int entity, int client)
{
    SetVariantString("!activator");
    AcceptEntityInput(entity, "SetParent", client, entity);
}

// Over the player's head at their own size, `gap` units free. They may duck,
// or grow. lastSize and lastHeight are what the entity has now (0: new).
void PlaceRenownWorldText(int entity, int client, float base, float gap, int lines, float &lastSize, float &lastHeight)
{
    float scale = GetEntPropFloat(client, Prop_Send, "m_flModelScale");
    bool ducked = (GetEntityFlags(client) & FL_DUCKING) != 0;
    float size = GetRenownRobotLabelSize(base, scale);
    float height = GetRenownRobotLabelHeight(scale, ducked, gap, size, lines);
    if (FloatAbs(size - lastSize) >= RENOWN_WORLD_TEXT_MOVE)
    {
        lastSize = size;
        SetVariantFloat(size);
        AcceptEntityInput(entity, "SetTextSize");
    }
    if (FloatAbs(height - lastHeight) >= RENOWN_WORLD_TEXT_MOVE)
    {
        lastHeight = height;
        // With a parent, the place is counted from the player's feet.
        float place[3];
        place[2] = height;
        TeleportEntity(entity, place, NULL_VECTOR, NULL_VECTOR);
    }
}
