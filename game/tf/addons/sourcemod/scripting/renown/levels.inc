#if defined _RENOWN_LEVELS_INCLUDED
    #endinput
#endif
#define _RENOWN_LEVELS_INCLUDED

// Class levels, career prestige and season stars (game-data levels.ts).
// The plugin counts XP and play time per class and the season XP past level
// 100, and sends them on sync. The API works out the levels, pays each
// milestone once and names it in the sync answer's "levels" list; spell
// shards are paid here, Australium bars by the API.

#define RENOWN_LEVEL_CLASS_COUNT 9
#define RENOWN_LEVEL_XP_CAP 2000000000
#define RENOWN_LEVEL_SECONDS_CAP 315360000
// A milestone never pays more shards than this (the most is 100).
#define RENOWN_LEVEL_SHARDS_CAP 500
#define RENOWN_LEVEL_BAR_CAP 900
// Chat lines per sync answer; the rest is paid and summed in one line.
#define RENOWN_LEVEL_NEWS_MAX 6
#define RENOWN_LEVEL_ITEMS_MAX 64

Cookie g_CookieClassXp[RENOWN_LEVEL_CLASS_COUNT];
Cookie g_CookieClassSeconds[RENOWN_LEVEL_CLASS_COUNT];
Cookie g_CookieSeasonOvertimeXp;

void CreateRenownLevelCookies()
{
    for (int index = 0; index < RENOWN_LEVEL_CLASS_COUNT; index++)
    {
        char name[64], description[96];
        FormatEx(name, sizeof(name), "renown_class_xp_%s", g_RenownClassKeys[index]);
        FormatEx(description, sizeof(description), "XP earned while playing %s", g_RenownClassKeys[index]);
        g_CookieClassXp[index] = RegClientCookie(name, description, CookieAccess_Protected);
        FormatEx(name, sizeof(name), "renown_class_seconds_%s", g_RenownClassKeys[index]);
        FormatEx(description, sizeof(description), "Seconds played as %s in a run", g_RenownClassKeys[index]);
        g_CookieClassSeconds[index] = RegClientCookie(name, description, CookieAccess_Protected);
    }
    g_CookieSeasonOvertimeXp = RegClientCookie("renown_season_overtime_xp", "Season XP earned past season level 100", CookieAccess_Protected);
}

// The class a merc is playing as an index into g_RenownClassKeys, or -1
// in spectator or before the first class pick.
int GetRenownLevelClassIndex(int client)
{
    if (!IsRenownPlayer(client) || GetClientTeam(client) < view_as<int>(TFTeam_Red))
    {
        return -1;
    }
    char classId[16];
    if (!GetRenownClassId(client, classId, sizeof(classId)))
    {
        return -1;
    }
    return FindRenownLevelClass(classId);
}

int FindRenownLevelClass(const char[] classId)
{
    for (int index = 0; index < RENOWN_LEVEL_CLASS_COUNT; index++)
    {
        if (StrEqual(classId, g_RenownClassKeys[index]))
        {
            return index;
        }
    }
    return -1;
}

void AddRenownClassXp(int client, int earned)
{
    int index = GetRenownLevelClassIndex(client);
    if (index < 0 || earned <= 0)
    {
        return;
    }
    AddCookieInt(client, g_CookieClassXp[index], earned);
}

void AddRenownClassSeconds(int client, int seconds)
{
    int index = GetRenownLevelClassIndex(client);
    if (index < 0 || seconds <= 0 || IsRenownProgressPaused(client))
    {
        return;
    }
    AddCookieInt(client, g_CookieClassSeconds[index], seconds);
}

// Season XP after "earned" more, kept at the cap; "overtime" is the part
// past the cap.
int SplitRenownSeasonXp(int seasonXp, int earned, int cap, int &overtime)
{
    overtime = 0;
    if (earned <= 0)
    {
        return seasonXp > cap ? cap : seasonXp;
    }
    if (seasonXp >= cap)
    {
        overtime = earned;
        return cap;
    }
    int room = cap - seasonXp;
    if (earned > room)
    {
        overtime = earned - room;
        return cap;
    }
    return seasonXp + earned;
}

void AddRenownSeasonOvertimeXp(int client, int amount)
{
    if (!IsRenownPlayer(client) || amount <= 0)
    {
        return;
    }
    AddCookieInt(client, g_CookieSeasonOvertimeXp, amount);
}

// With the season XP, when a new season starts.
void ResetRenownSeasonOvertimeXp(int client)
{
    SetCookieInt(client, g_CookieSeasonOvertimeXp, 0);
}

// "prestige:3" is Prestige III, the tier 4 badge shell. 0 for another key.
int GetRenownPrestigeTier(const char[] key)
{
    if (StrContains(key, "prestige:") != 0)
    {
        return 0;
    }
    int prestige = StringToInt(key[9]);
    return prestige >= 1 ? prestige + 1 : 0;
}

// "rocket-launcher level 30" gives "Rocket Launcher" and 30. A name already
// written for people keeps its words.
int SplitRenownWeaponLevelName(const char[] name, char[] label, int maxlen)
{
    strcopy(label, maxlen, name);
    int level = 0;
    int at = StrContains(label, " level ");
    if (at >= 0)
    {
        level = StringToInt(label[at + 7]);
        label[at] = '\0';
    }
    if (label[0] >= 'a' && label[0] <= 'z')
    {
        bool wordStart = true;
        for (int index = 0; label[index] != '\0'; index++)
        {
            if (label[index] == '-')
            {
                label[index] = ' ';
            }
            if (wordStart && label[index] >= 'a' && label[index] <= 'z')
            {
                label[index] = CharToUpper(label[index]);
            }
            wordStart = label[index] == ' ';
        }
    }
    return level;
}

#include "renown/levels_api.inc"

#include "renown/levels_tests.inc"
