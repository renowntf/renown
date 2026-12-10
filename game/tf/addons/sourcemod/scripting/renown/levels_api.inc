#if defined _RENOWN_LEVELS_API_INCLUDED
    #endinput
#endif
#define _RENOWN_LEVELS_API_INCLUDED

// Class XP and levels: the class XP and play time each sync sends, and the
// level news a sync answer brings (prestige, season stars, class and weapon
// milestones).
// Included from levels.inc.

#if defined _ripext_included_
// The class XP, class play time and season overtime of a sync. "classXp" is
// always sent, even empty, so the API knows this plugin counts per class.
void AddRenownLevelsSync(int client, JSONObject payload)
{
    JSONObject classXp = new JSONObject();
    JSONObject classSeconds = new JSONObject();
    for (int index = 0; index < RENOWN_LEVEL_CLASS_COUNT; index++)
    {
        int xp = ClampRenownCount(GetCookieInt(client, g_CookieClassXp[index]), RENOWN_LEVEL_XP_CAP);
        if (xp > 0)
        {
            classXp.SetInt(g_RenownClassKeys[index], xp);
        }
        int seconds = ClampRenownCount(GetCookieInt(client, g_CookieClassSeconds[index]), RENOWN_LEVEL_SECONDS_CAP);
        if (seconds > 0)
        {
            classSeconds.SetInt(g_RenownClassKeys[index], seconds);
        }
    }
    payload.Set("classXp", classXp);
    delete classXp;
    payload.Set("classSeconds", classSeconds);
    delete classSeconds;
    payload.SetInt("seasonOvertimeXp", ClampRenownCount(GetCookieInt(client, g_CookieSeasonOvertimeXp), RENOWN_LEVEL_XP_CAP));
}

// What a milestone paid, on its own line under the news.
void AnnounceRenownLevelPay(int client, int shards, int bars)
{
    char amount[64];
    FormatRenownRotationBars(bars, amount, sizeof(amount));
    if (shards > 0 && amount[0] != '\0')
    {
        RenownChat(client, "{value}+%d Spell Shards{reset}, %d total. {value}%s{reset} went to your wallet on {value}renown.tf{reset}.", shards, GetRenownSpellShards(client), amount);
    }
    else if (shards > 0)
    {
        RenownChat(client, "{value}+%d Spell Shards{reset}, %d total.", shards, GetRenownSpellShards(client));
    }
    else if (amount[0] != '\0')
    {
        RenownChat(client, "{value}%s{reset} went to your wallet on {value}renown.tf{reset}.", amount);
    }
}

// One milestone's news to the merc. Prestige goes to the whole server once
// per answer, from AnnounceRenownLevels.
void AnnounceRenownLevelItem(int client, const char[] kind, const char[] name, const char[] title, const char[] itemName)
{
    if (StrEqual(kind, "prestige"))
    {
        if (title[0] != '\0')
        {
            RenownChat(client, "Title earned: {value}%s{reset}.", title);
        }
    }
    else if (StrEqual(kind, "star"))
    {
        if (title[0] != '\0')
        {
            RenownChat(client, "{value}%s{reset}. Title earned: {value}%s{reset}.", name, title);
        }
        else
        {
            RenownChat(client, "{value}%s{reset}. Your season XP keeps counting past level 100.", name);
        }
    }
    else if (StrEqual(kind, "class"))
    {
        if (title[0] != '\0')
        {
            RenownChat(client, "{value}%s{reset}! Title earned: {value}%s{reset}.", name, title);
        }
        else if (itemName[0] != '\0')
        {
            RenownChat(client, "{value}%s{reset}! Banner earned: {value}%s{reset}.", name, itemName);
        }
        else
        {
            RenownChat(client, "{value}%s{reset}!", name);
        }
    }
    else if (StrEqual(kind, "weapon"))
    {
        char label[96];
        int level = SplitRenownWeaponLevelName(name, label, sizeof(label));
        if (level > 0)
        {
            RenownChat(client, "Your {value}%s{reset} reached weapon level {value}%d{reset}, the top.", label, level);
        }
        else
        {
            RenownChat(client, "Your {value}%s{reset} reached the top weapon level.", label);
        }
    }
}

// Reads the "levels" list of a sync answer: prestige, season stars, class
// milestones and top weapon levels this merc reached. The API hands each one
// to one game server once. Every item is paid; only the first few are told,
// so a merc whose old XP reaches several at once is not flooded.
void AnnounceRenownLevels(int client, HTTPResponse response)
{
    if (!IsRenownPlayer(client))
    {
        return;
    }
    JSONArray items = GetRenownAnswerList(response, "levels");
    if (items == null)
    {
        return;
    }
    int total = items.Length;
    int told = 0;
    int quietCount = 0;
    int quietShards = 0;
    int topTier = 0;
    char topName[64];
    topName[0] = '\0';
    for (int index = 0; index < total && index < RENOWN_LEVEL_ITEMS_MAX; index++)
    {
        JSONObject item = view_as<JSONObject>(items.Get(index));
        if (item == null)
        {
            continue;
        }
        char key[96], kind[16], name[64], title[64], itemName[64];
        GetRenownJsonString(item, "key", key, sizeof(key));
        GetRenownJsonString(item, "kind", kind, sizeof(kind));
        bool named = GetRenownJsonString(item, "name", name, sizeof(name));
        GetRenownJsonString(item, "title", title, sizeof(title));
        GetRenownJsonString(item, "itemName", itemName, sizeof(itemName));
        int shards = ClampRenownCount(GetRenownJsonInt(item, "shards"), RENOWN_LEVEL_SHARDS_CAP);
        int bars = ClampRenownCount(GetRenownJsonInt(item, "bars"), RENOWN_LEVEL_BAR_CAP);
        delete item;
        if (!named)
        {
            continue;
        }
        CleanRenownChatText(name, sizeof(name));
        CleanRenownChatText(title, sizeof(title));
        CleanRenownChatText(itemName, sizeof(itemName));
        RenownTrace("levels", "client=%d key=%s shards=%d bars=%d", client, key, shards, bars);
        // Paid quietly: the lines below say it once.
        GrantSpellShards(client, shards, "level reward", false);
        if (StrEqual(kind, "prestige"))
        {
            int tier = GetRenownPrestigeTier(key);
            if (tier >= topTier)
            {
                topTier = tier;
                strcopy(topName, sizeof(topName), name);
            }
        }
        if (told >= RENOWN_LEVEL_NEWS_MAX)
        {
            quietCount++;
            quietShards = SaturatingAdd(quietShards, shards);
            continue;
        }
        AnnounceRenownLevelItem(client, kind, name, title, itemName);
        AnnounceRenownLevelPay(client, shards, bars);
        told++;
    }
    delete items;
    if (quietCount > 0)
    {
        RenownChat(client, "And {value}%d{reset} more level rewards: {value}+%d Spell Shards{reset}. All of them are on {value}renown.tf{reset}.", quietCount, quietShards);
    }
    if (topName[0] != '\0')
    {
        if (topTier >= 2)
        {
            RenownChatAll("{value}%N{reset} reached {value}%s{reset}! The tier %d badge shell is theirs.", client, topName, topTier);
        }
        else
        {
            RenownChatAll("{value}%N{reset} reached {value}%s{reset}!", client, topName);
        }
    }
    if (told > 0)
    {
        PlayRenownContractCompleteSound(client);
    }
}
#endif
