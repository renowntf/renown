#if defined _RENOWN_SPELLSHOP_INCLUDED
    #endinput
#endif
#define _RENOWN_SPELLSHOP_INCLUDED

// The spell shop: spells for the spell book (!spells) and weapon imprints
// (!armory), paid in Australium bars. Bars live in the renown.tf wallet only,
// so a purchase is asked of the API (POST /spell-shop/server-purchase) and
// what was bought is applied when it answers. Only the checks that need no
// answer run here first: already owned, and a known balance short of the
// price.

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

// In Australium bars (game-data SPELL_SHOP_ITEMS costBars).
int g_RenownShopCosts[RENOWN_MAX_SPELL_SHOP_ITEMS] = { 8, 9, 11, 13, 12, 14, 15, 17, 24 };

enum RenownShopPurchaseResult
{
    ShopPurchase_Ok,
    ShopPurchase_Invalid,
    ShopPurchase_Owned,
    ShopPurchase_Insufficient,
    // Asked the API; its answer says the rest.
    ShopPurchase_Sent,
    // A purchase of this merc's is still out.
    ShopPurchase_Busy,
    // No API here, or it does not sell yet (404, no answer).
    ShopPurchase_Closed,
    // The API is busy (503).
    ShopPurchase_TillBusy,
    // The API turned it away (400, 409 not for the price).
    ShopPurchase_Refused,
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

// The first eight shop rows are the spells, in g_RenownSpellIds order; their
// price is the spell's price in !spells.
bool IsRenownSpellShopRow(int item)
{
    return item >= 0 && item < RENOWN_MAX_SPELLS;
}

// Before asking the API: owned already, or short of the price. bars is -1
// while the balance is unknown, and then only the API can say.
RenownShopPurchaseResult CheckRenownSpellPurchase(bool owned, int bars, int cost)
{
    if (owned)
    {
        return ShopPurchase_Owned;
    }
    return bars >= 0 && bars < cost ? ShopPurchase_Insufficient : ShopPurchase_Ok;
}

// What the API's answer to a purchase means. poor: a 409 for the price.
RenownShopPurchaseResult RenownShopResultForStatus(int status, bool poor)
{
    if (status >= 200 && status < 300)
    {
        return ShopPurchase_Ok;
    }
    if (status == 409)
    {
        return poor ? ShopPurchase_Insufficient : ShopPurchase_Refused;
    }
    if (status == 400)
    {
        return ShopPurchase_Refused;
    }
    if (status >= 500)
    {
        return ShopPurchase_TillBusy;
    }
    return ShopPurchase_Closed;
}

// Buys an imprint for good and puts it on a weapon slot, once the API says.
RenownShopPurchaseResult PurchaseRenownSpellImprint(int client, int item, int slot, bool fromMenu = false)
{
    if (!IsRenownPlayer(client) || item < 0 || item >= RENOWN_MAX_SPELL_SHOP_ITEMS || slot < 0 || slot >= 3)
    {
        return ShopPurchase_Invalid;
    }
    if (item == RENOWN_MAX_SPELL_SHOP_ITEMS - 1 && slot != 2)
    {
        return ShopPurchase_Invalid;
    }
    RenownShopPurchaseResult result = CheckRenownSpellPurchase(GetCookieInt(client, g_CookieSpellShopOwned[item]) > 0, GetRenownBars(client), g_RenownShopCosts[item]);
    if (result != ShopPurchase_Ok)
    {
        return result;
    }
    return SendRenownShopPurchase(client, item, slot, fromMenu);
}

// Buys a spell for good and equips it, once the API says. Ownership is the
// spell token cookie; an imprint of the same spell bought earlier (armory or
// renown.tf) counts as owning it too.
RenownShopPurchaseResult PurchaseRenownSpell(int client, int spell, bool fromMenu = false)
{
    if (!IsRenownPlayer(client) || !IsRenownSpellShopRow(spell))
    {
        return ShopPurchase_Invalid;
    }
    RenownShopPurchaseResult result = CheckRenownSpellPurchase(OwnsRenownSpell(client, spell), GetRenownBars(client), g_RenownShopCosts[spell]);
    if (result != ShopPurchase_Ok)
    {
        return result;
    }
    return SendRenownShopPurchase(client, spell, -1, fromMenu);
}

// Sending a purchase and its answer (spellshop_api.inc).
#include "renown/spellshop_api.inc"

// What a bought imprint does here: it is owned and on the slot.
void ApplyRenownBoughtImprint(int client, int item, int slot)
{
    if (!IsClientInGame(client) || !AreClientCookiesCached(client))
    {
        return;
    }
    char previousAttribute[64];
    GetClientCookie(client, g_CookieWeaponSpell[slot], previousAttribute, sizeof(previousAttribute));
#if defined _tf2attributes_included
    int weapon = GetPlayerWeaponSlot(client, slot);
    // The cookie holds the shop's own id. An old spell imprint set nothing,
    // and TF2Attrib_RemoveByName throws on a name TF2 does not know.
    int previous = FindRenownShopItemByAttribute(previousAttribute);
    if (weapon > MaxClients && IsValidEntity(weapon) && previous >= 0 && g_RenownShopTf2Attributes[previous][0] != '\0' && LibraryExists("tf2attributes"))
    {
        TF2Attrib_RemoveByName(weapon, g_RenownShopTf2Attributes[previous]);
        TF2Attrib_ClearCache(weapon);
    }
#endif
    SetCookieInt(client, g_CookieSpellShopOwned[item], 1);
    SetClientCookie(client, g_CookieWeaponSpell[slot], g_RenownShopAttributes[item]);
    ApplyRenownWeaponImprint(client, slot);
    SavePlayerState(client);
    char slotName[16], left[48];
    strcopy(slotName, sizeof(slotName), g_RenownSlotNames[slot]);
    slotName[0] = CharToUpper(slotName[0]);
    int bars = GetRenownBars(client);
    if (bars >= 0)
    {
        FormatRenownBarCount(bars, left, sizeof(left));
        PrintHintText(client, "%s imprinted on %s · %s left", g_RenownShopLabels[item], slotName, left);
    }
    else
    {
        PrintHintText(client, "%s imprinted on %s", g_RenownShopLabels[item], slotName);
    }
}

// What a bought spell does here: it is owned and equipped.
void ApplyRenownBoughtSpell(int client, int spell)
{
    if (!IsClientInGame(client) || !AreClientCookiesCached(client) || !IsRenownSpellShopRow(spell))
    {
        return;
    }
    bool hadSpell = GetEquippedRenownSpell(client) != -1;
    if (GetCookieInt(client, g_CookieSpellTokens[spell]) < 1)
    {
        SetCookieInt(client, g_CookieSpellTokens[spell], 1);
    }
    SetClientCookie(client, g_CookieEquippedSpell, g_RenownSpellIds[spell]);
    SavePlayerState(client);
    ApplyRenownSpellEquip(client, hadSpell);
}

// The lines a spell and an imprint purchase share. False for the rest.
bool SendRenownShopNotice(int client, bool asReply, RenownShopPurchaseResult result, int item, const char[] label)
{
    switch (result)
    {
        case ShopPurchase_Sent:
        {
            RenownSay(client, asReply, "Buying {value}%s{reset}...", label);
        }
        case ShopPurchase_Busy:
        {
            RenownSay(client, asReply, "{error}One purchase at a time{reset}, wait for the last one");
        }
        case ShopPurchase_Closed:
        {
            RenownSay(client, asReply, "{error}Purchases are not open here now{reset}, try later");
        }
        case ShopPurchase_TillBusy:
        {
            RenownSay(client, asReply, "{error}The till is busy{reset}, try again in a minute");
        }
        case ShopPurchase_Refused:
        {
            RenownSay(client, asReply, "{error}That purchase was refused{reset}, no bars spent");
        }
        case ShopPurchase_Insufficient:
        {
            int bars = GetRenownBars(client);
            if (bars >= 0)
            {
                RenownSay(client, asReply, "Costs %d Australium bars, {error}you have %d{reset}", g_RenownShopCosts[item], bars);
            }
            else
            {
                RenownSay(client, asReply, "Costs %d Australium bars, {error}you have too few{reset}", g_RenownShopCosts[item]);
            }
        }
        default:
        {
            return false;
        }
    }
    return true;
}

// charged false: the API gave back a spell the merc owned already.
void SendRenownSpellPurchaseResult(int client, bool asReply, RenownShopPurchaseResult result, int spell, bool charged = true)
{
    if (!IsRenownSpellShopRow(spell))
    {
        RenownSay(client, asReply, "{error}Unknown spell{reset}");
        return;
    }
    if (SendRenownShopNotice(client, asReply, result, spell, g_RenownSpellLabels[spell]))
    {
        return;
    }
    if (result == ShopPurchase_Ok)
    {
        int bars = GetRenownBars(client);
        if (!charged)
        {
            RenownSay(client, asReply, "Equipped {spell}%s{reset}, already yours so no bars spent", g_RenownSpellLabels[spell]);
        }
        else if (bars >= 0)
        {
            char left[48];
            FormatRenownBarCount(bars, left, sizeof(left));
            RenownSay(client, asReply, "Bought and equipped {spell}%s{reset}, %s left", g_RenownSpellLabels[spell], left);
        }
        else
        {
            RenownSay(client, asReply, "Bought and equipped {spell}%s{reset}", g_RenownSpellLabels[spell]);
        }
        RenownSay(client, asReply, "Cast it with your spell book key");
        RenownPlayClientSound(client, RENOWN_SOUND_CURRENCY);
    }
    else if (result == ShopPurchase_Owned)
    {
        RenownSay(client, asReply, "{error}You already own that spell{reset}, equip it in {cmd}!spells{reset}");
    }
    else
    {
        RenownSay(client, asReply, "{error}Unknown spell{reset}");
    }
}

// The old spell balance, frozen: only the sync still sends it (xp.spellShards
// in sync_payload.inc), so the API can turn it into bars.
int GetRenownSpellShards(int client)
{
    return IsRenownPlayer(client) ? GetCookieInt(client, g_CookieSpellShards) : 0;
}

// One place for the imprint messages, so the command and the menu say the
// same thing. charged false: the API gave back an imprint owned already.
void SendRenownPurchaseResult(int client, bool asReply, RenownShopPurchaseResult result, int item, int slot, bool charged = true)
{
    if (item >= 0 && item < RENOWN_MAX_SPELL_SHOP_ITEMS && SendRenownShopNotice(client, asReply, result, item, g_RenownShopLabels[item]))
    {
        return;
    }
    if (result == ShopPurchase_Ok)
    {
        if (charged)
        {
            RenownSay(client, asReply, "{value}%s{reset} is on your %s", g_RenownShopLabels[item], g_RenownSlotNames[slot]);
        }
        else
        {
            RenownSay(client, asReply, "{value}%s{reset} is on your %s, no bars spent", g_RenownShopLabels[item], g_RenownSlotNames[slot]);
        }
        RenownPlayClientSound(client, RENOWN_SOUND_CURRENCY);
    }
    else if (result == ShopPurchase_Owned)
    {
        RenownSay(client, asReply, "{error}You already own that imprint{reset}");
    }
    else
    {
        RenownSay(client, asReply, "{error}Unknown item or slot{reset}, golden finish is melee only");
    }
}

public Action CommandSpellShop(int client, int args)
{
    if (!IsRenownPlayerOrTold(client, "!renown_spellshop"))
    {
        return Plugin_Handled;
    }
    RenownConsole(client, "Usage: sm_renown_buy_spell <spell-fireball|spell-bats|spell-healing-aura|spell-meteor-shower|spell-teleport|spell-invisibility|spell-plague|spell-skeleton-horde> or sm_renown_buy_spell golden-finish melee");
    ShowRenownArmoryMenu(client, 0);
    return Plugin_Handled;
}

public Action CommandBuySpell(int client, int args)
{
    if (!IsRenownPlayerOrTold(client, "!renown_buy_spell")) return Plugin_Handled;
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
    int fireball = FindRenownShopItem("spell-fireball");
    int cost = g_RenownShopCosts[fireball];
    AssertEq("a fireball costs 8 Australium bars", cost, 8);
    AssertEq("an owned spell is not bought twice", view_as<int>(CheckRenownSpellPurchase(true, 500, cost)), view_as<int>(ShopPurchase_Owned));
    AssertEq("too few bars buys nothing", view_as<int>(CheckRenownSpellPurchase(false, cost - 1, cost)), view_as<int>(ShopPurchase_Insufficient));
    AssertEq("exactly the price buys it", view_as<int>(CheckRenownSpellPurchase(false, cost, cost)), view_as<int>(ShopPurchase_Ok));
    AssertEq("an unknown balance is left to the API", view_as<int>(CheckRenownSpellPurchase(false, -1, cost)), view_as<int>(ShopPurchase_Ok));
    AssertEq("owned beats an unknown balance", view_as<int>(CheckRenownSpellPurchase(true, -1, cost)), view_as<int>(ShopPurchase_Owned));
    AssertTrue("the eight spells are spell rows", IsRenownSpellShopRow(0) && IsRenownSpellShopRow(RENOWN_MAX_SPELLS - 1));
    AssertFalse("golden finish stays an armory imprint", IsRenownSpellShopRow(FindRenownShopItem("golden-finish")));

    AssertEq("a 200 is bought", view_as<int>(RenownShopResultForStatus(200, false)), view_as<int>(ShopPurchase_Ok));
    AssertEq("a 409 for the price is too few bars", view_as<int>(RenownShopResultForStatus(409, true)), view_as<int>(ShopPurchase_Insufficient));
    AssertEq("another 409 is refused", view_as<int>(RenownShopResultForStatus(409, false)), view_as<int>(ShopPurchase_Refused));
    AssertEq("a 400 is refused", view_as<int>(RenownShopResultForStatus(400, false)), view_as<int>(ShopPurchase_Refused));
    AssertEq("a 503 is a busy till", view_as<int>(RenownShopResultForStatus(503, false)), view_as<int>(ShopPurchase_TillBusy));
    AssertEq("a 404 is no shop here", view_as<int>(RenownShopResultForStatus(404, false)), view_as<int>(ShopPurchase_Closed));
    AssertEq("no answer is no shop here", view_as<int>(RenownShopResultForStatus(0, false)), view_as<int>(ShopPurchase_Closed));
}
#endif
