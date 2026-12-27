#if defined _RENOWN_MENU_CONTRACTS_INCLUDED
    #endinput
#endif
#define _RENOWN_MENU_CONTRACTS_INCLUDED

// Menu: contracts.
// Included from menu.inc.

// ---- Contracts ----------------------------------------------------------

// One way to say how far along anything is, on every screen: "3/10" or
// "Done".
void DrawRenownProgressLine(Panel panel, const char[] label, bool done, int progress, int target)
{
    if (done)
    {
        DrawRenownPanelLine(panel, "%s: Done", label);
    }
    else
    {
        DrawRenownPanelLine(panel, "%s: %d/%d", label, progress, target);
    }
}

bool IsRenownContractInPlay(int contract)
{
    if (contract < 0 || contract >= g_ContractCount)
    {
        return false;
    }
    if (!MatchesText(GetModeName(), g_ContractMode[contract]) || !MatchesText(g_CurrentMap, g_ContractMap[contract]))
    {
        return false;
    }
    if (g_ContractMission[contract][0] != '\0' && !MatchesText(g_ContractMission[contract], "any") && !MatchesText(g_CurrentMission, g_ContractMission[contract]))
    {
        return false;
    }
    return true;
}

// The contracts the menu lists under "This map": in play, not a bonus of
// another one, and not class mastery.
bool IsRenownMapContract(int contract)
{
    return IsRenownContractInPlay(contract) && g_ContractParent[contract] == RENOWN_CONTRACT_NO_PARENT && !IsRenownMasteryContract(contract);
}

int CountRenownMapContracts(int client, int &done)
{
    done = 0;
    int total = 0;
    for (int contract = 0; contract < g_ContractCount; contract++)
    {
        if (!IsRenownMapContract(contract))
        {
            continue;
        }
        bool completed;
        GetRenownContractDisplayProgress(client, contract, completed);
        total++;
        if (completed)
        {
            done++;
        }
    }
    return total;
}

// Reads progress without touching it. A contract whose period has rolled over
// shows as fresh, which is what the next progress event will make it.
int GetRenownContractDisplayProgress(int client, int contract, bool &completed)
{
    completed = false;
    if (g_ContractPeriod[client][contract] != GetContractPeriod(contract) && !IsSeasonPeriodPending(contract))
    {
        return 0;
    }
    completed = g_ContractCompleted[client][contract];
    return g_ContractProgress[client][contract];
}

void ShowRenownContractsMenu(int client, int firstItem)
{
    if (!IsRenownPlayer(client))
    {
        return;
    }
    Menu menu = new Menu(RenownContractsMenuHandler);
    int done;
    int total = CountRenownMapContracts(client, done);
    char display[160];
    // Daily orders and weekly operations first (contract_rotation.inc), then
    // the contracts of this map.
    AddRenownRotationMenuSection(client, menu, RENOWN_ROTATION_DAILY);
    AddRenownRotationMenuSection(client, menu, RENOWN_ROTATION_WEEKLY);
    // Class mastery is one line for the class in play; its 45 contracts
    // count on every map, so listing them here buried this map's own.
    AddRenownMasteryMenuItem(client, menu);
    menu.AddItem("", "This map", ITEMDRAW_DISABLED);
    // Open contracts first, finished ones after.
    for (int pass = 0; pass < 2; pass++)
    {
        for (int contract = 0; contract < g_ContractCount; contract++)
        {
            // A bonus objective is listed inside its contract.
            if (!IsRenownMapContract(contract))
            {
                continue;
            }
            bool completed;
            int progress = GetRenownContractDisplayProgress(client, contract, completed);
            if (completed != (pass == 1))
            {
                continue;
            }
            if (completed)
            {
                FormatEx(display, sizeof(display), "  %s  Done", g_ContractDisplayNames[contract]);
            }
            else
            {
                FormatEx(display, sizeof(display), "  %s  %d/%d", g_ContractDisplayNames[contract], progress, g_ContractTarget[contract]);
            }
            menu.AddItem(g_ContractIds[contract], display);
        }
    }
    if (total == 0)
    {
        menu.AddItem("", "  No contracts count on this map", ITEMDRAW_DISABLED);
    }
    menu.SetTitle("Contracts\n%d of %d done on this map\n \n", done, total);
    menu.ExitBackButton = true;
    menu.DisplayAt(client, firstItem, MENU_TIME_FOREVER);
}

public int RenownContractsMenuHandler(Menu menu, MenuAction action, int client, int item)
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
    char contractId[RENOWN_CONTRACT_ID_LENGTH];
    if (!menu.GetItem(item, contractId, sizeof(contractId)))
    {
        return 0;
    }
    g_RenownContractsMenuFirst[client] = menu.Selection;
    if (StrEqual(contractId, "mastery"))
    {
        ShowRenownMasteryPanel(client);
        return 0;
    }
    int rotationSlot = GetRenownRotationMenuSlot(contractId);
    if (rotationSlot != -1)
    {
        ShowRenownRotationPanel(client, rotationSlot);
        return 0;
    }
    // The contract list can be reloaded from the backend while this menu is
    // open, so look the contract up again by ID.
    int contract = FindContractIndex(contractId);
    if (contract == -1)
    {
        RenownChat(client, "{error}That contract is out of rotation");
        ShowRenownContractsMenu(client, 0);
        return 0;
    }
    ShowRenownContractPanel(client, contract);
    return 0;
}

void ShowRenownContractPanel(int client, int contract)
{
    if (!IsRenownPlayer(client) || contract < 0 || contract >= g_ContractCount)
    {
        return;
    }
    bool completed;
    int progress = GetRenownContractDisplayProgress(client, contract, completed);
    Panel panel = new Panel();
    char cadence[48];
    if (StrEqual(g_ContractCadence[contract], "daily", false))
    {
        strcopy(cadence, sizeof(cadence), "Resets every day");
    }
    else if (StrEqual(g_ContractCadence[contract], "weekly", false))
    {
        strcopy(cadence, sizeof(cadence), "Resets every week");
    }
    else if (StrEqual(g_ContractCadence[contract], "loop", false))
    {
        strcopy(cadence, sizeof(cadence), "Team contract, starts over when done");
    }
    else
    {
        strcopy(cadence, sizeof(cadence), "Lasts the whole season");
    }
    SetRenownPanelHead(panel, g_ContractDisplayNames[contract], "%s", cadence);
    DrawRenownProgressLine(panel, "Progress", completed, progress, g_ContractTarget[contract]);
    int objectives[8];
    int objectiveCount = GetContractObjectives(contract, objectives, sizeof(objectives));
    for (int index = 0; index < objectiveCount; index++)
    {
        int objective = objectives[index];
        bool objectiveDone;
        int counted = GetRenownContractDisplayProgress(client, objective, objectiveDone);
        if (objectiveDone)
        {
            DrawRenownPanelLine(panel, "Bonus: %s  Done", g_ContractDisplayNames[objective]);
        }
        else
        {
            DrawRenownPanelLine(panel, "Bonus: %s  %d/%d, +%d each", g_ContractDisplayNames[objective], counted, g_ContractTarget[objective], g_ContractPoints[objective]);
        }
    }
    if (g_ContractRewardCosmetic[contract][0] != '\0')
    {
        DrawRenownPanelLine(panel, "Reward: %s", g_ContractRewardCosmetic[contract]);
    }
    DrawRenownPanelFooter(panel);
    panel.Send(client, RenownContractPanelHandler, MENU_TIME_FOREVER);
    delete panel;
}

public int RenownContractPanelHandler(Menu menu, MenuAction action, int client, int key)
{
    if (action == MenuAction_Select && key == RENOWN_PANEL_KEY_BACK && IsRenownPlayer(client))
    {
        // Class mastery can be opened from My merc too.
        if (g_RenownContractsMenuFirst[client] == RENOWN_CONTRACTS_FROM_MERC)
        {
            ShowRenownMercMenu(client);
            return 0;
        }
        ShowRenownContractsMenu(client, g_RenownContractsMenuFirst[client]);
    }
    return 0;
}

#include "renown/menu_charge_mastery.inc"
