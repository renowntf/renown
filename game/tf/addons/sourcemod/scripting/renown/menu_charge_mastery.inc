#if defined _RENOWN_MENU_CHARGE_MASTERY_INCLUDED
    #endinput
#endif
#define _RENOWN_MENU_CHARGE_MASTERY_INCLUDED

// The charged robot mastery panel; the tracks are in class_mastery_charge.inc.

// !mastery > Charged robots: the open rank of each tier. The site shows every
// rank and target.
void ShowRenownChargeMasteryPanel(int client)
{
    if (!IsRenownPlayer(client))
    {
        return;
    }
    Panel panel = new Panel();
    SetRenownPanelHead(panel, "Charged robot mastery", "");
    int shown = 0;
    for (RenownTier tier = Tier_Overcharged; tier < Tier_Count; tier++)
    {
        int rank;
        int contract = GetRenownMasteryOpenContract(client, RENOWN_MASTERY_CHARGE_BASE + view_as<int>(tier), rank);
        if (rank == 0)
        {
            DrawRenownPanelLine(panel, "%s: all %d ranks done", g_RenownTierLabels[tier], RENOWN_MASTERY_RANKS);
            shown++;
        }
        else if (contract >= 0)
        {
            DrawRenownPanelLine(panel, "%s Rank %s: %d/%d", g_RenownTierLabels[tier], g_RenownMasteryNumerals[rank], g_ContractProgress[client][contract], g_ContractTarget[contract]);
            shown++;
        }
    }
    if (shown == 0)
    {
        delete panel;
        RenownChat(client, "{error}Charged robot mastery is not loaded here yet");
        return;
    }
    panel.DrawText(" ");
    panel.DrawText("Charged robots only come in Expeditions");
    panel.DrawText("Any class counts. Ranks go in order, I to V");
    panel.DrawText("Final reward: a Master title for each tier");
#if defined _ripext_included_
    panel.DrawText(" ");
    panel.CurrentKey = RENOWN_MASTERY_PANEL_KEY_SITE;
    panel.DrawItem("See every rank and reward");
#endif
    DrawRenownPanelFooter(panel);
    panel.Send(client, RenownChargeMasteryPanelHandler, MENU_TIME_FOREVER);
    delete panel;
}

// Back goes to the class mastery panel it was opened from.
public int RenownChargeMasteryPanelHandler(Menu menu, MenuAction action, int client, int key)
{
    if (action != MenuAction_Select || !IsRenownPlayer(client))
    {
        return 0;
    }
    if (key == RENOWN_PANEL_KEY_BACK)
    {
        ShowRenownMasteryPanel(client);
        return 0;
    }
#if defined _ripext_included_
    if (key == RENOWN_MASTERY_PANEL_KEY_SITE)
    {
        RequestRenownMotdTicket(client, "/api/renown/motd-ticket", "mastery", "");
    }
#endif
    return 0;
}
