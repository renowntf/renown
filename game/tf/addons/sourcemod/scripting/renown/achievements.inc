#if defined _RENOWN_ACHIEVEMENTS_INCLUDED
    #endinput
#endif
#define _RENOWN_ACHIEVEMENTS_INCLUDED

// Achievements are judged by the API, from the numbers the game server
// already reports. Each one is a coin with four tiers: Gravel, Bronze, Silver
// and Australium. When a sync shows that a merc reached a new tier, the API
// says so in its answer, once, and this file tells the merc and pays the XP.
//
// The catalog and the goals are in packages/game-data/src/achievements.ts.

// The most XP one tier can pay. The catalog's highest is far below this; it
// only stops a broken answer from handing out a fortune.
#define RENOWN_ACHIEVEMENT_XP_CAP 10000
#define RENOWN_ACHIEVEMENT_NEWS_MAX 8

void InitRenownAchievements()
{
    RegConsoleCmd("sm_achievements", CommandRenownAchievements, "Show where your achievements and coins are");
    RegConsoleCmd("sm_mastery", CommandRenownMastery, "Show your class mastery contracts for the class you play");
}

// ---- Class mastery ----------------------------------------------------------
//
// Five ranks per class, each one a contract done as that class
// (packages/game-data/src/class-mastery.ts). The contracts count here like
// any other, with the "player_class" filter checked per merc. The API judges
// the ranks from the synced progress and says once, in a sync answer, which
// rank a merc reached; this file then pays its XP and announces its title.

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

public Action CommandRenownAchievements(int client, int args)
{
    if (client >= 1 && client <= MaxClients && IsClientInGame(client))
    {
        RenownChat(client, "Achievements are coins you strike in {value}Gravel{reset}, {value}Bronze{reset}, {value}Silver{reset} and {value}Australium{reset}. A new coin is announced here, and all of them are on {value}renown.tf{reset}.");
    }
    return Plugin_Handled;
}

#if defined _ripext_included_
// Reads the "mastery" list of a sync answer: the class mastery ranks this
// merc reached since the last sync, Rank I first.
void AnnounceRenownMastery(int client, HTTPResponse response)
{
    if (!IsRenownPlayer(client) || response.Data == null)
    {
        return;
    }
    JSONObject root = view_as<JSONObject>(response.Data);
    if (!root.HasKey("mastery"))
    {
        return;
    }
    JSONArray ranks = view_as<JSONArray>(root.Get("mastery"));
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
        bool named = rank.GetString("name", name, sizeof(name)) && name[0] != '\0';
        if (!rank.GetString("title", title, sizeof(title)))
        {
            title[0] = '\0';
        }
        if (!rank.GetString("classId", classId, sizeof(classId)))
        {
            classId[0] = '\0';
        }
        int level = rank.HasKey("rank") ? rank.GetInt("rank") : 0;
        int xp = rank.HasKey("xp") ? rank.GetInt("xp") : 0;
        delete rank;
        if (!named)
        {
            continue;
        }
        // Shown as text, never as a chat color code.
        ReplaceString(name, sizeof(name), "{", "(");
        ReplaceString(name, sizeof(name), "}", ")");
        ReplaceString(title, sizeof(title), "{", "(");
        ReplaceString(title, sizeof(title), "}", ")");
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

// Reads the "achievements" list of a sync answer: the tiers this merc
// reached since the last sync.
void AnnounceRenownAchievements(int client, HTTPResponse response)
{
    if (!IsRenownPlayer(client) || response.Data == null)
    {
        return;
    }
    JSONObject root = view_as<JSONObject>(response.Data);
    if (!root.HasKey("achievements"))
    {
        return;
    }
    JSONArray strikes = view_as<JSONArray>(root.Get("achievements"));
    if (strikes == null)
    {
        return;
    }
    int total = strikes.Length;
    int told = 0;
    for (int index = 0; index < total && told < RENOWN_ACHIEVEMENT_NEWS_MAX; index++)
    {
        JSONObject strike = view_as<JSONObject>(strikes.Get(index));
        if (strike == null)
        {
            continue;
        }
        char name[64], label[24], title[64];
        bool named = strike.GetString("name", name, sizeof(name)) && name[0] != '\0';
        if (!strike.GetString("label", label, sizeof(label)))
        {
            label[0] = '\0';
        }
        if (!strike.GetString("title", title, sizeof(title)))
        {
            title[0] = '\0';
        }
        int xp = strike.HasKey("xp") ? strike.GetInt("xp") : 0;
        delete strike;
        if (!named)
        {
            continue;
        }
        // Shown as text, never as a chat color code.
        ReplaceString(name, sizeof(name), "{", "(");
        ReplaceString(name, sizeof(name), "}", ")");
        ReplaceString(label, sizeof(label), "{", "(");
        ReplaceString(label, sizeof(label), "}", ")");
        ReplaceString(title, sizeof(title), "{", "(");
        ReplaceString(title, sizeof(title), "}", ")");
        if (xp > RENOWN_ACHIEVEMENT_XP_CAP)
        {
            xp = RENOWN_ACHIEVEMENT_XP_CAP;
        }
        if (xp > 0)
        {
            GrantRenownXp(client, xp);
            RenownChat(client, "Achievement: {value}%s{reset}, %s coin struck. {value}+%d XP{reset}.", name, label, xp);
        }
        else
        {
            RenownChat(client, "Achievement: {value}%s{reset}, %s coin struck.", name, label);
        }
        if (title[0] != '\0')
        {
            RenownChat(client, "New title earned: {value}%s{reset}.", title);
        }
        told++;
    }
    delete strikes;
    if (told > 0)
    {
        PlayRenownContractCompleteSound(client);
        SavePlayerState(client);
    }
}
#endif
