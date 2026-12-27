#if defined _RENOWN_ACHIEVEMENTS_INCLUDED
    #endinput
#endif
#define _RENOWN_ACHIEVEMENTS_INCLUDED

// Achievements are judged by the API, from the numbers the game server
// already reports. Each one is a coin with four tiers: Gravel, Bronze, Silver
// and Australium. When a sync shows that a merc reached a new tier, the API
// says so in its answer, once, and this file tells the merc and pays the XP.
// The Collector's Book milestones arrive the same way.
//
// The catalog and the goals are in packages/game-data/src/achievements.ts.
// Class mastery is in class_mastery.inc, the other sync payouts in
// sync_payouts.inc.

// The most XP one tier can pay. The catalog's highest is far below this; it
// only stops a broken answer from handing out a fortune.
#define RENOWN_ACHIEVEMENT_XP_CAP 10000
#define RENOWN_ACHIEVEMENT_NEWS_MAX 8

void InitRenownAchievements()
{
    RegConsoleCmd("sm_mastery", CommandRenownMastery, "Show your class mastery contracts for the class you play, and the charged robot ranks");
}


#if defined _ripext_included_
// Reads the "collector" list of a sync answer: the Collector level
// milestones this merc's Collector's Book reached since the last sync. They
// pay a title, not XP; level 50 turns the name Collector's red on the site.
void AnnounceRenownCollector(int client, HTTPResponse response)
{
    if (!IsRenownPlayer(client))
    {
        return;
    }
    JSONArray milestones = GetRenownAnswerList(response, "collector");
    if (milestones == null)
    {
        return;
    }
    int total = milestones.Length;
    int told = 0;
    for (int index = 0; index < total && told < 6; index++)
    {
        JSONObject milestone = view_as<JSONObject>(milestones.Get(index));
        if (milestone == null)
        {
            continue;
        }
        char title[64];
        bool named = GetRenownJsonString(milestone, "title", title, sizeof(title));
        int level = GetRenownJsonInt(milestone, "level");
        delete milestone;
        if (!named || level < 1)
        {
            continue;
        }
        CleanRenownChatText(title, sizeof(title));
        RenownChat(client, "Collector level {value}%d{reset}, new title {value}%s{reset}", level, title);
        if (level >= 50)
        {
            RenownChatAll("{value}%N{reset} filled the Collector's Book", client);
        }
        told++;
    }
    delete milestones;
    if (told > 0)
    {
        PlayRenownContractCompleteSound(client);
    }
}

// Reads the "achievements" list of a sync answer: the tiers this merc
// reached since the last sync.
void AnnounceRenownAchievements(int client, HTTPResponse response)
{
    if (!IsRenownPlayer(client))
    {
        return;
    }
    JSONArray strikes = GetRenownAnswerList(response, "achievements");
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
        bool named = GetRenownJsonString(strike, "name", name, sizeof(name));
        GetRenownJsonString(strike, "label", label, sizeof(label));
        GetRenownJsonString(strike, "title", title, sizeof(title));
        int xp = GetRenownJsonInt(strike, "xp");
        delete strike;
        if (!named)
        {
            continue;
        }
        CleanRenownChatText(name, sizeof(name));
        CleanRenownChatText(label, sizeof(label));
        CleanRenownChatText(title, sizeof(title));
        if (xp > RENOWN_ACHIEVEMENT_XP_CAP)
        {
            xp = RENOWN_ACHIEVEMENT_XP_CAP;
        }
        if (xp > 0)
        {
            GrantRenownXp(client, xp);
            RenownChat(client, "%s coin: {title}%s{reset}, {xp}+%d XP{reset}", label, name, xp);
        }
        else
        {
            RenownChat(client, "%s coin: {title}%s{reset}", label, name);
        }
        if (title[0] != '\0')
        {
            RenownChat(client, "Title earned: {title}%s{reset}", title);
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
