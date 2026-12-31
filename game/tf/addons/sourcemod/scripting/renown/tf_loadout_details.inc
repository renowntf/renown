#if defined _RENOWN_TF_LOADOUT_DETAILS_INCLUDED
#endinput
#endif
#define _RENOWN_TF_LOADOUT_DETAILS_INCLUDED

// What the optional plugins can tell about a worn item, for the website's
// Loadout (tf_loadout.inc). tf_econ_data gives the item's loadout position
// for the class; without it the position is left to the API, which places
// the item by its weapon slot as before, never by a guess. tf2attributes
// gives the paint, unusual effect, killstreak, sheen, australium flag, style
// override, custom name and Strange counters. Each part is read only when its
// plugin runs.

// TF2's kill eater attribute pairs, a count (stored as a whole number) and
// its score type (a float), in the order its item card lists them: the
// item's own counter, two more of its own, then the three Strange part
// slots (game-data tf-strange.ts). The score type of the first pair is
// "kills" when the item lacks it.
#define RENOWN_TF_STRANGE_COUNTERS 6
#define RENOWN_TF_STRANGE_TYPE_LIMIT 1000
int g_RenownTfStrangeAttributes[RENOWN_TF_STRANGE_COUNTERS][2] =
{
    { 214, 292 },
    { 294, 293 },
    { 494, 495 },
    { 379, 380 },
    { 381, 382 },
    { 383, 384 },
};

// The details of one item, in one int array. 0 is "not set" for each.
enum
{
    // The API position index + 1; -1 when tf_econ_data says the item is not
    // worn by the class (it is then left out of the report).
    RenownTfDetail_Position,
    RenownTfDetail_Paint,
    RenownTfDetail_PaintBlu,
    RenownTfDetail_Effect,
    RenownTfDetail_Killstreak,
    RenownTfDetail_Sheen,
    RenownTfDetail_Style,
    RenownTfDetail_Australium,
    // The Strange counters, two ints each in TF2's order (see below): the
    // count, then the score type id + 1 (0 when the item lacks the pair).
    RenownTfDetail_Strange,
    RenownTfDetail_Count = RenownTfDetail_Strange + RENOWN_TF_STRANGE_COUNTERS * 2
};

// TF2 allows 40 characters in a custom name, at most 4 bytes each in UTF-8.
#define RENOWN_TF_LOADOUT_NAME 164
// A Strange item with parts, a paint and a killstreak holds about 20.
#define RENOWN_TF_LOADOUT_SOC_ATTRIBUTES 32

// TF2 attribute definition indexes, the same ones Steam's backpack lists
// (game-data tf-loadout.ts). All of them are stored as floats.
#define RENOWN_TF_ATTR_EFFECT 134
#define RENOWN_TF_ATTR_PAINT 142
#define RENOWN_TF_ATTR_PAINT_BLU 261
#define RENOWN_TF_ATTR_STYLE_OVERRIDE 542
#define RENOWN_TF_ATTR_SHEEN 2014
#define RENOWN_TF_ATTR_KILLSTREAK 2025
#define RENOWN_TF_ATTR_AUSTRALIUM 2027
// The war paint of a weapon, "paintkit_proto_def_index". Its value is a whole
// number, not a float, and the first war paint is number 0.
#define RENOWN_TF_ATTR_WAR_PAINT 834

// The API's positions, in its order (TF_POSITIONS in game-data).
char g_RenownTfPositions[][] =
{
    "primary",
    "secondary",
    "melee",
    "pda",
    "pda2",
    "building",
    "head",
    "misc",
    "misc2",
};

// The sync keys of the number details, by RenownTfDetail index. Position
// and australium are written apart: one is a name, the other a flag; the
// Strange counters are a list of their own.
char g_RenownTfDetailKeys[RenownTfDetail_Strange][] =
{
    "",
    "paint",
    "paintBlu",
    "effect",
    "killstreak",
    "sheen",
    "style",
    "",
};

/** Natives this module calls that their plugins do not mark optional. */
void MarkRenownTfLoadoutNativesOptional()
{
    MarkNativeAsOptional("TF2Econ_GetItemLoadoutSlot");
    MarkNativeAsOptional("TF2Attrib_HookValueString");
#if defined RENOWN_TESTS
    // The test build's in-game check names an item (tf_loadout_live_tests.inc).
    MarkNativeAsOptional("TF2Attrib_SetFromStringValue");
    MarkRenownWeaponGoldLiveNativesOptional();
#endif
}

/** The API position index + 1 for a TF2 loadout slot, or -1 for a slot that is not worn. */
int RenownTfPositionForSlot(int slot)
{
    switch (slot)
    {
        case 0: return 1;
        case 1: return 2;
        case 2: return 3;
        case 5: return 4;
        case 6: return 5;
        case 4: return 6;
        case 7: return 7;
        case 8: return 8;
        case 10: return 9;
    }
    return -1;
}

/**
 * The item's position for the class, as RenownTfDetail_Position holds it:
 * 0 when tf_econ_data is not running.
 */
int RenownTfItemPosition(int defindex, int classIndex)
{
#if defined __tf_econ_data_included
    if (GetFeatureStatus(FeatureType_Native, "TF2Econ_GetItemLoadoutSlot") == FeatureStatus_Available)
    {
        return RenownTfPositionForSlot(TF2Econ_GetItemLoadoutSlot(defindex, view_as<TFClassType>(classIndex)));
    }
#endif
    return 0;
}

/** Reads what the optional plugins tell about an item into its details and name. */
void ReadRenownTfItemDetails(int entity, int defindex, int classIndex, int[] details, char[] name, int maxlen)
{
    for (int index = 0; index < RenownTfDetail_Count; index++)
    {
        details[index] = 0;
    }
    name[0] = '\0';
    details[RenownTfDetail_Position] = RenownTfItemPosition(defindex, classIndex);
#if defined _tf2attributes_included
    ReadRenownTfItemAttributes(entity, details, name, maxlen);
#endif
}

/**
 * The item's Strange counters from its backpack attributes, as
 * RenownTfDetail_Strange holds them. A count is stored as a whole number,
 * so its float carries the number's bits. Only the backpack item is read: a
 * counter is the merc's own, never set by a plugin.
 */
void ReadRenownTfStrange(int[] details, const int[] ids, const float[] values, int count)
{
    for (int pair = 0; pair < RENOWN_TF_STRANGE_COUNTERS; pair++)
    {
        int tally = -1;
        int type = pair == 0 ? 0 : -1;
        for (int index = 0; index < count; index++)
        {
            if (ids[index] == g_RenownTfStrangeAttributes[pair][0])
            {
                tally = view_as<int>(values[index]);
            }
            else if (ids[index] == g_RenownTfStrangeAttributes[pair][1])
            {
                float value = values[index];
                type = value >= -0.5 && value <= float(RENOWN_TF_STRANGE_TYPE_LIMIT) + 0.5 ? RoundFloat(value) : -1;
            }
        }
        // A count past 2^31 reads negative here; it is left out, as is a
        // counter without its score type.
        if (tally >= 0 && type >= 0 && type <= RENOWN_TF_STRANGE_TYPE_LIMIT)
        {
            details[RenownTfDetail_Strange + pair * 2] = tally;
            details[RenownTfDetail_Strange + pair * 2 + 1] = type + 1;
        }
    }
}

#if defined _tf2attributes_included
void ReadRenownTfItemAttributes(int entity, int[] details, char[] name, int maxlen)
{
    if (GetFeatureStatus(FeatureType_Native, "TF2Attrib_HookValueString") == FeatureStatus_Available)
    {
        TF2Attrib_HookValueString("", "custom_name_attr", entity, name, maxlen);
        TrimString(name);
    }
    if (GetFeatureStatus(FeatureType_Native, "TF2Attrib_GetSOCAttribs") != FeatureStatus_Available)
    {
        return;
    }
    // Paints, effects and killstreaks live on the backpack item (its SOC
    // attributes); a plugin may also have set one on the entity.
    int ids[RENOWN_TF_LOADOUT_SOC_ATTRIBUTES];
    float values[RENOWN_TF_LOADOUT_SOC_ATTRIBUTES];
    int count = TF2Attrib_GetSOCAttribs(entity, ids, values, sizeof(ids));
    count = count < 0 ? 0 : (count > sizeof(ids) ? sizeof(ids) : count);

    // A paint of 1 is no paint. The BLU colour counts only when it differs.
    int paint = RenownTfItemAttribute(entity, RENOWN_TF_ATTR_PAINT, ids, values, count, 2, 0xFFFFFF);
    details[RenownTfDetail_Paint] = paint;
    if (paint != 0)
    {
        int blu = RenownTfItemAttribute(entity, RENOWN_TF_ATTR_PAINT_BLU, ids, values, count, 2, 0xFFFFFF);
        details[RenownTfDetail_PaintBlu] = blu != paint ? blu : 0;
    }
    details[RenownTfDetail_Effect] = RenownTfItemAttribute(entity, RENOWN_TF_ATTR_EFFECT, ids, values, count, 1, 65535);
    details[RenownTfDetail_Killstreak] = RenownTfItemAttribute(entity, RENOWN_TF_ATTR_KILLSTREAK, ids, values, count, 1, 3);
    if (details[RenownTfDetail_Killstreak] != 0)
    {
        details[RenownTfDetail_Sheen] = RenownTfItemAttribute(entity, RENOWN_TF_ATTR_SHEEN, ids, values, count, 1, 255);
    }
    details[RenownTfDetail_Australium] = RenownTfItemAttribute(entity, RENOWN_TF_ATTR_AUSTRALIUM, ids, values, count, 1, 65535) != 0 ? 1 : 0;
    // TF2 keeps the style a player picked outside the attribute list, so only
    // a style override is seen here.
    details[RenownTfDetail_Style] = RenownTfItemAttribute(entity, RENOWN_TF_ATTR_STYLE_OVERRIDE, ids, values, count, 1, 255);
    ReadRenownTfStrange(details, ids, values, count);
}


/** An attribute's value rounded, or 0 when the item lacks it or it is out of range. */
int RenownTfItemAttribute(int entity, int attribute, const int[] ids, const float[] values, int count, int low, int high)
{
    float value;
    bool found = false;
    for (int index = 0; index < count && !found; index++)
    {
        if (ids[index] == attribute)
        {
            value = values[index];
            found = true;
        }
    }
    if (!found)
    {
        // A Renown Locker look (weapon_looks.inc) is not the merc's own item.
        if (IsRenownWeaponLookAttribute(entity, attribute))
        {
            return 0;
        }
        Address address = TF2Attrib_GetByDefIndex(entity, attribute);
        if (address == Address_Null)
        {
            return 0;
        }
        value = TF2Attrib_GetValue(address);
    }
    if (value < float(low) - 0.5 || value > float(high) + 0.5)
    {
        return 0;
    }
    int rounded = RoundFloat(value);
    return rounded >= low && rounded <= high ? rounded : 0;
}

// True for a weapon with a war paint, on the merc's own item (its attributes
// in ids) or set on the weapon. The attribute counts, not its value: war
// paint 0 is one too.
bool RenownWeaponHasWarPaint(int weapon, const int[] ids, int count)
{
    for (int index = 0; index < count; index++)
    {
        if (ids[index] == RENOWN_TF_ATTR_WAR_PAINT)
        {
            return true;
        }
    }
    return weapon > MaxClients && TF2Attrib_GetByDefIndex(weapon, RENOWN_TF_ATTR_WAR_PAINT) != Address_Null;
}
#endif
