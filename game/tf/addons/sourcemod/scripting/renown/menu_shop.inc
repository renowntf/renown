#if defined _RENOWN_MENU_SHOP_INCLUDED
    #endinput
#endif
#define _RENOWN_MENU_SHOP_INCLUDED

// Menu: spells and the free armory, paid in Australium bars.
// Included from menu.inc.

// ---- Spells -------------------------------------------------------------

void ShowRenownSpellsMenu(int client, int firstItem)
{
    if (!IsRenownPlayer(client))
    {
        return;
    }
    int equippedSpell = GetEquippedRenownSpell(client);
    int bars = GetRenownBars(client);
    char balance[48];
    FormatRenownBarBalance(bars, balance, sizeof(balance));
    Menu menu = new Menu(RenownSpellsMenuHandler);
    menu.SetTitle("Shop > Spells\n%s. Equipped: %s\nExpeditions only. Buy once, equip one\n \n", balance, equippedSpell == -1 ? "none" : g_RenownSpellLabels[equippedSpell]);
    char display[64];
    for (int spell = 0; spell < RENOWN_MAX_SPELLS; spell++)
    {
        bool owned = OwnsRenownSpell(client, spell);
        int style = ITEMDRAW_DEFAULT;
        if (spell == equippedSpell)
        {
            FormatEx(display, sizeof(display), "%s  Equipped", g_RenownSpellLabels[spell]);
            style = ITEMDRAW_DISABLED;
        }
        else if (owned)
        {
            FormatEx(display, sizeof(display), "%s  Owned, equip", g_RenownSpellLabels[spell]);
        }
        else
        {
            FormatEx(display, sizeof(display), "%s  %d bars", g_RenownSpellLabels[spell], g_RenownShopCosts[spell]);
            // While the balance is unknown the API judges the price.
            style = bars < 0 || bars >= g_RenownShopCosts[spell] ? ITEMDRAW_DEFAULT : ITEMDRAW_DISABLED;
        }
        menu.AddItem(g_RenownSpellIds[spell], display, style);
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
            ShowRenownShopMenu(client);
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
    int spell = FindRenownSpell(spellId);
    // The same paths as sm_renown_spell and sm_renown_buy_spell, which check
    // ownership and the bar balance again.
    if (OwnsRenownSpell(client, spell))
    {
        EquipRenownSpell(client, spellId);
    }
    else
    {
        RenownShopPurchaseResult result = PurchaseRenownSpell(client, spell, true);
        SendRenownSpellPurchaseResult(client, false, result, spell);
        // The API's answer opens the menu again.
        if (result == ShopPurchase_Sent)
        {
            return 0;
        }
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
    int bars = GetRenownBars(client);
    char balance[48];
    FormatRenownBarBalance(bars, balance, sizeof(balance));
    Menu menu = new Menu(RenownArmoryMenuHandler);
    menu.SetTitle("Shop > Free armory\n%s\nEach imprint is yours for good\n \n", balance);
    char info[8], display[96];
    // The spell rows are sold in !spells, for the spell book.
    for (int item = RENOWN_MAX_SPELLS; item < RENOWN_MAX_SPELL_SHOP_ITEMS; item++)
    {
        IntToString(item, info, sizeof(info));
        bool owned = GetCookieInt(client, g_CookieSpellShopOwned[item]) > 0;
        if (owned)
        {
            FormatEx(display, sizeof(display), "%s  Owned", g_RenownShopLabels[item]);
        }
        else
        {
            FormatEx(display, sizeof(display), "%s  %d bars", g_RenownShopLabels[item], g_RenownShopCosts[item]);
        }
        menu.AddItem(info, display, !owned && (bars < 0 || bars >= g_RenownShopCosts[item]) ? ITEMDRAW_DEFAULT : ITEMDRAW_DISABLED);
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
            ShowRenownShopMenu(client);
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
    if (IsRenownSpellShopRow(shopItem) || shopItem < 0 || shopItem >= RENOWN_MAX_SPELL_SHOP_ITEMS)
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
    if (CheckRenownSpellPurchase(false, GetRenownBars(client), g_RenownShopCosts[shopItem]) == ShopPurchase_Insufficient)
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
    int bars = GetRenownBars(client);
    if (bars >= 0)
    {
        menu.SetTitle("Shop > Free armory > %s\nCosts %d Australium bars, you have %d\nPick a weapon slot\n \n", g_RenownShopLabels[shopItem], g_RenownShopCosts[shopItem], bars);
    }
    else
    {
        menu.SetTitle("Shop > Free armory > %s\nCosts %d Australium bars\nPick a weapon slot\n \n", g_RenownShopLabels[shopItem], g_RenownShopCosts[shopItem]);
    }
    char info[16], display[96], attribute[64];
    bool meleeOnly = shopItem == RENOWN_MAX_SPELL_SHOP_ITEMS - 1;
    for (int slot = 0; slot < 3; slot++)
    {
        FormatEx(info, sizeof(info), "%d %d", shopItem, slot);
        GetClientCookie(client, g_CookieWeaponSpell[slot], attribute, sizeof(attribute));
        int current = FindRenownShopItemByAttribute(attribute);
        if (current != -1)
        {
            FormatEx(display, sizeof(display), "%s  Replaces %s", g_RenownSlotNames[slot], g_RenownShopLabels[current]);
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
    // ownership and the bar balance again before asking the API.
    RenownShopPurchaseResult result = PurchaseRenownSpellImprint(client, shopItem, slot, true);
    SendRenownPurchaseResult(client, false, result, shopItem, slot);
    // The API's answer opens the menu again.
    if (result != ShopPurchase_Sent)
    {
        ShowRenownArmoryMenu(client, 0);
    }
    return 0;
}
