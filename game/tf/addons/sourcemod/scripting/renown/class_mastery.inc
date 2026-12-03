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

// !mastery: the five contracts of the class the merc is playing.
public Action CommandRenownMastery(int client, int args)
{
    if (client < 1 || client > MaxClients || !IsClientInGame(client))
    {
        return Plugin_Handled;
    }
    int classIndex = view_as<int>(TF2_GetPlayerClass(client));
    if (classIndex < 1 || classIndex > 9)
    {
        RenownChat(client, "Pick a class to see its mastery contracts.");
        return Plugin_Handled;
    }
    char prefix[48];
    FormatEx(prefix, sizeof(prefix), "class-mastery-%s-", g_RenownClassIds[classIndex]);
    int shown = 0;
    for (int contract = 0; contract < g_ContractCount; contract++)
    {
        if (StrContains(g_ContractIds[contract], prefix) != 0)
        {
            continue;
        }
        EnsureContractPeriod(client, contract);
        if (g_ContractCompleted[client][contract])
        {
            RenownChat(client, "{value}%s{reset}: done.", g_ContractDisplayNames[contract]);
        }
        else
        {
            RenownChat(client, "{value}%s{reset}: %d / %d.", g_ContractDisplayNames[contract], g_ContractProgress[client][contract], g_ContractTarget[contract]);
        }
        shown++;
    }
    if (shown == 0)
    {
        RenownChat(client, "Class mastery contracts are not loaded on this server yet.");
        return Plugin_Handled;
    }
    RenownChat(client, "Ranks count in order from I to V. Rank V makes you that class's {value}Master{reset}; all nine make you a {value}Grand Mercenary{reset}. Your ranks are on {value}renown.tf{reset}.");
    return Plugin_Handled;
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
            RenownChat(client, "Class mastery: {value}%s{reset} reached. {value}+%d XP{reset}.", name, xp);
        }
        else
        {
            RenownChat(client, "Class mastery: {value}%s{reset} reached.", name);
        }
        if (title[0] != '\0')
        {
            RenownChat(client, "New title earned: {value}%s{reset}.", title);
            // A Master and a Grand Mercenary are news for the whole server.
            if (level >= 5 || StrEqual(classId, "grand"))
            {
                RenownChatAll("{value}%N{reset} is now a {value}%s{reset}!", client, title);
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
