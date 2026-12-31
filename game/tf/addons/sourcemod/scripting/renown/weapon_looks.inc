#if defined _RENOWN_WEAPON_LOOKS_INCLUDED
    #endinput
#endif
#define _RENOWN_WEAPON_LOOKS_INCLUDED

// Weapon looks from the Renown Locker: the merc's killstreak sheen on every
// weapon they carry or on the one they picked it for, and solid gold on each
// weapon they own the Australium copy of and have not taken off in the
// Loadout. Included from cosmetics.inc; the look comes with the merc's
// cosmetics answer (cosmetics_api.inc):
//
//   "weapons": { "killstreak": 2, "sheen": 4, "australium": [200, 424],
//     "sheens": [{ "items": [13, 200], "killstreak": 2, "sheen": 7 }] }
//
// "sheens" are the picks for one weapon, each with every item definition of
// that weapon (its copies too). A pick wins over the sheen on every weapon.
//
// Both are attributes TF2 itself reads off a weapon, set with tf2attributes:
// "killstreak tier" and "killstreak idleeffect" for the sheen, "is australium
// item" and "item style override" for the gold style. None of them changes
// what a weapon does. Without tf2attributes nothing is set.
//
// A weapon is never swapped for another item: MvM keeps a merc's upgrades by
// the weapon's item definition, so a swap could lose them. Gold therefore
// shows on the items TF2 can draw gold (g_RenownGoldItems): the eight unlock
// weapons, a stock weapon when the merc carries its Upgradeable copy (a
// Strange, renamed or killstreak one), and every SMG. The plain stock items,
// the Festive ones and the Botkillers have no gold style, or a model without
// the gold skin; the Store says so before a merc pays (#350). A killstreak
// kit or Australium the merc already has on their own TF2 item is left as it
// is. A war-painted weapon keeps its paint: it has the item number of the
// Upgradeable copy, so only the paint itself tells them apart (#1005).
//
// Design: apps/fumadocs/content/docs/cosmetics.mdx, "In the server".

// The attribute numbers are tf_loadout_details.inc's RENOWN_TF_ATTR_*.
#define RENOWN_WEAPON_SHEEN_MAX 7
// TF2's tiers: 1 Killstreak, 2 Specialized (the sheen), 3 Professional.
#define RENOWN_WEAPON_SHEEN_TIER 2
#define RENOWN_WEAPON_TIER_MAX 3
// The same room as the loadout read: a Strange weapon with parts, a kit and
// a war paint holds about 20.
#define RENOWN_WEAPON_SOC_ATTRIBUTES RENOWN_TF_LOADOUT_SOC_ATTRIBUTES
// A spawn or resupply asks the API for the merc's look again, but not within
// this many seconds of the last ask: a merc can stand at a cabinet.
#define RENOWN_WEAPON_LOOK_ASK_SECONDS 15.0

// The items TF2 gives a gold style (items_game.txt: the style whose picture
// ends in "_gold") and a model with that skin, the same list as
// AUSTRALIUM_WEAPONS and their copies in game-data cosmetics/weapons.ts.
// weapon_gold_live_tests.inc checks it against TF2's files. Anything else in the answer is dropped, so a wrong
// answer can never restyle another item.
int g_RenownGoldItems[] =
{
    200, // Scattergun (Upgradeable)
    45,  // Force-a-Nature
    205, // Rocket Launcher (Upgradeable)
    228, // Black Box
    208, // Flame Thrower (Upgradeable)
    38,  // Axtinguisher
    206, // Grenade Launcher (Upgradeable)
    207, // Stickybomb Launcher (Upgradeable)
    132, // Eyelander
    202, // Minigun (Upgradeable)
    424, // Tomislav
    141, // Frontier Justice
    197, // Wrench (Upgradeable)
    211, // Medi Gun (Upgradeable)
    36,  // Blutsauger
    201, // Sniper Rifle (Upgradeable)
    203, // SMG (Upgradeable)
    16,  // SMG
    1149, // Festive SMG
    194, // Knife (Upgradeable)
    61,  // Ambassador
};

ConVar g_CvarRenownWeaponLooks;
int g_RenownWeaponSheen[MAXPLAYERS + 1];
int g_RenownWeaponTier[MAXPLAYERS + 1];
// The sheen and tier picked for one weapon, 0 without a pick, at the weapon's
// place in the roster's list (FindRenownWeaponDefindex, weapons_table.inc).
char g_RenownWeaponOwnSheen[MAXPLAYERS + 1][RENOWN_WEAPON_DEFINDEX_COUNT];
char g_RenownWeaponOwnTier[MAXPLAYERS + 1][RENOWN_WEAPON_DEFINDEX_COUNT];
int g_RenownWeaponGold[MAXPLAYERS + 1][sizeof(g_RenownGoldItems)];
int g_RenownWeaponGoldCount[MAXPLAYERS + 1];
// When the merc's look was last asked for (GetEngineTime), or 0.0. Set in
// RequestRenownCosmeticLook; a merc who joins is always asked for.
float g_RenownLookAskedAt[MAXPLAYERS + 1];
// What this file set on a weapon entity (RenownWeaponLook_* bits), with the
// entity's reference so a reused index never inherits it. The TF2 loadout
// read (tf_loadout_details.inc) skips these, so a Renown look is never
// reported as the merc's own TF2 item.
int g_RenownWeaponLookRef[2049];
int g_RenownWeaponLookBits[2049];
#define RenownWeaponLook_Killstreak (1 << 0)
#define RenownWeaponLook_Sheen (1 << 1)
#define RenownWeaponLook_Australium (1 << 2)
#define RenownWeaponLook_Style (1 << 3)

void InitRenownWeaponLooks()
{
    g_CvarRenownWeaponLooks = CreateConVar("renown_weapon_looks", "1", "Show Renown killstreak sheens and Australium weapons on mercs' weapons (1/0)", _, true, 0.0, true, 1.0);
    HookEventEx("post_inventory_application", Event_RenownWeaponLooks, EventHookMode_Post);
#if defined RENOWN_TESTS
    InitRenownWeaponLooksTests();
#endif
}

void ResetRenownWeaponLooks(int client)
{
    if (client < 1 || client > MaxClients)
    {
        return;
    }
    g_RenownWeaponSheen[client] = 0;
    g_RenownWeaponTier[client] = 0;
    g_RenownWeaponGoldCount[client] = 0;
    for (int place = 0; place < RENOWN_WEAPON_DEFINDEX_COUNT; place++)
    {
        g_RenownWeaponOwnSheen[client][place] = 0;
        g_RenownWeaponOwnTier[client][place] = 0;
    }
}

// ---------------------------------------------------------------- pure rules

// TF2's sheen number, or 0 for anything that is not one.
int CleanRenownWeaponSheen(int sheen)
{
    return sheen >= 1 && sheen <= RENOWN_WEAPON_SHEEN_MAX ? sheen : 0;
}

// The killstreak tier a sheen is worn with: at least Specialized, where TF2
// starts to draw the sheen, at most Professional. 0 without a sheen.
int CleanRenownWeaponTier(int sheen, int tier)
{
    if (CleanRenownWeaponSheen(sheen) == 0)
    {
        return 0;
    }
    if (tier < RENOWN_WEAPON_SHEEN_TIER)
    {
        return RENOWN_WEAPON_SHEEN_TIER;
    }
    return tier > RENOWN_WEAPON_TIER_MAX ? RENOWN_WEAPON_TIER_MAX : tier;
}

// True for an item TF2 gives a gold style.
bool IsRenownGoldItem(int defindex)
{
    for (int index = 0; index < sizeof(g_RenownGoldItems); index++)
    {
        if (g_RenownGoldItems[index] == defindex)
        {
            return true;
        }
    }
    return false;
}

// True when a spawn or resupply may ask for the merc's look again: never
// asked, the last ask is old enough, or the clock went back.
bool ShouldAskRenownLookAtSpawn(float askedAt, float now)
{
    return askedAt <= 0.0 || now < askedAt || now - askedAt >= RENOWN_WEAPON_LOOK_ASK_SECONDS;
}

// Sets what the API answered for a merc. A sheen or tier out of range is no
// sheen; an item without a gold style, or one named twice, is left out.
void SetRenownWeaponLooks(int client, int sheen, int tier, const int[] gold, int goldCount)
{
    ResetRenownWeaponLooks(client);
    if (client < 1 || client > MaxClients)
    {
        return;
    }
    g_RenownWeaponSheen[client] = CleanRenownWeaponSheen(sheen);
    g_RenownWeaponTier[client] = CleanRenownWeaponTier(sheen, tier);
    for (int index = 0; index < goldCount && g_RenownWeaponGoldCount[client] < sizeof(g_RenownWeaponGold[]); index++)
    {
        if (IsRenownGoldItem(gold[index]) && !RenownMercHasGold(client, gold[index]))
        {
            g_RenownWeaponGold[client][g_RenownWeaponGoldCount[client]++] = gold[index];
        }
    }
}

// Puts a sheen on one item alone, after SetRenownWeaponLooks (which clears
// them). A sheen out of range, or an item that is no roster weapon, is left
// out.
void SetRenownWeaponOwnSheen(int client, int defindex, int sheen, int tier)
{
    int place = FindRenownWeaponDefindex(defindex);
    if (client < 1 || client > MaxClients || place == -1 || CleanRenownWeaponSheen(sheen) == 0)
    {
        return;
    }
    g_RenownWeaponOwnSheen[client][place] = sheen;
    g_RenownWeaponOwnTier[client][place] = CleanRenownWeaponTier(sheen, tier);
}

// The sheen this item wears, and its killstreak tier: the one picked for it,
// else the one on every weapon. 0 without either.
int GetRenownWeaponSheenFor(int client, int defindex, int &tier)
{
    tier = 0;
    if (client < 1 || client > MaxClients)
    {
        return 0;
    }
    int place = FindRenownWeaponDefindex(defindex);
    if (place != -1 && g_RenownWeaponOwnSheen[client][place] != 0)
    {
        tier = g_RenownWeaponOwnTier[client][place];
        return g_RenownWeaponOwnSheen[client][place];
    }
    tier = g_RenownWeaponTier[client];
    return g_RenownWeaponSheen[client];
}

// True when the merc wears the Australium copy of this item.
bool RenownMercHasGold(int client, int defindex)
{
    if (client < 1 || client > MaxClients)
    {
        return false;
    }
    for (int index = 0; index < g_RenownWeaponGoldCount[client]; index++)
    {
        if (g_RenownWeaponGold[client][index] == defindex)
        {
            return true;
        }
    }
    return false;
}

// ---------------------------------------------------------------- in game

public void Event_RenownWeaponLooks(Event event, const char[] name, bool dontBroadcast)
{
    int client = GetClientOfUserId(event.GetInt("userid"));
    DressRenownWeaponLooks(client);
    // A pick made in the Loadout since: the answer dresses the weapons again.
    if (client > 0 && g_CvarRenownWeaponLooks != null && g_CvarRenownWeaponLooks.BoolValue
        && ShouldAskRenownLookAtSpawn(g_RenownLookAskedAt[client], GetEngineTime()))
    {
        RequestRenownCosmeticLook(client);
    }
}

// Puts the merc's looks on the weapons they carry now. Called on every
// resupply and when a new answer comes. Returns the weapons it changed.
int DressRenownWeaponLooks(int client)
{
    int changed = 0;
#if defined _tf2attributes_included
    if (client < 1 || client > MaxClients || !IsClientInGame(client) || (IsFakeClient(client) && !RenownWeaponLooksTestMerc(client))
        || g_CvarRenownWeaponLooks == null || !g_CvarRenownWeaponLooks.BoolValue || !LibraryExists("tf2attributes"))
    {
        return 0;
    }
    for (int slot = 0; slot <= 2; slot++)
    {
        if (DressRenownWeaponLook(client, GetPlayerWeaponSlot(client, slot)))
        {
            changed++;
        }
    }
#endif
    return changed;
}

// Robots and other bots wear nothing; the test build's stand-in merc does.
bool RenownWeaponLooksTestMerc(int client)
{
#if defined RENOWN_TESTS
    return IsRenownTestMerc(client);
#else
    #pragma unused client
    return false;
#endif
}

// The RenownWeaponLook_* bit for an attribute this file sets, or 0.
int RenownWeaponLookBit(int attribute)
{
    switch (attribute)
    {
        case RENOWN_TF_ATTR_KILLSTREAK: return RenownWeaponLook_Killstreak;
        case RENOWN_TF_ATTR_SHEEN: return RenownWeaponLook_Sheen;
        case RENOWN_TF_ATTR_AUSTRALIUM: return RenownWeaponLook_Australium;
        case RENOWN_TF_ATTR_STYLE_OVERRIDE: return RenownWeaponLook_Style;
    }
    return 0;
}

// True when this file set the attribute on the weapon, not TF2 or the merc's
// own item.
bool IsRenownWeaponLookAttribute(int weapon, int attribute)
{
    int bit = RenownWeaponLookBit(attribute);
    return bit != 0 && weapon > MaxClients && weapon < sizeof(g_RenownWeaponLookRef)
        && g_RenownWeaponLookRef[weapon] == EntIndexToEntRef(weapon)
        && (g_RenownWeaponLookBits[weapon] & bit) != 0;
}

// Remembers that this file set (or cleared) an attribute on the weapon.
void MarkRenownWeaponLook(int weapon, int attribute, bool set)
{
    int bit = RenownWeaponLookBit(attribute);
    if (bit == 0 || weapon <= MaxClients || weapon >= sizeof(g_RenownWeaponLookRef))
    {
        return;
    }
    int ref = EntIndexToEntRef(weapon);
    if (g_RenownWeaponLookRef[weapon] != ref)
    {
        g_RenownWeaponLookRef[weapon] = ref;
        g_RenownWeaponLookBits[weapon] = 0;
    }
    if (set)
    {
        g_RenownWeaponLookBits[weapon] |= bit;
    }
    else
    {
        g_RenownWeaponLookBits[weapon] &= ~bit;
    }
}

#if defined _tf2attributes_included
// One of the merc's own item attributes, or 0.0 when the item lacks it.
float RenownWeaponOwnAttribute(int attribute, const int[] ids, const float[] values, int count)
{
    for (int index = 0; index < count; index++)
    {
        if (ids[index] == attribute)
        {
            return values[index];
        }
    }
    return 0.0;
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

// Sets or clears one attribute this file owns. True when the weapon changed.
// An attribute another plugin set (not marked as this file's) is never
// cleared.
bool SetRenownWeaponAttribute(int weapon, int attribute, float value)
{
    Address current = TF2Attrib_GetByDefIndex(weapon, attribute);
    if (value <= 0.0)
    {
        if (current == Address_Null || !IsRenownWeaponLookAttribute(weapon, attribute))
        {
            return false;
        }
        MarkRenownWeaponLook(weapon, attribute, false);
        return TF2Attrib_RemoveByDefIndex(weapon, attribute);
    }
    if (current != Address_Null && TF2Attrib_GetValue(current) == value)
    {
        return false;
    }
    if (!TF2Attrib_SetByDefIndex(weapon, attribute, value))
    {
        return false;
    }
    MarkRenownWeaponLook(weapon, attribute, true);
    return true;
}

bool DressRenownWeaponLook(int client, int weapon)
{
    if (weapon <= MaxClients || !IsValidEntity(weapon) || !HasEntProp(weapon, Prop_Send, "m_iItemDefinitionIndex")
        || GetFeatureStatus(FeatureType_Native, "TF2Attrib_GetSOCAttribs") != FeatureStatus_Available)
    {
        return false;
    }
    // What the merc's own TF2 item already has: a killstreak kit of their
    // own keeps its sheen, an Australium of their own is gold already, and a
    // war paint stays: gold on top of it would hide the paint.
    int ids[RENOWN_WEAPON_SOC_ATTRIBUTES];
    float values[RENOWN_WEAPON_SOC_ATTRIBUTES];
    int count = TF2Attrib_GetSOCAttribs(weapon, ids, values, sizeof(ids));
    count = count < 0 ? 0 : (count > sizeof(ids) ? sizeof(ids) : count);

    bool changed = false;
    int defindex = GetEntProp(weapon, Prop_Send, "m_iItemDefinitionIndex");
    if (RenownWeaponOwnAttribute(RENOWN_TF_ATTR_KILLSTREAK, ids, values, count) < 0.5)
    {
        // A melee that several classes hold is the stock melee of this class.
        int tier;
        int sheen = GetRenownWeaponSheenFor(client, GetRenownWeaponDefindexFor(client, defindex), tier);
        if (SetRenownWeaponAttribute(weapon, RENOWN_TF_ATTR_KILLSTREAK, float(tier)))
        {
            changed = true;
        }
        if (SetRenownWeaponAttribute(weapon, RENOWN_TF_ATTR_SHEEN, float(sheen)))
        {
            changed = true;
        }
    }
    if (RenownWeaponOwnAttribute(RENOWN_TF_ATTR_AUSTRALIUM, ids, values, count) < 0.5)
    {
        float gold = RenownMercHasGold(client, defindex) && !RenownWeaponHasWarPaint(weapon, ids, count) ? 1.0 : 0.0;
        if (SetRenownWeaponAttribute(weapon, RENOWN_TF_ATTR_AUSTRALIUM, gold))
        {
            changed = true;
        }
        if (SetRenownWeaponAttribute(weapon, RENOWN_TF_ATTR_STYLE_OVERRIDE, gold))
        {
            changed = true;
        }
    }
    if (changed)
    {
        TF2Attrib_ClearCache(weapon);
    }
    return changed;
}
#endif

// ---------------------------------------------------------------- API

#if defined _ripext_included_
// Reads the sheens picked for one weapon: "sheens" in the "weapons" part.
void ReadRenownWeaponOwnSheens(int client, JSONObject weapons)
{
    if (!HasRenownJsonValue(weapons, "sheens"))
    {
        return;
    }
    JSONArray picks = view_as<JSONArray>(weapons.Get("sheens"));
    for (int index = 0; index < picks.Length; index++)
    {
        JSONObject pick = view_as<JSONObject>(picks.Get(index));
        if (HasRenownJsonValue(pick, "items"))
        {
            int sheen = GetRenownJsonInt(pick, "sheen");
            int tier = GetRenownJsonInt(pick, "killstreak");
            JSONArray items = view_as<JSONArray>(pick.Get("items"));
            for (int item = 0; item < items.Length; item++)
            {
                SetRenownWeaponOwnSheen(client, items.GetInt(item), sheen, tier);
            }
            delete items;
        }
        delete pick;
    }
    delete picks;
}

// Reads the "weapons" part of a merc's cosmetics answer and dresses the
// weapons they carry. An answer without it clears the looks.
void ReadRenownWeaponLooks(int client, JSONObject root)
{
    int gold[sizeof(g_RenownGoldItems)];
    int goldCount = 0;
    int sheen = 0;
    int tier = 0;
    if (HasRenownJsonValue(root, "weapons"))
    {
        JSONObject weapons = view_as<JSONObject>(root.Get("weapons"));
        sheen = GetRenownJsonInt(weapons, "sheen");
        tier = GetRenownJsonInt(weapons, "killstreak");
        if (HasRenownJsonValue(weapons, "australium"))
        {
            JSONArray items = view_as<JSONArray>(weapons.Get("australium"));
            for (int index = 0; index < items.Length && goldCount < sizeof(gold); index++)
            {
                gold[goldCount++] = items.GetInt(index);
            }
            delete items;
        }
        SetRenownWeaponLooks(client, sheen, tier, gold, goldCount);
        ReadRenownWeaponOwnSheens(client, weapons);
        delete weapons;
    }
    else
    {
        ResetRenownWeaponLooks(client);
    }
    DressRenownWeaponLooks(client);
}
#endif

