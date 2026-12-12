#if defined _RENOWN_MENU_SHOP_INCLUDED
    #endinput
#endif
#define _RENOWN_MENU_SHOP_INCLUDED

// Menu: spells and the free armory.
// Included from menu.inc.

// ---- Spells -------------------------------------------------------------

void ShowRenownSpellsMenu(int client, int firstItem)
{
    if (!IsRenownPlayer(client))
    {
        return;
    }
    char equipped[32];
    GetClientCookie(client, g_CookieEquippedSpell, equipped, sizeof(equipped));
    int equippedSpell = FindRenownSpell(equipped);
    Menu menu = new Menu(RenownSpellsMenuHandler);
    menu.SetTitle("Spells\nSpells work in Expeditions only.\nOne spell type can be equipped at a time.\nEquipped: %s\n ", equippedSpell == -1 ? "none" : g_RenownSpellLabels[equippedSpell]);
    char display[64];
    for (int spell = 0; spell < RENOWN_MAX_SPELLS; spell++)
    {
        int tokens = GetCookieInt(client, g_CookieSpellTokens[spell]);
        if (spell == equippedSpell)
        {
            FormatEx(display, sizeof(display), "%s x%d (equipped)", g_RenownSpellLabels[spell], tokens);
        }
        else
        {
            FormatEx(display, sizeof(display), "%s x%d", g_RenownSpellLabels[spell], tokens);
        }
        menu.AddItem(g_RenownSpellIds[spell], display, tokens > 0 && spell != equippedSpell ? ITEMDRAW_DEFAULT : ITEMDRAW_DISABLED);
    }
    menu.ExitBackButton = true;
    menu.DisplayAt(client, firstItem, MENU_TIME_FOREVER);
}

public int RenownSpellsMenuHandler(Menu menu, MenuAction action, int client, int item)
{
    if (action == MenuAction_End)
    {
        delete menu;
        return 0;
    }
    if (action == MenuAction_Cancel)
    {
        if (item == MenuCancel_ExitBack && IsRenownPlayer(client))
        {
            ShowRenownMainMenu(client);
        }
        return 0;
    }
    if (action != MenuAction_Select || !IsRenownPlayer(client))
    {
        return 0;
    }
    char spellId[32];
    if (!menu.GetItem(item, spellId, sizeof(spellId)))
    {
        return 0;
    }
    int firstItem = menu.Selection;
    // Same path as sm_renown_spell, which checks ownership again.
    if (!EquipRenownSpell(client, spellId))
    {
        RenownChat(client, "{error}You no longer own that spell");
    }
    ShowRenownSpellsMenu(client, firstItem);
    return 0;
}

// ---- Free armory --------------------------------------------------------

int FindRenownShopItemByAttribute(const char[] attribute)
{
    if (attribute[0] == '\0')
    {
        return -1;
    }
    for (int item = 0; item < RENOWN_MAX_SPELL_SHOP_ITEMS; item++)
    {
        if (StrEqual(attribute, g_RenownShopAttributes[item], false))
        {
            return item;
        }
    }
    return -1;
}

void ShowRenownArmoryMenu(int client, int firstItem)
{
    if (!IsRenownPlayer(client))
    {
        return;
    }
    int shards = GetRenownSpellShards(client);
    Menu menu = new Menu(RenownArmoryMenuHandler);
    menu.SetTitle("Free armory\nSpell Shards: %d\nEach imprint is bought once and stays on its slot.\n ", shards);
    char info[8], display[96];
    for (int item = 0; item < RENOWN_MAX_SPELL_SHOP_ITEMS; item++)
    {
        IntToString(item, info, sizeof(info));
        bool owned = GetCookieInt(client, g_CookieSpellShopOwned[item]) > 0;
        if (owned)
        {
            FormatEx(display, sizeof(display), "%s (owned)", g_RenownShopLabels[item]);
        }
        else
        {
            FormatEx(display, sizeof(display), "%s  %d shards", g_RenownShopLabels[item], g_RenownShopCosts[item]);
        }
        menu.AddItem(info, display, !owned && shards >= g_RenownShopCosts[item] ? ITEMDRAW_DEFAULT : ITEMDRAW_DISABLED);
    }
    menu.ExitBackButton = true;
    menu.DisplayAt(client, firstItem, MENU_TIME_FOREVER);
}

public int RenownArmoryMenuHandler(Menu menu, MenuAction action, int client, int item)
{
    if (action == MenuAction_End)
    {
        delete menu;
        return 0;
    }
    if (action == MenuAction_Cancel)
    {
        if (item == MenuCancel_ExitBack && IsRenownPlayer(client))
        {
            ShowRenownMainMenu(client);
        }
        return 0;
    }
    if (action != MenuAction_Select || !IsRenownPlayer(client))
    {
        return 0;
    }
    char info[8];
    if (!menu.GetItem(item, info, sizeof(info)))
    {
        return 0;
    }
    int shopItem = StringToInt(info);
    if (shopItem < 0 || shopItem >= RENOWN_MAX_SPELL_SHOP_ITEMS)
    {
        return 0;
    }
    // Balances can change while the menu is open, so check before moving on.
    if (GetCookieInt(client, g_CookieSpellShopOwned[shopItem]) > 0)
    {
        SendRenownPurchaseResult(client, false, ShopPurchase_Owned, shopItem, 0);
        ShowRenownArmoryMenu(client, menu.Selection);
        return 0;
    }
    if (GetRenownSpellShards(client) < g_RenownShopCosts[shopItem])
    {
        SendRenownPurchaseResult(client, false, ShopPurchase_Insufficient, shopItem, 0);
        ShowRenownArmoryMenu(client, menu.Selection);
        return 0;
    }
    ShowRenownArmorySlotMenu(client, shopItem);
    return 0;
}

void ShowRenownArmorySlotMenu(int client, int shopItem)
{
    if (!IsRenownPlayer(client) || shopItem < 0 || shopItem >= RENOWN_MAX_SPELL_SHOP_ITEMS)
    {
        return;
    }
    Menu menu = new Menu(RenownArmorySlotMenuHandler);
    menu.SetTitle("%s\nCosts %d Spell Shards. You have %d.\nPick the weapon slot.\n ", g_RenownShopLabels[shopItem], g_RenownShopCosts[shopItem], GetRenownSpellShards(client));
    char info[16], display[96], attribute[64];
    bool meleeOnly = shopItem == RENOWN_MAX_SPELL_SHOP_ITEMS - 1;
    for (int slot = 0; slot < 3; slot++)
    {
        FormatEx(info, sizeof(info), "%d %d", shopItem, slot);
        GetClientCookie(client, g_CookieWeaponSpell[slot], attribute, sizeof(attribute));
        int current = FindRenownShopItemByAttribute(attribute);
        if (current != -1)
        {
            FormatEx(display, sizeof(display), "%s (replaces %s)", g_RenownSlotNames[slot], g_RenownShopLabels[current]);
        }
        else
        {
            strcopy(display, sizeof(display), g_RenownSlotNames[slot]);
        }
        menu.AddItem(info, display, meleeOnly && slot != 2 ? ITEMDRAW_DISABLED : ITEMDRAW_DEFAULT);
    }
    menu.ExitBackButton = true;
    menu.Display(client, MENU_TIME_FOREVER);
}

public int RenownArmorySlotMenuHandler(Menu menu, MenuAction action, int client, int item)
{
    if (action == MenuAction_End)
    {
        delete menu;
        return 0;
    }
    if (action == MenuAction_Cancel)
    {
        if (item == MenuCancel_ExitBack && IsRenownPlayer(client))
        {
            ShowRenownArmoryMenu(client, 0);
        }
        return 0;
    }
    if (action != MenuAction_Select || !IsRenownPlayer(client))
    {
        return 0;
    }
    char info[16];
    int shopItem, slot, unused;
    if (!menu.GetItem(item, info, sizeof(info)) || !ParseRenownMenuInfo(info, shopItem, slot, unused))
    {
        return 0;
    }
    // Same path as sm_renown_buy_spell. It validates the item, the slot,
    // ownership and the shard balance again before spending anything.
    RenownShopPurchaseResult result = PurchaseRenownSpellImprint(client, shopItem, slot);
    SendRenownPurchaseResult(client, false, result, shopItem, slot);
    ShowRenownArmoryMenu(client, 0);
    return 0;
}
