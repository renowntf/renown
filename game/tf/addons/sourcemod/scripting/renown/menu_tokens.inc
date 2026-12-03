#if defined _RENOWN_MENU_TOKENS_INCLUDED
    #endinput
#endif
#define _RENOWN_MENU_TOKENS_INCLUDED

// Menu: tokens and crafting.
// Included from menu.inc.

// ---- Tokens and crafting ------------------------------------------------

int CountRenownTokensOfKind(int client, int kind)
{
    int identities = kind == RENOWN_TOKEN_KIND_CLASS ? 9 : 3;
    int total = 0;
    for (int identity = 0; identity < identities; identity++)
    {
        for (int tier = 0; tier < RENOWN_TOKEN_TIER_COUNT; tier++)
        {
            total = SaturatingAdd(total, GetRenownTokenCount(client, kind, identity, tier));
        }
    }
    return total;
}

void ShowRenownTokensMenu(int client)
{
    if (!IsRenownPlayer(client))
    {
        return;
    }
    Menu menu = new Menu(RenownTokensMenuHandler);
    menu.SetTitle("Tokens\nCraft up: %d Freelance make 1 Mercenary,\n%d Mercenary make 1 Commando, %d Commando make 1 Elite\n ", g_CommandCraftCounts[1], g_CommandCraftCounts[2], g_CommandCraftCounts[3]);
    char display[64];
    FormatEx(display, sizeof(display), "Class tokens (%d)", CountRenownTokensOfKind(client, RENOWN_TOKEN_KIND_CLASS));
    menu.AddItem("0", display);
    FormatEx(display, sizeof(display), "Weapon tokens (%d)", CountRenownTokensOfKind(client, RENOWN_TOKEN_KIND_WEAPON));
    menu.AddItem("1", display);
    menu.ExitBackButton = true;
    menu.Display(client, MENU_TIME_FOREVER);
}

public int RenownTokensMenuHandler(Menu menu, MenuAction action, int client, int item)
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
    int kind = StringToInt(info);
    if (kind == RENOWN_TOKEN_KIND_CLASS || kind == RENOWN_TOKEN_KIND_WEAPON)
    {
        ShowRenownTokenIdentityMenu(client, kind, 0);
    }
    return 0;
}

void ShowRenownTokenIdentityMenu(int client, int kind, int firstItem)
{
    if (!IsRenownPlayer(client) || (kind != RENOWN_TOKEN_KIND_CLASS && kind != RENOWN_TOKEN_KIND_WEAPON))
    {
        return;
    }
    Menu menu = new Menu(RenownTokenIdentityMenuHandler);
    menu.SetTitle("%s tokens\nFreelance / Mercenary / Commando / Elite\n ", kind == RENOWN_TOKEN_KIND_CLASS ? "Class" : "Weapon");
    int identities = kind == RENOWN_TOKEN_KIND_CLASS ? 9 : 3;
    char info[16], display[96];
    for (int identity = 0; identity < identities; identity++)
    {
        FormatEx(info, sizeof(info), "%d %d", kind, identity);
        FormatEx(display, sizeof(display), "%s  %d / %d / %d / %d",
            kind == RENOWN_TOKEN_KIND_CLASS ? g_RenownClassNames[identity] : g_RenownSlotNames[identity],
            GetRenownTokenCount(client, kind, identity, 0),
            GetRenownTokenCount(client, kind, identity, 1),
            GetRenownTokenCount(client, kind, identity, 2),
            GetRenownTokenCount(client, kind, identity, 3));
        menu.AddItem(info, display);
    }
    menu.ExitBackButton = true;
    menu.DisplayAt(client, firstItem, MENU_TIME_FOREVER);
}

public int RenownTokenIdentityMenuHandler(Menu menu, MenuAction action, int client, int item)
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
            ShowRenownTokensMenu(client);
        }
        return 0;
    }
    if (action != MenuAction_Select || !IsRenownPlayer(client))
    {
        return 0;
    }
    char info[16];
    if (!menu.GetItem(item, info, sizeof(info)))
    {
        return 0;
    }
    int kind, identity, unused;
    if (!ParseRenownMenuInfo(info, kind, identity, unused))
    {
        return 0;
    }
    ShowRenownCraftMenu(client, kind, identity);
    return 0;
}

// Menu item info holds up to three small numbers separated by spaces.
bool ParseRenownMenuInfo(const char[] info, int &first, int &second, int &third)
{
    char parts[3][8];
    int count = ExplodeString(info, " ", parts, sizeof(parts), sizeof(parts[]));
    if (count < 2)
    {
        return false;
    }
    first = StringToInt(parts[0]);
    second = StringToInt(parts[1]);
    third = count >= 3 ? StringToInt(parts[2]) : -1;
    return true;
}

void ShowRenownCraftMenu(int client, int kind, int identity)
{
    if (!IsRenownPlayer(client) || GetRenownTokenCookie(kind, identity, 0) == null)
    {
        return;
    }
    char identityName[32];
    GetRenownTokenIdentityName(kind, identity, identityName, sizeof(identityName));
    Menu menu = new Menu(RenownCraftMenuHandler);
    menu.SetTitle("%s tokens\nFreelance %d, Mercenary %d, Commando %d, Elite %d\n ", identityName,
        GetRenownTokenCount(client, kind, identity, 0),
        GetRenownTokenCount(client, kind, identity, 1),
        GetRenownTokenCount(client, kind, identity, 2),
        GetRenownTokenCount(client, kind, identity, 3));
    char info[16], display[96];
    for (int targetTier = 1; targetTier < RENOWN_TOKEN_TIER_COUNT; targetTier++)
    {
        int sourceTier = targetTier - 1;
        int owned = GetRenownTokenCount(client, kind, identity, sourceTier);
        int needed = g_CommandCraftCounts[targetTier];
        FormatEx(info, sizeof(info), "%d %d %d", kind, identity, targetTier);
        FormatEx(display, sizeof(display), "Craft %s (%d of %d %s)", g_RenownTokenTierNames[targetTier], owned, needed, g_RenownTokenTierNames[sourceTier]);
        menu.AddItem(info, display, owned >= needed ? ITEMDRAW_DEFAULT : ITEMDRAW_DISABLED);
    }
    menu.ExitBackButton = true;
    menu.Display(client, MENU_TIME_FOREVER);
}

public int RenownCraftMenuHandler(Menu menu, MenuAction action, int client, int item)
{
    if (action == MenuAction_End)
    {
        delete menu;
        return 0;
    }
    char info[16];
    int kind, identity, targetTier;
    if (action == MenuAction_Cancel)
    {
        // Every item carries the kind, so the first one tells Back where to go.
        if (item == MenuCancel_ExitBack && IsRenownPlayer(client) && menu.GetItem(0, info, sizeof(info)) && ParseRenownMenuInfo(info, kind, identity, targetTier))
        {
            ShowRenownTokenIdentityMenu(client, kind, 0);
        }
        return 0;
    }
    if (action != MenuAction_Select || !IsRenownPlayer(client))
    {
        return 0;
    }
    if (!menu.GetItem(item, info, sizeof(info)) || !ParseRenownMenuInfo(info, kind, identity, targetTier))
    {
        return 0;
    }
    // CraftRenownToken re-reads the balance, so a menu left open while tokens
    // changed cannot overspend.
    RenownCraftResult result = CraftRenownToken(client, kind, identity, targetTier);
    SendRenownCraftResult(client, false, result, kind, identity, targetTier);
    ShowRenownCraftMenu(client, kind, identity);
    return 0;
}
