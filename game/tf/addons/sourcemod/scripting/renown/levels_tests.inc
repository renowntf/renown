#if defined _RENOWN_LEVELS_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_LEVELS_TESTS_INCLUDED

// Class XP and levels: unit tests (RENOWN_TESTS builds only).
// Included from levels.inc.

#if defined RENOWN_TESTS
#include <testing>

public void RenownTest_Levels()
{
    int cap = 100;
    int overtime = -1;
    AssertEq("under the cap: all season XP", SplitRenownSeasonXp(40, 30, cap, overtime), 70);
    AssertEq("under the cap: no overtime", overtime, 0);
    AssertEq("up to the cap exactly", SplitRenownSeasonXp(70, 30, cap, overtime), 100);
    AssertEq("up to the cap exactly: no overtime", overtime, 0);
    AssertEq("across the cap: season XP stops at the cap", SplitRenownSeasonXp(90, 30, cap, overtime), 100);
    AssertEq("across the cap: the rest is overtime", overtime, 20);
    AssertEq("at the cap: season XP stays", SplitRenownSeasonXp(100, 25, cap, overtime), 100);
    AssertEq("at the cap: all of it is overtime", overtime, 25);
    AssertEq("nothing earned", SplitRenownSeasonXp(50, 0, cap, overtime), 50);
    AssertEq("nothing earned: no overtime", overtime, 0);
    AssertEq("a huge grant at the real cap", SplitRenownSeasonXp(0, 2147483647, GetCasualXpRequiredForLevel(100), overtime), GetCasualXpRequiredForLevel(100));
    AssertEq("a huge grant: the rest is overtime", overtime, 2147483647 - GetCasualXpRequiredForLevel(100));

    AssertEq("Prestige I is tier 2", GetRenownPrestigeTier("prestige:1"), 2);
    AssertEq("Prestige VII is tier 8", GetRenownPrestigeTier("prestige:7"), 8);
    AssertEq("a star key is no prestige", GetRenownPrestigeTier("star:4:2"), 0);

    char label[64];
    AssertEq("weapon level from a slug", SplitRenownWeaponLevelName("rocket-launcher level 30", label, sizeof(label)), 30);
    AssertStrEq("weapon name from a slug", label, "Rocket Launcher");
    AssertEq("weapon level from a name", SplitRenownWeaponLevelName("Natascha level 30", label, sizeof(label)), 30);
    AssertStrEq("a name keeps its words", label, "Natascha");

    AssertEq("nine classes", sizeof(g_RenownClassKeys), 9);
    AssertEq("pyro is known", FindRenownLevelClass("pyro"), 2);
    AssertEq("an unknown class", FindRenownLevelClass("civilian"), -1);
    AssertEq("XP is clamped", ClampRenownCount(2147483647, RENOWN_LEVEL_XP_CAP), RENOWN_LEVEL_XP_CAP);
    AssertEq("seconds are clamped", ClampRenownCount(400000000, RENOWN_LEVEL_SECONDS_CAP), RENOWN_LEVEL_SECONDS_CAP);
}

// The season's name in what mercs read comes from the API's season config
// (database.inc, announcements.inc); with none the season is not named.
public void RenownTest_SeasonName()
{
    char text[256];
    FormatRenownSeasonStarted("Season 1 · Smissmas", text, sizeof(text));
    AssertStrEq("a new season names itself as the API does", text, "{value}Season 1 · Smissmas{reset} has started. Your season level and season contracts start fresh.");
    FormatRenownSeasonStarted("", text, sizeof(text));
    AssertStrEq("with no name from the API it names no season", text, "A new season has started. Your season level and season contracts start fresh.");
    FormatRenownSeasonStarted("100% Smissmas", text, sizeof(text));
    AssertStrEq("a name is not read as a chat format", text, "{value}100%% Smissmas{reset} has started. Your season level and season contracts start fresh.");

    FormatRenownSeasonalAnnouncement(Seasonal_Foundry, "Season 1 · Smissmas", text, sizeof(text));
    AssertStrEq("outside the holidays the season in force is live", text, "Foundry cycle\nSEASON 1 · SMISSMAS IS LIVE\nStock MvM maps lead the rotation\nEvery picked-up credit is XP");
    FormatRenownSeasonalAnnouncement(Seasonal_Foundry, "", text, sizeof(text));
    AssertStrEq("with no name from the API the line is left out", text, "Foundry cycle\nStock MvM maps lead the rotation\nEvery picked-up credit is XP");
    FormatRenownSeasonalAnnouncement(Seasonal_Winter, "Season 1 · Smissmas", text, sizeof(text));
    AssertStrEq("a holiday keeps its own lines", text, "Smissmas operation\nSMISSMAS SUPPLY IS IN\nWinter cosmetics and contracts are active\nThe next Mission is ready");
}
#endif
