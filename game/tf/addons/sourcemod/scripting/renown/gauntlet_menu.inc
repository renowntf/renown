#if defined _RENOWN_GAUNTLET_MENU_INCLUDED
    #endinput
#endif
#define _RENOWN_GAUNTLET_MENU_INCLUDED

// Gauntlet: the SourceMod menu with the same three offers as the MOTD pick
// page. It opens when the server has no REST in Pawn or the API fails, when
// the merc has the HTML MOTD turned off, or when they close the window
// without picking (closed_htmlpage). !perk opens it again; !perk 2 takes the
// second offer; !perks lists what the merc holds this run.
// Included from gauntlet.inc.

void InitRenownGauntletMenu()
{
    RegConsoleCmd("sm_perk", CommandRenownGauntletPerk, "Gauntlet: show your perk offers, or take one with !perk <1-3>");
    RegConsoleCmd("sm_perks", CommandRenownGauntletPerks, "Gauntlet: the perks you hold this run");
    // TF2 runs the panel's "cmd" when the MOTD window closes (motd.inc).
    AddCommandListener(OnRenownGauntletMotdClosed, "closed_htmlpage");
}

void ShowRenownGauntletPickMenu(int client)
{
    if (!HasRenownGauntletPick(client))
    {
        return;
    }
    int left = GetRenownGauntletPickSecondsLeft();
    Menu menu = new Menu(RenownGauntletPickMenuHandler);
    menu.SetTitle("Wave %d cleared: pick a perk for this run\n%d s left, then the first one is taken\n ", g_GauntletPickWave, left);
    for (int slot = 0; slot < g_GauntletOfferCount[client]; slot++)
    {
        RenownPerk perk = view_as<RenownPerk>(g_GauntletOffers[client][slot]);
        char title[64], summary[192], text[320], info[16];
        FormatRenownPerkTitle(perk, GetRenownPerkLevel(client, perk) + 1, title, sizeof(title));
        FormatRenownPerkSummary(perk, summary, sizeof(summary));
        FormatEx(text, sizeof(text), "%s (%s)\n   %s", title, g_RenownPerkQualityNames[g_RenownPerkQuality[perk]], summary);
        // The round goes with the choice, so a menu left open from an
        // earlier round never takes anything.
        FormatEx(info, sizeof(info), "%d:%d", g_GauntletPickRound, slot);
        menu.AddItem(info, text);
    }
    menu.ExitButton = true;
    bool shown = menu.Display(client, left > 0 ? left : 1);
    RenownTrace("gauntlet_menu", "client=%d shown=%d offers=%d round=%d", client, shown, g_GauntletOfferCount[client], g_GauntletPickRound);
}

public int RenownGauntletPickMenuHandler(Menu menu, MenuAction action, int client, int item)
{
    if (action == MenuAction_End)
    {
        delete menu;
        return 0;
    }
    if (action == MenuAction_Cancel && item == MenuCancel_Exit && HasRenownGauntletPick(client))
    {
        RenownChat(client, "Type {value}!perk{reset} to see your offers again. In {value}%d{reset} s the first one is taken.", GetRenownGauntletPickSecondsLeft());
        return 0;
    }
    if (action != MenuAction_Select)
    {
        return 0;
    }
    char info[16];
    if (!menu.GetItem(item, info, sizeof(info)))
    {
        return 0;
    }
    char parts[2][8];
    if (ExplodeString(info, ":", parts, sizeof(parts), sizeof(parts[])) != 2 || StringToInt(parts[0]) != g_GauntletPickRound)
    {
        return 0;
    }
    TakeRenownGauntletOffer(client, StringToInt(parts[1]), "menu");
    return 0;
}

// The pick page, or the menu when the merc cannot see it.
void ShowRenownGauntletPickFallback(int client, const char[] why)
{
    if (!HasRenownGauntletPick(client))
    {
        return;
    }
    g_GauntletPickWindow[client] = false;
    RenownTrace("gauntlet_fallback", "client=%d why=%s", client, why);
    ShowRenownGauntletPickMenu(client);
}

// The pick page's ticket failed (motd.inc): the menu instead. True when the
// window was the pick page.
bool TakeRenownGauntletMotdFailure(int client)
{
    if (!HasRenownGauntletPick(client) || !g_GauntletPickWindow[client])
    {
        return false;
    }
    ShowRenownGauntletPickFallback(client, "ticket");
    return true;
}

// A merc who closes the pick page without picking gets the menu.
public Action OnRenownGauntletMotdClosed(int client, const char[] command, int args)
{
    if (HasRenownGauntletPick(client) && g_GauntletPickWindow[client])
    {
        ShowRenownGauntletPickFallback(client, "closed");
    }
    return Plugin_Continue;
}

public Action CommandRenownGauntletPerk(int client, int args)
{
    if (!IsRenownPlayer(client))
    {
        return Plugin_Handled;
    }
    if (!HasRenownGauntletPick(client))
    {
        if (IsRenownGauntletRun())
        {
            RenownChat(client, "No perk to pick right now. Clear a wave and three offers come.");
        }
        else
        {
            RenownChat(client, "Perks are picked in the {value}Gauntlet{reset} playlist, after every wave.");
        }
        return Plugin_Handled;
    }
    if (args < 1)
    {
        ShowRenownGauntletPickMenu(client);
        return Plugin_Handled;
    }
    int slot = GetCmdArgInt(1) - 1;
    if (!TakeRenownGauntletOffer(client, slot, "command"))
    {
        RenownChat(client, "Pick {value}1{reset} to {value}%d{reset}: !perk 1", g_GauntletOfferCount[client]);
    }
    return Plugin_Handled;
}

public Action CommandRenownGauntletPerks(int client, int args)
{
    if (!IsRenownPlayer(client))
    {
        return Plugin_Handled;
    }
    char list[512];
    FormatRenownGauntletBuild(client, list, sizeof(list));
    if (list[0] == '\0')
    {
        RenownChat(client, "You hold no perks this run.");
        return Plugin_Handled;
    }
    RenownChat(client, "Your perks this run: {value}%s{reset}", list);
    return Plugin_Handled;
}

// "Rapid Fire II, Steady Aim I": what the merc holds.
void FormatRenownGauntletBuild(int client, char[] buffer, int maxlen)
{
    buffer[0] = '\0';
    for (int perk = 0; perk < view_as<int>(Perk_Count); perk++)
    {
        int level = GetRenownPerkLevel(client, view_as<RenownPerk>(perk));
        if (level <= 0)
        {
            continue;
        }
        char title[64];
        FormatRenownPerkTitle(view_as<RenownPerk>(perk), level, title, sizeof(title));
        if (buffer[0] != '\0')
        {
            StrCat(buffer, maxlen, ", ");
        }
        StrCat(buffer, maxlen, title);
    }
}
