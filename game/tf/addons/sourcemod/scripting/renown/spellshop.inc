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

char g_RenownShopSlotNames[3][] = { "primary", "secondary", "melee" };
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
    if (attribute[0] == '\0')
    {
        return;
    }
    TF2Attrib_SetByName(weapon, attribute, 1.0);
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
    if (weapon > MaxClients && IsValidEntity(weapon) && previousAttribute[0] != '\0')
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
    PrintHintText(client, "%s imprinted on %s · %d Spell Shards left", g_RenownShopLabels[item], g_RenownShopSlotNames[slot], GetCookieInt(client, g_CookieSpellShards));
    return ShopPurchase_Ok;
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
        RenownChat(client, "{value}+%d Spell Shards{reset} (%s). You have %d.", amount, reason, GetCookieInt(client, g_CookieSpellShards));
    }
}

int GetRenownSpellShards(int client)
{
    return IsRenownPlayer(client) ? GetCookieInt(client, g_CookieSpellShards) : 0;
}
