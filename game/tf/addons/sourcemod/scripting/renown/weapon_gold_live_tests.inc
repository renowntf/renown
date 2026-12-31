#if defined _RENOWN_WEAPON_GOLD_LIVE_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_WEAPON_GOLD_LIVE_TESTS_INCLUDED

// Which copy of each Australium weapon turns gold (#350, RENOWN_TESTS builds
// only). Part of sm_renown_test_weaponlooks: the stand-in merc owns all
// nineteen Australium weapons and is given every weapon as TF2 hands it out:
// the plain one, the Upgradeable copy, the Festive one and a Botkiller. For
// each the check reads TF2's own item list (tf_econ_data) and the weapon's
// model file: an item can turn gold when its second style is the gold one
// and its model holds a "_gold" material in that style's skin. The plugin
// must dress exactly those, leave the item number and a Mann vs. Machine
// upgrade alone, and take the gold off again. Every copy that turns gold is
// then checked with a war paint on it, which must stay as it is (#1005). One
// TABLE line per weapon, for the issue. Needs tf2attributes and tf_econ_data; without them it says so.
// Included from weapon_looks_tests.inc.

#define RENOWN_WG_ROWS 19
#define RENOWN_WG_COPIES 4
// "damage bonus", as an upgrade station sets it on the weapon.
#define RENOWN_WG_UPGRADE 2
#define RENOWN_WG_UPGRADE_VALUE 1.5
// A war paint: any number of TF2's list.
#define RENOWN_WG_WAR_PAINT 390

// TF2 class, weapon slot, then the plain item, the Upgradeable copy, the
// Festive one and a Botkiller. 0 is a copy TF2 does not have; an unlock
// weapon keeps its own number when it is Strange or renamed.
static int s_GoldLiveRows[RENOWN_WG_ROWS][2 + RENOWN_WG_COPIES] = {
    { 1, 0, 13, 200, 669, 799 },
    { 1, 0, 45, 0, 1078, 0 },
    { 3, 0, 18, 205, 658, 800 },
    { 3, 0, 228, 0, 1085, 0 },
    { 7, 0, 21, 208, 659, 798 },
    { 7, 2, 38, 0, 1000, 0 },
    { 4, 0, 19, 206, 1007, 0 },
    { 4, 1, 20, 207, 661, 797 },
    { 4, 2, 132, 0, 1082, 0 },
    { 6, 0, 15, 202, 654, 793 },
    { 6, 0, 424, 0, 0, 0 },
    { 9, 0, 141, 0, 1004, 0 },
    { 9, 2, 7, 197, 662, 795 },
    { 5, 1, 29, 211, 663, 796 },
    { 5, 0, 36, 0, 0, 0 },
    { 2, 0, 14, 201, 664, 792 },
    { 2, 1, 16, 203, 1149, 0 },
    { 8, 2, 4, 194, 665, 794 },
    { 8, 0, 61, 0, 1006, 0 }
};
static char s_GoldLiveNames[RENOWN_WG_ROWS][] = {
    "Scattergun", "Force-a-Nature", "Rocket Launcher", "Black Box", "Flame Thrower", "Axtinguisher",
    "Grenade Launcher", "Stickybomb Launcher", "Eyelander", "Minigun", "Tomislav", "Frontier Justice",
    "Wrench", "Medi Gun", "Blutsauger", "Sniper Rifle", "SMG", "Knife", "Ambassador"
};
static char s_GoldLiveCopyNames[RENOWN_WG_COPIES][] = { "plain", "Upgradeable", "Festive", "Botkiller" };

void MarkRenownWeaponGoldLiveNativesOptional()
{
    MarkNativeAsOptional("TF2Econ_GetItemClassName");
    MarkNativeAsOptional("TF2Econ_GetItemDefinitionString");
}

void RunRenownWeaponGoldLive(int merc)
{
#if defined __tf_econ_data_included && defined _tf2attributes_included
    if (!LibraryExists("tf2attributes") || GetFeatureStatus(FeatureType_Native, "TF2Econ_GetItemDefinitionString") != FeatureStatus_Available)
    {
        PrintToServer("%s weapon looks live: gold table left out, this server lacks tf2attributes or tf_econ_data", RENOWN_TEST_TAG);
        return;
    }
    int lastClass = 0;
    for (int row = 0; row < RENOWN_WG_ROWS; row++)
    {
        int classIndex = s_GoldLiveRows[row][0];
        if (classIndex != lastClass)
        {
            TF2_SetPlayerClass(merc, view_as<TFClassType>(classIndex));
            TF2_RespawnPlayer(merc);
            lastClass = classIndex;
        }
        char table[256];
        FormatEx(table, sizeof(table), "%s", s_GoldLiveNames[row]);
        for (int copy = 0; copy < RENOWN_WG_COPIES; copy++)
        {
            int defindex = s_GoldLiveRows[row][2 + copy];
            if (defindex == 0)
            {
                Format(table, sizeof(table), "%s | %s: none", table, s_GoldLiveCopyNames[copy]);
                continue;
            }
            char why[32];
            bool gold = CheckRenownWeaponGoldLiveItem(merc, row, copy, defindex, why, sizeof(why));
            Format(table, sizeof(table), "%s | %s %d: %s%s", table, s_GoldLiveCopyNames[copy], defindex, gold ? "gold" : "no, ", why);
        }
        PrintToServer("%s weapon looks live: TABLE %s", RENOWN_TEST_TAG, table);
    }
#else
    #pragma unused merc
    PrintToServer("%s weapon looks live: gold table left out, built without tf2attributes or tf_econ_data", RENOWN_TEST_TAG);
#endif
}

#if defined __tf_econ_data_included && defined _tf2attributes_included
// One item in the merc's hands: dressed, checked and undressed. True when it
// turned gold; `why` says what an item that did not lacks.
bool CheckRenownWeaponGoldLiveItem(int merc, int row, int copy, int defindex, char[] why, int maxlen)
{
    char text[192];
    bool can = RenownItemHasGoldLive(defindex, why, maxlen);
    FormatEx(text, sizeof(text), "%s %s (%d): the plugin's list says what TF2's files say (%s)", s_GoldLiveNames[row], s_GoldLiveCopyNames[copy], defindex, can ? "gold" : why);
    NoteRenownWeaponLooksLive(text, IsRenownGoldItem(defindex) == can);

    char classname[64];
    int weapon = -1;
    if (TF2Econ_GetItemClassName(defindex, classname, sizeof(classname)))
    {
        weapon = CreateRenownMercWeapon(merc, classname, defindex, s_GoldLiveRows[row][1]);
    }
    bool held = weapon > MaxClients && GetPlayerWeaponSlot(merc, s_GoldLiveRows[row][1]) == weapon;
    FormatEx(text, sizeof(text), "%s %s (%d): the merc holds it (%s)", s_GoldLiveNames[row], s_GoldLiveCopyNames[copy], defindex, classname);
    NoteRenownWeaponLooksLive(text, held);
    if (!held)
    {
        return false;
    }

    TF2Attrib_SetByDefIndex(weapon, RENOWN_WG_UPGRADE, RENOWN_WG_UPGRADE_VALUE);
    SetRenownWeaponLooks(merc, 0, 0, g_RenownGoldItems, sizeof(g_RenownGoldItems));
    DressRenownWeaponLooks(merc);
    bool gold = RenownWeaponLooksLiveValue(weapon, RENOWN_TF_ATTR_AUSTRALIUM) == 1 && RenownWeaponLooksLiveValue(weapon, RENOWN_TF_ATTR_STYLE_OVERRIDE) == 1;
    bool bare = RenownWeaponLooksLiveValue(weapon, RENOWN_TF_ATTR_AUSTRALIUM) == 0 && RenownWeaponLooksLiveValue(weapon, RENOWN_TF_ATTR_STYLE_OVERRIDE) == 0;
    FormatEx(text, sizeof(text), "%s %s (%d): %s", s_GoldLiveNames[row], s_GoldLiveCopyNames[copy], defindex, can ? "turns gold" : "is left as it is");
    NoteRenownWeaponLooksLive(text, can ? gold : bare);
    bool kept = IsRenownWeaponGoldLiveUntouched(weapon, defindex);

    int none[1];
    SetRenownWeaponLooks(merc, 0, 0, none, 0);
    DressRenownWeaponLooks(merc);
    bool off = RenownWeaponLooksLiveValue(weapon, RENOWN_TF_ATTR_AUSTRALIUM) == 0 && RenownWeaponLooksLiveValue(weapon, RENOWN_TF_ATTR_STYLE_OVERRIDE) == 0;
    FormatEx(text, sizeof(text), "%s %s (%d): same item, its upgrade kept, and the gold comes off", s_GoldLiveNames[row], s_GoldLiveCopyNames[copy], defindex);
    NoteRenownWeaponLooksLive(text, kept && off && IsRenownWeaponGoldLiveUntouched(weapon, defindex));
    if (can)
    {
        CheckRenownWeaponGoldLivePainted(merc, row, copy, defindex, weapon);
    }
    return gold;
}

// The same item with a war paint: the merc still owns the gold, and the paint
// stays. Without the paint it is gold.
void CheckRenownWeaponGoldLivePainted(int merc, int row, int copy, int defindex, int weapon)
{
    char text[192];
    SetRenownWeaponLooks(merc, 0, 0, g_RenownGoldItems, sizeof(g_RenownGoldItems));
    DressRenownWeaponLooks(merc);
    bool plain = RenownWeaponLooksLiveValue(weapon, RENOWN_TF_ATTR_AUSTRALIUM) == 1;

    TF2Attrib_SetByDefIndex(weapon, RENOWN_TF_ATTR_WAR_PAINT, view_as<float>(RENOWN_WG_WAR_PAINT));
    DressRenownWeaponLooks(merc);
    int gold = RenownWeaponLooksLiveValue(weapon, RENOWN_TF_ATTR_AUSTRALIUM);
    int style = RenownWeaponLooksLiveValue(weapon, RENOWN_TF_ATTR_STYLE_OVERRIDE);
    Address paint = TF2Attrib_GetByDefIndex(weapon, RENOWN_TF_ATTR_WAR_PAINT);
    int number = paint == Address_Null ? -1 : view_as<int>(TF2Attrib_GetValue(paint));
    FormatEx(text, sizeof(text), "%s %s (%d): war-painted, it keeps its paint and is not gold (paint %d, gold %d, style %d)", s_GoldLiveNames[row], s_GoldLiveCopyNames[copy], defindex, number, gold, style);
    NoteRenownWeaponLooksLive(text, plain && gold == 0 && style == 0 && number == RENOWN_WG_WAR_PAINT);

    TF2Attrib_RemoveByDefIndex(weapon, RENOWN_TF_ATTR_WAR_PAINT);
    DressRenownWeaponLooks(merc);
    FormatEx(text, sizeof(text), "%s %s (%d): without the paint it is gold again", s_GoldLiveNames[row], s_GoldLiveCopyNames[copy], defindex);
    NoteRenownWeaponLooksLive(text, RenownWeaponLooksLiveValue(weapon, RENOWN_TF_ATTR_AUSTRALIUM) == 1 && RenownWeaponLooksLiveValue(weapon, RENOWN_TF_ATTR_STYLE_OVERRIDE) == 1);

    int none[1];
    SetRenownWeaponLooks(merc, 0, 0, none, 0);
    DressRenownWeaponLooks(merc);
}

// The weapon is still that item and still has its upgrade.
bool IsRenownWeaponGoldLiveUntouched(int weapon, int defindex)
{
    Address upgrade = TF2Attrib_GetByDefIndex(weapon, RENOWN_WG_UPGRADE);
    return GetEntProp(weapon, Prop_Send, "m_iItemDefinitionIndex") == defindex
        && upgrade != Address_Null && TF2Attrib_GetValue(upgrade) == RENOWN_WG_UPGRADE_VALUE;
}

// Whether TF2 can draw this item gold: its second style's picture ends in
// "_gold", and its model has a "_gold" material in that style's skin.
bool RenownItemHasGoldLive(int defindex, char[] why, int maxlen)
{
    char value[PLATFORM_MAX_PATH];
    why[0] = '\0';
    TF2Econ_GetItemDefinitionString(defindex, "visuals/styles/1/image_inventory", value, sizeof(value));
    if (StrContains(value, "_gold") == -1)
    {
        strcopy(why, maxlen, "no gold style");
        return false;
    }
    TF2Econ_GetItemDefinitionString(defindex, "visuals/styles/1/skin_red", value, sizeof(value), "-1");
    int skin = StringToInt(value);
    TF2Econ_GetItemDefinitionString(defindex, "model_player", value, sizeof(value));
    if (!RenownModelSkinIsGoldLive(value, skin))
    {
        strcopy(why, maxlen, "no gold in its model");
        return false;
    }
    return true;
}

// Reads a model file (studiohdr_t, version 48): true when one of the
// materials that skin uses is named "..._gold".
bool RenownModelSkinIsGoldLive(const char[] model, int skin)
{
    File file = OpenFile(model, "rb", true);
    if (file == null)
    {
        return false;
    }
    int textures = 0, refs = 0, families = 0, table = 0;
    file.Seek(208, SEEK_SET);
    file.ReadInt32(textures);
    file.Seek(220, SEEK_SET);
    file.ReadInt32(refs);
    file.ReadInt32(families);
    file.ReadInt32(table);
    bool gold = false;
    if (skin >= 0 && skin < families)
    {
        for (int ref = 0; ref < refs && !gold; ref++)
        {
            int texture = 0, nameOffset = 0;
            char name[128];
            file.Seek(table + (skin * refs + ref) * 2, SEEK_SET);
            file.ReadUint16(texture);
            // mstudiotexture_t is 64 bytes and starts with its name's offset.
            int start = textures + texture * 64;
            file.Seek(start, SEEK_SET);
            file.ReadInt32(nameOffset);
            file.Seek(start + nameOffset, SEEK_SET);
            file.ReadString(name, sizeof(name));
            gold = StrContains(name, "_gold", false) != -1;
        }
    }
    delete file;
    return gold;
}
#endif