#if defined _RENOWN_SPELLSHOP_INCLUDED
    #endinput
#endif
#define _RENOWN_SPELLSHOP_INCLUDED

char g_RenownShopIds[RENOWN_MAX_SPELL_SHOP_ITEMS][] =
{
    "spell-fireball",
    "spell-bats",
    "spell-healing-aura",
    "spell-meteor-shower",
    "spell-teleport",
    "spell-invisibility",
    "spell-plague",
    "spell-skeleton-horde",
    "golden-finish",
};

char g_RenownShopAttributes[RENOWN_MAX_SPELL_SHOP_ITEMS][] =
{
    "spell: fireball",
    "spell: bats",
    "spell: healing aura",
    "spell: meteor shower",
    "spell: teleport",
    "spell: invisibility",
    "spell: plague",
    "spell: skeleton horde",
    "turn to gold on kill",
};

// The TF2 attribute each imprint sets on the weapon. The ids above stay as
// they are (they are saved in cookies and on renown.tf). TF2 has no weapon
// attribute for these spells, so the spell imprints set nothing until they
// get a real effect; Golden finish is TF2's own "turn to gold".
char g_RenownShopTf2Attributes[RENOWN_MAX_SPELL_SHOP_ITEMS][] =
{
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "turn to gold",
};

char g_RenownShopLabels[RENOWN_MAX_SPELL_SHOP_ITEMS][] =
{
    "Fireball imprint",
    "Bats imprint",
    "Healing Aura imprint",
    "Meteor Shower imprint",
    "Teleport imprint",
    "Invisibility imprint",
    "Plague imprint",
    "Skeleton Horde imprint",
    "Golden finish",
};

int g_RenownShopCosts[RENOWN_MAX_SPELL_SHOP_ITEMS] = { 40, 45, 55, 65, 60, 70, 75, 85, 120 };

enum RenownShopPurchaseResult
{
    ShopPurchase_Ok,
    ShopPurchase_Invalid,
    ShopPurchase_Owned,
    ShopPurchase_Insufficient,
};

int FindRenownShopItem(const char[] value)
{
    for (int item = 0; item < RENOWN_MAX_SPELL_SHOP_ITEMS; item++)
    {
        if (StrEqual(value, g_RenownShopIds[item], false))
        {
            return item;
        }
    }
    return -1;
}

bool IsRenownShopAttribute(const char[] value)
{
    for (int item = 0; item < RENOWN_MAX_SPELL_SHOP_ITEMS; item++)
    {
        if (StrEqual(value, g_RenownShopAttributes[item], false))
        {
            return true;
        }
    }
    return false;
}

void ApplyRenownWeaponImprint(int client, int slot)
{
#if defined _tf2attributes_included
    if (!IsRenownPlayer(client) || slot < 0 || slot >= 3)
    {
        return;
    }
    int weapon = GetPlayerWeaponSlot(client, slot);
    if (weapon <= MaxClients || !IsValidEntity(weapon))
    {
        return;
    }
    char attribute[64];
    GetClientCookie(client, g_CookieWeaponSpell[slot], attribute, sizeof(attribute));
    if (attribute[0] == '\0' || !LibraryExists("tf2attributes"))
    {
        return;
    }
    int item = FindRenownShopItemByAttribute(attribute);
    if (item < 0 || g_RenownShopTf2Attributes[item][0] == '\0')
    {
        return;
    }
    TF2Attrib_SetByName(weapon, g_RenownShopTf2Attributes[item], 1.0);
    TF2Attrib_ClearCache(weapon);
#endif
}

void QueueRenownWeaponImprintApplication(int client)
{
    if (!IsRenownPlayer(client))
    {
        return;
    }
    CreateTimer(0.25, Timer_ApplyRenownWeaponImprints, GetClientUserId(client), TIMER_FLAG_NO_MAPCHANGE);
}

public Action Timer_ApplyRenownWeaponImprints(Handle timer, any userId)
{
    int client = GetClientOfUserId(userId);
    if (client < 1 || !IsRenownPlayer(client))
    {
        return Plugin_Stop;
    }
    for (int slot = 0; slot < 3; slot++)
    {
        ApplyRenownWeaponImprint(client, slot);
    }
    return Plugin_Stop;
}

RenownShopPurchaseResult PurchaseRenownSpellImprint(int client, int item, int slot)
{
    if (!IsRenownPlayer(client) || item < 0 || item >= RENOWN_MAX_SPELL_SHOP_ITEMS || slot < 0 || slot >= 3)
    {
        return ShopPurchase_Invalid;
    }
    if (item == RENOWN_MAX_SPELL_SHOP_ITEMS - 1 && slot != 2)
    {
        return ShopPurchase_Invalid;
    }
    if (GetCookieInt(client, g_CookieSpellShopOwned[item]) > 0)
    {
        return ShopPurchase_Owned;
    }
    if (GetCookieInt(client, g_CookieSpellShards) < g_RenownShopCosts[item])
    {
        return ShopPurchase_Insufficient;
    }

    char previousAttribute[64];
    GetClientCookie(client, g_CookieWeaponSpell[slot], previousAttribute, sizeof(previousAttribute));
#if defined _tf2attributes_included
    int weapon = GetPlayerWeaponSlot(client, slot);
    if (weapon > MaxClients && IsValidEntity(weapon) && previousAttribute[0] != '\0' && LibraryExists("tf2attributes"))
    {
        TF2Attrib_RemoveByName(weapon, previousAttribute);
        TF2Attrib_ClearCache(weapon);
    }
#endif
    AddCookieInt(client, g_CookieSpellShards, -g_RenownShopCosts[item]);
    SetCookieInt(client, g_CookieSpellShopOwned[item], 1);
    SetClientCookie(client, g_CookieWeaponSpell[slot], g_RenownShopAttributes[item]);
    ApplyRenownWeaponImprint(client, slot);
    SavePlayerState(client);
    PrintHintText(client, "%s imprinted on %s · %d Spell Shards left", g_RenownShopLabels[item], g_RenownSlotNames[slot], GetCookieInt(client, g_CookieSpellShards));
    return ShopPurchase_Ok;
}

// The first eight shop rows are the spells, in g_RenownSpellIds order; their
// price is the spell's price in !spells.
bool IsRenownSpellShopRow(int item)
{
    return item >= 0 && item < RENOWN_MAX_SPELLS;
}

RenownShopPurchaseResult CheckRenownSpellPurchase(bool owned, int shards, int cost)
{
    if (owned)
    {
        return ShopPurchase_Owned;
    }
    return shards < cost ? ShopPurchase_Insufficient : ShopPurchase_Ok;
}

// Buys a spell for good and equips it. Ownership is the spell token cookie;
// an imprint of the same spell bought earlier (armory or renown.tf) counts as
// owning it too.
RenownShopPurchaseResult PurchaseRenownSpell(int client, int spell)
{
    if (!IsRenownPlayer(client) || !IsRenownSpellShopRow(spell))
    {
        return ShopPurchase_Invalid;
    }
    RenownShopPurchaseResult result = CheckRenownSpellPurchase(OwnsRenownSpell(client, spell), GetCookieInt(client, g_CookieSpellShards), g_RenownShopCosts[spell]);
    if (result != ShopPurchase_Ok)
    {
        return result;
    }
    bool hadSpell = GetEquippedRenownSpell(client) != -1;
    AddCookieInt(client, g_CookieSpellShards, -g_RenownShopCosts[spell]);
    SetCookieInt(client, g_CookieSpellTokens[spell], 1);
    SetClientCookie(client, g_CookieEquippedSpell, g_RenownSpellIds[spell]);
    SavePlayerState(client);
    ApplyRenownSpellEquip(client, hadSpell);
    return ShopPurchase_Ok;
}

void SendRenownSpellPurchaseResult(int client, bool asReply, RenownShopPurchaseResult result, int spell)
{
    if (result == ShopPurchase_Ok)
    {
        RenownSay(client, asReply, "Bought and equipped {spell}%s{reset}, %d Shards left", g_RenownSpellLabels[spell], GetRenownSpellShards(client));
        RenownSay(client, asReply, "Cast it with your spell book key");
        RenownPlayClientSound(client, RENOWN_SOUND_CURRENCY);
    }
    else if (result == ShopPurchase_Owned)
    {
        RenownSay(client, asReply, "{error}You already own that spell{reset}, equip it in {cmd}!spells{reset}");
    }
    else if (result == ShopPurchase_Insufficient)
    {
        RenownSay(client, asReply, "Costs %d Spell Shards, {error}you have %d{reset}", g_RenownShopCosts[spell], GetRenownSpellShards(client));
    }
    else
    {
        RenownSay(client, asReply, "{error}Unknown spell{reset}");
    }
}

void GrantSpellShards(int client, int amount, const char[] reason, bool announce = true)
{
    if (!IsRenownPlayer(client) || amount <= 0)
    {
        return;
    }
    AddCookieInt(client, g_CookieSpellShards, amount);
    if (announce)
    {
        RenownChat(client, "{shards}+%d Spell Shards{reset} (%s), %d total", amount, reason, GetCookieInt(client, g_CookieSpellShards));
    }
}

int GetRenownSpellShards(int client)
{
    return IsRenownPlayer(client) ? GetCookieInt(client, g_CookieSpellShards) : 0;
}

// One place for the purchase messages, so the command and the menu say the
// same thing.
void SendRenownPurchaseResult(int client, bool asReply, RenownShopPurchaseResult result, int item, int slot)
{
    if (result == ShopPurchase_Ok)
    {
        RenownSay(client, asReply, "{value}%s{reset} is on your %s", g_RenownShopLabels[item], g_RenownSlotNames[slot]);
        RenownPlayClientSound(client, RENOWN_SOUND_CURRENCY);
    }
    else if (result == ShopPurchase_Owned)
    {
        RenownSay(client, asReply, "{error}You already own that imprint{reset}");
    }
    else if (result == ShopPurchase_Insufficient)
    {
        RenownSay(client, asReply, "Costs %d Spell Shards, {error}you have %d{reset}", g_RenownShopCosts[item], GetRenownSpellShards(client));
    }
    else
    {
        RenownSay(client, asReply, "{error}Unknown item or slot{reset}, golden finish is melee only");
    }
}

public Action CommandSpellShop(int client, int args)
{
    if (!IsRenownPlayer(client))
    {
        return Plugin_Handled;
    }
    RenownConsole(client, "Usage: sm_renown_buy_spell <spell-fireball|spell-bats|spell-healing-aura|spell-meteor-shower|spell-teleport|spell-invisibility|spell-plague|spell-skeleton-horde> or sm_renown_buy_spell golden-finish melee");
    ShowRenownArmoryMenu(client, 0);
    return Plugin_Handled;
}

public Action CommandBuySpell(int client, int args)
{
    if (!IsRenownPlayer(client)) return Plugin_Handled;
    char itemName[40], slotName[16];
    GetCmdArg(1, itemName, sizeof(itemName));
    int item = FindRenownShopItem(itemName);
    if (IsRenownSpellShopRow(item))
    {
        // A spell is bought for the spell book, not a weapon slot.
        SendRenownSpellPurchaseResult(client, true, PurchaseRenownSpell(client, item), item);
        return Plugin_Handled;
    }
    if (args < 2)
    {
        RenownConsole(client, "Usage: sm_renown_buy_spell <spell-fireball|...> or sm_renown_buy_spell golden-finish melee. Or buy in !spells and !armory");
        ShowRenownSpellsMenu(client, 0);
        return Plugin_Handled;
    }
    GetCmdArg(2, slotName, sizeof(slotName));
    int slot = FindSlotIndex(slotName);
    RenownShopPurchaseResult result = PurchaseRenownSpellImprint(client, item, slot);
    SendRenownPurchaseResult(client, true, result, item, slot);
    return Plugin_Handled;
}

#if defined RENOWN_TESTS
#include <testing>

public void RenownTest_SpellPurchase()
{
    AssertEq("an owned spell is not bought twice", view_as<int>(CheckRenownSpellPurchase(true, 500, 40)), view_as<int>(ShopPurchase_Owned));
    AssertEq("too few shards buys nothing", view_as<int>(CheckRenownSpellPurchase(false, 39, 40)), view_as<int>(ShopPurchase_Insufficient));
    AssertEq("exactly the price buys it", view_as<int>(CheckRenownSpellPurchase(false, 40, 40)), view_as<int>(ShopPurchase_Ok));
    AssertTrue("the eight spells are spell rows", IsRenownSpellShopRow(0) && IsRenownSpellShopRow(RENOWN_MAX_SPELLS - 1));
    AssertFalse("golden finish stays an armory imprint", IsRenownSpellShopRow(FindRenownShopItem("golden-finish")));
}
#endif
