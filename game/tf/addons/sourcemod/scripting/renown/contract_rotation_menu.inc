#if defined _RENOWN_CONTRACT_ROTATION_MENU_INCLUDED
    #endinput
#endif
#define _RENOWN_CONTRACT_ROTATION_MENU_INCLUDED

// Daily orders and weekly operations: the Contracts menu sections and the
// panel of one order.
// Included from contract_rotation.inc.

// ---- Menu -------------------------------------------------------------------

// Adds one section (a heading and its contracts) to the Contracts menu. The
// item info is "rot:<slot>".
void AddRenownRotationMenuSection(int client, Menu menu, int kind)
{
    char line[160];
    char left[32];
    bool daily = kind == RENOWN_ROTATION_DAILY;
    if (!g_RenownRotationKnown[client])
    {
        FormatEx(line, sizeof(line), "%s: shown after your next sync", daily ? "Daily orders" : "Weekly operations");
        menu.AddItem("", line, ITEMDRAW_DISABLED);
        return;
    }
    if (!IsRenownRotationCurrent(client, kind))
    {
        FormatEx(line, sizeof(line), "%s: new ones arrive with your next sync", daily ? "Daily orders" : "Weekly operations");
        menu.AddItem("", line, ITEMDRAW_DISABLED);
        return;
    }
    int count = g_RenownRotationCount[client][kind];
    if (count == 0)
    {
        return;
    }
    FormatRenownRotationTimeLeft(g_RenownRotationResetsAt[client][kind] - GetTime(), left, sizeof(left));
    FormatEx(line, sizeof(line), "%s: %d of %d done, new in %s", daily ? "Daily orders" : "Weekly operations", CountRenownRotationDone(client, kind), count, left);
    menu.AddItem("", line, ITEMDRAW_DISABLED);
    int base = GetRenownRotationSlotBase(kind);
    char info[16];
    for (int index = 0; index < count; index++)
    {
        int slot = base + index;
        FormatEx(info, sizeof(info), "rot:%d", slot);
        if (g_RenownRotationDone[client][slot])
        {
            FormatEx(line, sizeof(line), "  %s (done)", g_RenownRotationTitle[client][slot]);
        }
        else
        {
            FormatEx(line, sizeof(line), "  %s  %d/%d", g_RenownRotationTitle[client][slot], g_RenownRotationProgress[client][slot], g_RenownRotationGoal[client][slot]);
        }
        menu.AddItem(info, line);
    }
}

// The slot of a "rot:<slot>" menu item, or -1.
int GetRenownRotationMenuSlot(const char[] info)
{
    if (strncmp(info, "rot:", 4) != 0)
    {
        return -1;
    }
    int slot = StringToInt(info[4]);
    return slot >= 0 && slot < RENOWN_ROTATION_SLOTS ? slot : -1;
}

void ShowRenownRotationPanel(int client, int slot)
{
    if (!IsRenownPlayer(client) || slot < 0 || slot >= RENOWN_ROTATION_SLOTS)
    {
        return;
    }
    int kind = slot < RENOWN_ROTATION_DAILY_MAX ? RENOWN_ROTATION_DAILY : RENOWN_ROTATION_WEEKLY;
    if (!IsRenownRotationCurrent(client, kind) || slot - GetRenownRotationSlotBase(kind) >= g_RenownRotationCount[client][kind])
    {
        RenownChat(client, "{error}That order has ended. New ones arrive with your next sync.");
        ShowRenownContractsMenu(client, 0);
        return;
    }
    Panel panel = new Panel();
    panel.SetTitle(g_RenownRotationTitle[client][slot]);
    if (g_RenownRotationText[client][slot][0] != '\0')
    {
        panel.DrawText(g_RenownRotationText[client][slot]);
    }
    if (g_RenownRotationDone[client][slot])
    {
        panel.DrawText("Complete");
    }
    else
    {
        DrawRenownPanelLine(panel, "Progress: %d of %d", g_RenownRotationProgress[client][slot], g_RenownRotationGoal[client][slot]);
    }
    char pay[96];
    FormatRenownRotationPay(g_RenownRotationXp[client][slot], g_RenownRotationScrap[client][slot], pay, sizeof(pay));
    DrawRenownPanelLine(panel, "Pays: %s", pay);
    char left[32];
    FormatRenownRotationTimeLeft(g_RenownRotationResetsAt[client][kind] - GetTime(), left, sizeof(left));
    if (kind == RENOWN_ROTATION_DAILY)
    {
        DrawRenownPanelLine(panel, "New orders at 00:00 UTC, in %s", left);
    }
    else
    {
        DrawRenownPanelLine(panel, "New operations on Tuesday 00:00 UTC, in %s", left);
        char star[96];
        FormatRenownRotationPay(g_RenownRotationStarXp[client], g_RenownRotationStarScrap[client], star, sizeof(star));
        if (g_RenownRotationStarDone[client])
        {
            DrawRenownPanelLine(panel, "Weekly star: earned (%s)", star);
        }
        else
        {
            DrawRenownPanelLine(panel, "Weekly star: finish all %d for %s", g_RenownRotationCount[client][kind], star);
        }
    }
    panel.DrawText("Counts on any Renown server. Reroll on renown.tf.");
    DrawRenownPanelFooter(panel);
    panel.Send(client, RenownContractPanelHandler, MENU_TIME_FOREVER);
    delete panel;
}
