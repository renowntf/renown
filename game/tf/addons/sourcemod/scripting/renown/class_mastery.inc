#if defined _RENOWN_CLASS_MASTERY_INCLUDED
    #endinput
#endif
#define _RENOWN_CLASS_MASTERY_INCLUDED

// ---- Class mastery ----------------------------------------------------------
//
// Five ranks per class, each one a contract done as that class
// (packages/game-data/src/class-mastery.ts). The contracts count here like
// any other, with the "player_class" filter checked per merc. The API judges
// the ranks from the synced progress and says once, in a sync answer, which
// rank a merc reached; this file then pays its XP and announces its title.
// sm_mastery is registered in InitRenownAchievements.

#define RENOWN_MASTERY_XP_CAP 5000
#define RENOWN_MASTERY_NEWS_MAX 8

char g_RenownMasteryClassNames[][] = { "", "Scout", "Sniper", "Soldier", "Demoman", "Medic", "Heavy", "Pyro", "Spy", "Engineer" };

bool IsRenownMasteryContract(int contract)
{
    return contract >= 0 && contract < g_ContractCount && StrContains(g_ContractIds[contract], "class-mastery-") == 0;
}

// The class the merc plays, 1 to 9, or 0 before they pick one.
int GetRenownMasteryClass(int client)
{
    int classIndex = view_as<int>(TF2_GetPlayerClass(client));
    return classIndex >= 1 && classIndex <= 9 ? classIndex : 0;
}

// The mastery contracts of one class, Rank I first, and how many are done.
int GetRenownMasteryContracts(int client, int classIndex, int[] contracts, int maxContracts, int &done)
{
    done = 0;
    char prefix[48];
    FormatEx(prefix, sizeof(prefix), "class-mastery-%s-", g_RenownClassIds[classIndex]);
    int count = 0;
    for (int contract = 0; contract < g_ContractCount && count < maxContracts; contract++)
    {
        if (StrContains(g_ContractIds[contract], prefix) != 0)
        {
            continue;
        }
        EnsureContractPeriod(client, contract);
        if (g_ContractCompleted[client][contract])
        {
            done++;
        }
        contracts[count++] = contract;
    }
    return count;
}

// The one Contracts menu line for class mastery: the class in play.
void AddRenownMasteryMenuItem(int client, Menu menu)
{
    int classIndex = GetRenownMasteryClass(client);
    if (classIndex == 0)
    {
        return;
    }
    int contracts[8];
    int done;
    int count = GetRenownMasteryContracts(client, classIndex, contracts, sizeof(contracts), done);
    if (count == 0)
    {
        return;
    }
    char line[96];
    FormatEx(line, sizeof(line), "Class mastery: %s, %d of %d ranks", g_RenownMasteryClassNames[classIndex], done, count);
    menu.AddItem("mastery", line);
}

// !mastery and Contracts > Class mastery: the five ranks of the class the
// merc is playing, in the same panel as every other contract.
void ShowRenownMasteryPanel(int client)
{
    if (!IsRenownPlayer(client))
    {
        return;
    }
    int classIndex = GetRenownMasteryClass(client);
    if (classIndex == 0)
    {
        RenownChat(client, "Pick a class to see its mastery ranks");
        return;
    }
    int contracts[8];
    int done;
    int count = GetRenownMasteryContracts(client, classIndex, contracts, sizeof(contracts), done);
    if (count == 0)
    {
        RenownChat(client, "{error}Class mastery is not loaded here yet");
        return;
    }
    Panel panel = new Panel();
    SetRenownPanelHead(panel, "Class mastery", "%s, %d of %d ranks", g_RenownMasteryClassNames[classIndex], done, count);
    for (int index = 0; index < count; index++)
    {
        int contract = contracts[index];
        DrawRenownProgressLine(panel, g_ContractDisplayNames[contract], g_ContractCompleted[client][contract], g_ContractProgress[client][contract], g_ContractTarget[contract]);
    }
    panel.DrawText(" ");
    panel.DrawText("All five ranks count at once, in any order");
    DrawRenownPanelLine(panel, "Rank V: %s Master. All nine: Grand Mercenary", g_RenownMasteryClassNames[classIndex]);
    DrawRenownPanelFooter(panel);
    panel.Send(client, RenownContractPanelHandler, MENU_TIME_FOREVER);
    delete panel;
}

public Action CommandRenownMastery(int client, int args)
{
    return CommandRenownScreen(client, args);
}

#if defined _ripext_included_
// Reads the "mastery" list of a sync answer: the class mastery ranks this
// merc reached since the last sync, Rank I first.
void AnnounceRenownMastery(int client, HTTPResponse response)
{
    if (!IsRenownPlayer(client))
    {
        return;
    }
    JSONArray ranks = GetRenownAnswerList(response, "mastery");
    if (ranks == null)
    {
        return;
    }
    int total = ranks.Length;
    int told = 0;
    for (int index = 0; index < total && told < RENOWN_MASTERY_NEWS_MAX; index++)
    {
        JSONObject rank = view_as<JSONObject>(ranks.Get(index));
        if (rank == null)
        {
            continue;
        }
        char name[64], title[64], classId[16];
        bool named = GetRenownJsonString(rank, "name", name, sizeof(name));
        GetRenownJsonString(rank, "title", title, sizeof(title));
        GetRenownJsonString(rank, "classId", classId, sizeof(classId));
        int level = GetRenownJsonInt(rank, "rank");
        int xp = GetRenownJsonInt(rank, "xp");
        delete rank;
        if (!named)
        {
            continue;
        }
        CleanRenownChatText(name, sizeof(name));
        CleanRenownChatText(title, sizeof(title));
        if (xp > RENOWN_MASTERY_XP_CAP)
        {
            xp = RENOWN_MASTERY_XP_CAP;
        }
        if (xp > 0)
        {
            GrantRenownXp(client, xp);
            RenownChat(client, "Class mastery: {value}%s{reset}, {value}+%d XP{reset}", name, xp);
        }
        else
        {
            RenownChat(client, "Class mastery: {value}%s{reset}", name);
        }
        if (title[0] != '\0')
        {
            RenownChat(client, "Title earned: {value}%s{reset}", title);
            // A Master and a Grand Mercenary are news for the whole server.
            if (level >= 5 || StrEqual(classId, "grand"))
            {
                RenownChatAll("{value}%N{reset} is now a {value}%s{reset}", client, title);
            }
        }
        told++;
    }
    delete ranks;
    if (told > 0)
    {
        PlayRenownContractCompleteSound(client);
        SavePlayerState(client);
    }
}
#endif
